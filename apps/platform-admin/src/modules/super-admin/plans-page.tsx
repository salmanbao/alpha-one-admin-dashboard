"use client";

/**
 * Plans & Subscription Management — Terra Operations Control Plane.
 *
 * Manages platform pricing tiers (canonical + custom CRUD), feature lists,
 * entitlement limits, tenant plan assignment, usage-vs-limit monitoring,
 * proactive alerts, hard caps, and guided upgrades/downgrades.
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { formatCurrency } from "@/components/platform/status";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { applyDueScheduledPlans, updateTenant, useTenants } from "@/lib/platform/tenant-store";
import {
  DEFAULT_PLANS,
  deletePlan,
  updatePlan,
  usePlans,
  type Plan,
  type PlanId,
  type PlanLimits,
} from "@/lib/platform/plan-catalog-store";
import {
  areUsageAlertsArmed,
  toggleUsageAlerts,
  useUsageAlertsVersion,
} from "@/lib/platform/usage-alerts-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { computeProration, nextBillingCycleStart } from "@/lib/platform/proration";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import type { TenantContext } from "@/lib/platform/types";
import { usageGrowth30d, daysToLimit } from "@/lib/platform/usage-forecast";
import {
  UsageNoticeDialog,
  type UsageNoticePrefill,
} from "@/modules/super-admin/usage-notice-dialog";
import { cn } from "@/lib/utils";
import {
  CreditCard,
  DollarSign,
  Users,
  Sparkles,
  Pencil,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  ArrowRight,
  Check,
  X,
  FlaskConical,
  AlertTriangle,
  ShieldCheck,
  TrendingUp,
  Bell,
  BellRing,
  Lock,
  Unlock,
  Send,
  ArrowRightLeft,
  Download,
} from "lucide-react";

const CANONICAL_IDS = new Set(DEFAULT_PLANS.map((p) => p.id));

interface PlanStyle {
  bar: string;
  text: string;
  badge: string;
}

function getPlanStyle(planId: PlanId): PlanStyle {
  switch (planId) {
    case "starter":
      return {
        bar: "bg-stone-500 dark:bg-stone-400",
        text: "text-stone-700 dark:text-stone-300",
        badge: "border-stone-500/40 text-stone-700 dark:border-stone-400/40 dark:text-stone-300",
      };
    case "growth":
      return {
        bar: "bg-teal-600 dark:bg-teal-400",
        text: "text-teal-700 dark:text-teal-400",
        badge: "border-teal-600/40 text-teal-700 dark:border-teal-400/40 dark:text-teal-400",
      };
    case "scale":
      return {
        bar: "bg-amber-600 dark:bg-amber-400",
        text: "text-amber-700 dark:text-amber-400",
        badge: "border-amber-600/40 text-amber-700 dark:border-amber-400/40 dark:text-amber-400",
      };
    case "enterprise":
      return {
        bar: "bg-violet-600 dark:bg-violet-400",
        text: "text-violet-700 dark:text-violet-400",
        badge: "border-violet-600/40 text-violet-700 dark:border-violet-400/40 dark:text-violet-400",
      };
    default:
      return {
        bar: "bg-primary",
        text: "text-primary",
        badge: "border-primary/40 text-primary",
      };
  }
}

function slugifyPlanId(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/* Deterministic per-tenant usage vs plan limits (mirrors usage-metering). */
function tenantUsage(tenantId: string) {
  const seed = tenantId.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  return {
    traders: 200 + (seed % 900),
    apiCallsPerDay: 40_000 + (seed % 800_000),
    storageGb: 12 + (seed % 200),
    eventsPerDay: 3_000 + (seed % 90_000),
  };
}

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : `${n}`;

const pct = (used: number, limit: number) =>
  limit <= 0 ? 100 : Math.min(100, Math.round((used / limit) * 100));

const usageTone = (p: number) =>
  p >= 100 ? "bg-destructive" : p >= 80 ? "bg-amber-500 dark:bg-amber-400" : "bg-emerald-500 dark:bg-emerald-400";

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function PlansPage() {
  const { navigate, user } = usePlatform();
  const plans = usePlans();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const [editing, setEditing] = useState<Plan | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);
  const [pendingPriceUpdate, setPendingPriceUpdate] = useState<{
    previous: Plan;
    next: Plan;
  } | null>(null);

  useEffect(() => {
    const applied = applyDueScheduledPlans();
    if (applied.length > 0) {
      toast({
        title: "Scheduled plan change applied",
        description: applied
          .map((t) => `${t.name} to ${plans.find((p) => p.id === t.plan)?.name ?? t.plan}`)
          .join(", "),
      });
    }
  }, []);

  const tenantRows = useTenants().filter((t) => t.id !== "platform");

  const mrr = tenantRows.reduce(
    (s, t) => s + (plans.find((p) => p.id === t.plan)?.priceMonthly ?? 0),
    0,
  );
  const trialCount = plans.filter((p) => p.trialDays > 0).length;
  const tenantsOnScalePlus = tenantRows.filter(
    (t) => t.plan === "scale" || t.plan === "enterprise",
  ).length;
  const customTierCount = plans.filter((p) => !CANONICAL_IDS.has(p.id)).length;

  const handleSavePlan = (plan: Plan, isNew: boolean) => {
    if (!canManage) return;
    if (!isNew && editing && editing.priceMonthly !== plan.priceMonthly) {
      setEditing(null);
      setCreating(false);
      setPendingPriceUpdate({ previous: editing, next: plan });
      return;
    }
    updatePlan(plan, user.name);
    setEditing(null);
    setCreating(false);
    toast({
      title: isNew ? "Plan tier created" : "Plan saved",
      description: `${plan.name} — ${formatCurrency(plan.priceMonthly)}/mo, ${plan.trialDays}-day trial.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || !canManage) return;
    const assignedCount = tenantRows.filter((t) => t.plan === deleteTarget.id).length;
    if (assignedCount > 0) {
      toast({
        title: "Cannot delete active plan",
        description: `${assignedCount} tenant(s) are assigned to ${deleteTarget.name}. Migrate them first.`,
        variant: "destructive",
      });
      setDeleteTarget(null);
      return;
    }
    const res = deletePlan(deleteTarget.id, user.name);
    if (!res.ok) {
      toast({
        title: "Deletion blocked",
        description: res.error ?? "Unable to delete this plan.",
        variant: "destructive",
      });
    } else {
      toast({
        title: "Custom plan deleted",
        description: `Removed ${deleteTarget.name} (${deleteTarget.id}) from the catalog.`,
      });
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      plans,
      [
        { key: "id", header: "Plan ID", value: (p) => p.id },
        { key: "name", header: "Name", value: (p) => p.name },
        { key: "type", header: "Tier Type", value: (p) => (CANONICAL_IDS.has(p.id) ? "Core" : "Custom") },
        { key: "priceMonthly", header: "Price Monthly (USD)", value: (p) => p.priceMonthly },
        { key: "trialDays", header: "Trial Days", value: (p) => p.trialDays },
        { key: "traders", header: "Max Traders", value: (p) => p.limits.traders },
        { key: "apiCallsPerDay", header: "API Calls / Day", value: (p) => p.limits.apiCallsPerDay },
        { key: "storageGb", header: "Storage (GB)", value: (p) => p.limits.storageGb },
        { key: "eventsPerDay", header: "Events / Day", value: (p) => p.limits.eventsPerDay },
        {
          key: "tenants",
          header: "Assigned Tenants",
          value: (p) => tenantRows.filter((t) => t.plan === p.id).length,
        },
        { key: "features", header: "Features", value: (p) => p.features.join("; ") },
      ],
      `platform-plans-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (plans.length > 0) {
      recordAudit({
        actor: user.name,
        action: "plans.csv_exported",
        target: "plan-catalog",
        severity: "info",
        detail: `Exported ${plans.length} plan tier(s) to CSV.`,
      });
    }
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                {plans.length} active tiers · {tenantRows.length} tenant{tenantRows.length === 1 ? "" : "s"}
              </span>
              {customTierCount > 0 ? (
                <Badge variant="outline" className="text-[10px]">
                  {customTierCount} custom tier{customTierCount === 1 ? "" : "s"}
                </Badge>
              ) : null}
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Plans &amp; Subscriptions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure SaaS pricing tiers, feature entitlements, usage ceilings, and tenant plan assignments.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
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
              onClick={() => navigate("plan-transition")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Plan Transition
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
                onClick={() => setCreating(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New Plan
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Subscription plan metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Plan MRR</span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(mrr)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Recurring base across {tenantRows.length} prop firms
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Plans</span>
              <CreditCard className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {plans.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {CANONICAL_IDS.size} core · {customTierCount} custom
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Trials Enabled</span>
              <FlaskConical className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {trialCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tiers with onboarding trial windows
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenants on Scale+</span>
              <Users className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantsOnScalePlus}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              High-volume &amp; Enterprise accounts
            </p>
          </div>
        </section>

        {/* Overage monitoring */}
        <OverageMonitoringPanel tenantRows={tenantRows} plans={plans} canManage={canManage} />

        {/* Plan cards — pricing, trial, limits, feature list */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const style = getPlanStyle(plan.id);
            const isCore = CANONICAL_IDS.has(plan.id);
            const tenantsOnPlan = tenantRows.filter((t) => t.plan === plan.id);
            const traderTotal = tenantsOnPlan.reduce(
              (s, t) => s + getTenantTraders(t.id).length,
              0,
            );
            return (
              <Card key={plan.id} className="relative flex flex-col gap-3 border-border/80 p-4">
                <span
                  className={cn("absolute inset-x-0 top-0 h-1 rounded-t-lg", style.bar)}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2 pt-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className={cn("font-semibold", style.text)}>{plan.name}</p>
                      {!isCore ? (
                        <Badge variant="secondary" className="text-[9px] uppercase">
                          Custom
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{plan.tagline}</p>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label={`Edit ${plan.name} plan`}
                        onClick={() => setEditing(plan)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {!isCore ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${plan.name} plan`}
                          onClick={() => setDeleteTarget(plan)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                    {formatCurrency(plan.priceMonthly)}
                  </span>
                  <span className="text-xs text-muted-foreground">/mo</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {plan.trialDays > 0 ? `${plan.trialDays}-day trial` : "No trial"}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    Up to {compact(plan.limits.traders)} traders
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {tenantsOnPlan.length} tenant{tenantsOnPlan.length === 1 ? "" : "s"}
                  </Badge>
                </div>
                <Separator />
                <ul className="space-y-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Check className={cn("mt-0.5 h-3 w-3 shrink-0", style.text)} aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {tenantsOnPlan.length > 0 ? (
                  <p className="mt-auto text-[11px] text-muted-foreground">
                    {compact(traderTotal)} {traderTypeLabel(traderTotal)} across {tenantsOnPlan.length}{" "}
                    tenant{tenantsOnPlan.length === 1 ? "" : "s"}
                  </p>
                ) : (
                  <p className="mt-auto text-[11px] italic text-muted-foreground/70">
                    No tenants on this plan yet
                  </p>
                )}
              </Card>
            );
          })}
        </div>

        {/* Tenant ↔ plan assignment + usage vs limits */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">Tenant plans &amp; usage vs limits</span>
            <p className="text-xs text-muted-foreground">
              Usage meters compare current consumption against the assigned plan&apos;s ceilings — amber at 80%, red at limit.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {tenantRows.map((t) => {
              const plan = plans.find((p) => p.id === t.plan);
              if (!plan) return null;
              const style = getPlanStyle(t.plan);
              const scheduled = t.scheduledPlan;
              const usage = tenantUsage(t.id);
              const meters: Array<{ label: string; used: number; limit: number }> = [
                { label: "Traders", used: usage.traders, limit: plan.limits.traders },
                { label: "API calls/day", used: usage.apiCallsPerDay, limit: plan.limits.apiCallsPerDay },
                { label: "Storage", used: usage.storageGb, limit: plan.limits.storageGb },
                { label: "Events/day", used: usage.eventsPerDay, limit: plan.limits.eventsPerDay },
              ];
              return (
                <div key={t.id} className="rounded-lg border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{t.name}</span>
                      <Badge variant="outline" className={cn("text-[10px] capitalize", style.badge)}>
                        {plan.name}
                      </Badge>
                      {scheduled ? (
                        <Badge
                          variant="secondary"
                          className="inline-flex items-center gap-1 text-[10px]"
                          title={`Scheduled for ${new Date(scheduled.scheduledFor).toLocaleDateString()}`}
                        >
                          <ArrowRight className="h-2.5 w-2.5 rtl:rotate-180" aria-hidden="true" />
                          {plans.find((p) => p.id === scheduled.plan)?.name ?? scheduled.plan} scheduled
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {formatCurrency(plan.priceMonthly)}/mo
                        {plan.trialDays > 0 ? ` · ${plan.trialDays}-day trial` : ""}
                      </span>
                    </div>
                    <PlanChangeButtons tenant={t} plans={plans} canManage={canManage} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {meters.map((m) => {
                      const p = pct(m.used, m.limit);
                      return (
                        <div key={m.label} className="space-y-1">
                          <div className="flex items-baseline justify-between text-[11px]">
                            <span className="text-muted-foreground">{m.label}</span>
                            <span className="font-mono font-medium tabular-nums">
                              {compact(m.used)} / {compact(m.limit)}
                            </span>
                          </div>
                          <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                            <span
                              className={cn("absolute inset-y-0 start-0 rounded-full", usageTone(p))}
                              style={{ width: `${p}%` }}
                              role="progressbar"
                              aria-valuenow={p}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`${m.label}: ${p}% of plan limit`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Plan comparison matrix */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">Plan comparison</span>
            <p className="text-xs text-muted-foreground">
              Limits and pricing across all tiers. Tenants are billed monthly; upgrade/downgrade takes effect at the next billing cycle unless applied immediately.
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pe-4 text-start font-medium">Plan</th>
                    <th className="px-4 py-2 text-start font-medium">Price /mo</th>
                    <th className="px-4 py-2 text-start font-medium">Trial</th>
                    <th className="px-4 py-2 text-start font-medium">Traders</th>
                    <th className="px-4 py-2 text-start font-medium">API calls/day</th>
                    <th className="px-4 py-2 text-start font-medium">Storage</th>
                    <th className="py-2 ps-4 text-start font-medium">Events/day</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {plans.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/40">
                      <td className="py-2 pe-4">
                        <span className={cn("font-medium", getPlanStyle(p.id).text)}>
                          {p.name}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono tabular-nums">{formatCurrency(p.priceMonthly)}</td>
                      <td className="px-4 py-2">{p.trialDays > 0 ? `${p.trialDays} days` : "—"}</td>
                      <td className="px-4 py-2 font-mono tabular-nums">{compact(p.limits.traders)}</td>
                      <td className="px-4 py-2 font-mono tabular-nums">{compact(p.limits.apiCallsPerDay)}</td>
                      <td className="px-4 py-2 font-mono tabular-nums">{compact(p.limits.storageGb)} GB</td>
                      <td className="py-2 ps-4 font-mono tabular-nums">{compact(p.limits.eventsPerDay)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <PlanDialog
          plan={creating ? null : editing}
          existingIds={plans.map((p) => p.id)}
          open={creating || editing !== null}
          onOpenChange={(o) => {
            if (!o) {
              setEditing(null);
              setCreating(false);
            }
          }}
          onSave={handleSavePlan}
        />

        <SensitiveActionDialog
          open={pendingPriceUpdate !== null}
          onOpenChange={(o) => {
            if (!o) setPendingPriceUpdate(null);
          }}
          actionKey="plans.price_update"
          twoOperator
          requireReason
          title={
            pendingPriceUpdate
              ? `Update ${pendingPriceUpdate.next.name} pricing (${formatCurrency(pendingPriceUpdate.previous.priceMonthly)} to ${formatCurrency(pendingPriceUpdate.next.priceMonthly)}/mo)`
              : "Update plan pricing"
          }
          consequence={
            pendingPriceUpdate
              ? `Changes the monthly base price for the ${pendingPriceUpdate.next.name} tier across future billing cycles. Requires peer Finance sign-off.`
              : ""
          }
          blastRadius={
            pendingPriceUpdate
              ? [
                  `Affected tenants currently on ${pendingPriceUpdate.next.name}: ${tenantRows.filter((t) => t.plan === pendingPriceUpdate.next.id).length}`,
                  `Price delta: ${pendingPriceUpdate.next.priceMonthly >= pendingPriceUpdate.previous.priceMonthly ? "+" : "-"}${formatCurrency(Math.abs(pendingPriceUpdate.next.priceMonthly - pendingPriceUpdate.previous.priceMonthly))}/mo per tenant`,
                  `Trial window: ${pendingPriceUpdate.next.trialDays} day(s)`,
                ]
              : []
          }
          beforeState={
            pendingPriceUpdate
              ? {
                  name: pendingPriceUpdate.previous.name,
                  priceMonthly: pendingPriceUpdate.previous.priceMonthly,
                  trialDays: pendingPriceUpdate.previous.trialDays,
                  traders: pendingPriceUpdate.previous.limits.traders,
                }
              : undefined
          }
          afterState={
            pendingPriceUpdate
              ? {
                  name: pendingPriceUpdate.next.name,
                  priceMonthly: pendingPriceUpdate.next.priceMonthly,
                  trialDays: pendingPriceUpdate.next.trialDays,
                  traders: pendingPriceUpdate.next.limits.traders,
                }
              : undefined
          }
          approvalPayload={pendingPriceUpdate ? { plan: pendingPriceUpdate.next } : undefined}
          onExecute={() => {
            if (!pendingPriceUpdate) return;
            updatePlan(pendingPriceUpdate.next, user.name);
            toast({
              title: "Plan updated",
              description: `${pendingPriceUpdate.next.name} set to ${formatCurrency(pendingPriceUpdate.next.priceMonthly)}/mo.`,
            });
            setPendingPriceUpdate(null);
          }}
        />

        <AlertDialog
          open={deleteTarget !== null}
          onOpenChange={(o) => {
            if (!o) setDeleteTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete custom tier &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
              <AlertDialogDescription>
                Removes this custom plan from the platform catalog and writes an audit record. Core platform tiers cannot be deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={handleConfirmDelete}
              >
                Delete Plan
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}

function traderTypeLabel(n: number) {
  return Math.abs(n) === 1 ? "trader" : "traders";
}

/* Upgrade/downgrade buttons per tenant → guided migration dialog. */
function PlanChangeButtons({
  tenant,
  plans,
  canManage,
}: {
  tenant: TenantContext;
  plans: Plan[];
  canManage: boolean;
}) {
  const { navigate } = usePlatform();
  const sorted = useMemo(
    () => [...plans].sort((a, b) => a.priceMonthly - b.priceMonthly),
    [plans],
  );
  const idx = sorted.findIndex((p) => p.id === tenant.plan);
  const [target, setTarget] = useState<PlanId | null>(null);
  return (
    <div className="flex flex-wrap gap-1">
      {canManage && idx > 0 ? (
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          onClick={() => setTarget(sorted[idx - 1].id)}
        >
          <ArrowDown className="h-3 w-3" /> Downgrade
        </Button>
      ) : null}
      {canManage && idx >= 0 && idx < sorted.length - 1 ? (
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          onClick={() => setTarget(sorted[idx + 1].id)}
        >
          <ArrowUp className="h-3 w-3" /> Upgrade
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        className="h-7 gap-1 text-xs"
        onClick={() => navigate("plan-transition", { tenant: tenant.id })}
        title="Open the full plan transition workflow for this tenant"
      >
        <ArrowRightLeft className="h-3 w-3" /> Workflow
      </Button>
      {target !== null && canManage ? (
        <PlanMigrationDialog
          tenant={tenant}
          plans={plans}
          initialTarget={target}
          onOpenChange={(o) => !o && setTarget(null)}
        />
      ) : null}
    </div>
  );
}

function PlanMigrationDialog({
  tenant,
  plans,
  initialTarget,
  onOpenChange,
}: {
  tenant: TenantContext;
  plans: Plan[];
  initialTarget: PlanId;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = usePlatform();
  const [targetId, setTargetId] = useState<PlanId>(initialTarget);
  const [effective, setEffective] = useState<"immediate" | "cycle">("cycle");
  const [acknowledged, setAcknowledged] = useState(false);

  const currentPlan = plans.find((p) => p.id === tenant.plan);
  const targetPlan = plans.find((p) => p.id === targetId);
  const isCurrent = targetId === tenant.plan;
  const usage = tenantUsage(tenant.id);

  const checks: Array<{ label: string; used: number; limit: number }> = targetPlan
    ? [
        { label: "Traders", used: usage.traders, limit: targetPlan.limits.traders },
        { label: "API calls/day", used: usage.apiCallsPerDay, limit: targetPlan.limits.apiCallsPerDay },
        { label: "Storage (GB)", used: usage.storageGb, limit: targetPlan.limits.storageGb },
        { label: "Events/day", used: usage.eventsPerDay, limit: targetPlan.limits.eventsPerDay },
      ]
    : [];
  const violations = checks.filter((c) => c.used > c.limit);
  const bundle = (f: string) => f.startsWith("Everything in ");
  const gained =
    targetPlan && currentPlan
      ? targetPlan.features.filter((f) => !currentPlan.features.includes(f) && !bundle(f))
      : [];
  const lost =
    targetPlan && currentPlan
      ? currentPlan.features.filter((f) => !targetPlan.features.includes(f) && !bundle(f))
      : [];
  const priceDelta =
    targetPlan && currentPlan ? targetPlan.priceMonthly - currentPlan.priceMonthly : 0;

  const prorationInput = {
    fromPrice: currentPlan?.priceMonthly ?? 0,
    toPrice: targetPlan?.priceMonthly ?? 0,
    anchorIso: tenant.billingCycleAnchor,
    cycle: tenant.billingCycle,
  };
  const { creditUnused, chargeRemaining, netProration, cycleDay, daysRemaining, cycleDays } =
    computeProration(prorationInput);

  const canMigrate =
    Boolean(targetPlan) && !isCurrent && violations.length === 0 && acknowledged;

  const confirm = () => {
    if (!canMigrate || !targetPlan) return;
    if (effective === "immediate") {
      updateTenant(tenant.id, {
        plan: targetPlan.id as TenantContext["plan"],
        scheduledPlan: undefined,
      });
    } else {
      const nextCycle = nextBillingCycleStart(
        tenant.billingCycleAnchor ?? tenant.createdAt,
        tenant.billingCycle ?? "monthly",
      );
      updateTenant(tenant.id, {
        scheduledPlan: {
          plan: targetPlan.id as TenantContext["plan"],
          scheduledFor: nextCycle,
        },
      });
    }
    toast({
      title: effective === "immediate" ? "Migration started" : "Plan change scheduled",
      description: `${tenant.name}: ${tenant.plan} to ${targetPlan.id} ${
        effective === "immediate"
          ? `immediately — net proration ${netProration >= 0 ? "charge" : "credit"} of ${formatCurrency(Math.abs(netProration))} (${daysRemaining} days remaining)`
          : "at the next billing cycle (saved on the tenant record)"
      }. Provisioning will re-evaluate entitlements automatically.`,
    });
    recordAudit({
      actor: user.name,
      action: "console.plan_migration_scheduled",
      target: tenant.id,
      tenantId: tenant.id,
      severity: "info",
      detail: `${tenant.name}: ${tenant.plan} to ${targetPlan.id} (effective ${
        effective === "immediate"
          ? `immediately, proration ${netProration >= 0 ? "+" : "-"}${formatCurrency(Math.abs(netProration))}`
          : "next billing cycle — scheduled record persisted on the tenant"
      }; acknowledged by ${user.name})`,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Migrate {tenant.name} to a different plan</DialogTitle>
          <DialogDescription>
            Pick the target plan, validate today&apos;s usage against its limits, review the feature delta, and choose when it takes effect.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          {/* 1. Plan selection */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              1 · Target plan
            </p>
            <div className="grid grid-cols-2 gap-2">
              {plans.map((p) => {
                const selected = p.id === targetId;
                const current = p.id === tenant.plan;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={current}
                    aria-pressed={selected}
                    onClick={() => setTargetId(p.id)}
                    className={cn(
                      "rounded-md border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/60",
                      current && "opacity-60",
                    )}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className={cn("font-medium", getPlanStyle(p.id).text)}>
                        {p.name}
                      </span>
                      {current ? (
                        <Badge variant="outline" className="text-[9px] uppercase">
                          Current
                        </Badge>
                      ) : null}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {formatCurrency(p.priceMonthly)}/mo
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Limit-vs-usage validation */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              2 · Usage validation against target limits
            </p>
            <div className="grid grid-cols-2 gap-2">
              {checks.map((c) => {
                const over = c.used > c.limit;
                const near = !over && pct(c.used, c.limit) >= 80;
                return (
                  <div
                    key={c.label}
                    className={cn(
                      "rounded-md border p-2 text-xs",
                      over
                        ? "border-rose-500/40 bg-rose-50/60 dark:bg-rose-950/20"
                        : near
                          ? "border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20"
                          : "border-border",
                    )}
                  >
                    <span className="block text-muted-foreground">{c.label}</span>
                    <span className="font-mono font-medium tabular-nums">
                      {compact(c.used)} / {compact(c.limit)}
                    </span>
                    {over ? (
                      <span className="mt-0.5 block font-medium text-rose-700 dark:text-rose-400">
                        Exceeds target limit
                      </span>
                    ) : near ? (
                      <span className="mt-0.5 block text-amber-700 dark:text-amber-400">
                        At or above 80% of target limit
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {violations.length > 0 && (
              <p
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-50/60 p-2 text-xs font-medium text-rose-700 dark:bg-rose-950/20 dark:text-rose-400"
              >
                Migration blocked —{" "}
                {violations
                  .map(
                    (v) =>
                      `${compact(v.used)} ${v.label.toLowerCase()} exceed the ${targetPlan?.name} limit of ${compact(v.limit)}`,
                  )
                  .join("; ")}
                . Free capacity or upgrade instead.
              </p>
            )}
          </div>

          {/* 3. Feature delta */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              3 · Feature delta
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md border border-emerald-500/30 bg-emerald-50/50 p-2.5 dark:bg-emerald-950/20">
                <span className="mb-1 block font-medium text-emerald-700 dark:text-emerald-400">
                  Gains
                </span>
                {gained.length === 0 ? (
                  <span className="text-muted-foreground">No new features</span>
                ) : (
                  <ul className="space-y-0.5">
                    {gained.map((f) => (
                      <li key={f} className="flex items-start gap-1">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-md border border-rose-500/30 bg-rose-50/50 p-2.5 dark:bg-rose-950/20">
                <span className="mb-1 block font-medium text-rose-700 dark:text-rose-400">
                  Losses
                </span>
                {lost.length === 0 ? (
                  <span className="text-muted-foreground">Nothing removed</span>
                ) : (
                  <ul className="space-y-0.5">
                    {lost.map((f) => (
                      <li key={f} className="flex items-start gap-1">
                        <X className="mt-0.5 h-3 w-3 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {priceDelta !== 0 && currentPlan && targetPlan && (
              <p className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                Price change:{" "}
                <span className="font-medium text-foreground">
                  {priceDelta > 0 ? "+" : ""}
                  {formatCurrency(priceDelta)}/mo
                </span>{" "}
                ({currentPlan.name} {formatCurrency(currentPlan.priceMonthly)}
                <ArrowRight className="inline h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                {targetPlan.name} {formatCurrency(targetPlan.priceMonthly)})
              </p>
            )}
          </div>

          {/* 4. Effective date + proration */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              4 · Effective date &amp; proration
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={effective === "immediate"}
                onClick={() => setEffective("immediate")}
                className={cn(
                  "rounded-md border px-3 py-2 text-start text-xs font-medium transition-colors",
                  effective === "immediate"
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted/60",
                )}
              >
                Immediately (prorated)
              </button>
              <button
                type="button"
                aria-pressed={effective === "cycle"}
                onClick={() => setEffective("cycle")}
                className={cn(
                  "rounded-md border px-3 py-2 text-start text-xs font-medium transition-colors",
                  effective === "cycle"
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted/60",
                )}
              >
                Next billing cycle
              </button>
            </div>

            {effective === "immediate" && currentPlan && targetPlan && !isCurrent && (
              <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                <p className="mb-1.5 font-medium text-muted-foreground">
                  Proration — {daysRemaining} of {cycleDays} days remaining in the current cycle (day {cycleDay})
                </p>
                <dl className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      Unused time on {currentPlan.name} (credited)
                    </dt>
                    <dd className="font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      −{formatCurrency(creditUnused)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {targetPlan.name} for {daysRemaining} days (charged)
                    </dt>
                    <dd className="font-mono font-medium tabular-nums">
                      +{formatCurrency(chargeRemaining)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-border pt-1">
                    <dt className="font-medium">
                      Net {netProration >= 0 ? "charge" : "credit"} on next invoice
                    </dt>
                    <dd
                      className={cn(
                        "font-mono font-semibold tabular-nums",
                        netProration >= 0
                          ? "text-foreground"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {formatCurrency(Math.abs(netProration))}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
            {effective === "cycle" && (
              <p className="text-xs text-muted-foreground">
                No proration — the current plan runs to the end of its cycle, then the new plan&apos;s full price applies.
              </p>
            )}

            <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2.5 text-xs">
              <Checkbox
                checked={acknowledged}
                onCheckedChange={(v) => setAcknowledged(v === true)}
                className="mt-0.5 shrink-0"
              />
              <span>
                I understand this changes {tenant.name} from {currentPlan?.name} to{" "}
                {targetPlan?.name}
                {effective === "immediate"
                  ? `, takes effect immediately, and applies a net ${
                      netProration >= 0 ? "charge" : "credit"
                    } of ${formatCurrency(Math.abs(netProration))} on the next invoice`
                  : ", and takes effect at the next billing cycle"}
                . Entitlements re-provision automatically.
              </span>
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!canMigrate}
            onClick={confirm}
            title={
              isCurrent
                ? "That is already the current plan"
                : violations.length > 0
                  ? "Usage exceeds the target plan's limits"
                  : !acknowledged
                    ? "Tick the acknowledgment to confirm you understand the change"
                    : undefined
            }
          >
            {isCurrent
              ? "Current plan"
              : effective === "immediate"
                ? "Migrate now"
                : "Schedule migration"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Overage monitoring                                                  */
/* ------------------------------------------------------------------ */

const METRIC_LABELS: Array<{ key: keyof PlanLimits; label: string }> = [
  { key: "traders", label: "Traders" },
  { key: "apiCallsPerDay", label: "API calls/day" },
  { key: "storageGb", label: "Storage" },
  { key: "eventsPerDay", label: "Events/day" },
];

interface OverageMetric {
  key: keyof PlanLimits;
  label: string;
  used: number;
  limit: number;
  pctUsed: number;
  growth: number;
  days: number;
}

interface TenantOverage {
  tenant: TenantContext;
  plan: Plan;
  status: "critical" | "approaching";
  binding: OverageMetric;
  upgrade: { plan: Plan; headroomPct: number } | null;
}

const CAPS_STORAGE_KEY = "pfaas:platform-admin:enforced-caps";

function OverageMonitoringPanel({
  tenantRows,
  plans,
  canManage,
}: {
  tenantRows: TenantContext[];
  plans: Plan[];
  canManage: boolean;
}) {
  const { navigate, user } = usePlatform();
  const alertsVersion = useUsageAlertsVersion();
  const [enforcedCaps, setEnforcedCaps] = useState<
    Record<string, { metric: string; limit: string }>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(CAPS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, { metric: string; limit: string }>) : {};
    } catch {
      return {};
    }
  });
  const [migrationTarget, setMigrationTarget] = useState<{
    tenant: TenantContext;
    initialTarget: PlanId;
  } | null>(null);
  const [enforceTarget, setEnforceTarget] = useState<TenantOverage | null>(null);
  const [notice, setNotice] = useState<UsageNoticePrefill | null>(null);
  const [expansionTarget, setExpansionTarget] = useState<TenantOverage | null>(null);
  const [proposedLimit, setProposedLimit] = useState<string>("");
  const [expansionNotes, setExpansionNotes] = useState<string>("");

  const persistCaps = (next: Record<string, { metric: string; limit: string }>) => {
    setEnforcedCaps(next);
    try {
      window.localStorage.setItem(CAPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  };

  const openEnterpriseExpansion = (f: TenantOverage) => {
    setExpansionTarget(f);
    setProposedLimit(String(Math.ceil(Math.max(f.binding.used, f.binding.limit) * 1.5)));
    setExpansionNotes("");
  };

  const submitEnterpriseExpansion = () => {
    if (!expansionTarget || !canManage) return;
    const numericLimit = Number(proposedLimit);
    if (!Number.isFinite(numericLimit) || numericLimit <= expansionTarget.binding.limit) {
      toast({
        title: "Proposed limit must exceed current cap",
        description: `Enter a limit above ${compact(expansionTarget.binding.limit)}.`,
        variant: "destructive",
      });
      return;
    }
    const unit = expansionTarget.binding.key === "storageGb" ? " GB" : "";
    recordAudit({
      actor: user?.name ?? "Console operator",
      action: "plans.enterprise_quota_expansion_proposed",
      target: expansionTarget.tenant.id,
      tenantId: expansionTarget.tenant.id,
      severity: "info",
      detail: `${expansionTarget.tenant.name} ${expansionTarget.binding.label}: ${compact(expansionTarget.binding.limit)}${unit} to ${compact(numericLimit)}${unit}${expansionNotes.trim() ? ` · ${expansionNotes.trim()}` : ""}`,
    });
    toast({
      title: "Enterprise quota expansion logged",
      description: `Proposal for ${expansionTarget.tenant.name} (${compact(numericLimit)}${unit} ${expansionTarget.binding.label.toLowerCase()}) recorded and routed to Contracts.`,
    });
    setExpansionTarget(null);
  };

  const { flagged, healthy, upsellMrr } = useMemo(() => {
    const flagged: TenantOverage[] = [];
    const healthy: TenantContext[] = [];
    let upsellMrr = 0;

    const sortedPlans = [...plans].sort((a, b) => a.priceMonthly - b.priceMonthly);

    for (const t of tenantRows) {
      const plan = plans.find((p) => p.id === t.plan);
      if (!plan) continue;
      const usage = tenantUsage(t.id);
      const metrics: OverageMetric[] = METRIC_LABELS.map(({ key, label }) => {
        const used = usage[key];
        const limit = Math.max(1, plan.limits[key]);
        const growth = usageGrowth30d(t.id, key);
        return {
          key,
          label,
          used,
          limit: plan.limits[key],
          pctUsed: Math.round((used / limit) * 100),
          growth,
          days: daysToLimit(used, limit, growth),
        };
      });

      const overNow = metrics.filter((m) => m.pctUsed >= 100);
      const approaching = metrics.filter((m) => m.pctUsed >= 80 || m.days <= 90);

      if (overNow.length === 0 && approaching.length === 0) {
        healthy.push(t);
        continue;
      }

      const binding =
        overNow.sort((a, b) => b.pctUsed - a.pctUsed)[0] ??
        approaching.sort((a, b) => a.days - b.days)[0];

      const curIdx = sortedPlans.findIndex((p) => p.id === plan.id);
      let upgrade: TenantOverage["upgrade"] = null;
      for (let i = curIdx + 1; i < sortedPlans.length && !upgrade; i++) {
        const candidate = sortedPlans[i];
        if (!candidate) continue;
        const headroomPct =
          binding.used > 0
            ? Math.round((candidate.limits[binding.key] / binding.used) * 100) - 100
            : 100;
        if (headroomPct >= 100) upgrade = { plan: candidate, headroomPct };
      }

      flagged.push({
        tenant: t,
        plan,
        status: overNow.length > 0 ? "critical" : "approaching",
        binding,
        upgrade,
      });
      upsellMrr += upgrade ? Math.max(0, upgrade.plan.priceMonthly - plan.priceMonthly) : 0;
    }

    flagged.sort((a, b) => (a.status === b.status ? 0 : a.status === "critical" ? -1 : 1));
    return { flagged, healthy, upsellMrr };
  }, [tenantRows, plans]);

  const handleToggleAlerts = (tenant: TenantContext) => {
    if (!canManage) return;
    const next = toggleUsageAlerts(tenant.name, tenant.id, user?.name ?? "Console operator");
    toast({
      title: next ? "Usage alerts armed" : "Usage alerts muted",
      description: next
        ? `${tenant.name} will be notified at 80% and 95% of each plan limit.`
        : `No more limit notifications for ${tenant.name}.`,
    });
  };

  const confirmEnforceCap = () => {
    if (!enforceTarget || !canManage) return;
    const { tenant, binding } = enforceTarget;
    const limitLabel = `${compact(binding.limit)}${binding.key === "storageGb" ? " GB" : ""}`;
    persistCaps({
      ...enforcedCaps,
      [tenant.id]: { metric: binding.label, limit: limitLabel },
    });
    recordAudit({
      actor: user?.name ?? "Console operator",
      action: "plans.hard_cap_enforced",
      target: tenant.id,
      tenantId: tenant.id,
      severity: "warning",
      detail: `${tenant.name}: ${binding.label} hard-capped at ${limitLabel}`,
    });
    toast({
      title: "Limit enforcement active",
      description: `${tenant.name}: ${binding.label} hard-capped at ${limitLabel} — usage above the ceiling is throttled until upgraded.`,
      variant: "destructive",
    });
    setEnforceTarget(null);
  };

  const handleLiftCap = (tenant: TenantContext) => {
    if (!canManage) return;
    const existing = enforcedCaps[tenant.id];
    if (!existing) return;
    const next = { ...enforcedCaps };
    delete next[tenant.id];
    persistCaps(next);
    recordAudit({
      actor: user?.name ?? "Console operator",
      action: "plans.hard_cap_lifted",
      target: tenant.id,
      tenantId: tenant.id,
      severity: "info",
      detail: `${tenant.name}: lifted ${existing.metric} hard cap (${existing.limit}).`,
    });
    toast({
      title: "Hard cap lifted",
      description: `${tenant.name}: ${existing.metric} throttling removed.`,
    });
  };

  const notifyTenant = (f: TenantOverage) => {
    const b = f.binding;
    const unit = b.key === "storageGb" ? " GB" : "";
    const forecast =
      b.days === 0
        ? "is already over the ceiling"
        : Number.isFinite(b.days)
          ? `is forecast to reach its limit in ~${b.days} days at the current ~${b.growth}% monthly trend`
          : "is not projected to reach its limit at the current trend";
    const upgradeText = f.upgrade
      ? f.upgrade.plan.priceMonthly > f.plan.priceMonthly
        ? `Recommended: upgrade to the ${f.upgrade.plan.name} plan for ${f.upgrade.headroomPct}%+ ${b.label.toLowerCase()} headroom (+${formatCurrency(f.upgrade.plan.priceMonthly - f.plan.priceMonthly)}/mo).`
        : `Recommended: upgrade to the ${f.upgrade.plan.name} plan for ${f.upgrade.headroomPct}%+ ${b.label.toLowerCase()} headroom.`
      : `You are on our top tier — our team will reach out to negotiate bespoke ${b.label.toLowerCase()} limits before enforcement.`;
    setNotice({
      tenantId: f.tenant.id,
      tenantName: f.tenant.name,
      recipient: `admin@${f.tenant.slug}.example`,
      subject: `${f.tenant.name}: ${b.label} at ${b.pctUsed}% of the ${f.plan.name} plan limit`,
      message: [
        `Hi ${f.tenant.name} team,`,
        ``,
        `${b.label} usage ${forecast}. Current usage: ${compact(b.used)}${unit} of ${compact(b.limit)}${unit} (${b.pctUsed}% of your ${f.plan.name} plan).`,
        ``,
        upgradeText,
        ``,
        `If the trend continues, usage above ${compact(b.limit)}${unit} will be capped from the next billing cycle to protect service stability.`,
        ``,
        `— Platform Operations`,
      ].join("\n"),
    });
  };

  const criticalCount = flagged.filter((f) => f.status === "critical").length;
  const approachingCount = flagged.length - criticalCount;

  // Keep alertsVersion referenced so alert toggles re-render immediately.
  void alertsVersion;

  return (
    <Card className="border-border/80">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Plan overage monitoring</span>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                criticalCount > 0 ? "bg-destructive/10 text-destructive" : "text-muted-foreground",
              )}
            >
              <AlertTriangle className="h-3 w-3" /> {criticalCount} over limit
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                approachingCount > 0
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
            >
              <TrendingUp className="h-3 w-3" /> {approachingCount} approaching
            </span>
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-muted-foreground">
              <ShieldCheck className="h-3 w-3" /> {healthy.length} healthy
            </span>
            {upsellMrr > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                +{formatCurrency(upsellMrr)}/mo upsell delta
              </span>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Usage trends projected against plan ceilings — tenants are flagged at 80%+ utilization or when a limit is forecast within 90 days.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {flagged.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            All tenants are comfortably within their plan limits — no upgrades or alerts needed right now.
          </div>
        ) : (
          flagged.map((f) => {
            const b = f.binding;
            const isCritical = f.status === "critical";
            const armed = areUsageAlertsArmed(f.tenant.name);
            const barPct = Math.min(100, b.pctUsed);
            const activeCap = enforcedCaps[f.tenant.id];
            return (
              <div
                key={f.tenant.id}
                className={cn(
                  "rounded-lg border p-3",
                  isCritical
                    ? "border-destructive/40 bg-destructive/5"
                    : "border-amber-500/40 bg-amber-500/5",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {isCritical ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-label="Over limit" />
                    ) : (
                      <TrendingUp
                        className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-label="Approaching limit"
                      />
                    )}
                    <span className="text-sm font-medium">{f.tenant.name}</span>
                    <Badge
                      variant="outline"
                      className={cn("text-[10px] capitalize", getPlanStyle(f.tenant.plan).badge)}
                    >
                      {f.plan.name}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        isCritical
                          ? "border-destructive/50 text-destructive"
                          : "border-amber-500/50 text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {isCritical ? "Over limit" : "Approaching"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {activeCap ? (
                      <Badge variant="destructive" className="text-[10px]">
                        Hard-capped ({activeCap.limit})
                      </Badge>
                    ) : null}
                    {canManage && f.upgrade ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() =>
                          setMigrationTarget({ tenant: f.tenant, initialTarget: f.upgrade!.plan.id })
                        }
                      >
                        <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" /> Upgrade to{" "}
                        {f.upgrade.plan.name}
                      </Button>
                    ) : canManage ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => openEnterpriseExpansion(f)}
                      >
                        <ArrowUpRight className="h-3 w-3 rtl:-scale-x-100" /> Expand Enterprise Quota
                      </Button>
                    ) : null}
                    {canManage ? (
                      activeCap ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() => handleLiftCap(f.tenant)}
                        >
                          <Unlock className="h-3 w-3" /> Lift cap
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setEnforceTarget(f)}
                        >
                          <Lock className="h-3 w-3" /> Enforce cap
                        </Button>
                      )
                    ) : null}
                    {canManage ? (
                      <Button
                        size="sm"
                        variant={armed ? "default" : "outline"}
                        className="h-7 gap-1 text-xs"
                        aria-pressed={armed}
                        onClick={() => handleToggleAlerts(f.tenant)}
                      >
                        {armed ? <BellRing className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                        {armed ? "Alerts armed" : "Arm alerts"}
                      </Button>
                    ) : null}
                    {canManage ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        title="Send this tenant a pre-filled notice with utilization, forecast, and the upgrade recommendation"
                        onClick={() => notifyTenant(f)}
                      >
                        <Send className="h-3 w-3" /> Notify tenant
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="flex items-baseline justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      {b.label}: {compact(b.used)} / {compact(b.limit)}
                      {b.key === "storageGb" ? " GB" : ""}
                    </span>
                    <span
                      className={cn(
                        "font-mono font-medium tabular-nums",
                        isCritical
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {b.pctUsed}%
                    </span>
                  </div>
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn("absolute inset-y-0 start-0 rounded-full", usageTone(b.pctUsed))}
                      style={{ width: `${barPct}%` }}
                      role="progressbar"
                      aria-valuenow={barPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${b.label}: ${b.pctUsed}% of ${f.plan.name} plan limit`}
                    />
                  </div>
                  <p className="inline-flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                    <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{b.growth}% per 30d ·</span>
                    <span>
                      {b.days === 0
                        ? "over the ceiling now"
                        : Number.isFinite(b.days)
                          ? `limit forecast in ~${b.days} days`
                          : "no limit in sight at current trend"}
                    </span>
                  </p>
                  <p className="text-[11px] text-foreground/80">
                    Recommended:{" "}
                    {f.upgrade ? (
                      <>
                        upgrade to <span className="font-medium">{f.upgrade.plan.name}</span> for{" "}
                        {f.upgrade.headroomPct}%+ {b.label.toLowerCase()} headroom
                        {f.upgrade.plan.priceMonthly > f.plan.priceMonthly
                          ? ` (+${formatCurrency(f.upgrade.plan.priceMonthly - f.plan.priceMonthly)}/mo)`
                          : ""}
                        .{" "}
                      </>
                    ) : (
                      <>
                        already on the top tier — negotiate bespoke {b.label.toLowerCase()} limits with sales.{" "}
                      </>
                    )}
                    Alert suggestion: notify at 80% and 95% of each limit.
                  </p>
                </div>
              </div>
            );
          })
        )}
        {healthy.length > 0 && flagged.length > 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Within limits: {healthy.map((h) => h.name).join(", ")}.
          </p>
        ) : null}
        {notice ? (
          <UsageNoticeDialog
            prefill={notice}
            actorName={user?.name ?? "Platform Operator"}
            onClose={() => setNotice(null)}
          />
        ) : null}
        <Dialog
          open={expansionTarget !== null}
          onOpenChange={(open) => {
            if (!open) setExpansionTarget(null);
          }}
        >
          <DialogContent className="max-w-lg">
            {expansionTarget && (
              <>
                <DialogHeader>
                  <DialogTitle>Enterprise Custom Quota &amp; Contract Expansion</DialogTitle>
                  <DialogDescription>
                    {expansionTarget.tenant.name} is on the top Enterprise tier. Configure a bespoke quota addendum or open Contracts &amp; Quotas directly.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        {expansionTarget.binding.label}
                      </span>
                      <span className="font-mono font-medium tabular-nums">
                        {expansionTarget.binding.pctUsed}% utilized
                      </span>
                    </div>
                    <p className="inline-flex flex-wrap items-center gap-1 text-muted-foreground">
                      <span>
                        Current usage: {compact(expansionTarget.binding.used)} /{" "}
                        {compact(expansionTarget.binding.limit)}
                        {expansionTarget.binding.key === "storageGb" ? " GB" : ""}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        (<ArrowUp className="h-3 w-3" aria-hidden="true" />
                        {expansionTarget.binding.growth}% / 30d)
                      </span>
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ent-proposed-limit" className="text-xs">
                      Proposed custom ceiling ({expansionTarget.binding.label})
                    </Label>
                    <Input
                      id="ent-proposed-limit"
                      type="number"
                      min={expansionTarget.binding.limit + 1}
                      value={proposedLimit}
                      onChange={(e) => setProposedLimit(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ent-notes" className="text-xs">
                      Commercial / contract addendum notes
                    </Label>
                    <Textarea
                      id="ent-notes"
                      rows={3}
                      value={expansionNotes}
                      onChange={(e) => setExpansionNotes(e.target.value)}
                      placeholder="Committed monthly minimum, dedicated broker cluster capacity, or renewal term…"
                    />
                  </div>
                </div>
                <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setExpansionTarget(null);
                      navigate("tenant-contracts");
                    }}
                  >
                    Open Contracts &amp; Quotas
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setExpansionTarget(null)}>
                      Cancel
                    </Button>
                    <Button size="sm" onClick={submitEnterpriseExpansion}>
                      Log Quota Proposal
                    </Button>
                  </div>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        {migrationTarget !== null && (
          <PlanMigrationDialog
            tenant={migrationTarget.tenant}
            plans={plans}
            initialTarget={migrationTarget.initialTarget}
            onOpenChange={(o) => !o && setMigrationTarget(null)}
          />
        )}

        <AlertDialog
          open={enforceTarget !== null}
          onOpenChange={(o) => !o && setEnforceTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Enforce hard cap on {enforceTarget?.tenant.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                {enforceTarget && (
                  <>
                    Throttles {enforceTarget.binding.label.toLowerCase()} strictly at{" "}
                    {compact(enforceTarget.binding.limit)}
                    {enforceTarget.binding.key === "storageGb" ? " GB" : ""} (
                    {enforceTarget.plan.name} plan ceiling). Requests exceeding this limit will be rejected until the tenant upgrades or the cap is lifted.
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={confirmEnforceCap}
              >
                Enforce hard cap
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Create / edit dialog                                                */
/* ------------------------------------------------------------------ */

function PlanDialog({
  plan,
  existingIds,
  open,
  onOpenChange,
  onSave,
}: {
  plan: Plan | null;
  existingIds: string[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (p: Plan, isNew: boolean) => void;
}) {
  const isNew = plan === null;
  const [draft, setDraft] = useState<Plan>(plan ?? DEFAULT_PLANS[0]);
  const [slugTouched, setSlugTouched] = useState(false);
  const [featuresText, setFeaturesText] = useState("");

  useEffect(() => {
    if (!open) return;
    if (plan) {
      setDraft({ ...plan, limits: { ...plan.limits }, features: [...plan.features] });
      setFeaturesText(plan.features.join("\n"));
      setSlugTouched(true);
    } else {
      const baseSlug = `tier-${Date.now().toString(36).slice(-4)}`;
      setDraft({
        id: baseSlug,
        name: "",
        tagline: "",
        priceMonthly: 2_900,
        trialDays: 14,
        limits: { traders: 10_000, apiCallsPerDay: 2_000_000, storageGb: 500, eventsPerDay: 200_000 },
        features: ["Custom SLA & support"],
      });
      setFeaturesText("Custom SLA & support");
      setSlugTouched(false);
    }
  }, [open, plan]);

  const patch = (p: Partial<Plan>) => setDraft((d) => ({ ...d, ...p }));
  const patchLimits = (p: Partial<PlanLimits>) =>
    setDraft((d) => ({ ...d, limits: { ...d.limits, ...p } }));

  const normalizedId = isNew ? slugifyPlanId(draft.id) : draft.id;
  const idTaken = isNew && normalizedId.length > 0 && existingIds.includes(normalizedId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "Create custom plan" : `Edit ${draft.name}`}</DialogTitle>
          <DialogDescription>
            Configure pricing, trial window, tagline, entitlement features, and usage ceilings. Existing tier price changes route through peer approval.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-name" className="text-xs">Name</Label>
              <Input
                id="plan-name"
                value={draft.name}
                placeholder="e.g. Institutional Pro"
                onChange={(e) => {
                  const name = e.target.value;
                  setDraft((d) => ({
                    ...d,
                    name,
                    id: isNew && !slugTouched ? slugifyPlanId(name) || d.id : d.id,
                  }));
                }}
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-slug" className="text-xs">Plan Slug ID</Label>
              <Input
                id="plan-slug"
                value={draft.id}
                disabled={!isNew}
                onChange={(e) => {
                  setSlugTouched(true);
                  patch({ id: slugifyPlanId(e.target.value) });
                }}
                className="h-9 font-mono text-xs"
              />
              {idTaken ? (
                <p className="text-[11px] text-destructive">Slug already exists. Pick a unique ID.</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-tagline" className="text-xs">Tagline</Label>
            <Input
              id="plan-tagline"
              value={draft.tagline}
              placeholder="Short summary shown on the tier card"
              onChange={(e) => patch({ tagline: e.target.value })}
              className="h-9"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-price" className="text-xs">Price / month (USD)</Label>
              <Input
                id="plan-price"
                type="number"
                min={0}
                value={draft.priceMonthly}
                onChange={(e) => patch({ priceMonthly: Math.max(0, Number(e.target.value) || 0) })}
                className="h-9 font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-trial" className="text-xs">Trial days (0 disables trial)</Label>
              <Input
                id="plan-trial"
                type="number"
                min={0}
                max={90}
                value={draft.trialDays}
                onChange={(e) =>
                  patch({ trialDays: Math.min(90, Math.max(0, Number(e.target.value) || 0)) })
                }
                className="h-9 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-features" className="text-xs">Features (one per line)</Label>
            <Textarea
              id="plan-features"
              rows={4}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder={"Dedicated CSM\nPriority API rate limits\nCustom data residency"}
              className="text-xs"
            />
          </div>

          <Separator />
          <div>
            <Label className="mb-2 block text-xs">Entitlement Limits</Label>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["traders", "Traders"],
                  ["apiCallsPerDay", "API calls / day"],
                  ["storageGb", "Storage (GB)"],
                  ["eventsPerDay", "Events / day"],
                ] as Array<[keyof PlanLimits, string]>
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`limit-${key}`} className="text-[11px] text-muted-foreground">
                    {label}
                  </Label>
                  <Input
                    id={`limit-${key}`}
                    type="number"
                    min={0}
                    value={draft.limits[key]}
                    onChange={(e) =>
                      patchLimits({
                        [key]: Math.max(0, Number(e.target.value) || 0),
                      } as Partial<PlanLimits>)
                    }
                    className="h-9 font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="gap-1">
            <X className="h-4 w-4" /> Cancel
          </Button>
          <Button
            onClick={() => {
              if (!draft.name.trim()) {
                toast({ title: "Name required", variant: "destructive" });
                return;
              }
              if (isNew && (!normalizedId || idTaken)) {
                toast({
                  title: "Unique slug required",
                  description: "Provide a unique lowercase slug identifier.",
                  variant: "destructive",
                });
                return;
              }
              const features = featuresText
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean);
              onSave(
                {
                  ...draft,
                  id: normalizedId,
                  name: draft.name.trim(),
                  tagline: draft.tagline.trim() || "Custom SaaS plan tier.",
                  features: features.length > 0 ? features : ["Standard platform access"],
                },
                isNew,
              );
            }}
            className="gap-1.5"
          >
            <Sparkles className="h-4 w-4" /> {isNew ? "Create plan" : "Save plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
