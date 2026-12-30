"use client";

/**
 * A-Book Copy-Mirroring & Hedge Desk Studio (`?view=copy-mirroring`).
 *
 * Extends `@pfaas/platform-core`'s copy-mirror rules with institutional
 * dealing-desk controls:
 * - Global Emergency Kill Switch & Firm-Wide Circuit Breakers
 * - Follow vs Reverse (Fade) mirroring direction & editable risk/slippage caps
 * - Realized Live LP P&L vs. Sim P&L tracking error / slippage drag telemetry
 * - LP Venue Margin Utilization & Latency Health cards
 * - Cross-trader Net Symbol Exposure & Natural Internal Offset %
 * - Dynamic Enroll Funded Trader workflow (pulls from tenant accounts)
 * - Sim-vs-LP Copy Execution Blotter & Chronological Governance Audit Trail
 * - RBAC gating (`getTradingRoleCapabilities`)
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  formatDisplayCurrency,
  getCopyMirrorRulesVersion,
  getUiPreferencesVersion,
  readCopyMirrorRules,
  readUiPreferences,
  resetCopyMirrorRules,
  subscribeCopyMirrorRules,
  subscribeUiPreferences,
  type CopyMirrorTraderRule,
} from "@pfaas/platform-core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Gauge,
  History,
  Lock,
  Power,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  LP_TARGETS,
  MULTIPLIER_STEPS,
  buildCopyMirrorCsvRows,
  buildEnrichedMirrorRules,
  computeDeskSummaryMetrics,
  computeLpMarginHealth,
  computeSymbolNetExposure,
  generateMirrorBlotterFills,
  validateEnrollTraderInput,
  validateKillSwitchReason,
  validateRuleUpdateInput,
  type EnrichedMirrorRule,
  type LpTargetVenue,
  type MirrorBlotterFill,
  type MirrorDirection,
} from "@/modules/trading/copy-mirroring-logic";
import {
  enrollTraderIntoMirrorBook,
  getCopyMirrorOpsState,
  removeCustomEnrolledTrader,
  resetCopyMirrorOpsForTenant,
  saveMirrorRuleGuardAndParams,
  toggleMasterMirrorKillSwitch,
  updateGlobalMirrorDeskConfig,
  useCopyMirrorOpsVersion,
} from "@/modules/trading/copy-mirroring-store";

type RosterFilter = "all" | "active" | "paused" | "reverse" | "alerts";
type BlotterFilter = "all" | MirrorBlotterFill["status"];

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function CopyMirroringPage() {
  const { runtime, user, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const actor = user?.name ?? user?.email ?? "Dealing Desk";

  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canMutate = caps.canIntervenePositions;
  const canExport = caps.canExportAccounts;

  const version = useSyncExternalStore(
    subscribeCopyMirrorRules,
    getCopyMirrorRulesVersion,
    () => 0,
  );
  const uiVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const opsVersion = useCopyMirrorOpsVersion();

  const platformRules = useMemo(() => {
    void version;
    return readCopyMirrorRules();
  }, [version]);

  const opsState = useMemo(() => {
    void opsVersion;
    return getCopyMirrorOpsState(tenantId);
  }, [tenantId, opsVersion]);

  const currency = useMemo(() => {
    void uiVersion;
    return readUiPreferences().currency;
  }, [uiVersion]);

  const tenantAccounts = useMemo(() => getTenantAccounts(tenantId), [tenantId]);

  const enriched = useMemo(
    () =>
      buildEnrichedMirrorRules({
        platformRules,
        customRules: opsState.customRules,
        guardsById: opsState.guardsById,
        globalConfig: opsState.globalConfig,
      }),
    [platformRules, opsState],
  );

  const metrics = useMemo(
    () => computeDeskSummaryMetrics(enriched, opsState.globalConfig),
    [enriched, opsState.globalConfig],
  );

  const lpHealth = useMemo(() => computeLpMarginHealth(enriched), [enriched]);
  const symbolExposure = useMemo(() => computeSymbolNetExposure(enriched), [enriched]);
  const blotterFills = useMemo(() => generateMirrorBlotterFills(enriched), [enriched]);

  const lpChartData = useMemo(() => {
    return lpHealth.map((h) => ({
      lp: h.lp,
      notionalK: Math.round(h.mirroredNotionalUsd / 1_000),
      maxRiskK: Math.round(h.dailyRiskCapUsd / 1_000),
    }));
  }, [lpHealth]);

  // Filters
  const [search, setSearch] = useState("");
  const [lpFilter, setLpFilter] = useState<string>("all");
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>("all");
  const [blotterFilter, setBlotterFilter] = useState<BlotterFilter>("all");

  const visibleRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((r) => {
      if (lpFilter !== "all" && r.lpTarget !== lpFilter) return false;
      if (rosterFilter === "active" && !r.effectiveEnabled) return false;
      if (rosterFilter === "paused" && r.effectiveEnabled) return false;
      if (rosterFilter === "reverse" && r.guard.direction !== "reverse") return false;
      if (
        rosterFilter === "alerts" &&
        !r.slippageBreachAlert &&
        !r.sharpeDecayAlert &&
        r.preview.status !== "Capped"
      ) {
        return false;
      }
      if (q) {
        return `${r.traderName} ${r.accountId} ${r.primaryStyle} ${r.primarySymbol}`
          .toLowerCase()
          .includes(q);
      }
      return true;
    });
  }, [enriched, lpFilter, rosterFilter, search]);

  const visibleBlotter = useMemo(
    () =>
      blotterFills.filter(
        (f) => blotterFilter === "all" || f.status === blotterFilter,
      ),
    [blotterFills, blotterFilter],
  );

  // Dialog states
  const [resetOpen, setResetOpen] = useState(false);

  const [killSwitchOpen, setKillSwitchOpen] = useState(false);
  const [killSwitchReason, setKillSwitchReason] = useState("");
  const [killSwitchError, setKillSwitchError] = useState<string | null>(null);

  const [editingRule, setEditingRule] = useState<EnrichedMirrorRule | null>(null);
  const [editMult, setEditMult] = useState("1");
  const [editDailyRisk, setEditDailyRisk] = useState("5000");
  const [editSlippage, setEditSlippage] = useState("0.7");
  const [editDirection, setEditDirection] = useState<MirrorDirection>("follow");
  const [editMaxLot, setEditMaxLot] = useState("5");
  const [editMinHold, setEditMinHold] = useState("15");
  const [editAutoPauseDd, setEditAutoPauseDd] = useState("4.5");
  const [editSkipNews, setEditSkipNews] = useState(true);
  const [editExcludedSymbols, setEditExcludedSymbols] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editErrors, setEditErrors] = useState<string[]>([]);

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollAccountPick, setEnrollAccountPick] = useState(
    () => tenantAccounts[0]?.id ?? "",
  );
  const [enrollStyle, setEnrollStyle] = useState("Intraday FX Momentum");
  const [enrollMult, setEnrollMult] = useState("1");
  const [enrollDirection, setEnrollDirection] = useState<MirrorDirection>("follow");
  const [enrollLp, setEnrollLp] = useState<LpTargetVenue>("PrimeXM-LD4");
  const [enrollDailyRisk, setEnrollDailyRisk] = useState("4000");
  const [enrollSlippage, setEnrollSlippage] = useState("0.6");
  const [enrollReason, setEnrollReason] = useState("");
  const [enrollErrors, setEnrollErrors] = useState<string[]>([]);

  const [cbDailyStop, setCbDailyStop] = useState(
    String(opsState.globalConfig.firmDailyLossStopUsd),
  );
  const [cbGrossCap, setCbGrossCap] = useState(
    String(opsState.globalConfig.firmMaxGrossNotionalUsd),
  );
  const [cbMinSharpe, setCbMinSharpe] = useState(
    String(opsState.globalConfig.autoCutMinSharpe),
  );
  const [cbSlippageLimit, setCbSlippageLimit] = useState(
    String(opsState.globalConfig.autoCutSlippageBreachLimit),
  );
  const [cbSkipNews, setCbSkipNews] = useState(opsState.globalConfig.defaultSkipNews);

  const openEditRule = (rule: EnrichedMirrorRule) => {
    setEditingRule(rule);
    setEditMult(String(rule.multiplier));
    setEditDailyRisk(String(rule.maxDailyRiskUsd));
    setEditSlippage(String(rule.slippageCapPips));
    setEditDirection(rule.guard.direction);
    setEditMaxLot(String(rule.guard.maxLotPerTrade));
    setEditMinHold(String(rule.guard.minSignalHoldSec));
    setEditAutoPauseDd(String(rule.guard.autoPauseOnDrawdownPct));
    setEditSkipNews(rule.guard.skipNewsWindows);
    setEditExcludedSymbols(rule.guard.excludedSymbols.join(", "));
    setEditReason("");
    setEditErrors([]);
  };

  const handleSaveRuleConfig = () => {
    if (!editingRule) return;
    const mult = Number(editMult);
    const maxDailyRiskUsd = Number(editDailyRisk);
    const slippageCapPips = Number(editSlippage);
    const maxLotPerTrade = Number(editMaxLot);
    const autoPauseOnDrawdownPct = Number(editAutoPauseDd);

    const check = validateRuleUpdateInput({
      multiplier: mult,
      maxDailyRiskUsd,
      slippageCapPips,
      maxLotPerTrade,
      autoPauseOnDrawdownPct,
    });
    const errors = [...check.errors];
    if (editReason.trim().length < 5) {
      errors.push("Provide an audit reason (minimum 5 characters).");
    }
    if (errors.length > 0) {
      setEditErrors(errors);
      return;
    }

    const excludedSymbols = editExcludedSymbols
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    saveMirrorRuleGuardAndParams({
      tenantId,
      ruleId: editingRule.id,
      accountId: editingRule.accountId,
      traderName: editingRule.traderName,
      isCustom: editingRule.isCustomEnrolled,
      rulePatch: {
        multiplier: mult,
        maxDailyRiskUsd,
        slippageCapPips,
      },
      guardPatch: {
        direction: editDirection,
        maxLotPerTrade,
        minSignalHoldSec: Math.max(0, Number(editMinHold) || 0),
        autoPauseOnDrawdownPct,
        skipNewsWindows: editSkipNews,
        excludedSymbols,
      },
      reason: editReason.trim(),
      actor,
    });

    setEditingRule(null);
    toast({
      title: `Updated ${editingRule.traderName}`,
      description: `${editDirection.toUpperCase()} at ${mult}x · Cap $${maxDailyRiskUsd.toLocaleString()}/day.`,
    });
  };

  const handleConfirmEnroll = () => {
    const picked =
      tenantAccounts.find((a) => a.id === enrollAccountPick) ?? tenantAccounts[0];
    if (!picked) {
      setEnrollErrors(["No tenant account available to enroll."]);
      return;
    }
    const check = validateEnrollTraderInput({
      accountId: picked.login,
      traderName: picked.traderName,
      primaryStyle: enrollStyle,
      accountSizeUsd: picked.balance,
      multiplier: Number(enrollMult),
      maxDailyRiskUsd: Number(enrollDailyRisk),
      slippageCapPips: Number(enrollSlippage),
      reason: enrollReason,
    });
    if (!check.valid) {
      setEnrollErrors(check.errors);
      return;
    }

    const id = `cm-custom-${picked.id}-${Date.now().toString(36)}`;
    const newRule: CopyMirrorTraderRule = {
      id,
      traderName: picked.traderName,
      accountId: `ACC-${picked.login}`,
      tenantName,
      primaryStyle: enrollStyle.trim(),
      accountSizeUsd: picked.balance,
      sharpe: 2.15,
      winRatePct: 62.5,
      simulatedPnlUsd: Math.max(0, Math.round(picked.equity - picked.balance)),
      projectedDailyPnlUsd: Math.round(picked.balance * 0.005),
      multiplier: Number(enrollMult),
      maxDailyRiskUsd: Number(enrollDailyRisk),
      slippageCapPips: Number(enrollSlippage),
      lpTarget: enrollLp,
      enabled: true,
    };

    enrollTraderIntoMirrorBook({
      tenantId,
      rule: newRule,
      guard: {
        direction: enrollDirection,
        maxLotPerTrade: Math.max(1, Math.round(picked.balance / 25_000)),
        skipNewsWindows: opsState.globalConfig.defaultSkipNews,
        minSignalHoldSec: 15,
        autoPauseOnDrawdownPct: 4.5,
        excludedSymbols: [],
      },
      reason: enrollReason.trim(),
      actor,
    });
    setEnrollOpen(false);
    setEnrollReason("");
    setEnrollErrors([]);
    toast({
      title: `Enrolled ${picked.traderName}`,
      description: `Live ${enrollDirection.toUpperCase()} mirroring at ${enrollMult}x on ${enrollLp}.`,
    });
  };

  const handleConfirmKillSwitch = () => {
    const check = validateKillSwitchReason(killSwitchReason);
    if (!check.valid) {
      setKillSwitchError(check.error);
      return;
    }
    const nextActive = !opsState.globalConfig.masterKillSwitchActive;
    toggleMasterMirrorKillSwitch({
      tenantId,
      active: nextActive,
      reason: killSwitchReason.trim(),
      actor,
    });
    setKillSwitchOpen(false);
    setKillSwitchReason("");
    setKillSwitchError(null);
    toast({
      title: nextActive
        ? "Master Kill Switch ENGAGED"
        : "Master Kill Switch cleared",
      description: nextActive
        ? "All live LP copy-mirroring has been halted."
        : "Eligible signal traders have resumed mirroring.",
      variant: nextActive ? "destructive" : "default",
    });
  };

  const handleSaveCircuitBreakers = () => {
    const dailyStop = Number(cbDailyStop);
    const grossCap = Number(cbGrossCap);
    const minSharpe = Number(cbMinSharpe);
    const slipLimit = Number(cbSlippageLimit);
    if (!Number.isFinite(dailyStop) || dailyStop < 1_000 || !Number.isFinite(grossCap) || grossCap < 50_000) {
      toast({
        title: "Invalid circuit breaker values",
        description: "Daily stop must be ≥ $1,000 and gross notional cap ≥ $50,000.",
        variant: "destructive",
      });
      return;
    }
    updateGlobalMirrorDeskConfig({
      tenantId,
      actor,
      reason: "Updated firm-wide A-Book circuit breaker policy",
      patch: {
        firmDailyLossStopUsd: dailyStop,
        firmMaxGrossNotionalUsd: grossCap,
        autoCutMinSharpe: Number.isFinite(minSharpe) ? minSharpe : 1.75,
        autoCutSlippageBreachLimit: Number.isFinite(slipLimit) ? slipLimit : 5,
        defaultSkipNews: cbSkipNews,
      },
    });
    toast({
      title: "Circuit breakers saved",
      description: `Daily stop $${dailyStop.toLocaleString()} · Gross cap $${grossCap.toLocaleString()}.`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildCopyMirrorCsvRows(visibleRules);
    exportToCsv(
      rows,
      [
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "accountId", header: "Account ID", value: (r) => r.accountId },
        { key: "style", header: "Style", value: (r) => r.style },
        { key: "direction", header: "Direction", value: (r) => r.direction },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "multiplier", header: "Multiplier", value: (r) => r.multiplier },
        { key: "lpTarget", header: "LP Venue", value: (r) => r.lpTarget },
        { key: "sharpe", header: "Sharpe", value: (r) => r.sharpe },
        { key: "winRatePct", header: "Win Rate (%)", value: (r) => r.winRatePct },
        { key: "mirroredExposureUsd", header: "Mirrored Book ($)", value: (r) => r.mirroredExposureUsd },
        { key: "dailyRiskCapUsd", header: "Daily Risk Cap ($)", value: (r) => r.dailyRiskCapUsd },
        { key: "riskUtilPct", header: "VaR Util (%)", value: (r) => r.riskUtilPct },
        { key: "realizedLivePnlUsd", header: "Realized Live P&L ($)", value: (r) => r.realizedLivePnlUsd },
        { key: "trackingErrorUsd", header: "Tracking Error ($)", value: (r) => r.trackingErrorUsd },
        { key: "avgLatencyMs", header: "Avg Latency (ms)", value: (r) => r.avgLatencyMs },
        { key: "avgSlippagePips", header: "Avg Slippage (pips)", value: (r) => r.avgSlippagePips },
        { key: "slippageCapPips", header: "Slippage Cap (pips)", value: (r) => r.slippageCapPips },
        { key: "skipNewsWindows", header: "Skip News", value: (r) => r.skipNewsWindows },
      ],
      `copy-mirroring-desk-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported A-Book copy-mirroring matrix CSV",
      entity: "copy-mirror",
      module: "trading",
      summary: `Exported ${rows.length} mirrored trader rule(s)`,
      severity: "info",
    });
    toast({ title: "Copy-mirroring rules exported", description: `${rows.length} rows exported.` });
  };

  const ksActive = opsState.globalConfig.masterKillSwitchActive;

  return (
    <Page>
      <PageHeader
        title="A-Book Copy-Mirroring & Hedge Desk"
        description="Mirror high-Sharpe funded traders (Follow) or fade weak flow (Reverse) onto prime LP bridges with live tracking error, net exposure, and circuit breakers."
        icon={Copy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("sim-to-live-desk")}
              className="h-8 text-xs gap-1"
            >
              Sim-to-Live
              <ExternalLink className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("server-catalog")}
              className="h-8 text-xs gap-1"
            >
              Servers
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canMutate || tenantAccounts.length === 0}
              onClick={() => {
                setEnrollAccountPick(tenantAccounts[0]?.id ?? "");
                setEnrollReason("");
                setEnrollErrors([]);
                setEnrollOpen(true);
              }}
              className="h-8 text-xs gap-1.5"
            >
              <UserPlus className="h-3.5 w-3.5" /> Enroll Trader
            </Button>
            <Button
              size="sm"
              variant={ksActive ? "default" : "destructive"}
              disabled={!canMutate}
              onClick={() => {
                setKillSwitchReason("");
                setKillSwitchError(null);
                setKillSwitchOpen(true);
              }}
              className="h-8 text-xs gap-1.5"
            >
              <Power className="h-3.5 w-3.5" />
              {ksActive ? "Resume Desk" : "Kill Switch"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canExport}
              onClick={handleExportCsv}
              className="h-8 text-xs gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canMutate}
              onClick={() => setResetOpen(true)}
              className="h-8 text-xs gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {/* RBAC / Kill Switch Alert Banner */}
        {ksActive ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/50 bg-rose-500/10 px-4 py-3 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                <strong>MASTER KILL SWITCH ACTIVE.</strong> All live LP copy-mirroring is halted. Reason:{" "}
                <em>{opsState.globalConfig.killSwitchReason ?? "Emergency pause"}</em>
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!canMutate}
              className="h-7 text-xs"
              onClick={() => {
                setKillSwitchReason("");
                setKillSwitchError(null);
                setKillSwitchOpen(true);
              }}
            >
              Resume Desk
            </Button>
          </div>
        ) : !canMutate ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs">
            <Lock className="h-4 w-4 text-amber-600" />
            <span>
              <strong>Read-only mode.</strong> Your role lacks position/risk intervention permission — mirroring controls are locked.
            </span>
          </div>
        ) : metrics.alertCount > 0 ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span>
                <strong>{metrics.alertCount} trader alert(s) detected</strong> — review slippage breaches, Sharpe decay below {opsState.globalConfig.autoCutMinSharpe}, or capped VaR utilization.
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setRosterFilter("alerts")}
            >
              Show Alerts
            </Button>
          </div>
        ) : null}

        {/* 5-Card Dealing Desk KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Active Mirrored"
            value={`${metrics.activeCount} / ${metrics.totalCount}`}
            deltaLabel={`${metrics.followCount} Follow · ${metrics.reverseCount} Reverse`}
            icon={Copy}
            tone={ksActive ? "negative" : "positive"}
          />
          <MetricCard
            label="Mirrored Notional"
            value={formatDisplayCurrency(metrics.totalMirroredNotionalUsd, currency, {
              compact: true,
            })}
            deltaLabel={`${metrics.grossNotionalUtilPct}% of firm gross cap`}
            icon={DollarSign}
            tone={metrics.grossNotionalUtilPct >= 85 ? "warning" : "default"}
          />
          <MetricCard
            label="Realized Live LP P&L"
            value={formatDisplayCurrency(metrics.realizedLivePnlUsd, currency, {
              signed: true,
              decimals: 0,
            })}
            deltaLabel={`Drag ${formatDisplayCurrency(metrics.totalTrackingErrorUsd, currency, { signed: true, decimals: 0 })} vs sim`}
            icon={TrendingUp}
            tone={metrics.realizedLivePnlUsd >= 0 ? "positive" : "negative"}
          />
          <MetricCard
            label="Execution Quality"
            value={`${metrics.avgSlippagePips}p`}
            deltaLabel={`Avg latency ${metrics.avgLatencyMs}ms · ${metrics.alertCount} alert(s)`}
            icon={Gauge}
            tone={metrics.alertCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Cohort Sharpe"
            value={metrics.avgSharpe.toFixed(2)}
            deltaLabel={`Auto-cut floor ${opsState.globalConfig.autoCutMinSharpe.toFixed(2)}`}
            icon={ShieldCheck}
            tone={
              metrics.activeCount > 0 && metrics.avgSharpe < opsState.globalConfig.autoCutMinSharpe
                ? "warning"
                : "default"
            }
          />
        </div>

        <Tabs defaultValue="roster" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="roster" className="gap-1.5">
              <Copy className="h-3.5 w-3.5" />
              Signal Roster ({enriched.length})
            </TabsTrigger>
            <TabsTrigger value="risk" className="gap-1.5">
              <ArrowLeftRight className="h-3.5 w-3.5" />
              LP Health &amp; Net Exposure
            </TabsTrigger>
            <TabsTrigger value="blotter" className="gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              Copy Blotter ({blotterFills.length})
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Audit Trail ({opsState.logs.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Signal Roster & Recharts LP Chart */}
          <TabsContent value="roster" className="space-y-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-primary" />
                  Mirrored Exposure &amp; Daily Risk Budget by Liquidity Venue ($K)
                </CardTitle>
                <CardDescription className="text-xs">
                  Live breakdown of mirrored notional book ($K) versus configured daily risk cap ($K) per LP bridge.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div data-testid="copy-mirror-lp-chart" className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={lpChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                      <XAxis
                        dataKey="lp"
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickFormatter={(v) => `$${v}k`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                        formatter={(val: number, name: string) => [
                          `$${val}K`,
                          name === "notionalK" ? "Mirrored Notional" : "Daily Risk Cap",
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar
                        dataKey="notionalK"
                        name="Mirrored Notional ($K)"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="maxRiskK"
                        name="Daily Risk Cap ($K)"
                        fill="#3b82f6"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <CardTitle className="text-base">Signal Trader Mirroring Roster</CardTitle>
                    <CardDescription className="text-xs">
                      Toggle Follow/Reverse, edit daily VaR &amp; slippage caps, adjust multipliers (0.25x–2.5x), or reroute LP bridges.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search trader, account, symbol…"
                      className="h-8 w-48 text-xs"
                    />
                    <Select value={lpFilter} onValueChange={setLpFilter}>
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue placeholder="All LPs" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All LP Venues</SelectItem>
                        {LP_TARGETS.map((lp) => (
                          <SelectItem key={lp} value={lp}>
                            {lp}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={rosterFilter}
                      onValueChange={(v) => setRosterFilter(v as RosterFilter)}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Traders</SelectItem>
                        <SelectItem value="active">Active Only</SelectItem>
                        <SelectItem value="paused">Paused / Off</SelectItem>
                        <SelectItem value="reverse">Reverse / Fade</SelectItem>
                        <SelectItem value="alerts">With Alerts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {visibleRules.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                    No signal traders match your active filters.
                  </div>
                ) : (
                  visibleRules.map((rule) => (
                    <div
                      key={rule.id}
                      data-testid={`copy-mirror-rule-${rule.id}`}
                      className={cn(
                        "flex flex-col gap-3 rounded-lg border p-4 transition-colors xl:flex-row xl:items-center xl:justify-between",
                        rule.effectiveEnabled
                          ? "border-border bg-card"
                          : "border-border/60 bg-muted/30 opacity-80",
                      )}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {rule.traderName}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {rule.accountId}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-semibold",
                              rule.guard.direction === "reverse"
                                ? "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                                : "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                            )}
                          >
                            {rule.guard.direction.toUpperCase()}
                          </Badge>
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {rule.primarySymbol}
                          </Badge>
                          {rule.isCustomEnrolled && (
                            <Badge variant="outline" className="text-[10px]">
                              Enrolled
                            </Badge>
                          )}
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 text-[10px] font-semibold",
                              !rule.effectiveEnabled
                                ? "bg-muted text-muted-foreground"
                                : rule.preview.status === "Optimal"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : rule.preview.status === "Elevated"
                                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                    : "bg-rose-500/15 text-rose-700 dark:text-rose-300",
                            )}
                          >
                            {!rule.enabled
                              ? "Paused"
                              : ksActive
                                ? "Kill-Switched"
                                : `${rule.preview.status} (${rule.preview.riskUtilizationPct}% VaR)`}
                          </span>
                          {rule.slippageBreachAlert && (
                            <Badge variant="destructive" className="text-[10px]">
                              Slippage &gt; Cap
                            </Badge>
                          )}
                          {rule.sharpeDecayAlert && (
                            <Badge variant="outline" className="border-amber-500/50 text-amber-600 text-[10px]">
                              Sharpe &lt; {opsState.globalConfig.autoCutMinSharpe}
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                          <span>
                            Sharpe <strong className="text-foreground">{rule.sharpe.toFixed(2)}</strong>
                          </span>
                          <span>
                            Live P&amp;L{" "}
                            <strong
                              className={
                                rule.realizedLivePnlUsd >= 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }
                            >
                              {formatDisplayCurrency(rule.realizedLivePnlUsd, currency, {
                                signed: true,
                                decimals: 0,
                              })}
                            </strong>
                          </span>
                          <span>
                            Slippage{" "}
                            <strong className={rule.slippageBreachAlert ? "text-rose-600" : "text-foreground"}>
                              {rule.avgSlippagePips}p / {rule.slippageCapPips}p
                            </strong>
                          </span>
                          <span>
                            Latency <strong className="text-foreground">{rule.avgLatencyMs}ms</strong>
                          </span>
                          <span>
                            Daily Cap{" "}
                            <strong className="text-foreground">
                              ${rule.maxDailyRiskUsd.toLocaleString()}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap items-center gap-0.5 rounded-md border bg-muted/40 p-0.5">
                          {MULTIPLIER_STEPS.map((mult) => (
                            <button
                              key={mult}
                              type="button"
                              disabled={!canMutate}
                              onClick={() => {
                                saveMirrorRuleGuardAndParams({
                                  tenantId,
                                  ruleId: rule.id,
                                  accountId: rule.accountId,
                                  traderName: rule.traderName,
                                  isCustom: rule.isCustomEnrolled,
                                  rulePatch: { multiplier: mult },
                                  guardPatch: {},
                                  reason: `Quick multiplier step update to ${mult}x`,
                                  actor,
                                });
                                toast({
                                  title: `Updated ${rule.traderName}`,
                                  description: `Mirror ratio set to ${mult}x on ${rule.lpTarget}.`,
                                });
                              }}
                              className={cn(
                                "rounded px-1.5 py-1 font-mono text-[10px] font-medium tabular-nums transition-colors",
                                rule.multiplier === mult
                                  ? "bg-background text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {mult}x
                            </button>
                          ))}
                        </div>

                        <Select
                          disabled={!canMutate}
                          value={rule.lpTarget}
                          onValueChange={(nextLp) => {
                            const typedLp = nextLp as LpTargetVenue;
                            saveMirrorRuleGuardAndParams({
                              tenantId,
                              ruleId: rule.id,
                              accountId: rule.accountId,
                              traderName: rule.traderName,
                              isCustom: rule.isCustomEnrolled,
                              rulePatch: { lpTarget: typedLp },
                              guardPatch: {},
                              reason: `Rerouted LP target to ${typedLp}`,
                              actor,
                            });
                            toast({
                              title: `Rerouted ${rule.traderName}`,
                              description: `Mirrored fills routed to ${typedLp}.`,
                            });
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Liquidity venue for ${rule.traderName}`}
                            className="h-8 w-[138px] text-xs font-medium"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LP_TARGETS.map((lp) => (
                              <SelectItem key={lp} value={lp}>
                                {lp}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!canMutate}
                          className="h-8 text-xs gap-1"
                          onClick={() => openEditRule(rule)}
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          Risk
                        </Button>

                        {rule.isCustomEnrolled && canMutate && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${rule.traderName}`}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              removeCustomEnrolledTrader({
                                tenantId,
                                ruleId: rule.id,
                                accountId: rule.accountId,
                                traderName: rule.traderName,
                                reason: "Removed custom-enrolled signal trader",
                                actor,
                              });
                              toast({ title: `Removed ${rule.traderName}` });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}

                        <Switch
                          disabled={!canMutate}
                          checked={rule.enabled}
                          onCheckedChange={(enabled) => {
                            saveMirrorRuleGuardAndParams({
                              tenantId,
                              ruleId: rule.id,
                              accountId: rule.accountId,
                              traderName: rule.traderName,
                              isCustom: rule.isCustomEnrolled,
                              rulePatch: { enabled },
                              guardPatch: {},
                              reason: enabled
                                ? `Resumed mirroring at ${rule.multiplier}x`
                                : "Paused mirroring (B-Book fallback)",
                              actor,
                            });
                            toast({
                              title: enabled
                                ? `Resumed ${rule.traderName}`
                                : `Paused ${rule.traderName}`,
                            });
                          }}
                          aria-label={`Toggle mirroring for ${rule.traderName}`}
                        />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: LP Health, Net Symbol Exposure & Circuit Breakers */}
          <TabsContent value="risk" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {lpHealth.map((lp) => (
                <Card key={lp.lp}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="font-mono text-sm">{lp.lp}</CardTitle>
                      <StatusBadge
                        tone={
                          lp.health === "strained"
                            ? "danger"
                            : lp.health === "elevated"
                              ? "warning"
                              : "success"
                        }
                      >
                        {lp.health}
                      </StatusBadge>
                    </div>
                    <CardDescription className="text-[11px]">
                      {lp.activeTraders} active trader(s) · {lp.avgLatencyMs}ms avg
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Notional</span>
                      <span className="font-mono font-medium">
                        {formatDisplayCurrency(lp.mirroredNotionalUsd, currency, { compact: true })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Margin Used</span>
                      <span className="font-mono font-medium">
                        {lp.marginUtilPct}% (${Math.round(lp.marginUsedUsd / 1000)}k / ${Math.round(lp.marginBudgetUsd / 1000)}k)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Avg Slippage</span>
                      <span className="font-mono font-medium">{lp.avgSlippagePips}p</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Net Symbol Exposure &amp; Natural Internal Offset
                </CardTitle>
                <CardDescription className="text-xs">
                  Aggregates Follow and Reverse mirrored notionals by instrument to spot crowding and LP netting efficiency.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {symbolExposure.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No active mirrored exposure right now.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead>
                        <tr className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5">Symbol</th>
                          <th className="px-3 py-2.5">Traders</th>
                          <th className="px-3 py-2.5">Gross Long</th>
                          <th className="px-3 py-2.5">Gross Short</th>
                          <th className="px-3 py-2.5">Net Directional</th>
                          <th className="px-4 py-2.5 text-end">Natural Offset</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {symbolExposure.map((row) => (
                          <tr key={row.symbol} className="hover:bg-muted/25 tabular-nums">
                            <td className="px-4 py-2.5 font-mono font-semibold">{row.symbol}</td>
                            <td className="px-3 py-2.5">{row.activeTraders}</td>
                            <td className="px-3 py-2.5 font-mono text-emerald-600 dark:text-emerald-400">
                              {formatDisplayCurrency(row.longNotionalUsd, currency, { compact: true })}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-rose-600 dark:text-rose-400">
                              {formatDisplayCurrency(row.shortNotionalUsd, currency, { compact: true })}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-semibold">
                              {formatDisplayCurrency(row.netNotionalUsd, currency, { signed: true, compact: true })}
                            </td>
                            <td className="px-4 py-2.5 text-end font-mono">{row.naturalOffsetPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Firm-Wide Circuit Breakers &amp; Auto-Cut Policy
                </CardTitle>
                <CardDescription className="text-xs">
                  Automated desk guardrails governing gross notional ceilings, daily loss stops, and Sharpe decay alerts.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Firm Daily Loss Stop (USD)</Label>
                    <Input
                      type="number"
                      disabled={!canMutate}
                      value={cbDailyStop}
                      onChange={(e) => setCbDailyStop(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Max Gross Notional (USD)</Label>
                    <Input
                      type="number"
                      disabled={!canMutate}
                      value={cbGrossCap}
                      onChange={(e) => setCbGrossCap(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Auto-Cut Min Sharpe</Label>
                    <Input
                      type="number"
                      step="0.05"
                      disabled={!canMutate}
                      value={cbMinSharpe}
                      onChange={(e) => setCbMinSharpe(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Slippage Breach Limit</Label>
                    <Input
                      type="number"
                      disabled={!canMutate}
                      value={cbSlippageLimit}
                      onChange={(e) => setCbSlippageLimit(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs">
                    <Switch
                      disabled={!canMutate}
                      checked={cbSkipNews}
                      onCheckedChange={setCbSkipNews}
                    />
                    Default new enrollments to Skip High-Impact News Windows
                  </label>
                  <Button
                    size="sm"
                    disabled={!canMutate}
                    onClick={handleSaveCircuitBreakers}
                  >
                    Save Circuit Breakers
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Live Copy Execution Blotter */}
          <TabsContent value="blotter">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      Sim-vs-LP Copy Execution Blotter
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Audit fill slippage, latency, direction inversion, and skipped/capped orders across prime LPs.
                    </CardDescription>
                  </div>
                  <Select
                    value={blotterFilter}
                    onValueChange={(v) => setBlotterFilter(v as BlotterFilter)}
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Executions</SelectItem>
                      <SelectItem value="Filled">Filled</SelectItem>
                      <SelectItem value="Slippage-Skipped">Slippage-Skipped</SelectItem>
                      <SelectItem value="Cap-Blocked">Cap-Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead>
                      <tr className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5">Time</th>
                        <th className="px-3 py-2.5">Trader</th>
                        <th className="px-3 py-2.5">Symbol / Side</th>
                        <th className="px-3 py-2.5">Lots (Sig &rarr; LP)</th>
                        <th className="px-3 py-2.5">Sim &rarr; LP Price</th>
                        <th className="px-3 py-2.5">Slip / Lat</th>
                        <th className="px-3 py-2.5">Venue</th>
                        <th className="px-4 py-2.5 text-end">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y tabular-nums">
                      {visibleBlotter.map((f) => (
                        <tr key={f.id} className="hover:bg-muted/25">
                          <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                            {formatTime(f.timestamp)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-foreground">{f.traderName}</div>
                            <div className="font-mono text-[10px] text-muted-foreground">{f.accountId}</div>
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {f.symbol}{" "}
                            <span
                              className={
                                f.side === "buy" ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"
                              }
                            >
                              {f.side.toUpperCase()}
                            </span>{" "}
                            <span className="text-[10px] text-muted-foreground">({f.direction})</span>
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {f.signalLots} &rarr; {f.mirroredLots}
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {f.simPrice} &rarr; {f.lpPrice}
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {f.slippagePips}p · {f.latencyMs}ms
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">{f.lpTarget}</td>
                          <td className="px-4 py-2.5 text-end">
                            <StatusBadge
                              tone={
                                f.status === "Filled"
                                  ? "success"
                                  : f.status === "Slippage-Skipped"
                                    ? "warning"
                                    : "danger"
                              }
                            >
                              {f.status}
                            </StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Audit Trail */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Dealing Desk Audit Trail ({opsState.logs.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[420px] space-y-2 overflow-y-auto text-xs">
                {opsState.logs.length === 0 ? (
                  <p className="text-muted-foreground">
                    No dealing-desk changes logged yet in this session.
                  </p>
                ) : (
                  opsState.logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-2 rounded border px-3 py-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-medium text-foreground">{entry.summary}</div>
                        {entry.reason && (
                          <div className="text-[11px] text-muted-foreground">
                            Reason: {entry.reason}
                          </div>
                        )}
                        <div className="text-[10px] text-muted-foreground">
                          {entry.actor} · {new Date(entry.at).toLocaleString()}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 text-[10px] capitalize",
                          entry.severity === "critical"
                            ? "border-rose-500/40 text-rose-600"
                            : entry.severity === "warning"
                              ? "border-amber-500/40 text-amber-600"
                              : "text-muted-foreground",
                        )}
                      >
                        {entry.severity}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Master Kill Switch Dialog */}
      <Dialog open={killSwitchOpen} onOpenChange={setKillSwitchOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {ksActive ? "Resume A-Book Copy-Mirroring Desk?" : "Engage Master Kill Switch?"}
            </DialogTitle>
            <DialogDescription>
              {ksActive
                ? "Re-enables live LP execution for all individually active signal traders."
                : `Immediately halts mirroring across ${metrics.activeCount} active trader(s) (${formatDisplayCurrency(metrics.totalMirroredNotionalUsd, currency, { compact: true })} notional).`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Mandatory Audit Reason (min 5 chars)</Label>
            <Textarea
              rows={3}
              value={killSwitchReason}
              onChange={(e) => {
                setKillSwitchReason(e.target.value);
                if (killSwitchError) setKillSwitchError(null);
              }}
              placeholder="e.g. LP feed spike / correlated exposure breach"
            />
            {killSwitchError && (
              <p className="text-[11px] font-medium text-destructive">{killSwitchError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setKillSwitchOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={ksActive ? "default" : "destructive"}
              onClick={handleConfirmKillSwitch}
            >
              {ksActive ? "Resume Desk" : "Halt All Mirroring"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Per-Trader Risk Caps & Guard Dialog */}
      <Dialog
        open={editingRule !== null}
        onOpenChange={(o) => !o && setEditingRule(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Risk Caps &amp; Execution Guard — {editingRule?.traderName}
            </DialogTitle>
            <DialogDescription>
              Configure Follow vs Reverse direction, daily VaR limit, slippage ceiling, and execution filters.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Mirror Direction</Label>
                <Select
                  value={editDirection}
                  onValueChange={(v) => setEditDirection(v as MirrorDirection)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="follow">Follow (Copy A-Book)</SelectItem>
                    <SelectItem value="reverse">Reverse (Fade Flow)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Lot Multiplier (0.1x–5.0x)</Label>
                <Input
                  type="number"
                  step="0.25"
                  value={editMult}
                  onChange={(e) => setEditMult(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Daily Risk Cap (USD)</Label>
                <Input
                  type="number"
                  value={editDailyRisk}
                  onChange={(e) => setEditDailyRisk(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Slippage Cap (Pips)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={editSlippage}
                  onChange={(e) => setEditSlippage(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Lot / Trade</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={editMaxLot}
                  onChange={(e) => setEditMaxLot(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Auto-Pause Drawdown (%)</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={editAutoPauseDd}
                  onChange={(e) => setEditAutoPauseDd(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Signal Hold (sec)</Label>
                <Input
                  type="number"
                  value={editMinHold}
                  onChange={(e) => setEditMinHold(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                Skip News Windows
                <Switch checked={editSkipNews} onCheckedChange={setEditSkipNews} />
              </label>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Excluded Symbols (comma-separated)</Label>
              <Input
                value={editExcludedSymbols}
                onChange={(e) => setEditExcludedSymbols(e.target.value)}
                placeholder="e.g. USDTRY, BTCUSD"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Audit Reason (min 5 chars)</Label>
              <Textarea
                rows={2}
                value={editReason}
                onChange={(e) => {
                  setEditReason(e.target.value);
                  if (editErrors.length) setEditErrors([]);
                }}
              />
            </div>
            {editErrors.length > 0 && (
              <div className="space-y-0.5 rounded border border-destructive/40 bg-destructive/5 p-2 text-[11px] text-destructive">
                {editErrors.map((err) => (
                  <p key={err}>&bull; {err}</p>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRule(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveRuleConfig}>Save Risk Config</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enroll Funded Trader Dialog */}
      <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enroll Trader into A-Book Mirroring</DialogTitle>
            <DialogDescription>
              Promote an account from {tenantName} directly into live LP copy-mirroring.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Select Account</Label>
              <Select value={enrollAccountPick} onValueChange={setEnrollAccountPick}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose account" />
                </SelectTrigger>
                <SelectContent>
                  {tenantAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      #{a.login} — {a.traderName} (${a.balance.toLocaleString()} {a.phase})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Primary Trading Style</Label>
              <Input
                value={enrollStyle}
                onChange={(e) => setEnrollStyle(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Direction</Label>
                <Select
                  value={enrollDirection}
                  onValueChange={(v) => setEnrollDirection(v as MirrorDirection)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="follow">Follow</SelectItem>
                    <SelectItem value="reverse">Reverse (Fade)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">LP Venue</Label>
                <Select
                  value={enrollLp}
                  onValueChange={(v) => setEnrollLp(v as LpTargetVenue)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LP_TARGETS.map((lp) => (
                      <SelectItem key={lp} value={lp}>
                        {lp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Multiplier</Label>
                <Input
                  type="number"
                  step="0.25"
                  value={enrollMult}
                  onChange={(e) => setEnrollMult(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Daily Risk Cap ($)</Label>
                <Input
                  type="number"
                  value={enrollDailyRisk}
                  onChange={(e) => setEnrollDailyRisk(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Slippage Cap (Pips)</Label>
              <Input
                type="number"
                step="0.1"
                value={enrollSlippage}
                onChange={(e) => setEnrollSlippage(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Enrollment Reason (min 5 chars)</Label>
              <Textarea
                rows={2}
                value={enrollReason}
                onChange={(e) => {
                  setEnrollReason(e.target.value);
                  if (enrollErrors.length) setEnrollErrors([]);
                }}
                placeholder="e.g. 90-day Sharpe > 2.2 confirmed by Risk Desk"
              />
            </div>
            {enrollErrors.length > 0 && (
              <div className="space-y-0.5 rounded border border-destructive/40 bg-destructive/5 p-2 text-[11px] text-destructive">
                {enrollErrors.map((err) => (
                  <p key={err}>&bull; {err}</p>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEnrollOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmEnroll}>Enroll Trader</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset A-Book copy-mirroring allocations?</AlertDialogTitle>
            <AlertDialogDescription>
              Restores default multipliers, LP assignments, circuit breakers, and clears custom enrollments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetCopyMirrorRules();
                resetCopyMirrorOpsForTenant({ tenantId, actor });
                recordAudit({
                  action: "Reset A-Book copy-mirroring rules to defaults",
                  entity: "copy-mirror",
                  module: "trading",
                  summary: "Restored default A-Book copy-mirroring multipliers and LP assignments",
                  severity: "warning",
                });
                toast({
                  title: "Mirroring rules reset",
                  description: "Restored default A-Book copy-mirroring allocations.",
                });
                setResetOpen(false);
              }}
            >
              Reset Defaults
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
