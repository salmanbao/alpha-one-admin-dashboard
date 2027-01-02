"use client";

/**
 * Bynix Battles Studio — Prop Firm Admin Console (Upgraded)
 *
 * Full RBAC-enforced competitive trading governance across:
 *   1. Granular 7 Sub-Modules & Platform Enablement Requests
 *   2. 4-Tier Scheduled Tournament Ladder, Overlay-Aware Launcher & Live Roster
 *   3. Peer-to-Peer / Squad Arena Config + Live Escrow Rooms Monitor
 *   4. Host-a-Battle Policy, Referrals & KYC-Gated Battle Wallet Withdrawals
 *   5. All 5 Anti-Abuse Rules + Audited Integrity Flag Adjudication Desk
 */

import * as React from "react";
import {
  ALL_BATTLE_SUB_MODULE_IDS,
  ARENA_DURATION_CATALOG,
  ARENA_MODE_CATALOG,
  BATTLE_MARKET_QUOTES,
  BATTLE_SUB_MODULE_CATALOG,
  TOURNAMENT_TIER_CATALOG,
  advanceWithdrawalStatus,
  launchScheduledTournament,
  resolveIntegrityFlag,
  setBattleWalletKycVerified,
  submitFirmBattlesRequest,
  updateFirmBattlesConfig,
  type ArenaDurationId,
  type ArenaModeId,
  type BattleSubModuleId,
  type BattlesRequestType,
  type ScheduledTournament,
  type TournamentTierId,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  Download,
  Layers,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePropBattlesSuite } from "@/lib/platform/battle-arena-hook";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  INTEGRITY_REASON_PRESETS,
  buildBattlesOperationsCsvRows,
  computeArenaRoomEconomics,
  computeBattlesSuiteEconomics,
  computeTournamentOverlayEconomics,
  evaluateWithdrawalComplianceGate,
  validateIntegrityNote,
  validateTournamentLauncher,
} from "@/modules/battle-arena/battle-arena-logic";
import {
  recordFlagAdjudicationNote,
  toggleTournamentHold,
  useBattleArenaOpsState,
} from "@/modules/battle-arena/battle-arena-ops-store";

export function PropBattleArenaPage() {
  const { runtime, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? user?.email ?? "Prop Firm Admin";
  const fmt = (v: number) => formatCurrency(v, currency);

  const canManage = hasPermission(user, "battle_arena.manage");
  const canModerate = hasPermission(user, "battle_arena.moderate") || canManage;

  const { state, globalPolicy, tenantConfig, effectivePolicy } =
    usePropBattlesSuite(tenantId, tenantName);
  const ops = useBattleArenaOpsState();

  const firmTournaments = React.useMemo(
    () => state.tournaments.filter((t) => t.tenantId === tenantId),
    [state.tournaments, tenantId],
  );
  const firmArenaRooms = React.useMemo(
    () => state.arenaRooms.filter((r) => r.tenantId === tenantId),
    [state.arenaRooms, tenantId],
  );
  const firmRequests = React.useMemo(
    () => state.requests.filter((r) => r.tenantId === tenantId),
    [state.requests, tenantId],
  );
  const firmFlags = React.useMemo(
    () => state.integrityFlags.filter((f) => f.tenantId === tenantId),
    [state.integrityFlags, tenantId],
  );

  const openFlagsCount = firmFlags.filter((f) => f.status === "open").length;

  const econ = React.useMemo(
    () =>
      computeBattlesSuiteEconomics({
        tournaments: firmTournaments,
        arenaRooms: firmArenaRooms,
        wallet: state.wallet,
        platformRevSharePct: tenantConfig.platformRevSharePct,
        withdrawalKycThresholdUsd: tenantConfig.withdrawalKycThresholdUsd,
      }),
    [
      firmTournaments,
      firmArenaRooms,
      state.wallet,
      tenantConfig.platformRevSharePct,
      tenantConfig.withdrawalKycThresholdUsd,
    ],
  );

  const provisionedCount = React.useMemo(
    () =>
      ALL_BATTLE_SUB_MODULE_IDS.filter(
        (id) =>
          tenantConfig.moduleProvisioned &&
          tenantConfig.provisionedSubModules[id],
      ).length,
    [tenantConfig],
  );
  const liveForTradersCount = React.useMemo(
    () =>
      ALL_BATTLE_SUB_MODULE_IDS.filter((id) => effectivePolicy.subModules[id])
        .length,
    [effectivePolicy],
  );

  // Request Unlock Dialog state
  const [requestDialog, setRequestDialog] = React.useState<{
    requestType: BattlesRequestType;
    subModuleId?: BattleSubModuleId;
    title: string;
  } | null>(null);
  const [requestJustification, setRequestJustification] = React.useState("");
  const [requestValue, setRequestValue] = React.useState(500);

  // Tournament Inspector Dialog
  const [inspectTournament, setInspectTournament] =
    React.useState<ScheduledTournament | null>(null);

  // Integrity Adjudication Dialog
  const [adjudicateDialog, setAdjudicateDialog] = React.useState<{
    flagId: string;
    traderHandle: string;
    resolution: "cleared" | "disqualified";
    note: string;
    error: string | null;
  } | null>(null);

  // Filters
  const [withdrawalFilter, setWithdrawalFilter] = React.useState<
    "all" | "pending" | "approved" | "paid"
  >("all");
  const [flagSearch, setFlagSearch] = React.useState("");
  const [flagFilter, setFlagFilter] = React.useState<
    "all" | "open" | "cleared" | "disqualified"
  >("all");

  // Launch Tournament form state
  const [newTitle, setNewTitle] = React.useState(
    "London Gold (XAUUSD) Flash Sprint",
  );
  const [newSubtitle, setNewSubtitle] = React.useState(
    "2-Hour single-instrument Gold showdown with synchronized $10,000 battle demo accounts.",
  );
  const [newTier, setNewTier] = React.useState<TournamentTierId>("sprint");
  const [newMarketScope, setNewMarketScope] = React.useState<string>("XAUUSD");
  const [newEntryFee, setNewEntryFee] = React.useState(15);
  const [newPrizePool, setNewPrizePool] = React.useState(2500);
  const [newCapacity, setNewCapacity] = React.useState(200);
  const [newDuration, setNewDuration] = React.useState("2 Hours");
  const [newDailyDd, setNewDailyDd] = React.useState(4);
  const [newOverallDd, setNewOverallDd] = React.useState(6);
  const [newScheduledStart, setNewScheduledStart] =
    React.useState("Today 14:00 UTC");
  const [newStatus, setNewStatus] = React.useState<"live" | "coming_soon">(
    "live",
  );

  const effectiveLaunchEntry = newTier === "rookie_cup" ? 0 : newEntryFee;
  const launcherPreview = React.useMemo(
    () =>
      computeTournamentOverlayEconomics({
        entryFeeUsd: effectiveLaunchEntry,
        prizePoolUsd: newPrizePool,
        participantsCount: Math.round(newCapacity * 0.5),
        maxCapacity: newCapacity,
      }),
    [effectiveLaunchEntry, newPrizePool, newCapacity],
  );
  const launcherErrors = React.useMemo(
    () =>
      validateTournamentLauncher({
        title: newTitle,
        entryFeeUsd: effectiveLaunchEntry,
        maxEntryCapUsd: effectivePolicy.maxEntryFeeUsd,
        prizePoolUsd: newPrizePool,
        capacity: newCapacity,
        maxCapacityCap: tenantConfig.maxCustomCapacityCap,
        dailyDdPct: newDailyDd,
        overallDdPct: newOverallDd,
      }),
    [
      newTitle,
      effectiveLaunchEntry,
      effectivePolicy.maxEntryFeeUsd,
      newPrizePool,
      newCapacity,
      tenantConfig.maxCustomCapacityCap,
      newDailyDd,
      newOverallDd,
    ],
  );

  const visibleWithdrawals = React.useMemo(() => {
    const all = state.wallet.transactions.filter(
      (tx) => tx.type === "withdrawal",
    );
    if (withdrawalFilter === "all") return all;
    return all.filter((tx) => tx.status === withdrawalFilter);
  }, [state.wallet.transactions, withdrawalFilter]);

  const visibleFlags = React.useMemo(() => {
    const q = flagSearch.trim().toLowerCase();
    return firmFlags.filter((f) => {
      if (flagFilter !== "all" && f.status !== flagFilter) return false;
      if (!q) return true;
      return (
        f.traderHandle.toLowerCase().includes(q) ||
        f.accountCode.toLowerCase().includes(q) ||
        f.battleTitle.toLowerCase().includes(q) ||
        f.evidenceSummary.toLowerCase().includes(q)
      );
    });
  }, [firmFlags, flagFilter, flagSearch]);

  /* ---------------- Handlers ---------------- */

  const handleToggleFirmMaster = (nextOn: boolean) => {
    if (!canManage || !tenantConfig.moduleProvisioned) return;
    updateFirmBattlesConfig(tenantId, tenantName, {
      firmEnabledForTraders: nextOn,
    });
    recordAudit({
      actor,
      action: nextOn ? "firm_battles.enabled" : "firm_battles.paused",
      target: tenantId,
      severity: nextOn ? "info" : "warning",
      module: "battle-arena",
      detail: `${nextOn ? "Opened" : "Paused"} Bynix Battles for ${tenantName} traders.`,
    });
    toast({
      title: nextOn
        ? "Bynix Battles live for traders"
        : "Bynix Battles paused for traders",
      description: nextOn
        ? "Enabled sub-modules are now visible in the Trader Portal."
        : "Traders see a paused notice until re-enabled.",
    });
  };

  const handleToggleFirmSubModule = (
    subId: BattleSubModuleId,
    nextOn: boolean,
  ) => {
    if (!canManage || !tenantConfig.provisionedSubModules[subId]) return;
    updateFirmBattlesConfig(tenantId, tenantName, {
      firmEnabledSubModules: {
        ...tenantConfig.firmEnabledSubModules,
        [subId]: nextOn,
      },
    });
    const meta = BATTLE_SUB_MODULE_CATALOG.find((m) => m.id === subId);
    recordAudit({
      actor,
      action: "firm_battles.submodule_toggled",
      target: `${tenantId}:${subId}`,
      severity: "info",
      module: "battle-arena",
      detail: `${nextOn ? "Enabled" : "Disabled"} ${meta?.name ?? subId} for traders.`,
    });
    toast({
      title: `${meta?.shortName ?? subId} ${nextOn ? "enabled" : "disabled"}`,
      description: "Trader Portal navigation and views updated immediately.",
    });
  };

  const handleSubmitRequest = () => {
    if (!canManage || !requestDialog || !requestJustification.trim()) return;
    submitFirmBattlesRequest({
      tenantId,
      tenantName,
      requestedBy: actor,
      requestType: requestDialog.requestType,
      subModuleId: requestDialog.subModuleId,
      requestedValue:
        requestDialog.requestType === "raise_entry_cap" ||
        requestDialog.requestType === "raise_capacity_cap"
          ? requestValue
          : undefined,
      justification: requestJustification,
    });
    recordAudit({
      actor,
      action: "firm_battles.access_request_submitted",
      target: `${tenantId}:${requestDialog.subModuleId ?? requestDialog.requestType}`,
      severity: "info",
      module: "battle-arena",
      detail: `Submitted Platform Super Admin request: ${requestDialog.title}.`,
    });
    toast({
      title: "Request sent to Platform Super Admin",
      description:
        "Once approved in Platform Admin, this capability unlocks automatically.",
    });
    setRequestDialog(null);
    setRequestJustification("");
  };

  const handleToggleTier = (tier: TournamentTierId, nextOn: boolean) => {
    if (!canManage) return;
    updateFirmBattlesConfig(tenantId, tenantName, {
      enabledTiers: { ...tenantConfig.enabledTiers, [tier]: nextOn },
    });
    toast({
      title: "Tournament tier updated",
      description: `${TOURNAMENT_TIER_CATALOG.find((t) => t.id === tier)?.label} ${nextOn ? "enabled" : "hidden"} in Trader Lobby.`,
    });
  };

  const handleToggleArenaMode = (mode: ArenaModeId, nextOn: boolean) => {
    if (!canManage) return;
    updateFirmBattlesConfig(tenantId, tenantName, {
      enabledArenaModes: { ...tenantConfig.enabledArenaModes, [mode]: nextOn },
    });
    toast({
      title: "Arena mode updated",
      description: `${ARENA_MODE_CATALOG.find((m) => m.id === mode)?.label} ${nextOn ? "enabled" : "disabled"}.`,
    });
  };

  const handleToggleArenaDuration = (dur: ArenaDurationId) => {
    if (!canManage) return;
    const exists = tenantConfig.enabledArenaDurations.includes(dur);
    const next = exists
      ? tenantConfig.enabledArenaDurations.filter((d) => d !== dur)
      : [...tenantConfig.enabledArenaDurations, dur];
    if (next.length === 0) return;
    updateFirmBattlesConfig(tenantId, tenantName, {
      enabledArenaDurations: next,
    });
  };

  const handleLaunchTournament = () => {
    if (!canManage) return;
    if (launcherErrors.length > 0) {
      toast({
        title: "Cannot publish tournament",
        description: launcherErrors[0],
        variant: "destructive",
      });
      return;
    }
    const created = launchScheduledTournament({
      tenantId,
      title: newTitle,
      subtitle: newSubtitle,
      tier: newTier,
      status: newStatus,
      entryFeeUsd: effectiveLaunchEntry,
      prizePoolUsd: Math.max(100, newPrizePool),
      startingBalanceUsd: tenantConfig.defaultStartingBalanceUsd,
      maxDrawdownPct: Math.max(2, newOverallDd),
      maxDailyDrawdownPct: Math.max(1, Math.min(newOverallDd, newDailyDd)),
      maxOverallDrawdownPct: Math.max(2, newOverallDd),
      leverage: tenantConfig.defaultLeverage,
      minTradesRequired: tenantConfig.antiAbuse.minTradesRequired,
      scheduledStartLabel: newStatus === "live" ? "Live Now" : newScheduledStart,
      allowedSymbols: newMarketScope === "ALL" ? "ALL" : [newMarketScope],
      durationLabel: newDuration,
      maxCapacity: Math.min(
        tenantConfig.maxCustomCapacityCap,
        Math.max(10, newCapacity),
      ),
      seasonPointsMultiplier:
        newTier === "monthly_championship"
          ? tenantConfig.championshipPointsMultiplier
          : 1,
    });
    recordAudit({
      actor,
      action: "firm_battles.tournament_published",
      target: created.id,
      severity: "info",
      module: "battle-arena",
      detail: `Published scheduled tournament "${created.title}" (${created.tier}).`,
    });
    toast({
      title: "Tournament published to Trader Lobby",
      description: `"${created.title}" is now live for ${tenantName} traders.`,
    });
  };

  const handleConfirmAdjudication = () => {
    if (!adjudicateDialog || !canModerate) return;
    const err = validateIntegrityNote(adjudicateDialog.note);
    if (err) {
      setAdjudicateDialog({ ...adjudicateDialog, error: err });
      return;
    }
    resolveIntegrityFlag(adjudicateDialog.flagId, adjudicateDialog.resolution);
    recordFlagAdjudicationNote(
      adjudicateDialog.flagId,
      adjudicateDialog.resolution,
      adjudicateDialog.note,
      actor,
    );
    toast({
      title:
        adjudicateDialog.resolution === "disqualified"
          ? "Account disqualified"
          : "Flag cleared",
      description: `Case ${adjudicateDialog.flagId} adjudicated with compliance note.`,
    });
    setAdjudicateDialog(null);
  };

  const handleExportCsv = () => {
    const rows = buildBattlesOperationsCsvRows(
      firmTournaments,
      firmArenaRooms,
      tenantConfig.platformRevSharePct,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`battle-arena-ops-${stamp}.csv`, rows);
  };

  return (
    <Page>
      <PageHeader
        title="Bynix Battles — Firm Studio & Sub-Module Controls"
        description="Govern sub-modules, tournament overlays, Arena escrow rake, KYC-gated wallet payouts, and all 5 fair-play anti-abuse rules."
        icon={Swords}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export Ops CSV
            </Button>
            {!tenantConfig.moduleProvisioned ? (
              <Button
                size="sm"
                disabled={!canManage}
                onClick={() =>
                  setRequestDialog({
                    requestType: "enable_module",
                    title: "Request Bynix Battles Module Provisioning",
                  })
                }
              >
                <Send className="me-1.5 h-3.5 w-3.5" />
                Request Module
              </Button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Trader Visibility
                </span>
                <Switch
                  disabled={!canManage || !globalPolicy.globalBattlesEnabled}
                  checked={tenantConfig.firmEnabledForTraders}
                  onCheckedChange={handleToggleFirmMaster}
                  aria-label="Enable Bynix Battles for traders"
                />
                <span className="text-xs font-semibold text-foreground">
                  {effectivePolicy.moduleEnabled ? "Live" : "Paused"}
                </span>
              </div>
            )}
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canManage && !canModerate && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: configuring Battles requires{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                battle_arena.manage
              </code>
              ; moderating flags and withdrawals requires{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                battle_arena.moderate
              </code>
              .
            </CardContent>
          </Card>
        )}

        {!globalPolicy.globalBattlesEnabled && (
          <div className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-foreground">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            Bynix Battles is currently paused globally by Platform Super Admin.
          </div>
        )}

        {!tenantConfig.moduleProvisioned && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Bynix Battles is not yet provisioned for {tenantName}
                </p>
                <p className="text-xs text-muted-foreground">
                  Submit a provisioning request to Platform Super Admin to unlock tournaments, PvP Arena, and the integrated Battle Web Terminal.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              disabled={!canManage}
              onClick={() =>
                setRequestDialog({
                  requestType: "enable_module",
                  title: "Request Bynix Battles Module Provisioning",
                })
              }
            >
              Request Provisioning
            </Button>
          </div>
        )}

        {/* Upgraded 4-Card KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Sub-Modules Live"
            value={`${liveForTradersCount} / ${provisionedCount}`}
            deltaLabel={`${provisionedCount} of 7 provisioned by Platform`}
            icon={Layers}
          />
          <MetricCard
            label="Tournament Overlay"
            value={fmt(econ.totalOverlayDeficitUsd)}
            deltaLabel={`${econ.liveTournamentsCount} live · ${fmt(econ.totalTournamentEntryRevUsd)} entry rev`}
            icon={Trophy}
            tone={econ.totalOverlayDeficitUsd > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Arena Escrow & Rake"
            value={fmt(econ.activeEscrowPotUsd)}
            deltaLabel={`${firmArenaRooms.length} rooms · est. ${fmt(econ.projectedArenaFirmRakeUsd)} net rake`}
            icon={Swords}
            tone="info"
          />
          <MetricCard
            label="Fair-Play & Payouts"
            value={`${openFlagsCount} flags · ${econ.pendingWithdrawalsCount} pend`}
            deltaLabel={`${econ.kycBlockedWithdrawalsCount} KYC-blocked withdrawal(s)`}
            icon={ShieldAlert}
            tone={
              openFlagsCount > 0 || econ.kycBlockedWithdrawalsCount > 0
                ? "warning"
                : "positive"
            }
          />
        </div>

        <Tabs defaultValue="submodules" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 lg:inline-grid lg:w-auto lg:grid-cols-5">
            <TabsTrigger value="submodules">
              Sub-Modules ({liveForTradersCount}/7)
            </TabsTrigger>
            <TabsTrigger value="tournaments">
              Tournaments ({firmTournaments.length})
            </TabsTrigger>
            <TabsTrigger value="arena">
              Arena & Escrow ({firmArenaRooms.length})
            </TabsTrigger>
            <TabsTrigger value="creator_wallet">
              Host & Wallet ({econ.pendingWithdrawalsCount})
            </TabsTrigger>
            <TabsTrigger value="integrity">
              Fair-Play ({openFlagsCount})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: SUB-MODULES & PLATFORM ACCESS REQUESTS */}
          <TabsContent value="submodules" className="space-y-4">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Granular Sub-Module Controls for Traders
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Toggle any Platform-provisioned sub-module ON or OFF for your traders. Locked sub-modules can be requested from Platform Super Admin.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canManage}
                    onClick={() =>
                      setRequestDialog({
                        requestType: "raise_entry_cap",
                        title: "Request Higher Max Entry Fee Cap",
                      })
                    }
                  >
                    Request Higher Cap
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {BATTLE_SUB_MODULE_CATALOG.map((meta) => {
                  const provisioned =
                    tenantConfig.moduleProvisioned &&
                    tenantConfig.provisionedSubModules[meta.id];
                  const firmEnabled =
                    provisioned && tenantConfig.firmEnabledSubModules[meta.id];
                  const pendingReq = firmRequests.some(
                    (r) =>
                      r.status === "pending" &&
                      r.requestType === "enable_sub_module" &&
                      r.subModuleId === meta.id,
                  );
                  return (
                    <div
                      key={meta.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {meta.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            · {meta.category}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {meta.description}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Trader View: {meta.traderSurface}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        {provisioned ? (
                          <>
                            <span
                              className={`text-xs font-medium ${
                                firmEnabled && effectivePolicy.moduleEnabled
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {firmEnabled && effectivePolicy.moduleEnabled
                                ? "Visible to Traders"
                                : "Disabled by Firm"}
                            </span>
                            <Switch
                              disabled={!canManage}
                              checked={firmEnabled}
                              onCheckedChange={(v) =>
                                handleToggleFirmSubModule(meta.id, v)
                              }
                              aria-label={`Toggle ${meta.name} for traders`}
                            />
                          </>
                        ) : pendingReq ? (
                          <StatusBadge tone="warning">
                            Unlock Requested
                          </StatusBadge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canManage}
                            onClick={() =>
                              setRequestDialog({
                                requestType: "enable_sub_module",
                                subModuleId: meta.id,
                                title: `Request Unlock: ${meta.name}`,
                              })
                            }
                          >
                            <Lock className="me-1.5 h-3.5 w-3.5" />
                            Request Unlock
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {firmRequests.length > 0 && (
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Your Platform Enablement Requests
                  </h3>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {firmRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="text-xs">
                        <span className="font-semibold text-foreground">
                          {req.subModuleId
                            ? BATTLE_SUB_MODULE_CATALOG.find(
                                (m) => m.id === req.subModuleId,
                              )?.name
                            : req.requestType.replace(/_/g, " ")}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {req.justification}
                        </span>
                      </div>
                      <StatusBadge
                        tone={
                          req.status === "approved"
                            ? "success"
                            : req.status === "pending"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {req.status}
                      </StatusBadge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Trader Dashboard Surface Preview (7 Core Views)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Exact views and routes your traders currently see based on Platform entitlements and your toggles above.
                    </p>
                  </div>
                  <StatusBadge
                    tone={effectivePolicy.moduleEnabled ? "success" : "muted"}
                  >
                    {effectivePolicy.moduleEnabled
                      ? "Trader Portal Active"
                      : "Hidden from Traders"}
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    title: "1. Battles Lobby",
                    route: "/battles",
                    live: effectivePolicy.subModules.scheduled_tournaments,
                  },
                  {
                    title: "2. Trading Arena",
                    route: "/arena",
                    live:
                      effectivePolicy.subModules.pvp_arena_duels ||
                      effectivePolicy.subModules.squad_battles,
                  },
                  {
                    title: "3. Web Terminal",
                    route: "/terminal/:accountId",
                    live: effectivePolicy.subModules.battle_web_terminal,
                  },
                  {
                    title: "4. My Demo Accounts",
                    route: "/battles?tab=accounts",
                    live:
                      effectivePolicy.subModules.scheduled_tournaments ||
                      effectivePolicy.subModules.pvp_arena_duels,
                  },
                  {
                    title: "5. Season Leaders",
                    route: "/battles?tab=leaders",
                    live: effectivePolicy.subModules.elo_season_leagues,
                  },
                  {
                    title: "6. Host a Battle",
                    route: "/battles?tab=host",
                    live: effectivePolicy.subModules.community_host_battles,
                  },
                  {
                    title: "7. Wallet & Referrals",
                    route: "/battles?tab=wallet",
                    live: effectivePolicy.subModules.battle_wallet_referrals,
                  },
                ].map((view) => (
                  <div
                    key={view.title}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {view.title}
                      </p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {view.route}
                      </p>
                    </div>
                    <StatusBadge tone={view.live ? "success" : "muted"}>
                      {view.live ? "Visible" : "Hidden"}
                    </StatusBadge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: 4-TIER TOURNAMENT LADDER, LAUNCHER & LIVE ROSTER */}
          <TabsContent value="tournaments" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    4-Tier Scheduled Tournament Ladder
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Enable or disable individual competition tiers and standardize starting balance, drawdown, and championship points multiplier.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5 pt-4">
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {TOURNAMENT_TIER_CATALOG.map((tier) => (
                      <div
                        key={tier.id}
                        className="flex items-center justify-between gap-4 px-4 py-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {tier.label}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              · {tier.durationHint} · {tier.marketScopeHint}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {tier.description}
                          </p>
                        </div>
                        <Switch
                          disabled={
                            !canManage ||
                            !effectivePolicy.subModules.scheduled_tournaments
                          }
                          checked={tenantConfig.enabledTiers[tier.id]}
                          onCheckedChange={(v) => handleToggleTier(tier.id, v)}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Starting Balance ($)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultStartingBalanceUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultStartingBalanceUsd: Math.max(
                              1000,
                              Number(e.target.value),
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Drawdown (%)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultMaxDrawdownPct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultMaxDrawdownPct: Math.max(
                              2,
                              Math.min(25, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Leverage (1:X)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultLeverage}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultLeverage: Math.max(
                              10,
                              Math.min(200, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">30-Day Points Mult</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.championshipPointsMultiplier}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            championshipPointsMultiplier: Math.max(
                              1,
                              Math.min(5, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Publish New Scheduled Tournament */}
              <Card className="lg:col-span-5">
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Launch Scheduled Tournament
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 pt-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Tournament Title</Label>
                    <Input
                      disabled={!canManage}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Description</Label>
                    <Input
                      disabled={!canManage}
                      value={newSubtitle}
                      onChange={(e) => setNewSubtitle(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tier</Label>
                      <Select
                        disabled={!canManage}
                        value={newTier}
                        onValueChange={(v) => setNewTier(v as TournamentTierId)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TOURNAMENT_TIER_CATALOG.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Market Scope</Label>
                      <Select
                        disabled={!canManage}
                        value={newMarketScope}
                        onValueChange={setNewMarketScope}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">
                            All Markets (Multi-Asset)
                          </SelectItem>
                          {BATTLE_MARKET_QUOTES.map((q) => (
                            <SelectItem key={q.symbol} value={q.symbol}>
                              {q.symbol} Only
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Entry ($)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        disabled={!canManage || newTier === "rookie_cup"}
                        value={effectiveLaunchEntry}
                        onChange={(e) => setNewEntryFee(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Prize Pool ($)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={newPrizePool}
                        onChange={(e) => setNewPrizePool(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Seats</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={newCapacity}
                        onChange={(e) => setNewCapacity(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Daily DD (%)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        min={1}
                        max={20}
                        value={newDailyDd}
                        onChange={(e) => setNewDailyDd(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Overall DD (%)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        min={2}
                        max={30}
                        value={newOverallDd}
                        onChange={(e) => setNewOverallDd(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Start Window</Label>
                      <Input
                        disabled={!canManage}
                        value={newScheduledStart}
                        onChange={(e) => setNewScheduledStart(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Duration Label</Label>
                      <Input
                        disabled={!canManage}
                        value={newDuration}
                        onChange={(e) => setNewDuration(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Initial Status</Label>
                      <Select
                        disabled={!canManage}
                        value={newStatus}
                        onValueChange={(v) =>
                          setNewStatus(v as "live" | "coming_soon")
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="live">Live Immediately</SelectItem>
                          <SelectItem value="coming_soon">
                            Coming Soon (Countdown)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Live Overlay & Break-Even Preview */}
                  <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        Overlay &amp; Break-Even Preview
                      </span>
                      <StatusBadge
                        tone={
                          launcherPreview.isOverlayRisk ? "warning" : "success"
                        }
                      >
                        {launcherPreview.breakEvenEntrants != null
                          ? `Break-even: ${launcherPreview.breakEvenEntrants} seats`
                          : "Free / Sponsored"}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-muted-foreground tabular-nums">
                      At 50% fill ({Math.round(newCapacity * 0.5)} seats):{" "}
                      <strong>{fmt(launcherPreview.grossEntryRevenueUsd)}</strong>{" "}
                      entry rev vs <strong>{fmt(newPrizePool)}</strong> guaranteed pool (
                      {launcherPreview.overlayExposureUsd > 0
                        ? `${fmt(launcherPreview.overlayExposureUsd)} overlay`
                        : `${fmt(Math.abs(launcherPreview.overlayExposureUsd))} surplus`}
                      ).
                    </p>
                  </div>

                  {launcherErrors.length > 0 && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                      {launcherErrors[0]}
                    </div>
                  )}

                  <Button
                    className="w-full"
                    disabled={
                      !canManage ||
                      !effectivePolicy.subModules.scheduled_tournaments ||
                      launcherErrors.length > 0
                    }
                    onClick={handleLaunchTournament}
                  >
                    Publish Tournament to Trader Lobby
                  </Button>
                </CardContent>
              </Card>
            </div>

            {/* Live & Scheduled Tournaments Roster */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Live &amp; Scheduled Tournaments Roster ({firmTournaments.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Monitor seat fill, entry coverage vs guaranteed prize pool overlay, and trigger emergency holds.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5">Tournament &amp; Tier</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Fill Progress</th>
                        <th className="px-4 py-2.5 text-end">Entry Rev vs Pool</th>
                        <th className="px-4 py-2.5">Risk Caps</th>
                        <th className="px-4 py-2.5 text-end">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {firmTournaments.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-8 text-center text-muted-foreground"
                          >
                            No tournaments scheduled for {tenantName}.
                          </td>
                        </tr>
                      ) : (
                        firmTournaments.map((t) => {
                          const tEcon = computeTournamentOverlayEconomics(t);
                          const isHeld = ops.heldTournamentIds.includes(t.id);
                          return (
                            <tr key={t.id} className="hover:bg-muted/20">
                              <td className="px-4 py-2.5">
                                <p className="font-semibold text-foreground">
                                  {t.title}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {t.tier.replace(/_/g, " ")} ·{" "}
                                  {t.entryFeeUsd > 0
                                    ? `${fmt(t.entryFeeUsd)} buy-in`
                                    : "Free"}{" "}
                                  · {t.durationLabel}
                                </p>
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex flex-wrap gap-1">
                                  <StatusBadge
                                    tone={
                                      t.status === "live"
                                        ? "success"
                                        : t.status === "coming_soon"
                                          ? "info"
                                          : "muted"
                                    }
                                  >
                                    {t.status.replace(/_/g, " ")}
                                  </StatusBadge>
                                  {isHeld && (
                                    <StatusBadge tone="danger">
                                      Held
                                    </StatusBadge>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 tabular-nums">
                                <div className="w-32 space-y-1">
                                  <div className="flex justify-between text-[11px]">
                                    <span>
                                      {t.participantsCount} / {t.maxCapacity}
                                    </span>
                                    <span>{tEcon.fillPct}%</span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                    <div
                                      className="h-full bg-primary"
                                      style={{ width: `${tEcon.fillPct}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-end font-mono tabular-nums">
                                <p>
                                  {fmt(tEcon.grossEntryRevenueUsd)} /{" "}
                                  {fmt(t.prizePoolUsd)}
                                </p>
                                <StatusBadge
                                  tone={
                                    tEcon.isOverlayRisk ? "warning" : "success"
                                  }
                                >
                                  {tEcon.overlayExposureUsd > 0
                                    ? `${fmt(tEcon.overlayExposureUsd)} overlay`
                                    : "Covered"}
                                </StatusBadge>
                              </td>
                              <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                                Daily {t.maxDailyDrawdownPct ?? t.maxDrawdownPct}% / Max{" "}
                                {t.maxOverallDrawdownPct ?? t.maxDrawdownPct}%
                              </td>
                              <td className="px-4 py-2.5 text-end">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[11px]"
                                    disabled={!canManage}
                                    onClick={() => {
                                      const held = toggleTournamentHold(
                                        t.id,
                                        t.title,
                                        actor,
                                      );
                                      toast({
                                        title: held
                                          ? `Held "${t.title}"`
                                          : `Resumed "${t.title}"`,
                                      });
                                    }}
                                  >
                                    {isHeld ? (
                                      <>
                                        <PlayCircle className="me-1 h-3 w-3" />
                                        Resume
                                      </>
                                    ) : (
                                      <>
                                        <PauseCircle className="me-1 h-3 w-3" />
                                        Hold
                                      </>
                                    )}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-[11px]"
                                    onClick={() => setInspectTournament(t)}
                                  >
                                    Inspect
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
          </TabsContent>

          {/* TAB 3: ARENA PVP, SQUADS & LIVE ESCROW MONITOR */}
          <TabsContent value="arena" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    Peer-to-Peer &amp; Squad Arena Modes
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Enable on-demand head-to-head duels, multi-player FFA rooms, and 2v2 / 4v4 Squad Clashes.
                  </p>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {ARENA_MODE_CATALOG.map((mode) => {
                    const subAllowed =
                      effectivePolicy.subModules[mode.subModule];
                    return (
                      <div
                        key={mode.id}
                        className="flex items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {mode.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {mode.seats} seats · {mode.payoutStructure}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {!subAllowed && (
                            <span className="text-xs text-muted-foreground">
                              Sub-module off
                            </span>
                          )}
                          <Switch
                            disabled={!canManage || !subAllowed}
                            checked={
                              subAllowed &&
                              tenantConfig.enabledArenaModes[mode.id]
                            }
                            onCheckedChange={(v) =>
                              handleToggleArenaMode(mode.id, v)
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    Match Durations, Stakes &amp; ELO Matchmaking
                  </h2>
                </CardHeader>
                <CardContent className="space-y-5 pt-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Allowed Match Durations</Label>
                    <div className="flex flex-wrap gap-2">
                      {ARENA_DURATION_CATALOG.map((dur) => {
                        const active =
                          tenantConfig.enabledArenaDurations.includes(dur.id);
                        return (
                          <Button
                            key={dur.id}
                            size="sm"
                            disabled={!canManage}
                            variant={active ? "default" : "outline"}
                            onClick={() => handleToggleArenaDuration(dur.id)}
                          >
                            {dur.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Firm Rake % (Cap {tenantConfig.maxRakeCapPct}%)
                      </Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.firmRakePct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            firmRakePct: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Max Entry $ (Cap ${tenantConfig.maxEntryFeeCapUsd})
                      </Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.firmMaxEntryFeeUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            firmMaxEntryFeeUsd: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">ELO Band (± Rating)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.eloMatchmakingBand}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            eloMatchmakingBand: Math.max(
                              50,
                              Math.min(400, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Allow Paid Stakes
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Traders wager from Battle Wallet into instant-settlement escrow.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={tenantConfig.allowPaidArenaStakes}
                        onCheckedChange={(v) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            allowPaidArenaStakes: v,
                          })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Allow Free Practice Duels
                        </p>
                        <p className="text-xs text-muted-foreground">
                          $0 ranked ELO duels with zero wallet entry fee.
                        </p>
                      </div>
                      <Switch
                        disabled={!canManage}
                        checked={tenantConfig.allowFreeArenaPractice}
                        onCheckedChange={(v) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            allowFreeArenaPractice: v,
                          })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Live Arena Rooms & Escrow Monitor */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Live Arena Rooms &amp; Escrow Rake Monitor ({firmArenaRooms.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Track escrow pots, platform rev-share ({tenantConfig.platformRevSharePct}%), net firm rake, and ELO matchmaking spread.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5">Room &amp; Code</th>
                        <th className="px-4 py-2.5">Mode / Status</th>
                        <th className="px-4 py-2.5 text-end">Escrow Pot</th>
                        <th className="px-4 py-2.5 text-end">Rake / Net Firm</th>
                        <th className="px-4 py-2.5 text-center">ELO Spread</th>
                        <th className="px-4 py-2.5">Participants</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {firmArenaRooms.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-8 text-center text-muted-foreground"
                          >
                            No active Arena rooms right now.
                          </td>
                        </tr>
                      ) : (
                        firmArenaRooms.map((room) => {
                          const rEcon = computeArenaRoomEconomics(
                            room,
                            tenantConfig.platformRevSharePct,
                          );
                          return (
                            <tr key={room.id} className="hover:bg-muted/20">
                              <td className="px-4 py-2.5">
                                <p className="font-semibold text-foreground">
                                  {room.title}
                                </p>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {room.id} · Party {room.partyCode}
                                </p>
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex flex-wrap gap-1">
                                  <Badge
                                    variant="outline"
                                    className="text-[10px]"
                                  >
                                    {room.mode}
                                  </Badge>
                                  <StatusBadge
                                    tone={
                                      room.status === "live"
                                        ? "success"
                                        : room.status === "settled"
                                          ? "muted"
                                          : "info"
                                    }
                                  >
                                    {room.status}
                                  </StatusBadge>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-end font-mono font-semibold tabular-nums">
                                {fmt(rEcon.grossPotUsd)}
                              </td>
                              <td className="px-4 py-2.5 text-end font-mono tabular-nums">
                                <p>{room.rakePct}% ({fmt(rEcon.totalRakeUsd)})</p>
                                <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                                  Net: {fmt(rEcon.firmNetRakeUsd)}
                                </p>
                              </td>
                              <td className="px-4 py-2.5 text-center font-mono tabular-nums">
                                {rEcon.eloSpread > 0
                                  ? `±${rEcon.eloSpread}`
                                  : "—"}
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex flex-wrap gap-1">
                                  {room.participants.map((p) => (
                                    <Badge
                                      key={p.traderId}
                                      variant="secondary"
                                      className="text-[10px]"
                                    >
                                      {p.handle} ({p.eloRating})
                                    </Badge>
                                  ))}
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
          </TabsContent>

          {/* TAB 4: HOST A BATTLE & KYC-GATED WALLET / REFERRALS */}
          <TabsContent value="creator_wallet" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Host a Battle (Community Creator) Policy
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Allow Public Community Battles
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Creator battles appear in the main Battles Lobby.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={tenantConfig.allowPublicHostedBattles}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          allowPublicHostedBattles: v,
                        })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Allow Private Invite-Only Battles
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Generates shareable invite codes with optional password.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={tenantConfig.allowPrivateHostedBattles}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          allowPrivateHostedBattles: v,
                        })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Require Host KYC Verification
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Prevent unverified accounts from hosting public lobbies.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={tenantConfig.requireHostVerification}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          requireHostVerification: v,
                        })
                      }
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Max Host Capacity (Cap {tenantConfig.maxCustomCapacityCap})
                      </Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.maxHostedCapacity}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            maxHostedCapacity: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        Creator Affiliate Rev-Share (%)
                      </Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.hostRevSharePct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            hostRevSharePct: Math.max(
                              0,
                              Math.min(30, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-muted-foreground" />
                      <h2 className="text-sm font-semibold text-foreground">
                        Battle Wallet &amp; Refer-and-Earn Rules
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">Wallet KYC:</span>
                      <Switch
                        disabled={!canModerate}
                        checked={state.wallet.kycVerified}
                        onCheckedChange={(v) => {
                          setBattleWalletKycVerified(v);
                          toast({
                            title: v
                              ? "Wallet KYC marked verified"
                              : "Wallet KYC cleared (gate enforced)",
                          });
                        }}
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">KYC Threshold ($)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.withdrawalKycThresholdUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            withdrawalKycThresholdUsd: Math.max(
                              0,
                              Number(e.target.value),
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Referral Bonus ($)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.referralBonusUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            referralBonusUsd: Math.max(
                              0,
                              Number(e.target.value),
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Referral Fee Share (%)</Label>
                      <Input
                        type="number"
                        disabled={!canManage}
                        className="font-mono tabular-nums"
                        value={tenantConfig.referralFeeSharePct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            referralFeeSharePct: Math.max(
                              0,
                              Math.min(30, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        USDT Crypto Withdrawals
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Allow verified battle winnings via USDT TRC20/ERC20.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={tenantConfig.allowUsdtWithdrawal}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          allowUsdtWithdrawal: v,
                        })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Prop Challenge Voucher Conversion
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Instant conversion of Battle winnings into Challenge credit.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={tenantConfig.allowChallengeVoucherConversion}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          allowChallengeVoucherConversion: v,
                        })
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* KYC-Gated Battle Wallet Withdrawal Pipeline */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Battle Wallet Withdrawal Pipeline (KYC-Gated)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Payouts &gt;= {fmt(tenantConfig.withdrawalKycThresholdUsd)}{" "}
                      require verified Wallet KYC before approval or disbursement.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(["all", "pending", "approved", "paid"] as const).map(
                      (st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={
                            withdrawalFilter === st ? "default" : "outline"
                          }
                          className="h-7 text-xs capitalize"
                          onClick={() => setWithdrawalFilter(st)}
                        >
                          {st}
                        </Button>
                      ),
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {visibleWithdrawals.length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-muted-foreground">
                    No matching withdrawals.
                  </p>
                ) : (
                  visibleWithdrawals.map((tx) => {
                    const gate = evaluateWithdrawalComplianceGate(tx, {
                      kycVerified: state.wallet.kycVerified,
                      kycThresholdUsd: tenantConfig.withdrawalKycThresholdUsd,
                      openIntegrityFlagsCount: openFlagsCount,
                    });
                    return (
                      <div
                        key={tx.id}
                        className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                              {fmt(Math.abs(tx.amountUsd))}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              · {tx.rail?.replace(/_/g, " ") ?? "USDT TRC20"}
                            </span>
                            <StatusBadge
                              tone={
                                tx.status === "paid"
                                  ? "success"
                                  : tx.status === "approved"
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {tx.status.toUpperCase()}
                            </StatusBadge>
                            {!gate.canApprove && tx.status !== "paid" && (
                              <StatusBadge tone="danger">
                                KYC Blocked
                              </StatusBadge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {tx.description}
                          </p>
                          {gate.blockers.map((b, i) => (
                            <p
                              key={i}
                              className="text-[11px] font-medium text-destructive"
                            >
                              {b}
                            </p>
                          ))}
                          {gate.warnings.map((w, i) => (
                            <p
                              key={i}
                              className="text-[11px] text-amber-700 dark:text-amber-400"
                            >
                              {w}
                            </p>
                          ))}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {tx.status === "pending" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!canModerate || !gate.canApprove}
                              onClick={() => {
                                advanceWithdrawalStatus(tx.id, "approved");
                                recordAudit({
                                  actor,
                                  action: "battles.withdrawal.approve",
                                  target: tx.id,
                                  module: "battle-arena",
                                  detail: `Approved $${Math.abs(tx.amountUsd)} Battle Wallet withdrawal`,
                                });
                                toast({
                                  title: "Withdrawal approved",
                                  description: `${fmt(Math.abs(tx.amountUsd))} moved to Approved queue.`,
                                });
                              }}
                            >
                              Approve Payout
                            </Button>
                          )}
                          {(tx.status === "pending" ||
                            tx.status === "approved") && (
                            <Button
                              size="sm"
                              disabled={!canModerate || !gate.canApprove}
                              onClick={() => {
                                advanceWithdrawalStatus(tx.id, "paid");
                                recordAudit({
                                  actor,
                                  action: "battles.withdrawal.pay",
                                  target: tx.id,
                                  module: "battle-arena",
                                  detail: `Disbursed $${Math.abs(tx.amountUsd)} Battle Wallet withdrawal`,
                                });
                                toast({
                                  title: "Withdrawal marked Paid",
                                  description: `${fmt(Math.abs(tx.amountUsd))} settled.`,
                                });
                              }}
                            >
                              Mark Paid
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: ALL 5 ANTI-ABUSE CONTROLS + AUDITED MODERATION DESK */}
          <TabsContent value="integrity" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      5 Automated Fair-Play &amp; Anti-Abuse Rules
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 pt-4 text-xs">
                  <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        1. Cross-Account Hedging Detection
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">
                          Mirror threshold %:
                        </span>
                        <Input
                          type="number"
                          disabled={!canManage}
                          className="h-7 w-20 font-mono text-xs"
                          value={
                            tenantConfig.antiAbuse
                              .hedgingCorrelationThresholdPct
                          }
                          onChange={(e) =>
                            updateFirmBattlesConfig(tenantId, tenantName, {
                              antiAbuse: {
                                ...tenantConfig.antiAbuse,
                                hedgingCorrelationThresholdPct: Math.max(
                                  50,
                                  Math.min(100, Number(e.target.value)),
                                ),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={
                        tenantConfig.antiAbuse.crossAccountHedgingDetection
                      }
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          antiAbuse: {
                            ...tenantConfig.antiAbuse,
                            crossAccountHedgingDetection: v,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <div>
                      <p className="font-semibold text-foreground">
                        2. Multi-Account / Sybil Prevention
                      </p>
                      <p className="text-muted-foreground">
                        Enforce 1 entry per user, device fingerprint, and IP.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={
                        tenantConfig.antiAbuse.sybilOneEntryPerUserDeviceIp
                      }
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          antiAbuse: {
                            ...tenantConfig.antiAbuse,
                            sybilOneEntryPerUserDeviceIp: v,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        3. Latency Arbitrage &amp; Tick-Scalp Guard
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">
                          Min hold (sec):
                        </span>
                        <Input
                          type="number"
                          disabled={!canManage}
                          className="h-7 w-20 font-mono text-xs"
                          value={tenantConfig.antiAbuse.minHoldSeconds}
                          onChange={(e) =>
                            updateFirmBattlesConfig(tenantId, tenantName, {
                              antiAbuse: {
                                ...tenantConfig.antiAbuse,
                                minHoldSeconds: Math.max(
                                  5,
                                  Number(e.target.value),
                                ),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={
                        tenantConfig.antiAbuse.latencyArbitrageTickScalpGuard
                      }
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          antiAbuse: {
                            ...tenantConfig.antiAbuse,
                            latencyArbitrageTickScalpGuard: v,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        4. Minimum Activity Requirement
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">
                          Min closed trades:
                        </span>
                        <Input
                          type="number"
                          disabled={!canManage}
                          className="h-7 w-20 font-mono text-xs"
                          value={tenantConfig.antiAbuse.minTradesRequired}
                          onChange={(e) =>
                            updateFirmBattlesConfig(tenantId, tenantName, {
                              antiAbuse: {
                                ...tenantConfig.antiAbuse,
                                minTradesRequired: Math.max(
                                  1,
                                  Number(e.target.value),
                                ),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={
                        tenantConfig.antiAbuse.minimumActivityRequirement
                      }
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          antiAbuse: {
                            ...tenantConfig.antiAbuse,
                            minimumActivityRequirement: v,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                    <div>
                      <p className="font-semibold text-foreground">
                        5. Mandatory End-of-Match Auto-Flatten
                      </p>
                      <p className="text-muted-foreground">
                        Liquidate all open positions at timer 00:00 for clean settlement.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={
                        tenantConfig.antiAbuse.mandatoryEndOfMatchAutoFlatten
                      }
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, {
                          antiAbuse: {
                            ...tenantConfig.antiAbuse,
                            mandatoryEndOfMatchAutoFlatten: v,
                          },
                        })
                      }
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-6">
                <CardHeader className="space-y-3 border-b border-border pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-foreground">
                      Flagged Accounts Moderation Queue ({visibleFlags.length})
                    </h2>
                    <div className="flex gap-1">
                      {(
                        ["all", "open", "cleared", "disqualified"] as const
                      ).map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={flagFilter === st ? "default" : "outline"}
                          className="h-6 px-2 text-[10px] capitalize"
                          onClick={() => setFlagFilter(st)}
                        >
                          {st}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={flagSearch}
                      onChange={(e) => setFlagSearch(e.target.value)}
                      placeholder="Search handle, code, battle…"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {visibleFlags.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                      No matching integrity cases for {tenantName}.
                    </div>
                  ) : (
                    visibleFlags.map((flag) => {
                      const savedNote = ops.adjudicationNotesByFlagId[flag.id];
                      return (
                        <div key={flag.id} className="space-y-2 px-5 py-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {flag.traderHandle}{" "}
                              <span className="font-mono text-xs text-muted-foreground">
                                ({flag.accountCode})
                              </span>
                            </span>
                            <StatusBadge
                              tone={
                                flag.status === "open"
                                  ? "warning"
                                  : flag.status === "cleared"
                                    ? "success"
                                    : "danger"
                              }
                            >
                              {flag.status}
                            </StatusBadge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {flag.battleTitle}
                          </p>
                          <p className="text-xs text-foreground">
                            {flag.evidenceSummary}
                          </p>
                          {savedNote && (
                            <p className="rounded-md bg-muted/40 p-2 text-[11px] text-muted-foreground">
                              <strong className="text-foreground">
                                Note ({savedNote.actor}):
                              </strong>{" "}
                              {savedNote.note}
                            </p>
                          )}
                          {flag.status === "open" && (
                            <div className="flex items-center gap-2 pt-1">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canModerate}
                                onClick={() =>
                                  setAdjudicateDialog({
                                    flagId: flag.id,
                                    traderHandle: flag.traderHandle,
                                    resolution: "cleared",
                                    note: "",
                                    error: null,
                                  })
                                }
                              >
                                Clear Flag
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={!canModerate}
                                onClick={() =>
                                  setAdjudicateDialog({
                                    flagId: flag.id,
                                    traderHandle: flag.traderHandle,
                                    resolution: "disqualified",
                                    note: "",
                                    error: null,
                                  })
                                }
                              >
                                Disqualify Entry
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Request Unlock Dialog */}
      <Dialog
        open={Boolean(requestDialog)}
        onOpenChange={(o) => !o && setRequestDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{requestDialog?.title}</DialogTitle>
            <DialogDescription>
              This request appears immediately in Platform Super Admin&apos;s Battles approval queue.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {(requestDialog?.requestType === "raise_entry_cap" ||
              requestDialog?.requestType === "raise_capacity_cap") && (
              <div className="space-y-1.5">
                <Label className="text-xs">Requested New Cap</Label>
                <Input
                  type="number"
                  className="font-mono tabular-nums"
                  value={requestValue}
                  onChange={(e) => setRequestValue(Number(e.target.value))}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs">Business Justification</Label>
              <Textarea
                rows={3}
                value={requestJustification}
                onChange={(e) => setRequestJustification(e.target.value)}
                placeholder="Describe your planned tournament schedule or community growth goal..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={!requestJustification.trim()}
              onClick={handleSubmitRequest}
            >
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Tournament Inspector Dialog */}
      <Dialog
        open={Boolean(inspectTournament)}
        onOpenChange={(o) => !o && setInspectTournament(null)}
      >
        <DialogContent className="max-w-lg">
          {inspectTournament && (
            <>
              <DialogHeader>
                <DialogTitle>{inspectTournament.title}</DialogTitle>
                <DialogDescription>
                  {inspectTournament.subtitle}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] text-muted-foreground">Prize Pool</p>
                    <p className="font-mono font-bold">
                      {fmt(inspectTournament.prizePoolUsd)}
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] text-muted-foreground">Seats</p>
                    <p className="font-mono font-bold">
                      {inspectTournament.participantsCount} /{" "}
                      {inspectTournament.maxCapacity}
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] text-muted-foreground">Leverage</p>
                    <p className="font-mono font-bold">
                      1:{inspectTournament.leverage}
                    </p>
                  </div>
                </div>
                {inspectTournament.leaderboard.length > 0 && (
                  <div className="rounded-md border">
                    <p className="border-b bg-muted/40 px-3 py-1.5 font-semibold">
                      Top Standings
                    </p>
                    <div className="divide-y">
                      {inspectTournament.leaderboard
                        .slice(0, 5)
                        .map((entry, idx) => (
                          <div
                            key={entry.accountCode}
                            className="flex items-center justify-between px-3 py-1.5"
                          >
                            <span>
                              #{idx + 1} {entry.handle}
                            </span>
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {entry.returnPct >= 0 ? "+" : ""}
                              {entry.returnPct.toFixed(2)}%
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setInspectTournament(null)}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Mandatory Adjudication Reason Dialog */}
      <Dialog
        open={Boolean(adjudicateDialog)}
        onOpenChange={(o) => !o && setAdjudicateDialog(null)}
      >
        <DialogContent className="sm:max-w-md">
          {adjudicateDialog && (
            <>
              <DialogHeader>
                <DialogTitle
                  className={
                    adjudicateDialog.resolution === "disqualified"
                      ? "text-destructive"
                      : ""
                  }
                >
                  {adjudicateDialog.resolution === "disqualified"
                    ? `Disqualify ${adjudicateDialog.traderHandle}`
                    : `Clear Flag for ${adjudicateDialog.traderHandle}`}
                </DialogTitle>
                <DialogDescription>
                  Record a mandatory compliance note (min 8 chars) for the audit log.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {INTEGRITY_REASON_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px]"
                      onClick={() =>
                        setAdjudicateDialog({
                          ...adjudicateDialog,
                          note: preset,
                          error: null,
                        })
                      }
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
                <Textarea
                  rows={3}
                  value={adjudicateDialog.note}
                  onChange={(e) =>
                    setAdjudicateDialog({
                      ...adjudicateDialog,
                      note: e.target.value,
                      error: null,
                    })
                  }
                  placeholder="Enter evidence or manual review finding…"
                />
                {adjudicateDialog.error && (
                  <p className="text-xs text-destructive">
                    {adjudicateDialog.error}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setAdjudicateDialog(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant={
                    adjudicateDialog.resolution === "disqualified"
                      ? "destructive"
                      : "default"
                  }
                  onClick={handleConfirmAdjudication}
                >
                  Confirm{" "}
                  {adjudicateDialog.resolution === "disqualified"
                    ? "Disqualification"
                    : "Clear Flag"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
