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

import { useEffect, useMemo, useState } from "react";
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
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useConfigEcosystem,
  saveBattleGlobalCaps,
  saveBattleFirmCap,
} from "@/lib/platform/config-ecosystem-store";
import { useBattlesSuiteState } from "@/lib/platform/battle-arena-hook";
import { cn } from "@/lib/utils";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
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
  Download,
  Layers,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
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

interface FirmCapDraft {
  maxEntryFeeCapUsd: string;
  maxRakeCapPct: string;
  platformRevSharePct: string;
  maxCustomCapacityCap: string;
}

interface PendingSensitiveBattleAction {
  actionKey: "battles.global_update" | "battles.firm_cap";
  title: string;
  consequence: string;
  blastRadius: string[];
  confirmPhrase?: string;
  tenantId?: string;
  approvalPayload: Record<string, unknown>;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  execute: (reason: string) => void;
}

export function BattleArenaModulePage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Super Admin";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants();
  const suiteState = useBattlesSuiteState();
  const { battleCaps } = useConfigEcosystem();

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
  const [pendingAction, setPendingAction] = useState<PendingSensitiveBattleAction | null>(null);

  // Local draft for Global Guardrails & 5 Anti-Abuse Baselines (re-synced on hydration when not dirty)
  const [isGlobalDirty, setIsGlobalDirty] = useState(false);
  const [globalDraft, setGlobalDraft] = useState(() => ({
    defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
    defaultMaxRakePct: globalPolicy.defaultMaxRakePct,
    defaultStartingBalanceUsd: globalPolicy.defaultStartingBalanceUsd,
    eloBaseline: globalPolicy.eloBaseline,
    eloKFactor: globalPolicy.eloKFactor,
    defaultPlatformRevSharePct: globalPolicy.defaultPlatformRevSharePct,
    antiAbuse: { ...globalPolicy.defaultAntiAbuse },
  }));

  useEffect(() => {
    if (isGlobalDirty) return;
    setGlobalDraft({
      defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
      defaultMaxRakePct: globalPolicy.defaultMaxRakePct,
      defaultStartingBalanceUsd: globalPolicy.defaultStartingBalanceUsd,
      eloBaseline: globalPolicy.eloBaseline,
      eloKFactor: globalPolicy.eloKFactor,
      defaultPlatformRevSharePct: globalPolicy.defaultPlatformRevSharePct,
      antiAbuse: { ...globalPolicy.defaultAntiAbuse },
    });
  }, [globalPolicy, battleCaps.updatedAt, isGlobalDirty]);

  // Local draft for Per-Firm Ceilings — never commit on every keystroke!
  const [firmCapDirty, setFirmCapDirty] = useState(false);
  const [firmCapDraft, setFirmCapDraft] = useState<FirmCapDraft>(() => ({
    maxEntryFeeCapUsd: String(activeRow?.config.maxEntryFeeCapUsd ?? 100),
    maxRakeCapPct: String(activeRow?.config.maxRakeCapPct ?? 10),
    platformRevSharePct: String(activeRow?.config.platformRevSharePct ?? 20),
    maxCustomCapacityCap: String(activeRow?.config.maxCustomCapacityCap ?? 100),
  }));

  useEffect(() => {
    if (!activeRow) return;
    setFirmCapDraft({
      maxEntryFeeCapUsd: String(activeRow.config.maxEntryFeeCapUsd),
      maxRakeCapPct: String(activeRow.config.maxRakeCapPct),
      platformRevSharePct: String(activeRow.config.platformRevSharePct),
      maxCustomCapacityCap: String(activeRow.config.maxCustomCapacityCap),
    });
    setFirmCapDirty(false);
  }, [activeRow?.tenant.id]);

  const updateGlobalDraft = (updater: (prev: typeof globalDraft) => typeof globalDraft) => {
    if (isReadOnly) return;
    setGlobalDraft(updater);
    setIsGlobalDirty(true);
  };

  const updateFirmCapField = (field: keyof FirmCapDraft, value: string) => {
    if (isReadOnly) return;
    setFirmCapDraft((prev) => ({ ...prev, [field]: value }));
    setFirmCapDirty(true);
  };

  const metrics = useMemo(() => {
    const provisionedFirms = tenantRows.filter((r) => r.config.moduleProvisioned).length;
    const totalSubSeats = tenantRows.reduce((sum, r) => sum + r.provisionedCount, 0);
    const pendingReqs = requests.filter((r) => r.status === "pending").length;
    const openFlags = integrityFlags.filter((f) => f.status === "open").length;
    return { provisionedFirms, totalSubSeats, pendingReqs, openFlags };
  }, [tenantRows, requests, integrityFlags]);

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const historicalRequests = requests.filter((r) => r.status !== "pending");

  const requestToggleGlobalMaster = (nextEnabled: boolean) => {
    if (isReadOnly) return;
    setPendingAction({
      actionKey: "battles.global_update",
      title: nextEnabled ? "Resume Bynix Battles Globally" : "Pause Bynix Battles Globally",
      consequence: nextEnabled
        ? "Restores live access to enabled Battles sub-modules across all provisioned prop firms and trader portals."
        : "Immediately suspends all tournaments, PvP arena rooms, and trader battle entry points fleet-wide.",
      blastRadius: [
        `${metrics.provisionedFirms} provisioned prop firm${metrics.provisionedFirms === 1 ? "" : "s"} affected immediately`,
        `${tournaments.length} fleet tournaments and ${arenaRooms.length} arena rooms impacted`,
        "Mirrored into Config Ecosystem store and audited",
      ],
      confirmPhrase: nextEnabled ? undefined : "PAUSE",
      approvalPayload: { patch: { paused: !nextEnabled } },
      beforeState: { globalBattlesEnabled: globalPolicy.globalBattlesEnabled, paused: battleCaps.paused },
      afterState: { globalBattlesEnabled: nextEnabled, paused: !nextEnabled },
      execute: (reason) => {
        updatePlatformBattlesGlobalPolicy({ globalBattlesEnabled: nextEnabled });
        saveBattleGlobalCaps({ paused: !nextEnabled }, actor, reason);
        recordAudit({
          actor,
          action: nextEnabled ? "battles.global_resumed" : "battles.global_paused",
          target: "platform:bynix-battles",
          severity: nextEnabled ? "info" : "warning",
          detail: `${nextEnabled ? "Resumed" : "Paused"} Bynix Battles globally.${reason ? ` Reason: ${reason}` : ""}`,
        });
        toast({
          title: nextEnabled ? "Bynix Battles active globally" : "Bynix Battles paused globally",
          description: nextEnabled
            ? "Provisioned prop firms and traders have live access to enabled sub-modules."
            : "All tournaments, arena rooms, and trader battle entry points are suspended.",
        });
      },
    });
  };

  const handleToggleFirmModule = (cfg: TenantBattlesSuiteConfig, nextProvisioned: boolean) => {
    if (isReadOnly) return;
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
    if (isReadOnly) return;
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
    if (isReadOnly) return;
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
    setFirmCapDraft((prev) => ({
      ...prev,
      maxEntryFeeCapUsd: String(capDefaults.maxEntryFeeCapUsd),
      maxCustomCapacityCap: String(capDefaults.maxCustomCapacityCap),
    }));
    setFirmCapDirty(false);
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

  const handleRequestSaveFirmCaps = (cfg: TenantBattlesSuiteConfig) => {
    if (isReadOnly) return;
    const entryFee = Number(firmCapDraft.maxEntryFeeCapUsd);
    const rakePct = Number(firmCapDraft.maxRakeCapPct);
    const revSharePct = Number(firmCapDraft.platformRevSharePct);
    const capacity = Number(firmCapDraft.maxCustomCapacityCap);

    if (
      !Number.isFinite(entryFee) || entryFee < 0 ||
      !Number.isFinite(rakePct) || rakePct < 0 || rakePct > 50 ||
      !Number.isFinite(revSharePct) || revSharePct < 0 || revSharePct > 50 ||
      !Number.isFinite(capacity) || capacity < 10 || capacity > 10000
    ) {
      toast({
        title: "Invalid ceiling values",
        description: "Check entry fee (>=0), rake/rev-share (0-50%), and seat capacity (10-10000).",
        variant: "destructive",
      });
      return;
    }

    const nextEntry = Math.round(entryFee);
    const nextCap = Math.round(capacity);
    setPendingAction({
      actionKey: "battles.firm_cap",
      title: `Save Battle Arena ceilings — ${cfg.tenantName}`,
      consequence: `Applies updated entry fee, rake, rev-share, and seat capacity ceilings for ${cfg.tenantName} and persists to Config Ecosystem store.`,
      blastRadius: [
        `Tenant: ${cfg.tenantName} (${cfg.tenantId})`,
        `Seat capacity cap: ${nextCap} seats`,
        `Entry fee ceiling: $${nextEntry}`,
      ],
      tenantId: cfg.tenantId,
      approvalPayload: { tenantId: cfg.tenantId, cap: nextCap },
      beforeState: {
        maxEntryFeeCapUsd: cfg.maxEntryFeeCapUsd,
        maxRakeCapPct: cfg.maxRakeCapPct,
        platformRevSharePct: cfg.platformRevSharePct,
        maxCustomCapacityCap: cfg.maxCustomCapacityCap,
      },
      afterState: {
        maxEntryFeeCapUsd: nextEntry,
        maxRakeCapPct: rakePct,
        platformRevSharePct: revSharePct,
        maxCustomCapacityCap: nextCap,
      },
      execute: (reason) => {
        updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
          maxEntryFeeCapUsd: nextEntry,
          maxRakeCapPct: rakePct,
          platformRevSharePct: revSharePct,
          maxCustomCapacityCap: nextCap,
        });
        saveBattleFirmCap(cfg.tenantId, nextCap, actor, reason);
        setFirmCapDirty(false);
        toast({
          title: `Saved ceilings for ${cfg.tenantName}`,
          description: `Updated seat cap (${nextCap}), entry cap ($${nextEntry}), and rev-share (${revSharePct}%).`,
        });
      },
    });
  };

  const handleResetFirmCaps = (cfg: TenantBattlesSuiteConfig) => {
    setFirmCapDraft({
      maxEntryFeeCapUsd: String(cfg.maxEntryFeeCapUsd),
      maxRakeCapPct: String(cfg.maxRakeCapPct),
      platformRevSharePct: String(cfg.platformRevSharePct),
      maxCustomCapacityCap: String(cfg.maxCustomCapacityCap),
    });
    setFirmCapDirty(false);
  };

  const handleConfirmDecision = () => {
    if (!decisionModal || isReadOnly) return;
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

  const handleRequestSaveGlobalBaselines = () => {
    if (isReadOnly) return;
    const nextEntry = Math.max(0, Number(globalDraft.defaultMaxEntryFeeUsd));
    const nextRake = Math.max(0, Math.min(25, Number(globalDraft.defaultMaxRakePct)));
    const nextBal = Math.max(1000, Number(globalDraft.defaultStartingBalanceUsd));
    const nextEloBase = Math.max(800, Number(globalDraft.eloBaseline));
    const nextEloK = Math.max(8, Math.min(64, Number(globalDraft.eloKFactor)));
    const nextRevShare = Math.max(0, Math.min(60, Number(globalDraft.defaultPlatformRevSharePct)));

    setPendingAction({
      actionKey: "battles.global_update",
      title: "Save Global Bynix Battles Baselines",
      consequence:
        "Propagates updated commercial ceilings, ELO K-factor, and mandatory anti-abuse defaults across all tenants.",
      blastRadius: [
        `${metrics.provisionedFirms} provisioned prop firm(s)`,
        "Mirrors entry cap into Config Ecosystem store",
      ],
      approvalPayload: {
        patch: {
          globalEntryCapUsd: nextEntry,
        },
      },
      beforeState: {
        defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
        defaultMaxRakePct: globalPolicy.defaultMaxRakePct,
        defaultStartingBalanceUsd: globalPolicy.defaultStartingBalanceUsd,
        eloBaseline: globalPolicy.eloBaseline,
        eloKFactor: globalPolicy.eloKFactor,
        defaultPlatformRevSharePct: globalPolicy.defaultPlatformRevSharePct,
      },
      afterState: {
        defaultMaxEntryFeeUsd: nextEntry,
        defaultMaxRakePct: nextRake,
        defaultStartingBalanceUsd: nextBal,
        eloBaseline: nextEloBase,
        eloKFactor: nextEloK,
        defaultPlatformRevSharePct: nextRevShare,
      },
      execute: (reason) => {
        updatePlatformBattlesGlobalPolicy({
          defaultMaxEntryFeeUsd: nextEntry,
          defaultMaxRakePct: nextRake,
          defaultStartingBalanceUsd: nextBal,
          eloBaseline: nextEloBase,
          eloKFactor: nextEloK,
          defaultPlatformRevSharePct: nextRevShare,
          defaultAntiAbuse: globalDraft.antiAbuse,
        });
        saveBattleGlobalCaps({ globalEntryCapUsd: nextEntry }, actor, reason);
        setIsGlobalDirty(false);
        toast({
          title: "Global Battles baselines saved",
          description: "All ceilings and automated fair-play guardrails propagated across tenants.",
        });
      },
    });
  };

  const handleResolveFlag = (flagId: string, resolution: "cleared" | "disqualified") => {
    if (isReadOnly) return;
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

  const handleExportCsv = () => {
    exportToCsv(
      tenantRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenant.id },
        { key: "tenantName", header: "Firm Name", value: (r) => r.tenant.name },
        { key: "provisioned", header: "Module Provisioned", value: (r) => (r.config.moduleProvisioned ? "Yes" : "No") },
        { key: "subModules", header: "Provisioned Sub-Modules", value: (r) => r.provisionedCount },
        { key: "firmLive", header: "Live for Traders", value: (r) => r.firmLiveCount },
        { key: "maxEntry", header: "Max Entry Fee ($)", value: (r) => r.config.maxEntryFeeCapUsd },
        { key: "maxRake", header: "Max Rake (%)", value: (r) => r.config.maxRakeCapPct },
        { key: "revShare", header: "Platform Rev-Share (%)", value: (r) => r.config.platformRevSharePct },
        { key: "maxSeats", header: "Max Capacity", value: (r) => r.config.maxCustomCapacityCap },
      ],
      `battle-arena-matrix-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  !globalPolicy.globalBattlesEnabled
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    !globalPolicy.globalBattlesEnabled
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {globalPolicy.globalBattlesEnabled ? "Global Battles Engine Live" : "Global Battles Engine Paused"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Bynix Battles — Provisioning &amp; Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Provision the Battles module and its 7 granular sub-modules per prop firm, approve access requests, and enforce cross-firm anti-abuse baselines.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1">
              <span className="text-xs font-medium text-muted-foreground">Global Engine</span>
              <Switch
                checked={globalPolicy.globalBattlesEnabled}
                disabled={isReadOnly}
                onCheckedChange={(next) => requestToggleGlobalMaster(next)}
                aria-label="Global Bynix Battles switch"
              />
              <span className="text-xs font-semibold text-foreground">
                {globalPolicy.globalBattlesEnabled ? "Live" : "Paused"}
              </span>
            </div>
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
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {!globalPolicy.globalBattlesEnabled && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <p className="text-sm text-foreground">
                Bynix Battles is paused globally. Traders across all prop firms see a maintenance lock until resumed.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => requestToggleGlobalMaster(true)}
            >
              Resume Globally
            </Button>
          </div>
        )}

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Battle arena metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Provisioned Prop Firms</span>
              <Building2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.provisionedFirms} / {tenantRows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tenants with Battles enabled
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Sub-Module Seats</span>
              <Layers className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.totalSubSeats} / {tenantRows.length * 7}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Granular sub-modules unlocked
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Access Requests</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.pendingReqs}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Awaiting Super Admin approval
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open Anti-Abuse Flags</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.openFlags > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.openFlags}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Hedging, Sybil &amp; tick-scalp alerts
            </p>
          </div>
        </section>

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
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors ${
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
                          disabled={isReadOnly}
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
                        disabled={isReadOnly}
                        onClick={() => handleApplyPreset(activeRow.config, "starter")}
                      >
                        Starter (3 Sub-Modules)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isReadOnly}
                        onClick={() => handleApplyPreset(activeRow.config, "growth")}
                      >
                        Growth (5 Sub-Modules)
                      </Button>
                      <Button
                        size="sm"
                        variant="default"
                        disabled={isReadOnly}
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
                                  disabled={isReadOnly}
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

                    {/* Commercial & Safety Ceilings (local draft + Save button — no keystroke clamping) */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Per-Firm Ceilings &amp; Revenue Share
                        </h3>
                        <div className="flex items-center gap-2">
                          {firmCapDirty ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isReadOnly}
                              className="h-7 text-xs"
                              onClick={() => handleResetFirmCaps(activeRow.config)}
                            >
                              Reset
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            disabled={isReadOnly || !firmCapDirty}
                            className="h-7 gap-1.5 text-xs"
                            onClick={() => handleRequestSaveFirmCaps(activeRow.config)}
                          >
                            <Save className="h-3 w-3" /> Save Firm Caps
                          </Button>
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Entry Fee Cap ($)</Label>
                          <Input
                            type="number"
                            disabled={isReadOnly}
                            className="font-mono tabular-nums"
                            value={firmCapDraft.maxEntryFeeCapUsd}
                            onChange={(e) => updateFirmCapField("maxEntryFeeCapUsd", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Firm Rake (%)</Label>
                          <Input
                            type="number"
                            disabled={isReadOnly}
                            className="font-mono tabular-nums"
                            value={firmCapDraft.maxRakeCapPct}
                            onChange={(e) => updateFirmCapField("maxRakeCapPct", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Platform Rev-Share (%)</Label>
                          <Input
                            type="number"
                            disabled={isReadOnly}
                            className="font-mono tabular-nums"
                            value={firmCapDraft.platformRevSharePct}
                            onChange={(e) => updateFirmCapField("platformRevSharePct", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Max Host Capacity (Seats)</Label>
                          <Input
                            type="number"
                            disabled={isReadOnly}
                            className="font-mono tabular-nums"
                            value={firmCapDraft.maxCustomCapacityCap}
                            onChange={(e) => updateFirmCapField("maxCustomCapacityCap", e.target.value)}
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
                          disabled={isReadOnly}
                          onClick={() => {
                            setDecisionModal({ req, decision: "declined" });
                            setDecisionNote("");
                          }}
                        >
                          <XCircle className="me-1.5 h-3.5 w-3.5" />
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          disabled={isReadOnly}
                          onClick={() => {
                            setDecisionModal({ req, decision: "approved" });
                            setDecisionNote("Provisioned per firm growth tier.");
                          }}
                        >
                          <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                          Approve &amp; Unlock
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
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultStartingBalanceUsd}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultMaxEntryFeeUsd}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultMaxRakePct}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.defaultPlatformRevSharePct}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.eloBaseline}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({ ...d, eloBaseline: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">ELO K-Factor</Label>
                    <Input
                      type="number"
                      disabled={isReadOnly}
                      className="font-mono tabular-nums"
                      value={globalDraft.eloKFactor}
                      onChange={(e) =>
                        updateGlobalDraft((d) => ({ ...d, eloKFactor: Number(e.target.value) }))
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
                      disabled={isReadOnly}
                      checked={globalDraft.antiAbuse.crossAccountHedgingDetection}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      checked={globalDraft.antiAbuse.sybilOneEntryPerUserDeviceIp}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, sybilOneEntryPerUserDeviceIp: v },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        3. Latency Arbitrage &amp; Tick-Scalp Guard
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Blocks sub-threshold news spikes &amp; enforces min hold ({globalDraft.antiAbuse.minHoldSeconds}s).
                      </p>
                    </div>
                    <Switch
                      disabled={isReadOnly}
                      checked={globalDraft.antiAbuse.latencyArbitrageTickScalpGuard}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      checked={globalDraft.antiAbuse.minimumActivityRequirement}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((d) => ({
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
                      disabled={isReadOnly}
                      checked={globalDraft.antiAbuse.mandatoryEndOfMatchAutoFlatten}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((d) => ({
                          ...d,
                          antiAbuse: { ...d.antiAbuse, mandatoryEndOfMatchAutoFlatten: v },
                        }))
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="flex justify-end gap-2">
              {isGlobalDirty ? (
                <Button
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => setIsGlobalDirty(false)}
                >
                  Discard Changes
                </Button>
              ) : null}
              <Button disabled={isReadOnly} onClick={handleRequestSaveGlobalBaselines}>
                Save Global Baselines
              </Button>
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
                            disabled={isReadOnly}
                            onClick={() => handleResolveFlag(flag.id, "cleared")}
                          >
                            Clear Account
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={isReadOnly}
                            onClick={() => handleResolveFlag(flag.id, "disqualified")}
                          >
                            Disqualify &amp; Void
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
        open={pendingAction !== null}
        onOpenChange={(open) => !open && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "battles.global_update"}
        title={pendingAction?.title ?? "Update Bynix Battles policy"}
        consequence={pendingAction?.consequence ?? "Applies Battle Arena governance update."}
        blastRadius={pendingAction?.blastRadius}
        confirmPhrase={pendingAction?.confirmPhrase}
        tenantId={pendingAction?.tenantId}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
          setPendingAction(null);
        }}
      />
    </Page>
  );
}
