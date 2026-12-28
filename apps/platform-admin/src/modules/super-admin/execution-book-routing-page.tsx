"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowRightLeft,
  Download,
  Gauge,
  Lock,
  Radar,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  evaluateBookRoutingPolicy,
  simulateShockExposure,
  type EvaluatedBookPolicy,
  type ExecutionBookMode,
  type InterventionMode,
  type TenantExecutionPolicy,
} from "@/lib/platform/prop-ops-logic";
import {
  toggleToxicFlowTrigger,
  updateExecutionBookPolicy,
  usePropOpsStore,
} from "@/lib/platform/prop-ops-store";

interface PolicyRow {
  policy: TenantExecutionPolicy;
  evalRes: EvaluatedBookPolicy;
}

const MODE_LABELS: Record<ExecutionBookMode, string> = {
  b_book: "B-Book (Internalized)",
  hybrid_c_book: "Hybrid C-Book",
  a_book_stp: "A-Book STP",
};

const INTERVENTION_LABELS: Record<InterventionMode, string> = {
  mid_eval_warning: "Mid-Eval Warning Notice",
  leverage_stepdown: "Dynamic Leverage Step-Down",
  auto_hedge_lp: "Auto-Hedge LP Mirror",
  review_only: "Manual Risk Desk Review",
};

export function ExecutionBookRoutingPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly &&
    can(["*", "platform.security.manage", "platform.config.manage", "platform.infra.manage"], user);

  const { executionPolicies, toxicityTriggers } = usePropOpsStore();

  const [modeFilter, setModeFilter] = useState<string>("all");
  const [shockPctInput, setShockPctInput] = useState<string>("3.0");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Drawer editor state
  const [editMode, setEditMode] = useState<ExecutionBookMode>("hybrid_c_book");
  const [editHedgePct, setEditHedgePct] = useState<string>("50");
  const [editCapUsd, setEditCapUsd] = useState<string>("3000000");
  const [editToxThreshold, setEditToxThreshold] = useState<string>("75");
  const [editSlippageBps, setEditSlippageBps] = useState<string>("4.0");
  const [editIntervention, setEditIntervention] = useState<InterventionMode>("leverage_stepdown");

  // Two-operator override state
  const [emergencyOverrideTarget, setEmergencyOverrideTarget] =
    useState<TenantExecutionPolicy | null>(null);

  const evaluatedRows = useMemo<PolicyRow[]>(
    () =>
      executionPolicies.map((policy) => ({
        policy,
        evalRes: evaluateBookRoutingPolicy(policy),
      })),
    [executionPolicies],
  );

  const filteredRows = useMemo(() => {
    if (modeFilter === "all") return evaluatedRows;
    if (modeFilter === "auto_hedge_active") {
      return evaluatedRows.filter((r) => r.evalRes.toxicityStatus === "auto_hedge_active");
    }
    return evaluatedRows.filter((r) => r.policy.routingMode === modeFilter);
  }, [evaluatedRows, modeFilter]);

  const summary = useMemo(() => {
    const totalNetDirectional = evaluatedRows.reduce(
      (s, r) => s + r.policy.netDirectionalExposureUsd,
      0,
    );
    const totalHedged = evaluatedRows.reduce((s, r) => s + r.evalRes.hedgedNotionalUsd, 0);
    const totalUnhedged = evaluatedRows.reduce(
      (s, r) => s + r.evalRes.unhedgedBBookExposureUsd,
      0,
    );
    const fleetHedgeRatioPct =
      totalNetDirectional > 0 ? Math.round((totalHedged / totalNetDirectional) * 100) : 0;
    const autoHedgeAlerts = evaluatedRows.filter(
      (r) => r.evalRes.toxicityStatus === "auto_hedge_active" || r.evalRes.capBreached,
    ).length;
    const midEvalInterventions = evaluatedRows.reduce((s, r) => s + r.policy.interventions30d, 0);
    return {
      totalNetDirectional,
      totalHedged,
      totalUnhedged,
      fleetHedgeRatioPct,
      autoHedgeAlerts,
      midEvalInterventions,
    };
  }, [evaluatedRows]);

  const shockSim = useMemo(() => {
    const parsed = Number(shockPctInput);
    const shock = Number.isFinite(parsed) && parsed > 0 ? parsed : 3.0;
    return simulateShockExposure(executionPolicies, shock);
  }, [executionPolicies, shockPctInput]);

  const selectedRow = evaluatedRows.find((r) => r.policy.id === selectedId) ?? null;

  const openInspector = (policy: TenantExecutionPolicy) => {
    setSelectedId(policy.id);
    setEditMode(policy.routingMode);
    setEditHedgePct(String(policy.lpHedgeRatioPct));
    setEditCapUsd(String(policy.bBookExposureCapUsd));
    setEditToxThreshold(String(policy.autoHedgeToxicityThreshold));
    setEditSlippageBps(String(policy.maxSlippageGuardrailBps));
    setEditIntervention(policy.midEvalIntervention);
  };

  const handleSavePolicy = () => {
    if (!selectedRow || !canManage) return;
    const hedge = Number(editHedgePct);
    const cap = Number(editCapUsd);
    const tox = Number(editToxThreshold);
    const slip = Number(editSlippageBps);
    if (
      !Number.isFinite(hedge) ||
      hedge < 0 ||
      hedge > 100 ||
      !Number.isFinite(cap) ||
      cap < 100_000 ||
      !Number.isFinite(tox) ||
      tox < 20 ||
      tox > 100 ||
      !Number.isFinite(slip) ||
      slip < 0.5 ||
      slip > 50
    ) {
      toast({
        title: "Invalid routing parameters",
        description:
          "Ensure LP hedge is 0–100%, B-Book cap ≥ $100k, toxicity threshold is 20–100, and slippage guardrail is 0.5–50 bps.",
        variant: "destructive",
      });
      return;
    }

    updateExecutionBookPolicy(
      selectedRow.policy.id,
      {
        routingMode: editMode,
        lpHedgeRatioPct: Math.round(hedge),
        bBookExposureCapUsd: Math.round(cap),
        autoHedgeToxicityThreshold: Math.round(tox),
        maxSlippageGuardrailBps: Number(slip.toFixed(1)),
        midEvalIntervention: editIntervention,
      },
      user.name,
    );
    toast({
      title: `Routing policy updated — ${selectedRow.policy.tenantName}`,
      description: `${MODE_LABELS[editMode]} · ${Math.round(hedge)}% LP hedge · ${INTERVENTION_LABELS[editIntervention]}.`,
    });
    setSelectedId(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Prop Firm", value: (r) => r.policy.tenantName },
        { key: "engine", header: "Engine", value: (r) => r.policy.engine },
        { key: "mode", header: "Routing Mode", value: (r) => r.policy.routingMode },
        { key: "hedgePct", header: "LP Hedge %", value: (r) => r.policy.lpHedgeRatioPct },
        { key: "lp", header: "Primary LP Venue", value: (r) => r.policy.primaryLpVenue },
        { key: "netDir", header: "Net Directional USD", value: (r) => r.policy.netDirectionalExposureUsd },
        { key: "unhedged", header: "Unhedged B-Book USD", value: (r) => r.evalRes.unhedgedBBookExposureUsd },
        { key: "cap", header: "B-Book Cap USD", value: (r) => r.policy.bBookExposureCapUsd },
        { key: "tox", header: "Toxicity Score", value: (r) => r.policy.toxicityScore },
        { key: "intervention", header: "Mid-Eval Intervention", value: (r) => r.policy.midEvalIntervention },
      ],
      `execution-book-routing-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<PolicyRow>[] = [
    {
      key: "tenant",
      header: "Prop Firm & Engine",
      sortValue: (r) => r.policy.tenantName,
      cell: ({ policy }) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{policy.tenantName}</span>
            {policy.emergencyHedgeLocked ? (
              <StatusBadge tone="danger">Emergency A-Book Lock</StatusBadge>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {policy.engine} · LP: {policy.primaryLpVenue}
          </p>
        </div>
      ),
    },
    {
      key: "routingMode",
      header: "Execution Book",
      sortValue: (r) => r.policy.lpHedgeRatioPct,
      cell: ({ policy }) => (
        <div className="space-y-0.5">
          <StatusBadge
            tone={
              policy.routingMode === "a_book_stp"
                ? "success"
                : policy.routingMode === "hybrid_c_book"
                  ? "info"
                  : "warning"
            }
          >
            {MODE_LABELS[policy.routingMode]}
          </StatusBadge>
          <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {policy.lpHedgeRatioPct}% LP hedged / {100 - policy.lpHedgeRatioPct}% B-Book
          </p>
        </div>
      ),
    },
    {
      key: "unhedged",
      header: "Unhedged B-Book vs Cap",
      sortValue: (r) => r.evalRes.bBookCapUtilizationPct,
      cell: ({ policy, evalRes }) => (
        <div className="w-36 space-y-1">
          <div className="flex justify-between font-mono text-[11px] tabular-nums">
            <span
              className={cn(
                evalRes.capBreached && "font-semibold text-rose-700 dark:text-rose-400",
              )}
            >
              ${formatCompact(evalRes.unhedgedBBookExposureUsd)}
            </span>
            <span className="text-muted-foreground">/ ${formatCompact(policy.bBookExposureCapUsd)}</span>
          </div>
          <Progress value={Math.min(100, evalRes.bBookCapUtilizationPct)} className="h-1.5" />
        </div>
      ),
    },
    {
      key: "toxicity",
      header: "Flow Toxicity",
      numeric: true,
      sortValue: (r) => r.policy.toxicityScore,
      cell: ({ policy, evalRes }) => (
        <div className="flex flex-col items-end gap-0.5">
          <StatusBadge
            tone={
              evalRes.toxicityStatus === "auto_hedge_active"
                ? "danger"
                : evalRes.toxicityStatus === "elevated"
                  ? "warning"
                  : "success"
            }
          >
            {policy.toxicityScore}/100 (Trig {policy.autoHedgeToxicityThreshold})
          </StatusBadge>
          <span className="font-mono text-[10.5px] text-muted-foreground">
            Rec: {MODE_LABELS[evalRes.recommendedMode]}
          </span>
        </div>
      ),
    },
    {
      key: "intervention",
      header: "Mid-Eval Intervention",
      sortValue: (r) => r.policy.interventions30d,
      cell: ({ policy }) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">
            {INTERVENTION_LABELS[policy.midEvalIntervention]}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {policy.interventions30d} early actions (30d) · ±{policy.maxSlippageGuardrailBps} bps
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: ({ policy }) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              openInspector(policy);
            }}
          >
            <SlidersHorizontal className="me-1 h-3 w-3" />
            {canManage ? "Configure" : "Inspect"}
          </Button>
          {canManage && !policy.emergencyHedgeLocked ? (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2.5 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                setEmergencyOverrideTarget(policy);
              }}
            >
              Force 100% A-Book
            </Button>
          ) : null}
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
                  summary.autoHedgeAlerts > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.autoHedgeAlerts > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.autoHedgeAlerts > 0
                  ? `${summary.autoHedgeAlerts} firm${summary.autoHedgeAlerts === 1 ? "" : "s"} breaching B-Book cap or toxicity trigger`
                  : `Fleet ${summary.fleetHedgeRatioPct}% externally LP-hedged`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                A-Book / B-Book Execution Routing &amp; LP Hedging
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Govern per-tenant A-Book STP, Hybrid C-Book, and B-Book exposure caps, automated toxic-flow LP hedging rules, and mid-evaluation risk interventions that prevent post-hoc payout disputes.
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
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("systemic-symbol-radar")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Radar className="h-3.5 w-3.5" /> Symbol Radar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("broker-servers")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" /> Bridges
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
          aria-label="Execution book routing metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Fleet LP Hedge Coverage
              </span>
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.fleetHedgeRatioPct}%
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              ${formatCompact(summary.totalHedged)} hedged / ${formatCompact(summary.totalNetDirectional)} net
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Unhedged B-Book Exposure
              </span>
              <Activity className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${formatCompact(summary.totalUnhedged)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Retained warehouse risk across fleet
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setModeFilter((p) => (p === "auto_hedge_active" ? "all" : "auto_hedge_active"))
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Auto-Hedge / Cap Alerts
              </span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.autoHedgeAlerts > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.autoHedgeAlerts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Above toxicity or B-Book ceiling · click to filter
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Mid-Eval Interventions (30d)
              </span>
              <Gauge className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.midEvalInterventions}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Proactive warnings &amp; leverage step-downs
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Market Shock B-Book Stress Simulator ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Zap className="h-4 w-4 text-primary" />
              Directional Tail-Risk &amp; LP Hedge Offset Simulator
            </CardTitle>
            <CardDescription>
              Model an adverse directional move (e.g., XAUUSD/NQ CPI gap) across all prop firms to measure LP hedge protection versus unhedged B-Book drawdown.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-12 md:items-end">
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="shock-pct" className="text-xs">
                Adverse Price Move (%)
              </Label>
              <Input
                id="shock-pct"
                type="number"
                min={0.5}
                max={25}
                step={0.5}
                value={shockPctInput}
                onChange={(e) => setShockPctInput(e.target.value)}
                className="h-9 font-mono text-xs tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:col-span-9">
              <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                <p className="text-[11px] text-muted-foreground">Gross Adverse Move</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                  {formatCurrency(shockSim.grossDirectionalImpactUsd)}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-3">
                <p className="text-[11px] text-muted-foreground">LP Hedge Offset</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{formatCurrency(shockSim.lpHedgeOffsetUsd)}
                </p>
              </div>
              <div className="rounded-lg border border-rose-600/30 bg-rose-500/5 p-3">
                <p className="text-[11px] text-muted-foreground">Net Unhedged B-Book Loss</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                  -{formatCurrency(shockSim.netBBookLossUsd)}
                </p>
              </div>
              <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                <p className="text-[11px] text-muted-foreground">Firms Breaching Cap</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                  {shockSim.firmsBreachingCap} / {executionPolicies.length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Per-Firm Execution Book Table ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Per-Tenant Execution Book &amp; Mid-Evaluation Policy Matrix
              </CardTitle>
              <CardDescription>
                Forcing an emergency 100% A-Book STP lock routes through two-operator Maker-Checker approval.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All Books" },
                  { id: "b_book", label: "B-Book" },
                  { id: "hybrid_c_book", label: "Hybrid C-Book" },
                  { id: "a_book_stp", label: "A-Book STP" },
                  { id: "auto_hedge_active", label: "Toxicity Alerts" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={modeFilter === tab.id ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setModeFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.policy.id}
              searchableText={(r) =>
                `${r.policy.tenantName} ${r.policy.engine} ${r.policy.primaryLpVenue} ${r.policy.routingMode}`
              }
              searchPlaceholder="Search prop firm, engine, or LP venue…"
              onRowClick={(r) => openInspector(r.policy)}
              pageSize={10}
              emptyTitle="No routing policies match this filter"
              emptyDescription="Reset the book-mode filter to view all prop firm execution policies."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Automated Toxic-Flow Trigger Rules ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Fleet Toxic-Flow Detection &amp; Auto-Hedge Triggers
            </CardTitle>
            <CardDescription>
              Real-time execution classifiers that elevate toxicity scores and automatically route flagged trader accounts to A-Book LP mirroring or mid-evaluation leverage step-downs.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Detection Rule</TableHead>
                  <TableHead>Min Hold</TableHead>
                  <TableHead className="text-end">Toxicity Weight</TableHead>
                  <TableHead>Automated Response</TableHead>
                  <TableHead className="text-end">30d Hits</TableHead>
                  <TableHead className="text-end">Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {toxicityTriggers.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell className="font-medium text-foreground">{rule.name}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {rule.minHoldingSeconds}s
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      +{rule.toxicityWeight} pts
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[10.5px]">
                        {rule.action.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {rule.triggeredCount30d}
                    </TableCell>
                    <TableCell className="text-end">
                      <Switch
                        checked={rule.enabled}
                        disabled={!canManage}
                        aria-label={`Toggle ${rule.name}`}
                        onCheckedChange={() => {
                          toggleToxicFlowTrigger(rule.id, user.name);
                          toast({
                            title: rule.enabled ? "Trigger rule paused" : "Trigger rule activated",
                            description: `${rule.name} updated across fleet bridges.`,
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
      </PageContent>

      {/* Policy Configuration Sheet */}
      <Sheet open={Boolean(selectedRow)} onOpenChange={(o) => !o && setSelectedId(null)}>
        <SheetContent size="lg">
          {selectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">
                  Execution Routing — {selectedRow.policy.tenantName}
                </SheetTitle>
                <SheetDescription>
                  {selectedRow.policy.engine} · Primary LP: {selectedRow.policy.primaryLpVenue} · Backup:{" "}
                  {selectedRow.policy.backupLpVenue}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
                {!canManage ? (
                  <DrawerReadOnlyNotice message="Read-only access: modifying execution routing and LP hedge ratios requires Risk or Infrastructure Management permissions." />
                ) : null}

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Gross Funded Notional</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      ${formatCompact(selectedRow.policy.grossFundedNotionalUsd)}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Unhedged B-Book Exposure</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      ${formatCompact(selectedRow.evalRes.unhedgedBBookExposureUsd)} (
                      {selectedRow.evalRes.bBookCapUtilizationPct}% of cap)
                    </p>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <Label>Execution Book Mode</Label>
                    <Select
                      value={editMode}
                      onValueChange={(v) => {
                        const next = v as ExecutionBookMode;
                        setEditMode(next);
                        if (next === "a_book_stp") setEditHedgePct("100");
                        if (next === "b_book") setEditHedgePct("0");
                        if (next === "hybrid_c_book" && (editHedgePct === "0" || editHedgePct === "100")) {
                          setEditHedgePct("55");
                        }
                      }}
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="b_book">B-Book (Internalized)</SelectItem>
                        <SelectItem value="hybrid_c_book">Hybrid C-Book (Fractional Hedge)</SelectItem>
                        <SelectItem value="a_book_stp">A-Book STP (Full LP Pass-Through)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="eb-hedge">LP Hedge Ratio (%)</Label>
                      <Input
                        id="eb-hedge"
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canManage}
                        value={editHedgePct}
                        onChange={(e) => setEditHedgePct(e.target.value)}
                        className="h-9 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="eb-cap">B-Book Exposure Cap (USD)</Label>
                      <Input
                        id="eb-cap"
                        type="number"
                        min={100000}
                        step={100000}
                        disabled={!canManage}
                        value={editCapUsd}
                        onChange={(e) => setEditCapUsd(e.target.value)}
                        className="h-9 font-mono text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="eb-tox">Auto-Hedge Toxicity Trigger (20–100)</Label>
                      <Input
                        id="eb-tox"
                        type="number"
                        min={20}
                        max={100}
                        disabled={!canManage}
                        value={editToxThreshold}
                        onChange={(e) => setEditToxThreshold(e.target.value)}
                        className="h-9 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="eb-slip">Max Slippage Guardrail (bps)</Label>
                      <Input
                        id="eb-slip"
                        type="number"
                        min={0.5}
                        max={50}
                        step={0.5}
                        disabled={!canManage}
                        value={editSlippageBps}
                        onChange={(e) => setEditSlippageBps(e.target.value)}
                        className="h-9 font-mono text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Mid-Evaluation Intervention Policy</Label>
                    <Select
                      value={editIntervention}
                      onValueChange={(v) => setEditIntervention(v as InterventionMode)}
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mid_eval_warning">Mid-Eval Warning Notice</SelectItem>
                        <SelectItem value="leverage_stepdown">Dynamic Leverage Step-Down</SelectItem>
                        <SelectItem value="auto_hedge_lp">Auto-Hedge LP Mirror</SelectItem>
                        <SelectItem value="review_only">Manual Risk Desk Review</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Intervening during evaluation rather than at payout submission reduces chargeback disputes and social-media backlash.
                    </p>
                  </div>
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <Button size="sm" onClick={handleSavePolicy}>
                    Save Routing Policy
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Two-operator Emergency 100% A-Book STP Lock */}
      <SensitiveActionDialog
        open={emergencyOverrideTarget !== null}
        onOpenChange={(o) => !o && setEmergencyOverrideTarget(null)}
        actionKey="prop_ops.routing_mode_override"
        twoOperator
        requireReason
        tenantId={emergencyOverrideTarget?.tenantId}
        title={`Force 100% A-Book STP Lock — ${emergencyOverrideTarget?.tenantName ?? ""}`}
        consequence="Routes 100% of new funded exposure for this prop firm straight through to its primary LP venue and locks B-Book internalization until cleared by two operators."
        blastRadius={[
          `Tenant: ${emergencyOverrideTarget?.tenantName ?? ""}`,
          `Primary LP venue: ${emergencyOverrideTarget?.primaryLpVenue ?? ""}`,
          "Requires second operator approval in Approval Center before executing",
        ]}
        approvalPayload={
          emergencyOverrideTarget
            ? {
                policyId: emergencyOverrideTarget.id,
                routingMode: "a_book_stp",
                lpHedgeRatioPct: 100,
                emergencyHedgeLocked: true,
              }
            : undefined
        }
        beforeState={
          emergencyOverrideTarget
            ? {
                routingMode: emergencyOverrideTarget.routingMode,
                lpHedgeRatioPct: emergencyOverrideTarget.lpHedgeRatioPct,
                emergencyHedgeLocked: emergencyOverrideTarget.emergencyHedgeLocked,
              }
            : undefined
        }
        afterState={{
          routingMode: "a_book_stp",
          lpHedgeRatioPct: 100,
          emergencyHedgeLocked: true,
        }}
        onExecute={() => {
          // Executed via applyPropOpsApproval upon second-operator approval.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title: "Emergency A-Book lock submitted",
            description: `Approval request ${req.id} queued for second-operator sign-off.`,
          });
          setEmergencyOverrideTarget(null);
        }}
      />
    </Page>
  );
}
