"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calculator,
  Flame,
  ShieldAlert,
  Sliders,
  Sparkles,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { formatPermissionRequirement } from "@/lib/platform/prop-role-workspace";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { getTenantPositions, getTenantTraders } from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { BarSeries } from "@/components/platform/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  aggregateTenantExposure,
  computeBookResidual,
  getBookRoutingMap,
  hedgeHighConcentrationSymbols,
  positionNotionalUsd,
  setSymbolRoutingMode,
  updateSymbolCap,
  useBookRoutingVersion,
  type BookRoutingMode,
  type SymbolExposureSummary,
} from "@/modules/economics/economics-math";

const ROUTING_LABEL: Record<BookRoutingMode, string> = {
  "b-book": "B-Book",
  "partial-hedge": "Partial STP",
  "a-book": "A-Book STP",
};

type TraderBookMode = "a-book" | "b-book" | "copy-hedge";
type LpVenue = "LMAX" | "PrimeXM" | "Finalto";

interface EnrichedSymbolExposure extends SymbolExposureSummary {
  longLots: number;
  shortLots: number;
  netLots: number;
  traderOffloadedNotional: number;
}

const traderRouterSchema = z.object({
  traderModes: z.record(z.string(), z.enum(["a-book", "b-book", "copy-hedge"])),
  traderLps: z.record(z.string(), z.enum(["LMAX", "PrimeXM", "Finalto"])),
  autoRules: z.object({
    highSharpeToABook: z.boolean(),
    highPnlCopyHedge: z.boolean(),
    toxicScalpersToLmax: z.boolean(),
  }),
});

type TraderRouterStore = z.infer<typeof traderRouterSchema>;
const ROUTER_SLOT = "book-routing-rules";
const DEFAULT_ROUTER: TraderRouterStore = {
  traderModes: {},
  traderLps: {},
  autoRules: {
    highSharpeToABook: true,
    highPnlCopyHedge: true,
    toxicScalpersToLmax: false,
  },
};

const SHOCK_SCENARIOS = [
  { id: "xau-up", label: "XAUUSD +2%", symbol: "XAUUSD", pctMove: 0.02 },
  { id: "xau-dn", label: "XAUUSD -2%", symbol: "XAUUSD", pctMove: -0.02 },
  { id: "nas-up", label: "NAS100 +3%", symbol: "NAS100", pctMove: 0.03 },
  { id: "nas-dn", label: "NAS100 -3%", symbol: "NAS100", pctMove: -0.03 },
  { id: "eur-up", label: "EURUSD +150p", symbol: "EURUSD", pctMove: 0.0138 },
  { id: "eur-dn", label: "EURUSD -150p", symbol: "EURUSD", pctMove: -0.0138 },
] as const;

const LP_VENUES: Array<{
  name: LpVenue;
  fixSession: string;
  latencyMs: number;
  marginUsedPct: number;
  freeMarginUsd: number;
  costBps: number;
}> = [
  { name: "LMAX", fixSession: "FIX 4.4 · LD4-A", latencyMs: 1.4, marginUsedPct: 38, freeMarginUsd: 1_840_000, costBps: 0.65 },
  { name: "PrimeXM", fixSession: "FIX 4.4 · NY4-XCore", latencyMs: 2.1, marginUsedPct: 44, freeMarginUsd: 1_320_000, costBps: 0.55 },
  { name: "Finalto", fixSession: "FIX 4.4 · LD4-B", latencyMs: 2.8, marginUsedPct: 29, freeMarginUsd: 2_150_000, costBps: 0.72 },
];

export function FirmExposure() {
  const { runtime, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Dealing Desk";
  const canConfigure = hasPermission(user, "economics.configure");
  const configGuardTitle = canConfigure ? undefined : formatPermissionRequirement("economics.configure");

  const routingVersion = useBookRoutingVersion();
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [draftHedgePct, setDraftHedgePct] = useState<number>(50);
  const [draftCapUsd, setDraftCapUsd] = useState<string>("1000000");

  // LP Hedge-Ratio & Cost vs VaR Calculator state
  const [calcTargetHedgePct, setCalcTargetHedgePct] = useState<number>(45);
  // Instant Market-Shock Stress Test state
  const [activeShockId, setActiveShockId] = useState<(typeof SHOCK_SCENARIOS)[number]["id"]>("xau-up");

  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const [routerStore, setRouterStore] = useState<TraderRouterStore>(() =>
    loadDemoState(ROUTER_SLOT, traderRouterSchema, DEFAULT_ROUTER),
  );
  const updateRouterStore = (next: TraderRouterStore) => {
    setRouterStore(next);
    saveDemoState(ROUTER_SLOT, next);
  };

  // Ranked traders directly driven by the 3 Automated Cohort Routing Rules + manual overrides
  const rankedTraders = useMemo(() => {
    return getTenantTraders(tid)
      .slice(0, 12)
      .map((t, idx) => {
        const sharpe = Number((0.9 + ((idx * 37) % 24) / 10).toFixed(2));
        const toxicity = Math.min(98, 22 + ((idx * 19) % 72));
        const pnl30d = t.totalPnl;

        let autoMode: TraderBookMode = "b-book";
        let autoLp: LpVenue = idx % 3 === 0 ? "LMAX" : idx % 3 === 1 ? "PrimeXM" : "Finalto";
        let ruleReason = "Default B-Book";

        if (routerStore.autoRules.highSharpeToABook && sharpe > 2.2) {
          autoMode = "a-book";
          ruleReason = "Rule: Sharpe > 2.2";
        } else if (routerStore.autoRules.toxicScalpersToLmax && toxicity > 70) {
          autoMode = "a-book";
          autoLp = "LMAX";
          ruleReason = "Rule: Toxicity > 70 → LMAX";
        } else if (routerStore.autoRules.highPnlCopyHedge && pnl30d > 15_000) {
          autoMode = "copy-hedge";
          ruleReason = "Rule: 30d PnL > $15K";
        }

        const manualMode = routerStore.traderModes[t.id];
        const mode: TraderBookMode = manualMode ?? autoMode;
        const lp: LpVenue = routerStore.traderLps[t.id] ?? autoLp;
        return {
          id: t.id,
          name: t.name,
          country: t.country,
          sharpe,
          pnl30d,
          toxicity,
          mode,
          lp,
          isManual: !!manualMode,
          ruleReason: manualMode ? "Manual override" : ruleReason,
        };
      })
      .sort((a, b) => b.sharpe - a.sharpe);
  }, [tid, routerStore]);

  const traderModeById = useMemo(() => {
    const m = new Map<string, TraderBookMode>();
    for (const tr of rankedTraders) m.set(tr.id, tr.mode);
    return m;
  }, [rankedTraders]);

  // Dynamically combine Symbol-level routing AND Trader/Cohort routing + Long/Short/Net Lots
  const { rows, hedgedPairs } = useMemo(() => {
    void routingVersion;
    const base = aggregateTenantExposure(positions, getBookRoutingMap());

    const lotStats = new Map<
      string,
      { longLots: number; shortLots: number; traderOffloadedNotional: number; gross: number }
    >();
    for (const p of positions) {
      const cur = lotStats.get(p.symbol) ?? {
        longLots: 0,
        shortLots: 0,
        traderOffloadedNotional: 0,
        gross: 0,
      };
      const notional = positionNotionalUsd(p);
      if (p.side === "buy") cur.longLots += p.volume;
      else cur.shortLots += p.volume;
      cur.gross += notional;

      const tMode = traderModeById.get(p.traderId) ?? "b-book";
      if (tMode === "a-book") cur.traderOffloadedNotional += notional;
      else if (tMode === "copy-hedge") cur.traderOffloadedNotional += notional * 0.5;
      lotStats.set(p.symbol, cur);
    }

    const enriched: EnrichedSymbolExposure[] = base.rows.map((r) => {
      const stats = lotStats.get(r.symbol) ?? {
        longLots: 0,
        shortLots: 0,
        traderOffloadedNotional: 0,
        gross: r.grossNotional,
      };
      const traderHedgeFraction =
        stats.gross > 0 ? Math.min(1, stats.traderOffloadedNotional / stats.gross) : 0;
      const symbolHedgeFraction =
        r.routing.mode === "a-book"
          ? 1
          : r.routing.mode === "b-book"
            ? 0
            : Math.min(0.99, Math.max(0.01, r.routing.hedgePct / 100));
      // Combined offload: first trader-level A-Book/Copy-Hedge strips flow, then symbol STP covers remaining B-Book net
      const effectiveOffloadFraction =
        1 - (1 - traderHedgeFraction) * (1 - symbolHedgeFraction);
      const offloadedABookNet = Math.round(r.absNetNotional * effectiveOffloadFraction);
      const retainedBBookNet = Math.max(0, r.absNetNotional - offloadedABookNet);
      const utilizationPct =
        Math.round((retainedBBookNet / Math.max(1, r.routing.capUsd)) * 1000) / 10;

      const longLots = Math.round(stats.longLots * 100) / 100;
      const shortLots = Math.round(stats.shortLots * 100) / 100;
      const netLots = Math.round((longLots - shortLots) * 100) / 100;

      return {
        ...r,
        retainedBBookNet,
        offloadedABookNet,
        utilizationPct,
        longLots,
        shortLots,
        netLots,
        traderOffloadedNotional: Math.round(stats.traderOffloadedNotional),
      };
    });

    return { rows: enriched, hedgedPairs: base.hedgedPairs };
  }, [positions, routingVersion, traderModeById]);

  const selectedRow = useMemo(
    () => (selectedSymbol ? rows.find((r) => r.symbol === selectedSymbol) ?? null : null),
    [rows, selectedSymbol],
  );

  const totalGross = rows.reduce((s, r) => s + r.grossNotional, 0);
  const totalAbsNet = rows.reduce((s, r) => s + r.absNetNotional, 0);
  const totalRetainedBBook = rows.reduce((s, r) => s + r.retainedBBookNet, 0);
  const totalOffloadedABook = rows.reduce((s, r) => s + r.offloadedABookNet, 0);
  const totalOffsetNotional = hedgedPairs.reduce((s, p) => s + p.offsetNotional, 0);

  const topConcentration = rows[0];
  const topConcentrationPct = topConcentration
    ? (topConcentration.grossNotional / Math.max(1, totalGross)) * 100
    : 0;

  // LP Hedge-Ratio & Cost vs VaR Calculator (99% 1-day parametric VaR ~ 2.33 * 1.15% daily vol)
  const varMetrics = useMemo(() => {
    const unhedgedVar99 = Math.round(totalAbsNet * 0.0268);
    const currentVar99 = Math.round(totalRetainedBBook * 0.0268);
    const targetOffload = Math.round(totalAbsNet * (calcTargetHedgePct / 100));
    const targetRetained = Math.max(0, totalAbsNet - targetOffload);
    const targetVar99 = Math.round(targetRetained * 0.0268);
    const varSaved = Math.max(0, unhedgedVar99 - targetVar99);
    // Avg LP execution cost ~ 0.64 bps per side (~$64 per $1M notional)
    const estHedgeCostUsd = Math.round(targetOffload * 0.000064 * 2);
    return { unhedgedVar99, currentVar99, targetVar99, varSaved, estHedgeCostUsd };
  }, [totalAbsNet, totalRetainedBBook, calcTargetHedgePct]);

  // Instant Market-Shock Stress Test (B-Book Firm PnL is opposite of client net directional exposure)
  const activeShock = SHOCK_SCENARIOS.find((s) => s.id === activeShockId) ?? SHOCK_SCENARIOS[0];
  const shockResult = useMemo(() => {
    const row = rows.find((r) => r.symbol === activeShock.symbol);
    // If symbol not in current positions, stress against top symbol scaled by 0.6 for realism
    const targetNetSigned = row ? row.netNotional : (rows[0]?.netNotional ?? 250_000) * 0.6;
    const hedgeFraction = row
      ? row.absNetNotional > 0
        ? row.offloadedABookNet / row.absNetNotional
        : 0
      : totalAbsNet > 0
        ? totalOffloadedABook / totalAbsNet
        : 0;
    // Traders are net long when targetNetSigned > 0 -> +move hurts B-Book firm
    const rawFirmBBookPnl = Math.round(-targetNetSigned * activeShock.pctMove);
    const hedgeOffsetPnl = Math.round(-rawFirmBBookPnl * hedgeFraction);
    const netFirmImpact = rawFirmBBookPnl + hedgeOffsetPnl;
    return {
      symbol: row ? row.symbol : `${activeShock.symbol} (proxy)`,
      rawFirmBBookPnl,
      hedgeOffsetPnl,
      netFirmImpact,
      hedgePct: Math.round(hedgeFraction * 100),
    };
  }, [rows, activeShock, totalAbsNet, totalOffloadedABook]);

  const openRoutingSheet = (row: EnrichedSymbolExposure) => {
    setSelectedSymbol(row.symbol);
    setDraftHedgePct(row.routing.hedgePct > 0 ? row.routing.hedgePct : 50);
    setDraftCapUsd(String(row.routing.capUsd));
  };

  const handleQuickMode = (row: EnrichedSymbolExposure, mode: BookRoutingMode) => {
    if (!canConfigure) return;
    const pct =
      mode === "partial-hedge"
        ? row.routing.hedgePct > 0 && row.routing.hedgePct < 100
          ? row.routing.hedgePct
          : 50
        : undefined;
    setSymbolRoutingMode(row.symbol, mode, pct, actor);
    toast({
      title: `${row.symbol} switched to ${ROUTING_LABEL[mode]}`,
      description: `Book routing updated and recorded in the audit log.`,
    });
  };

  const handleHedgeConcentrated = () => {
    if (!canConfigure) return;
    const updated = hedgeHighConcentrationSymbols(rows, 25, actor);
    if (updated.length === 0) {
      toast({
        title: "No unhedged concentrated symbols",
        description: "Every symbol at or above 25% gross concentration already has STP routing active.",
      });
      return;
    }
    toast({
      title: `Applied 75% STP hedge to ${updated.length} symbol(s)`,
      description: updated.join(", "),
    });
  };

  const chartData = rows.slice(0, 6).map((r) => ({
    name: r.symbol,
    retained: Math.round(r.retainedBBookNet / 1000),
  }));

  const columns: Column<EnrichedSymbolExposure>[] = [
    {
      key: "symbol",
      header: "Symbol",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-foreground">{row.symbol}</span>
          <span className="text-[11px] text-muted-foreground">({row.positionCount})</span>
        </div>
      ),
    },
    {
      key: "longLots",
      header: "Long Lots",
      numeric: true,
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-emerald-600">
          {row.longLots.toFixed(2)}
        </span>
      ),
      sortValue: (row) => row.longLots,
    },
    {
      key: "shortLots",
      header: "Short Lots",
      numeric: true,
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-rose-600">
          {row.shortLots.toFixed(2)}
        </span>
      ),
      sortValue: (row) => row.shortLots,
    },
    {
      key: "netLots",
      header: "Net Lots",
      numeric: true,
      cell: (row) => (
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${
            row.netLots > 0
              ? "text-emerald-700 dark:text-emerald-400"
              : row.netLots < 0
                ? "text-rose-700 dark:text-rose-400"
                : "text-muted-foreground"
          }`}
        >
          {row.netLots > 0 ? `+${row.netLots.toFixed(2)}` : row.netLots.toFixed(2)}
        </span>
      ),
      sortValue: (row) => row.netLots,
    },
    {
      key: "grossNotional",
      header: "Gross Notional",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums font-medium">{formatCurrency(row.grossNotional, currency)}</span>
      ),
    },
    {
      key: "retainedBBookNet",
      header: "B-Book Retained",
      numeric: true,
      cell: (row) => (
        <div className="text-right">
          <span className="tabular-nums font-semibold">
            {formatCurrency(row.retainedBBookNet, currency)}
          </span>
          {row.offloadedABookNet > 0 ? (
            <p className="text-[10px] text-sky-600 dark:text-sky-400 tabular-nums">
              STP {formatCurrency(row.offloadedABookNet, currency)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "utilizationPct",
      header: "Cap Utilization",
      cell: (row) => {
        const pct = Math.min(100, row.utilizationPct);
        const overCap = row.utilizationPct >= 80;
        return (
          <div className="min-w-28 space-y-1">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className={overCap ? "font-semibold text-rose-600" : "text-muted-foreground"}>
                {row.utilizationPct.toFixed(1)}%
              </span>
              <span className="text-muted-foreground">
                / {formatCurrency(row.routing.capUsd, currency)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${overCap ? "bg-rose-500" : "bg-emerald-600"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "direction",
      header: "Bias",
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium capitalize ${
            row.direction === "bullish"
              ? "text-emerald-600"
              : row.direction === "bearish"
                ? "text-rose-600"
                : "text-muted-foreground"
          }`}
        >
          {row.direction === "bullish" ? (
            <ArrowUp className="h-3.5 w-3.5" />
          ) : row.direction === "bearish" ? (
            <ArrowDown className="h-3.5 w-3.5" />
          ) : null}
          {row.direction}
        </span>
      ),
    },
    {
      key: "routing",
      header: "Book Routing",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          {(["b-book", "partial-hedge", "a-book"] as BookRoutingMode[]).map((mode) => {
            const active = row.routing.mode === mode;
            return (
              <Button
                key={mode}
                variant={active ? "default" : "outline"}
                size="sm"
                disabled={!canConfigure}
                title={configGuardTitle}
                className="h-7 whitespace-nowrap px-2 text-[11px]"
                onClick={() => handleQuickMode(row, mode)}
              >
                {mode === "b-book"
                  ? "B-Book"
                  : mode === "partial-hedge"
                    ? `${row.routing.mode === "partial-hedge" ? row.routing.hedgePct : 50}% STP`
                    : "A-Book"}
              </Button>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            aria-label={`Configure ${row.symbol} cap and hedge`}
            onClick={() => openRoutingSheet(row)}
          >
            <Sliders className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const previewResidual = selectedRow
    ? computeBookResidual(selectedRow.absNetNotional, {
        mode: selectedRow.routing.mode,
        hedgePct:
          selectedRow.routing.mode === "partial-hedge"
            ? draftHedgePct
            : selectedRow.routing.hedgePct,
        capUsd: Math.max(50_000, Number(draftCapUsd) || selectedRow.routing.capUsd),
      })
    : null;

  return (
    <Page>
      <PageHeader
        icon={ShieldAlert}
        title="Firm Exposure & Book Routing"
        description="Institutional dealing desk — live B-Book/A-Book net lots, LP margin/FIX health, cohort auto-routing, and market-shock stress testing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("economics-cockpit")}
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Economics Cockpit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("add-on-entitlements")}
            >
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              Add-On Entitlements
            </Button>
            <Button
              size="sm"
              disabled={!canConfigure}
              title={configGuardTitle}
              onClick={handleHedgeConcentrated}
            >
              Hedge Concentrated (&ge;25%)
            </Button>
          </div>
        }
      />

      <PageContent>
        {!canConfigure ? (
          <div className="rounded-lg border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
            Read-only monitoring view — {formatPermissionRequirement("economics.configure").toLowerCase()} to change B-Book/A-Book routing, STP hedge ratios, or exposure caps.
          </div>
        ) : null}

        {/* LP Venue Margin & FIX Health Strip */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {LP_VENUES.map((lp) => {
            const routedCount = rankedTraders.filter((t) => t.lp === lp.name && t.mode !== "b-book").length;
            return (
              <div key={lp.name} className="rounded-lg border bg-card px-3.5 py-2.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{lp.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{lp.fixSession}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                    <Activity className="h-3 w-3" /> {lp.latencyMs}ms
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>Margin Used: <strong className="text-foreground">{lp.marginUsedPct}%</strong></span>
                  <span>Free: <strong className="font-mono text-foreground">{formatCurrency(lp.freeMarginUsd, currency)}</strong></span>
                  <span>{routedCount} A-Book/Hedge</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${lp.marginUsedPct > 75 ? "bg-rose-500" : "bg-emerald-500"}`}
                    style={{ width: `${lp.marginUsedPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <Tabs defaultValue="symbols" className="space-y-4">
          <TabsList>
            <TabsTrigger value="symbols">Symbol Exposure &amp; Stress Test</TabsTrigger>
            <TabsTrigger value="trader-router">
              Trader &amp; Cohort Book Router ({rankedTraders.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="trader-router" className="space-y-4">
            {/* Auto-Routing Cohort Rule Toggles — live connected to rankedTraders & Symbol Exposure */}
            <div className="rounded-lg border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Automated Cohort Routing Rules</h2>
                  <p className="text-xs text-muted-foreground">
                    Changes immediately re-route matching funded traders and recalculate firm B-Book vs A-Book symbol exposure totals.
                  </p>
                </div>
                <span className="text-xs font-medium tabular-nums text-muted-foreground">
                  A-Book: <strong className="text-foreground">{rankedTraders.filter((t) => t.mode === "a-book").length}</strong> · Copy-Hedge:{" "}
                  <strong className="text-foreground">{rankedTraders.filter((t) => t.mode === "copy-hedge").length}</strong> · B-Book:{" "}
                  <strong className="text-foreground">{rankedTraders.filter((t) => t.mode === "b-book").length}</strong>
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 text-xs">
                <label className="flex items-center justify-between rounded-md border p-2.5">
                  <span>Auto A-Book STP when Sharpe &gt; 2.2</span>
                  <Switch
                    disabled={!canConfigure}
                    checked={routerStore.autoRules.highSharpeToABook}
                    onCheckedChange={(v) => {
                      if (!canConfigure) return;
                      updateRouterStore({
                        ...routerStore,
                        autoRules: { ...routerStore.autoRules, highSharpeToABook: v },
                      });
                      recordAudit({
                        action: "Toggled cohort auto-routing rule",
                        entity: "book-routing",
                        entityId: "highSharpeToABook",
                        summary: `${actor} set Sharpe > 2.2 → A-Book to ${v ? "ENABLED" : "DISABLED"}.`,
                        module: "economics",
                      });
                      toast({ title: "Cohort routing recalculated", description: `Sharpe > 2.2 rule ${v ? "enabled" : "disabled"}.` });
                    }}
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border p-2.5">
                  <span>Auto 50% Copy-Hedge when 30d PnL &gt; $15K</span>
                  <Switch
                    disabled={!canConfigure}
                    checked={routerStore.autoRules.highPnlCopyHedge}
                    onCheckedChange={(v) => {
                      if (!canConfigure) return;
                      updateRouterStore({
                        ...routerStore,
                        autoRules: { ...routerStore.autoRules, highPnlCopyHedge: v },
                      });
                      recordAudit({
                        action: "Toggled cohort auto-routing rule",
                        entity: "book-routing",
                        entityId: "highPnlCopyHedge",
                        summary: `${actor} set 30d PnL > $15K → Copy-Hedge to ${v ? "ENABLED" : "DISABLED"}.`,
                        module: "economics",
                      });
                      toast({ title: "Cohort routing recalculated", description: `30d PnL > $15K rule ${v ? "enabled" : "disabled"}.` });
                    }}
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border p-2.5">
                  <span>Route High-Toxicity (&gt;70) to LMAX STP</span>
                  <Switch
                    disabled={!canConfigure}
                    checked={routerStore.autoRules.toxicScalpersToLmax}
                    onCheckedChange={(v) => {
                      if (!canConfigure) return;
                      updateRouterStore({
                        ...routerStore,
                        autoRules: { ...routerStore.autoRules, toxicScalpersToLmax: v },
                      });
                      recordAudit({
                        action: "Toggled cohort auto-routing rule",
                        entity: "book-routing",
                        entityId: "toxicScalpersToLmax",
                        summary: `${actor} set Toxicity > 70 → LMAX STP to ${v ? "ENABLED" : "DISABLED"}.`,
                        module: "economics",
                      });
                      toast({ title: "Cohort routing recalculated", description: `Toxic flow LMAX rule ${v ? "enabled" : "disabled"}.` });
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Per-Trader Ranked Book Router */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3">
                <h2 className="text-sm font-semibold">Funded Trader Live A-Book vs B-Book Router</h2>
                <p className="text-xs text-muted-foreground">
                  Ranked by Sharpe ratio, 30-day PnL, and toxicity score. Switching any trader dynamically updates the Symbol Exposure B-Book vs A-Book totals.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Trader</th>
                      <th className="px-3 py-2 font-medium text-right">Sharpe</th>
                      <th className="px-3 py-2 font-medium text-right">30d PnL</th>
                      <th className="px-3 py-2 font-medium text-right">Toxicity</th>
                      <th className="px-3 py-2 font-medium">Source</th>
                      <th className="px-3 py-2 font-medium">LP Venue</th>
                      <th className="px-3 py-2 font-medium text-right">Live Book Routing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rankedTraders.map((tr) => (
                      <tr key={tr.id}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-foreground">{tr.name}</p>
                          <p className="text-[10px] text-muted-foreground">{tr.country}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold">{tr.sharpe.toFixed(2)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-semibold ${tr.pnl30d >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {formatCurrency(tr.pnl30d, currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              tr.toxicity >= 70
                                ? "text-rose-600 dark:text-rose-400"
                                : tr.toxicity >= 45
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {tr.toxicity}/100
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="text-[11px] text-muted-foreground">{tr.ruleReason}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <Select
                            disabled={!canConfigure}
                            value={tr.lp}
                            onValueChange={(v) => {
                              if (!canConfigure) return;
                              updateRouterStore({
                                ...routerStore,
                                traderLps: { ...routerStore.traderLps, [tr.id]: v as LpVenue },
                              });
                              toast({ title: "LP Venue updated", description: `${tr.name} routed via ${v}.` });
                            }}
                          >
                            <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="LMAX">LMAX</SelectItem>
                              <SelectItem value="PrimeXM">PrimeXM</SelectItem>
                              <SelectItem value="Finalto">Finalto</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {(
                              [
                                { id: "a-book", label: "A-Book STP" },
                                { id: "copy-hedge", label: "50% Copy-Hedge" },
                                { id: "b-book", label: "B-Book" },
                              ] as const
                            ).map((opt) => (
                              <Button
                                key={opt.id}
                                size="sm"
                                disabled={!canConfigure}
                                title={configGuardTitle}
                                variant={tr.mode === opt.id ? "default" : "outline"}
                                className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  if (!canConfigure) return;
                                  updateRouterStore({
                                    ...routerStore,
                                    traderModes: { ...routerStore.traderModes, [tr.id]: opt.id },
                                  });
                                  recordAudit({
                                    action: "Updated trader book routing",
                                    entity: "book-routing",
                                    entityId: tr.id,
                                    summary: `${actor} switched ${tr.name} to ${opt.label} (${tr.lp}).`,
                                    module: "economics",
                                  });
                                  toast({
                                    title: `${tr.name} → ${opt.label}`,
                                    description: `Symbol B-Book vs A-Book exposure recalculated.`,
                                  });
                                }}
                              >
                                {opt.label}
                              </Button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="symbols" className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Gross Open Notional"
                value={formatCurrency(totalGross, currency)}
                deltaLabel={`${positions.length} active positions`}
              />
              <MetricCard
                label="B-Book Retained Net"
                value={formatCurrency(totalRetainedBBook, currency)}
                deltaLabel={`Unhedged net: ${formatCurrency(totalAbsNet, currency)}`}
                tone="warning"
              />
              <MetricCard
                label="A-Book Hedged (STP)"
                value={formatCurrency(totalOffloadedABook, currency)}
                deltaLabel="Symbol + cohort/trader STP"
                tone="info"
              />
              <MetricCard
                label="Natural Offset Pairs"
                value={hedgedPairs.length}
                deltaLabel={`${formatCurrency(totalOffsetNotional, currency)} netted`}
                tone="positive"
              />
            </div>

            <DataTable
              columns={columns}
              data={rows}
              searchableText={(row) => row.symbol}
              pageSize={10}
              rowKey={(row) => row.symbol}
            />

            {/* LP Hedge-Ratio & Cost vs VaR Calculator + Instant Market-Shock Stress Test */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                      <Calculator className="h-4 w-4 text-primary" />
                      LP Hedge-Ratio &amp; Cost vs 99% VaR Calculator
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Compare daily STP bridge execution cost against 1-day 99% B-Book Value-at-Risk reduction.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-primary">{calcTargetHedgePct}% STP</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="var-hedge-slider" className="text-muted-foreground">Target Firm STP Hedge Ratio</label>
                    <span className="font-mono font-semibold tabular-nums">{calcTargetHedgePct}%</span>
                  </div>
                  <input
                    id="var-hedge-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={calcTargetHedgePct}
                    onChange={(e) => setCalcTargetHedgePct(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">Unhedged 99% VaR</span>
                    <span className="font-mono text-sm font-bold tabular-nums text-rose-600">
                      {formatCurrency(varMetrics.unhedgedVar99, currency)}
                    </span>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">Target Post-Hedge VaR</span>
                    <span className="font-mono text-sm font-bold tabular-nums text-emerald-600">
                      {formatCurrency(varMetrics.targetVar99, currency)}
                    </span>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">VaR Risk Reduced</span>
                    <span className="font-mono text-sm font-bold tabular-nums text-primary">
                      {formatCurrency(varMetrics.varSaved, currency)}
                    </span>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">Est. LP Hedge Cost</span>
                    <span className="font-mono text-sm font-bold tabular-nums text-amber-600">
                      {formatCurrency(varMetrics.estHedgeCostUsd, currency)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-4 space-y-3">
                <div>
                  <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                    <Flame className="h-4 w-4 text-rose-600" />
                    Instant Market-Shock Stress Test
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Simulate sudden macro spikes on live net positioning — Firm B-Book PnL vs A-Book LP Hedge Offset.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SHOCK_SCENARIOS.map((sc) => (
                    <Button
                      key={sc.id}
                      type="button"
                      size="sm"
                      variant={activeShockId === sc.id ? "default" : "outline"}
                      className="h-7 px-2.5 font-mono text-[11px] whitespace-nowrap"
                      onClick={() => setActiveShockId(sc.id)}
                    >
                      {sc.label}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">Raw B-Book PnL</span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        shockResult.rawFirmBBookPnl >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {shockResult.rawFirmBBookPnl >= 0 ? "+" : ""}
                      {formatCurrency(shockResult.rawFirmBBookPnl, currency)}
                    </span>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">
                      LP Hedge Offset ({shockResult.hedgePct}%)
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        shockResult.hedgeOffsetPnl >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {shockResult.hedgeOffsetPnl >= 0 ? "+" : ""}
                      {formatCurrency(shockResult.hedgeOffsetPnl, currency)}
                    </span>
                  </div>
                  <div className="rounded-md border bg-muted/30 p-2.5">
                    <span className="text-[11px] font-medium text-muted-foreground block">Net Firm Impact</span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        shockResult.netFirmImpact >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {shockResult.netFirmImpact >= 0 ? "+" : ""}
                      {formatCurrency(shockResult.netFirmImpact, currency)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Shock applied to <strong>{shockResult.symbol}</strong>. Increase symbol STP or A-Book routing to compress tail impact.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border bg-card p-4">
                <div className="flex items-center justify-between pb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Natural Two-Way Offset Pairs
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Symbols carrying simultaneous long and short tenant flow
                    </p>
                  </div>
                  {topConcentration ? (
                    <span className="text-xs font-medium tabular-nums text-muted-foreground">
                      Top: <strong className="font-mono text-foreground">{topConcentration.symbol}</strong> ({topConcentrationPct.toFixed(1)}%)
                    </span>
                  ) : null}
                </div>

                {hedgedPairs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No hedged pairs detected across current open positions.
                  </p>
                ) : (
                  <div className="divide-y">
                    {hedgedPairs.map((pair) => (
                      <div
                        key={pair.symbol}
                        className="flex items-center justify-between py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-foreground">{pair.symbol}</p>
                          <p className="text-muted-foreground">
                            {pair.longLots} lots long ({pair.longCount}) &harr; {pair.shortLots} lots short ({pair.shortCount})
                          </p>
                        </div>
                        <span className="font-mono font-medium tabular-nums text-emerald-600">
                          {formatCurrency(pair.offsetNotional, currency)} offset
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-card p-4">
                <div className="pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    Retained B-Book Exposure ($K)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Updates live when symbols or trader cohorts shift between B-Book, Partial STP, and A-Book
                  </p>
                </div>
                <BarSeries
                  data={chartData}
                  xKey="name"
                  yKey="retained"
                  formatValue={(v) => `$${v}K`}
                  height={210}
                  label="Retained B-Book exposure in thousands by symbol"
                />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      <Sheet open={!!selectedRow} onOpenChange={(o) => !o && setSelectedSymbol(null)}>
        <SheetContent className="overflow-y-auto p-6 sm:max-w-md">
          {selectedRow && previewResidual ? (
            <div className="space-y-5">
              <SheetHeader className="p-0">
                <SheetTitle className="font-mono">{selectedRow.symbol} Book Control</SheetTitle>
                <SheetDescription>
                  Adjust STP hedge ratio and B-Book exposure ceiling. Changes commit explicitly to audit log.
                </SheetDescription>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">Gross Notional</p>
                  <p className="mt-1 text-base font-semibold tabular-nums">
                    {formatCurrency(selectedRow.grossNotional, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">Net Lots (L / S)</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {selectedRow.netLots > 0 ? `+${selectedRow.netLots}` : selectedRow.netLots} ({selectedRow.longLots}/{selectedRow.shortLots})
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Routing Mode</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["b-book", "partial-hedge", "a-book"] as BookRoutingMode[]).map((mode) => (
                    <Button
                      key={mode}
                      variant={selectedRow.routing.mode === mode ? "default" : "outline"}
                      size="sm"
                      disabled={!canConfigure}
                      title={configGuardTitle}
                      onClick={() =>
                        setSymbolRoutingMode(
                          selectedRow.symbol,
                          mode,
                          mode === "partial-hedge" ? draftHedgePct : undefined,
                          actor,
                        )
                      }
                    >
                      {ROUTING_LABEL[mode]}
                    </Button>
                  ))}
                </div>
              </div>

              {selectedRow.routing.mode === "partial-hedge" ? (
                <div className="space-y-2.5 rounded-md border bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="stp-hedge-pct">STP Offload Ratio (draft)</label>
                    <span className="font-mono">
                      {draftHedgePct}% {draftHedgePct !== selectedRow.routing.hedgePct ? `(current: ${selectedRow.routing.hedgePct}%)` : ""}
                    </span>
                  </div>
                  <input
                    id="stp-hedge-pct"
                    type="range"
                    min={10}
                    max={90}
                    step={5}
                    disabled={!canConfigure}
                    value={draftHedgePct}
                    onChange={(e) => setDraftHedgePct(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      disabled={!canConfigure || draftHedgePct === selectedRow.routing.hedgePct}
                      title={configGuardTitle}
                      onClick={() => {
                        setSymbolRoutingMode(selectedRow.symbol, "partial-hedge", draftHedgePct, actor);
                        toast({
                          title: `${selectedRow.symbol} STP Ratio Applied`,
                          description: `Committed ${draftHedgePct}% STP offload ratio to audit log.`,
                        });
                      }}
                    >
                      Apply Ratio ({draftHedgePct}%)
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="symbol-cap-usd" className="text-xs">
                  B-Book Exposure Cap ({currency})
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="symbol-cap-usd"
                    type="number"
                    min={50000}
                    step={50000}
                    disabled={!canConfigure}
                    value={draftCapUsd}
                    onChange={(e) => setDraftCapUsd(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={!canConfigure}
                    title={configGuardTitle}
                    onClick={() => {
                      const num = Number(draftCapUsd);
                      if (!Number.isFinite(num) || num < 50_000) {
                        toast({
                          title: "Invalid exposure cap",
                          description: "Minimum symbol cap is $50,000.",
                          variant: "destructive",
                        });
                        return;
                      }
                      updateSymbolCap(selectedRow.symbol, num, actor);
                      toast({
                        title: `${selectedRow.symbol} cap updated`,
                        description: `Ceiling set to ${formatCurrency(num, currency)}.`,
                      });
                    }}
                  >
                    Save Cap
                  </Button>
                </div>
              </div>

              <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">B-Book Retained Residual</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(previewResidual.retainedBBookNet, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">A-Book LP Offload</span>
                  <span className="font-mono font-semibold text-sky-600">
                    {formatCurrency(previewResidual.offloadedABookNet, currency)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
