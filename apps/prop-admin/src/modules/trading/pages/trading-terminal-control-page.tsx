"use client";

/**
 * Web Trading Terminal Control Plane — Prop Firm Admin
 * (`?view=trading-terminal-control`).
 *
 * Institutional Tier-2 control plane extending `@pfaas/platform-core`'s
 * two-tier entitlement matrix with:
 * - RBAC gating (`getTradingRoleCapabilities`)
 * - SEV-1 confirmation dialogs with live open-position/lot impact & mandatory
 *   audit reason for pausing the terminal or activating Close-Only mode
 * - 1-Click Operational Playbooks (Normal Ops, News Lockdown, LP Safe Mode,
 *   Conservative Funded Desk)
 * - Phase / Cohort Policy Matrix (Phase 1, Phase 2, Funded)
 * - Advanced Execution Guardrails (fat-finger confirm threshold, max slippage,
 *   price deviation guard, anti-HFT order-rate throttle, min SL distance,
 *   auto news-embargo banner, scheduled maintenance window)
 * - Asset-Class Emergency Kill Switches synced with Pre-Trade Restrictions
 * - Interactive Order Pre-Flight Policy Simulator & Governance Audit Log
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
  getTenantAccounts,
  getTenantPositions,
} from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import {
  useFirmTerminalGovernance,
  useFirmTerminalRequests,
} from "@/lib/platform/terminal-governance-hook";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import {
  getBlockedTrades,
  getNewsWindows,
  getSymbolRestrictions,
  usePreTradeVersion,
} from "@/lib/pre-trade-restriction-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  TERMINAL_PLAYBOOK_META,
  buildTerminalPolicyExportRows,
  computeTerminalControlMetrics,
  evaluateTerminalOrderPreflight,
  resolvePlaybookPreset,
  validateCriticalToggleReason,
  validateGuardrailsInput,
  type AssetClassId,
  type AssetClassTerminalPolicy,
  type AssetClassTerminalStatus,
  type ExecutionGuardrailsConfig,
  type OrderPreflightInput,
  type PhaseTerminalPolicy,
  type TerminalCohortPhase,
  type TerminalPlaybookId,
} from "@/modules/trading/trading-terminal-control-logic";
import {
  appendTerminalGovernanceLog,
  applyTerminalPlaybook,
  getTenantTerminalOpsConfig,
  updateAssetClassTerminalPolicy,
  updateExecutionGuardrails,
  updatePhaseTerminalPolicy,
  useTradingTerminalOpsVersion,
} from "@/modules/trading/trading-terminal-control-store";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FlaskConical,
  History,
  Inbox,
  Layers,
  Lock,
  Monitor,
  Play,
  PlusCircle,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
  Zap,
} from "lucide-react";

type CategoryFilter = "all" | TerminalFeatureCategory;
type RiskFilter = "all" | "high" | "medium" | "low";

function formatRequestTarget(target: TerminalRequestTarget): string {
  if (target === "__terminal_activation__") {
    return "Web Trading Terminal Activation";
  }
  return getTerminalFeatureCatalogItem(target).label;
}

function safeToLocalInput(iso: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms).toISOString().slice(0, 16);
}

function safeFromLocalInput(val: string): string {
  if (!val.trim()) return "";
  const ms = Date.parse(val);
  if (Number.isNaN(ms)) return "";
  return new Date(ms).toISOString();
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function riskBadgeClass(risk: "low" | "medium" | "high"): string {
  if (risk === "high") {
    return "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
  if (risk === "medium") {
    return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
}

function assetStatusBadge(status: AssetClassTerminalStatus) {
  if (status === "halted") {
    return <StatusBadge tone="danger">Halted</StatusBadge>;
  }
  if (status === "close_only") {
    return <StatusBadge tone="warning">Close-Only</StatusBadge>;
  }
  return <StatusBadge tone="success">Active</StatusBadge>;
}

export function TradingTerminalControlPage() {
  const { runtime, user, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const actor = user?.name ?? user?.email ?? "Prop Firm Admin";

  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canEdit = caps.canWriteAccounts;
  const canIntervene = caps.canIntervenePositions;
  const canExport = caps.canExportAccounts;

  const { config, policy } = useFirmTerminalGovernance(tenantId);
  const requests = useFirmTerminalRequests(tenantId);
  const opsVersion = useTradingTerminalOpsVersion();
  const preTradeVersion = usePreTradeVersion();

  const opsConfig = useMemo(() => {
    void opsVersion;
    return getTenantTerminalOpsConfig(
      tenantId,
      config.platformMaxOrderLots,
      config.platformMaxOpenPositions,
    );
  }, [
    tenantId,
    config.platformMaxOrderLots,
    config.platformMaxOpenPositions,
    opsVersion,
  ]);

  const accounts = useMemo(() => getTenantAccounts(tenantId), [tenantId]);
  const positions = useMemo(() => getTenantPositions(tenantId), [tenantId]);
  const bridgeServers = useMemo(() => getBridgeServers(), []);

  const openLotsTotal = useMemo(
    () => positions.reduce((sum, p) => sum + p.volume, 0),
    [positions],
  );

  const preTradeSummary = useMemo(() => {
    void preTradeVersion;
    const news = getNewsWindows().filter((w) => w.enabled);
    const symbols = getSymbolRestrictions().filter((s) => s.enabled);
    const blocked = getBlockedTrades().slice(0, 25);
    return { news, symbols, blocked };
  }, [preTradeVersion]);

  const highRiskEnabledCount = useMemo(
    () =>
      TERMINAL_FEATURE_CATALOG.filter(
        (item) => item.riskSensitivity === "high" && policy.features[item.id],
      ).length,
    [policy.features],
  );

  const metrics = useMemo(
    () =>
      computeTerminalControlMetrics({
        accountsCount: accounts.length,
        openPositionsCount: positions.length,
        openLotsTotal,
        bridgeServers,
        opsConfig,
        highRiskEnabledCount,
        activeNewsWindowsCount: preTradeSummary.news.length,
        blockedTradesCount: preTradeSummary.blocked.length,
      }),
    [
      accounts.length,
      positions.length,
      openLotsTotal,
      bridgeServers,
      opsConfig,
      highRiskEnabledCount,
      preTradeSummary.news.length,
      preTradeSummary.blocked.length,
    ],
  );

  // Filters for Available Features tab
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");

  // Guardrails draft state synced on tenant / config / ops changes
  const [firmLotsDraft, setFirmLotsDraft] = useState<string>(
    String(config.firmMaxOrderLots),
  );
  const [timeframeDraft, setTimeframeDraft] = useState<TerminalTimeframeOption>(
    config.firmDefaultTimeframe,
  );
  const [bannerDraft, setBannerDraft] = useState<string>(
    config.firmAnnouncementBanner ?? "",
  );
  const [guardrailsDraft, setGuardrailsDraft] =
    useState<ExecutionGuardrailsConfig>(opsConfig.guardrails);
  const [guardrailErrors, setGuardrailErrors] = useState<string[]>([]);

  const syncKey = `${tenantId}:${config.firmMaxOrderLots}:${config.firmDefaultTimeframe}:${config.firmAnnouncementBanner ?? ""}:${opsVersion}`;
  const [lastSyncKey, setLastSyncKey] = useState(syncKey);
  if (lastSyncKey !== syncKey) {
    setLastSyncKey(syncKey);
    setFirmLotsDraft(String(config.firmMaxOrderLots));
    setTimeframeDraft(config.firmDefaultTimeframe);
    setBannerDraft(config.firmAnnouncementBanner ?? "");
    setGuardrailsDraft(opsConfig.guardrails);
  }

  // SEV-1 kill-switch confirmation dialog
  const [criticalAction, setCriticalAction] = useState<
    null | { kind: "terminal_toggle"; nextValue: boolean } | { kind: "close_only_toggle"; nextValue: boolean }
  >(null);
  const [criticalReason, setCriticalReason] = useState("");
  const [criticalError, setCriticalError] = useState<string | null>(null);

  // Operational Playbook dialog
  const [pendingPlaybook, setPendingPlaybook] = useState<TerminalPlaybookId | null>(
    null,
  );
  const [playbookReason, setPlaybookReason] = useState("");
  const [playbookError, setPlaybookError] = useState<string | null>(null);

  // Phase Policy editor dialog
  const [editingPhase, setEditingPhase] = useState<TerminalCohortPhase | null>(null);
  const [phaseDraft, setPhaseDraft] = useState<PhaseTerminalPolicy | null>(null);
  const [phaseReason, setPhaseReason] = useState("");
  const [phaseError, setPhaseError] = useState<string | null>(null);

  // Asset-Class kill switch dialog
  const [editingAsset, setEditingAsset] = useState<AssetClassTerminalPolicy | null>(null);
  const [assetStatusDraft, setAssetStatusDraft] =
    useState<AssetClassTerminalStatus>("active");
  const [assetLotsDraft, setAssetLotsDraft] = useState("");
  const [assetNoteDraft, setAssetNoteDraft] = useState("");
  const [assetReason, setAssetReason] = useState("");
  const [assetError, setAssetError] = useState<string | null>(null);

  // Feature access request dialog
  const [requestTarget, setRequestTarget] = useState<TerminalRequestTarget | null>(
    null,
  );
  const [justification, setJustification] = useState("");

  // Order Pre-Flight Policy Simulator state
  const [simOrder, setSimOrder] = useState<OrderPreflightInput>({
    phase: "funded",
    assetClassId: "metals",
    symbol: "XAUUSD",
    side: "buy",
    lots: 5,
    orderMode: "one_click",
    hasStopLoss: true,
    slDistancePips: 10,
    ordersLastMinute: 2,
    requestedSlippagePips: 1.5,
    isClosingPosition: false,
    newsWindowActive: preTradeSummary.news.length > 0,
    newsWindowName: preTradeSummary.news[0]?.name ?? "US CPI Release",
  });

  const simResult = useMemo(
    () => evaluateTerminalOrderPreflight({ policy, opsConfig, order: simOrder }),
    [policy, opsConfig, simOrder],
  );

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
      if (riskFilter !== "all" && item.riskSensitivity !== riskFilter) return false;
      if (!q) return true;
      return `${item.label} ${item.description} ${item.categoryLabel} ${item.traderSurfaceHint}`
        .toLowerCase()
        .includes(q);
    });
  }, [provisionedCatalog, search, categoryFilter, riskFilter]);

  const pendingRequestFor = (target: TerminalRequestTarget) =>
    requests.find((r) => r.target === target && r.status === "pending");

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests],
  );

  const handleConfirmCriticalAction = () => {
    if (!criticalAction) return;
    const check = validateCriticalToggleReason(criticalReason);
    if (!check.valid) {
      setCriticalError(check.error);
      return;
    }

    if (criticalAction.kind === "terminal_toggle") {
      const nextEnabled = criticalAction.nextValue;
      const res = updateFirmTerminalSettings(
        tenantId,
        { firmTerminalEnabled: nextEnabled },
        actor,
      );
      if (!res.ok) {
        setCriticalError(res.reason ?? "Blocked by platform entitlement.");
        return;
      }
      const summary = `${nextEnabled ? "Resumed" : "Paused"} Web Trading Terminal access for ${tenantName} traders (${accounts.length} accounts, ${positions.length} open pos).`;
      appendTerminalGovernanceLog({
        tenantId,
        actor,
        action: nextEnabled ? "terminal_resumed" : "terminal_paused",
        severity: nextEnabled ? "info" : "critical",
        summary,
        reason: criticalReason.trim(),
        platformMaxLots: config.platformMaxOrderLots,
        platformMaxPos: config.platformMaxOpenPositions,
      });
      recordAudit({
        action: nextEnabled
          ? "trading_terminal.firm_enabled"
          : "trading_terminal.firm_paused",
        entity: "trading_terminal",
        entityId: tenantId,
        summary: `${summary} Reason: ${criticalReason.trim()}`,
        severity: nextEnabled ? "info" : "warning",
      });
      toast({
        title: nextEnabled ? "Web Terminal resumed" : "Web Terminal paused",
        description: summary,
      });
    } else {
      const nextCloseOnly = criticalAction.nextValue;
      const res = updateFirmTerminalSettings(
        tenantId,
        { firmCloseOnlyMode: nextCloseOnly },
        actor,
      );
      if (!res.ok) {
        setCriticalError(res.reason ?? "Blocked by platform lock.");
        return;
      }
      const summary = `${nextCloseOnly ? "Activated" : "Cleared"} firm-wide Close-Only mode (${positions.length} open pos affected).`;
      appendTerminalGovernanceLog({
        tenantId,
        actor,
        action: nextCloseOnly ? "close_only_enabled" : "close_only_cleared",
        severity: nextCloseOnly ? "critical" : "info",
        summary,
        reason: criticalReason.trim(),
        platformMaxLots: config.platformMaxOrderLots,
        platformMaxPos: config.platformMaxOpenPositions,
      });
      recordAudit({
        action: nextCloseOnly
          ? "trading_terminal.firm_close_only_on"
          : "trading_terminal.firm_close_only_off",
        entity: "trading_terminal",
        entityId: tenantId,
        summary: `${summary} Reason: ${criticalReason.trim()}`,
        severity: nextCloseOnly ? "warning" : "info",
      });
      toast({
        title: nextCloseOnly ? "Close-Only Mode Active" : "Full Execution Restored",
        description: summary,
      });
    }

    setCriticalAction(null);
    setCriticalReason("");
    setCriticalError(null);
  };

  const handleToggleRequireStopLoss = (nextReqSl: boolean) => {
    if (!canEdit) return;
    updateFirmTerminalSettings(tenantId, { firmRequireStopLoss: nextReqSl }, actor);
    appendTerminalGovernanceLog({
      tenantId,
      actor,
      action: "require_sl_toggled",
      severity: "info",
      summary: `${nextReqSl ? "Enabled" : "Disabled"} mandatory Stop-Loss globally.`,
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
    recordAudit({
      action: "trading_terminal.require_sl_updated",
      entity: "trading_terminal",
      entityId: tenantId,
      summary: `${nextReqSl ? "Enabled" : "Disabled"} mandatory Stop-Loss requirement.`,
      severity: "info",
    });
    toast({
      title: nextReqSl ? "Mandatory Stop-Loss active" : "Mandatory Stop-Loss disabled",
    });
  };

  const handleSaveAllGuardrails = () => {
    if (!canEdit) return;
    const requestedLots = Number(firmLotsDraft);
    const check = validateGuardrailsInput({
      firmMaxLots: requestedLots,
      platformMaxLots: config.platformMaxOrderLots,
      guardrails: guardrailsDraft,
    });
    if (!check.valid) {
      setGuardrailErrors(check.errors);
      toast({
        title: "Invalid guardrail values",
        description: check.errors[0],
        variant: "destructive",
      });
      return;
    }
    setGuardrailErrors([]);

    const res = updateFirmTerminalSettings(
      tenantId,
      {
        firmMaxOrderLots: requestedLots,
        firmDefaultTimeframe: timeframeDraft,
        firmAnnouncementBanner: bannerDraft.trim(),
      },
      actor,
    );
    if (!res.ok) {
      toast({
        title: "Guardrails blocked",
        description: res.reason,
        variant: "destructive",
      });
      return;
    }
    updateExecutionGuardrails({
      tenantId,
      actor,
      guardrails: guardrailsDraft,
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
    toast({
      title: "Execution guardrails saved",
      description: `Max ${requestedLots} lots · Confirm ≥${guardrailsDraft.confirmAboveLots} lots · ${guardrailsDraft.maxOrdersPerMinute} ord/min.`,
    });
  };

  const handleToggleFeature = (featureId: TerminalFeatureId, nextEnabled: boolean) => {
    if (!canEdit) return;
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
    appendTerminalGovernanceLog({
      tenantId,
      actor,
      action: nextEnabled ? "feature_enabled" : "feature_disabled",
      severity: item.riskSensitivity === "high" && nextEnabled ? "warning" : "info",
      summary: `${nextEnabled ? "Enabled" : "Disabled"} "${item.label}" for traders.`,
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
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
      title: `${item.shortLabel} ${nextEnabled ? "enabled" : "disabled"}`,
    });
  };

  const handleBulkUnlocked = (enabled: boolean) => {
    if (!canEdit) return;
    const res = setAllFirmUnlockedTerminalFeatures(tenantId, enabled, actor);
    if (!res.ok) {
      toast({ title: "Action blocked", description: res.reason, variant: "destructive" });
      return;
    }
    appendTerminalGovernanceLog({
      tenantId,
      actor,
      action: enabled ? "bulk_enable_unlocked" : "bulk_disable_unlocked",
      severity: enabled ? "warning" : "info",
      summary: `${enabled ? "Enabled" : "Disabled"} all unlocked provisioned terminal features.`,
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
    toast({
      title: enabled ? "All unlocked features enabled" : "All unlocked features disabled",
    });
  };

  const handleConfirmPlaybook = () => {
    if (!pendingPlaybook) return;
    const check = validateCriticalToggleReason(playbookReason);
    if (!check.valid) {
      setPlaybookError(check.error);
      return;
    }
    const res = applyTerminalPlaybook({
      tenantId,
      tenantName,
      actor,
      playbookId: pendingPlaybook,
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
      reason: playbookReason.trim(),
    });
    if (!res.ok) {
      setPlaybookError(res.error ?? "Failed to apply playbook.");
      return;
    }
    const meta = TERMINAL_PLAYBOOK_META.find((m) => m.id === pendingPlaybook);
    setPendingPlaybook(null);
    setPlaybookReason("");
    setPlaybookError(null);
    toast({
      title: `Playbook applied: ${meta?.shortLabel ?? pendingPlaybook}`,
      description: meta?.description,
    });
  };

  const handleSavePhasePolicy = () => {
    if (!editingPhase || !phaseDraft) return;
    const check = validateCriticalToggleReason(phaseReason);
    if (!check.valid) {
      setPhaseError(check.error);
      return;
    }
    if (
      !Number.isFinite(phaseDraft.maxOrderLots) ||
      phaseDraft.maxOrderLots < 0.01 ||
      phaseDraft.maxOrderLots > config.platformMaxOrderLots
    ) {
      setPhaseError(
        `Max order lots must be between 0.01 and ${config.platformMaxOrderLots}.`,
      );
      return;
    }
    updatePhaseTerminalPolicy({
      tenantId,
      actor,
      phase: editingPhase,
      patch: phaseDraft,
      reason: phaseReason.trim(),
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
    setEditingPhase(null);
    setPhaseDraft(null);
    setPhaseReason("");
    setPhaseError(null);
    toast({ title: "Cohort policy updated" });
  };

  const handleSaveAssetPolicy = () => {
    if (!editingAsset) return;
    const check = validateCriticalToggleReason(assetReason);
    if (!check.valid) {
      setAssetError(check.error);
      return;
    }
    const parsedOverride =
      assetLotsDraft.trim().length > 0 ? Number(assetLotsDraft) : null;
    if (
      parsedOverride !== null &&
      (!Number.isFinite(parsedOverride) ||
        parsedOverride < 0.01 ||
        parsedOverride > config.platformMaxOrderLots)
    ) {
      setAssetError(
        `Asset lot cap override must be between 0.01 and ${config.platformMaxOrderLots}.`,
      );
      return;
    }
    updateAssetClassTerminalPolicy({
      tenantId,
      actor,
      assetClassId: editingAsset.id,
      status: assetStatusDraft,
      maxLotsOverride: parsedOverride,
      note: assetNoteDraft.trim(),
      reason: assetReason.trim(),
      platformMaxLots: config.platformMaxOrderLots,
      platformMaxPos: config.platformMaxOpenPositions,
    });
    setEditingAsset(null);
    setAssetReason("");
    setAssetError(null);
    toast({
      title: `${editingAsset.label} set to ${assetStatusDraft.toUpperCase()}`,
    });
  };

  const handleSubmitRequest = () => {
    if (!requestTarget) return;
    submitTerminalFeatureRequest({
      tenantId,
      tenantName,
      target: requestTarget,
      requestedBy: actor,
      justification:
        justification.trim() ||
        "Requested by Prop Firm Admin for trader desk rollout.",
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
      description: `${formatRequestTarget(requestTarget)} queued for review.`,
    });
    setRequestTarget(null);
    setJustification("");
  };

  const handleExportPolicyCsv = () => {
    const rows = buildTerminalPolicyExportRows(config, policy, opsConfig);
    exportToCsv(
      rows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "item", header: "Control / Cohort", value: (r) => r.item },
        { key: "value", header: "State / Value", value: (r) => r.value },
        { key: "detail", header: "Detail", value: (r) => r.detail },
      ],
      `terminal-policy-${tenantId}-${Date.now()}.csv`,
    );
    toast({
      title: "Terminal policy exported",
      description: `${rows.length} policy rows exported.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Web Trading Terminal Control Plane"
        description={`Tier-2 execution controls, cohort policies, asset-class kill switches, playbooks, and live order simulation for ${tenantName}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => navigate("pre-trade-restrictions")}
            >
              Pre-Trade Rules
              <ExternalLink className="ms-1 h-3 w-3" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => navigate("server-catalog")}
            >
              <Server className="me-1 h-3 w-3" />
              Servers
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={!canExport}
              onClick={handleExportPolicyCsv}
            >
              <Download className="me-1 h-3 w-3" />
              Export Policy CSV
            </Button>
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
        }
      />

      <PageContent className="space-y-5">
        {/* RBAC & Playbook Status Banner */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs",
            canEdit
              ? "border-sky-500/30 bg-sky-500/5 text-foreground"
              : "border-amber-500/40 bg-amber-500/10 text-foreground",
          )}
        >
          <div className="flex items-center gap-2">
            {canEdit ? (
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            ) : (
              <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {canEdit ? (
                <>
                  <strong>Control plane armed.</strong> SEV-1 toggles, playbooks, cohort overrides, and asset-class halts require an audit reason and log under <strong>{actor}</strong>.
                </>
              ) : (
                <>
                  <strong>Read-only inspection mode.</strong> Your role lacks <code>account.write</code> permission — terminal controls and kill switches are locked.
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px] uppercase">
              Playbook: {opsConfig.activePlaybook}
            </Badge>
            {metrics.maintenanceScheduled && (
              <Badge variant="outline" className="border-amber-500/40 text-amber-600 text-[10px]">
                Maintenance Armed
              </Badge>
            )}
          </div>
        </div>

        {/* 5-Card Live KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Platform Tier"
            value={
              config.platformTerminalEnabled
                ? config.platformTier.toUpperCase()
                : "DISABLED"
            }
            deltaLabel={
              config.platformTerminalEnabled
                ? `Ceiling ${config.platformMaxOrderLots} lots · ${config.platformMaxOpenPositions} pos`
                : "Requires Platform activation"
            }
            icon={Monitor}
          />
          <MetricCard
            label="Active Features"
            value={`${policy.effectiveEnabledCount} / ${policy.provisionedCount}`}
            deltaLabel={`${metrics.highRiskEnabledCount} high-risk active`}
            icon={SlidersHorizontal}
            tone={policy.terminalEnabled ? "positive" : "warning"}
          />
          <MetricCard
            label="Live Fleet Impact"
            value={metrics.openPositionsCount}
            deltaLabel={`${metrics.openLotsTotal} lots · ${metrics.accountsCount} accts · ${metrics.onlineServersCount}/${metrics.totalServersCount} srv`}
            icon={Activity}
          />
          <MetricCard
            label="Asset & Pre-Trade"
            value={`${metrics.restrictedAssetClassesCount} restricted`}
            deltaLabel={`${metrics.activeNewsWindowsCount} news win · ${metrics.blockedTradesCount} blocked`}
            icon={ShieldAlert}
            tone={metrics.restrictedAssetClassesCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Access Requests"
            value={pendingCount}
            deltaLabel={
              unprovisionedCatalog.length > 0
                ? `${unprovisionedCatalog.length} unprovisioned`
                : "Full catalog unlocked"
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
                Platform Super Admin has not enabled the built-in browser Web Terminal for your firm yet.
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
                    disabled={!canEdit}
                    onClick={() => {
                      setRequestTarget("__terminal_activation__");
                      setJustification(
                        "Requesting built-in Web Trading Terminal activation for our trader portal.",
                      );
                    }}
                  >
                    <PlusCircle className="me-1.5 h-4 w-4" />
                    Request Web Terminal Activation
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* 1-Click Operational Playbooks */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Zap className="h-4 w-4 text-primary" />
                  Operational Risk Playbooks
                </CardTitle>
                <CardDescription className="text-xs">
                  Atomically coordinate global flags, execution guardrails, cohort caps, and asset-class kill switches in one audited action.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {TERMINAL_PLAYBOOK_META.map((pb) => {
                  const isActive = opsConfig.activePlaybook === pb.id;
                  return (
                    <button
                      key={pb.id}
                      type="button"
                      disabled={!canIntervene}
                      onClick={() => {
                        setPendingPlaybook(pb.id);
                        setPlaybookReason("");
                        setPlaybookError(null);
                      }}
                      className={cn(
                        "rounded-lg border p-3 text-start transition-colors",
                        isActive
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40",
                        !canIntervene && "cursor-not-allowed opacity-60",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {pb.shortLabel}
                        </span>
                        {isActive ? (
                          <Badge variant="default" className="text-[9px]">
                            Active
                          </Badge>
                        ) : pb.severity === "critical" ? (
                          <Badge variant="destructive" className="text-[9px]">
                            SEV-1
                          </Badge>
                        ) : pb.severity === "warning" ? (
                          <Badge variant="outline" className="border-amber-500/40 text-amber-600 text-[9px]">
                            Caution
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        {pb.description}
                      </p>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Guarded Firm Master Switches */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Master Access &amp; Emergency Kill Switches
                </CardTitle>
                <CardDescription className="text-xs">
                  Pausing the terminal or toggling Close-Only opens a SEV-1 impact dialog showing live open positions before executing.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-3">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="firm-terminal-toggle" className="text-xs font-medium">
                      Enable Terminal for Traders
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      {accounts.length} trader account(s) affected immediately.
                    </p>
                  </div>
                  <Switch
                    id="firm-terminal-toggle"
                    disabled={!canEdit}
                    checked={config.firmTerminalEnabled}
                    onCheckedChange={(nextVal) => {
                      setCriticalAction({ kind: "terminal_toggle", nextValue: nextVal });
                      setCriticalReason("");
                      setCriticalError(null);
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="firm-close-only-toggle" className="text-xs font-medium">
                        Firm Close-Only Mode
                      </Label>
                      {config.platformCloseOnlyLock ? (
                        <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {config.platformCloseOnlyLock
                        ? "Locked ON by Platform Super Admin."
                        : "Block new entries; allow exits only."}
                    </p>
                  </div>
                  <Switch
                    id="firm-close-only-toggle"
                    checked={policy.closeOnlyMode}
                    disabled={!canIntervene || config.platformCloseOnlyLock}
                    onCheckedChange={(nextVal) => {
                      setCriticalAction({ kind: "close_only_toggle", nextValue: nextVal });
                      setCriticalReason("");
                      setCriticalError(null);
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="firm-req-sl-toggle" className="text-xs font-medium">
                      Mandatory Stop-Loss
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Require SL (&ge;{guardrailsDraft.minSlDistancePips}p) on new orders.
                    </p>
                  </div>
                  <Switch
                    id="firm-req-sl-toggle"
                    disabled={!canEdit}
                    checked={config.firmRequireStopLoss}
                    onCheckedChange={handleToggleRequireStopLoss}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Control Plane Tabs */}
            <Tabs defaultValue="available" className="space-y-4">
              <TabsList className="flex flex-wrap h-auto">
                <TabsTrigger value="available" className="gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Features ({provisionedCatalog.length})
                </TabsTrigger>
                <TabsTrigger value="guardrails" className="gap-1.5">
                  <Layers className="h-3.5 w-3.5" />
                  Guardrails &amp; Cohorts
                </TabsTrigger>
                <TabsTrigger value="assets" className="gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Asset Kill Switches
                  {metrics.restrictedAssetClassesCount > 0 && (
                    <Badge variant="destructive" className="ms-1 h-4 px-1 text-[9px]">
                      {metrics.restrictedAssetClassesCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="request" className="gap-1.5">
                  <PlusCircle className="h-3.5 w-3.5" />
                  Requests ({unprovisionedCatalog.length})
                  {pendingCount > 0 ? (
                    <Badge variant="secondary" className="ms-1 h-4 px-1.5 font-mono text-[10px]">
                      {pendingCount}
                    </Badge>
                  ) : null}
                </TabsTrigger>
                <TabsTrigger value="preview" className="gap-1.5">
                  <FlaskConical className="h-3.5 w-3.5" />
                  Preview &amp; Simulator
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
                          Filter by category or risk sensitivity and toggle unlocked features for traders.
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-44">
                          <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                          <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Filter features..."
                            className="h-8 ps-8 text-xs"
                          />
                        </div>
                        <Select
                          value={categoryFilter}
                          onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
                        >
                          <SelectTrigger className="h-8 w-36 text-xs">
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
                        <Select
                          value={riskFilter}
                          onValueChange={(v) => setRiskFilter(v as RiskFilter)}
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Risk</SelectItem>
                            <SelectItem value="high">High Risk</SelectItem>
                            <SelectItem value="medium">Medium Risk</SelectItem>
                            <SelectItem value="low">Low Risk</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!canEdit}
                          className="h-8 text-xs"
                          onClick={() => handleBulkUnlocked(true)}
                        >
                          Enable All
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canEdit}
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
                        <table className="w-full text-start text-xs">
                          <thead>
                            <tr className="border-y border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                              <th className="px-4 py-2.5">Feature</th>
                              <th className="px-3 py-2.5">Risk</th>
                              <th className="px-3 py-2.5">Category</th>
                              <th className="px-3 py-2.5">Trader Status</th>
                              <th className="px-4 py-2.5 text-end">Enable</th>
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
                                    <p className="mt-0.5 max-w-lg text-[11px] text-muted-foreground">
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
                                  <td className="px-3 py-3 align-top">
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] capitalize",
                                        riskBadgeClass(item.riskSensitivity),
                                      )}
                                    >
                                      {item.riskSensitivity}
                                    </Badge>
                                  </td>
                                  <td className="px-3 py-3 align-top text-muted-foreground">
                                    {item.categoryLabel}
                                  </td>
                                  <td className="px-3 py-3 align-top">
                                    {!config.firmTerminalEnabled ? (
                                      <StatusBadge tone="warning">Terminal Paused</StatusBadge>
                                    ) : effective ? (
                                      <StatusBadge tone="success">Live</StatusBadge>
                                    ) : (
                                      <StatusBadge tone="muted">Hidden</StatusBadge>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 align-top text-end">
                                    <Switch
                                      aria-label={`Toggle ${item.label} for traders`}
                                      checked={
                                        state.platformLocked
                                          ? true
                                          : state.firmEnabledForTraders
                                      }
                                      disabled={!canEdit || state.platformLocked}
                                      onCheckedChange={(checked) =>
                                        handleToggleFeature(item.id, checked)
                                      }
                                    />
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

              {/* TAB 2: Execution Guardrails & Cohort Policy Matrix */}
              <TabsContent value="guardrails" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Execution Guardrails &amp; Scheduled Maintenance
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Enforce fat-finger confirmation thresholds, slippage ceilings, anti-HFT rate throttles, and planned close-only maintenance windows.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Max Order Lots (Ceiling {config.platformMaxOrderLots})
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          step="any"
                          value={firmLotsDraft}
                          onChange={(e) => setFirmLotsDraft(e.target.value)}
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Fat-Finger Confirm Above (Lots)
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          step="0.1"
                          value={guardrailsDraft.confirmAboveLots}
                          onChange={(e) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              confirmAboveLots: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Max Slippage Tolerance (Pips)
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          step="0.5"
                          value={guardrailsDraft.maxSlippagePips}
                          onChange={(e) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              maxSlippagePips: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Price Deviation Guard (Pips)
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          step="0.5"
                          value={guardrailsDraft.maxPriceDeviationPips}
                          onChange={(e) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              maxPriceDeviationPips: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Order-Rate Throttle (Orders/min)
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          value={guardrailsDraft.maxOrdersPerMinute}
                          onChange={(e) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              maxOrdersPerMinute: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Min Stop-Loss Distance (Pips)
                        </Label>
                        <Input
                          type="number"
                          disabled={!canEdit}
                          step="0.5"
                          value={guardrailsDraft.minSlDistancePips}
                          onChange={(e) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              minSlDistancePips: Number(e.target.value),
                            }))
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Default Chart Timeframe
                        </Label>
                        <Select
                          disabled={!canEdit}
                          value={timeframeDraft}
                          onValueChange={(v) =>
                            setTimeframeDraft(v as TerminalTimeframeOption)
                          }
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
                      <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                        <span>Auto-banner on news embargo</span>
                        <Switch
                          disabled={!canEdit}
                          checked={guardrailsDraft.autoBannerOnNewsEmbargo}
                          onCheckedChange={(v) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              autoBannerOnNewsEmbargo: v,
                            }))
                          }
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">
                        Trader Terminal Notice Banner
                      </Label>
                      <Input
                        disabled={!canEdit}
                        value={bannerDraft}
                        onChange={(e) => setBannerDraft(e.target.value)}
                        placeholder="e.g. CPI release at 13:30 UTC — manage leverage carefully."
                        className="h-9 text-xs"
                      />
                    </div>

                    {/* Maintenance Window */}
                    <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-foreground">
                            Scheduled Maintenance Window
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Automatically enters Close-Only before planned LP/bridge restarts.
                          </div>
                        </div>
                        <Switch
                          disabled={!canEdit}
                          checked={guardrailsDraft.maintenanceWindow.enabled}
                          onCheckedChange={(v) =>
                            setGuardrailsDraft((g) => ({
                              ...g,
                              maintenanceWindow: {
                                ...g.maintenanceWindow,
                                enabled: v,
                              },
                            }))
                          }
                        />
                      </div>
                      {guardrailsDraft.maintenanceWindow.enabled && (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Start (UTC)
                            </Label>
                            <Input
                              type="datetime-local"
                              disabled={!canEdit}
                              value={safeToLocalInput(
                                guardrailsDraft.maintenanceWindow.startUtc,
                              )}
                              onChange={(e) =>
                                setGuardrailsDraft((g) => ({
                                  ...g,
                                  maintenanceWindow: {
                                    ...g.maintenanceWindow,
                                    startUtc: safeFromLocalInput(e.target.value),
                                  },
                                }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              End (UTC)
                            </Label>
                            <Input
                              type="datetime-local"
                              disabled={!canEdit}
                              value={safeToLocalInput(
                                guardrailsDraft.maintenanceWindow.endUtc,
                              )}
                              onChange={(e) =>
                                setGuardrailsDraft((g) => ({
                                  ...g,
                                  maintenanceWindow: {
                                    ...g.maintenanceWindow,
                                    endUtc: safeFromLocalInput(e.target.value),
                                  },
                                }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Close-Only Lead (min)
                            </Label>
                            <Input
                              type="number"
                              disabled={!canEdit}
                              value={guardrailsDraft.maintenanceWindow.closeOnlyLeadMinutes}
                              onChange={(e) =>
                                setGuardrailsDraft((g) => ({
                                  ...g,
                                  maintenanceWindow: {
                                    ...g.maintenanceWindow,
                                    closeOnlyLeadMinutes: Number(e.target.value),
                                  },
                                }))
                              }
                              className="h-8 font-mono text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Notice Text
                            </Label>
                            <Input
                              disabled={!canEdit}
                              value={guardrailsDraft.maintenanceWindow.reason}
                              onChange={(e) =>
                                setGuardrailsDraft((g) => ({
                                  ...g,
                                  maintenanceWindow: {
                                    ...g.maintenanceWindow,
                                    reason: e.target.value,
                                  },
                                }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {guardrailErrors.length > 0 && (
                      <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                        {guardrailErrors.map((err) => (
                          <p key={err}>&bull; {err}</p>
                        ))}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        disabled={!canEdit}
                        onClick={handleSaveAllGuardrails}
                      >
                        Save Execution Guardrails
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Phase / Cohort Policy Matrix */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Phase / Cohort Policy Matrix
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Apply tighter execution rules on Funded accounts while keeping Evaluation phases flexible.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead>
                          <tr className="border-y border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            <th className="px-4 py-2.5">Cohort</th>
                            <th className="px-3 py-2.5">Mode</th>
                            <th className="px-3 py-2.5">Max Lots</th>
                            <th className="px-3 py-2.5">Max Pos</th>
                            <th className="px-3 py-2.5">Mandatory SL</th>
                            <th className="px-3 py-2.5">1-Click</th>
                            <th className="px-3 py-2.5">Copier</th>
                            <th className="px-4 py-2.5 text-end">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {(["phase-1", "phase-2", "funded"] as const).map((key) => {
                            const p = opsConfig.phasePolicies[key];
                            return (
                              <tr key={key} className="hover:bg-muted/25">
                                <td className="px-4 py-3 font-medium text-foreground">
                                  {p.label}
                                </td>
                                <td className="px-3 py-3">
                                  {p.closeOnly ? (
                                    <StatusBadge tone="warning">Close-Only</StatusBadge>
                                  ) : (
                                    <StatusBadge tone="success">Open</StatusBadge>
                                  )}
                                </td>
                                <td className="px-3 py-3 font-mono">{p.maxOrderLots}</td>
                                <td className="px-3 py-3 font-mono">{p.maxOpenPositions}</td>
                                <td className="px-3 py-3">
                                  {p.requireStopLoss ? "Required" : "Optional"}
                                </td>
                                <td className="px-3 py-3">
                                  {p.allowOneClick ? "Allowed" : "Off"}
                                </td>
                                <td className="px-3 py-3">
                                  {p.allowAccountCopier ? "Allowed" : "Off"}
                                </td>
                                <td className="px-4 py-3 text-end">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[11px]"
                                    disabled={!canEdit}
                                    onClick={() => {
                                      setEditingPhase(key);
                                      setPhaseDraft({ ...p });
                                      setPhaseReason("");
                                      setPhaseError(null);
                                    }}
                                  >
                                    Edit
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
              </TabsContent>

              {/* TAB 3: Asset-Class Kill Switches + Live Pre-Trade Feed */}
              <TabsContent value="assets" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Asset-Class Emergency Kill Switches
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Halt or set volatile asset classes (Metals, Indices, Crypto) to Close-Only without taking the entire Web Terminal offline.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {opsConfig.assetClassPolicies.map((asset) => (
                      <div
                        key={asset.id}
                        className="rounded-lg border bg-muted/20 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-foreground">
                              {asset.label}
                            </div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {asset.sampleSymbols.join(" · ")}
                            </div>
                          </div>
                          {assetStatusBadge(asset.status)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Lot cap override:{" "}
                          <span className="font-mono font-medium text-foreground">
                            {asset.maxLotsOverride ?? "Inherit global"}
                          </span>
                        </div>
                        {asset.note && (
                          <p className="text-[11px] italic text-muted-foreground">
                            {asset.note}
                          </p>
                        )}
                        <div className="pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 w-full text-[11px]"
                            disabled={!canIntervene}
                            onClick={() => {
                              setEditingAsset(asset);
                              setAssetStatusDraft(asset.status);
                              setAssetLotsDraft(
                                asset.maxLotsOverride
                                  ? String(asset.maxLotsOverride)
                                  : "",
                              );
                              setAssetNoteDraft(asset.note);
                              setAssetReason("");
                              setAssetError(null);
                            }}
                          >
                            Configure Gate
                          </Button>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* Live Pre-Trade Integration Panel */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-sm font-semibold">
                          Active Pre-Trade News Windows ({preTradeSummary.news.length})
                        </CardTitle>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("news-embargo-control")}
                        >
                          Manage
                          <ExternalLink className="ms-1 h-3 w-3" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {preTradeSummary.news.length === 0 ? (
                        <p className="text-muted-foreground">
                          No active news embargo windows configured.
                        </p>
                      ) : (
                        preTradeSummary.news.slice(0, 5).map((w) => (
                          <div
                            key={w.id}
                            className="flex items-center justify-between gap-2 rounded border px-3 py-2"
                          >
                            <div>
                              <div className="font-medium text-foreground">{w.name}</div>
                              <div className="text-[10px] text-muted-foreground">
                                Symbol: {w.symbol} · {formatDateTime(w.startTime)}
                              </div>
                            </div>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {w.severity}
                            </Badge>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-sm font-semibold">
                          Recent Blocked Orders ({preTradeSummary.blocked.length})
                        </CardTitle>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          onClick={() => navigate("pre-trade-restrictions")}
                        >
                          View All
                          <ExternalLink className="ms-1 h-3 w-3" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {preTradeSummary.blocked.length === 0 ? (
                        <p className="text-muted-foreground">
                          No blocked order events recorded in the enforcement log.
                        </p>
                      ) : (
                        preTradeSummary.blocked.slice(0, 5).map((b) => (
                          <div
                            key={b.id}
                            className="flex items-center justify-between gap-2 rounded border px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-medium text-foreground">
                                {b.symbol} · {b.side.toUpperCase()} {b.volume} lots
                              </div>
                              <div className="truncate text-[10px] text-muted-foreground">
                                {b.reason}
                              </div>
                            </div>
                            <Badge variant="outline" className="shrink-0 text-[10px]">
                              {b.restrictionType}
                            </Badge>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* TAB 4: Unprovisioned Features & Access Requests */}
              <TabsContent value="request" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Additional Features Available From Platform
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Request access from Platform Super Admin to unlock additional Web Terminal features.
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
                                    · {item.categoryLabel} · {item.recommendedTier}
                                  </span>
                                </div>
                                <p className="max-w-xl text-xs text-muted-foreground">
                                  {item.description}
                                </p>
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
                                    disabled={!canEdit}
                                    onClick={() => {
                                      setRequestTarget(item.id);
                                      setJustification("");
                                    }}
                                  >
                                    <PlusCircle className="me-1.5 h-3.5 w-3.5" />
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
                                {req.requestedBy} · {formatDateTime(req.createdAt)}
                                {req.decisionNote ? ` · Note: ${req.decisionNote}` : ""}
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

              {/* TAB 5: Effective Preview, Order Pre-Flight Simulator & Audit Log */}
              <TabsContent value="preview" className="space-y-4">
                {/* Interactive Order Pre-Flight Policy Simulator */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                      <FlaskConical className="h-4 w-4 text-primary" />
                      Order Pre-Flight Policy Simulator
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Test how Platform + Firm + Cohort + Asset-Class + Guardrail rules resolve against a synthetic trader order.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Cohort Phase</Label>
                        <Select
                          value={simOrder.phase}
                          onValueChange={(v) =>
                            setSimOrder((s) => ({ ...s, phase: v as TerminalCohortPhase }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="phase-1">Phase 1 Evaluation</SelectItem>
                            <SelectItem value="phase-2">Phase 2 Verification</SelectItem>
                            <SelectItem value="funded">Funded Account</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Asset Class</Label>
                        <Select
                          value={simOrder.assetClassId}
                          onValueChange={(v) =>
                            setSimOrder((s) => ({
                              ...s,
                              assetClassId: v as AssetClassId,
                            }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {opsConfig.assetClassPolicies.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Order Mode</Label>
                        <Select
                          value={simOrder.orderMode}
                          onValueChange={(v) =>
                            setSimOrder((s) => ({
                              ...s,
                              orderMode: v as OrderPreflightInput["orderMode"],
                            }))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="market">Market</SelectItem>
                            <SelectItem value="limit">Pending Limit</SelectItem>
                            <SelectItem value="one_click">1-Click Execution</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Order Size (Lots)</Label>
                        <Input
                          type="number"
                          step="0.5"
                          value={simOrder.lots}
                          onChange={(e) =>
                            setSimOrder((s) => ({ ...s, lots: Number(e.target.value) }))
                          }
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">SL Distance (Pips)</Label>
                        <Input
                          type="number"
                          step="1"
                          disabled={!simOrder.hasStopLoss}
                          value={simOrder.slDistancePips}
                          onChange={(e) =>
                            setSimOrder((s) => ({
                              ...s,
                              slDistancePips: Number(e.target.value),
                            }))
                          }
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Orders Last Min</Label>
                        <Input
                          type="number"
                          value={simOrder.ordersLastMinute}
                          onChange={(e) =>
                            setSimOrder((s) => ({
                              ...s,
                              ordersLastMinute: Number(e.target.value),
                            }))
                          }
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <label className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs">
                        <span>Has Stop-Loss</span>
                        <Switch
                          checked={simOrder.hasStopLoss}
                          onCheckedChange={(v) =>
                            setSimOrder((s) => ({ ...s, hasStopLoss: v }))
                          }
                        />
                      </label>
                      <label className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs">
                        <span>Closing Existing Pos</span>
                        <Switch
                          checked={simOrder.isClosingPosition}
                          onCheckedChange={(v) =>
                            setSimOrder((s) => ({ ...s, isClosingPosition: v }))
                          }
                        />
                      </label>
                    </div>

                    <div
                      className={cn(
                        "rounded-lg border p-3.5 space-y-2",
                        simResult.outcome === "REJECTED"
                          ? "border-rose-500/40 bg-rose-500/5"
                          : simResult.outcome === "CONFIRM_REQUIRED"
                            ? "border-amber-500/40 bg-amber-500/5"
                            : "border-emerald-500/40 bg-emerald-500/5",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground">
                          Simulated Decision
                        </span>
                        <StatusBadge
                          tone={
                            simResult.outcome === "REJECTED"
                              ? "danger"
                              : simResult.outcome === "CONFIRM_REQUIRED"
                                ? "warning"
                                : "success"
                          }
                        >
                          {simResult.outcome.replace(/_/g, " ")}
                        </StatusBadge>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {simResult.checks.map((c) => (
                          <div
                            key={c.rule}
                            className="flex items-start gap-2 rounded bg-background/80 px-2.5 py-1.5 text-[11px]"
                          >
                            {c.status === "pass" ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : c.status === "warn" ? (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            )}
                            <div>
                              <span className="font-medium text-foreground">{c.rule}: </span>
                              <span className="text-muted-foreground">{c.detail}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Effective Feature Summary */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                      <Eye className="h-4 w-4 text-primary" />
                      Effective Feature Surface ({policy.effectiveEnabledCount} active)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
                    <div className="divide-y divide-border rounded-lg border">
                      {TERMINAL_FEATURE_CATALOG.filter((c) => policy.features[c.id]).map(
                        (item) => (
                          <div key={item.id} className="flex items-center justify-between px-3 py-2">
                            <span className="flex items-center gap-1.5 font-medium text-foreground">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              {item.label}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {item.categoryLabel}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                    <div className="divide-y divide-border rounded-lg border">
                      {TERMINAL_FEATURE_CATALOG.filter((c) => !policy.features[c.id]).map(
                        (item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between px-3 py-2 text-muted-foreground"
                          >
                            <span>{item.label}</span>
                            <span className="text-[10px]">
                              {!config.features[item.id].platformProvisioned
                                ? "Not provisioned"
                                : !config.firmTerminalEnabled
                                  ? "Terminal paused"
                                  : "Disabled by firm"}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Governance Audit Log */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                      <History className="h-4 w-4 text-primary" />
                      Terminal Governance Audit Log ({opsConfig.logs.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="max-h-[280px] space-y-2 overflow-y-auto text-xs">
                    {opsConfig.logs.length === 0 ? (
                      <p className="text-muted-foreground">
                        No terminal governance mutations recorded yet in this session.
                      </p>
                    ) : (
                      opsConfig.logs.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-start justify-between gap-2 rounded border px-3 py-2"
                        >
                          <div className="space-y-0.5">
                            <div className="font-medium text-foreground">
                              {entry.summary}
                            </div>
                            {entry.reason && (
                              <div className="text-[11px] text-muted-foreground">
                                Reason: {entry.reason}
                              </div>
                            )}
                            <div className="text-[10px] text-muted-foreground">
                              {entry.actor} · {formatDateTime(entry.at)}
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "shrink-0 text-[10px] capitalize",
                              entry.severity === "critical"
                                ? "border-rose-500/40 text-rose-600"
                                : entry.severity === "warning"
                                  ? "border-amber-500/40 text-amber-600"
                                  : "text-muted-foreground",
                            )}
                          >
                            {entry.severity}
                          </Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </PageContent>

      {/* SEV-1 Critical Toggle Dialog */}
      <Dialog
        open={criticalAction !== null}
        onOpenChange={(o) => !o && setCriticalAction(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {criticalAction?.kind === "terminal_toggle"
                ? criticalAction.nextValue
                  ? "Resume Web Terminal for All Traders?"
                  : "Pause Web Terminal for All Traders?"
                : criticalAction?.nextValue
                  ? "Enable Firm-Wide Close-Only Mode?"
                  : "Clear Firm-Wide Close-Only Mode?"}
            </DialogTitle>
            <DialogDescription>
              Live impact: <strong>{accounts.length}</strong> account(s),{" "}
              <strong>{positions.length}</strong> open position(s) (
              <strong>{openLotsTotal.toFixed(2)} lots</strong>).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Mandatory Audit Reason (min 5 chars)</Label>
            <Textarea
              rows={3}
              value={criticalReason}
              onChange={(e) => {
                setCriticalReason(e.target.value);
                if (criticalError) setCriticalError(null);
              }}
              placeholder="Incident ticket, LP degradation, or scheduled event basis..."
            />
            {criticalError && (
              <p className="text-[11px] font-medium text-destructive">
                {criticalError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCriticalAction(null)}>
              Cancel
            </Button>
            <Button
              variant={
                criticalAction?.kind === "terminal_toggle" && !criticalAction.nextValue
                  ? "destructive"
                  : criticalAction?.kind === "close_only_toggle" && criticalAction.nextValue
                    ? "destructive"
                    : "default"
              }
              onClick={handleConfirmCriticalAction}
            >
              Confirm &amp; Log
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Apply Operational Playbook Dialog */}
      <Dialog
        open={pendingPlaybook !== null}
        onOpenChange={(o) => !o && setPendingPlaybook(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Play className="h-4 w-4 text-primary" />
              Apply{" "}
              {pendingPlaybook
                ? resolvePlaybookPreset(
                    pendingPlaybook,
                    config.platformMaxOrderLots,
                    config.platformMaxOpenPositions,
                  ).label
                : ""}
            </DialogTitle>
            <DialogDescription>
              {pendingPlaybook
                ? resolvePlaybookPreset(
                    pendingPlaybook,
                    config.platformMaxOrderLots,
                    config.platformMaxOpenPositions,
                  ).description
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Mandatory Audit Reason (min 5 chars)</Label>
            <Textarea
              rows={2}
              value={playbookReason}
              onChange={(e) => {
                setPlaybookReason(e.target.value);
                if (playbookError) setPlaybookError(null);
              }}
              placeholder="e.g. NFP release window / bridge latency spike"
            />
            {playbookError && (
              <p className="text-[11px] font-medium text-destructive">
                {playbookError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingPlaybook(null)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmPlaybook}>Apply Playbook</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Phase Cohort Policy Dialog */}
      <Dialog
        open={editingPhase !== null && phaseDraft !== null}
        onOpenChange={(o) => {
          if (!o) {
            setEditingPhase(null);
            setPhaseDraft(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Cohort Policy — {phaseDraft?.label}</DialogTitle>
            <DialogDescription>
              Override execution limits specifically for this account phase.
            </DialogDescription>
          </DialogHeader>
          {phaseDraft && (
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Max Order Lots</Label>
                  <Input
                    type="number"
                    step="0.5"
                    value={phaseDraft.maxOrderLots}
                    onChange={(e) =>
                      setPhaseDraft({
                        ...phaseDraft,
                        maxOrderLots: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Open Positions</Label>
                  <Input
                    type="number"
                    value={phaseDraft.maxOpenPositions}
                    onChange={(e) =>
                      setPhaseDraft({
                        ...phaseDraft,
                        maxOpenPositions: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center justify-between rounded border px-3 py-2">
                  Close-Only
                  <Switch
                    checked={phaseDraft.closeOnly}
                    onCheckedChange={(v) =>
                      setPhaseDraft({ ...phaseDraft, closeOnly: v })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded border px-3 py-2">
                  Mandatory SL
                  <Switch
                    checked={phaseDraft.requireStopLoss}
                    onCheckedChange={(v) =>
                      setPhaseDraft({ ...phaseDraft, requireStopLoss: v })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded border px-3 py-2">
                  1-Click Trading
                  <Switch
                    checked={phaseDraft.allowOneClick}
                    onCheckedChange={(v) =>
                      setPhaseDraft({ ...phaseDraft, allowOneClick: v })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded border px-3 py-2">
                  Account Copier
                  <Switch
                    checked={phaseDraft.allowAccountCopier}
                    onCheckedChange={(v) =>
                      setPhaseDraft({ ...phaseDraft, allowAccountCopier: v })
                    }
                  />
                </label>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Audit Reason (min 5 chars)</Label>
                <Textarea
                  rows={2}
                  value={phaseReason}
                  onChange={(e) => {
                    setPhaseReason(e.target.value);
                    if (phaseError) setPhaseError(null);
                  }}
                />
                {phaseError && (
                  <p className="text-[11px] font-medium text-destructive">
                    {phaseError}
                  </p>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setEditingPhase(null);
                setPhaseDraft(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleSavePhasePolicy}>Save Cohort Policy</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Asset-Class Kill Switch Dialog */}
      <Dialog
        open={editingAsset !== null}
        onOpenChange={(o) => !o && setEditingAsset(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Gate — {editingAsset?.label}</DialogTitle>
            <DialogDescription>
              Symbols: {editingAsset?.sampleSymbols.join(", ")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Execution State</Label>
              <Select
                value={assetStatusDraft}
                onValueChange={(v) =>
                  setAssetStatusDraft(v as AssetClassTerminalStatus)
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active (Full Trading)</SelectItem>
                  <SelectItem value="close_only">Close-Only (Exits Only)</SelectItem>
                  <SelectItem value="halted">Halted (Block All Orders)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">
                Max Lot Override (optional, blank = inherit global)
              </Label>
              <Input
                type="number"
                step="0.5"
                value={assetLotsDraft}
                onChange={(e) => setAssetLotsDraft(e.target.value)}
                placeholder={`Max ${config.platformMaxOrderLots}`}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Desk Note (optional)</Label>
              <Input
                value={assetNoteDraft}
                onChange={(e) => setAssetNoteDraft(e.target.value)}
                placeholder="e.g. Wide spreads during NY rollover"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Audit Reason (min 5 chars)</Label>
              <Textarea
                rows={2}
                value={assetReason}
                onChange={(e) => {
                  setAssetReason(e.target.value);
                  if (assetError) setAssetError(null);
                }}
              />
              {assetError && (
                <p className="text-[11px] font-medium text-destructive">
                  {assetError}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAsset(null)}>
              Cancel
            </Button>
            <Button
              variant={assetStatusDraft === "active" ? "default" : "destructive"}
              onClick={handleSaveAssetPolicy}
            >
              Update Asset Gate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
              Submit a formal provisioning request to Platform Super Admin for{" "}
              {tenantName}.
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
