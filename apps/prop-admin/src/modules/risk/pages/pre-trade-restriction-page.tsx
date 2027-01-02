"use client";

/**
 * Pre-Trade Restrictions Workbench (`?view=pre-trade-restrictions`).
 *
 * Full trade-time risk guardrail & execution-gate command desk:
 * - Emergency Close-Only Kill-Switch with mandatory rationale & audit log
 * - Order-Sizing, Max Open Positions, Mandatory Stop-Loss, & Weekend Pass Policy
 * - Conflict detector (expired news windows, symbol allow/deny collisions,
 *   leverage tier overlaps, invalid trading hours)
 * - 8-Gate Dry-Run Trade Validator wired to live tenant accounts & Weekend Pass
 *   add-on entitlements with per-gate pass/fail trace
 * - Complete RBAC-gated CRUD (`risk.configure`) with AlertDialog delete confirms
 *   for News Windows, Symbol Restrictions, Trading Hours (day chips), Leverage
 *   Tiers, and Holidays
 * - Filterable & exportable Blocked Trades Enforcement Log
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Filter,
  FlaskConical,
  Lock,
  OctagonX,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShieldBan,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  hasEntitlement,
  useAddOnVersion,
} from "@/lib/add-on-entitlements-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  addHoliday,
  addNewsWindow,
  addSymbolRestriction,
  getBlockedTrades,
  getHolidayCalendar,
  getLeverageTiers,
  getNewsWindows,
  getPreTradeStats,
  getSymbolRestrictions,
  getTradingHours,
  recordBlockedTrade,
  removeHoliday,
  removeNewsWindow,
  removeSymbolRestriction,
  updateNewsWindow,
  updateSymbolRestriction,
  upsertLeverageTier,
  upsertTradingHours,
  usePreTradeVersion,
  validateTrade,
  type BlockedTrade,
  type LeverageTier,
  type NewsWindow,
  type SymbolRestriction,
  type TradingHours,
} from "@/lib/pre-trade-restriction-store";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
  buildBlockedTradesCsvRows,
  detectPreTradeConflicts,
  evaluateAllPreTradeGates,
  filterBlockedTrades,
  validateOrderGuardPolicy,
  validateTradingHoursInput,
  type FullDryRunEvaluation,
  type PreTradeOrderGuardPolicy,
} from "../pre-trade-restrictions-logic";
import {
  resetOrderGuardPolicy,
  setEmergencyKillSwitch,
  updateOrderGuardPolicy,
  usePreTradeOpsState,
} from "../pre-trade-restrictions-ops-store";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PROGRAM_OPTIONS = [
  "All Programs",
  "2-Step Standard",
  "1-Step Express",
  "Instant Funded",
] as const;

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function newsWindowLiveStatus(
  nw: NewsWindow,
): { label: string; tone: "success" | "danger" | "warning" | "info" | "muted" } {
  const now = Date.now();
  const start = new Date(nw.startTime).getTime();
  const end = new Date(nw.endTime).getTime();
  if (!nw.enabled) return { label: "Disabled", tone: "muted" };
  if (now >= start && now <= end) return { label: "LIVE NOW", tone: "danger" };
  if (now < start) return { label: "Upcoming", tone: "info" };
  return { label: "Expired", tone: "warning" };
}

export function PreTradeRestrictionsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const preTradeVersion = usePreTradeVersion();
  const addOnVersion = useAddOnVersion();
  const ops = usePreTradeOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  const newsWindows = useMemo(() => {
    void preTradeVersion;
    return getNewsWindows();
  }, [preTradeVersion]);
  const tradingHours = useMemo(() => {
    void preTradeVersion;
    return getTradingHours();
  }, [preTradeVersion]);
  const symbolRestrictions = useMemo(() => {
    void preTradeVersion;
    return getSymbolRestrictions();
  }, [preTradeVersion]);
  const leverageTiers = useMemo(() => {
    void preTradeVersion;
    return getLeverageTiers();
  }, [preTradeVersion]);
  const holidays = useMemo(() => {
    void preTradeVersion;
    return getHolidayCalendar();
  }, [preTradeVersion]);
  const blockedTrades = useMemo(() => {
    void preTradeVersion;
    return getBlockedTrades();
  }, [preTradeVersion]);
  const stats = useMemo(() => {
    void preTradeVersion;
    return getPreTradeStats();
  }, [preTradeVersion]);

  const conflicts = useMemo(
    () =>
      detectPreTradeConflicts({
        newsWindows,
        symbolRestrictions,
        leverageTiers,
        tradingHours,
      }),
    [newsWindows, symbolRestrictions, leverageTiers, tradingHours],
  );

  // Kill-Switch & Order Guard Dialogs
  const [killOpen, setKillOpen] = useState(false);
  const [killReason, setKillReason] = useState("");
  const [killError, setKillError] = useState<string | null>(null);

  const [guardOpen, setGuardOpen] = useState(false);
  const [guardDraft, setGuardDraft] = useState<PreTradeOrderGuardPolicy>(
    ops.orderGuard,
  );
  const [guardError, setGuardError] = useState<string | null>(null);

  // News Window modal (Add + Edit)
  const [newsOpen, setNewsOpen] = useState(false);
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [nwName, setNwName] = useState("");
  const [nwSymbol, setNwSymbol] = useState("XAUUSD");
  const [nwSeverity, setNwSeverity] = useState<"high" | "medium" | "low">("high");
  const [nwStart, setNwStart] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() - 60_000)),
  );
  const [nwEnd, setNwEnd] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 15 * 60_000)),
  );

  // Symbol Restriction modal (Add + Edit)
  const [symOpen, setSymOpen] = useState(false);
  const [editingSymId, setEditingSymId] = useState<string | null>(null);
  const [srName, setSrName] = useState("");
  const [srSymbols, setSrSymbols] = useState("EXOTICUSD, USDMXN");
  const [srAction, setSrAction] = useState<"deny" | "allow">("deny");
  const [srProgramScope, setSrProgramScope] = useState<string>("All Programs");
  const [srReason, setSrReason] = useState(
    "High-spread exotic pair restricted on evaluation accounts",
  );

  // Trading Hours editor modal (with day chips)
  const [editHours, setEditHours] = useState<TradingHours | null>(null);
  const [thStart, setThStart] = useState("00:00");
  const [thEnd, setThEnd] = useState("23:59");
  const [thTz, setThTz] = useState("UTC");
  const [thDays, setThDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [thError, setThError] = useState<string | null>(null);

  // Leverage Tier modal (Add + Edit)
  const [tierOpen, setTierOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<LeverageTier | null>(null);
  const [ltName, setLtName] = useState("");
  const [ltMaxLev, setLtMaxLev] = useState("100");
  const [ltPhases, setLtPhases] = useState("phase-1, phase-2");
  const [ltPrograms, setLtPrograms] = useState("");

  // Holiday modal
  const [holOpen, setHolOpen] = useState(false);
  const [holName, setHolName] = useState("");
  const [holDate, setHolDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [holRegion, setHolRegion] = useState("US / Global");

  // Dry-Run 8-Gate Validator state
  const [dryAccountId, setDryAccountId] = useState(
    accounts[0]?.id ?? "ACC-100K-402",
  );
  const [drySymbol, setDrySymbol] = useState("XAUUSD");
  const [drySide, setDrySide] = useState<"buy" | "sell">("buy");
  const [dryVolume, setDryVolume] = useState("2.5");
  const [dryLeverage, setDryLeverage] = useState("100");
  const [dryPhase, setDryPhase] = useState("phase-1");
  const [dryProgram, setDryProgram] = useState("All Programs");
  const [dryTimestamp, setDryTimestamp] = useState(() =>
    toLocalDateTimeInput(new Date()),
  );
  const [dryOpenPos, setDryOpenPos] = useState("2");
  const [dryHasSl, setDryHasSl] = useState(true);
  const [dryEval, setDryEval] = useState<FullDryRunEvaluation | null>(null);

  // Blocked trades filters
  const [blockedSearch, setBlockedSearch] = useState("");
  const [blockedGate, setBlockedGate] = useState<
    "all" | BlockedTrade["restrictionType"]
  >("all");
  const filteredBlocked = useMemo(
    () =>
      filterBlockedTrades(blockedTrades, {
        search: blockedSearch,
        gate: blockedGate,
      }),
    [blockedTrades, blockedSearch, blockedGate],
  );

  const selectedDryAccount = useMemo(
    () => accounts.find((a) => a.id === dryAccountId) ?? null,
    [accounts, dryAccountId],
  );

  const dryHasWeekendPass = useMemo(() => {
    void addOnVersion;
    if (!selectedDryAccount) return false;
    return hasEntitlement(
      selectedDryAccount.traderId,
      selectedDryAccount.id,
      "weekend-trading",
    );
  }, [selectedDryAccount, addOnVersion]);

  // Handlers
  const handleConfirmKillSwitch = () => {
    if (!canConfigure) return;
    const nextActive = !ops.orderGuard.killSwitchActive;
    if (nextActive && killReason.trim().length < 8) {
      setKillError("Provide an emergency halt rationale (min 8 characters).");
      return;
    }
    setEmergencyKillSwitch(
      nextActive,
      killReason.trim() || "Trading resumed by Risk Officer",
      actor,
    );
    setKillOpen(false);
    setKillReason("");
    setKillError(null);
    toast({
      title: nextActive
        ? "Emergency Kill-Switch ENGAGED"
        : "Kill-Switch Released",
      description: nextActive
        ? "All new order entry is halted (close-only mode)."
        : "Pre-trade order gate returned to live state.",
      variant: nextActive ? "destructive" : "default",
    });
  };

  const handleSaveOrderGuard = () => {
    if (!canConfigure) return;
    const err = validateOrderGuardPolicy(guardDraft);
    if (err) {
      setGuardError(err);
      return;
    }
    updateOrderGuardPolicy(guardDraft, actor);
    setGuardOpen(false);
    setGuardError(null);
    toast({
      title: "Order-sizing policy saved",
      description: `FX ${guardDraft.maxLotFx} lots · Metals/Idx ${guardDraft.maxLotMetalsIndices} · Crypto ${guardDraft.maxLotCrypto}.`,
    });
  };

  const openAddNews = () => {
    setEditingNewsId(null);
    setNwName("");
    setNwSymbol("XAUUSD");
    setNwSeverity("high");
    setNwStart(toLocalDateTimeInput(new Date(Date.now() - 60_000)));
    setNwEnd(toLocalDateTimeInput(new Date(Date.now() + 15 * 60_000)));
    setNewsOpen(true);
  };

  const openEditNews = (nw: NewsWindow) => {
    setEditingNewsId(nw.id);
    setNwName(nw.name);
    setNwSymbol(nw.symbol);
    setNwSeverity(nw.severity);
    setNwStart(toLocalDateTimeInput(new Date(nw.startTime)));
    setNwEnd(toLocalDateTimeInput(new Date(nw.endTime)));
    setNewsOpen(true);
  };

  const handleSaveNews = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure || !nwName.trim()) return;
    const startDt = new Date(nwStart);
    const endDt = new Date(nwEnd);
    if (
      Number.isNaN(startDt.getTime()) ||
      Number.isNaN(endDt.getTime()) ||
      endDt <= startDt
    ) {
      toast({
        title: "Invalid schedule window",
        description: "End time must be strictly after start time.",
        variant: "destructive",
      });
      return;
    }
    const mins = Math.max(
      1,
      Math.round((endDt.getTime() - startDt.getTime()) / 60_000),
    );
    const payload = {
      name: nwName.trim(),
      symbol: nwSymbol.trim().toUpperCase() || "*",
      startTime: startDt.toISOString(),
      endTime: endDt.toISOString(),
      severity: nwSeverity,
      description: `Scheduled ${mins}m news blackout window`,
    };
    if (editingNewsId) {
      updateNewsWindow(editingNewsId, payload, actor);
      toast({ title: "News window updated", description: payload.name });
    } else {
      addNewsWindow({ ...payload, enabled: true }, actor);
      toast({
        title: "News blackout window scheduled",
        description: `${payload.name} (${mins}m window) saved.`,
      });
    }
    setNewsOpen(false);
  };

  const openAddSym = () => {
    setEditingSymId(null);
    setSrName("");
    setSrSymbols("EXOTICUSD, USDMXN");
    setSrAction("deny");
    setSrProgramScope("All Programs");
    setSrReason("High-spread exotic pair restricted on evaluation accounts");
    setSymOpen(true);
  };

  const openEditSym = (sr: SymbolRestriction) => {
    setEditingSymId(sr.id);
    setSrName(sr.name);
    setSrSymbols(sr.symbols);
    setSrAction(sr.action);
    setSrProgramScope(sr.appliesToPrograms[0] ?? "All Programs");
    setSrReason(sr.reason);
    setSymOpen(true);
  };

  const handleSaveSymbolRestriction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure || !srName.trim() || !srSymbols.trim()) return;
    const payload = {
      name: srName.trim(),
      symbols: srSymbols.trim().toUpperCase(),
      action: srAction,
      appliesToPrograms:
        srProgramScope === "All Programs" ? [] : [srProgramScope],
      reason: srReason.trim() || "Operator symbol policy",
    };
    if (editingSymId) {
      updateSymbolRestriction(editingSymId, payload, actor);
      toast({ title: "Symbol rule updated", description: payload.name });
    } else {
      addSymbolRestriction({ ...payload, enabled: true }, actor);
      toast({
        title: "Symbol restriction created",
        description: `${payload.symbols} (${payload.action}).`,
      });
    }
    setSymOpen(false);
  };

  const handleSaveTradingHours = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure || !editHours) return;
    const err = validateTradingHoursInput({
      startTime: thStart,
      endTime: thEnd,
      days: thDays,
      timezone: thTz,
    });
    if (err) {
      setThError(err);
      return;
    }
    upsertTradingHours(
      {
        ...editHours,
        startTime: thStart.trim(),
        endTime: thEnd.trim(),
        timezone: thTz.trim(),
        days: [...thDays].sort((a, b) => a - b),
      },
      actor,
    );
    toast({
      title: "Trading hours updated",
      description: `${editHours.name}: ${thStart}–${thEnd} ${thTz}.`,
    });
    setEditHours(null);
    setThError(null);
  };

  const openAddTier = () => {
    setEditingTier(null);
    setLtName("");
    setLtMaxLev("50");
    setLtPhases("funded");
    setLtPrograms("");
    setTierOpen(true);
  };

  const openEditTier = (t: LeverageTier) => {
    setEditingTier(t);
    setLtName(t.name);
    setLtMaxLev(String(t.maxLeverage));
    setLtPhases(t.appliesToPhases.join(", "));
    setLtPrograms(t.appliesToPrograms.join(", "));
    setTierOpen(true);
  };

  const handleSaveLeverageTier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure || !ltName.trim()) return;
    const maxLev = Math.max(1, Math.min(500, Number(ltMaxLev) || 50));
    const phases = ltPhases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const programs = ltPrograms
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    upsertLeverageTier(
      {
        id: editingTier?.id ?? `lev-${Date.now()}`,
        name: ltName.trim(),
        maxLeverage: maxLev,
        appliesToPhases: phases,
        appliesToPrograms: programs,
        enabled: editingTier?.enabled ?? true,
      },
      actor,
    );
    toast({
      title: editingTier ? "Leverage tier updated" : "Leverage tier added",
      description: `${ltName.trim()} cap set to 1:${maxLev}.`,
    });
    setTierOpen(false);
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure || !holName.trim() || !holDate) return;
    addHoliday(
      {
        name: holName.trim(),
        date: holDate,
        description: "Market holiday trading halt",
        region: holRegion.trim() || "Global",
        enabled: true,
      },
      actor,
    );
    setHolName("");
    setHolOpen(false);
    toast({
      title: "Holiday added",
      description: `${holName.trim()} (${holDate}) added to halt calendar.`,
    });
  };

  const runDryValidation = (recordIfBlocked: boolean) => {
    const atDate = new Date(dryTimestamp);
    const validAt = Number.isNaN(atDate.getTime()) ? new Date() : atDate;
    const programId = dryProgram === "All Programs" ? undefined : dryProgram;
    const fullEval = evaluateAllPreTradeGates({
      request: {
        accountId: dryAccountId.trim() || "ACC-DRY-RUN",
        symbol: drySymbol.trim().toUpperCase() || "EURUSD",
        side: drySide,
        volume: Number(dryVolume) || 1,
        leverage: Number(dryLeverage) || 100,
        phase: dryPhase,
        programId,
        at: validAt,
        hasStopLoss: dryHasSl,
        openPositionsCount: Number(dryOpenPos) || 0,
        hasWeekendPass: dryHasWeekendPass,
      },
      newsWindows,
      symbolRestrictions,
      leverageTiers,
      tradingHours,
      holidays,
      orderGuard: ops.orderGuard,
    });
    setDryEval(fullEval);

    if (!fullEval.allowed && recordIfBlocked) {
      const storeReq = {
        accountId: dryAccountId.trim() || "ACC-DRY-RUN",
        accountLogin: selectedDryAccount?.login,
        symbol: drySymbol.trim().toUpperCase() || "EURUSD",
        side: drySide,
        volume: Number(dryVolume) || 1,
        leverage: Number(dryLeverage) || 100,
        phase: dryPhase,
        programId,
        at: validAt,
      };
      const storeCheck = validateTrade(storeReq);
      const fallbackType: BlockedTrade["restrictionType"] =
        fullEval.primaryBlockGate === "news" ||
        fullEval.primaryBlockGate === "weekend" ||
        fullEval.primaryBlockGate === "symbol" ||
        fullEval.primaryBlockGate === "leverage" ||
        fullEval.primaryBlockGate === "hours" ||
        fullEval.primaryBlockGate === "holiday"
          ? fullEval.primaryBlockGate
          : "hours";
      recordBlockedTrade(
        storeReq,
        storeCheck.allowed
          ? {
              allowed: false,
              reason: fullEval.primaryReason ?? "Blocked by order-guard policy",
              restrictionType: fallbackType,
              restrictionId: fullEval.primaryBlockGate ?? "order-guard",
            }
          : storeCheck,
      );
      toast({
        title: "Simulated trade blocked & logged",
        description: fullEval.primaryReason ?? "Recorded in enforcement log.",
        variant: "destructive",
      });
    }
  };

  const handleExportBlocked = () => {
    const rows = buildBlockedTradesCsvRows(filteredBlocked);
    exportToCsv(`blocked-trades-${tid}.csv`, rows);
    toast({
      title: "Exported CSV",
      description: `${rows.length} blocked trade record(s) exported.`,
    });
  };

  const blockedColumns: Column<BlockedTrade>[] = [
    {
      key: "time",
      header: "Time",
      cell: (b) => (
        <span className="font-mono text-xs text-muted-foreground">
          {new Date(b.timestamp).toLocaleString()}
        </span>
      ),
      sortValue: (b) => b.timestamp,
    },
    {
      key: "account",
      header: "Account",
      cell: (b) => (
        <span className="font-mono text-xs font-medium">
          {b.accountLogin ?? b.accountId}
        </span>
      ),
    },
    {
      key: "order",
      header: "Order",
      cell: (b) => (
        <span className="font-mono text-xs uppercase">
          {b.side} {b.volume} {b.symbol}
        </span>
      ),
    },
    {
      key: "type",
      header: "Gate",
      cell: (b) => (
        <StatusBadge tone="danger">{b.restrictionType.toUpperCase()}</StatusBadge>
      ),
      sortValue: (b) => b.restrictionType,
    },
    {
      key: "reason",
      header: "Reason",
      cell: (b) => (
        <span className="text-xs text-muted-foreground">{b.reason}</span>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Pre-Trade Restrictions"
        description="Trade-time risk gates, emergency kill-switch, order-sizing/SL caps, conflict checks, and 8-gate dry-run order validation."
        icon={ShieldBan}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={ops.orderGuard.killSwitchActive ? "default" : "destructive"}
              className="gap-1.5"
              disabled={!canConfigure}
              onClick={() => {
                setKillReason("");
                setKillError(null);
                setKillOpen(true);
              }}
            >
              <OctagonX className="h-3.5 w-3.5" />
              {ops.orderGuard.killSwitchActive
                ? "Resume Trading"
                : "Kill-Switch"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setGuardDraft(ops.orderGuard);
                setGuardError(null);
                setGuardOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Order Caps
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportBlocked}
            >
              <Download className="h-3.5 w-3.5" />
              Export Blocked
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {ops.orderGuard.killSwitchActive ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-start gap-2">
              <OctagonX className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">
                  EMERGENCY CLOSE-ONLY KILL-SWITCH ACTIVE
                </p>
                <p className="mt-0.5">
                  {ops.orderGuard.killSwitchReason} · Triggered by{" "}
                  <strong>{ops.orderGuard.killSwitchUpdatedBy || "Risk Officer"}</strong>
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!canConfigure}
              onClick={() => {
                setKillReason("Normal market conditions restored");
                setKillOpen(true);
              }}
            >
              Release Halt
            </Button>
          </div>
        ) : null}

        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required to
              modify restrictions, leverage tiers, order caps, or engage the kill-switch.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Execution Gate"
            value={ops.orderGuard.killSwitchActive ? "HALTED" : "LIVE"}
            icon={ops.orderGuard.killSwitchActive ? OctagonX : ShieldCheck}
            tone={ops.orderGuard.killSwitchActive ? "negative" : "positive"}
            deltaLabel={`Max ${ops.orderGuard.maxLotFx} FX / ${ops.orderGuard.maxLotMetalsIndices} Metals · SL ${ops.orderGuard.requireStopLossOnEntry ? "REQ" : "OPT"}`}
          />
          <MetricCard
            label="News & Holidays"
            value={stats.activeNewsWindows + stats.holidays}
            tone="info"
            deltaLabel={`${stats.activeNewsWindows} news · ${stats.holidays} holidays`}
          />
          <MetricCard
            label="Symbol & Leverage"
            value={stats.activeSymbolRestrictions + stats.activeLeverageTiers}
            deltaLabel={`${stats.activeSymbolRestrictions} symbol · ${stats.activeLeverageTiers} leverage tiers`}
          />
          <MetricCard
            label="Config Conflicts"
            value={conflicts.length}
            icon={AlertTriangle}
            tone={
              conflicts.some((c) => c.severity === "critical")
                ? "negative"
                : conflicts.length > 0
                  ? "warning"
                  : "positive"
            }
            deltaLabel={
              conflicts.length === 0
                ? "Zero expired or colliding rules"
                : "Review flagged rule warnings"
            }
          />
          <MetricCard
            label="Blocked Trades"
            value={stats.totalBlockedTrades}
            tone={stats.totalBlockedTrades > 0 ? "warning" : "default"}
            deltaLabel="Logged in enforcement audit trail"
          />
        </div>

        {/* Conflict Banner */}
        {conflicts.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {conflicts.length} Pre-Trade Configuration Warning
                {conflicts.length === 1 ? "" : "s"}
              </span>
            </div>
            <ul className="list-disc space-y-1 pl-6 text-xs text-amber-900 dark:text-amber-200">
              {conflicts.map((c) => (
                <li key={c.id}>{c.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "news-embargo-control", label: "News Embargo" },
            { id: "weekend-trades", label: "Weekend Trades" },
            { id: "drawdown-model", label: "Drawdown Model" },
            { id: "risk-rule-engine", label: "Risk Rule Engine" },
            { id: "instrument-specs", label: "Instrument Specs" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* 8-Gate Dry-Run Trade Validator */}
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <FlaskConical className="h-4 w-4 text-primary" />
                8-Gate Dry-Run Trade Validator
              </h2>
              <p className="text-xs text-muted-foreground">
                Tests live kill-switch, holidays, weekend (+ Weekend Pass add-on), news
                windows, symbol rules, leverage caps, lot/SL caps, and session hours.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => runDryValidation(false)}
              >
                Validate Order
              </Button>
              <Button size="sm" onClick={() => runDryValidation(true)}>
                Validate &amp; Log Enforcement
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <Label className="text-[11px]">Account</Label>
              <Select
                value={dryAccountId}
                onValueChange={(id) => {
                  setDryAccountId(id);
                  const found = accounts.find((a) => a.id === id);
                  if (found) setDryPhase(found.phase);
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.slice(0, 20).map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.login} ({a.phase})
                    </SelectItem>
                  ))}
                  {accounts.length === 0 ? (
                    <SelectItem value="ACC-100K-402">ACC-100K-402</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
              {selectedDryAccount ? (
                <p className="text-[10px] text-muted-foreground">
                  Weekend Pass: {dryHasWeekendPass ? "ACTIVE" : "None"}
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Symbol</Label>
              <Input
                value={drySymbol}
                onChange={(e) => setDrySymbol(e.target.value.toUpperCase())}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Side &amp; Lots</Label>
              <div className="flex gap-1">
                <Select
                  value={drySide}
                  onValueChange={(v) => setDrySide(v as "buy" | "sell")}
                >
                  <SelectTrigger className="h-8 w-20 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="buy">BUY</SelectItem>
                    <SelectItem value="sell">SELL</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  step="0.1"
                  value={dryVolume}
                  onChange={(e) => setDryVolume(e.target.value)}
                  className="h-8 flex-1 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Leverage &amp; Phase</Label>
              <div className="flex gap-1">
                <Input
                  type="number"
                  value={dryLeverage}
                  onChange={(e) => setDryLeverage(e.target.value)}
                  className="h-8 w-20 text-xs"
                />
                <Select value={dryPhase} onValueChange={setDryPhase}>
                  <SelectTrigger className="h-8 flex-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="phase-1">phase-1</SelectItem>
                    <SelectItem value="phase-2">phase-2</SelectItem>
                    <SelectItem value="funded">funded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Program Scope</Label>
              <Select value={dryProgram} onValueChange={setDryProgram}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROGRAM_OPTIONS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 lg:col-span-2">
              <Label className="text-[11px]">Simulated Execution Timestamp</Label>
              <Input
                type="datetime-local"
                value={dryTimestamp}
                onChange={(e) => setDryTimestamp(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Open Positions</Label>
              <Input
                type="number"
                min={0}
                value={dryOpenPos}
                onChange={(e) => setDryOpenPos(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="flex items-end pb-1 lg:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium">
                <Switch
                  checked={dryHasSl}
                  onCheckedChange={(v) => setDryHasSl(v === true)}
                />
                Stop-Loss Attached on Entry
              </label>
            </div>
          </div>

          {dryEval ? (
            <div className="space-y-2 rounded-md border p-3">
              <div
                className={cn(
                  "flex items-center gap-2 text-xs font-semibold",
                  dryEval.allowed
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400",
                )}
              >
                {dryEval.allowed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {dryEval.allowed
                    ? "ORDER ALLOWED — passed all 8 pre-trade gates"
                    : `ORDER BLOCKED (${dryEval.primaryBlockGate}) — ${dryEval.primaryReason}`}
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                {dryEval.gates.map((g) => (
                  <div
                    key={g.gate}
                    className={cn(
                      "rounded border px-2.5 py-1.5 text-[11px]",
                      g.passed
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-rose-500/40 bg-rose-500/10",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 font-medium">
                      <span>{g.label}</span>
                      <StatusBadge tone={g.passed ? "success" : "danger"}>
                        {g.exemptNote ?? (g.passed ? "PASS" : "BLOCK")}
                      </StatusBadge>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {g.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        {/* News Windows */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              News Windows ({newsWindows.length})
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={!canConfigure}
              onClick={openAddNews}
            >
              <Plus className="me-1 h-3 w-3" /> Add Window
            </Button>
          </div>
          <DataTable
            columns={[
              {
                key: "name",
                header: "Event",
                cell: (n) => <span className="font-medium">{n.name}</span>,
              },
              {
                key: "symbol",
                header: "Symbol",
                cell: (n) => (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {n.symbol}
                  </Badge>
                ),
              },
              {
                key: "window",
                header: "Scheduled Window",
                cell: (n) => (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {new Date(n.startTime).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    →{" "}
                    {new Date(n.endTime).toLocaleString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (n) => {
                  const s = newsWindowLiveStatus(n);
                  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
                },
              },
              {
                key: "severity",
                header: "Impact",
                cell: (n) => (
                  <Badge
                    variant={n.severity === "high" ? "destructive" : "secondary"}
                    className="text-[10px] capitalize"
                  >
                    {n.severity}
                  </Badge>
                ),
              },
              {
                key: "enabled",
                header: "Active",
                cell: (n) => (
                  <Switch
                    checked={n.enabled}
                    disabled={!canConfigure}
                    onCheckedChange={(v) =>
                      updateNewsWindow(n.id, { enabled: v }, actor)
                    }
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                numeric: true,
                cell: (n) => (
                  <div className="flex justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      disabled={!canConfigure}
                      onClick={() => openEditNews(n)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-rose-600"
                          disabled={!canConfigure}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete &quot;{n.name}&quot;?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Removes this news blackout window from pre-trade enforcement.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-rose-600 text-white hover:bg-rose-700"
                            onClick={() => removeNewsWindow(n.id, actor)}
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ),
              },
            ]}
            data={newsWindows}
            rowKey={(n) => n.id}
            pageSize={8}
          />
        </section>

        {/* Symbol Restrictions */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Symbol Restrictions ({symbolRestrictions.length})
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={!canConfigure}
              onClick={openAddSym}
            >
              <Plus className="me-1 h-3 w-3" /> Add Symbol Rule
            </Button>
          </div>
          <DataTable
            columns={[
              {
                key: "name",
                header: "Name",
                cell: (s) => <span className="font-medium">{s.name}</span>,
              },
              {
                key: "action",
                header: "Action",
                cell: (s) => (
                  <Badge
                    variant={s.action === "deny" ? "destructive" : "secondary"}
                    className="text-[10px] uppercase"
                  >
                    {s.action}
                  </Badge>
                ),
              },
              {
                key: "symbols",
                header: "Symbols",
                cell: (s) => <span className="font-mono text-xs">{s.symbols}</span>,
              },
              {
                key: "scope",
                header: "Scope",
                cell: (s) => (
                  <Badge variant="outline" className="text-[10px]">
                    {s.appliesToPrograms.length > 0
                      ? s.appliesToPrograms.join(", ")
                      : "All Programs"}
                  </Badge>
                ),
              },
              {
                key: "enabled",
                header: "Active",
                cell: (s) => (
                  <Switch
                    checked={s.enabled}
                    disabled={!canConfigure}
                    onCheckedChange={(v) =>
                      updateSymbolRestriction(s.id, { enabled: v }, actor)
                    }
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                numeric: true,
                cell: (s) => (
                  <div className="flex justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      disabled={!canConfigure}
                      onClick={() => openEditSym(s)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-rose-600"
                          disabled={!canConfigure}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete &quot;{s.name}&quot;?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Removes this symbol restriction rule immediately.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-rose-600 text-white hover:bg-rose-700"
                            onClick={() => removeSymbolRestriction(s.id, actor)}
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ),
              },
            ]}
            data={symbolRestrictions}
            rowKey={(s) => s.id}
            pageSize={8}
          />
        </section>

        {/* Trading Hours & Leverage Tiers */}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Trading Hours</h2>
            <DataTable
              columns={[
                {
                  key: "name",
                  header: "Session",
                  cell: (h) => <span className="font-medium">{h.name}</span>,
                },
                {
                  key: "days",
                  header: "Days",
                  cell: (h) => (
                    <span className="text-xs">
                      {h.days.map((d) => DAY_NAMES[d] ?? d).join(", ")}
                    </span>
                  ),
                },
                {
                  key: "window",
                  header: "Window",
                  cell: (h) => (
                    <span className="font-mono text-xs">
                      {h.startTime}–{h.endTime} {h.timezone}
                    </span>
                  ),
                },
                {
                  key: "enabled",
                  header: "Active",
                  cell: (h) => (
                    <Switch
                      checked={h.enabled}
                      disabled={!canConfigure}
                      onCheckedChange={(v) =>
                        upsertTradingHours({ ...h, enabled: v }, actor)
                      }
                    />
                  ),
                },
                {
                  key: "edit",
                  header: "",
                  numeric: true,
                  cell: (h) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      disabled={!canConfigure}
                      onClick={() => {
                        setEditHours(h);
                        setThStart(h.startTime);
                        setThEnd(h.endTime);
                        setThTz(h.timezone);
                        setThDays([...h.days]);
                        setThError(null);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
              data={tradingHours}
              rowKey={(h) => h.id}
              pageSize={6}
            />
          </section>

          <section className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Leverage Tiers</h2>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={!canConfigure}
                onClick={openAddTier}
              >
                <Plus className="me-1 h-3 w-3" /> Add Tier
              </Button>
            </div>
            <DataTable
              columns={[
                {
                  key: "name",
                  header: "Name",
                  cell: (l) => <span className="font-medium">{l.name}</span>,
                },
                {
                  key: "maxLeverage",
                  header: "Cap",
                  cell: (l) => (
                    <span className="font-mono text-xs">1:{l.maxLeverage}</span>
                  ),
                },
                {
                  key: "phases",
                  header: "Phases",
                  cell: (l) => (
                    <span className="text-xs">
                      {l.appliesToPhases.join(", ") || "All"}
                    </span>
                  ),
                },
                {
                  key: "enabled",
                  header: "Active",
                  cell: (l) => (
                    <Switch
                      checked={l.enabled}
                      disabled={!canConfigure}
                      onCheckedChange={(v) =>
                        upsertLeverageTier({ ...l, enabled: v }, actor)
                      }
                    />
                  ),
                },
                {
                  key: "edit",
                  header: "",
                  numeric: true,
                  cell: (l) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      disabled={!canConfigure}
                      onClick={() => openEditTier(l)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
              data={leverageTiers}
              rowKey={(l) => l.id}
              pageSize={6}
            />
          </section>
        </div>

        {/* Holiday Calendar */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Holiday Calendar ({holidays.length})
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={!canConfigure}
              onClick={() => setHolOpen(true)}
            >
              <Plus className="me-1 h-3 w-3" /> Add Holiday
            </Button>
          </div>
          <DataTable
            columns={[
              {
                key: "name",
                header: "Holiday",
                cell: (h) => <span className="font-medium">{h.name}</span>,
              },
              {
                key: "date",
                header: "Date",
                cell: (h) => <span className="font-mono text-xs">{h.date}</span>,
              },
              {
                key: "region",
                header: "Region",
                cell: (h) => <span className="text-xs">{h.region}</span>,
              },
              {
                key: "actions",
                header: "",
                numeric: true,
                cell: (h) => (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-rose-600"
                        disabled={!canConfigure}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete holiday &quot;{h.name}&quot;?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Removes this market halt date ({h.date}) from the calendar.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-rose-600 text-white hover:bg-rose-700"
                          onClick={() => removeHoliday(h.id, actor)}
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ),
              },
            ]}
            data={holidays}
            rowKey={(h) => h.id}
            pageSize={8}
          />
        </section>

        {/* Blocked Trades Enforcement Log */}
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              Blocked Trades Enforcement Log ({filteredBlocked.length} of{" "}
              {blockedTrades.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={blockedSearch}
                  onChange={(e) => setBlockedSearch(e.target.value)}
                  placeholder="Search account, symbol…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <select
                value={blockedGate}
                onChange={(e) =>
                  setBlockedGate(
                    e.target.value as "all" | BlockedTrade["restrictionType"],
                  )
                }
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="all">All Gates</option>
                <option value="news">News</option>
                <option value="weekend">Weekend</option>
                <option value="symbol">Symbol</option>
                <option value="leverage">Leverage</option>
                <option value="hours">Hours</option>
                <option value="holiday">Holiday</option>
              </select>
            </div>
          </div>
          <DataTable
            columns={blockedColumns}
            data={filteredBlocked}
            rowKey={(b) => b.id}
            pageSize={8}
            emptyTitle="No blocked trades match your filters"
            emptyDescription="Use the 8-Gate Dry-Run Validator above with 'Validate & Log Enforcement'."
          />
        </section>
      </PageContent>

      {/* Emergency Kill-Switch Dialog */}
      <Dialog
        open={killOpen}
        onOpenChange={(o) => {
          setKillOpen(o);
          if (!o) setKillError(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {ops.orderGuard.killSwitchActive
                ? "Release Emergency Kill-Switch"
                : "Engage Emergency Close-Only Kill-Switch"}
            </DialogTitle>
            <DialogDescription>
              {ops.orderGuard.killSwitchActive
                ? "Resumes normal order validation across all pre-trade gates."
                : "Immediately blocks all new trade entries in the pre-trade execution gate while allowing exits/flattens."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="pt-kill-reason" className="text-xs">
              Incident Rationale {ops.orderGuard.killSwitchActive ? "(optional)" : "(min 8 characters)"}
            </Label>
            <Textarea
              id="pt-kill-reason"
              rows={3}
              value={killReason}
              onChange={(e) => {
                setKillReason(e.target.value);
                if (killError) setKillError(null);
              }}
              placeholder="e.g. LP feed disconnect / erratic gold pricing spike across bridges…"
            />
            {killError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{killError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setKillOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={ops.orderGuard.killSwitchActive ? "default" : "destructive"}
              onClick={handleConfirmKillSwitch}
            >
              {ops.orderGuard.killSwitchActive
                ? "Resume Trading"
                : "Engage Kill-Switch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Order-Sizing & Stop-Loss Caps Dialog */}
      <Dialog
        open={guardOpen}
        onOpenChange={(o) => {
          setGuardOpen(o);
          if (!o) setGuardError(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Order-Sizing, Position &amp; SL Caps</DialogTitle>
            <DialogDescription>
              Enforce lot ceilings per asset class, max open positions, mandatory SL, and
              Weekend Pass exemption.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Max FX Lots</Label>
                <Input
                  type="number"
                  step="0.5"
                  disabled={!canConfigure}
                  value={guardDraft.maxLotFx}
                  onChange={(e) =>
                    setGuardDraft((p) => ({
                      ...p,
                      maxLotFx: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Metals / Indices Lots</Label>
                <Input
                  type="number"
                  step="0.5"
                  disabled={!canConfigure}
                  value={guardDraft.maxLotMetalsIndices}
                  onChange={(e) =>
                    setGuardDraft((p) => ({
                      ...p,
                      maxLotMetalsIndices: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Crypto Lots</Label>
                <Input
                  type="number"
                  step="0.1"
                  disabled={!canConfigure}
                  value={guardDraft.maxLotCrypto}
                  onChange={(e) =>
                    setGuardDraft((p) => ({
                      ...p,
                      maxLotCrypto: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Open Positions</Label>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  disabled={!canConfigure}
                  value={guardDraft.maxOpenPositions}
                  onChange={(e) =>
                    setGuardDraft((p) => ({
                      ...p,
                      maxOpenPositions: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs font-medium">
                  Require Stop-Loss on Entry
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Reject naked orders submitted without an SL price.
                </p>
              </div>
              <Switch
                disabled={!canConfigure}
                checked={guardDraft.requireStopLossOnEntry}
                onCheckedChange={(v) =>
                  setGuardDraft((p) => ({
                    ...p,
                    requireStopLossOnEntry: v === true,
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs font-medium">
                  Honor Weekend Trading Pass
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Allow weekend orders for accounts with active add-on entitlement.
                </p>
              </div>
              <Switch
                disabled={!canConfigure}
                checked={guardDraft.honorWeekendTradingPass}
                onCheckedChange={(v) =>
                  setGuardDraft((p) => ({
                    ...p,
                    honorWeekendTradingPass: v === true,
                  }))
                }
              />
            </div>
            {guardError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {guardError}
              </p>
            ) : null}
          </div>
          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={() => {
                resetOrderGuardPolicy(actor);
                setGuardDraft(DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY);
              }}
            >
              Reset Defaults
            </Button>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setGuardOpen(false)}>
                Close
              </Button>
              <Button size="sm" disabled={!canConfigure} onClick={handleSaveOrderGuard}>
                Save Caps
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* News Window Modal (Add / Edit) */}
      <Dialog open={newsOpen} onOpenChange={setNewsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingNewsId ? "Edit News Blackout Window" : "Schedule News Blackout Window"}
            </DialogTitle>
            <DialogDescription>
              Block new order execution during scheduled macro releases.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveNews} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Event Name</Label>
              <Input
                value={nwName}
                onChange={(e) => setNwName(e.target.value)}
                placeholder="e.g. US CPI Flash Release"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Symbol / *</Label>
                <Input
                  value={nwSymbol}
                  onChange={(e) => setNwSymbol(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Impact</Label>
                <Select
                  value={nwSeverity}
                  onValueChange={(v) =>
                    setNwSeverity(v as "high" | "medium" | "low")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Start</Label>
                <Input
                  type="datetime-local"
                  value={nwStart}
                  onChange={(e) => setNwStart(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End</Label>
                <Input
                  type="datetime-local"
                  value={nwEnd}
                  onChange={(e) => setNwEnd(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {editingNewsId ? "Save Changes" : "Schedule Window"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Symbol Restriction Modal (Add / Edit) */}
      <Dialog open={symOpen} onOpenChange={setSymOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingSymId ? "Edit Symbol Restriction" : "Add Symbol Restriction"}
            </DialogTitle>
            <DialogDescription>
              Allow or deny instruments scoped by program.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSymbolRestriction} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Rule Name</Label>
              <Input
                value={srName}
                onChange={(e) => setSrName(e.target.value)}
                placeholder="e.g. Block Low-Liquidity Exotics"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Symbols (comma-separated)</Label>
                <Input
                  value={srSymbols}
                  onChange={(e) => setSrSymbols(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Action</Label>
                <Select
                  value={srAction}
                  onValueChange={(v) => setSrAction(v as "deny" | "allow")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deny">Deny</SelectItem>
                    <SelectItem value="allow">Allow Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Program Scope</Label>
              <Select value={srProgramScope} onValueChange={setSrProgramScope}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROGRAM_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reason</Label>
              <Input
                value={srReason}
                onChange={(e) => setSrReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSymOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {editingSymId ? "Save Rule" : "Create Rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Trading Hours Modal (with Sun–Sat Day Chips) */}
      <Dialog
        open={Boolean(editHours)}
        onOpenChange={(o) => {
          if (!o) {
            setEditHours(null);
            setThError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Trading Hours — {editHours?.name}</DialogTitle>
            <DialogDescription>
              Adjust active trading days, open/close window, and timezone.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTradingHours} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Active Days</Label>
              <div className="flex flex-wrap gap-1.5">
                {DAY_NAMES.map((name, idx) => {
                  const active = thDays.includes(idx);
                  return (
                    <Button
                      key={name}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        setThDays((prev) =>
                          prev.includes(idx)
                            ? prev.filter((d) => d !== idx)
                            : [...prev, idx],
                        )
                      }
                    >
                      {name}
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Start (HH:MM)</Label>
                <Input
                  value={thStart}
                  onChange={(e) => setThStart(e.target.value)}
                  className="font-mono text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End (HH:MM)</Label>
                <Input
                  value={thEnd}
                  onChange={(e) => setThEnd(e.target.value)}
                  className="font-mono text-xs"
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Timezone</Label>
              <Input
                value={thTz}
                onChange={(e) => setThTz(e.target.value)}
                className="font-mono text-xs"
                required
              />
            </div>
            {thError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{thError}</p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditHours(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save Session</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Leverage Tier Modal (Add / Edit) */}
      <Dialog open={tierOpen} onOpenChange={setTierOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editingTier ? `Edit ${editingTier.name}` : "Add Leverage Tier"}
            </DialogTitle>
            <DialogDescription>
              Configure maximum leverage ratio and applicable phases/programs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveLeverageTier} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Tier Name</Label>
              <Input
                value={ltName}
                onChange={(e) => setLtName(e.target.value)}
                placeholder="e.g. Funded Gold Cap"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Max Leverage (1:X)</Label>
              <Input
                type="number"
                min={1}
                max={500}
                value={ltMaxLev}
                onChange={(e) => setLtMaxLev(e.target.value)}
                className="font-mono text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Phases (comma-separated)</Label>
              <Input
                value={ltPhases}
                onChange={(e) => setLtPhases(e.target.value)}
                placeholder="phase-1, phase-2, funded"
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Programs (optional, comma-separated)</Label>
              <Input
                value={ltPrograms}
                onChange={(e) => setLtPrograms(e.target.value)}
                placeholder="Empty = all programs"
                className="text-xs"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTierOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {editingTier ? "Save Tier" : "Add Tier"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Holiday Calendar Modal */}
      <Dialog open={holOpen} onOpenChange={setHolOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Market Holiday</DialogTitle>
            <DialogDescription>
              Halt order validation on exchange holidays.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddHoliday} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Holiday Name</Label>
              <Input
                value={holName}
                onChange={(e) => setHolName(e.target.value)}
                placeholder="e.g. Christmas Market Closure"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Region</Label>
                <Input
                  value={holRegion}
                  onChange={(e) => setHolRegion(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setHolOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Holiday</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
