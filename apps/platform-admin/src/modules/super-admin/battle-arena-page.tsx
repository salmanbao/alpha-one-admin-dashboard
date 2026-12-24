"use client";

/**
 * Bynix Battles Governance — Platform Super Admin Console
 *
 * Modular provisioning & safety control plane across all prop firm tenants:
 *   1. Prop Firm Sub-Module Matrix — enable/disable the Battles module and each
 *      of the 7 granular sub-modules per firm, apply Starter/Growth/Full presets,
 *      and set entry fee, rake, capacity, and platform revenue-share ceilings.
 *   2. Access Request Queue — review and 1-click approve/decline Prop Firm requests
 *      to unlock specific sub-modules or raise ceilings.
 *   3. Global Guardrails & 5 Anti-Abuse Baselines — master pause switch, ELO K-factor,
 *      default starting balance, and cross-firm fair-play enforcement rules.
 *   4. Fleet Integrity & Live Battles Oversight — monitor active tournaments/rooms
 *      and adjudicate flagged accounts.
 */

import { useMemo, useState } from "react";
import {
  ALL_BATTLE_SUB_MODULE_IDS,
  applyBattlesPreset,
  BATTLE_SUB_MODULE_CATALOG,
  decideBattlesSubModuleRequest,
  ensureTenantBattlesConfig,
  resolveIntegrityFlag,
  updatePlatformBattlesGlobalPolicy,
  updatePlatformTenantBattlesProvisioning,
  type BattlesSubModuleRequest,
  type BattleSubModuleId,
  type TenantBattlesSuiteConfig,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { useBattlesSuiteState } from "@/lib/platform/battle-arena-hook";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  Building2,
  CheckCircle2,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Swords,
  Trophy,
  XCircle,
} from "lucide-react";

const SUB_MODULE_LABELS: Record<BattleSubModuleId, string> = BATTLE_SUB_MODULE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item.name;
    return acc;
  },
  {} as Record<BattleSubModuleId, string>,
);

export function BattleArenaModulePage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "Platform Super Admin";
  const tenants = useTenants();
  const suiteState = useBattlesSuiteState();

  const { globalPolicy, requests, tournaments, arenaRooms, integrityFlags } = suiteState;

  const tenantRows = useMemo(
    () =>
      tenants.map((t) => {
        const config = ensureTenantBattlesConfig(suiteState, t.id, t.name);
        const provisionedCount = ALL_BATTLE_SUB_MODULE_IDS.filter(
          (id) => config.moduleProvisioned && config.provisionedSubModules[id],
        ).length;
        const firmLiveCount = ALL_BATTLE_SUB_MODULE_IDS.filter(
          (id) =>
            config.moduleProvisioned &&
            config.firmEnabledForTraders &&
            config.provisionedSubModules[id] &&
            config.firmEnabledSubModules[id],
        ).length;
        return { tenant: t, config, provisionedCount, firmLiveCount };
      }),
    [tenants, suiteState],
  );

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    () => tenantRows[0]?.tenant.id ?? "tenant-alpha",
  );

  const activeRow = useMemo(
    () => tenantRows.find((r) => r.tenant.id === selectedTenantId) ?? tenantRows[0],
    [tenantRows, selectedTenantId],
  );

  const [decisionModal, setDecisionModal] = useState<{
    req: BattlesSubModuleRequest;
    decision: "approved" | "declined";
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [pendingGlobalState, setPendingGlobalState] = useState<boolean | null>(null);

  // Local draft for Global Guardrails & 5 Anti-Abuse Baselines
  const [globalDraft, setGlobalDraft] = useState(() => ({
    defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
    defaultMaxRakePct: globalPolicy.defaultMaxRakePct,
    defaultStartingBalanceUsd: globalPolicy.defaultStartingBalanceUsd,
    eloBaseline: globalPolicy.eloBaseline,
    eloKFactor: globalPolicy.eloKFactor,
    defaultPlatformRevSharePct: globalPolicy.defaultPlatformRevSharePct,
    antiAbuse: { ...globalPolicy.defaultAntiAbuse },
  }));

  const metrics = useMemo(() => {
    const provisionedFirms = tenantRows.filter((r) => r.config.moduleProvisioned).length;
    const totalSubSeats = tenantRows.reduce((sum, r) => sum + r.provisionedCount, 0);
    const pendingReqs = requests.filter((r) => r.status === "pending").length;
    const openFlags = integrityFlags.filter((f) => f.status === "open").length;
    return { provisionedFirms, totalSubSeats, pendingReqs, openFlags };
  }, [tenantRows, requests, integrityFlags]);

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const historicalRequests = requests.filter((r) => r.status !== "pending");

  const handleToggleGlobalMaster = (nextEnabled: boolean, reason?: string) => {
    updatePlatformBattlesGlobalPolicy({ globalBattlesEnabled: nextEnabled });
    const reasonSuffix = reason?.trim() ? ` Reason: ${reason.trim()}` : "";
    recordAudit({
      actor,
      action: nextEnabled ? "battles.global_resumed" : "battles.global_paused",
      target: "platform:bynix-battles",
      severity: nextEnabled ? "info" : "warning",
      detail: nextEnabled
        ? `Resumed Bynix Battles globally across all provisioned prop firms.${reasonSuffix}`
        : `Paused Bynix Battles globally across all prop firms.${reasonSuffix}`,
    });
    toast({
      title: nextEnabled ? "Bynix Battles active globally" : "Bynix Battles paused globally",
      description: nextEnabled
        ? "Provisioned prop firms and traders have live access to enabled sub-modules."
        : "All tournaments, arena rooms, and trader battle entry points are suspended.",
    });
  };

  const handleToggleFirmModule = (cfg: TenantBattlesSuiteConfig, nextProvisioned: boolean) => {
    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: nextProvisioned,
      provisionedSubModules: nextProvisioned
        ? ALL_BATTLE_SUB_MODULE_IDS.some((id) => cfg.provisionedSubModules[id])
          ? cfg.provisionedSubModules
          : applyBattlesPreset("starter")
        : cfg.provisionedSubModules,
    });
    recordAudit({
      actor,
      action: nextProvisioned ? "battles.tenant_module_enabled" : "battles.tenant_module_revoked",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: nextProvisioned ? "info" : "warning",
      detail: `${nextProvisioned ? "Provisioned" : "Revoked"} Bynix Battles module for ${cfg.tenantName}.`,
    });
    toast({
      title: nextProvisioned ? `${cfg.tenantName} provisioned` : `${cfg.tenantName} revoked`,
      description: nextProvisioned
        ? "Prop Firm Admin can now configure and enable provisioned sub-modules for traders."
        : "All Battles sub-modules immediately hidden from this firm's Trader Portal.",
    });
  };

  const handleToggleFirmSubModule = (
    cfg: TenantBattlesSuiteConfig,
    subModuleId: BattleSubModuleId,
    nextVal: boolean,
  ) => {
    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: nextVal ? true : cfg.moduleProvisioned,
      provisionedSubModules: {
        ...cfg.provisionedSubModules,
        [subModuleId]: nextVal,
      },
    });
    recordAudit({
      actor,
      action: "battles.tenant_submodule_updated",
      target: `${cfg.tenantId}:${subModuleId}`,
      tenantId: cfg.tenantId,
      severity: "info",
      detail: `${nextVal ? "Enabled" : "Revoked"} sub-module ${SUB_MODULE_LABELS[subModuleId]} for ${cfg.tenantName}.`,
    });
    toast({
      title: `${SUB_MODULE_LABELS[subModuleId]} ${nextVal ? "provisioned" : "locked"}`,
      description: `${cfg.tenantName} ${nextVal ? "can now activate this sub-module for traders." : "no longer has access to this sub-module."}`,
    });
  };

  const handleApplyPreset = (
    cfg: TenantBattlesSuiteConfig,
    preset: "starter" | "growth" | "full_suite",
  ) => {
    const presetMap = applyBattlesPreset(preset);
    const capDefaults =
      preset === "full_suite"
        ? { maxEntryFeeCapUsd: 500, maxCustomCapacityCap: 500 }
        : preset === "growth"
          ? { maxEntryFeeCapUsd: 200, maxCustomCapacityCap: 250 }
          : { maxEntryFeeCapUsd: 50, maxCustomCapacityCap: 100 };

    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: true,
      provisionedSubModules: presetMap,
      ...capDefaults,
    });
    recordAudit({
      actor,
      action: "battles.tenant_preset_applied",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: "info",
      detail: `Applied "${preset}" Bynix Battles bundle preset to ${cfg.tenantName}.`,
    });
    toast({
      title: `Applied ${preset.replace("_", " ")} bundle`,
      description: `Updated provisioned sub-modules and caps for ${cfg.tenantName}.`,
    });
  };

  const handleUpdateFirmCap = (
    cfg: TenantBattlesSuiteConfig,
    field: "maxEntryFeeCapUsd" | "maxRakeCapPct" | "platformRevSharePct" | "maxCustomCapacityCap",
    rawValue: number,
  ) => {
    if (!Number.isFinite(rawValue)) return;
    const clamped =
      field === "maxRakeCapPct" || field === "platformRevSharePct"
        ? Math.max(0, Math.min(50, rawValue))
        : field === "maxCustomCapacityCap"
          ? Math.max(10, Math.min(500, Math.round(rawValue)))
          : Math.max(0, Math.round(rawValue));
    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      [field]: clamped,
    });
  };

  const handleConfirmDecision = () => {
    if (!decisionModal) return;
    decideBattlesSubModuleRequest(
      decisionModal.req.id,
      decisionModal.decision,
      actor,
      decisionNote,
    );
    recordAudit({
      actor,
      action:
        decisionModal.decision === "approved"
          ? "battles.request_approved"
          : "battles.request_declined",
      target: decisionModal.req.tenantId,
      tenantId: decisionModal.req.tenantId,
      severity: decisionModal.decision === "approved" ? "info" : "warning",
      detail: `${decisionModal.decision === "approved" ? "Approved" : "Declined"} ${decisionModal.req.requestType} request for ${decisionModal.req.tenantName}.`,
    });
    toast({
      title:
        decisionModal.decision === "approved"
          ? "Request approved & provisioned"
          : "Request declined",
      description:
        decisionModal.decision === "approved"
          ? `${decisionModal.req.tenantName} now has immediate access in Prop Admin.`
          : `Declined request from ${decisionModal.req.tenantName}.`,
    });
    setDecisionModal(null);
    setDecisionNote("");
  };

  const handleSaveGlobalBaselines = () => {
    updatePlatformBattlesGlobalPolicy({
      defaultMaxEntryFeeUsd: Math.max(0, Number(globalDraft.defaultMaxEntryFeeUsd)),
      defaultMaxRakePct: Math.max(0, Math.min(25, Number(globalDraft.defaultMaxRakePct))),
      defaultStartingBalanceUsd: Math.max(1000, Number(globalDraft.defaultStartingBalanceUsd)),
      eloBaseline: Math.max(800, Number(globalDraft.eloBaseline)),
      eloKFactor: Math.max(8, Math.min(64, Number(globalDraft.eloKFactor))),
      defaultPlatformRevSharePct: Math.max(
        0,
        Math.min(60, Number(globalDraft.defaultPlatformRevSharePct)),
      ),
      defaultAntiAbuse: globalDraft.antiAbuse,
    });
    recordAudit({
      actor,
      action: "battles.global_policy_saved",
      target: "platform:bynix-battles",
      severity: "info",
      detail: "Updated global Bynix Battles caps, ELO K-factor, and 5 Anti-Abuse baselines.",
    });
    toast({
      title: "Global Battles baselines saved",
      description: "All ceilings and automated fair-play guardrails propagated across tenants.",
    });
  };

  const handleResolveFlag = (flagId: string, resolution: "cleared" | "disqualified") => {
    resolveIntegrityFlag(flagId, resolution);
    recordAudit({
      actor,
      action: `battles.integrity_${resolution}`,
      target: flagId,
      severity: resolution === "disqualified" ? "warning" : "info",
      detail: `Marked integrity flag ${flagId} as ${resolution}.`,
    });
    toast({
      title: resolution === "disqualified" ? "Account disqualified" : "Flag cleared",
      description: `Integrity case ${flagId} has been resolved.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Bynix Battles — Modular Provisioning & Governance"
        description="Provision the Battles module and its 7 granular sub-modules per prop firm, approve firm access requests, and enforce cross-firm anti-abuse baselines."
        actions={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
              <span className="text-xs font-medium text-muted-foreground">Global Engine</span>
              <Switch
                checked={globalPolicy.globalBattlesEnabled}
                onCheckedChange={(next) => setPendingGlobalState(next)}
                aria-label="Global Bynix Battles switch"
              />
              <span className="text-xs font-semibold text-foreground">
                {globalPolicy.globalBattlesEnabled ? "Live" : "Paused"}
              </span>
            </div>
          </div>
        }
      />

      <PageContent className="space-y-6">
        {!globalPolicy.globalBattlesEnabled && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <p className="text-sm text-foreground">
                Bynix Battles is paused globally. Traders across all prop firms see a maintenance lock until resumed.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setPendingGlobalState(true)}>
              Resume Globally
            </Button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Provisioned Prop Firms"
            value={`${metrics.provisionedFirms} / ${tenantRows.length}`}
            deltaLabel="Tenants with Battles enabled"
            icon={Building2}
          />
          <MetricCard
            label="Active Sub-Module Seats"
            value={`${metrics.totalSubSeats} / ${tenantRows.length * 7}`}
            deltaLabel="Granular sub-modules unlocked"
            icon={Layers}
          />
          <MetricCard
            label="Pending Access Requests"
            value={String(metrics.pendingReqs)}
            deltaLabel="Awaiting Super Admin approval"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Open Anti-Abuse Flags"
            value={String(metrics.openFlags)}
            deltaLabel="Hedging, Sybil & tick-scalp alerts"
            icon={ShieldAlert}
          />
        </div>

        <Tabs defaultValue="tenants" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:inline-grid lg:grid-cols-4">
            <TabsTrigger value="tenants">Prop Firm Sub-Module Matrix</TabsTrigger>
            <TabsTrigger value="requests">
              Firm Access Requests ({metrics.pendingReqs})
            </TabsTrigger>
            <TabsTrigger value="global">Global & Anti-Abuse Baselines</TabsTrigger>
            <TabsTrigger value="integrity">
              Fleet Oversight & Integrity ({metrics.openFlags})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: PROP FIRM SUB-MODULE PROVISIONING MATRIX */}
          <TabsContent value="tenants" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Prop Firm Directory */}
              <Card className="lg:col-span-4">
                <CardHeader className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">Prop Firm Tenants</h2>
                  <p className="text-xs text-muted-foreground">
                    Select a firm to manage its Battles module & 7 sub-modules.
                  </p>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {tenantRows.map(({ tenant, config, provisionedCount, firmLiveCount }) => {
                    const isSelected = activeRow?.tenant.id === tenant.id;
                    return (
                      <button
                        key={tenant.id}
                        type="button"
                        onClick={() => setSelectedTenantId(tenant.id)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                          isSelected ? "bg-muted/70" : "hover:bg-muted/40"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {tenant.name}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground font-mono tabular-nums">
                            {config.moduleProvisioned
                              ? `${provisionedCount}/7 provisioned · ${firmLiveCount}/7 live`
                              : "Module not provisioned"}
                          </p>
                        </div>
                        <StatusBadge
                          tone={config.moduleProvisioned ? "success" : "muted"}
                        >
                          {config.moduleProvisioned ? "Provisioned" : "Locked"}
                        </StatusBadge>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>

              {/* Right: Granular 7 Sub-Module Provisioning Panel */}
              {activeRow && (
                <Card className="lg:col-span-8">
                  <CardHeader className="border-b border-border pb-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-base font-semibold text-foreground">
                          {activeRow.tenant.name} — Battles Entitlements
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Provision individual sub-modules; Prop Firm Admin can only enable what you unlock here.
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <Label htmlFor="firm-module-master" className="text-xs font-medium">
                          Module Provisioned
                        </Label>
                        <Switch
                          id="firm-module-master"
                          checked={activeRow.config.moduleProvisioned}
                          onCheckedChange={(v) => handleToggleFirmModule(activeRow.config, v)}
                        />
                      </div>
                    </div>

                    {/* Bundle Quick Presets */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 pt-2">
                      <span className="text-xs font-medium text-muted-foreground">Quick Bundle:</span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleApplyPreset(activeRow.config, "starter")}
                      >
                        Starter (3 Sub-Modules)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleApplyPreset(activeRow.config, "growth")}
                      >
                        Growth (5 Sub-Modules)
                      </Button>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => handleApplyPreset(activeRow.config, "full_suite")}
                      >
                        Full Bynix Suite (All 7)
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-6 pt-5">
                    {/* 7 Granular Sub-Modules */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                        <span>Sub-Module Entitlements (7 Modules)</span>
                        <span>Platform Provisioning · Firm Trader State</span>
                      </div>
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {BATTLE_SUB_MODULE_CATALOG.map((meta) => {
                          const provisioned =
                            activeRow.config.moduleProvisioned &&
                            activeRow.config.provisionedSubModules[meta.id];
                          const firmOn =
                            provisioned &&
                            activeRow.config.firmEnabledForTraders &&
                            activeRow.config.firmEnabledSubModules[meta.id];
                          return (
                            <div
                              key={meta.id}
                              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium text-foreground">
                                    {meta.name}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    · {meta.category}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {meta.description}
                                </p>
                                <p className="text-[11px] text-muted-foreground font-mono">
                                  Trader Surface: {meta.traderSurface}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-4">
                                <span
                                  className={`text-xs font-medium ${
                                    firmOn
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : provisioned
                                        ? "text-amber-600 dark:text-amber-400"
                                        : "text-muted-foreground"
                                  }`}
                                >
                                  {firmOn
                                    ? "Live for Traders"
                                    : provisioned
                                      ? "Unlocked (Firm Off)"
                                      : "Locked"}
                                </span>
                                <Switch
                                  checked={provisioned}
                                  onCheckedChange={(v) =>
                                    handleToggleFirmSubModule(activeRow.config, meta.id, v)
                                  }
                                  aria-label={`Provision ${meta.name} for ${activeRow.tenant.name}`}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Commercial & Safety Ceilings */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Per-Firm Ceilings & Revenue Share
                      </h3>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Entry Fee Cap ($)</Label>
                          <Input
                            type="number"
                            className="font-mono tabular-nums"
                            value={activeRow.config.maxEntryFeeCapUsd}
                            onChange={(e) =>
                              handleUpdateFirmCap(
                                activeRow.config,
                                "maxEntryFeeCapUsd",
                                Number(e.target.value),
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Firm Rake (%)</Label>
                          <Input
                            type="number"
                            className="font-mono tabular-nums"
                            value={activeRow.config.maxRakeCapPct}
                            onChange={(e) =>
                              handleUpdateFirmCap(
                                activeRow.config,
                                "maxRakeCapPct",
                                Number(e.target.value),
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Platform Rev-Share (%)</Label>
                          <Input
                            type="number"
                            className="font-mono tabular-nums"
                            value={activeRow.config.platformRevSharePct}
                            onChange={(e) =>
                              handleUpdateFirmCap(
                                activeRow.config,
                                "platformRevSharePct",
                                Number(e.target.value),
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Host Capacity (Seats)</Label>
                          <Input
                            type="number"
                            className="font-mono tabular-nums"
                            value={activeRow.config.maxCustomCapacityCap}
                            onChange={(e) =>
                              handleUpdateFirmCap(
                                activeRow.config,
                                "maxCustomCapacityCap",
                                Number(e.target.value),
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>

                    {/* Live 7-View Trader Portal Surface Preview */}
                    <div className="space-y-2.5 border-t border-border pt-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Trader Portal Surface Preview (7 Core Views)
                        </h3>
                        <span className="text-[11px] text-muted-foreground font-mono">
                          Updates live as Platform &amp; Firm toggles change
                        </span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                          {
                            label: "1. Battles Lobby",
                            route: "/battles",
                            unlocked: activeRow.config.moduleProvisioned && activeRow.config.provisionedSubModules.scheduled_tournaments,
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              activeRow.config.provisionedSubModules.scheduled_tournaments &&
                              activeRow.config.firmEnabledSubModules.scheduled_tournaments,
                          },
                          {
                            label: "2. Trading Arena",
                            route: "/arena",
                            unlocked:
                              activeRow.config.moduleProvisioned &&
                              (activeRow.config.provisionedSubModules.pvp_arena_duels ||
                                activeRow.config.provisionedSubModules.squad_battles),
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              ((activeRow.config.provisionedSubModules.pvp_arena_duels &&
                                activeRow.config.firmEnabledSubModules.pvp_arena_duels) ||
                                (activeRow.config.provisionedSubModules.squad_battles &&
                                  activeRow.config.firmEnabledSubModules.squad_battles)),
                          },
                          {
                            label: "3. Web Terminal",
                            route: "/terminal/:accountId",
                            unlocked: activeRow.config.moduleProvisioned && activeRow.config.provisionedSubModules.battle_web_terminal,
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              activeRow.config.provisionedSubModules.battle_web_terminal &&
                              activeRow.config.firmEnabledSubModules.battle_web_terminal,
                          },
                          {
                            label: "4. My Demo Accounts",
                            route: "/battles?tab=accounts",
                            unlocked:
                              activeRow.config.moduleProvisioned &&
                              (activeRow.config.provisionedSubModules.scheduled_tournaments ||
                                activeRow.config.provisionedSubModules.pvp_arena_duels),
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              (activeRow.config.firmEnabledSubModules.scheduled_tournaments ||
                                activeRow.config.firmEnabledSubModules.pvp_arena_duels),
                          },
                          {
                            label: "5. Season Leaders",
                            route: "/battles?tab=leaders",
                            unlocked: activeRow.config.moduleProvisioned && activeRow.config.provisionedSubModules.elo_season_leagues,
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              activeRow.config.provisionedSubModules.elo_season_leagues &&
                              activeRow.config.firmEnabledSubModules.elo_season_leagues,
                          },
                          {
                            label: "6. Host a Battle",
                            route: "/battles?tab=host",
                            unlocked: activeRow.config.moduleProvisioned && activeRow.config.provisionedSubModules.community_host_battles,
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              activeRow.config.provisionedSubModules.community_host_battles &&
                              activeRow.config.firmEnabledSubModules.community_host_battles,
                          },
                          {
                            label: "7. Wallet & Referrals",
                            route: "/battles?tab=wallet",
                            unlocked: activeRow.config.moduleProvisioned && activeRow.config.provisionedSubModules.battle_wallet_referrals,
                            live:
                              activeRow.config.moduleProvisioned &&
                              activeRow.config.firmEnabledForTraders &&
                              activeRow.config.provisionedSubModules.battle_wallet_referrals &&
                              activeRow.config.firmEnabledSubModules.battle_wallet_referrals,
                          },
                        ].map((surface) => (
                          <div
                            key={surface.label}
                            className="flex flex-col justify-between rounded-md border border-border bg-muted/25 px-3 py-2.5"
                          >
                            <div>
                              <p className="text-xs font-semibold text-foreground">{surface.label}</p>
                              <p className="text-[11px] font-mono text-muted-foreground">{surface.route}</p>
                            </div>
                            <div className="mt-2">
                              <StatusBadge
                                tone={surface.live ? "success" : surface.unlocked ? "warning" : "muted"}
                              >
                                {surface.live ? "Live" : surface.unlocked ? "Firm Off" : "Locked"}
                              </StatusBadge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* TAB 2: FIRM SUB-MODULE ACCESS REQUEST QUEUE */}
          <TabsContent value="requests" className="space-y-4">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Pending Prop Firm Enablement Requests ({pendingRequests.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Approving a sub-module request immediately unlocks it in the requesting firm&apos;s Prop Admin console.
                </p>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {pendingRequests.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                    No pending prop firm Battles requests right now.
                  </div>
                ) : (
                  pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {req.tenantName}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            · Requested by {req.requestedBy}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-foreground">
                          {req.requestType === "enable_module"
                            ? "Request: Provision Bynix Battles Module (Starter Suite)"
                            : req.requestType === "enable_sub_module" && req.subModuleId
                              ? `Request: Unlock Sub-Module — ${SUB_MODULE_LABELS[req.subModuleId]}`
                              : req.requestType === "raise_entry_cap"
                                ? `Request: Raise Max Entry Fee Cap to $${req.requestedValue ?? 500}`
                                : `Request: Raise Custom Battle Capacity to ${req.requestedValue ?? 500} seats`}
                        </p>
                        <p className="text-xs text-muted-foreground">{req.justification}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDecisionModal({ req, decision: "declined" });
                            setDecisionNote("");
                          }}
                        >
                          <XCircle className="mr-1.5 h-3.5 w-3.5" />
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setDecisionModal({ req, decision: "approved" });
                            setDecisionNote("Provisioned per firm growth tier.");
                          }}
                        >
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                          Approve & Unlock
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {historicalRequests.length > 0 && (
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <h3 className="text-sm font-semibold text-foreground">Decided Requests</h3>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {historicalRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-4 px-5 py-3 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-foreground">{req.tenantName}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          ·{" "}
                          {req.subModuleId
                            ? SUB_MODULE_LABELS[req.subModuleId]
                            : req.requestType.replace(/_/g, " ")}{" "}
                          · {req.reviewNote}
                        </span>
                      </div>
                      <StatusBadge
                        tone={req.status === "approved" ? "success" : "danger"}
                      >
                        {req.status === "approved" ? "Approved" : "Declined"}
                      </StatusBadge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* TAB 3: GLOBAL GUARDRAILS & 5 ANTI-ABUSE BASELINES */}
          <TabsContent value="global" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Global Commercial & ELO Parameters
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Default Starting Balance ($)</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultStartingBalanceUsd}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          defaultStartingBalanceUsd: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Entry Fee Ceiling ($)</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultMaxEntryFeeUsd}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          defaultMaxEntryFeeUsd: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Max Rake Ceiling (%)</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultMaxRakePct}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          defaultMaxRakePct: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Default Platform Rev-Share (%)</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultPlatformRevSharePct}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          defaultPlatformRevSharePct: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">ELO Starting Baseline</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.eloBaseline}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({ ...d, eloBaseline: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">ELO K-Factor</Label>
                    <Input
                      type="number"
                      className="font-mono tabular-nums"
                      value={globalDraft.eloKFactor}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({ ...d, eloKFactor: Number(e.target.value) }))
                      }
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      5 Mandatory Anti-Abuse & Fair-Play Baselines
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3.5 pt-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        1. Cross-Account Hedging Detection
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Flags opposite-side mirror positions across accounts in the same battle.
                      </p>
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.crossAccountHedgingDetection}
                      onCheckedChange={(v) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, crossAccountHedgingDetection: v },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        2. Multi-Account / Sybil Guard
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Enforces 1 active battle seat per user, device fingerprint, and IP subnet.
                      </p>
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.sybilOneEntryPerUserDeviceIp}
                      onCheckedChange={(v) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, sybilOneEntryPerUserDeviceIp: v },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        3. Latency Arbitrage & Tick-Scalp Guard
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Blocks sub-threshold news spikes & enforces min hold ({globalDraft.antiAbuse.minHoldSeconds}s).
                      </p>
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.latencyArbitrageTickScalpGuard}
                      onCheckedChange={(v) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, latencyArbitrageTickScalpGuard: v },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        4. Minimum Activity Requirement
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Requires closed trades before prize qualification ({globalDraft.antiAbuse.minTradesRequired}+ trades).
                      </p>
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.minimumActivityRequirement}
                      onCheckedChange={(v) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, minimumActivityRequirement: v },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        5. Mandatory End-of-Match Auto-Flatten
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Liquidates all open positions at market when the synchronized clock hits 00:00.
                      </p>
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.mandatoryEndOfMatchAutoFlatten}
                      onCheckedChange={(v) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, mandatoryEndOfMatchAutoFlatten: v },
                        }))
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="flex justify-end">
              <Button onClick={handleSaveGlobalBaselines}>Save Global Baselines</Button>
            </div>
          </TabsContent>

          {/* TAB 4: FLEET OVERSIGHT & INTEGRITY DESK */}
          <TabsContent value="integrity" className="space-y-4">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Active Fleet Tournaments ({tournaments.length})
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {tournaments.map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{tr.title}</p>
                        <p className="text-xs text-muted-foreground font-mono tabular-nums">
                          {tr.participantsCount}/{tr.maxCapacity} seats · ${tr.prizePoolUsd.toLocaleString()} pool ·{" "}
                          {tr.entryFeeUsd === 0 ? "Free" : `$${tr.entryFeeUsd} entry`}
                        </p>
                      </div>
                      <StatusBadge
                        tone={tr.status === "live" ? "success" : tr.status === "coming_soon" ? "warning" : "muted"}
                      >
                        {tr.status.replace("_", " ")}
                      </StatusBadge>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Swords className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Escalated Anti-Abuse Integrity Flags ({integrityFlags.length})
                    </h2>
                  </div>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {integrityFlags.map((flag) => (
                    <div key={flag.id} className="space-y-2 px-4 py-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {flag.traderHandle} ·{" "}
                          <span className="font-mono text-xs text-muted-foreground">
                            {flag.accountCode}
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
                            onClick={() => handleResolveFlag(flag.id, "cleared")}
                          >
                            Clear Account
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleResolveFlag(flag.id, "disqualified")}
                          >
                            Disqualify & Void
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Active PvP & Squad Arena Rooms ({arenaRooms.length})
                </h2>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {arenaRooms.map((room) => (
                  <div key={room.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div>
                      <span className="font-semibold text-foreground">{room.title}</span>
                      <span className="text-muted-foreground font-mono">
                        {" "}
                        · Code {room.partyCode} · ${room.entryFeeUsd} entry · ${room.potUsd} pot
                      </span>
                    </div>
                    <StatusBadge
                      tone={room.status === "live" ? "success" : "warning"}
                    >
                      {room.status}
                    </StatusBadge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      <Dialog open={Boolean(decisionModal)} onOpenChange={(o) => !o && setDecisionModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decisionModal?.decision === "approved"
                ? "Approve & Provision Battles Request"
                : "Decline Battles Request"}
            </DialogTitle>
            <DialogDescription>
              {decisionModal?.req.tenantName} — {decisionModal?.req.justification}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="decision-note" className="text-xs">
              Super Admin Audit Note
            </Label>
            <Textarea
              id="decision-note"
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder="Document approval terms or decline reason..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionModal?.decision === "approved" ? "default" : "destructive"}
              onClick={handleConfirmDecision}
            >
              {decisionModal?.decision === "approved" ? "Confirm Approval" : "Confirm Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={pendingGlobalState !== null}
        onOpenChange={(open) => !open && setPendingGlobalState(null)}
        actionKey={pendingGlobalState ? "battles.global_resumed" : "battles.global_paused"}
        title={
          pendingGlobalState
            ? "Resume Bynix Battles Globally"
            : "Pause Bynix Battles Globally"
        }
        consequence={
          pendingGlobalState
            ? "Restores live access to enabled Battles sub-modules across all provisioned prop firms and trader portals."
            : "Immediately suspends all tournaments, PvP arena rooms, and trader battle entry points fleet-wide."
        }
        blastRadius={[
          `${metrics.provisionedFirms} provisioned prop firm${metrics.provisionedFirms === 1 ? "" : "s"} affected immediately`,
          `${tournaments.length} fleet tournaments and ${arenaRooms.length} arena rooms impacted`,
          "Recorded as a step-up 2FA audit event",
        ]}
        confirmPhrase={pendingGlobalState === false ? "PAUSE" : undefined}
        requireReason
        onExecute={(reason) => {
          if (pendingGlobalState !== null) {
            handleToggleGlobalMaster(pendingGlobalState, reason);
          }
          setPendingGlobalState(null);
        }}
      />
    </Page>
  );
}
