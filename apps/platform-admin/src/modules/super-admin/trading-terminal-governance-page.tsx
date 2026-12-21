"use client";

/**
 * Web Trading Terminal Governance — Platform Super Admin
 *
 * Tier 1 control surface enabling Platform Super Admin to:
 *  - Enable or disable the built-in Web Trading Terminal per prop firm (tenant)
 *  - Apply curated terminal tier presets (Starter / Pro / Institutional / Compliance Safe)
 *  - Selectively provision individual Web Terminal features per firm
 *  - Lock specific features ON or OFF with a compliance/plan lock reason
 *  - Enforce platform-level guardrails (max single order lots, max open positions,
 *    and emergency close-only kill switch)
 *  - Inspect each firm's live trader-side toggles (Enabled for Traders vs Hidden by Firm)
 *  - Review and approve or decline prop firm terminal activation and feature requests
 */

import { useMemo, useState } from "react";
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
  type TerminalFeatureAccessRequest,
  type TerminalFeatureCategory,
  type TerminalFeatureId,
  type TerminalRequestTarget,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useFleetTerminalGovernance,
  useTenantTerminalGovernance,
  useTerminalAccessRequests,
} from "@/lib/platform/terminal-governance-hook";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  Building2,
  CheckCircle2,
  ExternalLink,
  Inbox,
  Lock,
  LockOpen,
  Monitor,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";

type CategoryFilter = "all" | TerminalFeatureCategory;

function formatRequestTarget(target: TerminalRequestTarget): string {
  if (target === "__terminal_activation__") {
    return "Web Trading Terminal Activation";
  }
  return getTerminalFeatureCatalogItem(target).label;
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
  const { config, policy } = useTenantTerminalGovernance(tenantId);

  const [selectedPreset, setSelectedPreset] = useState<string>("pro");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [featureSearch, setFeatureSearch] = useState("");
  const [maxLotsDraft, setMaxLotsDraft] = useState<string>(String(config.platformMaxOrderLots));
  const [maxPosDraft, setMaxPosDraft] = useState<string>(String(config.platformMaxOpenPositions));
  const [notesDraft, setNotesDraft] = useState<string>(config.platformNotes ?? "");

  // Sync local ceiling drafts when switching tenant
  const [syncedTenantKey, setSyncedTenantKey] = useState<string>(
    `${tenantId}:${config.platformMaxOrderLots}:${config.platformMaxOpenPositions}`,
  );
  const currentSyncKey = `${tenantId}:${config.platformMaxOrderLots}:${config.platformMaxOpenPositions}`;
  if (syncedTenantKey !== currentSyncKey) {
    setSyncedTenantKey(currentSyncKey);
    setMaxLotsDraft(String(config.platformMaxOrderLots));
    setMaxPosDraft(String(config.platformMaxOpenPositions));
    setNotesDraft(config.platformNotes ?? "");
  }

  // Lock reason dialog state
  const [lockTarget, setLockTarget] = useState<TenantTerminalFeatureState | null>(null);
  const [lockReasonDraft, setLockReasonDraft] = useState("");

  const filteredCatalog = useMemo(() => {
    const q = featureSearch.trim().toLowerCase();
    return TERMINAL_FEATURE_CATALOG.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      return `${item.label} ${item.description} ${item.categoryLabel} ${item.traderSurfaceHint}`
        .toLowerCase()
        .includes(q);
    });
  }, [categoryFilter, featureSearch]);

  const handleToggleMasterTerminal = (nextEnabled: boolean) => {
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
        : `Disabled Web Trading Terminal entitlement for ${tenantName}; trader access suspended.`,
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

  const handleToggleCloseOnlyLock = (nextLocked: boolean) => {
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
      detail: nextLocked
        ? `Activated Platform emergency Close-Only lock on ${tenantName}'s Web Terminal.`
        : `Released Platform Close-Only lock on ${tenantName}'s Web Terminal.`,
    });
    toast({
      title: nextLocked ? "Platform Close-Only Lock Active" : "Platform Close-Only Released",
      description: nextLocked
        ? `Traders at ${tenantName} can only reduce or close positions until released.`
        : `${tenantName}'s firm-level execution mode has been restored.`,
    });
  };

  const handleApplyPreset = () => {
    const preset = TERMINAL_PRESETS.find((p) => p.id === selectedPreset);
    if (!preset) return;
    applyPlatformTerminalPreset(tenantId, preset.id, actor);
    recordAudit({
      actor,
      action: "trading_terminal.preset_applied",
      target: `${tenantId}:${preset.id}`,
      tenantId,
      severity: "warning",
      detail: `Applied "${preset.label}" Web Terminal preset to ${tenantName} (${preset.provisioned.length} features provisioned).`,
    });
    toast({
      title: `Preset applied to ${tenantName}`,
      description: `${preset.label} provisioned ${preset.provisioned.length} terminal features.`,
    });
  };

  const handleProvisionFeature = (
    featureId: TerminalFeatureId,
    nextProvisioned: boolean,
  ) => {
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
    setLockTarget(state);
    setLockReasonDraft(
      state.lockReason ||
        (state.platformProvisioned
          ? "Locked active by Platform compliance and audit policy."
          : "Disabled and locked by Platform risk guardrail."),
    );
  };

  const handleConfirmLockChange = (nextLocked: boolean) => {
    if (!lockTarget) return;
    const item = getTerminalFeatureCatalogItem(lockTarget.featureId);
    const reason = nextLocked ? lockReasonDraft.trim() : undefined;
    updatePlatformTerminalTenantConfig(
      tenantId,
      {
        featureUpdates: {
          [lockTarget.featureId]: {
            platformLocked: nextLocked,
            lockReason: reason,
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
        ? `Locked "${item.label}" on ${tenantName}: ${reason}`
        : `Unlocked "${item.label}" on ${tenantName}; firm controls restored.`,
    });
    toast({
      title: nextLocked ? `${item.shortLabel} locked` : `${item.shortLabel} unlocked`,
      description: nextLocked
        ? `${tenantName} cannot override this policy while locked.`
        : `${tenantName} can now toggle this feature freely if provisioned.`,
    });
    setLockTarget(null);
  };

  const handleSaveCeilings = () => {
    const lots = Math.max(0.01, Math.min(500, Number(maxLotsDraft) || config.platformMaxOrderLots));
    const positions = Math.max(1, Math.min(200, Math.round(Number(maxPosDraft) || config.platformMaxOpenPositions)));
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

  return (
    <div className="space-y-4">
      {/* Master Entitlement & Preset Control Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight">{tenantName}</h2>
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
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Tier: <span className="font-medium text-foreground capitalize">{config.platformTier}</span>
                {" · "}
                {policy.provisionedCount} of {TERMINAL_FEATURE_CATALOG.length} features provisioned
                {" · "}
                {policy.effectiveEnabledCount} active for traders
                {" · "}
                {policy.lockedCount} locked by platform
              </p>
            </div>

            {onOpenTenantDetail && !compact ? (
              <Button variant="outline" size="sm" onClick={onOpenTenantDetail}>
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Open Tenant Detail
              </Button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Top-level Switches & Preset Bar */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
              <div className="space-y-0.5">
                <Label htmlFor={`master-terminal-${tenantId}`} className="text-sm font-medium">
                  Enable Web Trading Terminal
                </Label>
                <p className="text-xs text-muted-foreground">
                  Master platform entitlement. When OFF, the firm and its traders cannot access the terminal.
                </p>
              </div>
              <Switch
                id={`master-terminal-${tenantId}`}
                checked={config.platformTerminalEnabled}
                onCheckedChange={handleToggleMasterTerminal}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
              <div className="space-y-0.5">
                <Label htmlFor={`close-only-lock-${tenantId}`} className="text-sm font-medium">
                  Emergency Close-Only Lock
                </Label>
                <p className="text-xs text-muted-foreground">
                  Platform override blocking new entries while permitting exits. Firm admin cannot clear this lock.
                </p>
              </div>
              <Switch
                id={`close-only-lock-${tenantId}`}
                checked={config.platformCloseOnlyLock}
                onCheckedChange={handleToggleCloseOnlyLock}
                disabled={!config.platformTerminalEnabled}
              />
            </div>
          </div>

          {/* Preset Pack & Guardrail Ceilings */}
          <div className="grid gap-3 border-t border-border pt-4 lg:grid-cols-12">
            <div className="space-y-1.5 lg:col-span-5">
              <Label className="text-xs font-medium text-muted-foreground">
                Apply Curated Terminal Tier Preset
              </Label>
              <div className="flex items-center gap-2">
                <Select value={selectedPreset} onValueChange={setSelectedPreset}>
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
                <Button size="sm" variant="secondary" onClick={handleApplyPreset}>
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
                  value={maxLotsDraft}
                  onChange={(e) => setMaxLotsDraft(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Firm cap: {config.firmMaxOrderLots} lots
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
                  value={maxPosDraft}
                  onChange={(e) => setMaxPosDraft(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground">
                  Hard platform cap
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
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Entitlement or compliance note..."
                  className="h-9 text-xs"
                />
              </div>
              <Button size="sm" variant="outline" onClick={handleSaveCeilings} className="w-full">
                Save Ceilings &amp; Note
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Feature Entitlement Matrix */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Selective Feature Entitlement Matrix</h3>
              <p className="text-xs text-muted-foreground">
                Provision individual Web Terminal capabilities for {tenantName}. Unlocked provisioned features can be enabled or disabled by the Prop Firm Admin for their traders.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={featureSearch}
                  onChange={(e) => setFeatureSearch(e.target.value)}
                  placeholder="Filter features..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
              >
                <SelectTrigger className="h-8 w-44 text-xs">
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
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5">Feature &amp; Trader Surface</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5 text-center">Provision for Firm</th>
                  <th className="px-3 py-2.5">Firm Trader State</th>
                  <th className="px-4 py-2.5 text-right">Platform Lock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredCatalog.map((item) => {
                  const state = config.features[item.id];
                  const effectiveActive = policy.features[item.id];
                  return (
                    <tr key={item.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-foreground">{item.label}</div>
                        <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-muted-foreground">
                          {item.description}
                        </p>
                        <p className="mt-1 text-[10.5px] text-muted-foreground/80">
                          Surface: {item.traderSurfaceHint} · Tier: {item.recommendedTier}
                        </p>
                        {state.platformLocked && state.lockReason ? (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <Lock className="h-3 w-3 shrink-0" />
                            {state.lockReason}
                          </p>
                        ) : null}
                      </td>

                      <td className="px-3 py-3 align-top text-muted-foreground">
                        {item.categoryLabel}
                      </td>

                      <td className="px-3 py-3 align-top text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <Switch
                            aria-label={`Provision ${item.label} for ${tenantName}`}
                            checked={state.platformProvisioned}
                            disabled={!config.platformTerminalEnabled}
                            onCheckedChange={(checked) =>
                              handleProvisionFeature(item.id, checked)
                            }
                          />
                          <span className="text-[10px] text-muted-foreground">
                            {state.platformProvisioned ? "Provisioned" : "Not Included"}
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-3 align-top">
                        {!config.platformTerminalEnabled ? (
                          <span className="text-muted-foreground">Terminal Off</span>
                        ) : !state.platformProvisioned ? (
                          <span className="text-muted-foreground">Unavailable to Firm</span>
                        ) : effectiveActive ? (
                          <StatusBadge tone="success">Active for Traders</StatusBadge>
                        ) : !config.firmTerminalEnabled ? (
                          <StatusBadge tone="muted">Firm Terminal Off</StatusBadge>
                        ) : (
                          <StatusBadge tone="warning">Disabled by Firm</StatusBadge>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        <Button
                          size="sm"
                          variant={state.platformLocked ? "secondary" : "ghost"}
                          className="h-7 gap-1 px-2 text-[11px]"
                          disabled={!config.platformTerminalEnabled}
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Lock Policy Dialog */}
      <Dialog open={Boolean(lockTarget)} onOpenChange={(open) => !open && setLockTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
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
              Lock Reason (shown to Prop Firm Admin)
            </Label>
            <Textarea
              id="lock-reason-input"
              rows={3}
              value={lockReasonDraft}
              onChange={(e) => setLockReasonDraft(e.target.value)}
              placeholder="Explain why this feature is locked by Platform policy..."
            />
          </div>
          <DialogFooter className="gap-2">
            {lockTarget?.platformLocked ? (
              <Button variant="outline" onClick={() => handleConfirmLockChange(false)}>
                Unlock Feature
              </Button>
            ) : null}
            <Button variant="ghost" onClick={() => setLockTarget(null)}>
              Cancel
            </Button>
            <Button onClick={() => handleConfirmLockChange(true)}>
              {lockTarget?.platformLocked ? "Update Lock Reason" : "Apply Platform Lock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
  const tenants = useTenants();
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Super Admin";

  const tenantIds = useMemo(() => tenants.map((t) => t.id), [tenants]);
  const fleetConfigs = useFleetTerminalGovernance(tenantIds);
  const requests = useTerminalAccessRequests();

  const initialTenantId =
    params?.tenantId && tenants.some((t) => t.id === params.tenantId)
      ? params.tenantId
      : tenants[0]?.id ?? "tenant-alpha";

  const [selectedTenantId, setSelectedTenantId] = useState<string>(initialTenantId);
  const [fleetSearch, setFleetSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled" | "close_only">("all");
  const [activeTab, setActiveTab] = useState<"workbench" | "requests">("workbench");

  // Request review modal state
  const [reviewingReq, setReviewingReq] = useState<TerminalFeatureAccessRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"approved" | "declined">("approved");
  const [reviewNote, setReviewNote] = useState("");

  const configByTenant = useMemo(() => {
    const map = new Map(fleetConfigs.map((c) => [c.tenantId, c]));
    return map;
  }, [fleetConfigs]);

  const fleetRows = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    return tenants
      .map((t) => {
        const cfg = configByTenant.get(t.id);
        const policy = cfg ? resolveEffectiveTerminalPolicy(cfg) : null;
        return { tenant: t, cfg, policy };
      })
      .filter((row) => {
        if (q && !`${row.tenant.name} ${row.tenant.id} ${row.tenant.plan}`.toLowerCase().includes(q)) {
          return false;
        }
        if (statusFilter === "enabled") return Boolean(row.cfg?.platformTerminalEnabled);
        if (statusFilter === "disabled") return !row.cfg?.platformTerminalEnabled;
        if (statusFilter === "close_only") return Boolean(row.policy?.closeOnlyMode);
        return true;
      });
  }, [tenants, configByTenant, fleetSearch, statusFilter]);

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

  const handleQuickTenantToggle = (tenantId: string, tenantName: string, nextEnabled: boolean) => {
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
      detail: `${nextEnabled ? "Enabled" : "Disabled"} Web Trading Terminal for ${tenantName} from fleet matrix.`,
    });
    toast({
      title: `${tenantName} terminal ${nextEnabled ? "enabled" : "disabled"}`,
    });
  };

  const handleSubmitReview = () => {
    if (!reviewingReq) return;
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

  return (
    <Page>
      <PageHeader
        title="Web Trading Terminal Governance"
        description="Enable the built-in Web Trading Terminal for selected prop firms, provision granular terminal features, enforce platform risk ceilings, and review firm access requests."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("broker-servers")}
            >
              Trading Servers &amp; Bridges
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        {/* Fleet KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Firms With Terminal Enabled"
            value={`${kpis.enabledFirms} / ${tenants.length}`}
            deltaLabel="Platform-entitled firms"
            icon={Monitor}
          />
          <MetricCard
            label="Provisioned Feature Grants"
            value={kpis.totalProvisioned}
            deltaLabel={`Across ${TERMINAL_FEATURE_CATALOG.length} catalog capabilities`}
            icon={SlidersHorizontal}
          />
          <MetricCard
            label="Pending Firm Requests"
            value={kpis.pendingRequests}
            deltaLabel={kpis.pendingRequests > 0 ? "Awaiting Super Admin review" : "Queue clear"}
            icon={Inbox}
            tone={kpis.pendingRequests > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Close-Only Guardrails Active"
            value={kpis.closeOnlyFirms}
            deltaLabel="Platform or firm liquidation mode"
            icon={ShieldAlert}
            tone={kpis.closeOnlyFirms > 0 ? "warning" : "default"}
          />
        </div>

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
                <Badge variant="secondary" className="ml-1 h-4 px-1.5 font-mono text-[10px]">
                  {kpis.pendingRequests}
                </Badge>
              ) : null}
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Fleet Matrix + Per-Firm Workbench */}
          <TabsContent value="workbench" className="space-y-6">
            {/* Fleet Table */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">Prop Firm Terminal Entitlements</h2>
                    <p className="text-xs text-muted-foreground">
                      Select any prop firm below to configure selective features, locks, and execution limits.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-52">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={fleetSearch}
                        onChange={(e) => setFleetSearch(e.target.value)}
                        placeholder="Search prop firms..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={statusFilter}
                      onValueChange={(v) =>
                        setStatusFilter(v as "all" | "enabled" | "disabled" | "close_only")
                      }
                    >
                      <SelectTrigger className="h-8 w-40 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Firms</SelectItem>
                        <SelectItem value="enabled">Terminal Enabled</SelectItem>
                        <SelectItem value="disabled">Terminal Disabled</SelectItem>
                        <SelectItem value="close_only">Close-Only Active</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-y border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-2.5">Prop Firm</th>
                        <th className="px-3 py-2.5">Terminal Access</th>
                        <th className="px-3 py-2.5">Tier</th>
                        <th className="px-3 py-2.5 text-right">Provisioned</th>
                        <th className="px-3 py-2.5 text-right">Active for Traders</th>
                        <th className="px-3 py-2.5 text-right">Max Lots</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {fleetRows.map(({ tenant, cfg, policy }) => {
                        const isSelected = tenant.id === selectedTenant.id;
                        const enabled = Boolean(cfg?.platformTerminalEnabled);
                        return (
                          <tr
                            key={tenant.id}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? "bg-muted/60" : "hover:bg-muted/25"
                            }`}
                            onClick={() => setSelectedTenantId(tenant.id)}
                          >
                            <td className="px-4 py-3">
                              <div className="font-medium text-foreground">{tenant.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {tenant.id} · {tenant.plan} plan
                              </div>
                            </td>
                            <td
                              className="px-3 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center gap-2">
                                <Switch
                                  aria-label={`Enable Web Terminal for ${tenant.name}`}
                                  checked={enabled}
                                  onCheckedChange={(checked) =>
                                    handleQuickTenantToggle(tenant.id, tenant.name, checked)
                                  }
                                />
                                <span className="text-[11px] text-muted-foreground">
                                  {enabled
                                    ? policy?.closeOnlyMode
                                      ? "Close-Only"
                                      : policy?.terminalEnabled
                                        ? "Live"
                                        : "Paused by Firm"
                                    : "Disabled"}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3 capitalize text-muted-foreground">
                              {cfg?.platformTier ?? "starter"}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums">
                              {policy?.provisionedCount ?? 0} / {TERMINAL_FEATURE_CATALOG.length}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums">
                              {policy?.effectiveEnabledCount ?? 0}
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums">
                              {policy?.maxOrderLots ?? 0}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant={isSelected ? "default" : "outline"}
                                className="h-7 text-[11px]"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTenantId(tenant.id);
                                }}
                              >
                                {isSelected ? "Configuring" : "Configure"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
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
              <CardHeader className="pb-3">
                <h2 className="text-sm font-semibold">Prop Firm Terminal &amp; Feature Requests</h2>
                <p className="text-xs text-muted-foreground">
                  Approving a request immediately provisions the requested feature (or activates the Pro Web Terminal) for that firm.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                {requests.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                    No terminal activation or feature access requests submitted yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {requests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-start justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="space-y-1">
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
                            Requested by {req.requestedBy} · {new Date(req.createdAt).toLocaleString()}
                            {req.decisionNote ? ` · Note: ${req.decisionNote}` : ""}
                          </p>
                        </div>

                        {req.status === "pending" ? (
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
            <DialogTitle>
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
    </Page>
  );
}
