"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Code2, GitCompareArrows, Table as TableIcon } from "lucide-react";

export type DiffStatus = "changed" | "added" | "removed" | "unchanged";

export interface DiffRow {
  key: string;
  before: unknown;
  after: unknown;
  status: DiffStatus;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** Flattens nested plain objects to dot-notation keys for readable field comparison. */
function flattenRecord(
  input: Record<string, unknown> | undefined,
  prefix = "",
): Record<string, unknown> {
  if (!input) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v) && Object.keys(v).length > 0) {
      Object.assign(out, flattenRecord(v, fullKey));
    } else {
      out[fullKey] = v;
    }
  }
  return out;
}

function stableEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function formatDiffValue(v: unknown): string {
  if (v === undefined) return "—";
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return v.toLocaleString();
  if (typeof v === "string") return v === "" ? '""' : v;
  return JSON.stringify(v);
}

function prettyFieldLabel(key: string): string {
  return key
    .split(".")
    .map((part) =>
      part
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/^\w/, (c) => c.toUpperCase()),
    )
    .join(" › ");
}

export function computeStateDiffRows(
  beforeState?: Record<string, unknown>,
  afterState?: Record<string, unknown>,
): DiffRow[] {
  const flatBefore = flattenRecord(beforeState);
  const flatAfter = flattenRecord(afterState);
  const keys = Array.from(
    new Set([...Object.keys(flatBefore), ...Object.keys(flatAfter)]),
  );

  return keys.map((key) => {
    const hasBefore = Object.prototype.hasOwnProperty.call(flatBefore, key);
    const hasAfter = Object.prototype.hasOwnProperty.call(flatAfter, key);
    const before = flatBefore[key];
    const after = flatAfter[key];

    let status: DiffStatus = "unchanged";
    if (!hasBefore && hasAfter) status = "added";
    else if (hasBefore && !hasAfter) status = "removed";
    else if (!stableEqual(before, after)) status = "changed";

    return { key, before, after, status };
  });
}

interface MakerCheckerDiffViewerProps {
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  title?: string;
  compact?: boolean;
  className?: string;
}

export function MakerCheckerDiffViewer({
  beforeState,
  afterState,
  title = "Proposed Change Diff (Before vs. After)",
  compact = false,
  className,
}: MakerCheckerDiffViewerProps) {
  const [mode, setMode] = useState<"table" | "json">("table");
  const [changedOnly, setChangedOnly] = useState(false);

  const rows = useMemo(
    () => computeStateDiffRows(beforeState, afterState),
    [beforeState, afterState],
  );

  if (!beforeState && !afterState) return null;
  if (rows.length === 0) return null;

  const changedCount = rows.filter((r) => r.status === "changed").length;
  const addedCount = rows.filter((r) => r.status === "added").length;
  const removedCount = rows.filter((r) => r.status === "removed").length;
  const displayedRows = changedOnly
    ? rows.filter((r) => r.status !== "unchanged")
    : rows;

  const beforeJsonLines = JSON.stringify(beforeState ?? {}, null, 2).split("\n");
  const afterJsonLines = JSON.stringify(afterState ?? {}, null, 2).split("\n");
  const beforeSet = new Set(beforeJsonLines.map((l) => l.trim()));
  const afterSet = new Set(afterJsonLines.map((l) => l.trim()));

  return (
    <div className={cn("rounded-lg border bg-card/80 overflow-hidden", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-foreground">
            <GitCompareArrows className="h-3.5 w-3.5 text-primary" />
            {title}
          </span>
          <div className="flex items-center gap-1">
            {changedCount > 0 ? (
              <Badge
                variant="outline"
                className="h-4 border-amber-400/60 bg-amber-50 px-1.5 text-[9px] text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                {changedCount} changed
              </Badge>
            ) : null}
            {addedCount > 0 ? (
              <Badge
                variant="outline"
                className="h-4 border-emerald-400/60 bg-emerald-50 px-1.5 text-[9px] text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                +{addedCount} added
              </Badge>
            ) : null}
            {removedCount > 0 ? (
              <Badge
                variant="outline"
                className="h-4 border-rose-400/60 bg-rose-50 px-1.5 text-[9px] text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
              >
                −{removedCount} removed
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {mode === "table" && rows.some((r) => r.status === "unchanged") ? (
            <Button
              type="button"
              size="sm"
              variant={changedOnly ? "secondary" : "ghost"}
              className="h-6 px-2 text-[10px]"
              onClick={() => setChangedOnly((v) => !v)}
            >
              {changedOnly ? "Showing diffs" : "Diffs only"}
            </Button>
          ) : null}
          <div className="inline-flex rounded-md border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setMode("table")}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors",
                mode === "table"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <TableIcon className="h-3 w-3" /> Field Diff
            </button>
            <button
              type="button"
              onClick={() => setMode("json")}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors",
                mode === "json"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Code2 className="h-3 w-3" /> Raw JSON
            </button>
          </div>
        </div>
      </div>

      {mode === "table" ? (
        <div className={cn("overflow-x-auto", compact ? "max-h-56 overflow-y-auto" : "")}>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/20 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-1.5 font-semibold">Field</th>
                <th className="px-3 py-1.5 font-semibold">Before (Current)</th>
                <th className="px-3 py-1.5 font-semibold">After (Proposed)</th>
                <th className="px-3 py-1.5 text-right font-semibold">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-xs text-muted-foreground">
                    No field-level differences detected.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => (
                  <tr
                    key={row.key}
                    className={cn(
                      row.status === "changed" && "bg-amber-50/40 dark:bg-amber-950/15",
                      row.status === "added" && "bg-emerald-50/40 dark:bg-emerald-950/15",
                      row.status === "removed" && "bg-rose-50/40 dark:bg-rose-950/15",
                    )}
                  >
                    <td className="px-3 py-1.5 align-top font-medium text-foreground whitespace-nowrap">
                      <span>{prettyFieldLabel(row.key)}</span>
                      <span className="block font-mono text-[10px] font-normal text-muted-foreground">
                        {row.key}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 align-top font-mono tabular-nums">
                      <span
                        className={cn(
                          row.status === "changed" || row.status === "removed"
                            ? "rounded bg-rose-100/80 px-1.5 py-0.5 text-rose-800 line-through dark:bg-rose-950/70 dark:text-rose-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {formatDiffValue(row.before)}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 align-top font-mono tabular-nums">
                      <span
                        className={cn(
                          row.status === "changed" || row.status === "added"
                            ? "rounded bg-emerald-100/80 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {formatDiffValue(row.after)}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 align-top text-right whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className={cn(
                          "h-4 px-1.5 text-[9px] uppercase",
                          row.status === "changed" &&
                            "border-amber-400/70 text-amber-700 dark:text-amber-300",
                          row.status === "added" &&
                            "border-emerald-400/70 text-emerald-700 dark:text-emerald-300",
                          row.status === "removed" &&
                            "border-rose-400/70 text-rose-700 dark:text-rose-300",
                          row.status === "unchanged" && "text-muted-foreground",
                        )}
                      >
                        {row.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0 font-mono text-[11px]",
            compact ? "max-h-60 overflow-y-auto" : "",
          )}
        >
          <div className="p-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400">
              Before (Current JSON)
            </p>
            <pre className="overflow-x-auto whitespace-pre leading-relaxed">
              {beforeJsonLines.map((line, i) => {
                const removed = !afterSet.has(line.trim()) && line.trim().length > 1;
                return (
                  <div
                    key={i}
                    className={cn(
                      "px-1 rounded-xs",
                      removed && "bg-rose-500/15 text-rose-800 dark:text-rose-300",
                    )}
                  >
                    {removed ? `- ${line}` : `  ${line}`}
                  </div>
                );
              })}
            </pre>
          </div>
          <div className="p-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              After (Proposed JSON)
            </p>
            <pre className="overflow-x-auto whitespace-pre leading-relaxed">
              {afterJsonLines.map((line, i) => {
                const added = !beforeSet.has(line.trim()) && line.trim().length > 1;
                return (
                  <div
                    key={i}
                    className={cn(
                      "px-1 rounded-xs",
                      added && "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
                    )}
                  >
                    {added ? `+ ${line}` : `  ${line}`}
                  </div>
                );
              })}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
