"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { usePayouts, type PlatformPayout } from "@/lib/platform/payout-store";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  DollarSign,
  Download,
  Eye,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { downloadText, sha256Hex } from "./bundle-utils";

function hasAuditorEvidence(p: PlatformPayout): boolean {
  return Boolean(
    p.evidence?.type ||
      p.notes?.trim() ||
      (p.evidenceAttachments && p.evidenceAttachments.length > 0) ||
      p.holdReason?.trim() ||
      (p.docRequests && p.docRequests.length > 0),
  );
}

const PAYOUT_STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info"> = {
  paid: "success",
  approved: "info",
  processing: "info",
  pending: "warning",
  "on-hold": "warning",
  failed: "danger",
  rejected: "danger",
  cancelled: "danger",
};

function formatMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toLocaleString()}`;
  }
}

export function PayoutAuditorEvidencePackPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";

  const payouts = usePayouts();
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [evidenceMode, setEvidenceMode] = useState<"evidence_only" | "all">("evidence_only");
  const [inspectedPayout, setInspectedPayout] = useState<PlatformPayout | null>(null);
  const [verifiedDigest, setVerifiedDigest] = useState<string | null>(null);

  // Scoped denominator pool (filtered by tenant + status only)
  const scopedPool = useMemo(() => {
    return payouts.filter((p) => {
      if (tenantFilter !== "all" && p.tenantId !== tenantFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      return true;
    });
  }, [payouts, tenantFilter, statusFilter]);

  const scopedEvidenceRows = useMemo(
    () => scopedPool.filter(hasAuditorEvidence),
    [scopedPool],
  );

  const displayedRows = useMemo(
    () => (evidenceMode === "evidence_only" ? scopedEvidenceRows : scopedPool),
    [evidenceMode, scopedEvidenceRows, scopedPool],
  );

  const certifiedVolume = useMemo(
    () => scopedEvidenceRows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [scopedEvidenceRows],
  );

  const coverageRate =
    scopedPool.length > 0
      ? Math.round((scopedEvidenceRows.length / scopedPool.length) * 100)
      : 0;

  const statuses = useMemo(
    () => Array.from(new Set(payouts.map((p) => p.status))).sort(),
    [payouts],
  );

  const columns: Column<PlatformPayout>[] = useMemo(() => {
    return [
      {
        key: "reference",
        header: "Reference",
        cell: (e) => <span className="font-mono text-xs font-medium">{e.reference}</span>,
        sortValue: (e) => e.reference,
      },
      {
        key: "status",
        header: "Status",
        cell: (e) => (
          <StatusBadge tone={PAYOUT_STATUS_TONE[e.status] ?? "info"}>
            {e.status.replace("-", " ")}
          </StatusBadge>
        ),
        sortValue: (e) => e.status,
      },
      {
        key: "tenant",
        header: "Tenant",
        cell: (e) => <span className="text-sm font-medium">{e.tenantName ?? e.tenantId}</span>,
        sortValue: (e) => e.tenantName ?? e.tenantId,
      },
      {
        key: "trader",
        header: "Trader",
        cell: (e) => <span className="text-sm">{e.traderName}</span>,
        sortValue: (e) => e.traderName,
      },
      {
        key: "amount",
        header: "Amount",
        numeric: true,
        cell: (e) => (
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatMoney(e.amount, e.currency)}
          </span>
        ),
        sortValue: (e) => e.amount,
      },
      {
        key: "method",
        header: "Method",
        cell: (e) => (
          <Badge variant="outline" className="text-[10px] capitalize">
            {e.method ?? e.beneficiary?.type ?? "wire"}
          </Badge>
        ),
        sortValue: (e) => e.method ?? "",
      },
      {
        key: "date",
        header: "Date",
        cell: (e) => (
          <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            {e.createdAt ? new Date(e.createdAt).toLocaleDateString() : "—"}
          </span>
        ),
        sortValue: (e) => e.createdAt ?? "",
      },
      {
        key: "evidence",
        header: "Evidence",
        cell: (e) => {
          const tags: string[] = [];
          if (e.evidence?.type) tags.push(e.evidence.type);
          if (e.evidenceAttachments?.length) {
            tags.push(`${e.evidenceAttachments.length} attachment(s)`);
          }
          if (e.docRequests?.length) tags.push(`${e.docRequests.length} doc req`);
          if (e.holdReason) tags.push("hold reason");
          if (e.notes?.trim()) tags.push("notes");
          return tags.length > 0 ? (
            <div className="flex max-w-[200px] flex-wrap gap-1">
              {tags.slice(0, 2).map((t) => (
                <Badge key={t} variant="secondary" className="text-[10px]">
                  {t}
                </Badge>
              ))}
              {tags.length > 2 ? (
                <Badge variant="secondary" className="text-[10px]">
                  +{tags.length - 2}
                </Badge>
              ) : null}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">None</span>
          );
        },
        sortValue: (e) => (hasAuditorEvidence(e) ? 1 : 0),
      },
      {
        key: "actions",
        header: "Preview",
        cell: (e) => (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(ev) => {
              ev.stopPropagation();
              setVerifiedDigest(null);
              setInspectedPayout(e);
            }}
          >
            <Eye className="h-3.5 w-3.5" /> Inspect
          </Button>
        ),
      },
    ];
  }, []);

  const handleExportCsv = () => {
    exportToCsv(
      displayedRows,
      [
        { key: "reference", header: "Reference", value: (e) => e.reference },
        { key: "status", header: "Status", value: (e) => e.status },
        { key: "tenant", header: "Tenant", value: (e) => e.tenantName ?? e.tenantId },
        { key: "trader", header: "Trader", value: (e) => e.traderName },
        { key: "amount", header: "Amount", value: (e) => e.amount },
        { key: "currency", header: "Currency", value: (e) => e.currency },
        { key: "method", header: "Method", value: (e) => e.method ?? "" },
        { key: "date", header: "Requested At", value: (e) => e.createdAt ?? "" },
        { key: "evidenceType", header: "Evidence Type", value: (e) => e.evidence?.type ?? "" },
        { key: "evidenceRef", header: "Evidence Ref", value: (e) => e.evidence?.reference ?? "" },
        {
          key: "attachments",
          header: "Attachments",
          value: (e) => e.evidenceAttachments?.length ?? 0,
        },
        { key: "holdReason", header: "Hold Reason", value: (e) => e.holdReason ?? "" },
        { key: "notes", header: "Notes", value: (e) => e.notes ?? "" },
      ],
      `auditor-evidence-pack-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.evidence_pack.exported",
      target: "auditor-evidence-pack",
      severity: "info",
      detail: `Exported auditor evidence pack CSV (${displayedRows.length} payouts, mode=${evidenceMode}).`,
    });
  };

  const handleDownloadSealedJson = () => {
    const body = {
      schema: "pfaas.auditor-evidence-pack.v1",
      generatedAt: new Date().toISOString(),
      generatedBy: user.email,
      filters: { tenant: tenantFilter, status: statusFilter, evidenceMode },
      scopedTotal: scopedPool.length,
      recordCount: displayedRows.length,
      records: displayedRows,
    };
    const canonical = JSON.stringify(body);
    const sha256 = sha256Hex(canonical);
    const sealed = JSON.stringify({ ...body, sealedSha256: sha256 }, null, 2);
    const filename = `pfaas-sealed-evidence-pack-${new Date().toISOString().slice(0, 10)}.json`;
    downloadText(sealed, filename, "application/json");
    recordAudit({
      actor: user.name,
      action: "payout.evidence_pack.sealed_json",
      target: "auditor-evidence-pack",
      severity: "info",
      detail: `Downloaded SHA-256 sealed evidence pack (${displayedRows.length} records, sha256=${sha256.slice(0, 16)}…).`,
    });
    toast({
      title: "SHA-256 Sealed Evidence Pack downloaded",
      description: `Digest ${sha256.slice(0, 16)}… covers ${displayedRows.length} payout records.`,
    });
  };

  const handleVerifyRowDigest = (p: PlatformPayout) => {
    const canonical = JSON.stringify({
      id: p.id,
      reference: p.reference,
      amount: p.amount,
      currency: p.currency,
      evidence: p.evidence ?? null,
      notes: p.notes ?? null,
      attachments: p.evidenceAttachments?.map((a) => a.checksum) ?? [],
    });
    const digest = sha256Hex(canonical);
    setVerifiedDigest(digest);
    toast({
      title: "SHA-256 digest computed",
      description: `Verified ${p.reference}: ${digest.slice(0, 16)}….`,
    });
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  coverageRate >= 50
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    coverageRate >= 50
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {coverageRate}% evidence coverage in current scope
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Auditor Evidence Pack
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect payout settlement proofs, compliance attachments, and operator notes, then export CSV registers or SHA-256 sealed JSON packages for external auditors.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={displayedRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              onClick={handleDownloadSealedJson}
              disabled={displayedRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Download Sealed JSON
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Evidence pack metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Scoped Payouts</span>
              <DollarSign className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {scopedPool.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {payouts.length} total platform payouts
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Evidenced Rows</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  scopedEvidenceRows.length > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {scopedEvidenceRows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Proofs, attachments, notes, or holds
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Coverage Rate</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {coverageRate}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Evidenced ÷ scoped payouts
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Certified Payout Volume</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatMoney(certifiedVolume)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Total value backed by evidence
            </p>
          </div>
        </section>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border bg-muted/30 p-0.5">
            <Button
              size="sm"
              variant={evidenceMode === "evidence_only" ? "default" : "ghost"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setEvidenceMode("evidence_only")}
            >
              Evidence only
            </Button>
            <Button
              size="sm"
              variant={evidenceMode === "all" ? "default" : "ghost"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setEvidenceMode("all")}
            >
              All payouts
            </Button>
          </div>

          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="h-8 w-48 text-xs" aria-label="Filter by tenant">
              <SelectValue placeholder="All tenants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {tenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {statuses.map((st) => (
                <SelectItem key={st} value={st} className="capitalize">
                  {st.replace("-", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {(tenantFilter !== "all" || statusFilter !== "all" || evidenceMode !== "evidence_only") ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                setTenantFilter("all");
                setStatusFilter("all");
                setEvidenceMode("evidence_only");
              }}
            >
              Reset filters
            </Button>
          ) : null}
        </div>

        <Card className="min-w-0">
          <CardContent className="overflow-x-auto p-0">
            <DataTable
              columns={columns}
              data={displayedRows}
              rowKey={(e) => e.id}
              onRowClick={(e) => {
                setVerifiedDigest(null);
                setInspectedPayout(e);
              }}
              pageSize={25}
              searchableText={(e) => `${e.reference} ${e.traderName} ${e.tenantName ?? e.tenantId} ${e.notes ?? ""}`}
              emptyTitle="No auditor-ready entries"
              emptyDescription="No payout entries match the current filters."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Inline Evidence Preview Sheet */}
      <Sheet
        open={inspectedPayout !== null}
        onOpenChange={(open) => {
          if (!open) {
            setInspectedPayout(null);
            setVerifiedDigest(null);
          }
        }}
      >
        <SheetContent size="lg">
          {inspectedPayout ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base">{inspectedPayout.reference}</span>
                  <StatusBadge tone={PAYOUT_STATUS_TONE[inspectedPayout.status] ?? "info"}>
                    {inspectedPayout.status.replace("-", " ")}
                  </StatusBadge>
                  <DrawerCopyButton
                    value={inspectedPayout.reference}
                    label="Copy Ref"
                    toastTitle="Payout reference copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </SheetTitle>
                <SheetDescription>
                  {inspectedPayout.tenantName ?? inspectedPayout.tenantId} · {inspectedPayout.traderName} ·{" "}
                  {formatMoney(inspectedPayout.amount, inspectedPayout.currency)}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Method</p>
                    <p className="mt-0.5 capitalize font-medium">
                      {inspectedPayout.method ?? inspectedPayout.beneficiary?.type ?? "wire"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Requested At</p>
                    <p className="mt-0.5 tabular-nums">
                      {inspectedPayout.createdAt
                        ? new Date(inspectedPayout.createdAt).toLocaleString()
                        : "—"}
                    </p>
                  </div>
                  {inspectedPayout.evidence ? (
                    <>
                      <div>
                        <p className="text-muted-foreground">Settlement Proof</p>
                        <p className="mt-0.5 font-medium">{inspectedPayout.evidence.type}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Proof Reference</p>
                        <p className="mt-0.5 break-all font-mono">
                          {inspectedPayout.evidence.reference}
                        </p>
                      </div>
                    </>
                  ) : null}
                </div>

                {inspectedPayout.holdReason ? (
                  <div className="rounded-md border border-amber-600/30 bg-amber-500/10 p-3">
                    <p className="font-medium text-amber-900 dark:text-amber-300">Hold Reason</p>
                    <p className="mt-1 text-foreground">{inspectedPayout.holdReason}</p>
                  </div>
                ) : null}

                {inspectedPayout.notes ? (
                  <div className="space-y-1">
                    <p className="font-medium text-muted-foreground">Operator Notes</p>
                    <p className="rounded-md border bg-card p-3 text-sm">{inspectedPayout.notes}</p>
                  </div>
                ) : null}

                {inspectedPayout.evidenceAttachments?.length ? (
                  <div className="space-y-2">
                    <p className="font-medium text-muted-foreground">
                      Compliance Attachments ({inspectedPayout.evidenceAttachments.length})
                    </p>
                    {inspectedPayout.evidenceAttachments.map((att) => (
                      <div key={att.id} className="rounded-md border p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-medium">
                            <FileText className="h-3.5 w-3.5 text-primary" />
                            {att.filename}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {att.fileSize}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">{att.summary}</p>
                        <p className="font-mono text-[10px] text-muted-foreground break-all">
                          checksum: {att.checksum}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}

                {inspectedPayout.resolutionTimeline?.length ? (
                  <div className="space-y-2">
                    <p className="font-medium text-muted-foreground">Resolution Timeline</p>
                    <div className="space-y-2 border-s-2 border-border ps-3">
                      {inspectedPayout.resolutionTimeline.map((ev) => (
                        <div key={ev.id} className="space-y-0.5">
                          <p className="font-medium">{ev.label}</p>
                          <p className="text-muted-foreground">{ev.detail}</p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {ev.actor} · {new Date(ev.at).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <Separator />

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-muted-foreground">Cryptographic Integrity</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      onClick={() => handleVerifyRowDigest(inspectedPayout)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify SHA-256
                    </Button>
                  </div>
                  {verifiedDigest ? (
                    <div className="flex items-start justify-between gap-2 rounded-md border border-emerald-600/30 bg-emerald-500/10 p-2.5 font-mono text-[10px] break-all text-emerald-900 dark:text-emerald-300">
                      <span>sha256: {verifiedDigest}</span>
                      <DrawerCopyButton
                        value={verifiedDigest}
                        iconOnly
                        variant="ghost"
                        toastTitle="SHA-256 digest copied"
                        className="h-6 w-6 shrink-0"
                      />
                    </div>
                  ) : null}
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedPayout(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const id = inspectedPayout.id;
                    setInspectedPayout(null);
                    navigate("payout-detail", { payoutId: id });
                  }}
                >
                  Open Full Payout Detail
                  <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
