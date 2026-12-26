"use client";

/**
 * Web Trading Terminal Governance — Platform Super Admin
 *
 * Terra Operations Control Plane surface enabling Platform Super Admin to:
 *  - Enable or disable the built-in Web Trading Terminal per prop firm (tenant)
 *  - Engage a fleet-wide close-only kill switch via two-operator approval
 *  - Apply curated terminal tier presets with before/after diff preview
 *  - Selectively provision individual Web Terminal features per firm
 *  - Lock specific features ON or OFF with a required compliance/plan reason
 *  - Enforce platform-level guardrails (max order lots, max open positions,
 *    and emergency close-only lock) with explicit validation
 *  - Inspect firm-side guardrails (close-only, SL requirement, timeframe, banner)
 *    plus last updated metadata
 *  - Review and approve or decline prop firm activation and feature requests
 */

import { useEffect, useMemo, useState } from "react";
import {
  TERMINAL_FEATURE_CATALOG,
  TERMINAL_FEATURE_CATEGORY_LABELS,
  TERMINAL_PRESETS,
  applyPlatformTerminalPreset,
  decideTerminalFeatureRequest,
  getTerminalFeatureCatalogItem,
  resolveEffectiveTerminalPolicy,
  updatePlatformTerminalTenantConfig,
  type TenantTerminalFeatureState,
  type TenantTerminalGovernanceConfig,
  type TerminalFeatureAccessRequest,
  type TerminalFeatureCategory,
  type TerminalFeatureId,
  type TerminalRequestTarget,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useFleetTerminalGovernance,
  useTenantTerminalGovernance,
  useTerminalAccessRequests,
} from "@/lib/platform/terminal-governance-hook";
import { cn } from "@/lib/utils";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Inbox,
  Lock,
  LockOpen,
  Megaphone,
  Monitor,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from "lucide-react";

type CategoryFilter = "all" | TerminalFeatureCategory;
type RequestStatusFilter = "all" | "pending" | "approved" | "declined";
type FleetStatusFilter = "all" | "enabled" | "disabled" | "close_only";

function formatRequestTarget(target: TerminalRequestTarget): string {
  if (target === "__terminal_activation__") {
    return "Web Trading Terminal Activation";
  }
  return getTerminalFeatureCatalogItem(target).label;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return "Not recorded";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d) + " UTC";
}

interface PendingSensitiveState {
  actionKey: string;
  title: string;
  consequence: string;
  blastRadius: string[];
  confirmPhrase?: string;
  twoOperator?: boolean;
  approvalPayload?: unknown;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  tenantId?: string;
  execute: (reason: string) => void;
}

interface FleetTableRow {
  tenantId: string;
  tenantName: string;
  plan: string;
  cfg?: TenantTerminalGovernanceConfig;
  policy: ReturnType<typeof resolveEffectiveTerminalPolicy> | null;
}

/* -------------------------------------------------------------------------- */
/* Reusable Per-Tenant Web Terminal Governance Workbench                       */
/* -------------------------------------------------------------------------- */

export function TenantTradingTerminalWorkspace({
  tenantId,
  tenantName,
  compact = false,
  onOpenTenantDetail,
}: {
  tenantId: string;
  tenantName: string;
  compact?: boolean;
  onOpenTenantDetail?: () => void;
}) {
  const { user } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const { config, policy } = useTenantTerminalGovernance(tenantId);

  const resolvedTierPreset = TERMINAL_PRESETS.some((p) => p.id === config.platformTier)
    ? config.platformTier
    : "pro";

  const [selectedPreset, setSelectedPreset] = useState<string>(resolvedTierPreset);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [maxLotsDraft, setMaxLotsDraft] = useState<string>(String(config.platformMaxOrderLots));
  const [maxPosDraft, setMaxPosDraft] = useState<string>(String(config.platformMaxOpenPositions));
  const [notesDraft, setNotesDraft] = useState<string>(config.platformNotes ?? "");
  const [ceilingError, setCeilingError] = useState<string | null>(null);

  // Sync local drafts when tenant or persisted config values change
  const syncKey = `${tenantId}:${config.platformTier}:${config.platformMaxOrderLots}:${config.platformMaxOpenPositions}:${config.platformNotes ?? ""}`;
  useEffect(() => {
    setMaxLotsDraft(String(config.platformMaxOrderLots));
    setMaxPosDraft(String(config.platformMaxOpenPositions));
    setNotesDraft(config.platformNotes ?? "");
    setSelectedPreset(
      TERMINAL_PRESETS.some((p) => p.id === config.platformTier) ? config.platformTier : "pro",
    );
    setCeilingError(null);
  }, [syncKey, config.platformMaxOrderLots, config.platformMaxOpenPositions, config.platformNotes, config.platformTier]);

  // Lock reason dialog state
  const [lockTarget, setLockTarget] = useState<TenantTerminalFeatureState | null>(null);
  const [lockReasonDraft, setLockReasonDraft] = useState("");
  const [lockError, setLockError] = useState<string | null>(null);

  // Gated sensitive action dialog state
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === "all") return [...TERMINAL_FEATURE_CATALOG];
    return TERMINAL_FEATURE_CATALOG.filter((item) => item.category === categoryFilter);
  }, [categoryFilter]);

  const executeMasterTerminal = (nextEnabled: boolean, reason?: string) => {
    updatePlatformTerminalTenantConfig(
      tenantId,
      { platformTerminalEnabled: nextEnabled },
      actor,
    );
    recordAudit({
      actor,
      action: nextEnabled
        ? "trading_terminal.enabled"
        : "trading_terminal.disabled",
      target: `${tenantId}:web-terminal`,
      tenantId,
      severity: nextEnabled ? "info" : "warning",
      detail: nextEnabled
        ? `Enabled Web Trading Terminal entitlement for ${tenantName}.`
        : `Disabled Web Trading Terminal entitlement for ${tenantName}; trader access suspended.${reason ? ` Reason: ${reason}` : ""}`,
    });
    toast({
      title: nextEnabled
        ? `Web Terminal enabled for ${tenantName}`
        : `Web Terminal disabled for ${tenantName}`,
      description: nextEnabled
        ? "Prop Firm Admin can now manage their provisioned terminal features."
        : "Traders at this firm can no longer launch the built-in Web Terminal.",
    });
  };

  const handleToggleMasterTerminal = (nextEnabled: boolean) => {
    if (!canManage) return;
    if (nextEnabled) {
      executeMasterTerminal(true);
      return;
    }
    setPendingAction({
      actionKey: "trading_terminal.disabled",
      title: `Disable Web Trading Terminal — ${tenantName}`,
      consequence: `Immediately revokes built-in Web Trading Terminal access for ${tenantName} and all active traders at this firm.`,
      blastRadius: [
        `${policy.effectiveEnabledCount} active trader capabilities become unreachable`,
        "Prop Firm Admin cannot override this platform-level shutoff",
        "Existing open positions remain active on the broker server",
      ],
      tenantId,
      beforeState: {
        tenant: tenantName,
        platformTerminalEnabled: true,
        effectiveEnabledFeatures: policy.effectiveEnabledCount,
      },
      afterState: {
        tenant: tenantName,
        platformTerminalEnabled: false,
        effectiveEnabledFeatures: 0,
      },
      execute: (reason) => executeMasterTerminal(false, reason),
    });
  };

  const handleToggleCloseOnlyLock = (nextLocked: boolean) => {
    if (!canManage) return;
    setPendingAction({
      actionKey: nextLocked
        ? "trading_terminal.close_only_locked"
        : "trading_terminal.close_only_released",
      title: nextLocked
        ? `Engage Emergency Close-Only Lock — ${tenantName}`
        : `Release Platform Close-Only Lock — ${tenantName}`,
      consequence: nextLocked
        ? `Blocks all new order entries on ${tenantName}'s Web Terminal while still permitting position exits.`
        : `Removes the platform close-only override on ${tenantName}. Firm-side close-only settings remain respected.`,
      blastRadius: [
        nextLocked
          ? "Traders can only reduce or close open positions until released"
          : config.firmCloseOnlyMode
            ? "Note: Firm-side close-only mode is still ON and will keep restricting new entries"
            : "Normal order entry resumes immediately for entitled traders",
        "Firm administrators cannot clear a platform-level close-only lock",
      ],
      tenantId,
      beforeState: {
        platformCloseOnlyLock: config.platformCloseOnlyLock,
        firmCloseOnlyMode: config.firmCloseOnlyMode,
        effectiveCloseOnly: policy.closeOnlyMode,
      },
      afterState: {
        platformCloseOnlyLock: nextLocked,
        firmCloseOnlyMode: config.firmCloseOnlyMode,
        effectiveCloseOnly: nextLocked || config.firmCloseOnlyMode,
      },
      execute: (reason) => {
        updatePlatformTerminalTenantConfig(
          tenantId,
          { platformCloseOnlyLock: nextLocked },
          actor,
        );
        recordAudit({
          actor,
          action: nextLocked
            ? "trading_terminal.close_only_locked"
            : "trading_terminal.close_only_released",
          target: `${tenantId}:web-terminal`,
          tenantId,
          severity: nextLocked ? "warning" : "info",
          detail: `${nextLocked ? "Activated" : "Released"} Platform emergency Close-Only lock on ${tenantName}. Reason: ${reason}`,
        });
        toast({
          title: nextLocked ? "Platform Close-Only Lock Active" : "Platform Close-Only Released",
          description: nextLocked
            ? `Traders at ${tenantName} can only reduce or close positions until released.`
            : `${tenantName}'s firm-level execution mode has been restored.`,
        });
      },
    });
  };

  const handleApplyPreset = () => {
    if (!canManage) return;
    const preset = TERMINAL_PRESETS.find((p) => p.id === selectedPreset);
    if (!preset) return;

    const currentProvisioned = TERMINAL_FEATURE_CATALOG.filter(
      (f) => config.features[f.id].platformProvisioned,
    ).map((f) => f.id);
    const nextSet = new Set<TerminalFeatureId>(preset.provisioned);
    const added = preset.provisioned.filter((id) => !currentProvisioned.includes(id));
    const removed = currentProvisioned.filter((id) => !nextSet.has(id));

    setPendingAction({
      actionKey: "trading_terminal.preset_applied",
      title: `Apply "${preset.label}" Preset — ${tenantName}`,
      consequence: `Replaces ${tenantName}'s provisioned feature matrix, lock policy, and risk ceilings with the ${preset.label} blueprint.`,
      blastRadius: [
        `${added.length} feature(s) added, ${removed.length} feature(s) removed`,
        `Max order lots: ${config.platformMaxOrderLots} to ${preset.maxOrderLots}`,
        `Max open positions: ${config.platformMaxOpenPositions} to ${preset.maxOpenPositions}`,
      ],
      tenantId,
      beforeState: {
        tier: config.platformTier,
        provisionedCount: currentProvisioned.length,
        maxOrderLots: config.platformMaxOrderLots,
        maxOpenPositions: config.platformMaxOpenPositions,
        lockedFeatures: policy.lockedCount,
      },
      afterState: {
        tier: preset.tier,
        provisionedCount: preset.provisioned.length,
        maxOrderLots: preset.maxOrderLots,
        maxOpenPositions: preset.maxOpenPositions,
        lockedOn: preset.lockedOn?.length ?? 0,
        lockedOff: preset.lockedOff?.length ?? 0,
      },
      execute: (reason) => {
        applyPlatformTerminalPreset(tenantId, preset.id, actor);
        recordAudit({
          actor,
          action: "trading_terminal.preset_applied",
          target: `${tenantId}:${preset.id}`,
          tenantId,
          severity: removed.length > 0 ? "warning" : "info",
          detail: `Applied "${preset.label}" preset to ${tenantName} (+${added.length}/-${removed.length} features). Reason: ${reason}`,
        });
        toast({
          title: `Preset applied to ${tenantName}`,
          description: `${preset.label} provisioned ${preset.provisioned.length} terminal features.`,
        });
      },
    });
  };

  const handleProvisionFeature = (
    featureId: TerminalFeatureId,
    nextProvisioned: boolean,
  ) => {
    if (!canManage) return;
    const item = getTerminalFeatureCatalogItem(featureId);
    updatePlatformTerminalTenantConfig(
      tenantId,
      {
        platformTier: "custom",
        featureUpdates: {
          [featureId]: { platformProvisioned: nextProvisioned },
        },
      },
      actor,
    );
    recordAudit({
      actor,
      action: nextProvisioned
        ? "trading_terminal.feature_provisioned"
        : "trading_terminal.feature_deprovisioned",
      target: `${tenantId}:${featureId}`,
      tenantId,
      severity: nextProvisioned ? "info" : "warning",
      detail: nextProvisioned
        ? `Provisioned Web Terminal feature "${item.label}" for ${tenantName}.`
        : `De-provisioned "${item.label}" for ${tenantName}; hidden from firm and traders.`,
    });
    toast({
      title: nextProvisioned ? `${item.shortLabel} provisioned` : `${item.shortLabel} removed`,
      description: nextProvisioned
        ? `${tenantName} can now toggle this feature ON or OFF for traders.`
        : `Removed from ${tenantName}'s Web Terminal entitlement.`,
    });
  };

  const openLockDialog = (state: TenantTerminalFeatureState) => {
    if (!canManage) return;
    setLockTarget(state);
    setLockReasonDraft(state.lockReason ?? "");
    setLockError(null);
  };

  const handleConfirmLockChange = (nextLocked: boolean) => {
    if (!lockTarget || !canManage) return;
    const trimmedReason = lockReasonDraft.trim();
    if (nextLocked && trimmedReason.length < 6) {
      setLockError("Enter a specific compliance or plan lock reason (minimum 6 characters).");
      return;
    }
    const item = getTerminalFeatureCatalogItem(lockTarget.featureId);
    updatePlatformTerminalTenantConfig(
      tenantId,
      {
        featureUpdates: {
          [lockTarget.featureId]: {
            platformLocked: nextLocked,
            lockReason: nextLocked ? trimmedReason : undefined,
          },
        },
      },
      actor,
    );
    recordAudit({
      actor,
      action: nextLocked
        ? "trading_terminal.feature_locked"
        : "trading_terminal.feature_unlocked",
      target: `${tenantId}:${lockTarget.featureId}`,
      tenantId,
      severity: nextLocked ? "warning" : "info",
      detail: nextLocked
        ? `Locked "${item.label}" on ${tenantName}: ${trimmedReason}`
        : `Unlocked "${item.label}" on ${tenantName}; firm controls restored.`,
    });
    toast({
      title: nextLocked ? `${item.shortLabel} locked` : `${item.shortLabel} unlocked`,
      description: nextLocked
        ? `${tenantName} cannot override this policy while locked.`
        : `${tenantName} can now toggle this feature freely if provisioned.`,
    });
    setLockTarget(null);
    setLockError(null);
  };

  const handleSaveCeilings = () => {
    if (!canManage) return;
    const rawLots = maxLotsDraft.trim();
    const rawPos = maxPosDraft.trim();
    const lots = Number(rawLots);
    const positions = Number(rawPos);

    if (!rawLots || !Number.isFinite(lots) || lots < 0.01 || lots > 500) {
      setCeilingError("Max Order Size must be a finite number between 0.01 and 500 lots.");
      toast({
        title: "Invalid max order size",
        description: "Enter a number between 0.01 and 500 lots.",
        variant: "destructive",
      });
      return;
    }
    if (!rawPos || !Number.isInteger(positions) || positions < 1 || positions > 200) {
      setCeilingError("Max Open Positions must be a whole integer between 1 and 200.");
      toast({
        title: "Invalid max open positions",
        description: "Enter an integer between 1 and 200.",
        variant: "destructive",
      });
      return;
    }

    setCeilingError(null);
    updatePlatformTerminalTenantConfig(
      tenantId,
      {
        platformMaxOrderLots: lots,
        platformMaxOpenPositions: positions,
        platformNotes: notesDraft.trim(),
      },
      actor,
    );
    recordAudit({
      actor,
      action: "trading_terminal.ceilings_updated",
      target: `${tenantId}:ceilings`,
      tenantId,
      severity: "info",
      detail: `Updated ${tenantName} Web Terminal ceilings to ${lots} max lots / ${positions} max open positions.`,
    });
    toast({
      title: "Platform terminal ceilings saved",
      description: `Max ${lots} lots/order · Max ${positions} concurrent positions enforced for ${tenantName}.`,
    });
  };

  const featureColumns: Column<(typeof TERMINAL_FEATURE_CATALOG)[number]>[] = [
    {
      key: "feature",
      header: "Feature & Trader Surface",
      sortValue: (item) => item.label,
      cell: (item) => {
        const state = config.features[item.id];
        return (
          <div className="space-y-1">
            <div className="font-medium text-foreground">{item.label}</div>
            <p className="max-w-md text-[11px] leading-relaxed text-muted-foreground">
              {item.description}
            </p>
            <p className="text-[11px] text-muted-foreground/80">
              Surface: {item.traderSurfaceHint} · Tier: {item.recommendedTier}
            </p>
            {state.platformLocked && state.lockReason ? (
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                <Lock className="h-3 w-3 shrink-0" />
                {state.lockReason}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "category",
      header: "Category",
      sortValue: (item) => item.categoryLabel,
      cell: (item) => (
        <span className="text-xs text-muted-foreground">{item.categoryLabel}</span>
      ),
    },
    {
      key: "provision",
      header: "Provision",
      sortValue: (item) => (config.features[item.id].platformProvisioned ? 1 : 0),
      cell: (item) => {
        const state = config.features[item.id];
        return (
          <div className="inline-flex items-center gap-2">
            <Switch
              aria-label={`Provision ${item.label} for ${tenantName}`}
              checked={state.platformProvisioned}
              disabled={!canManage || !config.platformTerminalEnabled}
              onCheckedChange={(checked) => handleProvisionFeature(item.id, checked)}
            />
            <span className="text-[11px] text-muted-foreground">
              {state.platformProvisioned ? "Included" : "Excluded"}
            </span>
          </div>
        );
      },
    },
    {
      key: "state",
      header: "Firm Trader State",
      sortValue: (item) => (policy.features[item.id] ? 2 : config.features[item.id].platformProvisioned ? 1 : 0),
      cell: (item) => {
        const state = config.features[item.id];
        const effectiveActive = policy.features[item.id];
        if (!config.platformTerminalEnabled) {
          return <span className="text-xs text-muted-foreground">Terminal Off</span>;
        }
        if (!state.platformProvisioned) {
          return <span className="text-xs text-muted-foreground">Unavailable to Firm</span>;
        }
        if (effectiveActive) {
          return <StatusBadge tone="success">Active for Traders</StatusBadge>;
        }
        if (!config.firmTerminalEnabled) {
          return <StatusBadge tone="muted">Firm Terminal Off</StatusBadge>;
        }
        return <StatusBadge tone="warning">Disabled by Firm</StatusBadge>;
      },
    },
    {
      key: "actions",
      header: "Platform Lock",
      cell: (item) => {
        const state = config.features[item.id];
        return (
          <Button
            size="sm"
            variant={state.platformLocked ? "secondary" : "outline"}
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canManage || !config.platformTerminalEnabled}
            onClick={() => openLockDialog(state)}
          >
            {state.platformLocked ? (
              <>
                <Lock className="h-3 w-3" />
                Locked
              </>
            ) : (
              <>
                <LockOpen className="h-3 w-3 text-muted-foreground" />
                Lock Policy
              </>
            )}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {/* Master Entitlement & Preset Control Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-base font-semibold tracking-tight text-foreground">
                  {tenantName}
                </h2>
                <StatusBadge
                  tone={
                    !config.platformTerminalEnabled
                      ? "muted"
                      : policy.closeOnlyMode
                        ? "warning"
                        : policy.terminalEnabled
                          ? "success"
                          : "warning"
                  }
                >
                  {!config.platformTerminalEnabled
                    ? "Disabled by Platform"
                    : policy.closeOnlyMode
                      ? "Close-Only Active"
                      : policy.terminalEnabled
                        ? "Live for Traders"
                        : "Paused by Firm"}
                </StatusBadge>
                {!canManage ? (
                  <Badge variant="outline" className="gap-1 text-[10px]">
                    <Lock className="h-3 w-3" /> Read-only
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Tier: <span className="font-medium capitalize text-foreground">{config.platformTier}</span>
                {" · "}
                {policy.provisionedCount}/{TERMINAL_FEATURE_CATALOG.length} provisioned
                {" · "}
                {policy.effectiveEnabledCount} active for traders
                {" · "}
                {policy.lockedCount} locked
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Last updated {formatTimestamp(config.updatedAt)}
                {config.updatedBy ? ` by ${config.updatedBy}` : ""}
              </p>
            </div>

            {onOpenTenantDetail && !compact ? (
              <Button variant="outline" size="sm" onClick={onOpenTenantDetail}>
                <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                Open Tenant Detail
              </Button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Top-level Switches */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
              <div className="space-y-0.5">
                <Label htmlFor={`master-terminal-${tenantId}`} className="text-sm font-medium">
                  Enable Web Trading Terminal
                </Label>
                <p className="text-xs text-muted-foreground">
                  Master platform entitlement. Disabling triggers a 2FA confirmation dialog.
                </p>
              </div>
              <Switch
                id={`master-terminal-${tenantId}`}
                checked={config.platformTerminalEnabled}
                disabled={!canManage}
                onCheckedChange={handleToggleMasterTerminal}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
              <div className="space-y-0.5">
                <Label htmlFor={`close-only-lock-${tenantId}`} className="text-sm font-medium">
                  Emergency Close-Only Lock
                </Label>
                <p className="text-xs text-muted-foreground">
                  Blocks new entries while permitting exits. Firm admin cannot clear this override.
                </p>
              </div>
              <Switch
                id={`close-only-lock-${tenantId}`}
                checked={config.platformCloseOnlyLock}
                disabled={!canManage || !config.platformTerminalEnabled}
                onCheckedChange={handleToggleCloseOnlyLock}
              />
            </div>
          </div>

          {/* Firm-Side Guardrails Telemetry Strip */}
          <div className="rounded-lg border border-border bg-muted/15 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Firm-Side Guardrails (Tier 2 Readout)
              </span>
              <span className="text-[11px] text-muted-foreground">
                Effective firm lot cap:{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {Math.min(config.firmMaxOrderLots, config.platformMaxOrderLots)} lots
                </strong>
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5">
                <span className="text-muted-foreground">Firm Close-Only</span>
                <StatusBadge tone={config.firmCloseOnlyMode ? "warning" : "muted"}>
                  {config.firmCloseOnlyMode ? "Active" : "Off"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5">
                <span className="text-muted-foreground">Require Stop-Loss</span>
                <StatusBadge tone={config.firmRequireStopLoss ? "success" : "muted"}>
                  {config.firmRequireStopLoss ? "Required" : "Optional"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5">
                <span className="text-muted-foreground">Default Timeframe</span>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {config.firmDefaultTimeframe}
                </Badge>
              </div>
            </div>
            {config.firmAnnouncementBanner ? (
              <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-300">
                <Megaphone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>Firm Banner:</strong> {config.firmAnnouncementBanner}
                </span>
              </div>
            ) : null}
          </div>

          {/* Preset Pack & Guardrail Ceilings */}
          <div className="grid gap-3 border-t border-border pt-4 lg:grid-cols-12">
            <div className="space-y-1.5 lg:col-span-5">
              <Label className="text-xs font-medium text-muted-foreground">
                Apply Curated Terminal Tier Preset
              </Label>
              <div className="flex items-center gap-2">
                <Select
                  value={selectedPreset}
                  onValueChange={setSelectedPreset}
                  disabled={!canManage}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Choose tier preset" />
                  </SelectTrigger>
                  <SelectContent>
                    {TERMINAL_PRESETS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label} ({p.provisioned.length} features)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canManage}
                  onClick={handleApplyPreset}
                >
                  Apply Preset
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {TERMINAL_PRESETS.find((p) => p.id === selectedPreset)?.description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 lg:col-span-4">
              <div className="space-y-1.5">
                <Label htmlFor={`max-lots-${tenantId}`} className="text-xs font-medium text-muted-foreground">
                  Max Order Size (Lots)
                </Label>
                <Input
                  id={`max-lots-${tenantId}`}
                  type="number"
                  min={0.01}
                  max={500}
                  step="any"
                  disabled={!canManage}
                  value={maxLotsDraft}
                  onChange={(e) => {
                    setMaxLotsDraft(e.target.value);
                    if (ceilingError) setCeilingError(null);
                  }}
                  className="h-9 font-mono text-xs tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Range: 0.01–500 (Firm: {config.firmMaxOrderLots})
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`max-pos-${tenantId}`} className="text-xs font-medium text-muted-foreground">
                  Max Open Positions
                </Label>
                <Input
                  id={`max-pos-${tenantId}`}
                  type="number"
                  min={1}
                  max={200}
                  step={1}
                  disabled={!canManage}
                  value={maxPosDraft}
                  onChange={(e) => {
                    setMaxPosDraft(e.target.value);
                    if (ceilingError) setCeilingError(null);
                  }}
                  className="h-9 font-mono text-xs tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground">
                  Whole integer: 1–200
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 lg:col-span-3">
              <div className="space-y-1.5">
                <Label htmlFor={`notes-${tenantId}`} className="text-xs font-medium text-muted-foreground">
                  Governance Note
                </Label>
                <Input
                  id={`notes-${tenantId}`}
                  disabled={!canManage}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Entitlement or compliance note..."
                  className="h-9 text-xs"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={!canManage}
                onClick={handleSaveCeilings}
                className="w-full"
              >
                Save Ceilings &amp; Note
              </Button>
            </div>
          </div>

          {ceilingError ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {ceilingError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Feature Entitlement Matrix */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="font-serif text-sm font-semibold">
                Selective Feature Entitlement Matrix
              </CardTitle>
              <CardDescription className="text-xs">
                Provision individual Web Terminal capabilities for {tenantName}. Unlocked provisioned features can be toggled by the Prop Firm Admin.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <DataTable
            columns={featureColumns}
            data={filteredCatalog}
            rowKey={(item) => item.id}
            searchableText={(item) =>
              `${item.label} ${item.description} ${item.categoryLabel} ${item.traderSurfaceHint} ${item.recommendedTier}`
            }
            searchPlaceholder="Filter terminal features…"
            pageSize={15}
            toolbar={
              <Select
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
              >
                <SelectTrigger className="h-9 w-48 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories ({TERMINAL_FEATURE_CATALOG.length})</SelectItem>
                  {(Object.keys(TERMINAL_FEATURE_CATEGORY_LABELS) as TerminalFeatureCategory[]).map(
                    (cat) => (
                      <SelectItem key={cat} value={cat}>
                        {TERMINAL_FEATURE_CATEGORY_LABELS[cat]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            }
            emptyTitle="No matching features"
            emptyDescription="Adjust the category filter or search query."
          />
        </CardContent>
      </Card>

      {/* Lock Policy Dialog */}
      <Dialog
        open={Boolean(lockTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setLockTarget(null);
            setLockError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif">
              <Lock className="h-4 w-4" />
              Platform Lock Policy ·{" "}
              {lockTarget ? getTerminalFeatureCatalogItem(lockTarget.featureId).label : ""}
            </DialogTitle>
            <DialogDescription>
              {lockTarget?.platformProvisioned
                ? `Locking this feature keeps it permanently ON for ${tenantName}; the Prop Firm Admin cannot disable it.`
                : `Locking an unprovisioned feature marks it compliance-restricted for ${tenantName}.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="lock-reason-input" className="text-xs">
              Lock Reason (required, shown to Prop Firm Admin)
            </Label>
            <Textarea
              id="lock-reason-input"
              rows={3}
              value={lockReasonDraft}
              onChange={(e) => {
                setLockReasonDraft(e.target.value);
                if (lockError) setLockError(null);
              }}
              placeholder="e.g. Required ON per Tier 1 compliance policy §4.2…"
            />
            {lockError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {lockError}
              </p>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            {lockTarget?.platformLocked ? (
              <Button variant="outline" onClick={() => handleConfirmLockChange(false)}>
                Unlock Feature
              </Button>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => {
                setLockTarget(null);
                setLockError(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={() => handleConfirmLockChange(true)}>
              {lockTarget?.platformLocked ? "Update Lock Reason" : "Apply Platform Lock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "trading_terminal.update"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        confirmPhrase={pendingAction?.confirmPhrase}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dedicated Platform Super Admin Page                                         */
/* -------------------------------------------------------------------------- */

export function TradingTerminalGovernancePage({
  params,
}: {
  params?: Record<string, string>;
}) {
  const allTenants = useTenants();
  const tenants = useMemo(() => allTenants.filter((t) => t.id !== "platform"), [allTenants]);
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Super Admin";

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const tenantIds = useMemo(() => tenants.map((t) => t.id), [tenants]);
  const fleetConfigs = useFleetTerminalGovernance(tenantIds);
  const requests = useTerminalAccessRequests();

  const initialTenantId =
    params?.tenantId && tenants.some((t) => t.id === params.tenantId)
      ? params.tenantId
      : tenants[0]?.id ?? "tenant-alpha";

  const [selectedTenantId, setSelectedTenantId] = useState<string>(initialTenantId);
  const [statusFilter, setStatusFilter] = useState<FleetStatusFilter>("all");
  const [requestStatusFilter, setRequestStatusFilter] = useState<RequestStatusFilter>("all");
  const [activeTab, setActiveTab] = useState<"workbench" | "requests">("workbench");

  // Sync params?.tenantId when route params change
  useEffect(() => {
    if (params?.tenantId && tenants.some((t) => t.id === params.tenantId)) {
      setSelectedTenantId(params.tenantId);
    }
  }, [params?.tenantId, tenants]);

  // Request review modal state
  const [reviewingReq, setReviewingReq] = useState<TerminalFeatureAccessRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"approved" | "declined">("approved");
  const [reviewNote, setReviewNote] = useState("");

  // Gated sensitive action dialog state (fleet kill switch & quick disable)
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  const configByTenant = useMemo(() => {
    return new Map(fleetConfigs.map((c) => [c.tenantId, c]));
  }, [fleetConfigs]);

  const fleetRows = useMemo<FleetTableRow[]>(() => {
    return tenants
      .map((t) => {
        const cfg = configByTenant.get(t.id);
        const policy = cfg ? resolveEffectiveTerminalPolicy(cfg) : null;
        return {
          tenantId: t.id,
          tenantName: t.name,
          plan: t.plan,
          cfg,
          policy,
        };
      })
      .filter((row) => {
        if (statusFilter === "enabled") return Boolean(row.cfg?.platformTerminalEnabled);
        if (statusFilter === "disabled") return !row.cfg?.platformTerminalEnabled;
        if (statusFilter === "close_only") return Boolean(row.policy?.closeOnlyMode);
        return true;
      });
  }, [tenants, configByTenant, statusFilter]);

  const filteredRequests = useMemo(() => {
    if (requestStatusFilter === "all") return requests;
    return requests.filter((r) => r.status === requestStatusFilter);
  }, [requests, requestStatusFilter]);

  const kpis = useMemo(() => {
    let enabledFirms = 0;
    let totalProvisioned = 0;
    let closeOnlyFirms = 0;
    for (const row of tenants) {
      const cfg = configByTenant.get(row.id);
      if (!cfg) continue;
      const pol = resolveEffectiveTerminalPolicy(cfg);
      if (cfg.platformTerminalEnabled) enabledFirms += 1;
      totalProvisioned += pol.provisionedCount;
      if (pol.closeOnlyMode) closeOnlyFirms += 1;
    }
    const pendingRequests = requests.filter((r) => r.status === "pending").length;
    return { enabledFirms, totalProvisioned, closeOnlyFirms, pendingRequests };
  }, [tenants, configByTenant, requests]);

  const selectedTenant =
    tenants.find((t) => t.id === selectedTenantId) ?? tenants[0] ?? {
      id: "tenant-alpha",
      name: "Alpha Capital",
    };

  const allCloseOnlyLocked = tenants.length > 0 && kpis.enabledFirms === 0;

  const handleFleetKillSwitch = () => {
    if (!canManage || tenants.length === 0) return;
    const nextLocked = !allCloseOnlyLocked;
    setPendingAction({
      actionKey: "trading_terminal.fleet_close_only",
      title: nextLocked
        ? "Engage Fleet-Wide Web Terminal Lock"
        : "Lift Fleet-Wide Web Terminal Lock",
      consequence: nextLocked
        ? `Submits a two-operator approval request to lock Web Trading Terminal access across all ${tenants.length} prop firms.`
        : `Submits a two-operator approval request to restore Web Trading Terminal access across all ${tenants.length} prop firms.`,
      blastRadius: [
        `${tenants.length} prop firm tenant(s) impacted`,
        `${kpis.enabledFirms} currently enabled terminal(s)`,
        "Requires a second platform operator in Approval Center",
      ],
      twoOperator: true,
      approvalPayload: {
        tenantIds: tenants.map((t) => t.id),
        locked: nextLocked,
      },
      beforeState: {
        totalFirms: tenants.length,
        enabledFirms: kpis.enabledFirms,
        closeOnlyFirms: kpis.closeOnlyFirms,
      },
      afterState: {
        totalFirms: tenants.length,
        enabledFirms: nextLocked ? 0 : tenants.length,
        fleetLocked: nextLocked,
      },
      execute: () => {
        /* Handled by two-operator approval bridge */
      },
    });
  };

  const handleQuickTenantToggle = (tenantId: string, tenantName: string, nextEnabled: boolean) => {
    if (!canManage) return;
    const cfg = configByTenant.get(tenantId);
    const pol = cfg ? resolveEffectiveTerminalPolicy(cfg) : null;
    if (nextEnabled) {
      updatePlatformTerminalTenantConfig(tenantId, { platformTerminalEnabled: true }, actor);
      recordAudit({
        actor,
        action: "trading_terminal.enabled",
        target: `${tenantId}:web-terminal`,
        tenantId,
        severity: "info",
        detail: `Enabled Web Trading Terminal for ${tenantName} from fleet matrix.`,
      });
      toast({ title: `${tenantName} terminal enabled` });
      return;
    }

    setPendingAction({
      actionKey: "trading_terminal.disabled",
      title: `Disable Web Trading Terminal — ${tenantName}`,
      consequence: `Suspends built-in Web Terminal access for ${tenantName} and its traders immediately.`,
      blastRadius: [
        `${pol?.effectiveEnabledCount ?? 0} active capabilities suspended`,
        "Firm admin cannot override platform-level shutoff",
      ],
      tenantId,
      beforeState: {
        tenant: tenantName,
        platformTerminalEnabled: true,
        activeFeatures: pol?.effectiveEnabledCount ?? 0,
      },
      afterState: {
        tenant: tenantName,
        platformTerminalEnabled: false,
        activeFeatures: 0,
      },
      execute: (reason) => {
        updatePlatformTerminalTenantConfig(tenantId, { platformTerminalEnabled: false }, actor);
        recordAudit({
          actor,
          action: "trading_terminal.disabled",
          target: `${tenantId}:web-terminal`,
          tenantId,
          severity: "warning",
          detail: `Disabled Web Trading Terminal for ${tenantName} from fleet matrix. Reason: ${reason}`,
        });
        toast({ title: `${tenantName} terminal disabled` });
      },
    });
  };

  const handleSubmitReview = () => {
    if (!reviewingReq || !canManage) return;
    const decided = decideTerminalFeatureRequest(
      reviewingReq.id,
      reviewDecision,
      actor,
      reviewNote,
    );
    if (decided) {
      recordAudit({
        actor,
        action:
          reviewDecision === "approved"
            ? "trading_terminal.request_approved"
            : "trading_terminal.request_declined",
        target: `${reviewingReq.tenantId}:${reviewingReq.target}`,
        tenantId: reviewingReq.tenantId,
        severity: reviewDecision === "approved" ? "info" : "warning",
        detail: `${reviewDecision === "approved" ? "Approved" : "Declined"} ${reviewingReq.tenantName} request for ${formatRequestTarget(reviewingReq.target)}.`,
      });
      toast({
        title:
          reviewDecision === "approved"
            ? "Request approved & provisioned"
            : "Request declined",
        description:
          reviewDecision === "approved"
            ? `${formatRequestTarget(reviewingReq.target)} is now live for ${reviewingReq.tenantName}.`
            : `Decision recorded for ${reviewingReq.tenantName}.`,
      });
    }
    setReviewingReq(null);
    setReviewNote("");
  };

  const handleExportCsv = () => {
    exportToCsv(
      fleetRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "tenantName", header: "Prop Firm", value: (r) => r.tenantName },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        {
          key: "platformTerminalEnabled",
          header: "Platform Enabled",
          value: (r) => (r.cfg?.platformTerminalEnabled ? "yes" : "no"),
        },
        {
          key: "closeOnly",
          header: "Close Only Effective",
          value: (r) => (r.policy?.closeOnlyMode ? "yes" : "no"),
        },
        { key: "tier", header: "Tier", value: (r) => r.cfg?.platformTier ?? "starter" },
        {
          key: "provisioned",
          header: "Provisioned Features",
          value: (r) => r.policy?.provisionedCount ?? 0,
        },
        {
          key: "effectiveActive",
          header: "Active for Traders",
          value: (r) => r.policy?.effectiveEnabledCount ?? 0,
        },
        {
          key: "maxLots",
          header: "Max Order Lots",
          value: (r) => r.cfg?.platformMaxOrderLots ?? 0,
        },
        {
          key: "maxPositions",
          header: "Max Open Positions",
          value: (r) => r.cfg?.platformMaxOpenPositions ?? 0,
        },
        {
          key: "updatedAt",
          header: "Last Updated",
          value: (r) => r.cfg?.updatedAt ?? "",
        },
      ],
      `trading-terminal-governance-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const fleetColumns: Column<FleetTableRow>[] = [
    {
      key: "tenantName",
      header: "Prop Firm",
      sortValue: (r) => r.tenantName,
      cell: (r) => (
        <div>
          <div className="font-medium text-foreground">{r.tenantName}</div>
          <div className="text-[11px] text-muted-foreground">
            {r.tenantId} · {r.plan} plan
          </div>
        </div>
      ),
    },
    {
      key: "access",
      header: "Terminal Access",
      sortValue: (r) => (r.cfg?.platformTerminalEnabled ? 1 : 0),
      cell: (r) => {
        const enabled = Boolean(r.cfg?.platformTerminalEnabled);
        return (
          <div
            className="flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Switch
              aria-label={`Enable Web Terminal for ${r.tenantName}`}
              checked={enabled}
              disabled={!canManage}
              onCheckedChange={(checked) =>
                handleQuickTenantToggle(r.tenantId, r.tenantName, checked)
              }
            />
            <span className="text-[11px] text-muted-foreground">
              {enabled
                ? r.policy?.closeOnlyMode
                  ? "Close-Only"
                  : r.policy?.terminalEnabled
                    ? "Live"
                    : "Paused by Firm"
                : "Disabled"}
            </span>
          </div>
        );
      },
    },
    {
      key: "tier",
      header: "Tier",
      sortValue: (r) => r.cfg?.platformTier ?? "starter",
      cell: (r) => (
        <span className="capitalize text-xs text-muted-foreground">
          {r.cfg?.platformTier ?? "starter"}
        </span>
      ),
    },
    {
      key: "provisioned",
      header: "Provisioned",
      numeric: true,
      sortValue: (r) => r.policy?.provisionedCount ?? 0,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.policy?.provisionedCount ?? 0}/{TERMINAL_FEATURE_CATALOG.length}
        </span>
      ),
    },
    {
      key: "active",
      header: "Active",
      numeric: true,
      sortValue: (r) => r.policy?.effectiveEnabledCount ?? 0,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.policy?.effectiveEnabledCount ?? 0}
        </span>
      ),
    },
    {
      key: "maxLots",
      header: "Max Lots",
      numeric: true,
      sortValue: (r) => r.cfg?.platformMaxOrderLots ?? 0,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.cfg?.platformMaxOrderLots ?? 0}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Action",
      cell: (r) => {
        const isSelected = r.tenantId === selectedTenant.id;
        return (
          <Button
            size="sm"
            variant={isSelected ? "default" : "outline"}
            className="h-7 text-[11px]"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedTenantId(r.tenantId);
            }}
          >
            {isSelected ? "Configuring" : "Configure"}
          </Button>
        );
      },
    },
  ];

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
                  kpis.closeOnlyFirms > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : kpis.pendingRequests > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    kpis.closeOnlyFirms > 0 || kpis.pendingRequests > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {kpis.closeOnlyFirms > 0
                  ? `${kpis.closeOnlyFirms} firm${kpis.closeOnlyFirms === 1 ? "" : "s"} in close-only mode`
                  : kpis.pendingRequests > 0
                    ? `${kpis.pendingRequests} access request${kpis.pendingRequests === 1 ? "" : "s"} pending`
                    : "All terminal policies nominal"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Web Trading Terminal Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Provision built-in Web Trading Terminal entitlements per prop firm, enforce execution ceilings, engage emergency close-only overrides, and adjudicate firm feature requests.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant={allCloseOnlyLocked ? "outline" : "destructive"}
              size="sm"
              disabled={!canManage || tenants.length === 0}
              onClick={handleFleetKillSwitch}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {allCloseOnlyLocked ? "Lift Fleet Lock" : "Fleet Close-Only Kill Switch"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("broker-servers")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Server className="h-3.5 w-3.5" />
              Trading Servers
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Web terminal governance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Firms With Terminal Enabled
              </span>
              <Monitor className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.enabledFirms} / {tenants.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Platform-entitled firms</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Provisioned Feature Grants
              </span>
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.totalProvisioned}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {TERMINAL_FEATURE_CATALOG.length} catalog capabilities
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Pending Firm Requests
              </span>
              <Inbox
                className={cn(
                  "h-4 w-4 shrink-0",
                  kpis.pendingRequests > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.pendingRequests}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {kpis.pendingRequests > 0 ? "Awaiting Super Admin review" : "Queue clear"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Close-Only Guardrails Active
              </span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  kpis.closeOnlyFirms > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.closeOnlyFirms}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Platform or firm liquidation mode
            </p>
          </div>
        </section>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "workbench" | "requests")}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="workbench" className="gap-1.5">
              <Building2 className="h-3.5 w-3.5" />
              Fleet &amp; Firm Provisioning
            </TabsTrigger>
            <TabsTrigger value="requests" className="gap-1.5">
              <Inbox className="h-3.5 w-3.5" />
              Access Requests
              {kpis.pendingRequests > 0 ? (
                <Badge variant="secondary" className="ms-1 h-4 px-1.5 font-mono text-[10px]">
                  {kpis.pendingRequests}
                </Badge>
              ) : null}
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Fleet Matrix + Per-Firm Workbench */}
          <TabsContent value="workbench" className="space-y-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="font-serif text-sm font-semibold">
                  Prop Firm Terminal Entitlements
                </CardTitle>
                <CardDescription className="text-xs">
                  Select any prop firm row to configure selective features, compliance locks, and risk ceilings.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={fleetColumns}
                  data={fleetRows}
                  rowKey={(r) => r.tenantId}
                  searchableText={(r) =>
                    `${r.tenantName} ${r.tenantId} ${r.plan} ${r.cfg?.platformTier ?? ""}`
                  }
                  searchPlaceholder="Search prop firms…"
                  onRowClick={(r) => setSelectedTenantId(r.tenantId)}
                  pageSize={10}
                  toolbar={
                    <Select
                      value={statusFilter}
                      onValueChange={(v) => setStatusFilter(v as FleetStatusFilter)}
                    >
                      <SelectTrigger className="h-9 w-44 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Firms ({tenants.length})</SelectItem>
                        <SelectItem value="enabled">Terminal Enabled</SelectItem>
                        <SelectItem value="disabled">Terminal Disabled</SelectItem>
                        <SelectItem value="close_only">Close-Only Active</SelectItem>
                      </SelectContent>
                    </Select>
                  }
                  emptyTitle="No firms match filter"
                  emptyDescription="Adjust the status filter or search query."
                />
              </CardContent>
            </Card>

            {/* Selected Firm Workbench */}
            <TenantTradingTerminalWorkspace
              key={selectedTenant.id}
              tenantId={selectedTenant.id}
              tenantName={selectedTenant.name}
              onOpenTenantDetail={() =>
                navigate("tenant-detail", { tenantId: selectedTenant.id })
              }
            />
          </TabsContent>

          {/* TAB 2: Access Requests Queue */}
          <TabsContent value="requests" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="font-serif text-sm font-semibold">
                    Prop Firm Terminal &amp; Feature Requests
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Approving a request immediately provisions the requested feature or activates the Pro Web Terminal.
                  </CardDescription>
                </div>
                <div
                  className="inline-flex flex-wrap gap-0.5 rounded-md border bg-muted/40 p-0.5"
                  role="group"
                  aria-label="Filter access requests by status"
                >
                  {(["all", "pending", "approved", "declined"] as const).map((st) => {
                    const count =
                      st === "all"
                        ? requests.length
                        : requests.filter((r) => r.status === st).length;
                    return (
                      <Button
                        key={st}
                        type="button"
                        size="sm"
                        variant={requestStatusFilter === st ? "default" : "ghost"}
                        className="h-7 px-2.5 text-xs capitalize"
                        onClick={() => setRequestStatusFilter(st)}
                      >
                        {st} ({count})
                      </Button>
                    );
                  })}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {filteredRequests.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                    No {requestStatusFilter === "all" ? "" : `${requestStatusFilter} `}terminal access requests found.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {filteredRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-start justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">
                              {req.tenantName}
                            </span>
                            <span className="text-xs text-muted-foreground">·</span>
                            <span className="text-xs font-medium text-foreground">
                              {formatRequestTarget(req.target)}
                            </span>
                            <StatusBadge
                              tone={
                                req.status === "approved"
                                  ? "success"
                                  : req.status === "declined"
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {req.status}
                            </StatusBadge>
                          </div>
                          <p className="max-w-2xl text-xs text-muted-foreground">
                            {req.justification}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Requested by {req.requestedBy} · {formatTimestamp(req.createdAt)}
                            {req.decisionNote ? ` · Note: ${req.decisionNote}` : ""}
                          </p>
                        </div>

                        {req.status === "pending" && canManage ? (
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 text-xs"
                              onClick={() => {
                                setReviewingReq(req);
                                setReviewDecision("declined");
                                setReviewNote("");
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Decline
                            </Button>
                            <Button
                              size="sm"
                              className="h-8 gap-1 text-xs"
                              onClick={() => {
                                setReviewingReq(req);
                                setReviewDecision("approved");
                                setReviewNote("Approved and provisioned for firm traders.");
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve &amp; Provision
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs"
                            onClick={() => {
                              setSelectedTenantId(req.tenantId);
                              setActiveTab("workbench");
                            }}
                          >
                            Inspect Firm
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Approve / Decline Request Dialog */}
      <Dialog
        open={Boolean(reviewingReq)}
        onOpenChange={(open) => !open && setReviewingReq(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              {reviewDecision === "approved"
                ? "Approve & Provision Request"
                : "Decline Feature Access Request"}
            </DialogTitle>
            <DialogDescription>
              {reviewingReq
                ? `${reviewingReq.tenantName} — ${formatRequestTarget(reviewingReq.target)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="review-note" className="text-xs">
              Decision Note (visible to Prop Firm Admin)
            </Label>
            <Textarea
              id="review-note"
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Add rationale, tier addendum reference, or compliance note..."
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setReviewingReq(null)}>
              Cancel
            </Button>
            <Button
              variant={reviewDecision === "declined" ? "destructive" : "default"}
              onClick={handleSubmitReview}
            >
              {reviewDecision === "approved"
                ? "Confirm Approval & Provision"
                : "Confirm Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "trading_terminal.fleet_close_only"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        confirmPhrase={pendingAction?.confirmPhrase}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </Page>
  );
}
