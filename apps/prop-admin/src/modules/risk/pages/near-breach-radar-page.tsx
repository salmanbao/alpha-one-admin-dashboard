"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  BellRing,
  Download,
  Lock,
  Search,
  Settings2,
  ShieldAlert,
  ShieldOff,
  Zap,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  forceFlattenNearBreachAccount,
  sendNearBreachPing,
  setNearBreachFlattenOnlyState,
  setNearBreachRoutingState,
  toggleNearBreachFlattenOnly,
  toggleNearBreachRouting,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";
import { createRiskCase } from "../risk-case-store";
import { useRiskHubOpsState } from "../risk-hub-ops-store";
import {
  DEFAULT_NEAR_BREACH_POLICY,
  buildNearBreachCsvRows,
  computeAutoGuardrailSweep,
  evaluateNearBreachWatchlist,
  simulateMarketShock,
  validateForceFlattenRationale,
  type EnrichedNearBreachAccount,
  type NearBreachPolicyConfig,
} from "../near-breach-radar-logic";
import {
  appendRadarInterventionLog,
  recordEscalatedRiskCase,
  recordForceFlatten,
  resetNearBreachPolicy,
  updateNearBreachPolicy,
  useNearBreachRadarOpsState,
} from "../near-breach-radar-ops-store";

type UrgencyFilter = "all" | "critical" | "warning" | "watch";
type RoutingFilter = "all" | "B-Book" | "A-Book";
type RadarSort = "headroom_pct" | "headroom_usd" | "loss" | "size";
const SHOCK_PRESETS = [0, 0.25, 0.5, 1.0, 1.5];

export function NearBreachRadarPage() {
  const { tenant, user, navigate } = usePlatform();
  const store = useTraderDeskStore();
  const ops = useNearBreachRadarOpsState();
  const riskHubOps = useRiskHubOpsState();

  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const [searchQuery, setSearchQuery] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>("all");
  const [routingFilter, setRoutingFilter] = useState<RoutingFilter>("all");
  const [sortBy, setSortBy] = useState<RadarSort>("headroom_pct");
  const [pingChannel, setPingChannel] = useState<
    "Telegram + Push" | "Email + Push" | "SMS Urgent"
  >("Telegram + Push");
  const [shockPct, setShockPct] = useState<number>(0);

  // Dialogs
  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<NearBreachPolicyConfig>(ops.policy);
  const [forceFlattenTarget, setForceFlattenTarget] =
    useState<EnrichedNearBreachAccount | null>(null);
  const [forceReason, setForceReason] = useState("");
  const [forceError, setForceError] = useState<string | null>(null);

  const enrichedAll = useMemo(
    () => evaluateNearBreachWatchlist(store.nearBreachWatchlist, ops.policy),
    [store.nearBreachWatchlist, ops.policy],
  );

  const sweepPlan = useMemo(
    () => computeAutoGuardrailSweep(enrichedAll, store.nearBreachPingsSent),
    [enrichedAll, store.nearBreachPingsSent],
  );

  const shockResult = useMemo(
    () => simulateMarketShock(enrichedAll, shockPct),
    [enrichedAll, shockPct],
  );

  const shockBreachSet = useMemo(
    () => new Set(shockResult.projectedBreachAccountIds),
    [shockResult.projectedBreachAccountIds],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = enrichedAll.filter((acc) => {
      if (urgencyFilter !== "all" && acc.urgency !== urgencyFilter) return false;
      if (routingFilter !== "all" && acc.routingMode !== routingFilter) return false;
      if (!q) return true;
      return (
        acc.traderName.toLowerCase().includes(q) ||
        acc.accountId.toLowerCase().includes(q)
      );
    });
    return [...rows].sort((a, b) => {
      if (sortBy === "headroom_usd") {
        return a.tightestHeadroomUsd - b.tightestHeadroomUsd;
      }
      if (sortBy === "loss") {
        return a.floatingPnlUsd - b.floatingPnlUsd;
      }
      if (sortBy === "size") {
        return b.accountSizeUsd - a.accountSizeUsd;
      }
      return a.tightestHeadroomPct - b.tightestHeadroomPct || b.accountSizeUsd - a.accountSizeUsd;
    });
  }, [enrichedAll, searchQuery, urgencyFilter, routingFilter, sortBy]);

  const filteredIds = useMemo(() => filtered.map((r) => r.accountId), [filtered]);
  const selection = useRowSelection("near-breach-radar", filteredIds);

  const criticalCount = enrichedAll.filter((c) => c.urgency === "critical").length;
  const dailyBoundCount = enrichedAll.filter((c) => c.bindingFloor === "daily").length;
  const flattenArmedCount = enrichedAll.filter((c) => c.flattenOnly).length;
  const aBookCount = enrichedAll.filter((c) => c.routingMode === "A-Book").length;
  const totalAtRiskCapital = enrichedAll.reduce((s, c) => s + c.accountSizeUsd, 0);
  const netFloatingPnl = enrichedAll.reduce((s, c) => s + c.floatingPnlUsd, 0);
  const tightestBufferUsd =
    enrichedAll.length > 0
      ? Math.min(...enrichedAll.map((c) => c.tightestHeadroomUsd))
      : 0;

  const handleRunAutoSweep = () => {
    if (!canConfigure || sweepPlan.totalActions === 0) return;

    for (const accId of sweepPlan.pingAccountIds) {
      sendNearBreachPing(accId, pingChannel);
      const target = enrichedAll.find((a) => a.accountId === accId);
      appendRadarInterventionLog({
        accountId: accId,
        traderName: target?.traderName ?? accId,
        action: "auto_ping",
        detail: `Dispatched guardrail ping via ${pingChannel}`,
        actor: actorLabel,
      });
    }
    if (sweepPlan.flattenAccountIds.length > 0) {
      setNearBreachFlattenOnlyState(sweepPlan.flattenAccountIds, true, actorLabel);
      for (const accId of sweepPlan.flattenAccountIds) {
        const target = enrichedAll.find((a) => a.accountId === accId);
        appendRadarInterventionLog({
          accountId: accId,
          traderName: target?.traderName ?? accId,
          action: "auto_flatten_only",
          detail: `Armed Flatten-Only (<= ${ops.policy.autoFlattenThresholdPct}% headroom)`,
          actor: actorLabel,
        });
      }
    }
    if (sweepPlan.aBookAccountIds.length > 0) {
      setNearBreachRoutingState(sweepPlan.aBookAccountIds, "A-Book", actorLabel);
      for (const accId of sweepPlan.aBookAccountIds) {
        const target = enrichedAll.find((a) => a.accountId === accId);
        appendRadarInterventionLog({
          accountId: accId,
          traderName: target?.traderName ?? accId,
          action: "auto_a_book",
          detail: `Routed to A-Book (<= ${ops.policy.autoABookThresholdPct}% headroom)`,
          actor: actorLabel,
        });
      }
    }

    toast({
      title: "Auto-Guardrails Sweep Executed",
      description: `Pings: ${sweepPlan.pingAccountIds.length}, Flatten-Only: ${sweepPlan.flattenAccountIds.length}, A-Book: ${sweepPlan.aBookAccountIds.length}.`,
    });
  };

  const handleBulkAction = (kind: "ping" | "flatten" | "a_book") => {
    if (!canConfigure || selection.count === 0) return;
    const ids = [...selection.selectedIds];
    if (kind === "ping") {
      for (const id of ids) {
        sendNearBreachPing(id, pingChannel);
        const acc = enrichedAll.find((a) => a.accountId === id);
        appendRadarInterventionLog({
          accountId: id,
          traderName: acc?.traderName ?? id,
          action: "bulk_ping",
          detail: `Bulk ping via ${pingChannel}`,
          actor: actorLabel,
        });
      }
      toast({
        title: `Bulk Ping Sent (${ids.length})`,
        description: `Dispatched ${pingChannel} alerts to selected accounts.`,
      });
    } else if (kind === "flatten") {
      setNearBreachFlattenOnlyState(ids, true, actorLabel);
      for (const id of ids) {
        const acc = enrichedAll.find((a) => a.accountId === id);
        appendRadarInterventionLog({
          accountId: id,
          traderName: acc?.traderName ?? id,
          action: "bulk_flatten_only",
          detail: "Bulk armed Flatten-Only restriction",
          actor: actorLabel,
        });
      }
      toast({
        title: `Bulk Flatten-Only Armed (${ids.length})`,
        description: "New entries blocked across selected accounts.",
      });
    } else {
      setNearBreachRoutingState(ids, "A-Book", actorLabel);
      for (const id of ids) {
        const acc = enrichedAll.find((a) => a.accountId === id);
        appendRadarInterventionLog({
          accountId: id,
          traderName: acc?.traderName ?? id,
          action: "bulk_a_book",
          detail: "Bulk shifted live execution to A-Book",
          actor: actorLabel,
        });
      }
      toast({
        title: `Bulk Shifted to A-Book (${ids.length})`,
        description: "Selected accounts moved to STP liquidity routing.",
      });
    }
    selection.clear();
  };

  const handleConfirmForceFlatten = () => {
    if (!canConfigure || !forceFlattenTarget) return;
    const err = validateForceFlattenRationale(forceReason);
    if (err) {
      setForceError(err);
      return;
    }
    forceFlattenNearBreachAccount(forceFlattenTarget.accountId, forceReason, actorLabel);
    recordForceFlatten(
      forceFlattenTarget.accountId,
      forceFlattenTarget.traderName,
      forceReason,
      actorLabel,
    );
    toast({
      title: `Force-Flattened ${forceFlattenTarget.accountId}`,
      description: `Closed live positions and locked ${forceFlattenTarget.traderName} to Flatten-Only.`,
    });
    setForceFlattenTarget(null);
    setForceReason("");
    setForceError(null);
  };

  const handleEscalate = (row: EnrichedNearBreachAccount) => {
    const existingCaseId = ops.escalatedCaseIdsByAccountId[row.accountId];
    if (existingCaseId) {
      navigate("risk-cases");
      return;
    }
    if (!canConfigure) return;
    const created = createRiskCase(tenant.id, {
      severity: row.urgency === "critical" ? "critical" : "high",
      traderId: row.accountId,
      traderName: row.traderName,
      signal: "Near-breach drawdown alert",
      signalDetail: `${row.accountId} has ${row.tightestHeadroomPct.toFixed(2)}% (${formatCurrency(row.tightestHeadroomUsd, tenant.currency)}) headroom left to its ${row.bindingFloor === "daily" ? "Daily Loss" : "Max Drawdown"} floor.`,
    });
    recordEscalatedRiskCase(row.accountId, row.traderName, created.id, actorLabel);
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk investigation case for ${row.traderName} (${row.accountId}).`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildNearBreachCsvRows(
      filtered,
      store.nearBreachPingsSent,
      Object.keys(ops.forceFlattenedByAccountId),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`near-breach-radar-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Watchlist exported",
      description: `Downloaded ${rows.length} near-breach rows.`,
    });
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    if (!canConfigure) return;
    updateNearBreachPolicy(
      {
        criticalThresholdPct: Math.max(0.1, Number(draftPolicy.criticalThresholdPct) || 0.6),
        warningThresholdPct: Math.max(0.2, Number(draftPolicy.warningThresholdPct) || 1.2),
        autoPingThresholdPct: Math.max(0.1, Number(draftPolicy.autoPingThresholdPct) || 1.0),
        autoFlattenThresholdPct: Math.max(0.05, Number(draftPolicy.autoFlattenThresholdPct) || 0.45),
        autoABookThresholdPct: Math.max(0.1, Number(draftPolicy.autoABookThresholdPct) || 0.65),
        autoABookMinCapitalUsd: Math.max(0, Number(draftPolicy.autoABookMinCapitalUsd) || 100000),
      },
      actorLabel,
    );
    setPolicyOpen(false);
    toast({
      title: "Guardrail policy updated",
      description: "Watchlist urgency tiers and auto-sweep plan refreshed.",
    });
  };

  const handleResetPolicy = () => {
    if (!canConfigure) return;
    resetNearBreachPolicy(actorLabel);
    setDraftPolicy({ ...DEFAULT_NEAR_BREACH_POLICY });
    toast({
      title: "Guardrail policy reset",
      description: "Default near-breach thresholds restored.",
    });
  };

  const allVisibleSelected = selection.isAllSelected(filteredIds);

  return (
    <Page>
      <PageHeader
        title="Live Near-Breach Watchlist & Intervention Radar"
        description={`Real-time drawdown buffer surveillance for ${tenant.branding.name} — dollar headroom gauges, market-shock simulator, auto-guardrail sweep, bulk interventions, and audited force-flatten.`}
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openPolicyDialog}
              className="h-8 gap-1.5 text-xs"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Guardrail Policy
            </Button>
            <Button
              size="sm"
              onClick={handleRunAutoSweep}
              disabled={!canConfigure || sweepPlan.totalActions === 0}
              className="h-8 gap-1.5 text-xs"
            >
              <Zap className="h-3.5 w-3.5" />
              Run Auto-Sweep ({sweepPlan.totalActions})
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("risk-hub")}
              className="h-8 gap-1 text-xs"
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to run sweeps, adjust guardrails, arm Flatten-Only, swap routing, or
              force-flatten accounts.
            </span>
          </div>
        ) : null}

        {riskHubOps.emergency.dealingMode !== "standard" ? (
          <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold text-foreground">
                  Risk Hub Emergency Dealing Mode Active:{" "}
                  {riskHubOps.emergency.dealingMode.replace(/_/g, " ").toUpperCase()}
                </p>
                <p className="text-muted-foreground">
                  {riskHubOps.emergency.lastReason || "Global override engaged from Risk Hub."}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate("risk-hub")}>
              View Risk Hub
            </Button>
          </div>
        ) : null}

        {/* 4-Card Live KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label={`Critical (<= ${ops.policy.criticalThresholdPct}%)`}
            value={criticalCount}
            deltaLabel={`${dailyBoundCount} daily-floor bound · ${enrichedAll.length - dailyBoundCount} max-DD bound`}
            tone={criticalCount > 0 ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Tightest $ Buffer"
            value={formatCurrency(tightestBufferUsd, tenant.currency)}
            deltaLabel={`Across ${enrichedAll.length} monitored account(s)`}
            tone={tightestBufferUsd <= 1000 ? "negative" : "warning"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Flatten-Only / A-Book Armed"
            value={`${flattenArmedCount} / ${aBookCount}`}
            deltaLabel={`Auto-sweep ready: ${sweepPlan.totalActions} action(s)`}
            tone={flattenArmedCount > 0 ? "warning" : "info"}
            icon={ShieldOff}
          />
          <MetricCard
            label="At-Risk Capital & Floating P&L"
            value={formatCurrency(totalAtRiskCapital, tenant.currency)}
            deltaLabel={`Net floating ${formatCurrency(netFloatingPnl, tenant.currency)}`}
            tone={netFloatingPnl < 0 ? "warning" : "default"}
            icon={Activity}
          />
        </div>

        {/* Market Shock Stress Simulator */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-sm">Market Shock Stress Simulator</CardTitle>
              <CardDescription className="text-xs">
                Project immediate hard-stop breaches and B-Book vs A-Book exposure under an adverse move.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SHOCK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setShockPct(preset)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                    shockPct === preset
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {preset === 0 ? "Live (0%)" : `-${preset.toFixed(2)}%`}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-md border bg-muted/20 p-2.5">
                <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  Projected Breaches
                </p>
                <p
                  className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                    shockResult.projectedBreachesCount > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600"
                  }`}
                >
                  {shockResult.projectedBreachesCount} account{shockResult.projectedBreachesCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className="rounded-md border bg-muted/20 p-2.5">
                <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  Est. Additional Loss
                </p>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                  -{formatCurrency(shockResult.projectedAdditionalFloatingLossUsd, tenant.currency)}
                </p>
              </div>
              <div className="rounded-md border bg-muted/20 p-2.5">
                <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  B-Book Capital at Risk
                </p>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                  {formatCurrency(shockResult.bBookCapitalAtRiskUsd, tenant.currency)}
                </p>
              </div>
              <div className="rounded-md border bg-muted/20 p-2.5">
                <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  A-Book Capital at Risk
                </p>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums">
                  {formatCurrency(shockResult.aBookCapitalAtRiskUsd, tenant.currency)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5 text-[11px]">
              <span className="me-1 text-muted-foreground">Linked desks:</span>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("drawdown-model")}>
                Drawdown Model <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("breaches")}>
                Breaches Register <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-cases")}>
                Risk Cases <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("news-embargo-control")}>
                News Embargo <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("sim-to-live-desk")}>
                Sim-to-Live Desk <ArrowUpRight className="h-3 w-3" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Watchlist Table Card */}
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-base">Active Drawdown Headroom Watchlist</CardTitle>
                <CardDescription className="text-xs">
                  Monitor exact dollar buffers, binding stop floors, and execute preventative interventions.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search trader / acct…"
                    className="h-8 ps-8 text-xs"
                    aria-label="Search near-breach accounts"
                  />
                </div>
                <Select value={urgencyFilter} onValueChange={(v) => setUrgencyFilter(v as UrgencyFilter)}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Urgencies</SelectItem>
                    <SelectItem value="critical">Critical (&lt;={ops.policy.criticalThresholdPct}%)</SelectItem>
                    <SelectItem value="warning">Warning (&lt;={ops.policy.warningThresholdPct}%)</SelectItem>
                    <SelectItem value="watch">Watch</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={routingFilter} onValueChange={(v) => setRoutingFilter(v as RoutingFilter)}>
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Books</SelectItem>
                    <SelectItem value="B-Book">B-Book</SelectItem>
                    <SelectItem value="A-Book">A-Book</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as RadarSort)}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="headroom_pct">Sort: Tightest %</SelectItem>
                    <SelectItem value="headroom_usd">Sort: Smallest $ Buffer</SelectItem>
                    <SelectItem value="loss">Sort: Largest Loss</SelectItem>
                    <SelectItem value="size">Sort: Account Size</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={pingChannel} onValueChange={(v) => setPingChannel(v as typeof pingChannel)}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Telegram + Push">Telegram + Push</SelectItem>
                    <SelectItem value="Email + Push">Email + Push</SelectItem>
                    <SelectItem value="SMS Urgent">SMS Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={filtered.length}
                onClear={selection.clear}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => handleBulkAction("ping")}
                  className="h-7 gap-1 text-xs"
                >
                  <BellRing className="h-3 w-3" />
                  Ping Selected
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => handleBulkAction("flatten")}
                  className="h-7 gap-1 text-xs"
                >
                  <ShieldOff className="h-3 w-3" />
                  Arm Flatten-Only
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canConfigure}
                  onClick={() => handleBulkAction("a_book")}
                  className="h-7 gap-1 text-xs"
                >
                  <ArrowRightLeft className="h-3 w-3" />
                  Shift to A-Book
                </Button>
              </BulkActionsBar>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={() => selection.toggleAll(filteredIds)}
                        aria-label="Select all visible accounts"
                      />
                    </th>
                    <th className="px-3 py-2.5">Trader &amp; Account</th>
                    <th className="px-3 py-2.5 text-end">Size / Equity / P&amp;L</th>
                    <th className="min-w-[165px] px-3 py-2.5">Daily Loss Headroom</th>
                    <th className="min-w-[165px] px-3 py-2.5">Max DD Headroom</th>
                    <th className="px-3 py-2.5">Book &amp; State</th>
                    <th className="px-3 py-2.5 text-end">Interventions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No monitored accounts match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((row) => {
                      const lastPing = store.nearBreachPingsSent[row.accountId];
                      const forcedRec = ops.forceFlattenedByAccountId[row.accountId];
                      const escalatedId = ops.escalatedCaseIdsByAccountId[row.accountId];
                      const isShockBreach = shockPct > 0 && shockBreachSet.has(row.accountId);
                      return (
                        <tr
                          key={row.accountId}
                          className={
                            isShockBreach ? "bg-rose-500/5" : "hover:bg-muted/20"
                          }
                        >
                          <td className="px-3 py-3">
                            <Checkbox
                              checked={selection.isSelected(row.accountId)}
                              onCheckedChange={() => selection.toggle(row.accountId)}
                              aria-label={`Select ${row.accountId}`}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">
                                {row.traderName}
                              </span>
                              <StatusBadge
                                tone={
                                  row.urgency === "critical"
                                    ? "danger"
                                    : row.urgency === "warning"
                                      ? "warning"
                                      : "info"
                                }
                              >
                                {row.urgency}
                              </StatusBadge>
                              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                {row.bindingFloor === "daily" ? "Daily Bound" : "Max DD Bound"}
                              </Badge>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                              <span>{row.accountId}</span>
                              {lastPing ? <span>· Pinged ({lastPing.split(" @ ")[0]})</span> : null}
                              {forcedRec ? (
                                <Badge variant="destructive" className="px-1 py-0 text-[9.5px]">
                                  Force Closed
                                </Badge>
                              ) : null}
                              {escalatedId ? (
                                <Badge variant="outline" className="px-1 py-0 text-[9.5px]">
                                  Case {escalatedId}
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-end font-mono tabular-nums">
                            <div className="font-semibold">
                              {formatCurrency(row.accountSizeUsd, tenant.currency)}
                            </div>
                            <div className="text-[10.5px] text-muted-foreground">
                              Eq {formatCurrency(row.estimatedEquityUsd, tenant.currency)}
                            </div>
                            <div
                              className={
                                row.floatingPnlUsd < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              }
                            >
                              {formatCurrency(row.floatingPnlUsd, tenant.currency)}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                              <span
                                className={
                                  row.dailyHeadroomPct <= ops.policy.criticalThresholdPct
                                    ? "font-bold text-rose-600 dark:text-rose-400"
                                    : "font-semibold"
                                }
                              >
                                {row.dailyHeadroomPct.toFixed(2)}% left
                              </span>
                              <span className="text-[10.5px] text-muted-foreground">
                                {formatCurrency(row.dailyHeadroomUsd, tenant.currency)}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full transition-all ${
                                  row.dailyHeadroomPct <= ops.policy.criticalThresholdPct
                                    ? "bg-rose-500"
                                    : row.dailyHeadroomPct <= ops.policy.warningThresholdPct
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                }`}
                                style={{ width: `${row.dailyUsedRatioPct}%` }}
                              />
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                              Floor {formatCurrency(row.dailyFloorUsd, tenant.currency)} ({row.dailyLossUsedPct.toFixed(2)}%/{row.dailyLossLimitPct.toFixed(1)}%)
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                              <span
                                className={
                                  row.maxDdHeadroomPct <= ops.policy.criticalThresholdPct
                                    ? "font-bold text-rose-600 dark:text-rose-400"
                                    : "font-semibold"
                                }
                              >
                                {row.maxDdHeadroomPct.toFixed(2)}% left
                              </span>
                              <span className="text-[10.5px] text-muted-foreground">
                                {formatCurrency(row.maxDdHeadroomUsd, tenant.currency)}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full transition-all ${
                                  row.maxDdHeadroomPct <= ops.policy.criticalThresholdPct
                                    ? "bg-rose-500"
                                    : row.maxDdHeadroomPct <= ops.policy.warningThresholdPct
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                }`}
                                style={{ width: `${row.maxDdUsedRatioPct}%` }}
                              />
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                              Floor {formatCurrency(row.maxDdFloorUsd, tenant.currency)} ({row.maxDdUsedPct.toFixed(2)}%/{row.maxDdLimitPct.toFixed(1)}%)
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              <Badge
                                variant={row.routingMode === "A-Book" ? "default" : "secondary"}
                                className="text-[10px]"
                              >
                                {row.routingMode}
                              </Badge>
                              {row.flattenOnly ? (
                                <StatusBadge tone="danger">Flatten-Only</StatusBadge>
                              ) : null}
                              {isShockBreach ? (
                                <StatusBadge tone="danger">Shock Breach</StatusBadge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-end">
                            <div className="flex flex-wrap justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canConfigure}
                                className="h-7 gap-1 px-2 text-[11px]"
                                onClick={() => {
                                  sendNearBreachPing(row.accountId, pingChannel);
                                  appendRadarInterventionLog({
                                    accountId: row.accountId,
                                    traderName: row.traderName,
                                    action: "ping",
                                    detail: `Sent ${row.tightestHeadroomPct.toFixed(2)}% headroom ping via ${pingChannel}`,
                                    actor: actorLabel,
                                  });
                                  toast({
                                    title: `Drawdown Alert Sent (${row.traderName})`,
                                    description: `Dispatched via ${pingChannel}.`,
                                  });
                                }}
                              >
                                <BellRing className="h-3 w-3" />
                                Ping
                              </Button>
                              <Button
                                size="sm"
                                variant={row.flattenOnly ? "destructive" : "outline"}
                                disabled={!canConfigure}
                                className="h-7 gap-1 px-2 text-[11px]"
                                onClick={() => {
                                  toggleNearBreachFlattenOnly(row.accountId);
                                  appendRadarInterventionLog({
                                    accountId: row.accountId,
                                    traderName: row.traderName,
                                    action: row.flattenOnly ? "unlock_entries" : "arm_flatten_only",
                                    detail: row.flattenOnly
                                      ? "Restored normal order entry"
                                      : "Blocked new entries (Flatten-Only)",
                                    actor: actorLabel,
                                  });
                                  toast({
                                    title: row.flattenOnly
                                      ? "Flatten-Only Cleared"
                                      : "Flatten-Only Armed",
                                    description: `${row.accountId} updated.`,
                                  });
                                }}
                              >
                                <ShieldOff className="h-3 w-3" />
                                {row.flattenOnly ? "Unlock" : "Flatten"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!canConfigure}
                                className="h-7 gap-1 px-2 text-[11px]"
                                onClick={() => {
                                  const next = row.routingMode === "A-Book" ? "B-Book" : "A-Book";
                                  toggleNearBreachRouting(row.accountId);
                                  appendRadarInterventionLog({
                                    accountId: row.accountId,
                                    traderName: row.traderName,
                                    action: "route_swap",
                                    detail: `Swapped execution book -> ${next}`,
                                    actor: actorLabel,
                                  });
                                  toast({
                                    title: `Routing Swapped (${row.accountId})`,
                                    description: `Shifted to ${next} execution.`,
                                  });
                                }}
                              >
                                <ArrowRightLeft className="h-3 w-3" />
                                {row.routingMode === "A-Book" ? "B-Book" : "A-Book"}
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={!canConfigure}
                                className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  setForceFlattenTarget(row);
                                  setForceReason("");
                                  setForceError(null);
                                }}
                              >
                                Force Close
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={!escalatedId && !canConfigure}
                                className="h-7 px-2 text-[11px]"
                                onClick={() => handleEscalate(row)}
                              >
                                {escalatedId ? "View Case" : "Escalate"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Recent Radar Interventions Log */}
        {ops.interventionLog.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Recent Radar Interventions Log</CardTitle>
              <CardDescription className="text-xs">
                Session audit feed of manual, bulk, auto-sweep, and force-flatten actions.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y text-xs">
                {ops.interventionLog.slice(0, 10).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <span className="font-semibold text-foreground">
                        {entry.accountId} ({entry.traderName})
                      </span>{" "}
                      <Badge variant="outline" className="px-1.5 py-0 font-mono text-[10px]">
                        {entry.action}
                      </Badge>
                      <p className="text-[11px] text-muted-foreground">{entry.detail}</p>
                    </div>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {entry.actor} · {new Date(entry.atIso).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </PageContent>

      {/* Auto-Guardrail Policy Dialog */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Near-Breach Guardrail Policy</DialogTitle>
            <DialogDescription>
              Configure urgency tiers and automated sweep thresholds. Updating refreshes all
              gauges and sweep eligibility immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="nbr-crit" className="text-xs">Critical Threshold (%)</Label>
              <Input
                id="nbr-crit"
                type="number"
                step="0.05"
                value={draftPolicy.criticalThresholdPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, criticalThresholdPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nbr-warn" className="text-xs">Warning Threshold (%)</Label>
              <Input
                id="nbr-warn"
                type="number"
                step="0.05"
                value={draftPolicy.warningThresholdPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, warningThresholdPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nbr-ping" className="text-xs">Auto-Ping Headroom (%)</Label>
              <Input
                id="nbr-ping"
                type="number"
                step="0.05"
                value={draftPolicy.autoPingThresholdPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, autoPingThresholdPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nbr-flat" className="text-xs">Auto Flatten-Only (%)</Label>
              <Input
                id="nbr-flat"
                type="number"
                step="0.05"
                value={draftPolicy.autoFlattenThresholdPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, autoFlattenThresholdPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nbr-abook" className="text-xs">Auto A-Book Headroom (%)</Label>
              <Input
                id="nbr-abook"
                type="number"
                step="0.05"
                value={draftPolicy.autoABookThresholdPct}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, autoABookThresholdPct: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="nbr-cap" className="text-xs">Auto A-Book Min Capital ($)</Label>
              <Input
                id="nbr-cap"
                type="number"
                value={draftPolicy.autoABookMinCapitalUsd}
                onChange={(e) => setDraftPolicy({ ...draftPolicy, autoABookMinCapitalUsd: Number(e.target.value) })}
                disabled={!canConfigure}
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetPolicy} disabled={!canConfigure}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPolicyOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSavePolicy} disabled={!canConfigure}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Emergency Force-Flatten Dialog */}
      <Dialog
        open={Boolean(forceFlattenTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setForceFlattenTarget(null);
            setForceError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emergency Force-Flatten &amp; Close All</DialogTitle>
            <DialogDescription>
              Close all live positions on{" "}
              <span className="font-mono font-semibold text-foreground">
                {forceFlattenTarget?.accountId}
              </span>{" "}
              ({forceFlattenTarget?.traderName}) and lock the account to Flatten-Only.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="nbr-force-reason" className="text-xs font-semibold">
              Mandatory Audit Rationale (min 8 characters)
            </Label>
            <Textarea
              id="nbr-force-reason"
              value={forceReason}
              onChange={(e) => {
                setForceReason(e.target.value);
                if (forceError) setForceError(null);
              }}
              placeholder="e.g., Imminent daily drawdown breach during FOMC spike; protecting remaining capital."
              rows={3}
              className="text-xs"
            />
            {forceError ? (
              <p className="text-xs text-destructive">{forceError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setForceFlattenTarget(null);
                setForceError(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmForceFlatten}>
              Confirm Force-Flatten
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
