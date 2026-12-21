"use client";

import * as React from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
  Textarea,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/platform/permission-engine";
import { enqueueDataJob } from "@/lib/platform/data-jobs-store";
import { triggerBrowserDownload } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantKyc,
  getTraderPayouts,
  type Trader,
} from "@/lib/platform/mock-data";
import { usePlatform } from "@/lib/platform/platform-context";
import { effectiveTraderStatus } from "@/modules/trading/trader-store";
import {
  applyPiiMasking,
  buildJsonlString,
  buildSafeCsvString,
  buildXlsxUint8Array,
  computeSha256Hex,
  enrichTraderToCanonical28,
  EXPORT_COLUMN_PRESETS,
  resolveExportColumns,
  type CanonicalTraderRecord,
  type ExportColumnPresetId,
  type SafeExportWatermark,
} from "@/lib/platform/trader-portability";

export type ExportScopeId = "selected" | "filtered" | "segment" | "all";
export type ExportFormatId = "csv" | "xlsx" | "jsonl" | "migration_zip";

export interface SavedSegmentOption {
  id: string;
  name: string;
  count: number;
  traders: Trader[];
}

interface TraderExportDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allTraders: Trader[];
  filteredTraders: Trader[];
  selectedTraders: Trader[];
  visibleDirectoryCols?: Set<string>;
  defaultScope?: ExportScopeId;
  activeFilterSummary?: string;
  savedSegments?: SavedSegmentOption[];
  sourceLabel?: string;
}

const STEP_UP_ROW_THRESHOLD = 1000;
const ASYNC_JOB_ROW_THRESHOLD = 5000;

export function TraderExportDrawer({
  open,
  onOpenChange,
  allTraders,
  filteredTraders,
  selectedTraders,
  visibleDirectoryCols,
  defaultScope = "filtered",
  activeFilterSummary = "None",
  savedSegments = [],
  sourceLabel = "Traders Directory",
}: TraderExportDrawerProps) {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const actorName = user?.name ?? "Sarah Chen";
  const canExport = hasPermission(user, "trader.export");
  const canExportPii = hasPermission(user, "trader.export_pii");

  const [scope, setScope] = React.useState<ExportScopeId>(defaultScope);
  const [segmentId, setSegmentId] = React.useState<string>("funded_active");
  const [format, setFormat] = React.useState<ExportFormatId>("csv");
  const [preset, setPreset] = React.useState<ExportColumnPresetId>("full_28");
  const [piiMode, setPiiMode] = React.useState<"masked" | "unmasked">("masked");
  const [watermarkEnabled, setWatermarkEnabled] = React.useState(true);
  const [passwordProtectZip, setPasswordProtectZip] = React.useState(true);
  const [forceAsyncJob, setForceAsyncJob] = React.useState(false);
  const [justification, setJustification] = React.useState("");
  const [stepUpCode, setStepUpCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setScope(
        defaultScope === "selected" && selectedTraders.length > 0
          ? "selected"
          : defaultScope,
      );
      if (!canExportPii) setPiiMode("masked");
    }
  }, [open, defaultScope, selectedTraders.length, canExportPii]);

  const builtInSegments: SavedSegmentOption[] = React.useMemo(() => {
    const funded = allTraders.filter((t) => t.challengePhase === "funded");
    const phase2 = allTraders.filter((t) => t.challengePhase === "phase-2");
    const vip = allTraders.filter((t) => t.equity >= 150_000 || t.totalPnl >= 10_000);
    return [
      { id: "funded_active", name: "Funded Traders Cohort", count: funded.length, traders: funded },
      { id: "phase_2", name: "Phase 2 Evaluation Cohort", count: phase2.length, traders: phase2 },
      { id: "vip_high_equity", name: "VIP & High-Equity Cohort", count: vip.length, traders: vip },
      ...savedSegments,
    ];
  }, [allTraders, savedSegments]);

  const targetTraders = React.useMemo(() => {
    if (scope === "selected") return selectedTraders;
    if (scope === "all") return allTraders;
    if (scope === "segment") {
      return builtInSegments.find((s) => s.id === segmentId)?.traders ?? filteredTraders;
    }
    return filteredTraders;
  }, [scope, selectedTraders, allTraders, builtInSegments, segmentId, filteredTraders]);

  const requiresStepUp =
    piiMode === "unmasked" || targetTraders.length > STEP_UP_ROW_THRESHOLD;
  const routesToAsyncQueue =
    forceAsyncJob || targetTraders.length > ASYNC_JOB_ROW_THRESHOLD;

  const resolvedColumns = React.useMemo(
    () => resolveExportColumns(preset, visibleDirectoryCols),
    [preset, visibleDirectoryCols],
  );

  const handleRunExport = async () => {
    if (!canExport) {
      toast({
        title: "Permission required",
        description: "Your role does not have the trader.export permission.",
        variant: "destructive",
      });
      return;
    }
    if (targetTraders.length === 0) {
      toast({
        title: "No rows in selected scope",
        description: "Adjust your scope or filters before exporting.",
        variant: "destructive",
      });
      return;
    }
    if (piiMode === "unmasked" && !canExportPii) {
      toast({
        title: "Unmasked PII restricted",
        description: "Requires Trader Data Export access.",
        variant: "destructive",
      });
      return;
    }
    if (requiresStepUp) {
      if (justification.trim().length < 6) {
        toast({
          title: "Business justification required",
          description: "Enter a brief business justification (min 6 chars) for unmasked PII or >1,000 rows.",
          variant: "destructive",
        });
        return;
      }
      if (!/^\d{6}$/.test(stepUpCode.trim())) {
        toast({
          title: "Step-up 2FA required",
          description: "Enter a 6-digit authenticator confirmation code (e.g. 482910).",
          variant: "destructive",
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const accounts = getTenantAccounts(tid);
      const kycRecords = getTenantKyc(tid);
      const nowIso = new Date().toISOString();
      const watermark: SafeExportWatermark | undefined = watermarkEnabled
        ? {
            exportedBy: actorName,
            tenantId: tid,
            exportedAtIso: nowIso,
            piiMode,
            justification: justification.trim() || undefined,
          }
        : undefined;

      const canonicalRows: CanonicalTraderRecord[] = targetTraders.map((trader) => {
        const traderAccounts = accounts.filter((a) => a.traderId === trader.id);
        const kyc = kycRecords.find((k) => k.traderId === trader.id);
        const payouts = getTraderPayouts(trader.id);
        const raw = enrichTraderToCanonical28({
          trader,
          effectiveStatus: effectiveTraderStatus(trader),
          accounts: traderAccounts,
          kyc,
          payouts,
        });
        return applyPiiMasking(raw, piiMode === "masked");
      });

      const dateTag = nowIso.slice(0, 10);
      const baseName = `traders-${scope}-${preset}-${dateTag}`;
      let downloadBlob: Blob | Uint8Array | string = "";
      let fileName = `${baseName}.csv`;
      let mime = "text/csv;charset=utf-8;";
      let payloadForHash: string | Uint8Array = "";
      let jobFormat: "CSV" | "XLSX" | "JSONL" | "ZIP" = "CSV";

      if (format === "csv") {
        const csv = buildSafeCsvString(canonicalRows, resolvedColumns, watermark);
        payloadForHash = csv;
        downloadBlob = "\uFEFF" + csv;
        fileName = `${baseName}.csv`;
        mime = "text/csv;charset=utf-8;";
        jobFormat = "CSV";
      } else if (format === "jsonl") {
        const jsonl = buildJsonlString(canonicalRows, resolvedColumns, watermark);
        payloadForHash = jsonl;
        downloadBlob = jsonl;
        fileName = `${baseName}.jsonl`;
        mime = "application/x-ndjson;charset=utf-8;";
        jobFormat = "JSONL";
      } else if (format === "xlsx") {
        const headers = resolvedColumns.map((c) => c.header);
        const sheetRows = canonicalRows.map((row) =>
          resolvedColumns.map((c) => c.value(row)),
        );
        const totalEquity = canonicalRows.reduce((s, r) => s + r.equity, 0);
        const totalPnl = canonicalRows.reduce((s, r) => s + r.total_pnl, 0);
        const xlsxBytes = await buildXlsxUint8Array([
          { name: "Traders", headers, rows: sheetRows },
          {
            name: "Summary & Watermark",
            headers: ["Metric", "Value"],
            rows: [
              ["Exported By", actorName],
              ["Tenant ID", tid],
              ["Timestamp (UTC)", nowIso],
              ["PII Policy", piiMode],
              ["Row Count", canonicalRows.length],
              ["Aggregate Equity (USD)", totalEquity],
              ["Aggregate P&L (USD)", totalPnl],
              ["Justification", justification.trim() || "Standard operational export"],
            ],
          },
        ]);
        payloadForHash = xlsxBytes;
        downloadBlob = xlsxBytes;
        fileName = `${baseName}.xlsx`;
        mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        jobFormat = "XLSX";
      } else {
        // Round-Trip Migration ZIP: canonical CSV + multi-sheet XLSX + SHA-256 manifest
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        const csv = buildSafeCsvString(canonicalRows, resolvedColumns, watermark);
        const xlsxBytes = await buildXlsxUint8Array([
          {
            name: "Traders",
            headers: resolvedColumns.map((c) => c.header),
            rows: canonicalRows.map((row) => resolvedColumns.map((c) => c.value(row))),
          },
        ]);
        const csvHash = await computeSha256Hex(csv);
        const xlsxHash = await computeSha256Hex(xlsxBytes);
        const manifest = JSON.stringify(
          {
            schema: "pfaas.roundtrip.migration-bundle.v1",
            generatedAtUtc: nowIso,
            exportedBy: actorName,
            tenantId: tid,
            piiMode,
            passwordProtectedPolicy: passwordProtectZip,
            rowCount: canonicalRows.length,
            columns: resolvedColumns.map((c) => c.key),
            checksums: {
              "traders-canonical.csv": csvHash,
              "traders-canonical.xlsx": xlsxHash,
            },
          },
          null,
          2,
        );
        zip.file("traders-canonical.csv", "\uFEFF" + csv);
        zip.file("traders-canonical.xlsx", xlsxBytes);
        zip.file("manifest-sha256.json", manifest);
        const zipBytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
        payloadForHash = zipBytes;
        downloadBlob = zipBytes;
        fileName = `${baseName}-migration-bundle.zip`;
        mime = "application/zip";
        jobFormat = "ZIP";
      }

      const sha256 = await computeSha256Hex(payloadForHash);

      recordAudit({
        action: routesToAsyncQueue
          ? "Queued async trader export job"
          : "Exported trader cohort",
        entity: "trader-export",
        entityId: fileName,
        module: "trading",
        severity: piiMode === "unmasked" || canonicalRows.length > STEP_UP_ROW_THRESHOLD ? "critical" : "warning",
        summary: `${sourceLabel}: ${canonicalRows.length} rows (${jobFormat}, preset=${preset}, PII=${piiMode}, filters=[${activeFilterSummary}], sha256=${sha256.slice(0, 12)}…)${justification.trim() ? ` · reason: ${justification.trim()}` : ""}`,
      });

      if (routesToAsyncQueue) {
        const inlineStr =
          typeof downloadBlob === "string"
            ? downloadBlob
            : undefined;
        enqueueDataJob({
          tenantId: tid,
          direction: "export",
          title: `${sourceLabel} — ${EXPORT_COLUMN_PRESETS[preset].label}`,
          format: jobFormat,
          totalRows: canonicalRows.length,
          actor: actorName,
          piiMode,
          justification: justification.trim() || "Queued background export",
          passwordProtected: format === "migration_zip" && passwordProtectZip,
          watermarkTag: watermarkEnabled ? `${actorName} · ${nowIso}` : undefined,
          sha256,
          fileName,
          inlinePayload: inlineStr,
          inlineMime: mime,
          immediateReady: true,
        });
        toast({
          title: "Export queued in Data Jobs Center",
          description: `${fileName} (${canonicalRows.length} rows) is ready with a 15-minute signed download link and SHA-256 verification.`,
        });
        onOpenChange(false);
        navigate("data-jobs");
        return;
      }

      triggerBrowserDownload(fileName, downloadBlob, mime);
      // Also record a ready receipt in Data Jobs for download auditability
      enqueueDataJob({
        tenantId: tid,
        direction: "export",
        title: `${sourceLabel} (${EXPORT_COLUMN_PRESETS[preset].label})`,
        format: jobFormat,
        totalRows: canonicalRows.length,
        actor: actorName,
        piiMode,
        justification: justification.trim() || "Direct export download",
        passwordProtected: format === "migration_zip" && passwordProtectZip,
        watermarkTag: watermarkEnabled ? `${actorName} · ${nowIso}` : undefined,
        sha256,
        fileName,
        inlinePayload: typeof downloadBlob === "string" ? downloadBlob : undefined,
        inlineMime: mime,
        immediateReady: true,
      });

      toast({
        title: "Trader export downloaded",
        description: `${fileName} (${canonicalRows.length} rows, ${resolvedColumns.length} cols, formula-safe, SHA-256 ${sha256.slice(0, 10)}…).`,
      });
      setStepUpCode("");
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Download className="h-5 w-5 text-emerald-700" />
            Export Traders Builder
          </SheetTitle>
          <SheetDescription>
            Configure scope, schema preset, format, PII governance, and audit watermarking.
            All spreadsheet cells are automatically formula-neutralized.
          </SheetDescription>
        </SheetHeader>

        {!canExport ? (
          <div className="my-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-semibold">
              <Lock className="h-4 w-4" />
              Export permission required
            </div>
            <p className="mt-1">
              Your active role lacks <code className="font-mono">trader.export</code>. Switch to Prop Firm Admin, Risk Manager, Finance Manager, or Marketing Manager to export trader cohorts.
            </p>
          </div>
        ) : (
          <div className="my-5 space-y-5">
            {/* 1. Scope */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                1. Export Scope
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "selected",
                      label: "Selected Rows",
                      count: selectedTraders.length,
                      disabled: selectedTraders.length === 0,
                    },
                    {
                      id: "filtered",
                      label: "Current Filtered View",
                      count: filteredTraders.length,
                      disabled: false,
                    },
                    {
                      id: "segment",
                      label: "Saved / Cohort Segment",
                      count:
                        builtInSegments.find((s) => s.id === segmentId)?.count ?? 0,
                      disabled: false,
                    },
                    {
                      id: "all",
                      label: "All Tenant Traders",
                      count: allTraders.length,
                      disabled: false,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => setScope(item.id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                      scope === item.id
                        ? "border-emerald-600 bg-emerald-50/70 text-emerald-950 font-semibold"
                        : "border-border bg-card hover:bg-muted/50"
                    } ${item.disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    <span>{item.label}</span>
                    <Badge variant="secondary" className="font-mono tabular-nums text-[11px]">
                      {item.count.toLocaleString()}
                    </Badge>
                  </button>
                ))}
              </div>
              {scope === "segment" && (
                <Select value={segmentId} onValueChange={setSegmentId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Choose cohort segment" />
                  </SelectTrigger>
                  <SelectContent>
                    {builtInSegments.map((seg) => (
                      <SelectItem key={seg.id} value={seg.id}>
                        {seg.name} ({seg.count} traders)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* 2. Format */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                2. File Format
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "csv",
                      label: "RFC 4180 CSV",
                      sub: "Formula-safe UTF-8 BOM",
                      icon: FileText,
                    },
                    {
                      id: "xlsx",
                      label: "Multi-Sheet XLSX",
                      sub: "Traders + Summary tabs",
                      icon: FileSpreadsheet,
                    },
                    {
                      id: "jsonl",
                      label: "JSONL (NDJSON)",
                      sub: "Warehouse / BI streaming",
                      icon: Sparkles,
                    },
                    {
                      id: "migration_zip",
                      label: "Round-Trip Migration ZIP",
                      sub: "CSV + XLSX + SHA-256",
                      icon: Archive,
                    },
                  ] as const
                ).map((fmt) => {
                  const Icon = fmt.icon;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setFormat(fmt.id)}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                        format === fmt.id
                          ? "border-emerald-600 bg-emerald-50/70"
                          : "border-border bg-card hover:bg-muted/50"
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <div>
                        <p className="text-xs font-semibold">{fmt.label}</p>
                        <p className="text-[11px] text-muted-foreground">{fmt.sub}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Column Preset */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                3. Column Schema Preset
              </Label>
              <Select
                value={preset}
                onValueChange={(v) => setPreset(v as ExportColumnPresetId)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(EXPORT_COLUMN_PRESETS) as ExportColumnPresetId[]).map(
                    (id) => (
                      <SelectItem key={id} value={id}>
                        {EXPORT_COLUMN_PRESETS[id].label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              <div className="rounded-lg bg-muted/50 p-2.5 text-[11px] text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {resolvedColumns.length} columns included:
                </span>{" "}
                {resolvedColumns.map((c) => c.key).join(", ")}
              </div>
            </div>

            {/* 4. PII Governance & Watermarking */}
            <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span className="text-xs font-semibold">PII Governance &amp; Security</span>
                </div>
                <Badge
                  variant={piiMode === "unmasked" ? "destructive" : "secondary"}
                  className="text-[10px]"
                >
                  {piiMode === "unmasked" ? "Unmasked PII" : "Masked PII (Default)"}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPiiMode("masked")}
                  className={`rounded-lg border px-3 py-2 text-left text-xs cursor-pointer ${
                    piiMode === "masked"
                      ? "border-emerald-600 bg-emerald-50/70 font-semibold"
                      : "border-border bg-card"
                  }`}
                >
                  Masked PII
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    a***@domain.com · ***-4912
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canExportPii}
                  title={
                    canExportPii
                      ? "Export raw email and phone (requires justification + 2FA)"
                      : "Requires Trader Data Export access"
                  }
                  onClick={() => canExportPii && setPiiMode("unmasked")}
                  className={`rounded-lg border px-3 py-2 text-left text-xs ${
                    piiMode === "unmasked"
                      ? "border-rose-600 bg-rose-50/70 font-semibold"
                      : "border-border bg-card"
                  } ${!canExportPii ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}`}
                >
                  <span className="flex items-center gap-1">
                    {!canExportPii && <Lock className="h-3 w-3" />}
                    Unmasked PII
                  </span>
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {canExportPii
                      ? "Step-up 2FA + Audit required"
                      : "Requires Trader Data Export access"}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-xs font-medium">Embed Admin Watermark</p>
                  <p className="text-[11px] text-muted-foreground">
                    Stamps {actorName} &amp; UTC timestamp into file metadata
                  </p>
                </div>
                <Switch
                  checked={watermarkEnabled}
                  onCheckedChange={setWatermarkEnabled}
                />
              </div>

              {format === "migration_zip" && (
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium">Password-Protected ZIP Policy</p>
                    <p className="text-[11px] text-muted-foreground">
                      Flags bundle for encrypted handoff with SHA-256 manifest
                    </p>
                  </div>
                  <Switch
                    checked={passwordProtectZip}
                    onCheckedChange={setPasswordProtectZip}
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium">Run via Async Background Job Queue</p>
                  <p className="text-[11px] text-muted-foreground">
                    Auto-enabled above {ASYNC_JOB_ROW_THRESHOLD.toLocaleString()} rows · 15-min signed URL
                  </p>
                </div>
                <Switch
                  checked={routesToAsyncQueue}
                  disabled={targetTraders.length > ASYNC_JOB_ROW_THRESHOLD}
                  onCheckedChange={setForceAsyncJob}
                />
              </div>
            </div>

            {/* 5. Mandatory Justification & Step-Up 2FA */}
            {requiresStepUp && (
              <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Step-Up Governance Required ({piiMode === "unmasked" ? "Unmasked PII" : "> 1,000 Rows"})
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="export-justification" className="text-xs">
                    Business Justification (written to immutable audit trail)
                  </Label>
                  <Textarea
                    id="export-justification"
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    placeholder="e.g. Monthly tax & payout reconciliation for licensed accounting partner"
                    rows={2}
                    className="bg-background text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="export-2fa" className="flex items-center gap-1.5 text-xs">
                    <KeyRound className="h-3.5 w-3.5" />
                    6-Digit Step-Up Authenticator Code
                  </Label>
                  <Input
                    id="export-2fa"
                    value={stepUpCode}
                    onChange={(e) => setStepUpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Enter 6-digit code (e.g. 482910)"
                    className="h-9 bg-background font-mono text-xs tracking-widest"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <SheetFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between border-t pt-4">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              <strong className="font-mono tabular-nums text-foreground">
                {targetTraders.length.toLocaleString()}
              </strong>{" "}
              rows · {resolvedColumns.length} cols · Global Audit ON
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!canExport || submitting || targetTraders.length === 0}
              onClick={handleRunExport}
            >
              <Download className="me-1.5 h-3.5 w-3.5" />
              {submitting
                ? "Generating..."
                : routesToAsyncQueue
                ? "Queue Async Export"
                : `Export ${format.toUpperCase()}`}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
