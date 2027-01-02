"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  Layers,
  Lock,
  Search,
  Settings2,
  Tags,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { BarSeries } from "@/components/platform/charts";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, resolveTermsInString } from "@/lib/platform/terminology";
import { cn } from "@/lib/utils";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  ACCOUNT_LABEL_META,
  ACCOUNT_LABEL_ORDER,
  DEFAULT_LABEL_ECONOMICS_POLICY,
  buildLabelVsPayoutsCsvRows,
  computeLabelVsPayoutsReport,
  validateLabelOverrideRationale,
  type AccountLabelKey,
  type EnrichedLabeledAccount,
  type LabelDateRange,
  type LabelEconomicsPolicy,
  type LabelGroupEconomics,
} from "../risk-label-payouts-logic";
import {
  clearAccountLabelOverride,
  resetLabelEconomicsPolicy,
  setAccountLabelOverride,
  updateLabelEconomicsPolicy,
  useRiskLabelPayoutsOpsState,
} from "../risk-label-payouts-ops-store";

export function RiskLabelVsPayoutsPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const breachVersion = useBreachVersion();
  const ops = useRiskLabelPayoutsOpsState();

  const [range, setRange] = useState<LabelDateRange>("all");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<AccountLabelKey>>(
    new Set(["paid", "giveaway"]),
  );

  // Dialogs
  const [guardrailsOpen, setGuardrailsOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<LabelEconomicsPolicy>(ops.policy);

  const [relabelTarget, setRelabelTarget] = useState<EnrichedLabeledAccount | null>(null);
  const [relabelKey, setRelabelKey] = useState<AccountLabelKey>("standard");
  const [relabelReason, setRelabelReason] = useState("");
  const [relabelError, setRelabelError] = useState<string | null>(null);

  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);

  const report = useMemo(
    () =>
      computeLabelVsPayoutsReport({
        accounts,
        payouts,
        traders,
        breaches,
        range,
        policy: ops.policy,
        overridesByAccountId: ops.overridesByAccountId,
      }),
    [accounts, payouts, traders, breaches, range, ops.policy, ops.overridesByAccountId],
  );

  const q = search.trim().toLowerCase();
  const filteredGroups = useMemo<LabelGroupEconomics[]>(() => {
    return report.groups
      .map((g) => {
        const nextAccounts = g.accounts.filter((item) => {
          if (phaseFilter !== "all" && item.account.phase !== phaseFilter) {
            return false;
          }
          if (!q) return true;
          return (
            item.account.id.toLowerCase().includes(q) ||
            item.account.login.toLowerCase().includes(q) ||
            item.account.traderName.toLowerCase().includes(q) ||
            item.traderEmail.toLowerCase().includes(q)
          );
        });
        return { ...g, accounts: nextAccounts };
      })
      .filter((g) => g.accounts.length > 0);
  }, [report.groups, phaseFilter, q]);

  const effectiveExpanded = useMemo<Set<AccountLabelKey>>(() => {
    if ((q || phaseFilter !== "all") && filteredGroups.length > 0) {
      return new Set(filteredGroups.map((g) => g.key));
    }
    return expanded;
  }, [q, phaseFilter, filteredGroups, expanded]);

  const chartData = useMemo(
    () =>
      report.groups.map((g) => ({
        label: g.label,
        payouts: g.disbursedPayoutsUsd,
      })),
    [report.groups],
  );

  const overrideCount = Object.keys(ops.overridesByAccountId).length;

  const toggleGroup = (k: AccountLabelKey) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const expandAll = () => {
    setExpanded(new Set(report.groups.map((g) => g.key)));
  };

  const collapseAll = () => {
    setExpanded(new Set());
  };

  const openRelabelDialog = (item: EnrichedLabeledAccount) => {
    setRelabelTarget(item);
    setRelabelKey(item.label);
    setRelabelReason(item.override?.reason ?? "");
    setRelabelError(null);
  };

  const handleSaveRelabel = () => {
    if (!canConfigure || !relabelTarget) return;
    const err = validateLabelOverrideRationale(relabelReason);
    if (err) {
      setRelabelError(err);
      return;
    }
    setAccountLabelOverride(
      relabelTarget.account.id,
      relabelTarget.account.login,
      relabelKey,
      relabelReason,
      actorLabel,
    );
    toast({
      title: `Re-labeled ${relabelTarget.account.login}`,
      description: `Moved to ${ACCOUNT_LABEL_META[relabelKey].label} and audited.`,
    });
    setRelabelTarget(null);
  };

  const handleClearRelabel = () => {
    if (!canConfigure || !relabelTarget) return;
    clearAccountLabelOverride(
      relabelTarget.account.id,
      relabelTarget.account.login,
      actorLabel,
    );
    toast({
      title: "Override cleared",
      description: `${relabelTarget.account.login} returned to automatic classification.`,
    });
    setRelabelTarget(null);
  };

  const openGuardrails = () => {
    setDraftPolicy({ ...ops.policy });
    setGuardrailsOpen(true);
  };

  const handleSaveGuardrails = () => {
    if (!canConfigure) return;
    updateLabelEconomicsPolicy(
      {
        baseFeeRatePct: Math.max(0.05, Math.min(20, Number(draftPolicy.baseFeeRatePct) || 0.6)),
        affiliateCommissionPct: Math.max(0, Math.min(80, Number(draftPolicy.affiliateCommissionPct) || 15)),
        maxPayoutRatioCapPct: Math.max(5, Math.min(200, Number(draftPolicy.maxPayoutRatioCapPct) || 55)),
        giveawayPayoutBudgetUsd: Math.max(0, Number(draftPolicy.giveawayPayoutBudgetUsd) || 5000),
      },
      actorLabel,
    );
    setGuardrailsOpen(false);
    toast({
      title: "Label guardrails saved",
      description: "Revenue assumptions and cohort health flags updated.",
    });
  };

  const handleResetGuardrails = () => {
    if (!canConfigure) return;
    resetLabelEconomicsPolicy(actorLabel);
    setDraftPolicy({ ...DEFAULT_LABEL_ECONOMICS_POLICY });
    toast({
      title: "Guardrails reset",
      description: "Default label economics restored.",
    });
  };

  const handleExport = (mode: "accounts" | "summary") => {
    const rows = buildLabelVsPayoutsCsvRows(filteredGroups, mode);
    exportToCsv(
      `risk-label-vs-payouts-${mode}-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.csv`,
      rows,
    );
    toast({
      title: mode === "summary" ? "Summary exported" : "Accounts exported",
      description: `Downloaded ${rows.length} CSV row(s).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Label vs Payouts"
        description="Cohort profitability across account acquisition labels — $0 giveaway revenue modeling, affiliate drag, funded-first payout attribution, and audited re-labeling."
        icon={Tags}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as LabelDateRange)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              aria-label="Date range"
            >
              <option value="all">All time</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="1y">Last year</option>
            </select>
            <Button size="sm" variant="outline" onClick={openGuardrails} className="h-8 gap-1.5 text-xs">
              <Settings2 className="h-3.5 w-3.5" />
              Guardrails
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleExport("summary")} className="h-8 gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              Summary CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleExport("accounts")} className="h-8 gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" />
              Accounts CSV
            </Button>
            <Button size="sm" variant="ghost" onClick={() => navigate("risk-hub")} className="h-8 gap-1 text-xs">
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to re-label accounts or update label guardrail thresholds.
            </span>
          </div>
        ) : null}

        {/* 5-Card Live KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Labels"
            value={report.totalLabels}
            deltaLabel={`${report.breachedLabelCount} guardrail alert(s)`}
            icon={Layers}
            tone={report.breachedLabelCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Total Accounts"
            value={report.totalAccounts}
            deltaLabel={`${overrideCount} custom re-label(s)`}
            icon={Users}
            tone="default"
          />
          <MetricCard
            label="Net Fee Revenue"
            value={formatCurrency(report.totalRevenueUsd, currency)}
            deltaLabel={`Giveaways billed at $0`}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard
            label="Disbursed Payouts"
            value={formatCurrency(report.totalDisbursedPayoutsUsd, currency)}
            deltaLabel={`PR ${report.overallPayoutRatioPct}% · Pend ${formatCurrency(report.totalPendingPayoutsUsd, currency)}`}
            icon={Wallet}
            tone={
              report.overallPayoutRatioPct > ops.policy.maxPayoutRatioCapPct
                ? "negative"
                : "warning"
            }
          />
          <MetricCard
            label="Overall Margin"
            value={`${report.overallMarginPct}%`}
            deltaLabel={`Giveaway outflow ${formatCurrency(report.giveawayOutflowUsd, currency)}`}
            icon={TrendingUp}
            tone={report.overallMarginPct >= 30 ? "positive" : "warning"}
          />
        </div>

        {/* Visual Cohort Comparison + Cross-Desk Links */}
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Disbursed Payouts by Account Label
              </p>
              <p className="text-xs text-muted-foreground">
                Excludes rejected/failed requests; attributes payouts to funded accounts first.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-account-label-analysis")}>
                Label Analysis <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-coupon-vs-payouts")}>
                Coupon vs Payouts <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-group-vs-payouts")}>
                Group vs Payouts <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-statistics")}>
                Risk Statistics <ArrowUpRight className="h-3 w-3" />
              </Button>
            </div>
          </div>
          <BarSeries
            data={chartData}
            xKey="label"
            yKey="payouts"
            color="var(--brand-primary)"
            height={190}
            formatValue={(v) => formatCurrency(v, currency)}
            label={`Disbursed payouts grouped across ${chartData.length} account labels`}
          />
        </div>

        {/* Search, Phase Filter & Expand Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full md:w-72">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={resolveTermsInString("Search by account id, trader, email, or login…", tenant)}
              className="h-9 ps-8 text-xs"
              aria-label="Search accounts"
            />
          </div>
          <Select value={phaseFilter} onValueChange={setPhaseFilter}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Phases</SelectItem>
              <SelectItem value="funded">Funded</SelectItem>
              <SelectItem value="phase-2">Phase 2</SelectItem>
              <SelectItem value="phase-1">Phase 1</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="h-9 text-xs" onClick={expandAll}>
            Expand All
          </Button>
          <Button size="sm" variant="outline" className="h-9 text-xs" onClick={collapseAll}>
            Collapse All
          </Button>
          <span className="ms-auto text-xs text-muted-foreground">
            {filteredGroups.reduce((s, g) => s + g.accounts.length, 0)} of {report.totalAccounts} accounts across {filteredGroups.length} labels
          </span>
        </div>

        {/* Grouped Expandable Table */}
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide" style={{ width: "40px" }} />
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">Label &amp; Health</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Accounts</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Net Fee Rev</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Disbursed</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Net Contrib</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Margin</TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">Payout Ratio</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredGroups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="p-0">
                    <div className="flex flex-col items-center justify-center gap-2 p-8 text-muted-foreground">
                      <Search className="h-5 w-5" />
                      <p className="text-sm">No accounts match your search or phase filter.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredGroups.map((g) => (
                  <GroupRow
                    key={g.key}
                    group={g}
                    isOpen={effectiveExpanded.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    currency={currency}
                    canConfigure={canConfigure}
                    traderTerm={term("trader")}
                    onNavigateTrader={(id) => navigate("trader-detail", { id })}
                    onRelabel={openRelabelDialog}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <p className="text-xs text-muted-foreground">
          Fee revenue modeled at {ops.policy.baseFeeRatePct}% of balance ($0 on Giveaway; {ops.policy.affiliateCommissionPct}% affiliate commission drag on Third Party). Disbursed payouts include paid, approved, and processing requests only.
        </p>
      </PageContent>

      {/* Re-Label Account Dialog */}
      <Dialog
        open={Boolean(relabelTarget)}
        onOpenChange={(open) => {
          if (!open) setRelabelTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Re-Label Account {relabelTarget?.account.login}</DialogTitle>
            <DialogDescription>
              Reassign{" "}
              <span className="font-semibold text-foreground">
                {relabelTarget?.account.traderName}
              </span>{" "}
              to a different acquisition or risk cohort label with an audit rationale.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Target Label</Label>
              <Select
                value={relabelKey}
                onValueChange={(v) => setRelabelKey(v as AccountLabelKey)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_LABEL_ORDER.map((k) => (
                    <SelectItem key={k} value={k}>
                      {ACCOUNT_LABEL_META[k].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {ACCOUNT_LABEL_META[relabelKey].description}
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rl-reason" className="text-xs font-semibold">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="rl-reason"
                value={relabelReason}
                onChange={(e) => {
                  setRelabelReason(e.target.value);
                  if (relabelError) setRelabelError(null);
                }}
                placeholder="e.g., Confirmed influencer giveaway winner from Q4 promo campaign…"
                rows={3}
                className="text-xs"
              />
              {relabelError ? (
                <p className="text-xs text-destructive">{relabelError}</p>
              ) : null}
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            {relabelTarget?.isOverridden ? (
              <Button variant="ghost" size="sm" onClick={handleClearRelabel}>
                Reset to Default
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setRelabelTarget(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveRelabel}>Apply Label</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Guardrails Policy Dialog */}
      <Dialog open={guardrailsOpen} onOpenChange={setGuardrailsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Label Economics &amp; Guardrails</DialogTitle>
            <DialogDescription>
              Configure base fee modeling, affiliate commission drag, payout ratio cap, and
              giveaway payout budget.
            </DialogDescription>
          </DialogHeader>
          {!canConfigure ? (
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" />
              <span>Read-only: <span className="font-mono">risk.configure</span> required to edit guardrails.</span>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="rlp-fee" className="text-xs">Base Fee Rate (%)</Label>
              <Input
                id="rlp-fee"
                type="number"
                step="0.05"
                value={draftPolicy.baseFeeRatePct}
                disabled={!canConfigure}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, baseFeeRatePct: Number(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rlp-aff" className="text-xs">Affiliate Drag (%)</Label>
              <Input
                id="rlp-aff"
                type="number"
                value={draftPolicy.affiliateCommissionPct}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, affiliateCommissionPct: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rlp-pr" className="text-xs">Max Payout Ratio (%)</Label>
              <Input
                id="rlp-pr"
                type="number"
                value={draftPolicy.maxPayoutRatioCapPct}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, maxPayoutRatioCapPct: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rlp-gw" className="text-xs">Giveaway Budget ($)</Label>
              <Input
                id="rlp-gw"
                type="number"
                value={draftPolicy.giveawayPayoutBudgetUsd}
                disabled={!canConfigure}
                onChange={(e) =>
                  setDraftPolicy({ ...draftPolicy, giveawayPayoutBudgetUsd: Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetGuardrails} disabled={!canConfigure}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setGuardrailsOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSaveGuardrails} disabled={!canConfigure}>
                Save Guardrails
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function GroupRow({
  group,
  isOpen,
  onToggle,
  currency,
  canConfigure,
  traderTerm,
  onNavigateTrader,
  onRelabel,
}: {
  group: LabelGroupEconomics;
  isOpen: boolean;
  onToggle: () => void;
  currency: string;
  canConfigure: boolean;
  traderTerm: string;
  onNavigateTrader: (id: string) => void;
  onRelabel: (item: EnrichedLabeledAccount) => void;
}) {
  const healthTone =
    group.health === "breached"
      ? "danger"
      : group.health === "watch"
        ? "warning"
        : "success";
  const healthLabel =
    group.health === "breached"
      ? "Breached"
      : group.health === "watch"
        ? "Watch"
        : "Healthy";

  return (
    <>
      <TableRow className="cursor-pointer hover:bg-muted/30" onClick={onToggle}>
        <TableCell className="px-3 py-2.5">
          <button
            type="button"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-muted"
            aria-label={isOpen ? "Collapse group" : "Expand group"}
            aria-expanded={isOpen}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </TableCell>
        <TableCell className="px-3 py-2.5">
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-foreground">{group.label}</span>
              <StatusBadge tone={healthTone}>{healthLabel}</StatusBadge>
            </div>
            <span className="text-xs text-muted-foreground">
              {group.description} · {group.healthNote}
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono text-xs tabular-nums">
          <div>{formatCompact(group.accounts.length)}</div>
          <div className="text-[10.5px] text-muted-foreground">{group.fundedCount} funded</div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono text-xs tabular-nums">
          {formatCurrency(group.revenueUsd, currency)}
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono text-xs tabular-nums">
          <div>{formatCurrency(group.disbursedPayoutsUsd, currency)}</div>
          {group.pendingPayoutsUsd > 0 ? (
            <div className="text-[10.5px] text-muted-foreground">
              +{formatCurrency(group.pendingPayoutsUsd, currency)} pend
            </div>
          ) : null}
        </TableCell>
        <TableCell
          className={cn(
            "px-3 py-2.5 text-end font-mono text-xs font-semibold tabular-nums",
            group.netContributionUsd < 0
              ? "text-rose-600 dark:text-rose-400"
              : "text-emerald-600 dark:text-emerald-400",
          )}
        >
          {formatCurrency(group.netContributionUsd, currency)}
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end tabular-nums">
          <StatusBadge
            tone={
              group.profitMarginPct >= 40
                ? "success"
                : group.profitMarginPct >= 0
                  ? "warning"
                  : "danger"
            }
          >
            {group.profitMarginPct}%
          </StatusBadge>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono text-xs tabular-nums">
          {group.key === "giveaway" ? "Promo" : `${group.payoutRatioPct}%`}
        </TableCell>
      </TableRow>
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={8} className="bg-muted/10 p-0">
          <Collapsible open={isOpen}>
            <CollapsibleContent>
              <div className="px-4 py-3">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-8 px-2 text-[10px] uppercase tracking-wide">Account / Login</TableHead>
                      <TableHead className="h-8 px-2 text-[10px] uppercase tracking-wide">{traderTerm}</TableHead>
                      <TableHead className="h-8 px-2 text-[10px] uppercase tracking-wide">Phase / Status</TableHead>
                      <TableHead className="h-8 px-2 text-end text-[10px] uppercase tracking-wide">Balance</TableHead>
                      <TableHead className="h-8 px-2 text-end text-[10px] uppercase tracking-wide">Fee Rev</TableHead>
                      <TableHead className="h-8 px-2 text-end text-[10px] uppercase tracking-wide">Disbursed</TableHead>
                      <TableHead className="h-8 px-2 text-end text-[10px] uppercase tracking-wide">Net</TableHead>
                      <TableHead className="h-8 px-2 text-end text-[10px] uppercase tracking-wide">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.accounts.slice(0, 25).map((item) => (
                      <TableRow key={item.account.id} className="hover:bg-muted/30">
                        <TableCell className="px-2 py-2 font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold">{item.account.login}</span>
                            {item.isOverridden ? (
                              <Badge variant="outline" className="px-1 py-0 font-sans text-[9.5px]">
                                Custom
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">{item.account.id}</div>
                        </TableCell>
                        <TableCell className="px-2 py-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onNavigateTrader(item.account.traderId)}
                            className="font-medium text-foreground underline-offset-2 hover:underline"
                          >
                            {item.account.traderName}
                          </button>
                          <div className="text-[10.5px] text-muted-foreground">{item.traderEmail}</div>
                        </TableCell>
                        <TableCell className="px-2 py-2 text-xs">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="outline" className="text-[10px]">{item.account.phase}</Badge>
                            <Badge variant="secondary" className="text-[10px] capitalize">{item.account.status}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="px-2 py-2 text-end font-mono text-xs tabular-nums">
                          {formatCurrency(item.account.balance, item.account.currency || currency)}
                        </TableCell>
                        <TableCell className="px-2 py-2 text-end font-mono text-xs tabular-nums">
                          {formatCurrency(item.estimatedFeeRevenueUsd, currency)}
                        </TableCell>
                        <TableCell className="px-2 py-2 text-end font-mono text-xs tabular-nums">
                          <div>{formatCurrency(item.disbursedPayoutsUsd, currency)}</div>
                          {item.pendingPayoutsUsd > 0 ? (
                            <div className="text-[10px] text-muted-foreground">
                              +{formatCurrency(item.pendingPayoutsUsd, currency)} pend
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "px-2 py-2 text-end font-mono text-xs font-semibold tabular-nums",
                            item.netContributionUsd < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-emerald-600 dark:text-emerald-400",
                          )}
                        >
                          {formatCurrency(item.netContributionUsd, currency)}
                        </TableCell>
                        <TableCell className="px-2 py-2 text-end">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canConfigure}
                            className="h-7 px-2 text-[11px]"
                            onClick={() => onRelabel(item)}
                          >
                            Re-Label
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.accounts.length > 25 ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={8} className="px-3 py-2 text-center text-xs text-muted-foreground">
                          +{group.accounts.length - 25} more accounts… (narrow search to view all)
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </TableCell>
      </TableRow>
    </>
  );
}
