"use client";

/**
 * Prop Firm Admin — Instrument & Trading Conditions Manager (GAP-03)
 *
 * Upgraded dealing-desk workspace for per-symbol-group spread markups,
 * commissions, all-in cost/margin simulation, deep execution specs (lot steps,
 * stop/freeze levels, rollover schedules, platform symbol aliases), risk &
 * misconfiguration auditing, pre-push diff release notes, live bridge targets,
 * and version rollback history.
 */

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  bumpSpecVersion,
  validateInstrumentSpecDraft,
} from "@/modules/trading/trading-ops-helpers";
import {
  applyHighImpactNewsPreset,
  applyWeekendFlatPreset,
  auditInstrumentSpecs,
  buildInstrumentSpecsAuditCsvRows,
  computeAllInCostPerLot,
  computeSpecDiffs,
  getEffectiveDeepMeta,
  restoreAllActivePreset,
  simulateExecutionImpact,
  validateBridgePushInput,
  validateDeepMeta,
  type AssetClass,
  type BridgeTargetSummary,
  type InstrumentDeepMeta,
  type InstrumentSpecRow,
  type SpecVersionSnapshot,
  type TradingMode,
} from "@/modules/trading/instrument-specs-logic";
import {
  ensureBaseline,
  getInstrumentSpecsOpsState,
  recordSyncedSpecVersion,
  updateGroupDeepMeta,
  useInstrumentSpecsOpsVersion,
} from "@/modules/trading/instrument-specs-ops-store";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  History,
  Layers,
  Lock,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wrench,
  Zap,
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

const INITIAL_SPEC_IDS = new Set(INITIAL_SPECS.map((s) => s.id));
const LEVERAGE_OPTIONS = ["1:2", "1:5", "1:10", "1:15", "1:20", "1:30", "1:50", "1:100", "1:200"];
const ACCOUNT_SIZES = [10_000, 25_000, 50_000, 100_000, 200_000];

export function InstrumentSpecsPage() {
  const { runtime, user, navigate } = usePlatform();
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canWrite = caps.canWriteAccounts;
  const canExport = caps.canExportTraders || caps.canExportAccounts;
  const actor = user?.name ?? "Dealing Desk";

  const tid = runtime.tenant?.id ?? "platform";
  const storageSlot = `trading-instrument-specs:${tid}`;

  const [persisted, setPersisted] = useState(() =>
    loadDemoState(storageSlot, instrumentSpecsStateSchema, {
      rows: INITIAL_SPECS,
      lastSyncedVersion: "v4.12.3",
    }),
  );

  const opsVersion = useInstrumentSpecsOpsVersion();
  const opsState = useMemo(() => getInstrumentSpecsOpsState(), [opsVersion]);
  const bridgeServers = useMemo(() => getBridgeServers(), []);
  const bridgeTargets = useMemo<BridgeTargetSummary[]>(
    () =>
      bridgeServers.map((s) => ({
        id: s.id,
        name: s.name,
        platform: s.platform,
        region: s.region,
        status: s.status,
      })),
    [bridgeServers],
  );

  const rows = persisted.rows as InstrumentSpecRow[];
  const lastSyncedVersion = persisted.lastSyncedVersion;

  useEffect(() => {
    ensureBaseline(rows);
  }, []);

  const baselineRows = opsState.baselineRows ?? INITIAL_SPECS;

  const [assetFilter, setAssetFilter] = useState<string>("all");
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);

  // Add group dialog
  const [addOpen, setAddOpen] = useState(false);
  const [draftGroup, setDraftGroup] = useState("");
  const [draftInstruments, setDraftInstruments] = useState("");
  const [draftAssetClass, setDraftAssetClass] = useState<AssetClass>("FX");
  const [draftSpread, setDraftSpread] = useState(0.5);
  const [draftCommission, setDraftCommission] = useState(3.5);
  const [draftLevEval, setDraftLevEval] = useState("1:50");
  const [draftLevFunded, setDraftLevFunded] = useState("1:30");
  const [draftMaxLot, setDraftMaxLot] = useState(25);
  const [draftSwapFee, setDraftSwapFee] = useState(5.0);
  const [draftNewsMins, setDraftNewsMins] = useState(2);

  // Deep execution specs dialog
  const [deepRowId, setDeepRowId] = useState<string | null>(null);
  const [deepDraft, setDeepDraft] = useState<InstrumentDeepMeta | null>(null);

  // Pre-push diff & release dialog
  const [pushOpen, setPushOpen] = useState(false);
  const [releaseNote, setReleaseNote] = useState("");
  const [typedPushConfirm, setTypedPushConfirm] = useState("");

  // Cost & Margin Simulator state
  const [simGroupId, setSimGroupId] = useState(rows[0]?.id ?? "fx-majors");
  const [simAccountSize, setSimAccountSize] = useState(100_000);
  const [simLots, setSimLots] = useState(5);
  const [simMonthlyVolume, setSimMonthlyVolume] = useState(4500);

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
  const avgAllInCost = useMemo(() => {
    if (rows.length === 0) return "0.00";
    const total = rows.reduce((sum, r) => {
      const meta = getEffectiveDeepMeta(r, opsState.deepMetaById);
      return sum + computeAllInCostPerLot(r, meta).totalCostUsd;
    }, 0);
    return (total / rows.length).toFixed(2);
  }, [rows, opsState.deepMetaById]);

  const healthFlags = useMemo(
    () => auditInstrumentSpecs(rows, opsState.deepMetaById, bridgeTargets),
    [rows, opsState.deepMetaById, bridgeTargets],
  );
  const criticalFlagCount = useMemo(
    () => healthFlags.filter((f) => f.severity === "critical").length,
    [healthFlags],
  );

  const specDiffs = useMemo(
    () => computeSpecDiffs(baselineRows, rows),
    [baselineRows, rows],
  );
  const hasCriticalDiff = useMemo(
    () => specDiffs.some((d) => d.severity === "critical"),
    [specDiffs],
  );
  const nextVersion = useMemo(
    () => bumpSpecVersion(lastSyncedVersion),
    [lastSyncedVersion],
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (assetFilter !== "all" && r.assetClass !== assetFilter) return false;
      if (modeFilter === "pending_sync" && r.bridgeStatus !== "pending_sync") return false;
      if (
        modeFilter !== "all" &&
        modeFilter !== "pending_sync" &&
        r.tradingStatus !== modeFilter
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return r.group.toLowerCase().includes(q) || r.instruments.toLowerCase().includes(q);
      }
      return true;
    });
  }, [rows, assetFilter, modeFilter, search]);

  const deepTargetRow = useMemo(
    () => rows.find((r) => r.id === deepRowId) ?? null,
    [rows, deepRowId],
  );

  const simRow = useMemo(
    () => rows.find((r) => r.id === simGroupId) ?? rows[0],
    [rows, simGroupId],
  );
  const simMeta = useMemo(
    () => (simRow ? getEffectiveDeepMeta(simRow, opsState.deepMetaById) : null),
    [simRow, opsState.deepMetaById],
  );
  const simResult = useMemo(() => {
    if (!simRow || !simMeta) return null;
    return simulateExecutionImpact({
      row: simRow,
      meta: simMeta,
      accountSizeUsd: simAccountSize,
      lots: simLots,
      monthlyLotVolume: simMonthlyVolume,
    });
  }, [simRow, simMeta, simAccountSize, simLots, simMonthlyVolume]);

  const updateRow = (id: string, patch: Partial<InstrumentSpecRow>) => {
    if (!canWrite) return;
    const nextRows = rows.map((r) =>
      r.id === id ? { ...r, ...patch, bridgeStatus: "pending_sync" as const } : r,
    );
    saveState({ rows: nextRows, lastSyncedVersion });
  };

  const handleDiscardPending = () => {
    if (!canWrite) return;
    saveState({
      rows: baselineRows.map((r) => ({ ...r, bridgeStatus: "synced" as const })),
      lastSyncedVersion,
    });
    toast({
      title: "Unsynced edits reverted",
      description: `Restored symbol groups to last synchronized baseline (${lastSyncedVersion}).`,
    });
  };

  const handleApplyPreset = (preset: "news" | "weekend" | "active") => {
    if (!canWrite) return;
    const nextRows =
      preset === "news"
        ? applyHighImpactNewsPreset(rows)
        : preset === "weekend"
        ? applyWeekendFlatPreset(rows)
        : restoreAllActivePreset(rows);
    saveState({ rows: nextRows, lastSyncedVersion });
    const label =
      preset === "news"
        ? "High-Impact News Mode (±5 min embargo staged)"
        : preset === "weekend"
        ? "Weekend Close-Only Mode staged for non-holding groups"
        : "Restore All Active Mode staged";
    toast({ title: "Risk preset staged", description: `${label}. Review diff and push to bridges.` });
  };

  const handleConfirmPushToBridges = () => {
    if (!canWrite) return;
    const err = validateBridgePushInput({
      releaseNote,
      hasCriticalDiff,
      typedConfirm: typedPushConfirm,
      nextVersion,
    });
    if (err) {
      toast({ title: "Release validation failed", description: err, variant: "destructive" });
      return;
    }
    setSyncing(true);
    setTimeout(() => {
      const syncedRows = rows.map((r) => ({ ...r, bridgeStatus: "synced" as const }));
      const onlineCount = bridgeTargets.filter((b) => b.status === "online").length;
      const degradedCount = bridgeTargets.length - onlineCount;
      saveState({ rows: syncedRows, lastSyncedVersion: nextVersion });
      recordSyncedSpecVersion({
        version: nextVersion,
        syncedAt: new Date().toISOString(),
        syncedBy: actor,
        releaseNote: releaseNote.trim(),
        changedCount: specDiffs.length || pendingSyncCount,
        targetBridgesOnline: onlineCount,
        targetBridgesDegraded: degradedCount,
        rows: syncedRows,
      });
      setSyncing(false);
      setPushOpen(false);
      setReleaseNote("");
      setTypedPushConfirm("");
      recordAudit({
        action: "Synced instrument specs to trading bridges",
        entity: "instrument-spec",
        entityId: nextVersion,
        module: "trading",
        severity: hasCriticalDiff ? "warning" : "info",
        summary: `Pushed ${specDiffs.length} diff(s) to ${onlineCount}/${bridgeTargets.length} online bridge(s) (${nextVersion}) — ${releaseNote.trim()}`,
      });
      toast({
        title: `Bridge Specs Synced (${nextVersion})`,
        description: `Pushed to ${onlineCount} online bridge(s)${degradedCount > 0 ? ` (${degradedCount} degraded)` : ""}.`,
      });
    }, 350);
  };

  const handleStageRollback = (snapshot: SpecVersionSnapshot) => {
    if (!canWrite || snapshot.rows.length === 0) return;
    const staged = snapshot.rows.map((r) => ({ ...r, bridgeStatus: "pending_sync" as const }));
    saveState({ rows: staged, lastSyncedVersion });
    toast({
      title: `Rollback staged from ${snapshot.version}`,
      description: "Inspect the pre-push diff and confirm rollout to apply.",
    });
  };

  const handleAddGroup = () => {
    if (!canWrite) return;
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
      leverageEval: draftLevEval,
      leverageFunded: draftLevFunded,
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

  const handleDeleteCustomGroup = (id: string, groupName: string) => {
    if (!canWrite || INITIAL_SPEC_IDS.has(id)) return;
    saveState({ rows: rows.filter((r) => r.id !== id), lastSyncedVersion });
    setDeepRowId(null);
    setDeepDraft(null);
    recordAudit({
      action: "Deleted custom symbol group",
      entity: "instrument-spec",
      entityId: id,
      module: "trading",
      severity: "warning",
      summary: `Deleted custom symbol group "${groupName}" by ${actor}`,
    });
    toast({ title: `Removed "${groupName}"` });
  };

  const handleOpenDeepSpecs = (row: InstrumentSpecRow) => {
    setDeepRowId(row.id);
    setDeepDraft({ ...getEffectiveDeepMeta(row, opsState.deepMetaById) });
  };

  const handleSaveDeepSpecs = () => {
    if (!canWrite || !deepTargetRow || !deepDraft) return;
    const err = validateDeepMeta(deepDraft);
    if (err) {
      toast({ title: "Invalid execution spec", description: err, variant: "destructive" });
      return;
    }
    updateGroupDeepMeta(deepTargetRow.id, deepDraft, actor);
    updateRow(deepTargetRow.id, {});
    setDeepRowId(null);
    setDeepDraft(null);
    toast({
      title: "Deep execution specs saved",
      description: `${deepTargetRow.group} staged for bridge push.`,
    });
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    const csvRows = buildInstrumentSpecsAuditCsvRows(filtered, opsState.deepMetaById);
    exportToCsv(`instrument-specs-${lastSyncedVersion}`, csvRows);
    recordAudit({
      action: "Exported instrument specs CSV",
      entity: "instrument-spec",
      module: "trading",
      summary: `Exported ${filtered.length} symbol group spec(s) with deep execution metadata (${lastSyncedVersion})`,
      severity: "info",
    });
    toast({ title: "Instrument specs exported", description: `${filtered.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Instrument & Trading Conditions Manager"
        description="Dealing-desk matrix for spread markups, commissions, leverage tiers, all-in cost/margin simulation, deep execution specs, platform symbol aliases, risk auditing, and versioned bridge pushes."
        icon={SlidersHorizontal}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Spec {lastSyncedVersion}
            </Badge>
            {canExport && (
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={!canWrite} onClick={() => setAddOpen(true)}>
              <Plus className="me-1.5 h-3.5 w-3.5" /> Add Group
            </Button>
            {pendingSyncCount > 0 && canWrite && (
              <Button size="sm" variant="ghost" onClick={handleDiscardPending}>
                <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Discard ({pendingSyncCount})
              </Button>
            )}
            <Button
              size="sm"
              disabled={!canWrite || syncing}
              onClick={() => {
                setReleaseNote("");
                setTypedPushConfirm("");
                setPushOpen(true);
              }}
              className="gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {pendingSyncCount > 0
                ? `Review & Push (${pendingSyncCount})`
                : "Force Resync Bridges"}
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canWrite && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only instrument specification access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">account.write</code> permission. Markup edits, macro presets, bridge pushes, and rollbacks are disabled.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Managed Symbol Groups"
            value={rows.length}
            deltaLabel={restrictedCount > 0 ? `${restrictedCount} halted / close-only` : "All groups active"}
            tone={restrictedCount > 0 ? "warning" : "default"}
            icon={Layers}
          />
          <MetricCard
            label="Avg All-In Cost / Lot"
            value={`$${avgAllInCost}`}
            deltaLabel="Spread markup + commission"
            icon={Percent}
          />
          <MetricCard
            label="Swap-Free Eligible"
            value={`${swapFreeCount} / ${rows.length}`}
            deltaLabel="Islamic / zero-swap ready"
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Pending Bridge Sync"
            value={pendingSyncCount}
            deltaLabel={pendingSyncCount > 0 ? `${specDiffs.length} field diff(s)` : "All bridges synced"}
            tone={pendingSyncCount > 0 ? "warning" : "positive"}
            icon={pendingSyncCount > 0 ? ShieldAlert : Clock}
          />
          <MetricCard
            label="Risk / Infra Flags"
            value={healthFlags.length}
            deltaLabel={`${criticalFlagCount} critical flag(s)`}
            tone={criticalFlagCount > 0 ? "negative" : healthFlags.length > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
        </div>

        {healthFlags.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-50/50 p-3 text-xs dark:bg-amber-950/15">
            <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              Execution Risk &amp; Bridge Audit Alerts ({healthFlags.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {healthFlags.map((flag) => (
                <Badge
                  key={flag.id}
                  variant={flag.severity === "critical" ? "destructive" : "outline"}
                  className="text-[11px] font-normal"
                >
                  {flag.message}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <Tabs defaultValue="matrix" className="space-y-4">
          <TabsList>
            <TabsTrigger value="matrix">Symbol Group Matrix ({rows.length})</TabsTrigger>
            <TabsTrigger value="simulator">
              <Calculator className="me-1.5 h-3.5 w-3.5" /> Cost &amp; Margin Simulator
            </TabsTrigger>
            <TabsTrigger value="history">
              <History className="me-1.5 h-3.5 w-3.5" /> Bridge Targets &amp; Versions ({opsState.versionHistory.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: SYMBOL GROUP MATRIX */}
          <TabsContent value="matrix">
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">Symbol Group Execution Matrix</CardTitle>
                    <CardDescription className="text-xs">
                      Adjustments persist immediately and stage for atomic diff-reviewed rollout across MT5, cTrader, and TradeLocker.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter symbol or group…"
                      className="h-8 w-44 text-xs"
                    />
                    <Select value={assetFilter} onValueChange={setAssetFilter}>
                      <SelectTrigger className="h-8 w-32 text-xs">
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
                    <Select value={modeFilter} onValueChange={setModeFilter}>
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue placeholder="Mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Modes</SelectItem>
                        <SelectItem value="active">Active Only</SelectItem>
                        <SelectItem value="close_only">Close-Only</SelectItem>
                        <SelectItem value="halted">Halted</SelectItem>
                        <SelectItem value="pending_sync">Pending Sync</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Zap className="h-3.5 w-3.5" /> Quick dealing-desk presets:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleApplyPreset("news")}>
                        High-Impact News (±5m)
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleApplyPreset("weekend")}>
                        Weekend Close-Only
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => handleApplyPreset("active")}>
                        Restore All Active
                      </Button>
                    </div>
                  </div>
                )}
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 text-start">Symbol Group</th>
                        <th className="px-2 py-2.5 text-start">Mode</th>
                        <th className="px-2 py-2.5 text-start">Spread</th>
                        <th className="px-2 py-2.5 text-start">Comm</th>
                        <th className="px-2 py-2.5 text-start">All-In/Lot</th>
                        <th className="px-2 py-2.5 text-start">Eval / Funded Lev</th>
                        <th className="px-2 py-2.5 text-start">Ticket / Open</th>
                        <th className="px-2 py-2.5 text-start">Swap-Free</th>
                        <th className="px-2 py-2.5 text-start">Wknd</th>
                        <th className="px-2 py-2.5 text-start">News</th>
                        <th className="px-3 py-2.5 text-end">Bridge / Specs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filtered.map((row) => {
                        const meta = getEffectiveDeepMeta(row, opsState.deepMetaById);
                        const cost = computeAllInCostPerLot(row, meta);
                        return (
                          <tr key={row.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-foreground">{row.group}</span>
                                <Badge variant="outline" className="text-[10px]">
                                  {row.assetClass}
                                </Badge>
                              </div>
                              <p className="mt-0.5 max-w-[190px] truncate text-[11px] text-muted-foreground">
                                {row.instruments}
                              </p>
                            </td>
                            <td className="px-2 py-3">
                              <Select
                                disabled={!canWrite}
                                value={row.tradingStatus}
                                onValueChange={(v) =>
                                  updateRow(row.id, { tradingStatus: v as TradingMode })
                                }
                              >
                                <SelectTrigger className="h-7 w-[104px] text-[11px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="active">Active</SelectItem>
                                  <SelectItem value="close_only">Close-Only</SelectItem>
                                  <SelectItem value="halted">Halted</SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-2 py-3">
                              <Input
                                disabled={!canWrite}
                                type="number"
                                step="0.1"
                                min="0"
                                value={row.spreadMarkupPips}
                                onChange={(e) =>
                                  updateRow(row.id, {
                                    spreadMarkupPips: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="h-7 w-16 font-mono text-xs tabular-nums"
                                aria-label={`${row.group} spread markup`}
                              />
                            </td>
                            <td className="px-2 py-3">
                              <Input
                                disabled={!canWrite}
                                type="number"
                                step="0.5"
                                min="0"
                                value={row.commissionPerLotUsd}
                                onChange={(e) =>
                                  updateRow(row.id, {
                                    commissionPerLotUsd: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="h-7 w-16 font-mono text-xs tabular-nums"
                                aria-label={`${row.group} commission`}
                              />
                            </td>
                            <td className="px-2 py-3">
                              <div className="font-mono font-semibold text-foreground tabular-nums">
                                ${cost.totalCostUsd.toFixed(2)}
                              </div>
                              <div className="text-[10px] text-muted-foreground tabular-nums">
                                {cost.effectivePips} pips
                              </div>
                            </td>
                            <td className="px-2 py-3">
                              <div className="flex items-center gap-1">
                                <Select
                                  disabled={!canWrite}
                                  value={row.leverageEval}
                                  onValueChange={(v) => updateRow(row.id, { leverageEval: v })}
                                >
                                  <SelectTrigger className="h-7 w-[68px] font-mono text-[11px]">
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
                                  disabled={!canWrite}
                                  value={row.leverageFunded}
                                  onValueChange={(v) => updateRow(row.id, { leverageFunded: v })}
                                >
                                  <SelectTrigger className="h-7 w-[68px] font-mono text-[11px]">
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
                            <td className="px-2 py-3">
                              <div className="flex items-center gap-1">
                                <Input
                                  disabled={!canWrite}
                                  type="number"
                                  min="1"
                                  value={row.maxLotCap}
                                  onChange={(e) =>
                                    updateRow(row.id, {
                                      maxLotCap: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                  className="h-7 w-14 font-mono text-xs tabular-nums"
                                  aria-label={`${row.group} max lots`}
                                />
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  / {meta.maxTotalOpenLots}
                                </span>
                              </div>
                            </td>
                            <td className="px-2 py-3">
                              <div className="flex items-center gap-1.5">
                                <Switch
                                  disabled={!canWrite}
                                  checked={row.swapFreeEligible}
                                  onCheckedChange={(v) => updateRow(row.id, { swapFreeEligible: v })}
                                  aria-label={`${row.group} swap free`}
                                />
                                {row.swapFreeEligible && (
                                  <Input
                                    disabled={!canWrite}
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    value={row.swapFreeAdminFeeUsd}
                                    onChange={(e) =>
                                      updateRow(row.id, {
                                        swapFreeAdminFeeUsd: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="h-7 w-14 font-mono text-[11px] tabular-nums"
                                    aria-label={`${row.group} swap free admin fee`}
                                  />
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-3">
                              <Switch
                                disabled={!canWrite}
                                checked={row.weekendHolding}
                                onCheckedChange={(v) => updateRow(row.id, { weekendHolding: v })}
                                aria-label={`${row.group} weekend holding`}
                              />
                            </td>
                            <td className="px-2 py-3">
                              <Select
                                disabled={!canWrite}
                                value={String(row.newsEmbargoMins)}
                                onValueChange={(v) => updateRow(row.id, { newsEmbargoMins: Number(v) })}
                              >
                                <SelectTrigger className="h-7 w-[78px] text-[11px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="0">None</SelectItem>
                                  <SelectItem value="2">±2m</SelectItem>
                                  <SelectItem value="5">±5m</SelectItem>
                                  <SelectItem value="10">±10m</SelectItem>
                                  <SelectItem value="15">±15m</SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-3 py-3 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                {row.bridgeStatus === "synced" ? (
                                  <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400">
                                    Synced
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400">
                                    Pending
                                  </Badge>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => handleOpenDeepSpecs(row)}
                                >
                                  <Wrench className="me-1 h-3 w-3" /> Specs
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: COST & MARGIN IMPACT SIMULATOR */}
          <TabsContent value="simulator">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">All-In Execution Cost &amp; Margin Impact Simulator</CardTitle>
                <CardDescription>
                  Model trader margin usage across Eval vs. Funded leverage, round-turn execution cost, ticket/open cap breaches, and projected monthly firm revenue.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Symbol Group</Label>
                    <Select value={simRow?.id ?? ""} onValueChange={setSimGroupId}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {rows.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.group} ({r.assetClass})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Account Size (USD)</Label>
                    <Select
                      value={String(simAccountSize)}
                      onValueChange={(v) => setSimAccountSize(Number(v))}
                    >
                      <SelectTrigger className="h-9 font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACCOUNT_SIZES.map((sz) => (
                          <SelectItem key={sz} value={String(sz)}>
                            ${sz.toLocaleString()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sim-lots" className="text-xs">
                      Simulated Trade Size (Lots)
                    </Label>
                    <Input
                      id="sim-lots"
                      type="number"
                      step="0.5"
                      min="0.01"
                      value={simLots}
                      onChange={(e) => setSimLots(Math.max(0.01, Number(e.target.value) || 0.01))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sim-vol" className="text-xs">
                      Est. Monthly Volume (Lots)
                    </Label>
                    <Input
                      id="sim-vol"
                      type="number"
                      min="0"
                      value={simMonthlyVolume}
                      onChange={(e) => setSimMonthlyVolume(Math.max(0, Number(e.target.value) || 0))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>

                {simRow && simMeta && simResult && (
                  <>
                    {(simResult.exceedsTicketCap || simResult.exceedsOpenCap) && (
                      <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          {simResult.exceedsTicketCap
                            ? `Order of ${simLots} lots exceeds single-ticket cap (${simRow.maxLotCap} lots). `
                            : ""}
                          {simResult.exceedsOpenCap
                            ? `Order of ${simLots} lots exceeds total open position cap (${simMeta.maxTotalOpenLots} lots).`
                            : ""}
                        </span>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border p-3.5">
                        <p className="text-xs text-muted-foreground">Notional Exposure</p>
                        <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                          ${simResult.notionalUsd.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Contract {simMeta.contractSize.toLocaleString()} @ ${simMeta.referencePriceUsd.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg border p-3.5">
                        <p className="text-xs text-muted-foreground">Eval Margin ({simRow.leverageEval})</p>
                        <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                          ${simResult.evalMarginUsd.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {simResult.evalMarginPct}% of ${simAccountSize.toLocaleString()} equity
                        </p>
                      </div>
                      <div className="rounded-lg border p-3.5">
                        <p className="text-xs text-muted-foreground">Funded Margin ({simRow.leverageFunded})</p>
                        <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                          ${simResult.fundedMarginUsd.toLocaleString()}
                        </p>
                        <p
                          className={`text-[11px] ${
                            simResult.fundedMarginPct > 50 ? "text-destructive" : "text-muted-foreground"
                          }`}
                        >
                          {simResult.fundedMarginPct}% of equity
                        </p>
                      </div>
                      <div className="rounded-lg border p-3.5">
                        <p className="text-xs text-muted-foreground">Est. Monthly Markup Revenue</p>
                        <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          ${simResult.estMonthlyMarkupRevenueUsd.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          ${simResult.roundTurnCostUsd.toLocaleString()} round-turn on {simLots} lots
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: BRIDGE TARGETS & VERSION HISTORY */}
          <TabsContent value="history" className="space-y-5">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Live Bridge Sync Targets</CardTitle>
                  <CardDescription>
                    Real-time health of MT5, cTrader, TradeLocker, and DXTrade servers receiving spec updates.
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={() => navigate("server-catalog")}>
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" /> Open Server Catalog
                </Button>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {bridgeServers.map((srv) => (
                  <div key={srv.id} className="flex items-center justify-between rounded-lg border p-3.5 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Server className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="font-semibold text-sm">{srv.name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {srv.platform}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        {srv.region} · {srv.accounts}/{srv.maxAccounts} accounts · {srv.latencyMs}ms latency
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        srv.status === "online"
                          ? "success"
                          : srv.status === "degraded"
                          ? "warning"
                          : "danger"
                      }
                    >
                      {srv.status}
                    </StatusBadge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Specification Version History &amp; Rollback</CardTitle>
                <CardDescription>
                  Immutable log of synced spec releases. Stage a prior version to inspect diffs and roll back cleanly.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y rounded-lg border p-0">
                {opsState.versionHistory.map((snap) => (
                  <div
                    key={`${snap.version}-${snap.syncedAt}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {snap.version}
                        </Badge>
                        <span className="font-semibold">{snap.syncedBy}</span>
                        <span className="text-muted-foreground">
                          {new Date(snap.syncedAt).toLocaleString()}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {snap.changedCount} change(s)
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {snap.targetBridgesOnline} online
                          {snap.targetBridgesDegraded > 0 ? ` / ${snap.targetBridgesDegraded} degraded` : ""}
                        </span>
                      </div>
                      <p className="text-muted-foreground">{snap.releaseNote}</p>
                    </div>
                    {snap.rows.length > 0 && snap.version !== lastSyncedVersion && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canWrite}
                        onClick={() => handleStageRollback(snap)}
                      >
                        <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Stage Rollback
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* DEEP EXECUTION & PLATFORM ALIAS DIALOG */}
      <Dialog
        open={Boolean(deepTargetRow && deepDraft)}
        onOpenChange={(open) => {
          if (!open) {
            setDeepRowId(null);
            setDeepDraft(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Deep Execution &amp; Platform Alias Specs · {deepTargetRow?.group}</DialogTitle>
            <DialogDescription>
              Configure lot step granularity, stop/freeze distance, swap rates, trading hours, and cross-platform symbol suffixes.
            </DialogDescription>
          </DialogHeader>
          {deepDraft && deepTargetRow && (
            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="dm-minlot">Min Lot</Label>
                <Input
                  id="dm-minlot"
                  type="number"
                  step="0.01"
                  disabled={!canWrite}
                  value={deepDraft.minLot}
                  onChange={(e) => setDeepDraft({ ...deepDraft, minLot: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-lotstep">Lot Step</Label>
                <Input
                  id="dm-lotstep"
                  type="number"
                  step="0.01"
                  disabled={!canWrite}
                  value={deepDraft.lotStep}
                  onChange={(e) => setDeepDraft({ ...deepDraft, lotStep: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-opencap">Max Total Open Lots</Label>
                <Input
                  id="dm-opencap"
                  type="number"
                  disabled={!canWrite}
                  value={deepDraft.maxTotalOpenLots}
                  onChange={(e) => setDeepDraft({ ...deepDraft, maxTotalOpenLots: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-stop">Stop Level (pts)</Label>
                <Input
                  id="dm-stop"
                  type="number"
                  disabled={!canWrite}
                  value={deepDraft.stopLevelPts}
                  onChange={(e) => setDeepDraft({ ...deepDraft, stopLevelPts: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-freeze">Freeze Level (pts)</Label>
                <Input
                  id="dm-freeze"
                  type="number"
                  disabled={!canWrite}
                  value={deepDraft.freezeLevelPts}
                  onChange={(e) => setDeepDraft({ ...deepDraft, freezeLevelPts: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-slip">Max Slippage (pips)</Label>
                <Input
                  id="dm-slip"
                  type="number"
                  step="0.1"
                  disabled={!canWrite}
                  value={deepDraft.maxSlippagePips}
                  onChange={(e) => setDeepDraft({ ...deepDraft, maxSlippagePips: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-swapl">Swap Long (pts)</Label>
                <Input
                  id="dm-swapl"
                  type="number"
                  step="0.1"
                  disabled={!canWrite}
                  value={deepDraft.swapLongPts}
                  onChange={(e) => setDeepDraft({ ...deepDraft, swapLongPts: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-swaps">Swap Short (pts)</Label>
                <Input
                  id="dm-swaps"
                  type="number"
                  step="0.1"
                  disabled={!canWrite}
                  value={deepDraft.swapShortPts}
                  onChange={(e) => setDeepDraft({ ...deepDraft, swapShortPts: Number(e.target.value) })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label>Triple Swap Day</Label>
                <Select
                  disabled={!canWrite}
                  value={deepDraft.tripleSwapDay}
                  onValueChange={(v) =>
                    setDeepDraft({ ...deepDraft, tripleSwapDay: v as "Wednesday" | "Friday" })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Wednesday">Wednesday</SelectItem>
                    <SelectItem value="Friday">Friday</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-mt5">MT5 Suffix</Label>
                <Input
                  id="dm-mt5"
                  disabled={!canWrite}
                  value={deepDraft.mt5Suffix}
                  onChange={(e) => setDeepDraft({ ...deepDraft, mt5Suffix: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-ct">cTrader Alias</Label>
                <Input
                  id="dm-ct"
                  disabled={!canWrite}
                  value={deepDraft.ctraderAlias}
                  onChange={(e) => setDeepDraft({ ...deepDraft, ctraderAlias: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-tl">TradeLocker Alias</Label>
                <Input
                  id="dm-tl"
                  disabled={!canWrite}
                  value={deepDraft.tradelockerAlias}
                  onChange={(e) => setDeepDraft({ ...deepDraft, tradelockerAlias: e.target.value })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="dm-sched">Session Schedule</Label>
                <Input
                  id="dm-sched"
                  disabled={!canWrite}
                  value={deepDraft.sessionSchedule}
                  onChange={(e) => setDeepDraft({ ...deepDraft, sessionSchedule: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dm-roll">Rollover Window</Label>
                <Input
                  id="dm-roll"
                  disabled={!canWrite}
                  value={deepDraft.rolloverWindowUtc}
                  onChange={(e) => setDeepDraft({ ...deepDraft, rolloverWindowUtc: e.target.value })}
                  className="font-mono"
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex flex-wrap justify-between gap-2 sm:justify-between">
            <div>
              {deepTargetRow && !INITIAL_SPEC_IDS.has(deepTargetRow.id) && canWrite && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => handleDeleteCustomGroup(deepTargetRow.id, deepTargetRow.group)}
                >
                  <Trash2 className="me-1.5 h-3.5 w-3.5" /> Delete Group
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setDeepRowId(null);
                  setDeepDraft(null);
                }}
              >
                Cancel
              </Button>
              <Button disabled={!canWrite} onClick={handleSaveDeepSpecs}>
                Save &amp; Stage
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PRE-PUSH BRIDGE DIFF & RELEASE DIALOG */}
      <Dialog open={pushOpen} onOpenChange={setPushOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Review &amp; Push Bridge Specification ({nextVersion})</DialogTitle>
            <DialogDescription>
              Inspect staged diffs before atomic rollout to active MT5, cTrader, TradeLocker, and DXTrade servers.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-3">
              <span className="font-semibold">Bridge targets:</span>
              {bridgeTargets.map((b) => (
                <Badge
                  key={b.id}
                  variant={b.status === "online" ? "secondary" : "destructive"}
                  className="text-[10px]"
                >
                  {b.name} ({b.status})
                </Badge>
              ))}
            </div>

            <div className="max-h-52 overflow-y-auto rounded-lg border">
              {specDiffs.length === 0 ? (
                <p className="p-4 text-center text-muted-foreground">
                  No field diffs vs {lastSyncedVersion}. Force resync will rebroadcast current active matrix.
                </p>
              ) : (
                <table className="w-full text-start">
                  <thead className="bg-muted/50 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="p-2">Group</th>
                      <th className="p-2">Field</th>
                      <th className="p-2">Change</th>
                      <th className="p-2">Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {specDiffs.map((d, idx) => (
                      <tr key={`${d.groupId}-${d.field}-${idx}`}>
                        <td className="p-2 font-medium">{d.groupName}</td>
                        <td className="p-2 text-muted-foreground">{d.field}</td>
                        <td className="p-2 font-mono">
                          {d.before} → <strong>{d.after}</strong>
                        </td>
                        <td className="p-2">
                          <Badge
                            variant={
                              d.severity === "critical"
                                ? "destructive"
                                : d.severity === "warning"
                                ? "secondary"
                                : "outline"
                            }
                            className="text-[10px]"
                          >
                            {d.severity}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="push-note">Release Note / Ticket Ref (min 8 chars) *</Label>
              <Textarea
                id="push-note"
                rows={2}
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
                placeholder="e.g. CHG-2026-088: Pre-FOMC spread & embargo tightening"
              />
            </div>

            {hasCriticalDiff && (
              <div className="space-y-1.5 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <Label htmlFor="push-confirm" className="text-destructive">
                  Critical changes detected — type{" "}
                  <code className="font-mono font-bold">PUSH {nextVersion.toUpperCase()}</code> to confirm
                </Label>
                <Input
                  id="push-confirm"
                  value={typedPushConfirm}
                  onChange={(e) => setTypedPushConfirm(e.target.value)}
                  placeholder={`PUSH ${nextVersion.toUpperCase()}`}
                  className="font-mono text-xs"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPushOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!canWrite || syncing} onClick={handleConfirmPushToBridges}>
              <RefreshCw className={`me-1.5 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Pushing…" : `Push ${nextVersion} Live`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADD SYMBOL GROUP DIALOG */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Symbol Group Specification</DialogTitle>
            <DialogDescription>
              Create a new bridge symbol group with spread, commission, leverage, lot cap, and news embargo defaults.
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
                  onValueChange={(v) => setDraftAssetClass(v as AssetClass)}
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
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Eval Leverage</Label>
                <Select value={draftLevEval} onValueChange={setDraftLevEval}>
                  <SelectTrigger className="h-9 font-mono text-xs">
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
              <div className="space-y-1">
                <Label className="text-xs">Funded Leverage</Label>
                <Select value={draftLevFunded} onValueChange={setDraftLevFunded}>
                  <SelectTrigger className="h-9 font-mono text-xs">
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
            <Button disabled={!canWrite} onClick={handleAddGroup}>Stage Symbol Group</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
