"use client";

/**
 * Bynix Battles Studio — Prop Firm Admin Console
 *
 * Allows Prop Firm operators to:
 *   1. Manage Platform-provisioned Battles sub-modules (enable/disable each
 *      for traders, or submit an enablement request to Platform Super Admin for
 *      locked sub-modules or higher caps)
 *   2. Configure the 4-tier Scheduled Tournament Ladder (Rookie Cup, Sprints,
 *      Weekly Grand Prix, 30-Day Championships 2x) & publish new tournaments
 *   3. Configure Peer-to-Peer Arena modes (1v1, 3P FFA, 4P FFA, 2v2/4v4 Squads),
 *      durations, ELO matchmaking band, rake %, and max entry caps
 *   4. Configure Host-a-Battle community creator policies & Battle Wallet /
 *      Refer-and-Earn payout and referral settings
 *   5. Enforce all 5 Anti-Abuse & Fair-Play rules and moderate flagged accounts
 */

import { useMemo, useState } from "react";
import {
  ALL_BATTLE_SUB_MODULE_IDS,
  ARENA_DURATION_CATALOG,
  ARENA_MODE_CATALOG,
  BATTLE_MARKET_QUOTES,
  BATTLE_SUB_MODULE_CATALOG,
  advanceWithdrawalStatus,
  launchScheduledTournament,
  resolveIntegrityFlag,
  submitFirmBattlesRequest,
  TOURNAMENT_TIER_CATALOG,
  updateFirmBattlesConfig,
  type ArenaDurationId,
  type ArenaModeId,
  type BattlesRequestType,
  type BattleSubModuleId,
  type TournamentTierId,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePropBattlesSuite } from "@/lib/platform/battle-arena-hook";
import { recordAudit } from "@/lib/audit";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

export function PropBattleArenaPage() {
  const { runtime, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop Firm Admin";
  const fmt = (v: number) => formatCurrency(v, currency);

  const canManage = hasPermission(user, "battle_arena.manage");
  const { state, globalPolicy, tenantConfig, effectivePolicy } = usePropBattlesSuite(
    tenantId,
    tenantName,
  );

  const firmTournaments = useMemo(
    () => state.tournaments.filter((t) => t.tenantId === tenantId),
    [state.tournaments, tenantId],
  );
  const firmArenaRooms = useMemo(
    () => state.arenaRooms.filter((r) => r.tenantId === tenantId),
    [state.arenaRooms, tenantId],
  );
  const firmRequests = useMemo(
    () => state.requests.filter((r) => r.tenantId === tenantId),
    [state.requests, tenantId],
  );
  const firmFlags = useMemo(
    () => state.integrityFlags.filter((f) => f.tenantId === tenantId),
    [state.integrityFlags, tenantId],
  );

  const provisionedCount = useMemo(
    () =>
      ALL_BATTLE_SUB_MODULE_IDS.filter(
        (id) => tenantConfig.moduleProvisioned && tenantConfig.provisionedSubModules[id],
      ).length,
    [tenantConfig],
  );
  const liveForTradersCount = useMemo(
    () => ALL_BATTLE_SUB_MODULE_IDS.filter((id) => effectivePolicy.subModules[id]).length,
    [effectivePolicy],
  );

  // Request Unlock Dialog state
  const [requestDialog, setRequestDialog] = useState<{
    requestType: BattlesRequestType;
    subModuleId?: BattleSubModuleId;
    title: string;
  } | null>(null);
  const [requestJustification, setRequestJustification] = useState("");
  const [requestValue, setRequestValue] = useState(500);

  // Launch Tournament form state
  const [newTitle, setNewTitle] = useState("London Gold (XAUUSD) Flash Sprint");
  const [newSubtitle, setNewSubtitle] = useState(
    "2-Hour single-instrument Gold showdown with synchronized $10,000 battle demo accounts.",
  );
  const [newTier, setNewTier] = useState<TournamentTierId>("sprint");
  const [newMarketScope, setNewMarketScope] = useState<string>("XAUUSD");
  const [newEntryFee, setNewEntryFee] = useState(15);
  const [newPrizePool, setNewPrizePool] = useState(2500);
  const [newCapacity, setNewCapacity] = useState(200);
  const [newDuration, setNewDuration] = useState("2 Hours");
  const [newDailyDd, setNewDailyDd] = useState(4);
  const [newOverallDd, setNewOverallDd] = useState(6);
  const [newScheduledStart, setNewScheduledStart] = useState("Today 14:00 UTC");
  const [newStatus, setNewStatus] = useState<"live" | "coming_soon">("live");

  const handleToggleFirmMaster = (nextOn: boolean) => {
    if (!tenantConfig.moduleProvisioned) return;
    updateFirmBattlesConfig(tenantId, tenantName, { firmEnabledForTraders: nextOn });
    recordAudit({
      actor,
      action: nextOn ? "firm_battles.enabled" : "firm_battles.paused",
      target: tenantId,
      severity: nextOn ? "info" : "warning",
      detail: `${nextOn ? "Opened" : "Paused"} Bynix Battles for ${tenantName} traders.`,
    });
    toast({
      title: nextOn ? "Bynix Battles live for traders" : "Bynix Battles paused for traders",
      description: nextOn
        ? "Enabled sub-modules are now immediately visible in the Trader Portal."
        : "Traders see a paused notice until re-enabled.",
    });
  };

  const handleToggleFirmSubModule = (subId: BattleSubModuleId, nextOn: boolean) => {
    if (!tenantConfig.provisionedSubModules[subId]) return;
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
      detail: `${nextOn ? "Enabled" : "Disabled"} ${meta?.name ?? subId} for traders.`,
    });
    toast({
      title: `${meta?.shortName ?? subId} ${nextOn ? "enabled" : "disabled"}`,
      description: `Trader Portal navigation and views updated immediately.`,
    });
  };

  const handleSubmitRequest = () => {
    if (!requestDialog || !requestJustification.trim()) return;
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
      detail: `Submitted Platform Super Admin request: ${requestDialog.title}.`,
    });
    toast({
      title: "Request sent to Platform Super Admin",
      description: "Once approved in Platform Admin, this capability unlocks automatically.",
    });
    setRequestDialog(null);
    setRequestJustification("");
  };

  const handleToggleTier = (tier: TournamentTierId, nextOn: boolean) => {
    updateFirmBattlesConfig(tenantId, tenantName, {
      enabledTiers: { ...tenantConfig.enabledTiers, [tier]: nextOn },
    });
    toast({
      title: "Tournament tier updated",
      description: `${TOURNAMENT_TIER_CATALOG.find((t) => t.id === tier)?.label} ${nextOn ? "enabled" : "hidden"} in Trader Lobby.`,
    });
  };

  const handleToggleArenaMode = (mode: ArenaModeId, nextOn: boolean) => {
    updateFirmBattlesConfig(tenantId, tenantName, {
      enabledArenaModes: { ...tenantConfig.enabledArenaModes, [mode]: nextOn },
    });
    toast({
      title: "Arena mode updated",
      description: `${ARENA_MODE_CATALOG.find((m) => m.id === mode)?.label} ${nextOn ? "enabled" : "disabled"}.`,
    });
  };

  const handleToggleArenaDuration = (dur: ArenaDurationId) => {
    const exists = tenantConfig.enabledArenaDurations.includes(dur);
    const next = exists
      ? tenantConfig.enabledArenaDurations.filter((d) => d !== dur)
      : [...tenantConfig.enabledArenaDurations, dur];
    if (next.length === 0) return;
    updateFirmBattlesConfig(tenantId, tenantName, { enabledArenaDurations: next });
  };

  const handleLaunchTournament = () => {
    if (!newTitle.trim()) return;
    const cappedEntry = Math.min(effectivePolicy.maxEntryFeeUsd, Math.max(0, newEntryFee));
    const created = launchScheduledTournament({
      tenantId,
      title: newTitle,
      subtitle: newSubtitle,
      tier: newTier,
      status: newStatus,
      entryFeeUsd: newTier === "rookie_cup" ? 0 : cappedEntry,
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
      maxCapacity: Math.min(tenantConfig.maxCustomCapacityCap, Math.max(10, newCapacity)),
      seasonPointsMultiplier:
        newTier === "monthly_championship" ? tenantConfig.championshipPointsMultiplier : 1,
    });
    recordAudit({
      actor,
      action: "firm_battles.tournament_published",
      target: created.id,
      severity: "info",
      detail: `Published scheduled tournament "${created.title}" (${created.tier}).`,
    });
    toast({
      title: "Tournament published to Trader Lobby",
      description: `"${created.title}" is now live for ${tenantName} traders.`,
    });
  };

  const handleResolveIntegrity = (flagId: string, resolution: "cleared" | "disqualified") => {
    resolveIntegrityFlag(flagId, resolution);
    recordAudit({
      actor,
      action: `firm_battles.integrity_${resolution}`,
      target: flagId,
      severity: resolution === "disqualified" ? "warning" : "info",
      detail: `Adjudicated integrity case ${flagId} as ${resolution}.`,
    });
    toast({
      title: resolution === "disqualified" ? "Account disqualified" : "Flag cleared",
      description: `Case ${flagId} updated.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Bynix Battles — Firm Studio & Sub-Module Controls"
        description="Enable or disable Platform-provisioned Battles sub-modules for your traders, configure tournament tiers, Arena formats, creator policies, and fair-play rules."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {!tenantConfig.moduleProvisioned ? (
              <Button
                size="sm"
                onClick={() =>
                  setRequestDialog({
                    requestType: "enable_module",
                    title: "Request Bynix Battles Module Provisioning",
                  })
                }
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                Request Module from Platform Admin
              </Button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="text-xs font-medium text-muted-foreground">Trader Visibility</span>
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

      <PageContent className="space-y-6">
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

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Enabled Sub-Modules"
            value={`${liveForTradersCount} / ${provisionedCount}`}
            deltaLabel={`${provisionedCount} of 7 provisioned by Platform`}
            icon={Layers}
          />
          <MetricCard
            label="Scheduled Tournaments"
            value={String(firmTournaments.length)}
            deltaLabel={`${firmTournaments.filter((t) => t.status === "live").length} live right now`}
            icon={Trophy}
          />
          <MetricCard
            label="Active Arena Rooms"
            value={String(firmArenaRooms.length)}
            deltaLabel={`Max entry cap ${fmt(effectivePolicy.maxEntryFeeUsd)} · ${effectivePolicy.rakePct}% rake`}
            icon={Swords}
          />
          <MetricCard
            label="Anti-Abuse Flags"
            value={String(firmFlags.filter((f) => f.status === "open").length)}
            deltaLabel="5 automated fair-play guards active"
            icon={ShieldAlert}
          />
        </div>

        <Tabs defaultValue="submodules" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:inline-grid lg:grid-cols-5">
            <TabsTrigger value="submodules">Sub-Modules ({liveForTradersCount}/7)</TabsTrigger>
            <TabsTrigger value="tournaments">Tournaments & Launcher</TabsTrigger>
            <TabsTrigger value="arena">Arena PvP & Squads</TabsTrigger>
            <TabsTrigger value="creator_wallet">Host & Wallet / Referrals</TabsTrigger>
            <TabsTrigger value="integrity">
              Fair-Play & Anti-Abuse ({firmFlags.filter((f) => f.status === "open").length})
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
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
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
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {BATTLE_SUB_MODULE_CATALOG.map((meta) => {
                  const provisioned =
                    tenantConfig.moduleProvisioned && tenantConfig.provisionedSubModules[meta.id];
                  const firmEnabled = provisioned && tenantConfig.firmEnabledSubModules[meta.id];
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
                          <span className="text-sm font-semibold text-foreground">{meta.name}</span>
                          <span className="text-xs text-muted-foreground">· {meta.category}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{meta.description}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">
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
                              onCheckedChange={(v) => handleToggleFirmSubModule(meta.id, v)}
                              aria-label={`Toggle ${meta.name} for traders`}
                            />
                          </>
                        ) : pendingReq ? (
                          <StatusBadge tone="warning">Unlock Requested</StatusBadge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setRequestDialog({
                                requestType: "enable_sub_module",
                                subModuleId: meta.id,
                                title: `Request Unlock: ${meta.name}`,
                              })
                            }
                          >
                            <Lock className="mr-1.5 h-3.5 w-3.5" />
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
                            ? BATTLE_SUB_MODULE_CATALOG.find((m) => m.id === req.subModuleId)?.name
                            : req.requestType.replace(/_/g, " ")}
                        </span>
                        <span className="text-muted-foreground"> · {req.justification}</span>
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

            {/* Live 7-View Trader Portal Visibility Preview */}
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
                  <StatusBadge tone={effectivePolicy.moduleEnabled ? "success" : "muted"}>
                    {effectivePolicy.moduleEnabled ? "Trader Portal Active" : "Hidden from Traders"}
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
                      <p className="truncate text-xs font-semibold text-foreground">{view.title}</p>
                      <p className="truncate text-[11px] font-mono text-muted-foreground">{view.route}</p>
                    </div>
                    <StatusBadge tone={view.live ? "success" : "muted"}>
                      {view.live ? "Visible" : "Hidden"}
                    </StatusBadge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: 4-TIER TOURNAMENT LADDER & LAUNCHER */}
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
                            <span className="text-xs text-muted-foreground font-mono">
                              · {tier.durationHint} · {tier.marketScopeHint}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{tier.description}</p>
                        </div>
                        <Switch
                          disabled={!effectivePolicy.subModules.scheduled_tournaments}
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
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultStartingBalanceUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultStartingBalanceUsd: Math.max(1000, Number(e.target.value)),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Drawdown (%)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultMaxDrawdownPct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultMaxDrawdownPct: Math.max(2, Math.min(25, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Leverage (1:X)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.defaultLeverage}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            defaultLeverage: Math.max(10, Math.min(200, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">30-Day Points Mult</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.championshipPointsMultiplier}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            championshipPointsMultiplier: Math.max(1, Math.min(5, Number(e.target.value))),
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
                <CardContent className="space-y-3.5 pt-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Tournament Title</Label>
                    <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Description</Label>
                    <Input value={newSubtitle} onChange={(e) => setNewSubtitle(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tier</Label>
                      <Select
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
                      <Select value={newMarketScope} onValueChange={setNewMarketScope}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Markets (Multi-Asset)</SelectItem>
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
                        disabled={newTier === "rookie_cup"}
                        value={newTier === "rookie_cup" ? 0 : newEntryFee}
                        onChange={(e) => setNewEntryFee(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Prize Pool ($)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={newPrizePool}
                        onChange={(e) => setNewPrizePool(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Max Seats</Label>
                      <Input
                        type="number"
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
                        value={newScheduledStart}
                        onChange={(e) => setNewScheduledStart(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Duration Label</Label>
                      <Input value={newDuration} onChange={(e) => setNewDuration(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Initial Status</Label>
                      <Select
                        value={newStatus}
                        onValueChange={(v) => setNewStatus(v as "live" | "coming_soon")}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="live">Live Immediately</SelectItem>
                          <SelectItem value="coming_soon">Coming Soon (Countdown)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button
                    className="w-full"
                    disabled={!effectivePolicy.subModules.scheduled_tournaments}
                    onClick={handleLaunchTournament}
                  >
                    Publish Tournament to Trader Lobby
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: ARENA PVP & SQUAD CONFIGURATION */}
          <TabsContent value="arena" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    Peer-to-Peer & Squad Arena Modes
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Enable on-demand head-to-head duels, multi-player FFA rooms, and 2v2 / 4v4 Squad Clashes.
                  </p>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {ARENA_MODE_CATALOG.map((mode) => {
                    const subAllowed = effectivePolicy.subModules[mode.subModule];
                    return (
                      <div
                        key={mode.id}
                        className="flex items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div>
                          <p className="text-sm font-semibold text-foreground">{mode.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {mode.seats} seats · {mode.payoutStructure}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {!subAllowed && (
                            <span className="text-xs text-muted-foreground">Sub-module off</span>
                          )}
                          <Switch
                            disabled={!subAllowed}
                            checked={subAllowed && tenantConfig.enabledArenaModes[mode.id]}
                            onCheckedChange={(v) => handleToggleArenaMode(mode.id, v)}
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
                    Match Durations, Stakes & ELO Matchmaking
                  </h2>
                </CardHeader>
                <CardContent className="space-y-5 pt-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Allowed Match Durations</Label>
                    <div className="flex flex-wrap gap-2">
                      {ARENA_DURATION_CATALOG.map((dur) => {
                        const active = tenantConfig.enabledArenaDurations.includes(dur.id);
                        return (
                          <Button
                            key={dur.id}
                            size="sm"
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
                        className="font-mono tabular-nums"
                        value={tenantConfig.eloMatchmakingBand}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            eloMatchmakingBand: Math.max(50, Math.min(400, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">Allow Paid Stakes</p>
                        <p className="text-xs text-muted-foreground">
                          Traders wager from Battle Wallet into instant-settlement escrow.
                        </p>
                      </div>
                      <Switch
                        checked={tenantConfig.allowPaidArenaStakes}
                        onCheckedChange={(v) =>
                          updateFirmBattlesConfig(tenantId, tenantName, { allowPaidArenaStakes: v })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">Allow Free Practice Duels</p>
                        <p className="text-xs text-muted-foreground">
                          $0 ranked ELO duels with zero wallet entry fee.
                        </p>
                      </div>
                      <Switch
                        checked={tenantConfig.allowFreeArenaPractice}
                        onCheckedChange={(v) =>
                          updateFirmBattlesConfig(tenantId, tenantName, { allowFreeArenaPractice: v })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: HOST A BATTLE & WALLET / REFERRALS */}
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
                      <p className="text-sm font-medium text-foreground">Allow Public Community Battles</p>
                      <p className="text-xs text-muted-foreground">
                        Creator battles appear in the main Battles Lobby for all traders.
                      </p>
                    </div>
                    <Switch
                      checked={tenantConfig.allowPublicHostedBattles}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, { allowPublicHostedBattles: v })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">Allow Private Invite-Only Battles</p>
                      <p className="text-xs text-muted-foreground">
                        Generates shareable /battles/join/:code invite URLs with optional password.
                      </p>
                    </div>
                    <Switch
                      checked={tenantConfig.allowPrivateHostedBattles}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, { allowPrivateHostedBattles: v })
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
                      <Label className="text-xs">Creator Affiliate Rev-Share (%)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.hostRevSharePct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            hostRevSharePct: Math.max(0, Math.min(30, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Battle Wallet & Refer-and-Earn Rules
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">KYC Threshold ($)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.withdrawalKycThresholdUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            withdrawalKycThresholdUsd: Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Referral Bonus ($)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.referralBonusUsd}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            referralBonusUsd: Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Referral Fee Share (%)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.referralFeeSharePct}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            referralFeeSharePct: Math.max(0, Math.min(30, Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">USDT Crypto Withdrawals</p>
                      <p className="text-xs text-muted-foreground">
                        Allow traders to withdraw verified battle winnings via USDT TRC20/ERC20.
                      </p>
                    </div>
                    <Switch
                      checked={tenantConfig.allowUsdtWithdrawal}
                      onCheckedChange={(v) =>
                        updateFirmBattlesConfig(tenantId, tenantName, { allowUsdtWithdrawal: v })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">Prop Challenge Voucher Conversion</p>
                      <p className="text-xs text-muted-foreground">
                        Instant 1-click conversion of Battle winnings into Prop Challenge credit.
                      </p>
                    </div>
                    <Switch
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

            {/* Battle Wallet Withdrawal Approvals (Pending -> Approved -> Paid) */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Battle Wallet Withdrawal Pipeline (Pending → Approved → Paid)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Review verified trader battle winnings requests and advance settlement status in real time.
                    </p>
                  </div>
                  <StatusBadge tone="info">
                    {state.wallet.transactions.filter((tx) => tx.type === "withdrawal").length} Withdrawals
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {state.wallet.transactions
                  .filter((tx) => tx.type === "withdrawal")
                  .map((tx) => (
                    <div
                      key={tx.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold font-mono tabular-nums text-foreground">
                            {fmt(Math.abs(tx.amountUsd))}
                          </span>
                          <span className="text-xs font-mono text-muted-foreground">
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
                        </div>
                        <p className="text-xs text-muted-foreground">{tx.description}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {tx.status === "pending" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canManage}
                            onClick={() => {
                              advanceWithdrawalStatus(tx.id, "approved");
                              recordAudit({
                                actor,
                                action: "battles.withdrawal.approve",
                                target: tx.id,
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
                        {(tx.status === "pending" || tx.status === "approved") && (
                          <Button
                            size="sm"
                            disabled={!canManage}
                            onClick={() => {
                              advanceWithdrawalStatus(tx.id, "paid");
                              recordAudit({
                                actor,
                                action: "battles.withdrawal.pay",
                                target: tx.id,
                                detail: `Disbursed $${Math.abs(tx.amountUsd)} Battle Wallet withdrawal`,
                              });
                              toast({
                                title: "Withdrawal marked Paid",
                                description: `${fmt(Math.abs(tx.amountUsd))} settled and synced to Trader Battle Wallet.`,
                              });
                            }}
                          >
                            Mark Paid
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: 5 ANTI-ABUSE & FAIR-PLAY RULES + MODERATION DESK */}
          <TabsContent value="integrity" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      5 Automated Fair-Play & Anti-Abuse Rules
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Min Trades for Prize Eligibility</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.antiAbuse.minTradesRequired}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            antiAbuse: {
                              ...tenantConfig.antiAbuse,
                              minTradesRequired: Math.max(1, Number(e.target.value)),
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Min Trade Hold (Seconds)</Label>
                      <Input
                        type="number"
                        className="font-mono tabular-nums"
                        value={tenantConfig.antiAbuse.minHoldSeconds}
                        onChange={(e) =>
                          updateFirmBattlesConfig(tenantId, tenantName, {
                            antiAbuse: {
                              ...tenantConfig.antiAbuse,
                              minHoldSeconds: Math.max(5, Number(e.target.value)),
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-2.5 text-xs text-muted-foreground">
                    <p className="flex items-center gap-2 text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      1. Cross-Account Hedging Detection (≥{effectivePolicy.antiAbuse.hedgingCorrelationThresholdPct}% mirror flag)
                    </p>
                    <p className="flex items-center gap-2 text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      2. Multi-Account / Sybil Prevention (1 entry per user/device/IP)
                    </p>
                    <p className="flex items-center gap-2 text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      3. Latency Arbitrage & Tick-Scalping Guard (min {effectivePolicy.antiAbuse.minHoldSeconds}s hold)
                    </p>
                    <p className="flex items-center gap-2 text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      4. Minimum Activity Requirement ({effectivePolicy.antiAbuse.minTradesRequired}+ closed trades)
                    </p>
                    <p className="flex items-center gap-2 text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      5. Mandatory End-of-Match Auto-Flatten at 00:00
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-6">
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    Flagged Accounts Moderation Queue ({firmFlags.length})
                  </h2>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {firmFlags.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                      No flagged accounts for {tenantName}.
                    </div>
                  ) : (
                    firmFlags.map((flag) => (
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
                        <p className="text-xs text-muted-foreground">{flag.battleTitle}</p>
                        <p className="text-xs text-foreground">{flag.evidenceSummary}</p>
                        {flag.status === "open" && (
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleResolveIntegrity(flag.id, "cleared")}
                            >
                              Clear Flag
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => handleResolveIntegrity(flag.id, "disqualified")}
                            >
                              Disqualify Entry
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      <Dialog open={Boolean(requestDialog)} onOpenChange={(o) => !o && setRequestDialog(null)}>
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
            <Button disabled={!requestJustification.trim()} onClick={handleSubmitRequest}>
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
