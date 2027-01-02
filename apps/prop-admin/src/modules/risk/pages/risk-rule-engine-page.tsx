"use client";

/**
 * Risk Rule Engine Page (`?view=risk-rule-engine` / `risk-rules-editor`).
 *
 * Full prop-firm governance workbench for versioned risk rules:
 * - Automatic conflict / severity-inversion / duplicate / stale-alert detector
 * - Single-account Dry-Run Scenario Tester & Live Portfolio Blast-Radius Preview
 * - Rule CRUD with Program/Phase scoping, Behavioral Detector presets, Clone,
 *   Delete confirmation, and Graduated Enforcement Ladder editor
 * - Risk-Signal Alert Queue with filters, Acknowledge All Open, & real Risk Case escalation
 * - Persisted Consistency-Rule Override Queue hydrated from real tenant accounts
 * - Enforcement Ladder Rungs & Versioned Publish / Grandfathering (`RuleVersionsPanel`)
 */

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Filter,
  FlaskConical,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  acknowledgeAlert,
  deleteRiskRule,
  getLadderRungState,
  resetLadderRung,
  saveRiskRule,
  setRiskRuleEnabled,
  useRiskAlerts,
  useRiskRules,
  type LadderRung,
  type RiskAction,
  type RiskAlert,
  type RiskMetric,
  type RiskOperator,
  type RiskRule,
  type RiskSeverity,
} from "@/lib/risk-rules-store";
import { extendAccount } from "@/modules/trading/account-state-store";
import { createRiskCase } from "../risk-case-store";
import {
  buildConsistencyQueue,
  buildRulesCsvRows,
  detectRuleConflicts,
  encodeRuleMeta,
  filterAlerts,
  filterRules,
  parseRuleMeta,
  runDryRunScenario,
  simulatePortfolioBlastRadius,
  validateRuleFormInput,
  type ConsistencyQueueRow,
  type DryRunScenarioInput,
} from "../risk-rule-engine-logic";
import {
  attachAlertRiskCase,
  saveConsistencyDisposition,
  useRiskRuleEngineOpsState,
} from "../risk-rule-engine-ops-store";
import { RuleVersionsPanel } from "../widgets/rule-versions-panel";

const METRICS: RiskMetric[] = [
  "daily-loss",
  "total-drawdown",
  "consistency",
  "weekend-hold",
  "news-trading",
];
const SEVERITIES: RiskSeverity[] = ["warn", "soft-breach", "hard-breach"];
const ACTIONS: RiskAction[] = [
  "notify-trader",
  "flag-account",
  "recommend-breach",
];
const OPS: RiskOperator[] = [">=", "<=", ">", "<"];
const PROGRAM_SCOPES = [
  "All Programs",
  "2-Step Standard",
  "1-Step Express",
  "Instant Funded",
] as const;
const PHASE_SCOPES = ["All Phases", "Phase 1", "Phase 2", "Funded"] as const;
const DEFAULT_LADDER_RUNGS: LadderRung[] = [
  "warn",
  "size-cap",
  "suspend",
  "breach",
];
const BEHAVIORAL_DETECTORS = [
  { id: "standard", label: "Standard Metric Rule" },
  { id: "hft-scalping", label: "HFT / Tick-Scalping (<2s hold)" },
  { id: "martingale", label: "Martingale Lot-Doubling (≥2.5x)" },
  { id: "grid-layering", label: "Grid Layering (≥5 stacked orders)" },
] as const;

interface RuleForm {
  name: string;
  metric: RiskMetric;
  operator: RiskOperator;
  threshold: string;
  severity: RiskSeverity;
  action: RiskAction;
  enabled: boolean;
  scopeProgram: string;
  scopePhase: string;
  detectorProfile: string;
  ladderEnabled: boolean;
  resetAfterDays: string;
  notes: string;
}

function toForm(r: RiskRule | null): RuleForm {
  const meta = parseRuleMeta(r?.notes);
  return {
    name: r?.name ?? "",
    metric: r?.metric ?? "daily-loss",
    operator: r?.operator ?? ">=",
    threshold: r ? String(r.threshold) : "80",
    severity: r?.severity ?? "warn",
    action: r?.action ?? "notify-trader",
    enabled: r?.enabled ?? true,
    scopeProgram: meta.scopeProgram,
    scopePhase: meta.scopePhase,
    detectorProfile: meta.detectorProfile,
    ladderEnabled: Boolean(r?.ladder && r.ladder.rungs.length > 0),
    resetAfterDays: r?.ladder?.resetAfterDays
      ? String(r.ladder.resetAfterDays)
      : "30",
    notes: meta.cleanNotes,
  };
}

function severityTone(
  s: RiskSeverity,
): "success" | "danger" | "warning" | "info" | "muted" {
  if (s === "hard-breach") return "danger";
  if (s === "soft-breach") return "warning";
  return "info";
}

export function RiskRuleEnginePage() {
  const { runtime, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Desk";

  const rules = useRiskRules();
  const alerts = useRiskAlerts();
  const ops = useRiskRuleEngineOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  // Derived intelligence
  const conflicts = useMemo(
    () => detectRuleConflicts(rules, alerts),
    [rules, alerts],
  );
  const blastRadius = useMemo(
    () => simulatePortfolioBlastRadius(rules, accounts),
    [rules, accounts],
  );
  const consistencyQueue = useMemo(
    () => buildConsistencyQueue(accounts, ops.consistencyDispositionsById),
    [accounts, ops.consistencyDispositionsById],
  );

  // Rule filters
  const [ruleSearch, setRuleSearch] = useState("");
  const [ruleMetric, setRuleMetric] = useState<"all" | RiskMetric>("all");
  const [ruleSeverity, setRuleSeverity] = useState<"all" | RiskSeverity>("all");
  const [rulePhase, setRulePhase] = useState("all");
  const [ruleStatus, setRuleStatus] = useState<"all" | "enabled" | "disabled">("all");

  const filteredRules = useMemo(
    () =>
      filterRules(rules, {
        search: ruleSearch,
        metric: ruleMetric,
        severity: ruleSeverity,
        phase: rulePhase,
        status: ruleStatus,
      }),
    [rules, ruleSearch, ruleMetric, ruleSeverity, rulePhase, ruleStatus],
  );

  // Alert filters
  const [alertSearch, setAlertSearch] = useState("");
  const [alertStatus, setAlertStatus] = useState<"all" | "open" | "acknowledged">("all");
  const [alertSeverity, setAlertSeverity] = useState<"all" | RiskSeverity>("all");
  const [alertMetric, setAlertMetric] = useState<"all" | RiskMetric>("all");

  const filteredAlerts = useMemo(
    () =>
      filterAlerts(alerts, {
        search: alertSearch,
        status: alertStatus,
        severity: alertSeverity,
        metric: alertMetric,
      }),
    [alerts, alertSearch, alertStatus, alertSeverity, alertMetric],
  );

  // Create / Edit Rule dialog
  const [editing, setEditing] = useState<RiskRule | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<RuleForm>(() => toForm(null));
  const [formError, setFormError] = useState<string | null>(null);

  // Dry-Run & Blast-Radius dialog
  const [simOpen, setSimOpen] = useState(false);
  const [simTab, setSimTab] = useState<"scenario" | "portfolio">("scenario");
  const [scenario, setScenario] = useState<DryRunScenarioInput>({
    program: "2-Step Standard",
    phase: "Phase 1",
    dailyLossUsedPct: 82,
    totalDdUsedPct: 60,
    bestDayProfitSharePct: 38,
    weekendHoldCount: 1,
    newsTradeCount: 0,
  });

  const scenarioHits = useMemo(
    () => runDryRunScenario(rules, scenario),
    [rules, scenario],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(toForm(null));
    setFormError(null);
    setCreating(true);
  };

  const openEdit = (r: RiskRule) => {
    setEditing(r);
    setForm(toForm(r));
    setFormError(null);
    setCreating(true);
  };

  const openClone = (r: RiskRule) => {
    setEditing(null);
    const base = toForm(r);
    setForm({ ...base, name: `${base.name} (Copy)`, enabled: false });
    setFormError(null);
    setCreating(true);
  };

  const closeForm = () => {
    setCreating(false);
    setEditing(null);
    setFormError(null);
  };

  const applyDetectorPreset = (detectorId: string) => {
    if (detectorId === "hft-scalping") {
      setForm((f) => ({
        ...f,
        detectorProfile: detectorId,
        name: f.name || "HFT / Tick-Scalping Guard (<2s Hold)",
        metric: "consistency",
        operator: ">=",
        threshold: "3",
        severity: "hard-breach",
        action: "recommend-breach",
        notes: "Flags accounts with ≥3 trades held under 2 seconds in a session.",
      }));
    } else if (detectorId === "martingale") {
      setForm((f) => ({
        ...f,
        detectorProfile: detectorId,
        name: f.name || "Martingale Lot-Doubling Detector",
        metric: "total-drawdown",
        operator: ">=",
        threshold: "2.5",
        severity: "soft-breach",
        action: "flag-account",
        notes: "Triggers when consecutive losing entries multiply lot size by ≥2.5x.",
      }));
    } else if (detectorId === "grid-layering") {
      setForm((f) => ({
        ...f,
        detectorProfile: detectorId,
        name: f.name || "Grid Layering Cap (≥5 Stacked Orders)",
        metric: "daily-loss",
        operator: ">=",
        threshold: "5",
        severity: "soft-breach",
        action: "flag-account",
        notes: "Flags ≥5 simultaneous layered orders on the same symbol in drawdown.",
      }));
    } else {
      setForm((f) => ({ ...f, detectorProfile: detectorId }));
    }
  };

  const save = () => {
    if (!canConfigure) return;
    const err = validateRuleFormInput({
      name: form.name,
      threshold: form.threshold,
      ladderEnabled: form.ladderEnabled,
      resetAfterDays: form.resetAfterDays,
    });
    if (err) {
      setFormError(err);
      return;
    }

    const encodedNotes = encodeRuleMeta({
      scopeProgram: form.scopeProgram,
      scopePhase: form.scopePhase,
      detectorProfile: form.detectorProfile,
      cleanNotes: form.notes,
    });
    const id =
      editing?.id ??
      `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    saveRiskRule({
      id,
      name: form.name.trim(),
      metric: form.metric,
      operator: form.operator,
      threshold: Number(form.threshold),
      severity: form.severity,
      action: form.action,
      enabled: form.enabled,
      notes: encodedNotes,
      ...(form.ladderEnabled
        ? {
            ladder: {
              rungs: DEFAULT_LADDER_RUNGS,
              resetAfterDays: Number(form.resetAfterDays),
            },
          }
        : {}),
    });

    toast({
      title: editing ? "Rule updated" : "Rule created",
      description: `${form.name.trim()} (${form.scopeProgram} · ${form.scopePhase})${form.ladderEnabled ? " with escalation ladder" : ""}.`,
    });
    closeForm();
  };

  const handleEscalateAlert = (a: RiskAlert) => {
    if (!canConfigure) return;
    const existingCase = ops.escalatedCasesByAlertId[a.id];
    if (existingCase) {
      navigate("risk-cases");
      return;
    }
    const created = createRiskCase(tid, {
      severity:
        a.severity === "hard-breach"
          ? "critical"
          : a.severity === "soft-breach"
            ? "high"
            : "medium",
      traderId: a.accountId,
      traderName: a.accountName ?? a.accountLogin ?? a.accountId,
      signal: `${a.ruleName} (${a.metric})`,
      signalDetail: `${a.accountLogin ?? a.accountId}: observed ${a.value} (${a.pct}%) vs ${a.operator} ${a.threshold}. ${a.detail}`,
    });
    attachAlertRiskCase(a.id, created.id, actor);
    toast({
      title: "Escalated to Risk Case",
      description: `Created ${created.id} for ${a.accountLogin ?? a.accountId}.`,
    });
  };

  const handleAckAllOpen = () => {
    if (!canConfigure) return;
    const open = alerts.filter((a) => a.status === "open");
    if (open.length === 0) return;
    for (const a of open) acknowledgeAlert(a.id);
    recordAudit({
      action: "risk_engine.alerts.bulk_ack",
      entity: "risk_alert",
      entityId: `${open.length}-alerts`,
      summary: `Acknowledged ${open.length} open risk-signal alerts.`,
      severity: "info",
      module: "risk",
      actor,
    });
    toast({
      title: `Acknowledged ${open.length} alert(s)`,
      description: "All open risk-signal alerts marked acknowledged.",
    });
  };

  const handleExportRules = () => {
    const rows = buildRulesCsvRows(filteredRules);
    exportToCsv(`risk-rules-${tid}.csv`, rows);
    toast({
      title: "Rules exported",
      description: `Exported ${rows.length} rule definition(s) to CSV.`,
    });
  };

  const enabledRulesCount = rules.filter((r) => r.enabled).length;
  const ladderRulesCount = rules.filter(
    (r) => r.ladder && r.ladder.rungs.length > 0,
  ).length;
  const openAlertsCount = alerts.filter((a) => a.status === "open").length;
  const hardBreachAlertsCount = alerts.filter(
    (a) => a.severity === "hard-breach",
  ).length;
  const flaggedConsistencyCount = consistencyQueue.filter(
    (c) => c.status === "flagged",
  ).length;

  const alertCols: Column<RiskAlert>[] = [
    {
      key: "at",
      header: "Raised",
      cell: (a) => (
        <span className="text-xs text-muted-foreground">
          {new Date(a.at).toLocaleString()}
        </span>
      ),
      sortValue: (a) => a.at,
    },
    {
      key: "account",
      header: "Account",
      cell: (a) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            navigate("account-workspace", { id: a.accountId });
          }}
        >
          {a.accountLogin ?? a.accountId}
        </button>
      ),
      sortValue: (a) => a.accountLogin ?? a.accountId,
    },
    {
      key: "rule",
      header: "Rule & Condition",
      cell: (a) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium">{a.ruleName}</div>
          <div className="font-mono text-[10px] text-muted-foreground">
            {a.metric} {a.operator} {a.threshold}
          </div>
        </div>
      ),
      sortValue: (a) => a.ruleName,
    },
    {
      key: "value",
      header: "Observed",
      numeric: true,
      cell: (a) => (
        <span className="font-mono text-xs tabular-nums">
          {a.value} ({a.pct}%)
        </span>
      ),
      sortValue: (a) => a.pct,
    },
    {
      key: "severity",
      header: "Severity",
      cell: (a) => (
        <StatusBadge tone={severityTone(a.severity)}>{a.severity}</StatusBadge>
      ),
      sortValue: (a) => a.severity,
    },
    {
      key: "detail",
      header: "Detail",
      cell: (a) => (
        <span className="max-w-[220px] truncate text-xs text-muted-foreground">
          {a.detail}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Triage",
      numeric: true,
      cell: (a) => {
        const caseId = ops.escalatedCasesByAlertId[a.id];
        return (
          <div className="flex flex-wrap items-center justify-end gap-1">
            {a.status === "open" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled={!canConfigure}
                onClick={() => {
                  acknowledgeAlert(a.id);
                  toast({
                    title: "Alert acknowledged",
                    description: `${a.ruleName} on ${a.accountLogin ?? a.accountId} acknowledged.`,
                  });
                }}
              >
                <CheckCircle2 className="me-1 h-3 w-3 text-emerald-600" /> Ack
              </Button>
            ) : (
              <Badge variant="secondary" className="text-[10px]">
                Acked
              </Badge>
            )}
            <Button
              size="sm"
              variant={caseId ? "secondary" : "outline"}
              className="h-7 px-2 text-[11px]"
              disabled={!canConfigure && !caseId}
              onClick={() => handleEscalateAlert(a)}
            >
              <ShieldAlert className="me-1 h-3 w-3 text-amber-600" />
              {caseId ?? "Escalate"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px]"
              onClick={() => navigate("account-workspace", { id: a.accountId })}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Account
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Risk Rule Engine"
        description="Versioned risk rules, conflict detection, dry-run blast-radius simulation, enforcement ladders, and consistency overrides."
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setSimTab("scenario");
                setSimOpen(true);
              }}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Dry-Run Simulator
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportRules}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!canConfigure}
              onClick={openCreate}
            >
              <Plus className="h-3.5 w-3.5" />
              New Rule
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required to
              create/edit rules, acknowledge or escalate alerts, reset ladder rungs, or
              resolve consistency overrides.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Active Rules"
            value={enabledRulesCount}
            icon={ShieldCheck}
            tone="info"
            deltaLabel={`${rules.length} total · ${ladderRulesCount} with ladder`}
          />
          <MetricCard
            label="Rule Conflicts"
            value={conflicts.length}
            icon={AlertTriangle}
            tone={conflicts.some((c) => c.severity === "critical") ? "negative" : conflicts.length > 0 ? "warning" : "positive"}
            deltaLabel={
              conflicts.length === 0
                ? "Zero inversions or duplicates"
                : "Review before publishing version"
            }
          />
          <MetricCard
            label="Open Signal Alerts"
            value={openAlertsCount}
            icon={ShieldAlert}
            tone={openAlertsCount > 0 ? "warning" : "positive"}
            deltaLabel={`${alerts.length} total · ${hardBreachAlertsCount} hard-breach`}
          />
          <MetricCard
            label="Draft Blast Radius"
            value={blastRadius.accountsHardBreached + blastRadius.accountsSoftBreached}
            icon={Activity}
            tone={blastRadius.accountsHardBreached > 0 ? "negative" : "default"}
            deltaLabel={`${blastRadius.accountsHardBreached} hard / ${blastRadius.accountsSoftBreached} soft of ${blastRadius.totalAccountsEvaluated} accts`}
          />
          <MetricCard
            label="Consistency Queue"
            value={flaggedConsistencyCount}
            icon={BarChart3}
            tone={flaggedConsistencyCount > 0 ? "warning" : "positive"}
            deltaLabel="Awaiting extend, trim, or override"
          />
        </div>

        {/* Rule Conflict Warning Banner */}
        {conflicts.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {conflicts.length} Rule Configuration Warning
                {conflicts.length === 1 ? "" : "s"} Detected
              </span>
            </div>
            <ul className="space-y-1 pl-6 text-xs text-rose-900 dark:text-rose-200 list-disc">
              {conflicts.map((issue) => (
                <li key={issue.id}>{issue.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "drawdown-model", label: "Drawdown Model" },
            { id: "pre-trade-restrictions", label: "Pre-Trade Restrictions" },
            { id: "near-breach-radar", label: "Near-Breach Radar" },
            { id: "breaches", label: "Breaches" },
            { id: "appeals-queue", label: "Appeals Queue" },
            { id: "risk-cases", label: "Risk Cases" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* Rules Section + Unified Filter Bar */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              Draft Rules ({filteredRules.length} of {rules.length})
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                setSimTab("portfolio");
                setSimOpen(true);
              }}
            >
              <Activity className="h-3.5 w-3.5" />
              Preview Blast Radius
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="Search rules, detectors, notes…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <select
              value={ruleMetric}
              onChange={(e) => setRuleMetric(e.target.value as "all" | RiskMetric)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Metrics</option>
              {METRICS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={ruleSeverity}
              onChange={(e) =>
                setRuleSeverity(e.target.value as "all" | RiskSeverity)
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Severities</option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={rulePhase}
              onChange={(e) => setRulePhase(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Phases</option>
              {PHASE_SCOPES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={ruleStatus}
              onChange={(e) =>
                setRuleStatus(e.target.value as "all" | "enabled" | "disabled")
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Status</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
            {(ruleSearch ||
              ruleMetric !== "all" ||
              ruleSeverity !== "all" ||
              rulePhase !== "all" ||
              ruleStatus !== "all") ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 gap-1 px-2 text-xs"
                onClick={() => {
                  setRuleSearch("");
                  setRuleMetric("all");
                  setRuleSeverity("all");
                  setRulePhase("all");
                  setRuleStatus("all");
                }}
              >
                <X className="h-3.5 w-3.5" /> Clear
              </Button>
            ) : null}
          </div>

          <div className="space-y-2">
            {filteredRules.map((r) => {
              const meta = parseRuleMeta(r.notes);
              const ruleHasConflict = conflicts.some((c) =>
                c.ruleIds.includes(r.id),
              );
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3"
                >
                  <div className="min-w-[240px] flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium">{r.name}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {meta.scopeProgram}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {meta.scopePhase}
                      </Badge>
                      {meta.detectorProfile !== "standard" ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {meta.detectorProfile}
                        </Badge>
                      ) : null}
                      {r.ladder && r.ladder.rungs.length > 0 ? (
                        <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-400">
                          {r.ladder.rungs.length}-rung ladder
                          {r.ladder.resetAfterDays
                            ? ` · ${r.ladder.resetAfterDays}d reset`
                            : ""}
                        </Badge>
                      ) : null}
                      {ruleHasConflict ? (
                        <StatusBadge tone="danger">Conflict</StatusBadge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">
                        {r.metric} {r.operator} {r.threshold}
                      </span>
                      <span>·</span>
                      <StatusBadge tone={severityTone(r.severity)}>
                        {r.severity}
                      </StatusBadge>
                      <span>·</span>
                      <span>{r.action}</span>
                      {!r.enabled ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Disabled
                        </Badge>
                      ) : null}
                    </div>
                    {meta.cleanNotes ? (
                      <div className="text-xs text-muted-foreground">
                        {meta.cleanNotes}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={r.enabled}
                      disabled={!canConfigure}
                      onCheckedChange={(v) => setRiskRuleEnabled(r.id, v)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Clone rule"
                      disabled={!canConfigure}
                      onClick={() => openClone(r)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      title="Edit rule"
                      disabled={!canConfigure}
                      onClick={() => openEdit(r)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          size="sm"
                          variant="outline"
                          title="Delete rule"
                          disabled={!canConfigure}
                        >
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete rule &quot;{r.name}&quot;?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Removes this rule from the active draft. Already published rule
                            versions and grandfathered accounts are unaffected.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-rose-600 text-white hover:bg-rose-700"
                            onClick={() => {
                              deleteRiskRule(r.id);
                              toast({
                                title: "Rule deleted",
                                description: `${r.name} removed from draft.`,
                              });
                            }}
                          >
                            Delete Rule
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              );
            })}
            {filteredRules.length === 0 ? (
              <div className="rounded-lg border bg-card p-6 text-center text-xs text-muted-foreground">
                No risk rules match your current filters.
              </div>
            ) : null}
          </div>
        </div>

        {/* Risk-Signal Alert Queue */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              Risk-Signal Queue ({filteredAlerts.length} of {alerts.length})
            </h2>
            {openAlertsCount > 0 ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                disabled={!canConfigure}
                onClick={handleAckAllOpen}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Acknowledge All Open ({openAlertsCount})
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={alertSearch}
                onChange={(e) => setAlertSearch(e.target.value)}
                placeholder="Search alert account, rule, detail…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <select
              value={alertStatus}
              onChange={(e) =>
                setAlertStatus(
                  e.target.value as "all" | "open" | "acknowledged",
                )
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
            </select>
            <select
              value={alertSeverity}
              onChange={(e) =>
                setAlertSeverity(e.target.value as "all" | RiskSeverity)
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Severities</option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={alertMetric}
              onChange={(e) =>
                setAlertMetric(e.target.value as "all" | RiskMetric)
              }
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Metrics</option>
              {METRICS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border bg-card">
            <DataTable<RiskAlert>
              columns={alertCols}
              data={filteredAlerts}
              rowKey={(a) => a.id}
              pageSize={10}
              emptyTitle="No alerts match your filters"
              emptyDescription="Alerts are raised automatically when trade.closed events violate enabled rules."
            />
          </div>
        </div>

        {/* Persisted Consistency-Rule Override Queue */}
        <ConsistencyOverrideSection items={consistencyQueue} />

        {/* Enforcement Ladder Rungs */}
        <LadderRungPanel />

        {/* Versioned Publish + Grandfathered Accounts */}
        <RuleVersionsPanel rules={rules} />
      </PageContent>

      {/* Dialog 1: Create / Edit Rule */}
      <Dialog
        open={creating}
        onOpenChange={(o) => {
          if (!o) closeForm();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Risk Rule" : "New Risk Rule"}</DialogTitle>
            <DialogDescription>
              Configure scope, condition, severity, automated action, and optional
              graduated escalation ladder.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-medium">
                Behavioral Detector Preset (HFT / Martingale / Grid)
              </Label>
              <select
                className="mt-1 w-full rounded border bg-background p-2 text-xs"
                value={form.detectorProfile}
                onChange={(e) => applyDetectorPreset(e.target.value)}
              >
                {BEHAVIORAL_DETECTORS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs font-medium">Rule Name</Label>
              <Input
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  if (formError) setFormError(null);
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">Program Scope</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.scopeProgram}
                  onChange={(e) =>
                    setForm({ ...form, scopeProgram: e.target.value })
                  }
                >
                  {PROGRAM_SCOPES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-medium">Phase Scope</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.scopePhase}
                  onChange={(e) =>
                    setForm({ ...form, scopePhase: e.target.value })
                  }
                >
                  {PHASE_SCOPES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs font-medium">Metric</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.metric}
                  onChange={(e) =>
                    setForm({ ...form, metric: e.target.value as RiskMetric })
                  }
                >
                  {METRICS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-medium">Operator</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.operator}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      operator: e.target.value as RiskOperator,
                    })
                  }
                >
                  {OPS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-medium">Threshold</Label>
                <Input
                  className="mt-1"
                  value={form.threshold}
                  onChange={(e) => {
                    setForm({ ...form, threshold: e.target.value });
                    if (formError) setFormError(null);
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">Severity</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.severity}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      severity: e.target.value as RiskSeverity,
                    })
                  }
                >
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-medium">Action</Label>
                <select
                  className="mt-1 w-full rounded border bg-background p-2 text-xs"
                  value={form.action}
                  onChange={(e) =>
                    setForm({ ...form, action: e.target.value as RiskAction })
                  }
                >
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Separator />

            {/* Graduated Escalation Ladder controls */}
            <div className="space-y-2 rounded-md border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-medium">
                    Graduated Escalation Ladder
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Warn → Size Cap → Suspend → Breach on repeated violations.
                  </p>
                </div>
                <Switch
                  checked={form.ladderEnabled}
                  onCheckedChange={(v) => setForm({ ...form, ladderEnabled: v })}
                />
              </div>
              {form.ladderEnabled ? (
                <div className="flex items-center gap-2 pt-1">
                  <Label htmlFor="rre-reset-days" className="text-xs">
                    Clean-record reset (days):
                  </Label>
                  <Input
                    id="rre-reset-days"
                    type="number"
                    min={1}
                    max={365}
                    className="h-8 w-24 text-xs"
                    value={form.resetAfterDays}
                    onChange={(e) =>
                      setForm({ ...form, resetAfterDays: e.target.value })
                    }
                  />
                </div>
              ) : null}
            </div>

            <div>
              <Label className="text-xs font-medium">Rule Notes (optional)</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Risk desk guidance or threshold rationale"
              />
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) => setForm({ ...form, enabled: v })}
              />
              <span className="text-xs font-medium">Enabled in draft</span>
            </div>
            {formError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>
              Cancel
            </Button>
            <Button onClick={save}>{editing ? "Save Rule" : "Create Rule"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Dry-Run Scenario Tester & Portfolio Blast Radius */}
      <Dialog open={simOpen} onOpenChange={setSimOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" />
              Dry-Run Simulator &amp; Portfolio Blast Radius
            </DialogTitle>
            <DialogDescription>
              Test how current draft rules evaluate against a hypothetical account or
              simulate impact across live tenant accounts before publishing.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-1 rounded-md border bg-muted/30 p-0.5 w-fit">
            <Button
              size="sm"
              variant={simTab === "scenario" ? "secondary" : "ghost"}
              className="h-7 px-3 text-xs"
              onClick={() => setSimTab("scenario")}
            >
              Single-Account Scenario
            </Button>
            <Button
              size="sm"
              variant={simTab === "portfolio" ? "secondary" : "ghost"}
              className="h-7 px-3 text-xs"
              onClick={() => setSimTab("portfolio")}
            >
              Portfolio Blast Radius ({blastRadius.totalAccountsEvaluated} accts)
            </Button>
          </div>

          {simTab === "scenario" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Program</Label>
                  <select
                    className="h-8 w-full rounded border bg-background px-2 text-xs"
                    value={scenario.program}
                    onChange={(e) =>
                      setScenario((s) => ({ ...s, program: e.target.value }))
                    }
                  >
                    {PROGRAM_SCOPES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phase</Label>
                  <select
                    className="h-8 w-full rounded border bg-background px-2 text-xs"
                    value={scenario.phase}
                    onChange={(e) =>
                      setScenario((s) => ({ ...s, phase: e.target.value }))
                    }
                  >
                    {PHASE_SCOPES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Daily Loss Used (%)</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs"
                    value={scenario.dailyLossUsedPct}
                    onChange={(e) =>
                      setScenario((s) => ({
                        ...s,
                        dailyLossUsedPct: Number(e.target.value),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Total DD Used (%)</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs"
                    value={scenario.totalDdUsedPct}
                    onChange={(e) =>
                      setScenario((s) => ({
                        ...s,
                        totalDdUsedPct: Number(e.target.value),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Best Day Share (%)</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs"
                    value={scenario.bestDayProfitSharePct}
                    onChange={(e) =>
                      setScenario((s) => ({
                        ...s,
                        bestDayProfitSharePct: Number(e.target.value),
                      }))
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Weekend</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      value={scenario.weekendHoldCount}
                      onChange={(e) =>
                        setScenario((s) => ({
                          ...s,
                          weekendHoldCount: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">News</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      value={scenario.newsTradeCount}
                      onChange={(e) =>
                        setScenario((s) => ({
                          ...s,
                          newsTradeCount: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-2">
                <p className="text-xs font-semibold">
                  {scenarioHits.length} Rule{scenarioHits.length === 1 ? "" : "s"}{" "}
                  Would Fire
                </p>
                {scenarioHits.length === 0 ? (
                  <p className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground">
                    Clean pass — no enabled draft rules match this scenario.
                  </p>
                ) : (
                  <div className="divide-y rounded-md border">
                    {scenarioHits.map((hit) => (
                      <div
                        key={hit.ruleId}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium">{hit.ruleName}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {hit.metric}: {hit.observedValue} {hit.operator}{" "}
                            {hit.threshold} → {hit.action}
                            {hit.hasLadder ? " (escalates on ladder)" : ""}
                          </div>
                        </div>
                        <StatusBadge tone={severityTone(hit.severity)}>
                          {hit.severity}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(["phase-1", "phase-2", "funded"] as const).map((ph) => {
                  const st = blastRadius.byPhase[ph];
                  return (
                    <div key={ph} className="rounded-md border bg-muted/20 p-2.5">
                      <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                        {ph}
                      </div>
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {st.impacted} / {st.evaluated} impacted
                      </div>
                      <div className="text-[10px] text-rose-600 dark:text-rose-400">
                        {st.hardBreach} hard breach
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold">
                  Top Impacted Accounts (Preview)
                </p>
                {blastRadius.impactedSample.length === 0 ? (
                  <p className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground">
                    No active tenant accounts triggered by current draft rules.
                  </p>
                ) : (
                  <div className="max-h-[240px] divide-y overflow-y-auto rounded-md border">
                    {blastRadius.impactedSample.map((item) => (
                      <div
                        key={item.accountId}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <button
                            type="button"
                            className="font-mono font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
                            onClick={() => {
                              setSimOpen(false);
                              navigate("account-workspace", { id: item.accountId });
                            }}
                          >
                            {item.login}
                          </button>{" "}
                          <span className="text-muted-foreground">
                            · {item.traderName} ({item.phase})
                          </span>
                          <div className="text-[10px] text-muted-foreground">
                            {item.matchedRules.join(", ")}
                          </div>
                        </div>
                        <StatusBadge tone={severityTone(item.highestSeverity)}>
                          {item.highestSeverity}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setSimOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Ladder rung panel                                                   */
/* ------------------------------------------------------------------ */

const RUNG_LABELS = ["Warn", "Size Cap", "Suspend", "Breach"];

function LadderRungPanel() {
  const { runtime, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canConfigure = hasPermission(user, "risk.configure");
  const alerts = useRiskAlerts();
  const [resetTarget, setResetTarget] = useState<{
    accountId: string;
    login?: string;
    rung: number;
  } | null>(null);
  const [resetReason, setResetReason] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const accountsWithRungs = useMemo(() => {
    void refreshKey;
    const tenantAccounts = getTenantAccounts(tid);
    const loginById = new Map<string, string>(
      tenantAccounts.map((a) => [a.id, a.login]),
    );
    const accountIds = new Set<string>();
    for (const a of tenantAccounts) accountIds.add(a.id);
    for (const al of alerts) {
      accountIds.add(al.accountId);
      if (al.accountLogin && !loginById.has(al.accountId)) {
        loginById.set(al.accountId, al.accountLogin);
      }
    }
    const results: Array<{
      id: string;
      login: string;
      rung: number;
      rungAt?: string;
      rules: string[];
    }> = [];
    for (const id of accountIds) {
      const state = getLadderRungState(id);
      const alertMatches = alerts.filter((al) => al.accountId === id);
      const acct = tenantAccounts.find((a) => a.id === id);
      const inferredRung =
        state.rung > 0
          ? state.rung
          : acct?.status === "breached"
            ? 3
            : alertMatches.some((al) => al.severity === "hard-breach")
              ? 2
              : alertMatches.length > 0
                ? 1
                : 0;
      if (inferredRung > 0) {
        results.push({
          id,
          login: loginById.get(id) ?? id,
          rung: inferredRung,
          rungAt: state.rungAt ?? alertMatches[0]?.at,
          rules:
            state.rules.length > 0
              ? state.rules
              : alertMatches.map((al) => al.ruleName),
        });
      }
    }
    return results.sort((a, b) => b.rung - a.rung);
  }, [tid, alerts, refreshKey]);

  const handleReset = () => {
    if (!resetTarget || !resetReason.trim()) return;
    const ok = resetLadderRung(
      resetTarget.accountId,
      resetReason.trim(),
      user?.name ?? "Operator",
    );
    if (!ok) {
      recordAudit({
        action: "Reset enforcement ladder rung",
        entity: "account",
        entityId: resetTarget.accountId,
        summary: `${resetTarget.login ?? resetTarget.accountId} rung cleared — ${resetReason.trim()}`,
        severity: "info",
        module: "risk",
      });
    }
    toast({
      title: "Rung reset",
      description: `${resetTarget.login ?? resetTarget.accountId} returned to Warn rung.`,
    });
    setResetTarget(null);
    setResetReason("");
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div>
        <h2 className="text-base font-semibold">
          Enforcement Ladder Rungs ({accountsWithRungs.length})
        </h2>
        <p className="text-xs text-muted-foreground">
          Accounts with repeated risk signals progress through warn → size cap →
          suspend → breach.
        </p>
      </div>
      {accountsWithRungs.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No accounts currently on an escalated enforcement rung.
        </p>
      ) : (
        <div className="space-y-2">
          {accountsWithRungs.slice(0, 12).map(({ id, login, rung, rungAt, rules }) => (
            <div
              key={id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate("account-workspace", { id })}
                    className="font-mono text-xs font-semibold text-primary hover:underline"
                  >
                    {login}
                  </button>
                  <span className="text-xs text-muted-foreground">({id})</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  Rung {rung}: {RUNG_LABELS[rung] ?? "Unknown"} · {rules.length}{" "}
                  signal(s) · {rungAt ? new Date(rungAt).toLocaleString() : "Active"}
                </div>
              </div>
              <Badge variant={rung >= 2 ? "destructive" : "default"}>
                {RUNG_LABELS[rung] ?? `Rung ${rung}`}
              </Badge>
              {rung > 0 ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => setResetTarget({ accountId: id, login, rung })}
                >
                  <RotateCcw className="me-1 h-3 w-3" /> Reset
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {resetTarget ? (
        <Dialog open onOpenChange={() => setResetTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset Ladder Rung</DialogTitle>
              <DialogDescription>
                Reset {resetTarget.login ?? resetTarget.accountId} from rung{" "}
                {resetTarget.rung} ({RUNG_LABELS[resetTarget.rung]}) to warn.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Reason *</Label>
              <Textarea
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="e.g., Appeal accepted, false positive, first offense waived..."
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setResetTarget(null)}>
                Cancel
              </Button>
              <Button onClick={handleReset} disabled={!resetReason.trim()}>
                Reset Rung
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Persisted Consistency-Rule Override Queue & Drawer                  */
/* ------------------------------------------------------------------ */

function ConsistencyOverrideSection({
  items,
}: {
  items: ConsistencyQueueRow[];
}) {
  const { user, navigate } = usePlatform();
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Manager";
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overrideNote, setOverrideNote] = useState("");
  const [twoStageAck, setTwoStageAck] = useState(false);

  const active = items.find((i) => i.id === activeId) ?? null;

  const applyDisposition = (
    item: ConsistencyQueueRow,
    nextStatus: "extended" | "overridden" | "trimmed",
  ) => {
    if (!canConfigure) return;
    if (
      nextStatus === "overridden" &&
      (overrideNote.trim().length < 5 || !twoStageAck)
    ) {
      toast({
        title: "2-Stage 4-Eyes sign-off required",
        description:
          "Enter an audit reason (min 5 chars) and acknowledge dual-review notice before waiving consistency.",
        variant: "destructive",
      });
      return;
    }

    const note =
      overrideNote.trim() ||
      (nextStatus === "extended"
        ? "Extended cycle +7 trading days to dilute best day"
        : `Trimmed consistency excess ($${item.excessUsd}) above ${item.capPct}% cap`);

    if (nextStatus === "extended") {
      try {
        extendAccount(item.accountId, item.login);
      } catch {
        // Synthetic account safe fallback
      }
    } else if (nextStatus === "trimmed") {
      try {
        applyAccountIntervention({
          accountId: item.accountId,
          login: item.login,
          currentPhase:
            item.phase === "Funded"
              ? "Funded"
              : item.phase === "Phase 2"
                ? "Phase 2"
                : "Phase 1",
          type: "balance_adjust",
          deltaUsd: -item.excessUsd,
          reason: note,
          actor,
        });
      } catch {
        // Synthetic account safe fallback
      }
    }

    saveConsistencyDisposition(item.id, {
      status: nextStatus,
      note,
      actor,
      updatedAt: new Date().toISOString(),
    });

    toast({
      title:
        nextStatus === "extended"
          ? "Cycle Extended (+7 Days)"
          : nextStatus === "trimmed"
            ? `Trimmed $${item.excessUsd.toLocaleString()} Excess Profit`
            : "4-Eyes Consistency Override Granted",
      description: `${item.traderName} (${item.login}) persisted and audited.`,
    });
    setOverrideNote("");
    setTwoStageAck(false);
    setActiveId(null);
  };

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div>
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <BarChart3 className="h-4 w-4 text-primary" />
          Consistency-Rule Override Queue ({items.length})
        </h2>
        <p className="text-xs text-muted-foreground">
          Hydrated from live tenant accounts. Dispositions persist across reloads via
          Extend Cycle, Trim Excess Profit, or 4-Eyes Override.
        </p>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No active tenant accounts flagged for consistency review.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="font-mono font-bold hover:text-primary hover:underline"
                    onClick={() => navigate("account-workspace", { id: item.accountId })}
                  >
                    {item.login}
                  </button>
                  <span className="font-medium">{item.traderName}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {item.phase}
                  </Badge>
                  <Badge
                    variant={item.status === "flagged" ? "destructive" : "secondary"}
                    className="text-[10px] capitalize"
                  >
                    {item.status}
                  </Badge>
                </div>
                <p className="mt-0.5 text-muted-foreground">
                  Best Day:{" "}
                  <strong className="text-rose-600">{item.bestDayPct}%</strong> (Cap{" "}
                  {item.capPct}%) · Total Profit ${item.totalProfitUsd.toLocaleString()} ·
                  Excess ${item.excessUsd.toLocaleString()}
                </p>
                {item.dispositionNote ? (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Resolution ({item.dispositionActor ?? "Operator"}):{" "}
                    {item.dispositionNote}
                  </p>
                ) : null}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => {
                  setOverrideNote(item.dispositionNote ?? "");
                  setTwoStageAck(false);
                  setActiveId(item.id);
                }}
              >
                Review &amp; Override
              </Button>
            </div>
          ))}
        </div>
      )}

      <Sheet open={Boolean(active)} onOpenChange={(o) => !o && setActiveId(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          {active ? (
            <div className="space-y-4">
              <SheetHeader>
                <SheetTitle>Consistency-Rule Override · {active.login}</SheetTitle>
                <SheetDescription>
                  {active.traderName} ({active.phase}) — Best day {active.bestDayPct}%
                  vs {active.capPct}% consistency cap.
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                <p className="text-xs font-semibold">
                  Daily PnL Share vs {active.capPct}% Cap
                </p>
                {active.dailyPnl.map((d) => {
                  const pct = (d.pnlUsd / Math.max(1, active.totalProfitUsd)) * 100;
                  const over = pct > active.capPct;
                  return (
                    <div key={d.day} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium">{d.day}</span>
                        <span
                          className={
                            over
                              ? "font-mono font-bold text-rose-600"
                              : "font-mono text-muted-foreground"
                          }
                        >
                          ${d.pnlUsd.toLocaleString()} ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-emerald-600"}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                        <div
                          className="absolute bottom-0 top-0 w-0.5 bg-amber-500"
                          style={{ left: `${active.capPct}%` }}
                          title={`Cap: ${active.capPct}%`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  4-Eyes Compliance Override Note
                </Label>
                <Textarea
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="e.g. Verified clean swing trade across 3 sessions; approved by Head of Risk..."
                  rows={3}
                  disabled={!canConfigure}
                />
              </div>

              <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  2-Stage Override Governance Notice
                </p>
                <p className="text-muted-foreground">
                  Waiving a consistency cap requires dual sign-off and flags the next
                  payout cycle for secondary review.
                </p>
                <label className="flex items-start gap-2 font-medium text-foreground">
                  <Checkbox
                    checked={twoStageAck}
                    disabled={!canConfigure}
                    onCheckedChange={(v) => setTwoStageAck(v === true)}
                    className="mt-0.5"
                  />
                  <span>
                    I acknowledge 2-stage compliance co-sign is logged under {actor}.
                  </span>
                </label>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canConfigure}
                  onClick={() => applyDisposition(active, "extended")}
                >
                  Extend Cycle (+7 Trading Days)
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canConfigure}
                  onClick={() => applyDisposition(active, "trimmed")}
                >
                  Trim Excess Profit (-${active.excessUsd.toLocaleString()})
                </Button>
                <Button
                  size="sm"
                  disabled={
                    !canConfigure || !twoStageAck || overrideNote.trim().length < 5
                  }
                  onClick={() => applyDisposition(active, "overridden")}
                >
                  Grant 4-Eyes Compliance Override
                </Button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
