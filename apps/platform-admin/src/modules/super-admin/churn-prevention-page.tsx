"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Gift,
  HeartHandshake,
  History,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingDown,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  createChurnRule,
  deleteChurnRule,
  listChurnInterventions,
  listChurnRules,
  recordChurnIntervention,
  toggleChurnRule,
  updateChurnRule,
  useChurnRulesVersion,
  type ChurnRule,
} from "@/lib/platform/churn-rules-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { tenantForecast } from "@/lib/platform/tenant-health";
import { useTenants } from "@/lib/platform/tenant-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type ChurnStage = "at-risk" | "intervention-sent" | "monitoring" | "recovered";

interface AtRiskAccountRow {
  id: string;
  tenantId: string;
  name: string;
  plan: string;
  mrr: number;
  riskScore: number;
  signals: string[];
  lastActive: string;
  stage: ChurnStage;
  interventionCount: number;
}

const STAGE_TONE: Record<ChurnStage, "success" | "warning" | "info" | "danger"> = {
  "at-risk": "danger",
  "intervention-sent": "warning",
  monitoring: "info",
  recovered: "success",
};

const STAGE_LABEL: Record<ChurnStage, string> = {
  "at-risk": "At-Risk",
  "intervention-sent": "In Intervention",
  monitoring: "Monitoring",
  recovered: "Healthy / Recovered",
};

function riskBadgeClass(score: number): string {
  if (score >= 80) {
    return "border-rose-600/40 bg-rose-500/10 text-rose-800 dark:border-rose-400/40 dark:bg-rose-400/10 dark:text-rose-300";
  }
  if (score >= 60) {
    return "border-amber-600/40 bg-amber-500/10 text-amber-900 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-300";
  }
  return "border-emerald-600/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/10 dark:text-emerald-300";
}

export function ChurnPreventionPage() {
  const { navigate, user } = usePlatform();
  const allTenants = useTenants();
  const plans = usePlans();
  const churnVersion = useChurnRulesVersion();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const [stageFilter, setStageFilter] = useState<"all" | ChurnStage>("all");
  const [selectedAccount, setSelectedAccount] = useState<{
    name: string;
    tenantId: string;
    mrr: number;
  } | null>(null);
  const [inspectedTenantId, setInspectedTenantId] = useState<string | null>(null);

  const [outreachOpen, setOutreachOpen] = useState(false);
  const [outreachChannel, setOutreachChannel] = useState<"email" | "slack" | "call">("email");
  const [interventionNote, setInterventionNote] = useState("");

  const [offerOpen, setOfferOpen] = useState(false);
  const [offerDiscountPct, setOfferDiscountPct] = useState("10");
  const [offerDurationMonths, setOfferDurationMonths] = useState("3");
  const [offerReason, setOfferReason] = useState("Proactive retention credit for at-risk prop firm");
  const [pendingApprovalOffer, setPendingApprovalOffer] = useState<{
    tenantId: string;
    tenantName: string;
    mrr: number;
    discountPct: number;
    months: number;
    note: string;
  } | null>(null);

  const [newRuleOpen, setNewRuleOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<ChurnRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<ChurnRule | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleTrigger, setRuleTrigger] = useState("");
  const [ruleAction, setRuleAction] = useState("");
  const [reportOpen, setReportOpen] = useState(false);

  const rules = useMemo(() => {
    void churnVersion;
    return listChurnRules();
  }, [churnVersion]);

  const interventions = useMemo(() => {
    void churnVersion;
    return listChurnInterventions();
  }, [churnVersion]);

  const rows = useMemo<AtRiskAccountRow[]>(() => {
    const planPriceById = new Map(plans.map((p) => [p.id, p.priceMonthly]));
    const countByTenant = new Map<string, number>();
    for (const i of interventions) {
      countByTenant.set(i.tenantId, (countByTenant.get(i.tenantId) ?? 0) + 1);
    }

    return allTenants
      .filter((t) => t.id !== "platform")
      .map((tenant) => {
        const forecast = tenantForecast(tenant);
        const drivers =
          forecast.churnDrivers && forecast.churnDrivers.length > 0
            ? forecast.churnDrivers
            : ["No active churn drivers"];
        const baseStage: ChurnStage =
          forecast.churnRisk === "high"
            ? "at-risk"
            : forecast.churnRisk === "medium"
              ? "monitoring"
              : "recovered";
        const count = countByTenant.get(tenant.id) ?? 0;
        const stage: ChurnStage =
          count > 0 && baseStage !== "recovered" ? "intervention-sent" : baseStage;

        return {
          id: tenant.id,
          tenantId: tenant.id,
          name: tenant.name,
          plan: tenant.plan,
          mrr: tenant.priceOverride ?? planPriceById.get(tenant.plan) ?? 0,
          riskScore: forecast.churnScore,
          signals: drivers,
          lastActive: tenant.liveAt ?? tenant.createdAt,
          stage,
          interventionCount: count,
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);
  }, [allTenants, plans, interventions]);

  const stageFiltered = useMemo(() => {
    if (stageFilter === "all") return rows;
    return rows.filter((r) => r.stage === stageFilter);
  }, [rows, stageFilter]);

  const inspectedRow = useMemo(
    () => (inspectedTenantId ? rows.find((r) => r.tenantId === inspectedTenantId) ?? null : null),
    [rows, inspectedTenantId],
  );

  const metrics = useMemo(() => {
    const unaddressedRows = rows.filter(
      (r) => r.stage === "at-risk" || r.stage === "monitoring",
    );
    const pipelineRows = rows.filter((r) => r.stage === "intervention-sent");
    const unaddressedMrr = unaddressedRows.reduce((s, r) => s + r.mrr, 0);
    const interventionPipelineMrr = pipelineRows.reduce((s, r) => s + r.mrr, 0);
    const highRiskCount = rows.filter((r) => r.stage === "at-risk").length;
    const activeRules = rules.filter((r) => r.status === "active").length;
    return {
      unaddressedCount: unaddressedRows.length,
      highRiskCount,
      unaddressedMrr,
      pipelineCount: pipelineRows.length,
      interventionPipelineMrr,
      activeRules,
      loggedInterventions: interventions.length,
    };
  }, [rows, rules, interventions]);

  const outreachNoteValid = interventionNote.trim().length >= 5;
  const parsedDiscountPct = Math.max(0, Math.min(100, Number(offerDiscountPct) || 0));
  const parsedDurationMonths = Math.max(1, Math.min(24, Math.round(Number(offerDurationMonths) || 1)));

  const handleToggleRule = (id: string) => {
    if (!canManage) return;
    const rule = toggleChurnRule(id, user.name);
    if (!rule) return;
    toast({
      title: rule.status === "active" ? "Rule resumed" : "Rule paused",
      description: `${rule.name} is now ${rule.status}.`,
    });
  };

  const handleSubmitOutreach = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedAccount || !outreachNoteValid) return;
    recordChurnIntervention({
      tenantId: selectedAccount.tenantId,
      tenantName: selectedAccount.name,
      kind: "outreach",
      note: `[${outreachChannel.toUpperCase()}] ${interventionNote.trim()}`,
      actor: user.name,
    });
    toast({
      title: "Outreach logged",
      description: `${selectedAccount.name} moved to Intervention Pipeline.`,
    });
    setInterventionNote("");
    setOutreachOpen(false);
  };

  const handleSubmitOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedAccount) return;
    const note = offerReason.trim() || "Proactive retention credit applied";
    if (parsedDiscountPct > 20) {
      setOfferOpen(false);
      setPendingApprovalOffer({
        tenantId: selectedAccount.tenantId,
        tenantName: selectedAccount.name,
        mrr: selectedAccount.mrr,
        discountPct: parsedDiscountPct,
        months: parsedDurationMonths,
        note,
      });
      return;
    }
    recordChurnIntervention({
      tenantId: selectedAccount.tenantId,
      tenantName: selectedAccount.name,
      kind: "retention_offer",
      discountPct: parsedDiscountPct,
      months: parsedDurationMonths,
      note,
      actor: user.name,
    });
    toast({
      title: "Retention offer logged",
      description: `${parsedDiscountPct}% off for ${parsedDurationMonths}mo applied to ${selectedAccount.name}.`,
    });
    setOfferOpen(false);
  };

  const handleSubmitNewRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !ruleName.trim() || !ruleTrigger.trim() || !ruleAction.trim()) return;
    const created = createChurnRule(
      { name: ruleName, trigger: ruleTrigger, action: ruleAction },
      user.name,
    );
    toast({
      title: "Intervention rule created",
      description: `"${created.name}" is now active.`,
    });
    setRuleName("");
    setRuleTrigger("");
    setRuleAction("");
    setNewRuleOpen(false);
  };

  const handleDownloadRetentionCsv = () => {
    exportToCsv(
      rows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.name },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "mrr", header: "MRR (USD)", value: (r) => r.mrr },
        { key: "riskScore", header: "Risk Score", value: (r) => r.riskScore },
        { key: "stage", header: "Stage", value: (r) => STAGE_LABEL[r.stage] },
        { key: "interventions", header: "Logged Interventions", value: (r) => r.interventionCount },
        { key: "signals", header: "Churn Drivers", value: (r) => r.signals.join("; ") },
      ],
      `retention-report-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (rows.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "churn.retention_report",
      target: "retention",
      severity: "info",
      detail: `Exported retention report CSV across ${rows.length} tenants.`,
    });
    setReportOpen(false);
  };

  const accountColumns: Column<AtRiskAccountRow>[] = useMemo(
    () => [
      {
        key: "account",
        header: "Account",
        sortValue: (r) => r.name,
        cell: (r) => (
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{r.name}</p>
            <p className="text-[11px] text-muted-foreground capitalize">
              {r.plan} · active {new Date(r.lastActive).toLocaleDateString()}
            </p>
          </div>
        ),
      },
      {
        key: "mrr",
        header: "MRR",
        numeric: true,
        sortValue: (r) => r.mrr,
        cell: (r) => (
          <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
            {formatCurrency(r.mrr)}
          </span>
        ),
      },
      {
        key: "riskScore",
        header: "Risk Score",
        numeric: true,
        sortValue: (r) => r.riskScore,
        cell: (r) => (
          <Badge variant="outline" className={cn("font-mono text-[11px] font-bold tabular-nums", riskBadgeClass(r.riskScore))}>
            {r.riskScore}
          </Badge>
        ),
      },
      {
        key: "signals",
        header: "Churn Drivers",
        sortValue: (r) => r.signals.join(" "),
        cell: (r) => (
          <div className="flex max-w-[280px] flex-wrap gap-1">
            {r.signals.slice(0, 2).map((sig) => (
              <Badge key={sig} variant="secondary" className="text-[10px] font-normal">
                {sig}
              </Badge>
            ))}
            {r.signals.length > 2 ? (
              <Badge variant="outline" className="text-[10px]">
                +{r.signals.length - 2}
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        key: "stage",
        header: "Stage",
        sortValue: (r) => r.stage,
        cell: (r) => <StatusBadge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</StatusBadge>,
      },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs whitespace-nowrap"
              disabled={!canManage}
              onClick={() => {
                setSelectedAccount({ name: r.name, tenantId: r.tenantId, mrr: r.mrr });
                setInterventionNote(
                  `Checking in on ${r.name}'s platform utilization and offering onboarding support.`,
                );
                setOutreachOpen(true);
              }}
            >
              <Send className="me-1 h-3 w-3" /> Outreach
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs whitespace-nowrap"
              disabled={!canManage}
              onClick={() => {
                setSelectedAccount({ name: r.name, tenantId: r.tenantId, mrr: r.mrr });
                setOfferOpen(true);
              }}
            >
              <Gift className="me-1 h-3 w-3" /> Offer
            </Button>
          </div>
        ),
      },
    ],
    [canManage],
  );

  const ruleColumns: Column<ChurnRule>[] = useMemo(
    () => [
      {
        key: "name",
        header: "Rule",
        sortValue: (r) => r.name,
        cell: (r) => <span className="text-sm font-medium text-foreground">{r.name}</span>,
      },
      {
        key: "trigger",
        header: "Trigger",
        sortValue: (r) => r.trigger,
        cell: (r) => (
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{r.trigger}</code>
        ),
      },
      {
        key: "action",
        header: "Action",
        sortValue: (r) => r.action,
        cell: (r) => (
          <span className="block max-w-[260px] text-xs text-muted-foreground">{r.action}</span>
        ),
      },
      {
        key: "triggered30d",
        header: "Triggered (30d)",
        numeric: true,
        sortValue: (r) => r.triggered30d,
        cell: (r) => <span className="font-mono text-sm tabular-nums">{r.triggered30d}</span>,
      },
      {
        key: "saved30d",
        header: "Attributed Saved (30d)",
        numeric: true,
        sortValue: (r) => r.saved30d,
        cell: (r) => (
          <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(r.saved30d)}
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        sortValue: (r) => r.status,
        cell: (r) => (
          <StatusBadge tone={r.status === "active" ? "success" : "warning"}>{r.status}</StatusBadge>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2"
              disabled={!canManage}
              onClick={() => handleToggleRule(r.id)}
              aria-label={`${r.status === "active" ? "Pause" : "Resume"} ${r.name}`}
            >
              {r.status === "active" ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              disabled={!canManage}
              onClick={() => setEditingRule(r)}
              aria-label={`Edit ${r.name}`}
            >
              <Pencil className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-destructive hover:text-destructive"
              disabled={!canManage}
              onClick={() => setDeletingRule(r)}
              aria-label={`Delete ${r.name}`}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading churn data…"
        >
          {/* Editorial Command Header */}
          <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  role="status"
                  aria-live="polite"
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    metrics.highRiskCount > 0
                      ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      metrics.highRiskCount > 0
                        ? "bg-rose-600 dark:bg-rose-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                    )}
                  />
                  {metrics.highRiskCount > 0
                    ? `${metrics.highRiskCount} high-risk account(s) unaddressed`
                    : `${metrics.unaddressedCount} account(s) under active watch`}
                </span>
                {!canManage ? (
                  <Badge variant="outline" className="gap-1 text-[10px]">
                    <Lock className="h-3 w-3" /> Read-only
                  </Badge>
                ) : null}
              </div>

              <div>
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                  Churn Prevention &amp; Retention
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Track unaddressed MRR at risk separately from accounts in active intervention. Retention offers above 20% discount route to Approval Center for two-operator sign-off.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReportOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Retention Report
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("approval-center")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Approval Center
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
              {canManage ? (
                <Button
                  size="sm"
                  onClick={() => setNewRuleOpen(true)}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Rule
                </Button>
              ) : null}
            </div>
          </header>

          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Churn prevention metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStageFilter(stageFilter === "at-risk" ? "all" : "at-risk")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
                stageFilter === "at-risk" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Unaddressed MRR at Risk
                </span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCurrency(metrics.unaddressedMrr)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {metrics.unaddressedCount} tenant(s) without outreach
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setStageFilter(stageFilter === "intervention-sent" ? "all" : "intervention-sent")
              }
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
                stageFilter === "intervention-sent"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Intervention Pipeline
                </span>
                <HeartHandshake className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatCurrency(metrics.interventionPipelineMrr)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {metrics.pipelineCount} tenant(s) in active retention flow
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Logged Interventions</span>
                <TrendingDown className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {metrics.loggedInterventions}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Outreach &amp; retention offers persisted
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Rules</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {metrics.activeRules}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                of {rules.length} automated playbooks
              </p>
            </div>
          </section>

          {/* At-risk Accounts Table */}
          <Card className="border-border/80">
            <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-base">Tenant Retention Risk Queue</CardTitle>
                <CardDescription>
                  Calculated from active subscription plans and live tenant churn drivers.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: `All (${rows.length})` },
                    { key: "at-risk", label: `At-Risk (${rows.filter((r) => r.stage === "at-risk").length})` },
                    {
                      key: "intervention-sent",
                      label: `In Intervention (${rows.filter((r) => r.stage === "intervention-sent").length})`,
                    },
                    {
                      key: "monitoring",
                      label: `Monitoring (${rows.filter((r) => r.stage === "monitoring").length})`,
                    },
                    {
                      key: "recovered",
                      label: `Recovered (${rows.filter((r) => r.stage === "recovered").length})`,
                    },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.key}
                    size="sm"
                    variant={stageFilter === opt.key ? "default" : "outline"}
                    onClick={() => setStageFilter(opt.key)}
                    className="h-7 px-2.5 text-xs whitespace-nowrap"
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={accountColumns}
                data={stageFiltered}
                rowKey={(r) => r.id}
                onRowClick={(r) => setInspectedTenantId(r.tenantId)}
                pageSize={12}
                searchableText={(r) =>
                  `${r.name} ${r.plan} ${STAGE_LABEL[r.stage]} ${r.signals.join(" ")}`
                }
                emptyTitle="No accounts in this stage"
                emptyDescription="Try selecting a different retention stage filter."
              />
            </CardContent>
          </Card>

          {/* Automated Intervention Rules */}
          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Intervention Rules</CardTitle>
              <CardDescription>
                Evaluated every 15 minutes against live tenant utilization and billing signals.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={ruleColumns}
                data={rules}
                rowKey={(r) => r.id}
                pageSize={10}
                searchableText={(r) => `${r.name} ${r.trigger} ${r.action} ${r.status}`}
                emptyTitle="No intervention rules"
                emptyDescription="Create an automated rule to trigger proactive outreach."
              />
              <Separator />
              <div className="px-4 py-3 text-xs text-muted-foreground">
                Attributed saved figures represent rule-level 30-day totals. Active tenant outreach sits in the Intervention Pipeline until renewal closes.
              </div>
            </CardContent>
          </Card>

          {/* Recent Interventions Log */}
          {interventions.length > 0 ? (
            <Card className="border-border/80">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-primary" />
                  Recent Logged Interventions
                </CardTitle>
                <CardDescription>
                  Persisted outreach touchpoints and issued retention offers across tenants.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-border/70">
                {interventions.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        <span>{item.tenantName}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {item.kind === "retention_offer"
                            ? `Offer ${item.discountPct}% × ${item.months}mo`
                            : "Outreach"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.note} · by {item.actor}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {new Date(item.at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </PageAsyncBoundary>
      </PageContent>

      {/* Outreach Dialog */}
      <Dialog open={outreachOpen} onOpenChange={setOutreachOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Success Outreach — {selectedAccount?.name}</DialogTitle>
            <DialogDescription>
              Log a proactive customer-success outreach touchpoint and move the tenant into the Intervention Pipeline.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitOutreach} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="outreach-channel">Outreach Channel</Label>
              <Select
                value={outreachChannel}
                onValueChange={(v) => setOutreachChannel(v as "email" | "slack" | "call")}
              >
                <SelectTrigger id="outreach-channel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Executive Email</SelectItem>
                  <SelectItem value="slack">Shared Slack Channel</SelectItem>
                  <SelectItem value="call">CSM Strategy Call</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="outreach-note">Message / Intervention Note</Label>
              <Textarea
                id="outreach-note"
                rows={3}
                value={interventionNote}
                onChange={(e) => setInterventionNote(e.target.value)}
                placeholder="Describe outreach message and follow-up plan…"
              />
              {!outreachNoteValid ? (
                <p className="text-xs text-destructive">
                  Enter at least 5 characters describing the outreach action.
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOutreachOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!outreachNoteValid}>
                Send &amp; Record Audit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Apply Retention Offer Dialog */}
      <Dialog open={offerOpen} onOpenChange={setOfferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply Retention Offer — {selectedAccount?.name}</DialogTitle>
            <DialogDescription>
              Configure a time-boxed subscription discount (current MRR:{" "}
              {formatCurrency(selectedAccount?.mrr ?? 0)}). Discounts above 20% require two-operator approval.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitOffer} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="offer-discount">Discount (%)</Label>
                <Input
                  id="offer-discount"
                  type="number"
                  min={1}
                  max={50}
                  value={offerDiscountPct}
                  onChange={(e) => setOfferDiscountPct(e.target.value)}
                  className="font-mono tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="offer-months">Duration (Months)</Label>
                <Input
                  id="offer-months"
                  type="number"
                  min={1}
                  max={12}
                  value={offerDurationMonths}
                  onChange={(e) => setOfferDurationMonths(e.target.value)}
                  className="font-mono tabular-nums"
                  required
                />
              </div>
            </div>
            {parsedDiscountPct > 20 ? (
              <div className="rounded-md border border-amber-600/30 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:border-amber-400/30 dark:text-amber-300">
                Exceeds the 20% self-service discount limit — clicking continue opens 2FA and routes to Approval Center.
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="offer-reason">Commercial Justification</Label>
              <Textarea
                id="offer-reason"
                rows={2}
                value={offerReason}
                onChange={(e) => setOfferReason(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOfferOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                {parsedDiscountPct > 20 ? "Request Two-Operator Approval" : "Apply Retention Offer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Approval for >20% Retention Offers */}
      <SensitiveActionDialog
        open={pendingApprovalOffer !== null}
        onOpenChange={(open) => {
          if (!open) setPendingApprovalOffer(null);
        }}
        actionKey="churn.retention_offer"
        title={
          pendingApprovalOffer
            ? `Approve ${pendingApprovalOffer.discountPct}% Retention Offer — ${pendingApprovalOffer.tenantName}`
            : "Approve Retention Offer"
        }
        consequence={
          pendingApprovalOffer
            ? `Requests peer Finance approval for a ${pendingApprovalOffer.discountPct}% discount over ${pendingApprovalOffer.months} month(s) on ${pendingApprovalOffer.tenantName}.`
            : "Exceeds 20% discount guardrail."
        }
        twoOperator
        requireReason
        tenantId={pendingApprovalOffer?.tenantId}
        approvalPayload={
          pendingApprovalOffer
            ? {
                tenantId: pendingApprovalOffer.tenantId,
                tenantName: pendingApprovalOffer.tenantName,
                discountPct: pendingApprovalOffer.discountPct,
                months: pendingApprovalOffer.months,
                note: pendingApprovalOffer.note,
              }
            : undefined
        }
        beforeState={
          pendingApprovalOffer
            ? { mrr: pendingApprovalOffer.mrr, discountPct: 0 }
            : undefined
        }
        afterState={
          pendingApprovalOffer
            ? {
                mrr: Math.round(
                  pendingApprovalOffer.mrr * (1 - pendingApprovalOffer.discountPct / 100),
                ),
                discountPct: pendingApprovalOffer.discountPct,
                months: pendingApprovalOffer.months,
              }
            : undefined
        }
        onApprovalInitiated={() => {
          toast({
            title: "Retention offer routed to Approval Center",
            description: `${pendingApprovalOffer?.tenantName ?? "Tenant"} offer awaits second-operator sign-off.`,
          });
        }}
        onExecute={() => {
          /* Handled via twoOperator approval bridge */
        }}
      />

      {/* New Intervention Rule Dialog */}
      <Dialog open={newRuleOpen} onOpenChange={setNewRuleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Automated Churn Intervention Rule</DialogTitle>
            <DialogDescription>
              Define a trigger condition and automated action sequence evaluated every 15 minutes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitNewRule} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-rule-name">Rule Name</Label>
              <Input
                id="new-rule-name"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g. Payout backlog SLA breach"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-rule-trigger">Trigger Condition</Label>
              <Input
                id="new-rule-trigger"
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value)}
                placeholder="e.g. Active traders -35% WoW or 3+ failed invoices"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-rule-action">Action Sequence</Label>
              <Textarea
                id="new-rule-action"
                rows={2}
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value)}
                placeholder="e.g. Alert CSM on Slack, then send 15% 2-month retention offer"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewRuleOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Publish Active Rule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Retention Report Dialog */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Monthly Retention &amp; Churn Risk Report</DialogTitle>
            <DialogDescription>
              Review fleet exposure totals before exporting the CSV snapshot.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Unaddressed MRR at Risk</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                {formatCurrency(metrics.unaddressedMrr)}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Intervention Pipeline</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                {formatCurrency(metrics.interventionPipelineMrr)}
              </p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Active Automation Rules</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums">{metrics.activeRules}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Logged Interventions</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                {metrics.loggedInterventions}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReportOpen(false)}>
              Close
            </Button>
            <Button onClick={handleDownloadRetentionCsv}>Download CSV Report</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Intervention Rule Dialog */}
      <Dialog open={editingRule !== null} onOpenChange={(o) => !o && setEditingRule(null)}>
        <DialogContent>
          {editingRule ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingRule.name.trim() || !editingRule.trigger.trim() || !editingRule.action.trim()) {
                  return;
                }
                updateChurnRule(
                  editingRule.id,
                  {
                    name: editingRule.name,
                    trigger: editingRule.trigger,
                    action: editingRule.action,
                  },
                  user.name,
                );
                toast({
                  title: "Rule updated",
                  description: `Saved changes to "${editingRule.name}".`,
                });
                setEditingRule(null);
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>Edit Intervention Rule</DialogTitle>
                <DialogDescription>
                  Modify the rule trigger condition or automated action sequence.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="edit-rule-name">Rule Name</Label>
                <Input
                  id="edit-rule-name"
                  value={editingRule.name}
                  onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-rule-trigger">Trigger Condition</Label>
                <Input
                  id="edit-rule-trigger"
                  value={editingRule.trigger}
                  onChange={(e) => setEditingRule({ ...editingRule, trigger: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-rule-action">Action Sequence</Label>
                <Textarea
                  id="edit-rule-action"
                  rows={2}
                  value={editingRule.action}
                  onChange={(e) => setEditingRule({ ...editingRule, action: e.target.value })}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingRule(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save Rule</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Delete Rule Confirmation */}
      <AlertDialog open={deletingRule !== null} onOpenChange={(o) => !o && setDeletingRule(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deletingRule?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Removes this automated churn intervention rule from the 15-minute scoring pipeline and records an audit entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deletingRule) return;
                deleteChurnRule(deletingRule.id, user.name);
                toast({
                  title: "Rule deleted",
                  description: `Removed "${deletingRule.name}".`,
                });
                setDeletingRule(null);
              }}
            >
              Delete Rule
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Account Risk Breakdown Sheet */}
      <Sheet open={inspectedRow !== null} onOpenChange={(o) => !o && setInspectedTenantId(null)}>
        <SheetContent size="lg">
          {inspectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle>{inspectedRow.name}</SheetTitle>
                <SheetDescription>
                  MRR: {formatCurrency(inspectedRow.mrr)} · Churn risk score: {inspectedRow.riskScore}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-sm">
                <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Observed Churn Drivers</p>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedRow.signals.map((sig) => (
                      <Badge key={sig} variant="secondary" className="text-xs font-normal">
                        {sig}
                      </Badge>
                    ))}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const tid = inspectedRow.tenantId;
                    setInspectedTenantId(null);
                    navigate("tenant-detail", { id: tid });
                  }}
                >
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" /> View Tenant
                </Button>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedTenantId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedAccount({
                          name: inspectedRow.name,
                          tenantId: inspectedRow.tenantId,
                          mrr: inspectedRow.mrr,
                        });
                        setInspectedTenantId(null);
                        setOfferOpen(true);
                      }}
                    >
                      <Gift className="me-1.5 h-3.5 w-3.5" /> Apply Offer
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedAccount({
                          name: inspectedRow.name,
                          tenantId: inspectedRow.tenantId,
                          mrr: inspectedRow.mrr,
                        });
                        setInterventionNote(
                          `Checking in on ${inspectedRow.name}'s platform utilization and offering onboarding support.`,
                        );
                        setInspectedTenantId(null);
                        setOutreachOpen(true);
                      }}
                    >
                      <Send className="me-1.5 h-3.5 w-3.5" /> Send Outreach
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
