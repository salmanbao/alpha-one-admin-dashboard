"use client";

/**
 * Plans & Subscription Management — audit #3 fix #1 (CRITICAL).
 *
 * The monetization control panel the platform was missing: CRUD for the
 * platform's own pricing tiers (Starter → Enterprise), with per-plan
 * features, limits (traders, API calls, storage, events), pricing,
 * trial configuration, tenant↔plan assignment, usage-vs-limit meters,
 * and upgrade/downgrade paths. The catalog itself lives in
 * plan-catalog-store (persisted, shared with the Plan Transition
 * workflow); tenant rows read tenant-store reactively, so a migration
 * confirmed here re-renders MRR, badges and meters without a reload.
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@pfaas/ui";
import { formatCurrency } from "@/components/platform/status";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { applyDueScheduledPlans, updateTenant, useTenants } from "@/lib/platform/tenant-store";
import {
  DEFAULT_PLANS,
  usePlans,
  updatePlan,
  type Plan,
  type PlanId,
  type PlanLimits,
} from "@/lib/platform/plan-catalog-store";
import { toast } from "@/hooks/use-toast";
import { computeProration, nextBillingCycleStart } from "@/lib/platform/proration";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import type { TenantContext } from "@/lib/platform/types";
import { usageGrowth30d, daysToLimit } from "@/lib/platform/usage-forecast";
import {
  UsageNoticeDialog,
  type UsageNoticePrefill,
} from "@/modules/super-admin/usage-notice-dialog";
import {
  CreditCard,
  DollarSign,
  Users,
  Sparkles,
  Pencil,
  Plus,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  Check,
  X,
  FlaskConical,
  AlertTriangle,
  ShieldCheck,
  TrendingUp,
  Bell,
  BellRing,
  Lock,
  Send,
  ArrowRightLeft,
} from "lucide-react";

const PLAN_TONE: Record<PlanId, string> = {
  starter: "#6b6358",
  growth: "#0f766e",
  scale: "#b45309",
  enterprise: "#7c3aed",
};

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

const pct = (used: number, limit: number) => Math.min(100, Math.round((used / limit) * 100));

const usageTone = (p: number) => (p >= 100 ? "bg-destructive" : p >= 80 ? "bg-amber-500" : "bg-emerald-500");

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function PlansPage() {
  const { navigate } = usePlatform();
  // R3-04: catalog + tenants are store-backed, so a migration confirmed
  // from this page updates MRR/badges/meters live (no reload).
  const plans = usePlans();
  const [editing, setEditing] = useState<Plan | null>(null);
  const [creating, setCreating] = useState(false);

  // Apply any scheduled plan transitions whose effective time has passed.
  useEffect(() => {
    const applied = applyDueScheduledPlans();
    if (applied.length > 0) {
      toast({
        title: "Scheduled plan change applied",
        description: applied
          .map((t) => `${t.name} → ${plans.find((p) => p.id === t.plan)?.name ?? t.plan}`)
          .join(", "),
      });
    }
    // plans is read once on mount — a due schedule applies before edits matter.
  }, []);

  // Tenants on file (exclude the internal platform pseudo-tenant).
  const tenantRows = useTenants().filter((t) => t.id !== "platform");

  const mrr = tenantRows.reduce((s, t) => s + (plans.find((p) => p.id === t.plan)?.priceMonthly ?? 0), 0);
  const trialCount = plans.filter((p) => p.trialDays > 0).length;
  const tenantsOnScalePlus = tenantRows.filter((t) => t.plan === "scale" || t.plan === "enterprise").length;

  const savePlan = (plan: Plan) => {
    updatePlan(plan); // R3-04: persisted catalog (was session-only useState)
    setEditing(null);
    setCreating(false);
    toast({ title: "Plan saved", description: `${plan.name} — ${formatCurrency(plan.priceMonthly)}/mo, ${plan.trialDays}-day trial.` });
  };

  return (
    <Page>
      <PageHeader
        title="Plans & Subscriptions"
        description="Pricing tiers, feature entitlements, limits, and tenant plan assignment."
        icon={CreditCard}
        actions={
          <div className="flex gap-2">
            {/* Dedicated upgrade/downgrade workflow (findings #2 & #4) */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("plan-transition")}
              className="gap-1.5"
            >
              <ArrowRightLeft className="h-4 w-4" /> Plan transition
            </Button>
            <Button size="sm" onClick={() => setCreating(true)} className="gap-1.5">
              <Plus className="h-4 w-4" /> New plan
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Plan MRR" value={formatCurrency(mrr)} icon={DollarSign} tone="positive" />
          <MetricCard label="Active plans" value={plans.length} icon={CreditCard} />
          <MetricCard label="Trials enabled" value={trialCount} icon={FlaskConical} />
          <MetricCard label="Tenants on Scale+" value={tenantsOnScalePlus} icon={Users} />
        </div>

        {/* Overage monitoring — audit #4 fix #4 (MEDIUM): proactive limit watch */}
        <OverageMonitoringPanel tenantRows={tenantRows} plans={plans} />

        {/* Plan cards — pricing, trial, limits, feature list */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const tenantsOnPlan = tenantRows.filter((t) => t.plan === plan.id);
            const traderTotal = tenantsOnPlan.reduce((s, t) => s + getTenantTraders(t.id).length, 0);
            return (
              <Card key={plan.id} className="relative flex flex-col gap-3 p-4">
                <span
                  className="absolute inset-x-0 top-0 h-1 rounded-t-lg"
                  style={{ background: PLAN_TONE[plan.id] }}
                  aria-hidden
                />
                <div className="flex items-start justify-between gap-2 pt-2">
                  <div>
                    <p className="font-semibold" style={{ color: PLAN_TONE[plan.id] }}>
                      {plan.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{plan.tagline}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0"
                    aria-label={`Edit ${plan.name} plan`}
                    onClick={() => setEditing(plan)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="font-headline text-2xl font-bold tabular-nums">
                    {formatCurrency(plan.priceMonthly)}
                  </span>
                  <span className="text-xs text-muted-foreground">/mo</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {plan.trialDays > 0 ? `${plan.trialDays}-day trial` : "No trial"}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    ≤{compact(plan.limits.traders)} traders
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {tenantsOnPlan.length} tenant{tenantsOnPlan.length === 1 ? "" : "s"}
                  </Badge>
                </div>
                <Separator />
                <ul className="space-y-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Check className="mt-0.5 h-3 w-3 shrink-0" style={{ color: PLAN_TONE[plan.id] }} />
                      {f}
                    </li>
                  ))}
                </ul>
                {tenantsOnPlan.length > 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    {compact(traderTotal)} {traderTypeLabel(traderTotal)} across {tenantsOnPlan.length} tenant
                    {tenantsOnPlan.length === 1 ? "" : "s"}
                  </p>
                ) : (
                  <p className="text-[11px] italic text-muted-foreground/70">No tenants on this plan yet</p>
                )}
              </Card>
            );
          })}
        </div>

        {/* Tenant ↔ plan assignment + usage vs limits */}
        <Card>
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
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{t.name}</span>
                      <Badge
                        variant="outline"
                        className="text-[10px] capitalize"
                        style={{ borderColor: PLAN_TONE[t.plan], color: PLAN_TONE[t.plan] }}
                      >
                        {plan.name}
                      </Badge>
                      {scheduled ? (
                        <Badge variant="secondary" className="text-[10px]" title={`Scheduled for ${new Date(scheduled.scheduledFor).toLocaleDateString()}`}>
                          → {plans.find((p) => p.id === scheduled.plan)?.name ?? scheduled.plan}{" "}
                          scheduled
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {formatCurrency(plan.priceMonthly)}/mo
                        {plan.trialDays > 0 ? ` · ${plan.trialDays}-day trial` : ""}
                      </span>
                    </div>
                    <PlanChangeButtons tenant={t} plans={plans} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {meters.map((m) => {
                      const p = pct(m.used, m.limit);
                      return (
                        <div key={m.label} className="space-y-1">
                          <div className="flex items-baseline justify-between text-[11px]">
                            <span className="text-muted-foreground">{m.label}</span>
                            <span className="tabular-nums font-medium">
                              {compact(m.used)} / {compact(m.limit)}
                            </span>
                          </div>
                          <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                            <span
                              className={`absolute inset-y-0 start-0 rounded-full ${usageTone(p)}`}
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
        <Card>
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">Plan comparison</span>
            <p className="text-xs text-muted-foreground">
              Limits and pricing across all tiers. Tenants are billed monthly; upgrade/downgrade takes effect at the next billing cycle.
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pe-4 font-medium">Plan</th>
                    <th className="py-2 px-4 font-medium">Price /mo</th>
                    <th className="py-2 px-4 font-medium">Trial</th>
                    <th className="py-2 px-4 font-medium">Traders</th>
                    <th className="py-2 px-4 font-medium">API calls/day</th>
                    <th className="py-2 px-4 font-medium">Storage</th>
                    <th className="py-2 ps-4 font-medium">Events/day</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {plans.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/40">
                      <td className="py-2 pe-4">
                        <span className="font-medium" style={{ color: PLAN_TONE[p.id] }}>
                          {p.name}
                        </span>
                      </td>
                      <td className="py-2 px-4 tabular-nums">{formatCurrency(p.priceMonthly)}</td>
                      <td className="py-2 px-4">{p.trialDays > 0 ? `${p.trialDays} days` : "—"}</td>
                      <td className="py-2 px-4 tabular-nums">{compact(p.limits.traders)}</td>
                      <td className="py-2 px-4 tabular-nums">{compact(p.limits.apiCallsPerDay)}</td>
                      <td className="py-2 px-4 tabular-nums">{compact(p.limits.storageGb)} GB</td>
                      <td className="py-2 ps-4 tabular-nums">{compact(p.limits.eventsPerDay)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <PlanDialog
          plan={creating ? null : editing}
          open={creating || editing !== null}
          onOpenChange={(o) => {
            if (!o) {
              setEditing(null);
              setCreating(false);
            }
          }}
          onSave={savePlan}
        />
      </PageContent>
    </Page>
  );
}

function traderTypeLabel(n: number) {
  return Math.abs(n) === 1 ? "trader" : "traders";
}

/* Upgrade/downgrade buttons per tenant → guided migration dialog. */
function PlanChangeButtons({ tenant, plans }: { tenant: TenantContext; plans: Plan[] }) {
  const { navigate } = usePlatform();
  const order: PlanId[] = ["starter", "growth", "scale", "enterprise"];
  const idx = order.indexOf(tenant.plan);
  const [target, setTarget] = useState<PlanId | null>(null);
  return (
    <div className="flex gap-1">
      {idx > 0 ? (
        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setTarget(order[idx - 1])}>
          <ArrowDown className="h-3 w-3" /> Downgrade
        </Button>
      ) : null}
      {idx < order.length - 1 ? (
        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setTarget(order[idx + 1])}>
          <ArrowUp className="h-3 w-3" /> Upgrade
        </Button>
      ) : null}
      {/* Full transition workflow (findings #2 & #4) — same tenant pre-seeded */}
      <Button
        size="sm"
        variant="ghost"
        className="h-7 gap-1 text-xs"
        onClick={() => navigate("plan-transition", { tenant: tenant.id })}
        title="Open the full plan transition workflow for this tenant"
      >
        <ArrowRightLeft className="h-3 w-3" /> Workflow
      </Button>
      {target !== null && (
        <PlanMigrationDialog
          tenant={tenant}
          plans={plans}
          initialTarget={target}
          onOpenChange={(o) => !o && setTarget(null)}
        />
      )}
    </div>
  );
}

/**
 * Guided tenant migration workflow — audit X #6 (MEDIUM).
 *
 * Replaces the toast-only upgrade/downgrade buttons with the full
 * four-step workflow the finding asked for:
 *   1. plan selection — every tier, current one marked and locked;
 *   2. limit validation — the tenant's live usage is checked against
 *      the target plan's ceilings; over-limit downgrades are blocked
 *      with the offending metric named (the "data migration preview");
 *   3. feature delta — what the tenant gains and loses, filtered of
 *      the "Everything in …" bundle lines;
 *   4. effective date — immediately (prorated) or next billing cycle.
 * Confirming WRITES the tenant store via `updateTenant` (R3-04 — the
 * immediate branch moves `plan`; the cycle branch persists a
 * `scheduledPlan` record), then toasts + records the
 * `console.plan_migration_*` audit entry.
 */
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
  // Required acknowledgment (audit #1/#9) — the operator must tick the
  // summary of what the change does before Confirm unlocks.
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

  // Proration calculation (audit #1/#9) — deterministic fixture: the
  // tenant's billing cycle is day 12 of 30, so 18 days remain. An
  // immediate migration credits unused time on the current plan and
  // charges the target plan for the remaining days; the net is what the
  // tenant sees on the next invoice.
  const prorationInput = {
    fromPrice: currentPlan?.priceMonthly ?? 0,
    toPrice: targetPlan?.priceMonthly ?? 0,
    anchorIso: tenant.billingCycleAnchor,
    cycle: tenant.billingCycle,
  };
  const { creditUnused, chargeRemaining, netProration, cycleDay, daysRemaining, cycleDays } = computeProration(prorationInput);

  const canMigrate =
    Boolean(targetPlan) && !isCurrent && violations.length === 0 && acknowledged;

  const confirm = () => {
    if (!canMigrate || !targetPlan) return;
    // R3-04: the guided workflow now WRITES the tenant store — it used to
    // toast + audit only, so the migration never happened. Immediate →
    // plan moves now (clearing any earlier schedule); next cycle → the
    // change is persisted as a scheduled record the store applies when
    // its effective time passes.
    if (effective === "immediate") {
      updateTenant(tenant.id, { plan: targetPlan.id, scheduledPlan: undefined });
    } else {
      const nextCycle = nextBillingCycleStart(
        tenant.billingCycleAnchor ?? tenant.createdAt,
        tenant.billingCycle ?? "monthly",
      );
      updateTenant(tenant.id, {
        scheduledPlan: {
          plan: targetPlan.id,
          scheduledFor: nextCycle,
        },
      });
    }
    toast({
      title: effective === "immediate" ? "Migration started" : "Plan change scheduled",
      description: `${tenant.name}: ${tenant.plan} → ${targetPlan.id} ${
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
      detail: `${tenant.name}: ${tenant.plan} → ${targetPlan.id} (effective ${
        effective === "immediate"
          ? `immediately, proration ${netProration >= 0 ? "+" : "−"}${formatCurrency(Math.abs(netProration))}`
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
            Guided workflow — pick the target plan, validate today&apos;s usage against its
            limits, review the feature delta, and choose when it takes effect.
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
                    className={`rounded-md border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/60"
                    } ${current ? "opacity-60" : ""}`}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className="font-medium" style={{ color: PLAN_TONE[p.id] }}>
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
                    className={`rounded-md border p-2 text-xs ${
                      over
                        ? "border-red-500/40 bg-red-50/60 dark:bg-red-950/20"
                        : near
                          ? "border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20"
                          : "border-border"
                    }`}
                  >
                    <span className="block text-muted-foreground">{c.label}</span>
                    <span className="tabular-nums font-medium">
                      {compact(c.used)} / {compact(c.limit)}
                    </span>
                    {over ? (
                      <span className="mt-0.5 block font-medium text-red-700 dark:text-red-400">
                        Exceeds target limit
                      </span>
                    ) : near ? (
                      <span className="mt-0.5 block text-amber-700 dark:text-amber-400">
                        ≥80% of target limit
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {violations.length > 0 && (
              <p
                role="alert"
                className="rounded-md border border-red-500/40 bg-red-50/60 p-2 text-xs font-medium text-red-700 dark:bg-red-950/20 dark:text-red-400"
              >
                Migration blocked — {violations
                  .map((v) => `${compact(v.used)} ${v.label.toLowerCase()} exceed the ${targetPlan?.name} limit of ${compact(v.limit)}`)
                  .join("; ")}. Free capacity or upgrade instead.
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
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" aria-hidden="true" />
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
                        <X className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" aria-hidden="true" />
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {priceDelta !== 0 && currentPlan && targetPlan && (
              <p className="text-xs text-muted-foreground">
                Price change:{" "}
                <span className="font-medium text-foreground">
                  {priceDelta > 0 ? "+" : ""}
                  {formatCurrency(priceDelta)}/mo
                </span>{" "}
                ({currentPlan.name} {formatCurrency(currentPlan.priceMonthly)} →{" "}
                {targetPlan.name} {formatCurrency(targetPlan.priceMonthly)})
              </p>
            )}
          </div>

          {/* 4. Effective date + proration calculation + acknowledgment */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              4 · Effective date & proration
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={effective === "immediate"}
                onClick={() => setEffective("immediate")}
                className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  effective === "immediate"
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted/60"
                }`}
              >
                Immediately (prorated)
              </button>
              <button
                type="button"
                aria-pressed={effective === "cycle"}
                onClick={() => setEffective("cycle")}
                className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  effective === "cycle"
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted/60"
                }`}
              >
                Next billing cycle
              </button>
            </div>

            {/* Proration calculation (audit #1/#9) — what the change costs today */}
            {effective === "immediate" && currentPlan && targetPlan && !isCurrent && (
              <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                <p className="mb-1.5 font-medium text-muted-foreground">
                  Proration — {daysRemaining} of {cycleDays} days remaining in the current cycle
                  (day {cycleDay})
                </p>
                <dl className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      Unused time on {currentPlan.name} (credited)
                    </dt>
                    <dd className="tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      −{formatCurrency(creditUnused)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {targetPlan.name} for {daysRemaining} days (charged)
                    </dt>
                    <dd className="tabular-nums font-medium">
                      +{formatCurrency(chargeRemaining)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-border pt-1">
                    <dt className="font-medium">
                      Net {netProration >= 0 ? "charge" : "credit"} on next invoice
                    </dt>
                    <dd
                      className={`tabular-nums font-semibold ${
                        netProration >= 0
                          ? "text-foreground"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {formatCurrency(Math.abs(netProration))}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
            {effective === "cycle" && (
              <p className="text-xs text-muted-foreground">
                No proration — the current plan runs to the end of its cycle, then the new plan&apos;s
                full price applies.
              </p>
            )}

            {/* Required acknowledgment (audit #1) — explicit confirmation before applying */}
            <label className="flex items-start gap-2 rounded-md border border-border p-2.5 text-xs cursor-pointer">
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
/* Overage monitoring — audit #4 fix #4 (MEDIUM) + finding #1 (HIGH)    */
/*                                                                     */
/* The usage meters below are reactive (current state only). This      */
/* panel is proactive: it projects each tenant's usage trend against   */
/* their plan ceilings, flags tenants that are over-limit, ≥80%, or    */
/* projected to hit a limit within 90 days, and offers three quick     */
/* actions per flagged tenant — upgrade to the smallest tier that      */
/* clears the binding metric, enforce the cap (throttle at the plan    */
/* ceiling), or arm 80%/95% usage-alert notifications so overages are  */
/* caught before they impact service.                                  */
/* ------------------------------------------------------------------ */

/** Plan tier order for upgrade suggestions. */
const PLAN_ORDER: PlanId[] = ["starter", "growth", "scale", "enterprise"];

const METRIC_LABELS: Array<{ key: keyof PlanLimits; label: string }> = [
  { key: "traders", label: "Traders" },
  { key: "apiCallsPerDay", label: "API calls/day" },
  { key: "storageGb", label: "Storage" },
  { key: "eventsPerDay", label: "Events/day" },
];

/** Forecast math now lives in lib/platform/usage-forecast.ts (finding #4)
 *  so this panel and the Tenant Usage & Overage dashboard project the
 *  same trend from the same formulas. */

interface OverageMetric {
  key: keyof PlanLimits;
  label: string;
  used: number;
  limit: number;
  pctUsed: number; // uncapped — can exceed 100 when over the ceiling
  growth: number;
  days: number;
}

interface TenantOverage {
  tenant: TenantContext;
  plan: Plan;
  status: "critical" | "approaching";
  binding: OverageMetric; // the metric closest to its ceiling
  upgrade: { plan: Plan; headroomPct: number } | null; // smallest tier that clears it
}

const CAPS_STORAGE_KEY = "pfaas:platform-admin:enforced-caps";

function OverageMonitoringPanel({
  tenantRows,
  plans,
}: {
  tenantRows: TenantContext[];
  plans: Plan[];
}) {
  const { navigate, user } = usePlatform();
  const [alertsArmed, setAlertsArmed] = useState<Record<string, boolean>>({});
  const [enforcedCaps, setEnforcedCaps] = useState<Record<string, { metric: string; limit: string }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(CAPS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, { metric: string; limit: string }>) : {};
    } catch {
      return {};
    }
  });
  const [migrationTarget, setMigrationTarget] = useState<{ tenant: TenantContext; initialTarget: PlanId } | null>(null);
  const [enforceTarget, setEnforceTarget] = useState<TenantOverage | null>(null);
  // finding #4 — tenant-facing notice (mounted fresh per open)
  const [notice, setNotice] = useState<UsageNoticePrefill | null>(null);
  // Enterprise bespoke quota expansion dialog
  const [expansionTarget, setExpansionTarget] = useState<TenantOverage | null>(null);
  const [proposedLimit, setProposedLimit] = useState<string>("");
  const [expansionNotes, setExpansionNotes] = useState<string>("");

  const openEnterpriseExpansion = (f: TenantOverage) => {
    setExpansionTarget(f);
    setProposedLimit(String(Math.ceil(Math.max(f.binding.used, f.binding.limit) * 1.5)));
    setExpansionNotes("");
  };

  const submitEnterpriseExpansion = () => {
    if (!expansionTarget) return;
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
      severity: "info",
      detail: `${expansionTarget.tenant.name} ${expansionTarget.binding.label}: ${compact(expansionTarget.binding.limit)}${unit} → ${compact(numericLimit)}${unit}${expansionNotes.trim() ? ` · ${expansionNotes.trim()}` : ""}`,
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

    for (const t of tenantRows) {
      const plan = plans.find((p) => p.id === t.plan);
      if (!plan) continue;
      const usage = tenantUsage(t.id);
      const metrics: OverageMetric[] = METRIC_LABELS.map(({ key, label }) => {
        const used = usage[key];
        const limit = plan.limits[key];
        const growth = usageGrowth30d(t.id, key);
        return {
          key,
          label,
          used,
          limit,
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

      // Binding metric: worst current overage, else the soonest projected limit.
      const binding =
        overNow.sort((a, b) => b.pctUsed - a.pctUsed)[0] ??
        approaching.sort((a, b) => a.days - b.days)[0];

      // Smallest upgrade tier that gives the binding metric ≥2× headroom.
      const curIdx = PLAN_ORDER.indexOf(t.plan);
      let upgrade: TenantOverage["upgrade"] = null;
      for (let i = curIdx + 1; i < PLAN_ORDER.length && !upgrade; i++) {
        const candidate = plans.find((p) => p.id === PLAN_ORDER[i]);
        if (!candidate) continue;
        const headroomPct = Math.round((candidate.limits[binding.key] / binding.used) * 100) - 100;
        if (headroomPct >= 100) upgrade = { plan: candidate, headroomPct };
      }

      flagged.push({
        tenant: t,
        plan,
        status: overNow.length > 0 ? "critical" : "approaching",
        binding,
        upgrade,
      });
      upsellMrr += plan.priceMonthly;
    }

    flagged.sort((a, b) => (a.status === b.status ? 0 : a.status === "critical" ? -1 : 1));
    return { flagged, healthy, upsellMrr };
  }, [tenantRows, plans]);

  const toggleAlerts = (tenant: TenantContext) => {
    setAlertsArmed((prev) => {
      const next = !prev[tenant.name];
      recordAudit({
        actor: user?.name ?? "Console operator",
        action: next ? "plans.usage_alerts_armed" : "plans.usage_alerts_muted",
        target: tenant.id,
        tenantId: tenant.id,
        severity: "info",
        detail: `${tenant.name}: usage alerts ${next ? "armed (80%/95%)" : "muted"}`,
      });
      toast({
        title: next ? "Usage alerts armed" : "Usage alerts muted",
        description: next
          ? `${tenant.name} will be notified at 80% and 95% of each plan limit.`
          : `No more limit notifications for ${tenant.name}.`,
      });
      return { ...prev, [tenant.name]: next };
    });
  };

  /** Enforcement path (finding #1): cap the binding metric via confirmation + persistence. */
  const confirmEnforceCap = () => {
    if (!enforceTarget) return;
    const { tenant, binding } = enforceTarget;
    const limitLabel = `${compact(binding.limit)}${binding.key === "storageGb" ? " GB" : ""}`;
    const next = { ...enforcedCaps, [tenant.id]: { metric: binding.label, limit: limitLabel } };
    setEnforcedCaps(next);
    try {
      window.localStorage.setItem(CAPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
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

  /**
   * finding #4 (HIGH) — tenant-facing notification tool: pre-filled
   * overage notice carrying utilization, forecast, and the upgrade
   * recommendation, editable before sending.
   */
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

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Plan overage monitoring</span>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                criticalCount > 0 ? "bg-destructive/10 text-destructive" : "text-muted-foreground"
              }`}
            >
              <AlertTriangle className="h-3 w-3" /> {criticalCount} over limit
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                approachingCount > 0 ? "bg-amber-500/10 text-amber-600" : "text-muted-foreground"
              }`}
            >
              <TrendingUp className="h-3 w-3" /> {approachingCount} approaching
            </span>
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-muted-foreground">
              <ShieldCheck className="h-3 w-3" /> {healthy.length} healthy
            </span>
            {upsellMrr > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                {formatCurrency(upsellMrr)}/mo upsell pipeline
              </span>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Usage trends projected against plan ceilings — tenants are flagged at ≥80% utilization or
          when a limit is forecast within 90 days, so overages are addressed before they impact service.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {flagged.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            All tenants are comfortably within their plan limits — no upgrades or alerts needed right now.
          </div>
        ) : (
          flagged.map((f) => {
            const b = f.binding;
            const isCritical = f.status === "critical";
            const armed = !!alertsArmed[f.tenant.name];
            const barPct = Math.min(100, b.pctUsed);
            return (
              <div
                key={f.tenant.id}
                className={`rounded-lg border p-3 ${
                  isCritical ? "border-destructive/40 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {isCritical ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-label="Over limit" />
                    ) : (
                      <TrendingUp className="h-4 w-4 shrink-0 text-amber-600" aria-label="Approaching limit" />
                    )}
                    <span className="text-sm font-medium">{f.tenant.name}</span>
                    <Badge
                      variant="outline"
                      className="text-[10px] capitalize"
                      style={{ borderColor: PLAN_TONE[f.tenant.plan], color: PLAN_TONE[f.tenant.plan] }}
                    >
                      {f.plan.name}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        isCritical ? "border-destructive/50 text-destructive" : "border-amber-500/50 text-amber-600"
                      }`}
                    >
                      {isCritical ? "Over limit" : "Approaching"}
                    </Badge>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {enforcedCaps[f.tenant.id] && (
                      <Badge variant="destructive" className="text-[10px]">
                        Hard-capped ({enforcedCaps[f.tenant.id].limit})
                      </Badge>
                    )}
                    {f.upgrade ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => setMigrationTarget({ tenant: f.tenant, initialTarget: f.upgrade!.plan.id })}
                      >
                        <ArrowUpRight className="h-3 w-3" /> Upgrade to {f.upgrade.plan.name}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => openEnterpriseExpansion(f)}
                      >
                        <ArrowUpRight className="h-3 w-3" /> Expand Enterprise Quota
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(enforcedCaps[f.tenant.id])}
                      className="h-7 gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setEnforceTarget(f)}
                    >
                      <Lock className="h-3 w-3" /> {enforcedCaps[f.tenant.id] ? "Cap enforced" : "Enforce cap"}
                    </Button>
                    <Button
                      size="sm"
                      variant={armed ? "default" : "outline"}
                      className="h-7 gap-1 text-xs"
                      aria-pressed={armed}
                      onClick={() => toggleAlerts(f.tenant)}
                    >
                      {armed ? <BellRing className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                      {armed ? "Alerts armed" : "Arm alerts"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      title="Send this tenant a pre-filled notice with utilization, forecast, and the upgrade recommendation"
                      onClick={() => notifyTenant(f)}
                    >
                      <Send className="h-3 w-3" /> Notify tenant
                    </Button>
                  </div>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="flex items-baseline justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      {b.label}: {compact(b.used)} / {compact(b.limit)}
                      {b.key === "storageGb" ? " GB" : ""}
                    </span>
                    <span className={`tabular-nums font-medium ${isCritical ? "text-destructive" : "text-amber-600"}`}>
                      {b.pctUsed}%
                    </span>
                  </div>
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className={`absolute inset-y-0 start-0 rounded-full ${usageTone(b.pctUsed)}`}
                      style={{ width: `${barPct}%` }}
                      role="progressbar"
                      aria-valuenow={b.pctUsed}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${b.label}: ${b.pctUsed}% of ${f.plan.name} plan limit`}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    ↑ {b.growth}% per 30d ·{" "}
                    {b.days === 0
                      ? "over the ceiling now"
                      : Number.isFinite(b.days)
                        ? `limit forecast in ~${b.days} days`
                        : "no limit in sight at current trend"}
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
                      <>already on the top tier — negotiate bespoke {b.label.toLowerCase()} limits with sales.{" "}</>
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
          <UsageNoticeDialog prefill={notice} onClose={() => setNotice(null)} />
        ) : null}
        <Dialog open={expansionTarget !== null} onOpenChange={(open) => { if (!open) setExpansionTarget(null); }}>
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
                  <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">{expansionTarget.binding.label}</span>
                      <span className="tabular-nums font-medium">{expansionTarget.binding.pctUsed}% utilized</span>
                    </div>
                    <p className="text-muted-foreground">
                      Current usage: {compact(expansionTarget.binding.used)} / {compact(expansionTarget.binding.limit)}
                      {expansionTarget.binding.key === "storageGb" ? " GB" : ""} (↑ {expansionTarget.binding.growth}% / 30d)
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
                    <Label htmlFor="ent-notes" className="text-xs">Commercial / contract addendum notes</Label>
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
                    <Button variant="outline" size="sm" onClick={() => setExpansionTarget(null)}>Cancel</Button>
                    <Button size="sm" onClick={submitEnterpriseExpansion}>Log Quota Proposal</Button>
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

        <AlertDialog open={enforceTarget !== null} onOpenChange={(o) => !o && setEnforceTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Enforce hard cap on {enforceTarget?.tenant.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                {enforceTarget && (
                  <>
                    Throttles {enforceTarget.binding.label.toLowerCase()} strictly at{" "}
                    {compact(enforceTarget.binding.limit)}
                    {enforceTarget.binding.key === "storageGb" ? " GB" : ""} ({enforceTarget.plan.name} plan ceiling).
                    Requests exceeding this limit will be rejected until the tenant upgrades.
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
  open,
  onOpenChange,
  onSave,
}: {
  plan: Plan | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (p: Plan) => void;
}) {
  const isNew = plan === null;
  const [draft, setDraft] = useState<Plan>(plan ?? DEFAULT_PLANS[0]);
  const [lastPlan, setLastPlan] = useState<Plan | null>(plan);

  // Re-seed the draft when the target plan changes (edit vs create).
  if (open && plan !== lastPlan) {
    setLastPlan(plan);
    setDraft(plan ?? { ...DEFAULT_PLANS[0], id: "starter", name: "New Plan" });
  }

  const patch = (p: Partial<Plan>) => setDraft((d) => ({ ...d, ...p }));
  const patchLimits = (p: Partial<PlanLimits>) =>
    setDraft((d) => ({ ...d, limits: { ...d.limits, ...p } }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Create plan" : `Edit ${draft.name}`}</DialogTitle>
          <DialogDescription>
            Pricing, trial window, and entitlement ceilings. Changes apply to new billing cycles.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Name</Label>
              <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Price / month (USD)</Label>
              <Input
                type="number"
                min={0}
                value={draft.priceMonthly}
                onChange={(e) => patch({ priceMonthly: Math.max(0, Number(e.target.value) || 0) })}
                className="h-9"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Trial days (0 disables the trial)</Label>
            <Input
              type="number"
              min={0}
              max={90}
              value={draft.trialDays}
              onChange={(e) => patch({ trialDays: Math.min(90, Math.max(0, Number(e.target.value) || 0)) })}
              className="h-9"
            />
          </div>
          <Separator />
          <div>
            <Label className="mb-2 block text-xs">Limits</Label>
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
                  <Label className="text-[11px] text-muted-foreground">{label}</Label>
                  <Input
                    type="number"
                    min={0}
                    value={draft.limits[key]}
                    onChange={(e) => patchLimits({ [key]: Math.max(0, Number(e.target.value) || 0) } as Partial<PlanLimits>)}
                    className="h-9"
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
              onSave(draft);
            }}
            className="gap-1.5"
          >
            <Sparkles className="h-4 w-4" /> Save plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
