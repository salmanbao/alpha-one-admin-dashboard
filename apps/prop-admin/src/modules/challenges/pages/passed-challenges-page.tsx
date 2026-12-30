"use client";

import * as React from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileJson,
  Lock,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { emitLifecycle } from "@pfaas/lifecycle";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
} from "@/lib/platform/mock-data";
import { exportToCsv, triggerBrowserDownload } from "@/lib/platform/export-utils";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { useTraderDeskStore } from "@/lib/platform/trader-desk-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  markFunded,
  markFundingRequested,
  useChallengeFundingMap,
} from "@/modules/challenges/challenge-funding-store";
import {
  effectiveChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";
import {
  buildPassedCertificateJson,
  buildPassedChallengesCsvRows,
  buildPassedChallengeRecords,
  computePassedChallengesMetrics,
  filterAndSortPassedChallenges,
  validateBulkPayoutBatch,
  validatePromoteToFunded,
  type FundingStage,
  type PassedChallengeRecord,
  type PassedSortKey,
  type PassedStageFilter,
} from "@/modules/challenges/passed-challenges-logic";

function stageTone(stage: FundingStage): "success" | "warning" | "danger" | "info" {
  switch (stage) {
    case "funded":
    case "ready_to_fund":
      return "success";
    case "funding_requested":
      return "info";
    case "blocked":
      return "danger";
    default:
      return "warning";
  }
}

function stageLabel(stage: FundingStage): string {
  switch (stage) {
    case "ready_to_fund":
      return "Ready to Fund";
    case "blocked":
      return "Blocked";
    case "funding_requested":
      return "Funding Requested";
    case "funded":
      return "Funded Live";
  }
}

export function PassedChallengesPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? tenant?.name ?? "Prop Firm";
  const currency = runtime.tenant?.currency ?? tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop firm admin";

  const canUpdate = hasPermission(user, "challenge.update");
  const canApprovePayouts = hasPermission(user, "payout.approve");
  const canExport = hasPermission(user, "trader.export") || canUpdate;

  const overrideVersion = useChallengeOverrideVersion();
  const fundingMap = useChallengeFundingMap();
  const deskStore = useTraderDeskStore();
  const bridgeServers = React.useMemo(() => getBridgeServers(), []);

  const rawChallenges = React.useMemo(
    () => getTenantChallenges(tid).map(effectiveChallenge),
    [tid, overrideVersion],
  );
  const kycRecords = React.useMemo(() => getTenantKyc(tid), [tid]);
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);

  const records = React.useMemo(
    () =>
      buildPassedChallengeRecords({
        challenges: rawChallenges,
        fundingMap,
        kycRecords,
        breaches,
        contractRecords: deskStore.contractTaxRecords,
      }),
    [rawChallenges, fundingMap, kycRecords, breaches, deskStore.contractTaxRecords],
  );

  const metrics = React.useMemo(() => computePassedChallengesMetrics(records), [records]);

  const [stageFilter, setStageFilter] = React.useState<PassedStageFilter>("all");
  const [sortKey, setSortKey] = React.useState<PassedSortKey>("stage_priority");
  const [search, setSearch] = React.useState("");

  const visibleRecords = React.useMemo(
    () =>
      filterAndSortPassedChallenges(records, {
        stage: stageFilter,
        query: search,
        sort: sortKey,
      }),
    [records, stageFilter, search, sortKey],
  );

  const visibleIds = React.useMemo(() => visibleRecords.map((r) => r.id), [visibleRecords]);
  const selection = useRowSelection("challenges-passed", visibleIds);

  // Pre-funding Audit & Provisioning Dialog
  const [fundTarget, setFundTarget] = React.useState<PassedChallengeRecord | null>(null);
  const [fundPayoutRef, setFundPayoutRef] = React.useState("");
  const [fundBridgeId, setFundBridgeId] = React.useState(
    () => bridgeServers.find((b) => b.status === "online")?.id ?? bridgeServers[0]?.id ?? "",
  );
  const [fundOverrideKyc, setFundOverrideKyc] = React.useState(false);

  // Guarded Bulk Payout Dialog
  const [bulkTargets, setBulkTargets] = React.useState<PassedChallengeRecord[] | null>(null);
  const [bulkSplitPct, setBulkSplitPct] = React.useState("80");
  const [bulkMethod, setBulkMethod] = React.useState("Bank Transfer");
  const [bulkPhrase, setBulkPhrase] = React.useState("");

  // Single Payout Dialog
  const [payoutTarget, setPayoutTarget] = React.useState<PassedChallengeRecord | null>(null);
  const [payoutSplitPct, setPayoutSplitPct] = React.useState("80");
  const [payoutMethod, setPayoutMethod] = React.useState("Bank Transfer");
  const [payoutNote, setPayoutNote] = React.useState("");

  const openFundDialog = (rec: PassedChallengeRecord) => {
    setFundTarget(rec);
    setFundPayoutRef(rec.payoutRef ?? `FND-${Date.now().toString().slice(-5)}`);
    setFundOverrideKyc(false);
  };

  const selectedBridge = React.useMemo(
    () => bridgeServers.find((b) => b.id === fundBridgeId),
    [bridgeServers, fundBridgeId],
  );

  const handleConfirmFund = () => {
    if (!fundTarget || !canUpdate) return;
    const err = validatePromoteToFunded({
      record: fundTarget,
      payoutRef: fundPayoutRef,
      bridgeId: fundBridgeId,
      bridgeStatus: selectedBridge?.status,
      complianceOverrideKyc: fundOverrideKyc,
    });
    if (err) {
      toast({ title: "Funding blocked", description: err, variant: "destructive" });
      return;
    }
    markFunded(fundTarget.id, {
      payoutRef: fundPayoutRef.trim(),
      traderName: fundTarget.traderName,
      accountSize: fundTarget.accountSize,
    });
    toast({
      title: `Trader funded (${fundTarget.traderName})`,
      description: `${formatCurrency(fundTarget.accountSize, currency)} provisioning started on ${selectedBridge?.name ?? fundBridgeId}.`,
    });
    setFundTarget(null);
  };

  const handleMarkRequested = () => {
    if (!fundTarget || !canUpdate) return;
    markFundingRequested(fundTarget.id);
    toast({
      title: "Moved to Funding Requested",
      description: `${fundTarget.traderName} queued for secondary review.`,
    });
    setFundTarget(null);
  };

  const handleBulkFundCleanSelected = () => {
    if (!canUpdate) return;
    const targets = visibleRecords.filter(
      (r) => selection.isSelected(r.id) && r.fundingStage === "ready_to_fund",
    );
    if (targets.length === 0) {
      toast({
        title: "No clean ready-to-fund rows selected",
        description: "Only Ready to Fund evaluations (KYC approved, 0 breaches) can be bulk funded.",
        variant: "destructive",
      });
      return;
    }
    const ts = Date.now().toString().slice(-4);
    targets.forEach((r, i) => {
      markFunded(r.id, {
        payoutRef: `FND-${ts}-${i + 1}`,
        traderName: r.traderName,
        accountSize: r.accountSize,
      });
    });
    selection.clear();
    toast({
      title: `Funded ${targets.length} evaluation(s)`,
      description: "Live provisioning dispatched for all clean accounts.",
    });
  };

  const openBulkPayoutModal = (subset: PassedChallengeRecord[]) => {
    const eligible = subset.filter((r) => r.payoutEligible);
    setBulkTargets(eligible);
    setBulkSplitPct("80");
    setBulkPhrase("");
  };

  const bulkCheck = React.useMemo(
    () =>
      bulkTargets
        ? validateBulkPayoutBatch({
            targets: bulkTargets,
            splitPct: Number(bulkSplitPct) || 80,
            typedPhrase: bulkPhrase,
          })
        : { expectedPhrase: "", totalPayoutUsd: 0, valid: false, error: null },
    [bulkTargets, bulkSplitPct, bulkPhrase],
  );

  const handleConfirmBulkPayouts = () => {
    if (!canApprovePayouts || !bulkTargets || !bulkCheck.valid) return;
    const pct = Number(bulkSplitPct) || 80;
    const batchTs = Date.now().toString().slice(-5);
    bulkTargets.forEach((r, idx) => {
      const amt = Math.round(r.currentProfit * (pct / 100));
      const ref = `WD-${batchTs}-${idx + 1}`;
      emitLifecycle({
        entity: { kind: "payout", id: ref },
        name: "payout.requested",
        actor: "prop-admin",
        key: `${r.id}:bulk-payout:${ref}`,
        payload: {
          reference: ref,
          traderId: r.traderId,
          traderName: r.traderName,
          amount: amt,
          currency,
          method: bulkMethod.toLowerCase().replace(/\s+/g, "-"),
          note: `Batch profit-split payout (${pct}%) from ${r.name}`,
        },
      });
    });
    recordAudit({
      action: "Bulk issued challenge payouts",
      entity: "payout",
      entityId: `batch-${batchTs}`,
      module: "challenges",
      severity: "warning",
      summary: `Queued ${bulkTargets.length} payout(s) totaling ${formatCurrency(bulkCheck.totalPayoutUsd, currency)} at ${pct}% split by ${actor}`,
    });
    toast({
      title: `Queued ${bulkTargets.length} payout(s)`,
      description: `Total ${formatCurrency(bulkCheck.totalPayoutUsd, currency)} sent to finance intake.`,
    });
    setBulkTargets(null);
    selection.clear();
  };

  const handleConfirmSinglePayout = () => {
    if (!payoutTarget || !canApprovePayouts || !payoutTarget.payoutEligible) return;
    const pct = Number(payoutSplitPct) || 80;
    const amt = Math.max(50, Math.round(payoutTarget.currentProfit * (pct / 100)));
    const ref = `WD-${Date.now().toString().slice(-5)}`;
    emitLifecycle({
      entity: { kind: "payout", id: ref },
      name: "payout.requested",
      actor: "prop-admin",
      key: `${payoutTarget.id}:payout:${ref}`,
      payload: {
        reference: ref,
        traderId: payoutTarget.traderId,
        traderName: payoutTarget.traderName,
        amount: amt,
        currency,
        method: payoutMethod.toLowerCase().replace(/\s+/g, "-"),
        note: payoutNote.trim() || `Passed challenge payout (${pct}%)`,
      },
    });
    recordAudit({
      action: "Issued passed challenge payout",
      entity: "payout",
      entityId: ref,
      module: "challenges",
      severity: "info",
      summary: `${payoutTarget.traderName} — ${formatCurrency(amt, currency)} (${pct}% split) via ${payoutMethod}`,
    });
    toast({
      title: `Payout queued (${ref})`,
      description: `${formatCurrency(amt, currency)} for ${payoutTarget.traderName}.`,
    });
    setPayoutTarget(null);
    setPayoutNote("");
  };

  const handleDownloadCertificate = (rec: PassedChallengeRecord) => {
    const cert = buildPassedCertificateJson(rec, tenantName);
    triggerBrowserDownload(
      `${rec.id}-passed-certificate.json`,
      JSON.stringify(cert, null, 2),
      "application/json;charset=utf-8;",
    );
    toast({ title: "Certificate exported (JSON)", description: `CERT-${rec.id.toUpperCase()}` });
  };

  const handleExportCsv = (onlySelected = false) => {
    if (!canExport) return;
    const rows = onlySelected
      ? visibleRecords.filter((r) => selection.isSelected(r.id))
      : visibleRecords;
    exportToCsv(`passed-challenges-${Date.now()}`, buildPassedChallengesCsvRows(rows));
    recordAudit({
      action: "Exported passed challenges CSV",
      entity: "challenge",
      module: "challenges",
      summary: `Exported ${rows.length} passed evaluation(s) with compliance gates`,
      severity: "info",
    });
    toast({ title: "Passed challenges exported", description: `${rows.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Passed Challenges & Funding Desk"
        description="Pre-funding compliance checks (KYC, risk breaches, signed contract & tax form), bridge-targeted funded account provisioning, passed certificates, and guarded batch payouts."
        icon={Award}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("challenges")} className="gap-1">
              All Challenges <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("challenges-active")} className="gap-1">
              Active Desk <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("provisioning-queue")} className="gap-1">
              Provisioning <ExternalLink className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("payouts")} className="gap-1">
              Payouts <ExternalLink className="h-3 w-3" />
            </Button>
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(false)} className="gap-1.5">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            {canApprovePayouts && (
              <Button
                size="sm"
                disabled={metrics.payoutEligibleCount === 0}
                onClick={() => openBulkPayoutModal(records)}
                className="gap-1.5"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Bulk Payouts ({metrics.payoutEligibleCount})
              </Button>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canUpdate && !canApprovePayouts && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only funding desk access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">challenge.update</code> and <code className="font-mono">payout.approve</code> permissions.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Ready to Fund"
            value={metrics.readyToFundCount}
            deltaLabel={`${formatCurrency(metrics.awaitingCapitalUsd, currency)} awaiting`}
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Compliance Blocked"
            value={metrics.blockedCount}
            deltaLabel="KYC or open breach hold"
            tone={metrics.blockedCount > 0 ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Funding Requested"
            value={metrics.fundingRequestedCount}
            deltaLabel="Secondary review queue"
            tone="info"
            icon={Clock}
          />
          <MetricCard
            label="Funded Live"
            value={metrics.fundedCount}
            deltaLabel={`${formatCurrency(metrics.fundedCapitalUsd, currency)} provisioned`}
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Eligible Payout Pool"
            value={formatCurrency(metrics.estimatedPayoutPool80Usd, currency)}
            deltaLabel={`${metrics.payoutEligibleCount} compliant (80% split)`}
            icon={Wallet}
          />
        </div>

        {selection.count > 0 && (
          <BulkActionsBar
            count={selection.count}
            total={visibleRecords.length}
            onClear={selection.clear}
          >
            {canUpdate && (
              <Button size="sm" variant="outline" onClick={handleBulkFundCleanSelected}>
                <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Fund Clean Selected
              </Button>
            )}
            {canApprovePayouts && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  openBulkPayoutModal(visibleRecords.filter((r) => selection.isSelected(r.id)))
                }
              >
                <CreditCard className="me-1.5 h-3.5 w-3.5" /> Queue Payouts
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => handleExportCsv(true)}>
                <Download className="me-1.5 h-3.5 w-3.5" /> Export Selected
              </Button>
            )}
          </BulkActionsBar>
        )}

        <Card>
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", `All (${metrics.totalPassed})`],
                    ["ready_to_fund", `Ready (${metrics.readyToFundCount})`],
                    ["blocked", `Blocked (${metrics.blockedCount})`],
                    ["funding_requested", `Requested (${metrics.fundingRequestedCount})`],
                    ["funded", `Funded (${metrics.fundedCount})`],
                    ["payout_eligible", `Payout Eligible (${metrics.payoutEligibleCount})`],
                  ] as const
                ).map(([id, label]) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={stageFilter === id ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => setStageFilter(id)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={sortKey} onValueChange={(v) => setSortKey(v as PassedSortKey)}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stage_priority">Priority Stage</SelectItem>
                    <SelectItem value="profit_desc">Highest Profit</SelectItem>
                    <SelectItem value="capital_desc">Largest Capital</SelectItem>
                    <SelectItem value="newest">Newest First</SelectItem>
                  </SelectContent>
                </Select>
                <div className="relative w-52">
                  <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search trader, ref, plan…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px] text-start text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox
                        aria-label="Select all passed challenges"
                        checked={selection.isAllSelected(visibleIds)}
                        onCheckedChange={() => selection.toggleAll(visibleIds)}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-start">Trader &amp; Challenge</th>
                    <th className="px-3 py-2.5 text-end">Account Size</th>
                    <th className="px-3 py-2.5 text-end">Profit / 80% Split</th>
                    <th className="px-3 py-2.5 text-start">Compliance Gates</th>
                    <th className="px-3 py-2.5 text-start">Funding Stage</th>
                    <th className="px-4 py-2.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visibleRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                        No passed challenges match the current filter.
                      </td>
                    </tr>
                  ) : (
                    visibleRecords.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => openPanel("challenge-edit", { id: r.id })}
                        className="cursor-pointer hover:bg-muted/20"
                      >
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label={`Select ${r.traderName}`}
                            checked={selection.isSelected(r.id)}
                            onCheckedChange={() => selection.toggle(r.id)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-foreground">{r.traderName}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {r.name} · <span className="font-mono">{r.id}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-end font-mono font-semibold tabular-nums">
                          {formatCurrency(r.accountSize, currency)}
                        </td>
                        <td className="px-3 py-3 text-end font-mono tabular-nums">
                          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(r.currentProfit, currency)}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            Est: {formatCurrency(r.estimatedTraderPayout80Usd, currency)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={r.kycApproved ? "outline" : "destructive"} className="text-[10px]">
                              KYC: {r.kycApproved ? "OK" : r.kycStatus}
                            </Badge>
                            <Badge variant={r.openBreachCount > 0 ? "destructive" : "outline"} className="text-[10px]">
                              {r.openBreachCount > 0 ? `${r.openBreachCount} breach` : "Risk Clean"}
                            </Badge>
                            <Badge variant={r.contractSigned ? "outline" : "secondary"} className="text-[10px]">
                              {r.taxFormType ? `${r.taxFormType}` : "No Tax Form"}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge tone={stageTone(r.fundingStage)}>
                            {stageLabel(r.fundingStage)}
                          </StatusBadge>
                          {r.payoutRef && (
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                              {r.payoutRef}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap justify-end gap-1">
                            {!r.isFunded && canUpdate && (
                              <Button
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => openFundDialog(r)}
                              >
                                Audit &amp; Fund
                              </Button>
                            )}
                            {canApprovePayouts && r.payoutEligible && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  setPayoutSplitPct("80");
                                  setPayoutNote("");
                                  setPayoutTarget(r);
                                }}
                              >
                                Payout
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              title="Export Passed Certificate JSON"
                              onClick={() => handleDownloadCertificate(r)}
                            >
                              <FileJson className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              title="Open in new tab"
                              onClick={() => openViewInNewTab("challenge-edit", { id: r.id })}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* PRE-FUNDING AUDIT & PROVISIONING DIALOG */}
      <Dialog open={Boolean(fundTarget)} onOpenChange={(o) => !o && setFundTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Pre-Funding Audit &amp; Provisioning · {fundTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Verify compliance gates before emitting <code className="font-mono">challenge.funded</code> and <code className="font-mono">provisioning.started</code>.
            </DialogDescription>
          </DialogHeader>
          {fundTarget && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-muted-foreground">Account Size</p>
                  <p className="font-mono font-semibold">{formatCurrency(fundTarget.accountSize, currency)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Profit Cleared</p>
                  <p className="font-mono font-semibold text-emerald-700">{formatCurrency(fundTarget.currentProfit, currency)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">KYC Status</p>
                  <Badge variant={fundTarget.kycApproved ? "outline" : "destructive"} className="text-[10px]">
                    {fundTarget.kycApproved ? "Approved" : fundTarget.kycStatus}
                  </Badge>
                </div>
                <div>
                  <p className="text-muted-foreground">Open Risk Breaches</p>
                  <p className={`font-mono font-semibold ${fundTarget.openBreachCount > 0 ? "text-destructive" : "text-emerald-700"}`}>
                    {fundTarget.openBreachCount}
                  </p>
                </div>
              </div>

              {fundTarget.openBreachCount > 0 && (
                <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-destructive">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Open breach(es) block funding: {fundTarget.openBreachRules.join(", ")}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Target Bridge Server *</Label>
                <Select value={fundBridgeId} onValueChange={setFundBridgeId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select bridge server" />
                  </SelectTrigger>
                  <SelectContent>
                    {bridgeServers.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        <span className="inline-flex items-center gap-1.5">
                          <Server className="h-3.5 w-3.5" /> {b.name} · {b.platform} ({b.status})
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fp-ref">Funding Reference ID *</Label>
                <Input
                  id="fp-ref"
                  value={fundPayoutRef}
                  onChange={(e) => setFundPayoutRef(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>

              {!fundTarget.kycApproved && fundTarget.openBreachCount === 0 && (
                <label className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-50/50 p-2.5 dark:bg-amber-950/20">
                  <Checkbox
                    checked={fundOverrideKyc}
                    onCheckedChange={(c) => setFundOverrideKyc(c === true)}
                  />
                  <span>Compliance override: provision funded account while KYC is pending (payouts remain locked).</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter className="flex flex-wrap justify-between gap-2 sm:justify-between">
            <Button size="sm" variant="outline" disabled={!canUpdate} onClick={handleMarkRequested}>
              <Clock className="me-1.5 h-3.5 w-3.5" /> Hold as Requested
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setFundTarget(null)}>Cancel</Button>
              <Button disabled={!canUpdate} onClick={handleConfirmFund}>
                <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Approve &amp; Fund
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* GUARDED BULK PAYOUT DIALOG */}
      <Dialog open={Boolean(bulkTargets)} onOpenChange={(o) => !o && setBulkTargets(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Guardrailed Bulk Payout Batch ({bulkTargets?.length ?? 0} traders)</DialogTitle>
            <DialogDescription>
              Only KYC-approved, breach-free evaluations with positive profit are included.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Profit Split %</Label>
                <Select value={bulkSplitPct} onValueChange={setBulkSplitPct}>
                  <SelectTrigger className="h-9 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="75">75%</SelectItem>
                    <SelectItem value="80">80%</SelectItem>
                    <SelectItem value="85">85%</SelectItem>
                    <SelectItem value="90">90%</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Method</Label>
                <Select value={bulkMethod} onValueChange={setBulkMethod}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="USDT TRC-20">USDT TRC-20</SelectItem>
                    <SelectItem value="PayPal">PayPal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Total Disbursement Queued</p>
              <p className="font-mono text-lg font-bold text-emerald-700">
                {formatCurrency(bulkCheck.totalPayoutUsd, currency)}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bp-phrase">
                Type <code className="font-mono font-bold">{bulkCheck.expectedPhrase}</code> to confirm
              </Label>
              <Input
                id="bp-phrase"
                value={bulkPhrase}
                onChange={(e) => setBulkPhrase(e.target.value)}
                placeholder={bulkCheck.expectedPhrase}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkTargets(null)}>Cancel</Button>
            <Button disabled={!canApprovePayouts || !bulkCheck.valid} onClick={handleConfirmBulkPayouts}>
              Confirm Batch Payouts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SINGLE PAYOUT DIALOG */}
      <Dialog open={Boolean(payoutTarget)} onOpenChange={(o) => !o && setPayoutTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Issue Payout · {payoutTarget?.traderName}</DialogTitle>
            <DialogDescription>
              Gross profit: {formatCurrency(payoutTarget?.currentProfit ?? 0, currency)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Profit Split %</Label>
                <Select value={payoutSplitPct} onValueChange={setPayoutSplitPct}>
                  <SelectTrigger className="h-9 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="75">75%</SelectItem>
                    <SelectItem value="80">80%</SelectItem>
                    <SelectItem value="85">85%</SelectItem>
                    <SelectItem value="90">90%</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Method</Label>
                <Select value={payoutMethod} onValueChange={setPayoutMethod}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="USDT TRC-20">USDT TRC-20</SelectItem>
                    <SelectItem value="PayPal">PayPal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="rounded-md border bg-muted/30 p-3 font-mono">
              Trader receives:{" "}
              <strong className="text-emerald-700">
                {formatCurrency(
                  Math.round((payoutTarget?.currentProfit ?? 0) * ((Number(payoutSplitPct) || 80) / 100)),
                  currency,
                )}
              </strong>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sp-note">Note</Label>
              <Textarea id="sp-note" rows={2} value={payoutNote} onChange={(e) => setPayoutNote(e.target.value)} className="text-xs" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayoutTarget(null)}>Cancel</Button>
            <Button disabled={!canApprovePayouts} onClick={handleConfirmSinglePayout}>
              Queue Payout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
