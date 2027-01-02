"use client";

/**
 * Trading Events Page — 5-Category Surveillance Rule Engine, Dry-Run Trade
 * Simulator & Persistent Violation Adjudication Desk (`?view=trading-events`).
 *
 * Covers News, Copy Trading, Inverse Trading, Weekend Hold, and Tick-Scalping
 * rules with phase scoping, quantitative thresholds, repeat-strike escalation,
 * add-on exemptions, Shadow Mode dry-run toggle, live Risk Case escalation, and
 * audited Forgive / Profit-Deduction / Hard-Breach adjudication.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  Copy,
  Download,
  FlaskConical,
  Layers,
  Lock,
  Newspaper,
  Pencil,
  Plus,
  Radio,
  Repeat,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import { EmptyState } from "@/components/platform/guards";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import {
  StatusBadge,
  breachSeverityTone,
  formatCurrency,
} from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTradingEventRules,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { manualFailAccount } from "@/modules/trading/account-state-store";
import { createRiskCase } from "../risk-case-store";
import {
  CATEGORY_META,
  ENFORCEMENT_META,
  EVENT_RULE_CATEGORIES,
  buildRulesCsvRows,
  buildTenantViolations,
  buildViolationsCsvRows,
  computeTradingEventsSummary,
  hydrateBaseRules,
  mergeEventRules,
  simulateTradeAgainstRules,
  validateDispositionReason,
  validateEventRule,
  type EnforcementAction,
  type EnhancedTradingEventRule,
  type EventRuleCategory,
  type PhaseScope,
  type SimulationInput,
  type TradingViolationItem,
  type ViolationStatus,
} from "../trading-events-logic";
import {
  attachViolationRiskCase,
  createCustomEventRule,
  deleteCustomEventRule,
  recordViolationDisposition,
  reopenViolation,
  saveEventRule,
  setEngineShadowMode,
  toggleEventRuleActive,
  useTradingEventsOpsState,
} from "../trading-events-ops-store";

type PageTab = EventRuleCategory | "violations";

function categoryIcon(cat: EventRuleCategory) {
  switch (cat) {
    case "news":
      return Newspaper;
    case "copy":
      return Copy;
    case "inverse":
      return Repeat;
    case "weekend":
      return CalendarDays;
    case "tick-scalping":
    default:
      return Zap;
  }
}

function phaseLabel(phase: string): "Phase 1" | "Phase 2" | "Funded" {
  if (phase === "phase-1") return "Phase 1";
  if (phase === "phase-2") return "Phase 2";
  return "Funded";
}

function scopeLabel(scope: PhaseScope): string {
  switch (scope) {
    case "funded-only":
      return "Funded only";
    case "evaluation-only":
      return "Eval only";
    case "all":
    default:
      return "All phases";
  }
}

export function TradingEventsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const ops = useTradingEventsOpsState();
  const tenantAccounts = useMemo(() => getTenantAccounts(tid), [tid]);

  const baseRules = useMemo(() => hydrateBaseRules(getTradingEventRules()), []);
  const allRules = useMemo(
    () =>
      mergeEventRules(
        baseRules,
        ops.ruleOverridesById,
        ops.customRules,
        ops.deletedRuleIds,
      ),
    [baseRules, ops.ruleOverridesById, ops.customRules, ops.deletedRuleIds],
  );

  const violations = useMemo(
    () => buildTenantViolations(tenantAccounts, ops.violationOverridesById),
    [tenantAccounts, ops.violationOverridesById],
  );

  const summary = useMemo(
    () => computeTradingEventsSummary(allRules, violations),
    [allRules, violations],
  );

  // Navigation & filter state
  const [tab, setTab] = useState<PageTab>("news");
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [draftRule, setDraftRule] = useState<EnhancedTradingEventRule | null>(null);
  const [ruleFormError, setRuleFormError] = useState<string | null>(null);

  const [violationCatFilter, setViolationCatFilter] = useState<
    "all" | EventRuleCategory
  >("all");
  const [violationStatusFilter, setViolationStatusFilter] = useState<
    "all" | ViolationStatus
  >("all");
  const [violationSearch, setViolationSearch] = useState("");

  // Dialogs
  const [simOpen, setSimOpen] = useState(false);
  const [simInput, setSimInput] = useState<SimulationInput>({
    category: "news",
    symbol: "XAUUSD",
    phase: "funded",
    observedValue: 1,
    profitUsd: 1_250,
    priorStrikes: 1,
    hasAddonExemption: false,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [newRule, setNewRule] = useState<EnhancedTradingEventRule>({
    id: "",
    type: "news",
    name: "",
    description: "",
    symbol: "All",
    severity: "warning",
    enforcement: "soft_deduct",
    phaseScope: "funded-only",
    strikeThreshold: 2,
    exemptAddonHolders: false,
    thresholdValue: 2,
    thresholdUnit: "min",
    active: true,
    isCustom: true,
  });
  const [createError, setCreateError] = useState<string | null>(null);

  const [adjudicateTarget, setAdjudicateTarget] =
    useState<TradingViolationItem | null>(null);
  const [adjudicateAction, setAdjudicateAction] = useState<
    "forgiven" | "profit_deducted" | "hard_breach"
  >("forgiven");
  const [adjudicateReason, setAdjudicateReason] = useState("");
  const [adjudicateError, setAdjudicateError] = useState<string | null>(null);

  const simVerdict = useMemo(
    () => simulateTradeAgainstRules(allRules, simInput),
    [allRules, simInput],
  );

  const activeSelectedRule =
    selectedRuleId && draftRule && draftRule.id === selectedRuleId
      ? draftRule
      : null;

  const filteredViolations = useMemo(() => {
    const q = violationSearch.trim().toLowerCase();
    return violations.filter((v) => {
      if (violationCatFilter !== "all" && v.category !== violationCatFilter) {
        return false;
      }
      if (
        violationStatusFilter !== "all" &&
        v.status !== violationStatusFilter
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${v.id} ${v.traderName} ${v.login} ${v.symbol} ${v.eventName} ${v.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [violations, violationCatFilter, violationStatusFilter, violationSearch]);

  const selectRuleForEdit = (rule: EnhancedTradingEventRule) => {
    setSelectedRuleId(rule.id);
    setDraftRule({ ...rule });
    setRuleFormError(null);
  };

  const handleSaveSelectedRule = () => {
    if (!draftRule) return;
    const err = validateEventRule(draftRule);
    if (err) {
      setRuleFormError(err);
      return;
    }
    saveEventRule(draftRule, actor);
    setRuleFormError(null);
    toast({
      title: "Rule saved",
      description: `“${draftRule.name}” persisted (${ENFORCEMENT_META[draftRule.enforcement].shortLabel}).`,
    });
  };

  const handleOpenCreate = () => {
    const cat: EventRuleCategory =
      tab === "violations" ? "news" : tab;
    setNewRule({
      id: `custom-${Date.now()}`,
      type: cat,
      name: "",
      description: "",
      symbol: "All",
      severity: "warning",
      enforcement: "soft_deduct",
      phaseScope: "funded-only",
      strikeThreshold: 2,
      exemptAddonHolders: false,
      thresholdValue: CATEGORY_META[cat].defaultThreshold,
      thresholdUnit: CATEGORY_META[cat].defaultUnit,
      active: true,
      isCustom: true,
    });
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateRule = () => {
    const err = validateEventRule(newRule);
    if (err) {
      setCreateError(err);
      return;
    }
    const created: EnhancedTradingEventRule = {
      ...newRule,
      id: `custom-${Date.now()}`,
      name: newRule.name.trim(),
      description:
        newRule.description.trim() ||
        `${CATEGORY_META[newRule.type].label} detection rule.`,
      isCustom: true,
    };
    createCustomEventRule(created, actor);
    setCreateOpen(false);
    setTab(created.type);
    selectRuleForEdit(created);
    toast({
      title: "Custom rule created",
      description: `Added “${created.name}” to ${CATEGORY_META[created.type].label}.`,
    });
  };

  const handleDeleteRule = (rule: EnhancedTradingEventRule) => {
    deleteCustomEventRule(rule.id, rule.name, actor);
    if (selectedRuleId === rule.id) {
      setSelectedRuleId(null);
      setDraftRule(null);
    }
    toast({
      title: "Rule deleted",
      description: `Removed “${rule.name}”.`,
    });
  };

  const openAdjudicateDialog = (
    item: TradingViolationItem,
    action: "forgiven" | "profit_deducted" | "hard_breach",
  ) => {
    setAdjudicateTarget(item);
    setAdjudicateAction(action);
    setAdjudicateReason("");
    setAdjudicateError(null);
  };

  const handleConfirmAdjudication = () => {
    if (!adjudicateTarget) return;
    const err = validateDispositionReason(adjudicateReason);
    if (err) {
      setAdjudicateError(err);
      return;
    }
    const v = adjudicateTarget;
    const reason = adjudicateReason.trim();
    const realPhase = phaseLabel(v.phase);

    if (adjudicateAction === "profit_deducted") {
      applyAccountIntervention({
        accountId: v.accountId,
        login: v.login,
        currentPhase: realPhase,
        type: "balance_adjust",
        deltaUsd: -v.profitUsd,
        reason: `${v.category} profit deduction (${v.eventName}, ${v.symbol}): ${reason}`,
        actor,
      });
    } else if (adjudicateAction === "hard_breach") {
      manualFailAccount(v.accountId, v.login, reason);
    }

    recordViolationDisposition(
      v.id,
      `${v.traderName} (${v.login})`,
      {
        status: adjudicateAction,
        note: reason,
        actor,
        atIso: new Date().toISOString(),
      },
      actor,
    );

    toast({
      title:
        adjudicateAction === "forgiven"
          ? "Violation forgiven"
          : adjudicateAction === "profit_deducted"
            ? `Deducted ${formatCurrency(v.profitUsd, currency)}`
            : "Hard breach confirmed",
      description: `${v.traderName} (${v.login}) — ${v.eventName}.`,
      variant: adjudicateAction === "hard_breach" ? "destructive" : "default",
    });

    setAdjudicateTarget(null);
    setAdjudicateReason("");
    setAdjudicateError(null);
  };

  const handleEscalateViolation = (v: TradingViolationItem) => {
    if (!canConfigure) return;
    if (v.escalatedCaseId) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity:
        v.category === "copy" || v.priorStrikes >= 1 ? "critical" : "high",
      traderId: v.traderId,
      traderName: v.traderName,
      signal: `${CATEGORY_META[v.category].label} violation (${v.id})`,
      signalDetail: `${v.eventName} on ${v.symbol} (${v.metricLabel}) · Profit at stake ${formatCurrency(v.profitUsd, currency)} · Prior strikes: ${v.priorStrikes}.`,
    });
    attachViolationRiskCase(v.id, created.id, actor);
    toast({
      title: `Escalated to ${created.id}`,
      description: `Opened risk case for ${v.traderName} (${v.login}).`,
    });
  };

  const handleExportCsv = () => {
    if (tab === "violations") {
      const rows = buildViolationsCsvRows(filteredViolations);
      exportToCsv(
        rows,
        [
          { key: "id", header: "ID", value: (r) => r.id },
          { key: "category", header: "Category", value: (r) => r.category },
          { key: "ruleId", header: "Rule ID", value: (r) => r.ruleId },
          { key: "accountId", header: "Account ID", value: (r) => r.accountId },
          { key: "login", header: "Login", value: (r) => r.login },
          { key: "traderName", header: "Trader", value: (r) => r.traderName },
          { key: "phase", header: "Phase", value: (r) => r.phase },
          { key: "eventName", header: "Event", value: (r) => r.eventName },
          { key: "symbol", header: "Symbol", value: (r) => r.symbol },
          { key: "metric", header: "Metric", value: (r) => r.metric },
          { key: "filledAt", header: "Filled At", value: (r) => r.filledAt },
          { key: "profitUsd", header: "Profit USD", value: (r) => r.profitUsd },
          { key: "priorStrikes", header: "Prior Strikes", value: (r) => r.priorStrikes },
          { key: "addonExemption", header: "Addon Exemption", value: (r) => r.addonExemption },
          { key: "status", header: "Status", value: (r) => r.status },
          { key: "dispositionActor", header: "Actor", value: (r) => r.dispositionActor },
          { key: "dispositionNote", header: "Rationale", value: (r) => r.dispositionNote },
          { key: "escalatedCaseId", header: "Risk Case ID", value: (r) => r.escalatedCaseId },
        ],
        `trading-violations-${Date.now()}.csv`,
      );
      toast({
        title: "Violations exported",
        description: `Exported ${rows.length} violation records to CSV.`,
      });
    } else {
      const rows = buildRulesCsvRows(allRules);
      exportToCsv(
        rows,
        [
          { key: "id", header: "ID", value: (r) => r.id },
          { key: "category", header: "Category", value: (r) => r.category },
          { key: "name", header: "Rule Name", value: (r) => r.name },
          { key: "symbol", header: "Symbol", value: (r) => r.symbol },
          { key: "phaseScope", header: "Phase Scope", value: (r) => r.phaseScope },
          { key: "threshold", header: "Threshold", value: (r) => r.threshold },
          { key: "strikeThreshold", header: "Strike Limit", value: (r) => r.strikeThreshold },
          { key: "exemptAddonHolders", header: "Addon Exempt", value: (r) => r.exemptAddonHolders },
          { key: "severity", header: "Severity", value: (r) => r.severity },
          { key: "enforcement", header: "Enforcement", value: (r) => r.enforcement },
          { key: "active", header: "Active", value: (r) => r.active },
          { key: "isCustom", header: "Custom", value: (r) => r.isCustom },
        ],
        `trading-event-rules-${Date.now()}.csv`,
      );
      toast({
        title: "Rules exported",
        description: `Exported ${rows.length} detection rules to CSV.`,
      });
    }
  };

  const columns: Column<EnhancedTradingEventRule>[] = [
    {
      key: "name",
      header: "Rule Name",
      cell: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-foreground">
              {r.name}
            </span>
            {r.isCustom ? (
              <Badge variant="outline" className="px-1 py-0 text-[9px]">
                Custom
              </Badge>
            ) : null}
          </div>
          <span className="max-w-[240px] truncate text-[10px] text-muted-foreground">
            {r.symbol} · {scopeLabel(r.phaseScope)}
            {r.exemptAddonHolders ? " · Add-on exempt" : ""}
          </span>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "threshold",
      header: "Threshold / Strikes",
      cell: (r) => (
        <div className="flex flex-col items-end font-mono text-[11px] tabular-nums">
          <span className="font-semibold">
            {r.thresholdValue} {r.thresholdUnit}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {r.strikeThreshold}-strike limit
          </span>
        </div>
      ),
      sortValue: (r) => r.thresholdValue,
      numeric: true,
    },
    {
      key: "severity",
      header: "Severity",
      cell: (r) => (
        <StatusBadge tone={breachSeverityTone(r.severity)}>
          {r.severity}
        </StatusBadge>
      ),
      sortValue: (r) => r.severity,
    },
    {
      key: "enforcement",
      header: "Enforcement",
      cell: (r) => (
        <StatusBadge tone={ENFORCEMENT_META[r.enforcement].tone}>
          {ENFORCEMENT_META[r.enforcement].shortLabel}
        </StatusBadge>
      ),
      sortValue: (r) => r.enforcement,
    },
    {
      key: "active",
      header: "Active",
      cell: (r) => (
        <Switch
          checked={r.active}
          disabled={!canConfigure}
          onCheckedChange={(checked) => {
            toggleEventRuleActive(r.id, r.name, checked, actor);
            if (draftRule?.id === r.id) {
              setDraftRule({ ...draftRule, active: checked });
            }
            toast({
              title: checked ? "Rule enabled" : "Rule disabled",
              description: `“${r.name}” updated.`,
            });
          }}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Toggle active state for ${r.name}`}
        />
      ),
      width: "68px",
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            onClick={(e) => {
              e.stopPropagation();
              selectRuleForEdit(r);
            }}
            aria-label={`Edit ${r.name}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {r.isCustom ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700"
              disabled={!canConfigure}
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteRule(r);
              }}
              aria-label={`Delete ${r.name}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
      width: "76px",
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Trading Event Rules & Surveillance"
        description="Configure 5-category automated detection rules (News, Copy, Inverse, Weekend, Tick-Scalping), dry-run test trades, and adjudicate persistent violations."
        icon={Radio}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={ops.shadowMode ? "destructive" : "outline"}
              className="h-8 gap-1.5 text-xs"
              disabled={!canConfigure}
              onClick={() => {
                const next = !ops.shadowMode;
                setEngineShadowMode(next, actor);
                toast({
                  title: next ? "Shadow Mode Enabled" : "Live Enforcement Restored",
                  description: next
                    ? "Rules log detections without triggering automatic deductions or failures."
                    : "Active rules now enforce actions normally.",
                });
              }}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {ops.shadowMode ? "Shadow Mode: ON" : "Shadow Mode"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                if (tab !== "violations") {
                  setSimInput((p) => ({
                    ...p,
                    category: tab,
                    observedValue: CATEGORY_META[tab].defaultThreshold,
                  }));
                }
                setSimOpen(true);
              }}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Simulate Trade
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={!canConfigure}
              onClick={handleOpenCreate}
            >
              <Plus className="h-3.5 w-3.5" />
              New Rule
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 text-xs"
              onClick={() => navigate("risk-hub")}
            >
              Risk Hub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span>{" "}
              permission is required to edit rules, toggle Shadow Mode, or
              adjudicate violations.
            </span>
          </div>
        ) : null}

        {ops.shadowMode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Dry-Run Shadow Mode Active:</strong> Detection rules
                continue logging flagged events into the Violation Queue, but
                automated profit deductions and hard breaches are suspended.
              </span>
            </div>
            {canConfigure ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 border-amber-500/40 text-xs"
                onClick={() => setEngineShadowMode(false, actor)}
              >
                Resume Live Enforcement
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Rules"
            value={`${summary.activeRules} / ${summary.totalRules}`}
            deltaLabel={`${summary.criticalRules} critical · ${ops.shadowMode ? "Shadow" : "Live"}`}
            icon={Radio}
            tone={ops.shadowMode ? "warning" : "default"}
          />
          <MetricCard
            label="Pending Violations"
            value={summary.pendingViolations}
            deltaLabel={`${formatCurrency(summary.pendingProfitAtRiskUsd, currency)} profit at stake`}
            icon={ShieldAlert}
            tone={summary.pendingViolations > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Profit Deducted"
            value={formatCurrency(summary.totalDeductedUsd, currency)}
            deltaLabel={`${summary.forgivenCount} forgiven`}
            icon={Zap}
            tone="default"
          />
          <MetricCard
            label="Hard Breaches"
            value={summary.hardBreachesConfirmed}
            deltaLabel="Confirmed terminations"
            icon={AlertTriangle}
            tone={summary.hardBreachesConfirmed > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Rule Categories"
            value={EVENT_RULE_CATEGORIES.length}
            deltaLabel="News · Copy · Inverse · Wknd · Scalp"
            icon={Layers}
            tone="default"
          />
        </div>

        {/* Connected Surveillance Desks */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2">
          <span className="me-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("news-embargo-control")}>
            News Embargo <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("copy-trading-events")}>
            Copy Events <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("inverse-trading-events")}>
            Inverse Events <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("weekend-trades")}>
            Weekend Trades <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("execution-forensics")}>
            Execution Forensics <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("correlation-clusters")}>
            Clusters <ArrowUpRight className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={() => navigate("risk-cases")}>
            Risk Cases <ArrowUpRight className="h-3 w-3" />
          </Button>
        </div>

        {/* 6 Tabs: 5 Rule Categories + Persistent Violation Queue */}
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as PageTab)}
          className="w-full"
        >
          <TabsList className="flex flex-wrap justify-start">
            {EVENT_RULE_CATEGORIES.map((cat) => {
              const Icon = categoryIcon(cat);
              return (
                <TabsTrigger key={cat} value={cat} className="gap-1.5 text-xs">
                  <Icon className="h-3.5 w-3.5" />
                  {CATEGORY_META[cat].label} ({summary.byCategoryCount[cat]})
                </TabsTrigger>
              );
            })}
            <TabsTrigger value="violations" className="gap-1.5 text-xs">
              <ShieldAlert className="h-3.5 w-3.5" />
              Violation Queue ({summary.pendingViolations})
            </TabsTrigger>
          </TabsList>

          {EVENT_RULE_CATEGORIES.map((cat) => {
            const catRules = allRules.filter((r) => r.type === cat);
            const meta = CATEGORY_META[cat];
            return (
              <TabsContent key={cat} value={cat} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <span>{meta.description}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 border-amber-500/40 text-[11px]"
                    onClick={() => navigate(meta.relatedView as Parameters<typeof navigate>[0])}
                  >
                    {meta.relatedViewLabel}
                    <ArrowUpRight className="h-3 w-3" />
                  </Button>
                </div>

                <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
                  <div className="rounded-lg border bg-card p-3">
                    <DataTable
                      columns={columns}
                      data={catRules}
                      rowKey={(r) => r.id}
                      onRowClick={selectRuleForEdit}
                      searchableText={(r) =>
                        `${r.name} ${r.description} ${r.symbol}`
                      }
                      searchPlaceholder={`Search ${meta.shortLabel} rules…`}
                      emptyTitle="No rules in this category"
                      emptyDescription="Click New Rule to create a detection rule."
                      pageSize={8}
                    />
                  </div>

                  <div className="rounded-lg border bg-card p-4">
                    {activeSelectedRule && activeSelectedRule.type === cat ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              {activeSelectedRule.name}
                            </p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {activeSelectedRule.id} · {activeSelectedRule.type}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            onClick={() => {
                              setSelectedRuleId(null);
                              setDraftRule(null);
                            }}
                            aria-label="Close rule editor"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>

                        <Separator />

                        <div className="space-y-1">
                          <Label htmlFor="edit-rule-name" className="text-xs">
                            Rule Name
                          </Label>
                          <Input
                            id="edit-rule-name"
                            disabled={!canConfigure}
                            value={activeSelectedRule.name}
                            onChange={(e) =>
                              setDraftRule({
                                ...activeSelectedRule,
                                name: e.target.value,
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="edit-rule-desc" className="text-xs">
                            Description
                          </Label>
                          <Textarea
                            id="edit-rule-desc"
                            rows={2}
                            disabled={!canConfigure}
                            value={activeSelectedRule.description}
                            onChange={(e) =>
                              setDraftRule({
                                ...activeSelectedRule,
                                description: e.target.value,
                              })
                            }
                            className="text-xs"
                          />
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="edit-rule-symbol" className="text-xs">
                              Symbols (csv or All)
                            </Label>
                            <Input
                              id="edit-rule-symbol"
                              disabled={!canConfigure}
                              value={activeSelectedRule.symbol}
                              onChange={(e) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  symbol: e.target.value,
                                })
                              }
                              className="h-8 font-mono text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Phase Scope</Label>
                            <Select
                              disabled={!canConfigure}
                              value={activeSelectedRule.phaseScope}
                              onValueChange={(v) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  phaseScope: v as PhaseScope,
                                })
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">All phases</SelectItem>
                                <SelectItem value="funded-only">
                                  Funded only
                                </SelectItem>
                                <SelectItem value="evaluation-only">
                                  Evaluation only
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="edit-rule-thresh" className="text-xs">
                              {meta.thresholdLabel}
                            </Label>
                            <Input
                              id="edit-rule-thresh"
                              type="number"
                              min="1"
                              disabled={!canConfigure}
                              value={activeSelectedRule.thresholdValue}
                              onChange={(e) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  thresholdValue: Number(e.target.value),
                                })
                              }
                              className="h-8 text-xs tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="edit-rule-strikes" className="text-xs">
                              Strike Limit (Hard Breach)
                            </Label>
                            <Input
                              id="edit-rule-strikes"
                              type="number"
                              min="1"
                              max="5"
                              disabled={!canConfigure}
                              value={activeSelectedRule.strikeThreshold}
                              onChange={(e) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  strikeThreshold: Number(e.target.value),
                                })
                              }
                              className="h-8 text-xs tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Severity</Label>
                            <Select
                              disabled={!canConfigure}
                              value={activeSelectedRule.severity}
                              onValueChange={(v) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  severity: v as "warning" | "critical",
                                })
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="warning">warning</SelectItem>
                                <SelectItem value="critical">critical</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Enforcement Action</Label>
                            <Select
                              disabled={!canConfigure}
                              value={activeSelectedRule.enforcement}
                              onValueChange={(v) =>
                                setDraftRule({
                                  ...activeSelectedRule,
                                  enforcement: v as EnforcementAction,
                                })
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="notify_warn">
                                  Notify & Warn
                                </SelectItem>
                                <SelectItem value="flag_review">
                                  Flag for Review
                                </SelectItem>
                                <SelectItem value="soft_deduct">
                                  Soft Breach (Deduct)
                                </SelectItem>
                                <SelectItem value="hard_breach">
                                  Hard Breach (Fail)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
                          <Label
                            htmlFor="edit-addon-exempt"
                            className="cursor-pointer text-xs"
                          >
                            Exempt Paid Add-on Holders
                          </Label>
                          <Switch
                            id="edit-addon-exempt"
                            disabled={!canConfigure}
                            checked={activeSelectedRule.exemptAddonHolders}
                            onCheckedChange={(checked) =>
                              setDraftRule({
                                ...activeSelectedRule,
                                exemptAddonHolders: checked,
                              })
                            }
                          />
                        </div>

                        {ruleFormError ? (
                          <p className="text-xs text-rose-600 dark:text-rose-400">
                            {ruleFormError}
                          </p>
                        ) : null}

                        <div className="flex items-center justify-between pt-1">
                          <div>
                            {activeSelectedRule.isCustom ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs text-rose-600 hover:text-rose-700"
                                disabled={!canConfigure}
                                onClick={() =>
                                  handleDeleteRule(activeSelectedRule)
                                }
                              >
                                <Trash2 className="me-1 h-3.5 w-3.5" />
                                Delete
                              </Button>
                            ) : null}
                          </div>
                          <Button
                            size="sm"
                            className="h-8 gap-1.5 text-xs"
                            disabled={!canConfigure}
                            onClick={handleSaveSelectedRule}
                          >
                            <Save className="h-3.5 w-3.5" />
                            Save Rule
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <EmptyState
                        icon={ShieldAlert}
                        title="No rule selected"
                        description="Click any detection rule row to tune phase scope, quantitative threshold, repeat-strike escalation, and add-on exemption."
                      />
                    )}
                  </div>
                </div>
              </TabsContent>
            );
          })}

          {/* Persistent Violation Adjudication Queue */}
          <TabsContent value="violations">
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    Persistent Violation Adjudication Queue
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Bound to real tenant accounts. All Forgive, Profit Deduction,
                    and Hard Breach dispositions require a compliance rationale
                    and persist with audit history.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-52">
                    <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={violationSearch}
                      onChange={(e) => setViolationSearch(e.target.value)}
                      placeholder="Search trader, login, symbol…"
                      className="h-8 ps-8 text-xs"
                    />
                  </div>
                  <Select
                    value={violationStatusFilter}
                    onValueChange={(v) =>
                      setViolationStatusFilter(v as "all" | ViolationStatus)
                    }
                  >
                    <SelectTrigger className="h-8 w-[140px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="forgiven">Forgiven</SelectItem>
                      <SelectItem value="profit_deducted">
                        Profit Deducted
                      </SelectItem>
                      <SelectItem value="hard_breach">Hard Breach</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["all", ...EVENT_RULE_CATEGORIES] as const).map((cat) => (
                  <Button
                    key={cat}
                    size="sm"
                    variant={violationCatFilter === cat ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setViolationCatFilter(cat)}
                  >
                    {cat === "all" ? "All" : CATEGORY_META[cat].shortLabel} (
                    {cat === "all"
                      ? violations.length
                      : violations.filter((v) => v.category === cat).length}
                    )
                  </Button>
                ))}
              </div>

              <div className="space-y-2.5">
                {filteredViolations.length === 0 ? (
                  <p className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                    No violations match your current filters.
                  </p>
                ) : (
                  filteredViolations.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-col gap-3 rounded-lg border bg-background p-3.5 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold">
                            {v.id}
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase"
                          >
                            {v.category}
                          </Badge>
                          <button
                            type="button"
                            onClick={() =>
                              navigate("trader-detail", { id: v.traderId })
                            }
                            className="text-sm font-semibold text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                          >
                            {v.traderName}
                          </button>
                          <span className="font-mono text-xs text-muted-foreground">
                            {v.login} · {phaseLabel(v.phase)}
                          </span>
                          <StatusBadge
                            tone={
                              v.status === "forgiven"
                                ? "success"
                                : v.status === "hard_breach"
                                  ? "danger"
                                  : v.status === "profit_deducted"
                                    ? "info"
                                    : "warning"
                            }
                          >
                            {v.status.replace("_", " ")}
                          </StatusBadge>
                          {v.priorStrikes > 0 ? (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
                            >
                              {v.priorStrikes} prior strike(s)
                            </Badge>
                          ) : null}
                          {v.hasAddonExemption ? (
                            <StatusBadge tone="info">Add-on pass</StatusBadge>
                          ) : null}
                        </div>

                        <p className="text-xs text-muted-foreground">
                          <strong className="text-foreground">
                            {v.eventName}
                          </strong>{" "}
                          · {v.symbol} ({v.metricLabel}) ·{" "}
                          <span className="font-mono">{v.filledAt}</span> ·
                          Profit:{" "}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            +{formatCurrency(v.profitUsd, currency)}
                          </strong>
                        </p>

                        {v.dispositionNote ? (
                          <p className="text-[11px] text-muted-foreground">
                            Audit ({v.dispositionActor}):{" "}
                            <span className="text-foreground">
                              {v.dispositionNote}
                            </span>
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.status === "pending" ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={!canConfigure}
                              onClick={() =>
                                openAdjudicateDialog(v, "forgiven")
                              }
                            >
                              Forgive
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 text-xs"
                              disabled={!canConfigure}
                              onClick={() =>
                                openAdjudicateDialog(v, "profit_deducted")
                              }
                            >
                              Deduct {formatCurrency(v.profitUsd, currency)}
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 text-xs"
                              disabled={!canConfigure}
                              onClick={() =>
                                openAdjudicateDialog(v, "hard_breach")
                              }
                            >
                              Hard Breach
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-xs"
                            disabled={!canConfigure}
                            onClick={() => {
                              reopenViolation(v.id, actor);
                              toast({
                                title: "Violation reopened",
                                description: `${v.id} returned to pending queue.`,
                              });
                            }}
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reopen
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={v.escalatedCaseId ? "secondary" : "outline"}
                          className="h-7 gap-1 text-xs"
                          disabled={!canConfigure && !v.escalatedCaseId}
                          onClick={() => handleEscalateViolation(v)}
                        >
                          <ShieldAlert className="h-3 w-3" />
                          {v.escalatedCaseId ? v.escalatedCaseId : "Escalate"}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Dialog 1: Dry-Run Trade Rule Simulator */}
      <Dialog open={simOpen} onOpenChange={setSimOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Dry-Run Rule Simulator</DialogTitle>
            <DialogDescription>
              Test a hypothetical trade against your active rules, phase scope,
              add-on exemptions, and repeat-strike escalation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Event Category</Label>
                <Select
                  value={simInput.category}
                  onValueChange={(v) =>
                    setSimInput((p) => ({
                      ...p,
                      category: v as EventRuleCategory,
                      observedValue:
                        CATEGORY_META[v as EventRuleCategory].defaultThreshold,
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EVENT_RULE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Account Phase</Label>
                <Select
                  value={simInput.phase}
                  onValueChange={(v) =>
                    setSimInput((p) => ({
                      ...p,
                      phase: v as SimulationInput["phase"],
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="phase-1">Phase 1</SelectItem>
                    <SelectItem value="phase-2">Phase 2</SelectItem>
                    <SelectItem value="funded">Funded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="sim-symbol" className="text-xs">
                  Symbol
                </Label>
                <Input
                  id="sim-symbol"
                  value={simInput.symbol}
                  onChange={(e) =>
                    setSimInput((p) => ({ ...p, symbol: e.target.value }))
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sim-obs" className="text-xs">
                  Observed ({CATEGORY_META[simInput.category].defaultUnit})
                </Label>
                <Input
                  id="sim-obs"
                  type="number"
                  min="0"
                  step="0.5"
                  value={simInput.observedValue}
                  onChange={(e) =>
                    setSimInput((p) => ({
                      ...p,
                      observedValue: Number(e.target.value),
                    }))
                  }
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sim-profit" className="text-xs">
                  Profit ({currency})
                </Label>
                <Input
                  id="sim-profit"
                  type="number"
                  min="0"
                  value={simInput.profitUsd}
                  onChange={(e) =>
                    setSimInput((p) => ({
                      ...p,
                      profitUsd: Number(e.target.value),
                    }))
                  }
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="sim-strikes" className="text-xs">
                  Prior Strikes
                </Label>
                <Input
                  id="sim-strikes"
                  type="number"
                  min="0"
                  max="5"
                  value={simInput.priorStrikes}
                  onChange={(e) =>
                    setSimInput((p) => ({
                      ...p,
                      priorStrikes: Number(e.target.value),
                    }))
                  }
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="flex items-end pb-1">
                <div className="flex w-full items-center justify-between rounded-md border bg-muted/30 px-2.5 py-1.5">
                  <Label htmlFor="sim-addon" className="text-xs">
                    Add-on Exemption
                  </Label>
                  <Switch
                    id="sim-addon"
                    checked={simInput.hasAddonExemption}
                    onCheckedChange={(checked) =>
                      setSimInput((p) => ({
                        ...p,
                        hasAddonExemption: checked,
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            <div
              className={cn(
                "space-y-1 rounded-md border p-3 text-xs",
                simVerdict.verdict === "pass"
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : simVerdict.verdict === "hard_breach"
                    ? "border-rose-500/40 bg-rose-500/10"
                    : "border-amber-500/40 bg-amber-500/10",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold uppercase tracking-wide">
                  Simulated Verdict:{" "}
                  {simVerdict.verdict === "pass"
                    ? "PASS"
                    : ENFORCEMENT_META[simVerdict.verdict].label}
                </span>
                {simVerdict.deductedUsd > 0 ? (
                  <span className="font-mono font-bold">
                    -{formatCurrency(simVerdict.deductedUsd, currency)}
                  </span>
                ) : null}
              </div>
              <p className="text-muted-foreground">{simVerdict.summary}</p>
            </div>
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setSimOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Create Custom Rule */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCreateError(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Custom Detection Rule</DialogTitle>
            <DialogDescription>
              Add a persistent automated surveillance rule in any of the 5 event
              categories.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <Select
                  value={newRule.type}
                  onValueChange={(v) => {
                    const cat = v as EventRuleCategory;
                    setNewRule((p) => ({
                      ...p,
                      type: cat,
                      thresholdValue: CATEGORY_META[cat].defaultThreshold,
                      thresholdUnit: CATEGORY_META[cat].defaultUnit,
                    }));
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EVENT_RULE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phase Scope</Label>
                <Select
                  value={newRule.phaseScope}
                  onValueChange={(v) =>
                    setNewRule((p) => ({ ...p, phaseScope: v as PhaseScope }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All phases</SelectItem>
                    <SelectItem value="funded-only">Funded only</SelectItem>
                    <SelectItem value="evaluation-only">
                      Evaluation only
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-rule-name" className="text-xs">
                Rule Name
              </Label>
              <Input
                id="new-rule-name"
                value={newRule.name}
                onChange={(e) =>
                  setNewRule((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="e.g., Gold London-Open Latency Shield"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-rule-desc" className="text-xs">
                Description
              </Label>
              <Textarea
                id="new-rule-desc"
                rows={2}
                value={newRule.description}
                onChange={(e) =>
                  setNewRule((p) => ({ ...p, description: e.target.value }))
                }
                className="text-xs"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="new-rule-symbol" className="text-xs">
                  Symbols
                </Label>
                <Input
                  id="new-rule-symbol"
                  value={newRule.symbol}
                  onChange={(e) =>
                    setNewRule((p) => ({ ...p, symbol: e.target.value }))
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-rule-thresh" className="text-xs">
                  Threshold ({newRule.thresholdUnit})
                </Label>
                <Input
                  id="new-rule-thresh"
                  type="number"
                  min="1"
                  value={newRule.thresholdValue}
                  onChange={(e) =>
                    setNewRule((p) => ({
                      ...p,
                      thresholdValue: Number(e.target.value),
                    }))
                  }
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-rule-strikes" className="text-xs">
                  Strike Limit
                </Label>
                <Input
                  id="new-rule-strikes"
                  type="number"
                  min="1"
                  max="5"
                  value={newRule.strikeThreshold}
                  onChange={(e) =>
                    setNewRule((p) => ({
                      ...p,
                      strikeThreshold: Number(e.target.value),
                    }))
                  }
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Severity</Label>
                <Select
                  value={newRule.severity}
                  onValueChange={(v) =>
                    setNewRule((p) => ({
                      ...p,
                      severity: v as "warning" | "critical",
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="warning">warning</SelectItem>
                    <SelectItem value="critical">critical</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Enforcement</Label>
                <Select
                  value={newRule.enforcement}
                  onValueChange={(v) =>
                    setNewRule((p) => ({
                      ...p,
                      enforcement: v as EnforcementAction,
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="notify_warn">Notify & Warn</SelectItem>
                    <SelectItem value="flag_review">Flag for Review</SelectItem>
                    <SelectItem value="soft_deduct">
                      Soft Breach (Deduct)
                    </SelectItem>
                    <SelectItem value="hard_breach">
                      Hard Breach (Fail)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {createError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {createError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" disabled={!canConfigure} onClick={handleCreateRule}>
              Create Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Unified Violation Adjudication */}
      <Dialog
        open={!!adjudicateTarget}
        onOpenChange={(open) => {
          if (!open) {
            setAdjudicateTarget(null);
            setAdjudicateError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {adjudicateAction === "forgiven"
                ? `Forgive Violation ${adjudicateTarget?.id}`
                : adjudicateAction === "profit_deducted"
                  ? `Deduct Restricted Profit (${adjudicateTarget ? formatCurrency(adjudicateTarget.profitUsd, currency) : ""})`
                  : `Confirm Hard Breach on ${adjudicateTarget?.login}`}
            </DialogTitle>
            <DialogDescription>
              {adjudicateTarget
                ? `${adjudicateTarget.traderName} (${adjudicateTarget.login}) · ${adjudicateTarget.eventName} · ${adjudicateTarget.symbol}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {adjudicateAction === "hard_breach" ? (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-900 dark:text-rose-200">
                This action immediately fails the trading account and terminates
                trading access.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="adj-reason" className="text-xs">
                Mandatory Compliance Rationale (min 8 chars)
              </Label>
              <Textarea
                id="adj-reason"
                rows={3}
                value={adjudicateReason}
                onChange={(e) => {
                  setAdjudicateReason(e.target.value);
                  if (adjudicateError) setAdjudicateError(null);
                }}
                placeholder="Document rule evidence, tick log verification, or waiver approval…"
                className="text-xs"
              />
              {adjudicateError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {adjudicateError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAdjudicateTarget(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant={
                adjudicateAction === "hard_breach" ? "destructive" : "default"
              }
              disabled={!canConfigure}
              onClick={handleConfirmAdjudication}
            >
              {adjudicateAction === "forgiven"
                ? "Confirm Forgive"
                : adjudicateAction === "profit_deducted"
                  ? "Deduct & Record"
                  : "Confirm Hard Breach"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
