"use client";

/**
 * Prop Firm Admin — Instrument & Trading Conditions Manager (GAP-03)
 *
 * Persisted symbol-group matrix for spread markup, commission per lot,
 * leverage, max lot cap, swap-free admin fee, close-only/halt controls,
 * and news trading embargo with bridge sync versioning and CSV export.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  bumpSpecVersion,
  validateInstrumentSpecDraft,
} from "@/modules/trading/trading-ops-helpers";
import {
  SlidersHorizontal,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  Percent,
  Layers,
  Clock,
  Plus,
  RotateCcw,
  Download,
} from "lucide-react";

const instrumentSpecRowSchema = z.object({
  id: z.string(),
  group: z.string(),
  instruments: z.string(),
  assetClass: z.enum(["FX", "Metals", "Indices", "Crypto", "Energy"]),
  spreadMarkupPips: z.number(),
  commissionPerLotUsd: z.number(),
  leverageEval: z.string(),
  leverageFunded: z.string(),
  maxLotCap: z.number(),
  swapFreeEligible: z.boolean(),
  swapFreeAdminFeeUsd: z.number(),
  weekendHolding: z.boolean(),
  newsEmbargoMins: z.number(),
  tradingStatus: z.enum(["active", "close_only", "halted"]).default("active"),
  bridgeStatus: z.enum(["synced", "pending_sync"]),
});

const instrumentSpecsStateSchema = z.object({
  rows: z.array(instrumentSpecRowSchema),
  lastSyncedVersion: z.string(),
});

type InstrumentSpecRow = z.infer<typeof instrumentSpecRowSchema>;

const INITIAL_SPECS: InstrumentSpecRow[] = [
  {
    id: "fx-majors",
    group: "FX Majors",
    instruments: "EURUSD, GBPUSD, USDJPY, USDCHF, AUDUSD, USDCAD",
    assetClass: "FX",
    spreadMarkupPips: 0.2,
    commissionPerLotUsd: 3.5,
    leverageEval: "1:100",
    leverageFunded: "1:50",
    maxLotCap: 50,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 5.0,
    weekendHolding: true,
    newsEmbargoMins: 2,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
  {
    id: "fx-minors",
    group: "FX Crosses & Minors",
    instruments: "EURGBP, EURJPY, GBPJPY, AUDNZD, CADJPY",
    assetClass: "FX",
    spreadMarkupPips: 0.4,
    commissionPerLotUsd: 3.5,
    leverageEval: "1:100",
    leverageFunded: "1:50",
    maxLotCap: 35,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 6.0,
    weekendHolding: true,
    newsEmbargoMins: 2,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
  {
    id: "metals",
    group: "Precious Metals",
    instruments: "XAUUSD (Gold), XAGUSD (Silver)",
    assetClass: "Metals",
    spreadMarkupPips: 0.8,
    commissionPerLotUsd: 4.0,
    leverageEval: "1:30",
    leverageFunded: "1:20",
    maxLotCap: 25,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 7.5,
    weekendHolding: false,
    newsEmbargoMins: 5,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
  {
    id: "indices",
    group: "Global Equity Indices",
    instruments: "US30, NAS100, SPX500, GER40, UK100",
    assetClass: "Indices",
    spreadMarkupPips: 0.5,
    commissionPerLotUsd: 2.0,
    leverageEval: "1:20",
    leverageFunded: "1:15",
    maxLotCap: 40,
    swapFreeEligible: false,
    swapFreeAdminFeeUsd: 0,
    weekendHolding: false,
    newsEmbargoMins: 5,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
  {
    id: "crypto",
    group: "Crypto CFDs (24/7)",
    instruments: "BTCUSD, ETHUSD, SOLUSD, XRPUSD",
    assetClass: "Crypto",
    spreadMarkupPips: 4.5,
    commissionPerLotUsd: 0,
    leverageEval: "1:5",
    leverageFunded: "1:2",
    maxLotCap: 10,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 8.0,
    weekendHolding: true,
    newsEmbargoMins: 0,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
  {
    id: "energy",
    group: "Energies & Commodities",
    instruments: "USOIL (WTI), UKOIL (Brent), NGAS",
    assetClass: "Energy",
    spreadMarkupPips: 1.2,
    commissionPerLotUsd: 3.0,
    leverageEval: "1:20",
    leverageFunded: "1:10",
    maxLotCap: 20,
    swapFreeEligible: false,
    swapFreeAdminFeeUsd: 0,
    weekendHolding: false,
    newsEmbargoMins: 5,
    tradingStatus: "active",
    bridgeStatus: "synced",
  },
];

const LEVERAGE_OPTIONS = ["1:2", "1:5", "1:10", "1:15", "1:20", "1:30", "1:50", "1:100", "1:200"];

export function InstrumentSpecsPage() {
  const { runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const storageSlot = `trading-instrument-specs:${tid}`;

  const [persisted, setPersisted] = useState(() =>
    loadDemoState(storageSlot, instrumentSpecsStateSchema, {
      rows: INITIAL_SPECS,
      lastSyncedVersion: "v4.12.3",
    }),
  );

  const rows = persisted.rows;
  const lastSyncedVersion = persisted.lastSyncedVersion;

  const [assetFilter, setAssetFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [draftGroup, setDraftGroup] = useState("");
  const [draftInstruments, setDraftInstruments] = useState("");
  const [draftAssetClass, setDraftAssetClass] = useState<InstrumentSpecRow["assetClass"]>("FX");
  const [draftSpread, setDraftSpread] = useState(0.5);
  const [draftCommission, setDraftCommission] = useState(3.5);
  const [draftMaxLot, setDraftMaxLot] = useState(25);
  const [draftSwapFee, setDraftSwapFee] = useState(5.0);
  const [draftNewsMins, setDraftNewsMins] = useState(2);

  const saveState = (next: { rows: InstrumentSpecRow[]; lastSyncedVersion: string }) => {
    setPersisted(next);
    saveDemoState(storageSlot, next);
  };

  const pendingSyncCount = useMemo(
    () => rows.filter((r) => r.bridgeStatus === "pending_sync").length,
    [rows],
  );
  const swapFreeCount = useMemo(
    () => rows.filter((r) => r.swapFreeEligible).length,
    [rows],
  );
  const restrictedCount = useMemo(
    () => rows.filter((r) => r.tradingStatus !== "active").length,
    [rows],
  );
  const avgCommission = useMemo(
    () =>
      rows.length > 0
        ? (rows.reduce((s, r) => s + r.commissionPerLotUsd, 0) / rows.length).toFixed(2)
        : "0.00",
    [rows],
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (assetFilter !== "all" && r.assetClass !== assetFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return r.group.toLowerCase().includes(q) || r.instruments.toLowerCase().includes(q);
      }
      return true;
    });
  }, [rows, assetFilter, search]);

  const updateRow = (id: string, patch: Partial<InstrumentSpecRow>) => {
    const nextRows = rows.map((r) =>
      r.id === id ? { ...r, ...patch, bridgeStatus: "pending_sync" as const } : r,
    );
    saveState({ rows: nextRows, lastSyncedVersion });
  };

  const handleDiscardPending = () => {
    const baselineMap = new Map(INITIAL_SPECS.map((s) => [s.id, s]));
    const nextRows = rows.map((r) => {
      if (r.bridgeStatus !== "pending_sync") return r;
      return baselineMap.get(r.id) ?? { ...r, bridgeStatus: "synced" as const };
    });
    saveState({ rows: nextRows, lastSyncedVersion });
    toast({
      title: "Unsynced edits reverted",
      description: "Restored pending symbol groups to last synchronized baseline.",
    });
  };

  const handleSyncToBridges = () => {
    setSyncing(true);
    setTimeout(() => {
      const nextVersion = bumpSpecVersion(lastSyncedVersion);
      const nextRows = rows.map((r) => ({ ...r, bridgeStatus: "synced" as const }));
      saveState({ rows: nextRows, lastSyncedVersion: nextVersion });
      setSyncing(false);
      recordAudit({
        action: "Synced instrument specs to trading bridges",
        entity: "instrument-spec",
        entityId: nextVersion,
        module: "trading",
        summary: `Pushed ${pendingSyncCount || rows.length} symbol group spec(s) to MT5, cTrader, and TradeLocker (${nextVersion})`,
        severity: "info",
      });
      toast({
        title: `Bridge Specs Synced (${nextVersion})`,
        description: "Spread markups, lot caps, execution statuses, and swap-free fees are live across MT5, cTrader, and TradeLocker.",
      });
    }, 450);
  };

  const handleAddGroup = () => {
    const check = validateInstrumentSpecDraft({
      group: draftGroup,
      instruments: draftInstruments,
      spreadMarkupPips: draftSpread,
      commissionPerLotUsd: draftCommission,
      maxLotCap: draftMaxLot,
      swapFreeAdminFeeUsd: draftSwapFee,
      newsEmbargoMins: draftNewsMins,
    });
    if (!check.valid) {
      toast({
        title: "Invalid instrument specification",
        description: check.errors[0],
        variant: "destructive",
      });
      return;
    }
    const newId = `grp-${Date.now().toString(36)}`;
    const newRow: InstrumentSpecRow = {
      id: newId,
      group: draftGroup.trim(),
      instruments: draftInstruments.trim(),
      assetClass: draftAssetClass,
      spreadMarkupPips: draftSpread,
      commissionPerLotUsd: draftCommission,
      leverageEval: "1:50",
      leverageFunded: "1:30",
      maxLotCap: draftMaxLot,
      swapFreeEligible: draftSwapFee >= 0,
      swapFreeAdminFeeUsd: draftSwapFee,
      weekendHolding: true,
      newsEmbargoMins: draftNewsMins,
      tradingStatus: "active",
      bridgeStatus: "pending_sync",
    };
    saveState({ rows: [newRow, ...rows], lastSyncedVersion });
    recordAudit({
      action: "Created symbol group specification",
      entity: "instrument-spec",
      entityId: newId,
      module: "trading",
      summary: `Added ${newRow.group} (${newRow.assetClass}) with ${newRow.maxLotCap} max lots`,
      severity: "info",
    });
    toast({
      title: "Symbol group added",
      description: `${newRow.group} staged for bridge synchronization.`,
    });
    setAddOpen(false);
    setDraftGroup("");
    setDraftInstruments("");
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "group", header: "Symbol Group", value: (r) => r.group },
        { key: "assetClass", header: "Asset Class", value: (r) => r.assetClass },
        { key: "instruments", header: "Instruments", value: (r) => r.instruments },
        { key: "spread", header: "Spread Markup (pips)", value: (r) => r.spreadMarkupPips },
        { key: "comm", header: "Commission ($/lot)", value: (r) => r.commissionPerLotUsd },
        { key: "levEval", header: "Eval Leverage", value: (r) => r.leverageEval },
        { key: "levFunded", header: "Funded Leverage", value: (r) => r.leverageFunded },
        { key: "maxLots", header: "Max Lot Cap", value: (r) => r.maxLotCap },
        { key: "swapFree", header: "Swap-Free", value: (r) => (r.swapFreeEligible ? "Yes" : "No") },
        { key: "swapFee", header: "Swap-Free Fee ($/lot)", value: (r) => r.swapFreeAdminFeeUsd },
        { key: "weekend", header: "Weekend Holding", value: (r) => (r.weekendHolding ? "Allowed" : "Flat") },
        { key: "news", header: "News Embargo (min)", value: (r) => r.newsEmbargoMins },
        { key: "status", header: "Trading Mode", value: (r) => r.tradingStatus },
      ],
      `instrument-specs-${lastSyncedVersion}.csv`,
    );
    recordAudit({
      action: "Exported instrument specs CSV",
      entity: "instrument-spec",
      module: "trading",
      summary: `Exported ${filtered.length} symbol group spec(s) (${lastSyncedVersion})`,
      severity: "info",
    });
    toast({ title: "Instrument specs exported", description: `${filtered.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Instrument & Trading Conditions Manager"
        description="Configure per-symbol-group spread markups, commissions, evaluation vs. funded leverage, max lot caps, close-only/halt overrides, Islamic swap-free fees, and news embargo windows."
        icon={SlidersHorizontal}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Spec {lastSyncedVersion}
            </Badge>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="me-1.5 h-3.5 w-3.5" /> Add Group
            </Button>
            {pendingSyncCount > 0 && (
              <Button size="sm" variant="ghost" onClick={handleDiscardPending}>
                <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Discard ({pendingSyncCount})
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleSyncToBridges}
              disabled={syncing}
              className="gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing
                ? "Pushing to Bridges…"
                : pendingSyncCount > 0
                  ? `Push ${pendingSyncCount} Change(s) to Bridges`
                  : "Force Resync All Bridges"}
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed Symbol Groups"
            value={rows.length}
            deltaLabel={restrictedCount > 0 ? `${restrictedCount} halted / close-only` : "All groups active"}
            tone={restrictedCount > 0 ? "warning" : "default"}
            icon={Layers}
          />
          <MetricCard
            label="Avg Round-Turn Commission"
            value={`$${avgCommission} / lot`}
            deltaLabel="Raw ECN LP feed + markup"
            icon={Percent}
          />
          <MetricCard
            label="Swap-Free Eligible Groups"
            value={`${swapFreeCount} / ${rows.length}`}
            deltaLabel="Islamic / zero-swap tier ready"
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Pending Bridge Sync"
            value={pendingSyncCount}
            deltaLabel={pendingSyncCount > 0 ? "Unsynced edits waiting" : "All bridges synced"}
            tone={pendingSyncCount > 0 ? "warning" : "positive"}
            icon={pendingSyncCount > 0 ? ShieldAlert : Clock}
          />
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Symbol Group Execution Matrix</CardTitle>
                <CardDescription className="text-xs">
                  Adjustments persist immediately and queue for atomic push to MT5 Manager, cTrader Open API, and TradeLocker.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter symbol or group…"
                  className="h-8 w-48 text-xs"
                />
                <Select value={assetFilter} onValueChange={setAssetFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Asset class" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Classes</SelectItem>
                    <SelectItem value="FX">FX</SelectItem>
                    <SelectItem value="Metals">Metals</SelectItem>
                    <SelectItem value="Indices">Indices</SelectItem>
                    <SelectItem value="Crypto">Crypto</SelectItem>
                    <SelectItem value="Energy">Energy</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Symbol Group</th>
                    <th className="px-3 py-2.5 text-start">Execution Mode</th>
                    <th className="px-3 py-2.5 text-start">Spread (+pips)</th>
                    <th className="px-3 py-2.5 text-start">Comm ($/lot)</th>
                    <th className="px-3 py-2.5 text-start">Eval / Funded Lev</th>
                    <th className="px-3 py-2.5 text-start">Max Lots</th>
                    <th className="px-3 py-2.5 text-start">Swap-Free &amp; Fee</th>
                    <th className="px-3 py-2.5 text-start">Weekend Hold</th>
                    <th className="px-3 py-2.5 text-start">News Window</th>
                    <th className="px-3 py-2.5 text-end">Bridge</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-foreground">{row.group}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {row.assetClass}
                          </Badge>
                        </div>
                        <p className="mt-0.5 max-w-[210px] truncate text-[11px] text-muted-foreground">
                          {row.instruments}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <Select
                          value={row.tradingStatus}
                          onValueChange={(v) =>
                            updateRow(row.id, {
                              tradingStatus: v as InstrumentSpecRow["tradingStatus"],
                            })
                          }
                        >
                          <SelectTrigger className="h-7 w-[112px] text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="close_only">Close-Only</SelectItem>
                            <SelectItem value="halted">Halted</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-3">
                        <Input
                          type="number"
                          step="0.1"
                          min="0"
                          value={row.spreadMarkupPips}
                          onChange={(e) =>
                            updateRow(row.id, {
                              spreadMarkupPips: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="h-7 w-20 font-mono text-xs tabular-nums"
                          aria-label={`${row.group} spread markup`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          value={row.commissionPerLotUsd}
                          onChange={(e) =>
                            updateRow(row.id, {
                              commissionPerLotUsd: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="h-7 w-20 font-mono text-xs tabular-nums"
                          aria-label={`${row.group} commission`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Select
                            value={row.leverageEval}
                            onValueChange={(v) => updateRow(row.id, { leverageEval: v })}
                          >
                            <SelectTrigger className="h-7 w-[74px] font-mono text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {LEVERAGE_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <span className="text-muted-foreground">/</span>
                          <Select
                            value={row.leverageFunded}
                            onValueChange={(v) => updateRow(row.id, { leverageFunded: v })}
                          >
                            <SelectTrigger className="h-7 w-[74px] font-mono text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {LEVERAGE_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Input
                          type="number"
                          min="1"
                          value={row.maxLotCap}
                          onChange={(e) =>
                            updateRow(row.id, {
                              maxLotCap: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="h-7 w-16 font-mono text-xs tabular-nums"
                          aria-label={`${row.group} max lots`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={row.swapFreeEligible}
                            onCheckedChange={(v) => updateRow(row.id, { swapFreeEligible: v })}
                            aria-label={`${row.group} swap free`}
                          />
                          {row.swapFreeEligible && (
                            <Input
                              type="number"
                              step="0.5"
                              min="0"
                              value={row.swapFreeAdminFeeUsd}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  swapFreeAdminFeeUsd: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-7 w-16 font-mono text-[11px] tabular-nums"
                              aria-label={`${row.group} swap free admin fee`}
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Switch
                          checked={row.weekendHolding}
                          onCheckedChange={(v) => updateRow(row.id, { weekendHolding: v })}
                          aria-label={`${row.group} weekend holding`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <Select
                          value={String(row.newsEmbargoMins)}
                          onValueChange={(v) => updateRow(row.id, { newsEmbargoMins: Number(v) })}
                        >
                          <SelectTrigger className="h-7 w-[92px] text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">None</SelectItem>
                            <SelectItem value="2">±2 min</SelectItem>
                            <SelectItem value="5">±5 min</SelectItem>
                            <SelectItem value="10">±10 min</SelectItem>
                            <SelectItem value="15">±15 min</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-3 text-end">
                        {row.bridgeStatus === "synced" ? (
                          <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400">
                            Synced
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400">
                            Pending
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Add Symbol Group Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Symbol Group Specification</DialogTitle>
            <DialogDescription>
              Create a new bridge symbol group with spread, commission, lot cap, and news embargo defaults.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="spec-group-name" className="text-xs">Group Name</Label>
                <Input
                  id="spec-group-name"
                  value={draftGroup}
                  onChange={(e) => setDraftGroup(e.target.value)}
                  placeholder="e.g. FX Exotics"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Asset Class</Label>
                <Select
                  value={draftAssetClass}
                  onValueChange={(v) => setDraftAssetClass(v as InstrumentSpecRow["assetClass"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FX">FX</SelectItem>
                    <SelectItem value="Metals">Metals</SelectItem>
                    <SelectItem value="Indices">Indices</SelectItem>
                    <SelectItem value="Crypto">Crypto</SelectItem>
                    <SelectItem value="Energy">Energy</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="spec-symbols" className="text-xs">Instruments (comma separated)</Label>
              <Input
                id="spec-symbols"
                value={draftInstruments}
                onChange={(e) => setDraftInstruments(e.target.value)}
                placeholder="USDMXN, USDZAR, USDTRY"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="spec-spread" className="text-xs">Spread (+pips)</Label>
                <Input
                  id="spec-spread"
                  type="number"
                  step="0.1"
                  value={draftSpread}
                  onChange={(e) => setDraftSpread(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="spec-comm" className="text-xs">Comm ($/lot)</Label>
                <Input
                  id="spec-comm"
                  type="number"
                  step="0.5"
                  value={draftCommission}
                  onChange={(e) => setDraftCommission(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="spec-maxlot" className="text-xs">Max Lots</Label>
                <Input
                  id="spec-maxlot"
                  type="number"
                  value={draftMaxLot}
                  onChange={(e) => setDraftMaxLot(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="spec-swapfee" className="text-xs">Swap-Free Fee ($/lot)</Label>
                <Input
                  id="spec-swapfee"
                  type="number"
                  step="0.5"
                  value={draftSwapFee}
                  onChange={(e) => setDraftSwapFee(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="spec-news" className="text-xs">News Embargo (min)</Label>
                <Input
                  id="spec-news"
                  type="number"
                  value={draftNewsMins}
                  onChange={(e) => setDraftNewsMins(Number(e.target.value))}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAddGroup}>Stage Symbol Group</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
