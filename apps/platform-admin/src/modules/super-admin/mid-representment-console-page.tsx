"use client";

import { useMemo, useState } from "react";
import {
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileCheck,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Vault,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  computeRepresentmentStrength,
  evaluateMidHealth,
  type ChargebackRepresentmentCase,
  type EvaluatedMidHealth,
  type MerchantMidRoute,
} from "@/lib/platform/prop-ops-logic";
import {
  submitRepresentmentPack,
  toggleRepresentmentArtifact,
  updateMidRouteConfig,
  updatePreDisputeRule,
  usePropOpsStore,
} from "@/lib/platform/prop-ops-store";

interface MidRow {
  mid: MerchantMidRoute;
  health: EvaluatedMidHealth;
}

const EVIDENCE_LABELS: Array<{
  key: keyof ChargebackRepresentmentCase["evidence"];
  label: string;
  detail: string;
}> = [
  {
    key: "checkoutIpDeviceLog",
    label: "Checkout IP, ASN & Device Fingerprint",
    detail: "Proves cardholder session origin and 3DS/AVS authentication match",
  },
  {
    key: "ruleVersionSigned",
    label: "Timestamped Rule-Version Snapshot Hash",
    detail: "Cryptographic ToS & simulated-evaluation acknowledgment signed at checkout",
  },
  {
    key: "kycIdentityMatch",
    label: "KYC / Government ID Verification Match",
    detail: "Confirms verified cardholder identity matches funded trader profile",
  },
  {
    key: "terminalExecutionLog",
    label: "Trading Terminal Login & Order Execution Log",
    detail: "Demonstrates digital service delivery & active order placement post-purchase",
  },
  {
    key: "descriptorMatched",
    label: "Billing Descriptor & Receipt Delivery Log",
    detail: "Matches card statement descriptor with checkout confirmation email",
  },
];

export function MidRepresentmentConsolePage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const { midRoutes, rdrRules, representmentCases } = usePropOpsStore();

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [failoverMidTarget, setFailoverMidTarget] = useState<MerchantMidRoute | null>(null);

  const evaluatedMids = useMemo<MidRow[]>(
    () =>
      midRoutes.map((mid) => ({
        mid,
        health: evaluateMidHealth(mid),
      })),
    [midRoutes],
  );

  const summary = useMemo(() => {
    const activeMids = midRoutes.filter((m) => m.status === "active").length;
    const totalRdrDeflected = rdrRules.reduce((s, r) => s + r.deflectedCount30d, 0);
    const totalSavedFees = rdrRules.reduce((s, r) => s + r.savedChargebackFeesUsd, 0);
    const openCases = representmentCases.filter(
      (c) => c.status === "gathering_evidence" || c.status === "ready_to_submit",
    ).length;
    const avgSoftDeclineRecovery =
      midRoutes.length > 0
        ? Math.round(
            (midRoutes.reduce((s, m) => s + m.softDeclineRecoveryPct, 0) / midRoutes.length) * 10,
          ) / 10
        : 0;
    return {
      activeMids,
      totalRdrDeflected,
      totalSavedFees,
      openCases,
      avgSoftDeclineRecovery,
    };
  }, [midRoutes, rdrRules, representmentCases]);

  const selectedCase =
    representmentCases.find((c) => c.id === selectedCaseId) ?? null;
  const selectedCaseStrength = selectedCase
    ? computeRepresentmentStrength(selectedCase)
    : null;

  const backupForFailover = useMemo(() => {
    if (!failoverMidTarget) return null;
    return (
      midRoutes.find(
        (m) =>
          m.tenantId === failoverMidTarget.tenantId &&
          m.id !== failoverMidTarget.id &&
          m.status !== "suspended",
      ) ?? null
    );
  }, [failoverMidTarget, midRoutes]);

  const handleExportCsv = () => {
    exportToCsv(
      evaluatedMids,
      [
        { key: "tenant", header: "Prop Firm", value: (r) => r.mid.tenantName },
        { key: "mid", header: "MID Code", value: (r) => r.mid.midCode },
        { key: "acquirer", header: "Acquirer", value: (r) => r.mid.acquirer },
        { key: "descriptor", header: "Statement Descriptor", value: (r) => r.mid.statementDescriptor },
        { key: "priority", header: "Cascade Priority", value: (r) => r.mid.cascadePriority },
        { key: "capUtil", header: "Cap Utilization %", value: (r) => r.health.capUtilizationPct },
        { key: "deflection", header: "RDR/Ethoca Deflection %", value: (r) => r.health.deflectionRatePct },
        { key: "cbRatio", header: "Net Chargeback Ratio %", value: (r) => r.health.netChargebackRatioPct },
        { key: "status", header: "Status", value: (r) => r.mid.status },
      ],
      `mid-cascading-orchestration-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const midColumns: Column<MidRow>[] = [
    {
      key: "mid",
      header: "MID & Statement Descriptor",
      sortValue: (r) => r.mid.tenantName,
      cell: ({ mid }) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{mid.tenantName}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              P{mid.cascadePriority}
            </Badge>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {mid.midCode} · {mid.acquirer} · {mid.statementDescriptor}
          </p>
        </div>
      ),
    },
    {
      key: "cap",
      header: "Monthly Volume Cap",
      sortValue: (r) => r.health.capUtilizationPct,
      cell: ({ mid, health }) => (
        <div className="w-36 space-y-1">
          <div className="flex justify-between font-mono text-[11px] tabular-nums">
            <span>{formatCurrency(mid.monthlyProcessedUsd)}</span>
            <span className="text-muted-foreground">{health.capUtilizationPct}%</span>
          </div>
          <Progress value={Math.min(100, health.capUtilizationPct)} className="h-1.5" />
        </div>
      ),
    },
    {
      key: "recovery",
      header: "Soft-Decline Cascade",
      numeric: true,
      sortValue: (r) => r.mid.softDeclineRecoveryPct,
      cell: ({ mid }) => (
        <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
          +{mid.softDeclineRecoveryPct.toFixed(1)}%
        </span>
      ),
    },
    {
      key: "deflection",
      header: "RDR/Ethoca vs CB",
      numeric: true,
      sortValue: (r) => r.health.netChargebackRatioPct,
      cell: ({ mid, health }) => (
        <div className="font-mono text-xs tabular-nums">
          <div
            className={cn(
              "font-semibold",
              health.netChargebackRatioPct >= 0.85
                ? "text-rose-700 dark:text-rose-400"
                : "text-foreground",
            )}
          >
            {health.netChargebackRatioPct.toFixed(2)}% net CB
          </div>
          <div className="text-[10.5px] text-muted-foreground">
            {mid.rdrEthocaAlerts30d} deflected ({health.deflectionRatePct}%)
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Routing Health",
      sortValue: (r) => r.health.routingHealth,
      cell: ({ health }) => (
        <StatusBadge
          tone={
            health.routingHealth === "suspended" || health.routingHealth === "cap_reached"
              ? "danger"
              : health.routingHealth === "cascade_warning"
                ? "warning"
                : "success"
          }
        >
          {health.routingHealth.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: ({ mid }) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {canManage && mid.status !== "suspended" ? (
            <>
              {mid.status === "standby" ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    updateMidRouteConfig(mid.id, { status: "active", cascadePriority: 1 }, user.name);
                    toast({
                      title: `Promoted ${mid.midCode}`,
                      description: `${mid.acquirer} is now active Priority-1 primary MID for ${mid.tenantName}.`,
                    });
                  }}
                >
                  Promote P1
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setFailoverMidTarget(mid)}
                >
                  <ArrowRightLeft className="me-1 h-3 w-3" /> Failover
                </Button>
              )}
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {mid.status === "suspended" ? "Suspended" : "Read-only"}
            </span>
          )}
        </div>
      ),
    },
  ];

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
                  summary.openCases > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.openCases > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.openCases} active representment case{summary.openCases === 1 ? "" : "s"} ·{" "}
                {summary.totalRdrDeflected} pre-dispute alerts deflected (30d)
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                MID Cascading, Verifi RDR / Ethoca &amp; Representment
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Orchestrate multi-acquirer Merchant ID load balancing and soft-decline cascading, automate Visa Verifi RDR &amp; Mastercard Ethoca pre-dispute deflection, and assemble CE 3.0 evidence packs.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export MIDs
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("fleet-vamp-reserves")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Vault className="h-3.5 w-3.5" /> VAMP &amp; Reserves
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("marketing-rule-compliance")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <FileCheck className="h-3.5 w-3.5" /> Rule Snapshots
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="MID and representment metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Acquiring MIDs</span>
              <CreditCard className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.activeMids} / {midRoutes.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Multi-acquirer cascade pools live
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Avg Soft-Decline Recovery
              </span>
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              +{summary.avgSoftDeclineRecovery}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Rescued checkouts via P2/P3 cascade
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                RDR / Ethoca Deflected (30d)
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.totalRdrDeflected}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatCurrency(summary.totalSavedFees)} saved in CB penalties
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Open Representment Cases
              </span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.openCases}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Compelling Evidence 3.0 packs in flight
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Multi-MID Smart Cascading Table ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Multi-MID Volume Caps, Statement Descriptors &amp; Smart Cascading
            </CardTitle>
            <CardDescription>
              Automatically cascade soft-declines and cap-bound traffic to secondary acquirers. Emergency MID suspension and failover routes through two-operator approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={midColumns}
              data={evaluatedMids}
              rowKey={(r) => r.mid.id}
              searchableText={(r) =>
                `${r.mid.tenantName} ${r.mid.midCode} ${r.mid.acquirer} ${r.mid.statementDescriptor}`
              }
              searchPlaceholder="Search firm, MID code, acquirer, or descriptor…"
              pageSize={10}
              emptyTitle="No MID routes configured"
              emptyDescription="Add acquirer MID routes to enable multi-MID smart cascading."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Verifi RDR & Ethoca Pre-Dispute Auto-Resolution Rules ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Visa Verifi RDR &amp; Mastercard Ethoca Pre-Dispute Deflection Rules
            </CardTitle>
            <CardDescription>
              Intercept cardholder disputes before they convert into formal chargebacks that count against Visa VAMP (0.90%) and Mastercard ECP ratios.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Prop Firm</TableHead>
                  <TableHead>Alert Network</TableHead>
                  <TableHead>Auto-Refund Ceiling (USD)</TableHead>
                  <TableHead className="text-end">Deflected (30d)</TableHead>
                  <TableHead className="text-end">CB Penalties Saved</TableHead>
                  <TableHead className="text-end">Auto-Deflect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rdrRules.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell className="font-medium text-foreground">{rule.tenantName}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10.5px]">
                        {rule.network}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={50}
                          max={2500}
                          step={25}
                          disabled={!canManage}
                          defaultValue={rule.autoRefundMaxUsd}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val >= 50 && val !== rule.autoRefundMaxUsd) {
                              updatePreDisputeRule(rule.id, { autoRefundMaxUsd: Math.round(val) }, user.name);
                              toast({
                                title: "Pre-dispute ceiling updated",
                                description: `${rule.tenantName} ${rule.network} auto-refund cap set to $${Math.round(val)}.`,
                              });
                            }
                          }}
                          className="h-8 w-28 font-mono text-xs tabular-nums"
                          aria-label={`Auto-refund ceiling for ${rule.tenantName} ${rule.network}`}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {rule.deflectedCount30d}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(rule.savedChargebackFeesUsd)}
                    </TableCell>
                    <TableCell className="text-end">
                      <Switch
                        checked={rule.enabled}
                        disabled={!canManage}
                        aria-label={`Toggle ${rule.network} for ${rule.tenantName}`}
                        onCheckedChange={(checked) => {
                          updatePreDisputeRule(rule.id, { enabled: checked }, user.name);
                          toast({
                            title: checked ? "Pre-dispute auto-deflection enabled" : "Pre-dispute auto-deflection paused",
                            description: `${rule.network} updated for ${rule.tenantName}.`,
                          });
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Compelling Evidence 3.0 Representment Workbench ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Chargeback Representment Queue (Compelling Evidence 3.0)
            </CardTitle>
            <CardDescription>
              Click any dispute case to inspect and attach immutable Rule-Version Snapshot hashes, KYC matches, checkout IP/device logs, and trading terminal execution proof before the issuer deadline.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Case &amp; Trader</TableHead>
                  <TableHead>Network / Reason</TableHead>
                  <TableHead className="text-end">Amount</TableHead>
                  <TableHead>CE 3.0 Completeness</TableHead>
                  <TableHead className="text-end">Issuer SLA</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Evidence Pack</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {representmentCases.map((c) => {
                  const strength = computeRepresentmentStrength(c);
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-mono text-xs font-semibold text-foreground">{c.id}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.tenantName} · {c.traderEmail}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{c.network}</div>
                        <div className="text-[11px] text-muted-foreground">{c.reasonCode}</div>
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs font-semibold tabular-nums">
                        {formatCurrency(c.amountUsd)}
                      </TableCell>
                      <TableCell>
                        <div className="w-28 space-y-1">
                          <div className="flex justify-between font-mono text-[11px] tabular-nums">
                            <span>
                              {strength.completedArtifacts}/{strength.totalArtifacts}
                            </span>
                            <span>{strength.completenessPct}%</span>
                          </div>
                          <Progress value={strength.completenessPct} className="h-1.5" />
                        </div>
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        <span
                          className={cn(
                            strength.urgency !== "normal" &&
                              "font-semibold text-rose-700 dark:text-rose-400",
                          )}
                        >
                          {c.dueInDays}d left
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={
                            c.status === "won" || c.status === "submitted_to_issuer"
                              ? "success"
                              : c.status === "ready_to_submit"
                                ? "info"
                                : "warning"
                          }
                        >
                          {c.status.replace(/_/g, " ")}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-end">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setSelectedCaseId(c.id)}
                        >
                          <FileCheck className="me-1 h-3.5 w-3.5" />
                          Inspect Pack
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Compelling Evidence 3.0 Representment Builder Sheet */}
      <Sheet open={Boolean(selectedCase)} onOpenChange={(o) => !o && setSelectedCaseId(null)}>
        <SheetContent size="lg">
          {selectedCase && selectedCaseStrength ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">
                  Representment Evidence Pack — {selectedCase.id}
                </SheetTitle>
                <SheetDescription>
                  {selectedCase.tenantName} · {selectedCase.network} ({selectedCase.reasonCode}) ·{" "}
                  {formatCurrency(selectedCase.amountUsd)} · MID {selectedCase.midCode}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-xs">
                <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">
                      Linked Immutable Checkout Rule Snapshot
                    </span>
                    <StatusBadge tone={selectedCaseStrength.readyForSubmission ? "success" : "warning"}>
                      {selectedCaseStrength.completenessPct}% Ready
                    </StatusBadge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-primary">
                    {selectedCase.ruleSnapshotHash}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Trader {selectedCase.traderEmail} accepted simulated evaluation terms prior to trade execution.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Compelling Evidence 3.0 Artifacts
                  </Label>
                  {EVIDENCE_LABELS.map((item) => {
                    const checked = selectedCase.evidence[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3 hover:bg-muted/30"
                      >
                        <Checkbox
                          checked={checked}
                          disabled={!canManage || selectedCase.status === "submitted_to_issuer"}
                          onCheckedChange={() => {
                            toggleRepresentmentArtifact(selectedCase.id, item.key, user.name);
                          }}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">{item.label}</p>
                          <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedCaseId(null)}>
                  Close
                </Button>
                {canManage && selectedCase.status !== "submitted_to_issuer" ? (
                  <Button
                    size="sm"
                    disabled={!selectedCaseStrength.readyForSubmission}
                    onClick={() => {
                      submitRepresentmentPack(selectedCase.id, user.name);
                      toast({
                        title: `Representment pack submitted (${selectedCase.id})`,
                        description: `Dispatched ${selectedCaseStrength.completedArtifacts}/5 CE 3.0 artifacts to ${selectedCase.network} issuer.`,
                      });
                      setSelectedCaseId(null);
                    }}
                  >
                    <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                    Submit Pack to {selectedCase.network}
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Two-Operator Emergency MID Failover */}
      <SensitiveActionDialog
        open={failoverMidTarget !== null}
        onOpenChange={(o) => !o && setFailoverMidTarget(null)}
        actionKey="prop_ops.mid_emergency_failover"
        twoOperator
        requireReason
        tenantId={failoverMidTarget?.tenantId}
        title={`Emergency MID Failover — ${failoverMidTarget?.midCode ?? ""}`}
        consequence={
          backupForFailover
            ? `Suspends distressed MID ${failoverMidTarget?.midCode} (${failoverMidTarget?.acquirer}) and promotes backup MID ${backupForFailover.midCode} (${backupForFailover.acquirer}) to Priority-1 primary routing.`
            : `Suspends distressed MID ${failoverMidTarget?.midCode} (${failoverMidTarget?.acquirer}) and shifts checkout traffic to Crypto/Wire fallback.`
        }
        blastRadius={[
          `Tenant: ${failoverMidTarget?.tenantName ?? ""}`,
          `Suspended MID: ${failoverMidTarget?.midCode ?? ""}`,
          backupForFailover
            ? `Promoted Backup MID: ${backupForFailover.midCode}`
            : "No standby card MID — falls back to Crypto/Wire",
        ]}
        approvalPayload={
          failoverMidTarget
            ? {
                suspendMidId: failoverMidTarget.id,
                promoteMidId: backupForFailover?.id ?? "",
              }
            : undefined
        }
        beforeState={
          failoverMidTarget
            ? { primaryMid: failoverMidTarget.midCode, status: failoverMidTarget.status }
            : undefined
        }
        afterState={{
          suspendedMid: failoverMidTarget?.midCode ?? "",
          promotedMid: backupForFailover?.midCode ?? "Crypto/Wire Fallback",
        }}
        onExecute={() => {
          // Executed via applyPropOpsApproval upon second-operator approval.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title: "Emergency MID failover queued",
            description: `Approval request ${req.id} awaits peer Finance sign-off.`,
          });
          setFailoverMidTarget(null);
        }}
      />
    </Page>
  );
}
