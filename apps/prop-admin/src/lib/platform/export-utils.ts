"use client";

/**
 * PFaaS Platform — Hardened CSV / XLSX / JSONL Export Utility
 *
 * - Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`)
 *   on every string cell before RFC 4180 escaping.
 * - Supports optional watermarking and emits a global `recordAudit()` entry
 *   on every export invocation.
 */

import { toast } from "@pfaas/ui/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  formatCsvCell,
  sanitizeSpreadsheetCell,
  type SafeExportWatermark,
} from "./trader-portability";

export { sanitizeSpreadsheetCell, formatCsvCell };

export interface ExportColumn<T> {
  key?: string;
  header?: string;
  label?: string;
  /** Returns the raw value for CSV (string | number) */
  value?: (row: T) => string | number;
  /** Alias for `value` used by some modules */
  accessor?: (row: T) => string | number;
}

export interface ExportCsvOptions {
  /** Optional watermark embedded in first row of CSV */
  watermark?: SafeExportWatermark;
  /** Skip automatic audit log (default false — all exports are audited) */
  skipAudit?: boolean;
  /** Custom audit module label (default "export") */
  auditModule?: string;
  /** Custom audit summary */
  auditSummary?: string;
  /** Audit severity (default "warning" for data egress) */
  auditSeverity?: "info" | "warning" | "critical";
  /** Suppress default toast */
  silent?: boolean;
}

/** Trigger a browser download for any Blob or string content. */
export function triggerBrowserDownload(
  filename: string,
  blobOrContent: Blob | Uint8Array | string,
  mimeType = "application/octet-stream",
): void {
  const blob =
    blobOrContent instanceof Blob
      ? blobOrContent
      : blobOrContent instanceof Uint8Array
      ? new Blob([new Uint8Array(blobOrContent)], { type: mimeType })
      : new Blob([blobOrContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export an array of rows to a formula-safe RFC 4180 CSV file and download it.
 * Automatically emits a global audit entry for every data export.
 */
export function exportToCsv<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  filename: string,
  options?: ExportCsvOptions,
): void;
export function exportToCsv(
  filename: string,
  rows: Record<string, string | number | boolean | null | undefined>[],
): void;
export function exportToCsv<T>(
  rows: T[],
  filename: string,
): void;
export function exportToCsv<T>(
  rowsOrFilename: T[] | string,
  columnsOrRowsOrFilename:
    | ExportColumn<T>[]
    | Record<string, string | number | boolean | null | undefined>[]
    | string,
  maybeFilename?: string,
  options?: ExportCsvOptions,
): void {
  const isFirstFilename = typeof rowsOrFilename === "string";
  const isSecondFilename =
    !isFirstFilename && typeof columnsOrRowsOrFilename === "string";
  const filename = isFirstFilename
    ? rowsOrFilename
    : isSecondFilename
    ? (columnsOrRowsOrFilename as string)
    : (maybeFilename ?? "export.csv");
  const rows: T[] = isFirstFilename
    ? (columnsOrRowsOrFilename as unknown as T[])
    : rowsOrFilename;

  if (rows.length === 0) {
    if (!options?.silent) {
      toast({
        title: "Nothing to export",
        description: "There are no records to export.",
        variant: "destructive",
      });
    }
    return;
  }

  const columns: ExportColumn<T>[] =
    isFirstFilename || isSecondFilename
      ? Object.keys((rows[0] ?? {}) as Record<string, unknown>).map((key) => ({
          key,
          header: key,
          value: (row) => {
            const val = (row as Record<string, unknown>)[key];
            return val == null ? "" : (val as string | number);
          },
        }))
      : (columnsOrRowsOrFilename as ExportColumn<T>[]);

  const getHeader = (c: ExportColumn<T>): string =>
    c.header ?? c.label ?? c.key ?? "";
  const getValue = (c: ExportColumn<T>, row: T): string | number => {
    const fn = c.value ?? c.accessor;
    if (fn) return fn(row);
    if (c.key) {
      const val = (row as Record<string, unknown>)[c.key];
      return val == null ? "" : (val as string | number);
    }
    return "";
  };

  const header = columns.map((c) => formatCsvCell(getHeader(c))).join(",");
  const body = rows
    .map((row) => columns.map((c) => formatCsvCell(getValue(c, row))).join(","))
    .join("\r\n");

  const lines = [header, body];
  if (options?.watermark) {
    const w = options.watermark;
    const wm = `# WATERMARK | exported_by=${w.exportedBy} | tenant=${w.tenantId} | pii=${w.piiMode} | at=${w.exportedAtIso}${w.justification ? ` | reason=${w.justification.replace(/[\r\n]+/g, " ")}` : ""}`;
    lines.unshift(formatCsvCell(wm));
  }
  const csv = lines.join("\r\n");

  // Prepend BOM for Excel UTF-8 compatibility
  const safeFilename = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  triggerBrowserDownload(safeFilename, "\uFEFF" + csv, "text/csv;charset=utf-8;");

  if (!options?.skipAudit) {
    recordAudit({
      action: "Exported CSV data",
      entity: "data-export",
      entityId: safeFilename,
      module: options?.auditModule ?? "export",
      severity: options?.auditSeverity ?? (rows.length > 1000 ? "critical" : "warning"),
      summary:
        options?.auditSummary ??
        `Exported ${rows.length} row(s) to ${safeFilename} (formula-neutralized${options?.watermark ? `, PII ${options.watermark.piiMode}` : ""})`,
    });
  }

  if (!options?.silent) {
    toast({
      title: "Export ready",
      description: `${safeFilename} — ${rows.length} records exported (formula-safe).`,
    });
  }
}
