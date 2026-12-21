"use client";

/**
 * Web Trading Terminal Control — Prop Firm Admin
 *
 * Tier 2 control surface enabling Prop Firm Admins to:
 *  - Inspect the firm's Platform Super Admin Web Terminal entitlement and tier
 *  - Enable or disable the Web Terminal for their traders (within platform entitlement)
 *  - Toggle any unlocked platform-provisioned feature ON or OFF for traders
 *  - Configure firm-level trader guardrails (Close-Only mode, Mandatory Stop-Loss,
 *    firm max lot cap within platform ceiling, default timeframe, notice banner)
 *  - Submit activation or feature access requests to Platform Super Admin for
 *    unprovisioned features and track approval decisions
 *  - Preview the exact effective terminal experience live for traders
 */

import { useMemo, useState } from "react";
import {
  TERMINAL_FEATURE_CATALOG,
  TERMINAL_FEATURE_CATEGORY_LABELS,
  TERMINAL_TIMEFRAME_OPTIONS,
  getTerminalFeatureCatalogItem,
  setAllFirmUnlockedTerminalFeatures,
  submitTerminalFeatureRequest,
  toggleFirmTerminalFeature,
  updateFirmTerminalSettings,
  type TerminalFeatureCategory,
  type TerminalFeatureId,
  type TerminalRequestTarget,
  type TerminalTimeframeOption,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useFirmTerminalGovernance,
  useFirmTerminalRequests,
} from "@/lib/platform/terminal-governance-hook";
import { recordAudit } from "@/lib/audit";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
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
  CheckCircle2,
  Eye,
  Inbox,
  Lock,
  Monitor,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

type CategoryFilter = "all" | TerminalFeatureCategory;

function formatRequestTarget(target: TerminalRequestTarget): string {
  if (target === "__terminal_activation__") {
    return "Web Trading Terminal Activation";
  }
  return getTerminalFeatureCatalogItem(target).label;
}

export function TradingTerminalControlPage() {
  const { runtime, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const actor = user?.name ?? "Prop Firm Admin";

  const { config, policy } = useFirmTerminalGovernance(tenantId);
  const requests = useFirmTerminalRequests(tenantId);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [firmLotsDraft, setFirmLotsDraft] = useState<string>(String(config.firmMaxOrderLots));
  const [timeframeDraft, setTimeframeDraft] = useState<TerminalTimeframeOption>(
    config.firmDefaultTimeframe,
  );
  const [bannerDraft, setBannerDraft] = useState<string>(config.firmAnnouncementBanner ?? "");

  // Keep draft inputs aligned when switching tenants or platform ceilings change
  const syncKey = `${tenantId}:${config.firmMaxOrderLots}:${config.firmDefaultTimeframe}:${config.firmAnnouncementBanner ?? ""}`;
  const [lastSyncKey, setLastSyncKey] = useState(syncKey);
  if (lastSyncKey !== syncKey) {
    setLastSyncKey(syncKey);
    setFirmLotsDraft(String(config.firmMaxOrderLots));
    setTimeframeDraft(config.firmDefaultTimeframe);
    setBannerDraft(config.firmAnnouncementBanner ?? "");
  }

  // Request access dialog
  const [requestTarget, setRequestTarget] = useState<TerminalRequestTarget | null>(null);
  const [justification, setJustification] = useState("");

  const provisionedCatalog = useMemo(
    () =>
      TERMINAL_FEATURE_CATALOG.filter(
        (item) => config.features[item.id].platformProvisioned,
      ),
    [config.features],
  );

  const unprovisionedCatalog = useMemo(
    () =>
      TERMINAL_FEATURE_CATALOG.filter(
        (item) => !config.features[item.id].platformProvisioned,
      ),
    [config.features],
  );

  const filteredProvisioned = useMemo(() => {
    const q = search.trim().toLowerCase();
    return provisionedCatalog.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      return `${item.label} ${item.description} ${item.categoryLabel} ${item.traderSurfaceHint}`
        .toLowerCase()
        .includes(q);
    });
  }, [provisionedCatalog, search, categoryFilter]);

  const pendingRequestFor = (target: TerminalRequestTarget) =>
    requests.find((r) => r.target === target && r.status === "pending");

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests],
  );

  const handleToggleFirmTerminal = (nextEnabled: boolean) => {
    const res = updateFirmTerminalSettings(
      tenantId,
      { firmTerminalEnabled: nextEnabled },
      actor,
    );
    if (!res.ok) {
      toast({
        title: "Cannot enable Web Terminal",
        description: res.reason,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: nextEnabled
        ? "trading_terminal.firm_enabled"
        : "trading_terminal.firm_paused",
      entity: "trading_terminal",
      entityId: tenantId,
      summary: `${nextEnabled ? "Enabled" : "Paused"} Web Trading Terminal access for ${tenantName} traders.`,
      severity: nextEnabled ? "info" : "warning",
    });
    toast({
      title: nextEnabled ? "Web Terminal live for traders" : "Web Terminal paused for traders",
      description: nextEnabled
        ? "Traders can now open /web-terminal with your active feature set."
        : "Traders will see a maintenance/unavailable notice until you re-enable access.",
    });
  };

  const handleToggleCloseOnly = (nextCloseOnly: boolean) => {
    const res = updateFirmTerminalSettings(
      tenantId,
      { firmCloseOnlyMode: nextCloseOnly },
      actor,
    );
    if (!res.ok) {
      toast({ title: "Update blocked", description: res.reason, variant: "destructive" });
      return;
    }
    recordAudit({
      action: nextCloseOnly
        ? "trading_terminal.firm_close_only_on"
        : "trading_terminal.firm_close_only_off",
      entity: "trading_terminal",
      entityId: tenantId,
      summary: `${nextCloseOnly ? "Activated" : "Cleared"} firm Close-Only mode on Web Terminal.`,
      severity: nextCloseOnly ? "warning" : "info",
    });
    toast({
      title: nextCloseOnly ? "Close-Only Mode Enabled" : "Normal Order Entry Restored",
      description: nextCloseOnly
        ? "New position openings are blocked in the Web Terminal; exits remain permitted."
        : "Traders can resume opening new orders.",
    });
  };

  const handleToggleRequireStopLoss = (nextReqSl: boolean) => {
    updateFirmTerminalSettings(tenantId, { firmRequireStopLoss: nextReqSl }, actor);
    recordAudit({
      action: "trading_terminal.require_sl_updated",
      entity: "trading_terminal",
      entityId: tenantId,
      summary: `${nextReqSl ? "Enabled" : "Disabled"} mandatory Stop-Loss requirement on Web Terminal orders.`,
      severity: "info",
    });
    toast({
      title: nextReqSl ? "Mandatory Stop-Loss active" : "Mandatory Stop-Loss disabled",
      description: nextReqSl
        ? "Orders without a valid Stop-Loss will be rejected before routing."
        : "Traders may submit orders without pre-attaching a Stop-Loss.",
    });
  };

  const handleSaveGuardrails = () => {
    const requestedLots = Number(firmLotsDraft);
    const clampedLots = Math.max(
      0.01,
      Math.min(config.platformMaxOrderLots, Number.isFinite(requestedLots) ? requestedLots : config.firmMaxOrderLots),
    );
    const res = updateFirmTerminalSettings(
      tenantId,
      {
        firmMaxOrderLots: clampedLots,
        firmDefaultTimeframe: timeframeDraft,
        firmAnnouncementBanner: bannerDraft.trim(),
      },
      actor,
    );
    if (res.ok) {
      setFirmLotsDraft(String(clampedLots));
      recordAudit({
        action: "trading_terminal.guardrails_updated",
        entity: "trading_terminal",
        entityId: tenantId,
        summary: `Updated firm Web Terminal guardrails (max ${clampedLots} lots, default ${timeframeDraft}).`,
        severity: "info",
      });
      toast({
        title: "Terminal guardrails saved",
        description: `Max ${clampedLots} lots/order · Default chart ${timeframeDraft}.`,
      });
    }
  };

  const handleToggleFeature = (featureId: TerminalFeatureId, nextEnabled: boolean) => {
    const item = getTerminalFeatureCatalogItem(featureId);
    const res = toggleFirmTerminalFeature(tenantId, featureId, nextEnabled, actor);
    if (!res.ok) {
      toast({
        title: `Cannot change ${item.shortLabel}`,
        description: res.reason,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: nextEnabled
        ? "trading_terminal.feature_enabled_for_traders"
        : "trading_terminal.feature_disabled_for_traders",
      entity: "trading_terminal_feature",
      entityId: featureId,
      summary: `${nextEnabled ? "Enabled" : "Disabled"} Web Terminal feature "${item.label}" for ${tenantName} traders.`,
      severity: "info",
    });
    toast({
      title: `${item.shortLabel} ${nextEnabled ? "enabled" : "disabled"} for traders`,
      description: nextEnabled
        ? "Now visible in the Trader Web Terminal."
        : "Hidden from the Trader Web Terminal immediately.",
    });
  };

  const handleBulkUnlocked = (enabled: boolean) => {
    const res = setAllFirmUnlockedTerminalFeatures(tenantId, enabled, actor);
    if (!res.ok) {
      toast({ title: "Action blocked", description: res.reason, variant: "destructive" });
      return;
    }
    recordAudit({
      action: enabled
        ? "trading_terminal.bulk_enable_unlocked"
        : "trading_terminal.bulk_disable_unlocked",
      entity: "trading_terminal",
      entityId: tenantId,
      summary: `${enabled ? "Enabled" : "Disabled"} all unlocked provisioned Web Terminal features for traders.`,
      severity: "info",
    });
    toast({
      title: enabled ? "All unlocked features enabled" : "All unlocked features disabled",
      description: "Platform-locked features remain governed by Platform policy.",
    });
  };

  const handleSubmitRequest = () => {
    if (!requestTarget) return;
    submitTerminalFeatureRequest({
      tenantId,
      tenantName,
      target: requestTarget,
      requestedBy: actor,
      justification: justification.trim() || "Requested by Prop Firm Admin for trader desk rollout.",
    });
    recordAudit({
      action: "trading_terminal.access_requested",
      entity: "trading_terminal_request",
      entityId: requestTarget,
      summary: `Submitted request to Platform Super Admin for ${formatRequestTarget(requestTarget)}.`,
      severity: "info",
    });
    toast({
      title: "Request sent to Platform Super Admin",
      description: `${formatRequestTarget(requestTarget)} is now in the Platform review queue.`,
    });
    setRequestTarget(null);
    setJustification("");
  };

  return (
    <Page>
      <PageHeader
        title="Web Trading Terminal Control"
        description={`Configure which Platform-provisioned Web Terminal capabilities and risk guardrails are active for ${tenantName} traders.`}
        actions={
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
        }
      />

      <PageContent className="space-y-6">
        {/* Top KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Platform Entitlement"
            value={config.platformTerminalEnabled ? config.platformTier.toUpperCase() : "DISABLED"}
            deltaLabel={
              config.platformTerminalEnabled
                ? `Max ${config.platformMaxOrderLots} lots · ${config.platformMaxOpenPositions} open pos`
                : "Requires Platform activation"
            }
            icon={Monitor}
          />
          <MetricCard
            label="Provisioned Features"
            value={`${policy.provisionedCount} / ${TERMINAL_FEATURE_CATALOG.length}`}
            deltaLabel="Unlocked by Platform Super Admin"
            icon={SlidersHorizontal}
          />
          <MetricCard
            label="Active for Traders"
            value={`${policy.effectiveEnabledCount} / ${policy.provisionedCount}`}
            deltaLabel={
              policy.terminalEnabled
                ? `${policy.lockedCount} platform-locked`
                : "Terminal currently offline"
            }
            icon={ShieldCheck}
            tone={policy.terminalEnabled ? "positive" : "warning"}
          />
          <MetricCard
            label="Feature Requests"
            value={pendingCount}
            deltaLabel={
              unprovisionedCatalog.length > 0
                ? `${unprovisionedCatalog.length} additional features available`
                : "Full catalog provisioned"
            }
            icon={Inbox}
          />
        </div>

        {/* Platform Disabled Entitlement Gate */}
        {!config.platformTerminalEnabled ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Web Trading Terminal Is Not Activated for {tenantName}
              </CardTitle>
              <CardDescription>
                Platform Super Admin has not enabled the built-in browser Web Terminal for your firm yet. Traders currently connect via external broker platforms.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {config.platformNotes ? (
                <p className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                  Platform note: {config.platformNotes}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                {pendingRequestFor("__terminal_activation__") ? (
                  <StatusBadge tone="warning">
                    Activation Request Pending Platform Review
                  </StatusBadge>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      setRequestTarget("__terminal_activation__");
                      setJustification(
                        "Requesting built-in Web Trading Terminal activation for our trader portal.",
                      );
                    }}
                  >
                    <PlusCircle className="mr-1.5 h-4 w-4" />
                    Request Web Terminal Activation
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Firm Master Switches & Risk Guardrails */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Firm Terminal Access &amp; Trader Guardrails
                </CardTitle>
                <CardDescription className="text-xs">
                  Changes apply immediately to all {tenantName} traders on the Web Trading Terminal.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                    <div className="space-y-0.5">
                      <Label htmlFor="firm-terminal-toggle" className="text-xs font-medium">
                        Enable Terminal for Traders
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Pause or resume trader access to /web-terminal.
                      </p>
                    </div>
                    <Switch
                      id="firm-terminal-toggle"
                      checked={config.firmTerminalEnabled}
                      onCheckedChange={handleToggleFirmTerminal}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <Label htmlFor="firm-close-only-toggle" className="text-xs font-medium">
                          Close-Only Mode
                        </Label>
                        {config.platformCloseOnlyLock ? (
                          <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                        ) : null}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {config.platformCloseOnlyLock
                          ? "Locked ON by Platform Super Admin."
                          : "Block new entries while allowing position exits."}
                      </p>
                    </div>
                    <Switch
                      id="firm-close-only-toggle"
                      checked={policy.closeOnlyMode}
                      disabled={config.platformCloseOnlyLock}
                      onCheckedChange={handleToggleCloseOnly}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                    <div className="space-y-0.5">
                      <Label htmlFor="firm-req-sl-toggle" className="text-xs font-medium">
                        Mandatory Stop-Loss
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Require a protective Stop-Loss on every new order.
                      </p>
                    </div>
                    <Switch
                      id="firm-req-sl-toggle"
                      checked={config.firmRequireStopLoss}
                      onCheckedChange={handleToggleRequireStopLoss}
                    />
                  </div>
                </div>

                {/* Guardrail Parameters Row */}
                <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-12">
                  <div className="space-y-1.5 md:col-span-3">
                    <Label htmlFor="firm-max-lots" className="text-xs text-muted-foreground">
                      Max Order Size (Lots)
                    </Label>
                    <Input
                      id="firm-max-lots"
                      type="number"
                      min={0.01}
                      max={config.platformMaxOrderLots}
                      step="any"
                      value={firmLotsDraft}
                      onChange={(e) => setFirmLotsDraft(e.target.value)}
                      className="h-9 font-mono text-xs tabular-nums"
                    />
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      Platform ceiling: {config.platformMaxOrderLots} lots
                    </p>
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-xs text-muted-foreground">Default Timeframe</Label>
                    <Select
                      value={timeframeDraft}
                      onValueChange={(v) => setTimeframeDraft(v as TerminalTimeframeOption)}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TERMINAL_TIMEFRAME_OPTIONS.map((tf) => (
                          <SelectItem key={tf} value={tf}>
                            {tf.toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-5">
                    <Label htmlFor="firm-banner" className="text-xs text-muted-foreground">
                      Trader Terminal Notice Banner (Optional)
                    </Label>
                    <Input
                      id="firm-banner"
                      value={bannerDraft}
                      onChange={(e) => setBannerDraft(e.target.value)}
                      placeholder="e.g., CPI release at 13:30 UTC — manage open leverage carefully."
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="flex items-end md:col-span-2">
                    <Button size="sm" onClick={handleSaveGuardrails} className="h-9 w-full">
                      Save Guardrails
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Feature Control Tabs */}
            <Tabs defaultValue="available" className="space-y-4">
              <TabsList>
                <TabsTrigger value="available" className="gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Available Features ({provisionedCatalog.length})
                </TabsTrigger>
                <TabsTrigger value="request" className="gap-1.5">
                  <PlusCircle className="h-3.5 w-3.5" />
                  Unprovisioned &amp; Requests ({unprovisionedCatalog.length})
                  {pendingCount > 0 ? (
                    <Badge variant="secondary" className="ml-1 h-4 px-1.5 font-mono text-[10px]">
                      {pendingCount}
                    </Badge>
                  ) : null}
                </TabsTrigger>
                <TabsTrigger value="preview" className="gap-1.5">
                  <Eye className="h-3.5 w-3.5" />
                  Effective Trader Preview
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: Available Platform-Provisioned Features */}
              <TabsContent value="available">
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <CardTitle className="text-sm font-semibold">
                          Provisioned Terminal Features
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Only features provisioned by Platform Super Admin appear below. Toggle any unlocked feature ON or OFF for your traders.
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-48">
                          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                          <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Filter features..."
                            className="h-8 pl-8 text-xs"
                          />
                        </div>
                        <Select
                          value={categoryFilter}
                          onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
                        >
                          <SelectTrigger className="h-8 w-40 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Categories</SelectItem>
                            {(
                              Object.keys(
                                TERMINAL_FEATURE_CATEGORY_LABELS,
                              ) as TerminalFeatureCategory[]
                            ).map((cat) => (
                              <SelectItem key={cat} value={cat}>
                                {TERMINAL_FEATURE_CATEGORY_LABELS[cat]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => handleBulkUnlocked(true)}
                        >
                          Enable All
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs"
                          onClick={() => handleBulkUnlocked(false)}
                        >
                          Disable Unlocked
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {filteredProvisioned.length === 0 ? (
                      <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                        No provisioned features match your current filter.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-y border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                              <th className="px-4 py-2.5">Feature</th>
                              <th className="px-3 py-2.5">Category</th>
                              <th className="px-3 py-2.5">Trader Status</th>
                              <th className="px-4 py-2.5 text-right">Enable for Traders</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {filteredProvisioned.map((item) => {
                              const state = config.features[item.id];
                              const effective = policy.features[item.id];
                              return (
                                <tr key={item.id} className="hover:bg-muted/25">
                                  <td className="px-4 py-3 align-top">
                                    <div className="flex items-center gap-1.5 font-medium text-foreground">
                                      <span>{item.label}</span>
                                      {state.platformLocked ? (
                                        <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                                      ) : null}
                                    </div>
                                    <p className="mt-0.5 max-w-lg text-[11px] leading-relaxed text-muted-foreground">
                                      {item.description}
                                    </p>
                                    <p className="mt-1 text-[10.5px] text-muted-foreground/80">
                                      Controls: {item.traderSurfaceHint}
                                    </p>
                                    {state.platformLocked && state.lockReason ? (
                                      <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                        Platform lock: {state.lockReason}
                                      </p>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-3 align-top text-muted-foreground">
                                    {item.categoryLabel}
                                  </td>
                                  <td className="px-3 py-3 align-top">
                                    {!config.firmTerminalEnabled ? (
                                      <StatusBadge tone="warning">Terminal Paused</StatusBadge>
                                    ) : effective ? (
                                      <StatusBadge tone="success">Live for Traders</StatusBadge>
                                    ) : (
                                      <StatusBadge tone="muted">Hidden from Traders</StatusBadge>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 align-top text-right">
                                    <div className="inline-flex items-center gap-2">
                                      {state.platformLocked ? (
                                        <span className="text-[11px] text-muted-foreground">
                                          Locked On
                                        </span>
                                      ) : null}
                                      <Switch
                                        aria-label={`Toggle ${item.label} for traders`}
                                        checked={state.platformLocked ? true : state.firmEnabledForTraders}
                                        disabled={state.platformLocked}
                                        onCheckedChange={(checked) =>
                                          handleToggleFeature(item.id, checked)
                                        }
                                      />
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 2: Unprovisioned Features & Access Requests */}
              <TabsContent value="request" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Additional Features Available From Platform
                    </CardTitle>
                    <CardDescription className="text-xs">
                      These Web Terminal capabilities are not currently provisioned for {tenantName}. Request access from Platform Super Admin to unlock them.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    {unprovisionedCatalog.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        All {TERMINAL_FEATURE_CATALOG.length} Web Terminal capabilities are provisioned for {tenantName}.
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {unprovisionedCatalog.map((item) => {
                          const state = config.features[item.id];
                          const pending = pendingRequestFor(item.id);
                          return (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-start justify-between gap-4 px-4 py-3.5"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-foreground">
                                    {item.label}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground">
                                    · {item.categoryLabel} · Recommended: {item.recommendedTier}
                                  </span>
                                </div>
                                <p className="max-w-xl text-xs text-muted-foreground">
                                  {item.description}
                                </p>
                                {state.platformLocked && state.lockReason ? (
                                  <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                    <Lock className="h-3 w-3" />
                                    {state.lockReason}
                                  </p>
                                ) : null}
                              </div>

                              <div>
                                {state.platformLocked ? (
                                  <StatusBadge tone="muted">Compliance Locked</StatusBadge>
                                ) : pending ? (
                                  <StatusBadge tone="warning">Request Pending</StatusBadge>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 text-xs"
                                    onClick={() => {
                                      setRequestTarget(item.id);
                                      setJustification("");
                                    }}
                                  >
                                    <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                                    Request Access
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Request History */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Submitted Access Requests ({requests.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {requests.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No requests submitted by {tenantName} yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {requests.map((req) => (
                          <div
                            key={req.id}
                            className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-medium text-foreground">
                                {formatRequestTarget(req.target)}
                              </div>
                              <p className="text-muted-foreground">{req.justification}</p>
                              <p className="text-[11px] text-muted-foreground">
                                Requested by {req.requestedBy} ·{" "}
                                {new Date(req.createdAt).toLocaleString()}
                                {req.decisionNote ? ` · Platform note: ${req.decisionNote}` : ""}
                              </p>
                            </div>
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
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 3: Effective Trader Experience Preview */}
              <TabsContent value="preview">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Live Effective Trader Policy (/web-terminal)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Exact resolved configuration currently enforced inside the Trader Portal Web Terminal for {tenantName}.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Terminal Status</div>
                        <div className="mt-1 font-semibold text-foreground">
                          {policy.terminalEnabled ? "Accessible to Traders" : "Blocked / Offline"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Execution Mode</div>
                        <div className="mt-1 font-semibold text-foreground">
                          {policy.closeOnlyMode
                            ? `Close-Only (${policy.closeOnlySource})`
                            : "Full Two-Way Execution"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Effective Order Caps</div>
                        <div className="mt-1 font-mono font-semibold tabular-nums text-foreground">
                          {policy.maxOrderLots} lots · {policy.maxOpenPositions} pos
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="text-[11px] text-muted-foreground">Order Safety</div>
                        <div className="mt-1 font-semibold text-foreground">
                          {policy.requireStopLoss ? "Stop-Loss Mandatory" : "Stop-Loss Optional"}
                          {" · "}
                          {policy.defaultTimeframe.toUpperCase()}
                        </div>
                      </div>
                    </div>

                    {policy.announcementBanner ? (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-amber-900 dark:text-amber-200">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span>Active Trader Banner: {policy.announcementBanner}</span>
                      </div>
                    ) : null}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <div className="font-medium text-foreground">
                          Visible &amp; Enabled for Traders ({policy.effectiveEnabledCount})
                        </div>
                        <div className="divide-y divide-border rounded-lg border border-border">
                          {TERMINAL_FEATURE_CATALOG.filter((c) => policy.features[c.id]).map(
                            (item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between px-3 py-2"
                              >
                                <span className="flex items-center gap-2 font-medium text-foreground">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  {item.label}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {item.categoryLabel}
                                </span>
                              </div>
                            ),
                          )}
                          {policy.effectiveEnabledCount === 0 ? (
                            <div className="px-3 py-4 text-center text-muted-foreground">
                              No terminal features are active for traders.
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="font-medium text-foreground">
                          Hidden or Unavailable ({TERMINAL_FEATURE_CATALOG.length - policy.effectiveEnabledCount})
                        </div>
                        <div className="divide-y divide-border rounded-lg border border-border">
                          {TERMINAL_FEATURE_CATALOG.filter((c) => !policy.features[c.id]).map(
                            (item) => {
                              const st = config.features[item.id];
                              return (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between px-3 py-2 text-muted-foreground"
                                >
                                  <span>{item.label}</span>
                                  <span className="text-[11px]">
                                    {!st.platformProvisioned
                                      ? "Not provisioned"
                                      : !config.firmTerminalEnabled
                                        ? "Terminal paused"
                                        : "Disabled by firm"}
                                  </span>
                                </div>
                              );
                            },
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </PageContent>

      {/* Request Feature / Activation Dialog */}
      <Dialog
        open={Boolean(requestTarget)}
        onOpenChange={(open) => !open && setRequestTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Request {requestTarget ? formatRequestTarget(requestTarget) : ""}
            </DialogTitle>
            <DialogDescription>
              Submit a formal provisioning request to Platform Super Admin for {tenantName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="terminal-req-justification" className="text-xs">
              Business &amp; Risk Justification
            </Label>
            <Textarea
              id="terminal-req-justification"
              rows={3}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Describe which trader cohorts or challenge plans need this capability..."
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setRequestTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitRequest}>Submit Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
