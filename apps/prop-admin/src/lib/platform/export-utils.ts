"use client";

/**
 * PFaaS Platform — CSV Export Utility
 *
 * Generates a CSV file from tabular data and triggers a browser download.
 * Used by analytics, accounting, and other modules to export reports.
 */

import { toast } from "@pfaas/ui/use-toast";

export interface ExportColumn<T> {
  key?: string;
  header?: string;
  label?: string;
  /** Returns the raw value for CSV (string | number) */
  value?: (row: T) => string | number;
  /** Alias for `value` used by some modules */
  accessor?: (row: T) => string | number;
}

/**
 * Export an array of rows to a CSV file and download it.
 * Handles escaping of commas, quotes, and newlines per RFC 4180.
 */
export function exportToCsv<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  filename: string,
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
    toast({
      title: "Nothing to export",
      description: "There are no records to export.",
      variant: "destructive",
    });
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

  const escape = (val: string | number): string => {
    const s = String(val);
    if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const header = columns.map((c) => escape(getHeader(c))).join(",");
  const body = rows
    .map((row) => columns.map((c) => escape(getValue(c, row))).join(","))
    .join("\n");

  const csv = `${header}\n${body}`;
  // Prepend BOM for Excel UTF-8 compatibility
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  toast({
    title: "Export ready",
    description: `${filename} — ${rows.length} records exported.`,
  });
}
