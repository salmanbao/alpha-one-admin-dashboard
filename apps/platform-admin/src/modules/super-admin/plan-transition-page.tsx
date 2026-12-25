"use client";

/**
 * Plan Transition Workflow — Terra Operations Control Plane.
 *
 * Guided upgrade/downgrade workflow with usage ceiling validation,
 * mid-cycle proration & add-on simulator, tenant-facing preview,
 * scheduled-change cancellation, invoice creation on immediate applies,
 * and two-operator approval routing for Enterprise/high-value transitions.
 */

import { useEffect, useMemo, useState } from "react";
import {
  computeProration,
  nextBillingCycleStart,
  simulateMidCyclePlanTransition,
} from "@/lib/platform/proration";
import { usePlatform } from "@/lib/platform/platform-context";
import { applyDueScheduledPlans, updateTenant, useTenants } from "@/lib/platform/tenant-store";
import { type PlanId, usePlans } from "@/lib/platform/plan-catalog-store";
import { createInvoice, type InvoiceLine } from "@/lib/platform/invoice-store";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { formatCurrency, formatCompact } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Bell,
  Calculator,
  Calendar,
  Check,
  Clock,
  CreditCard,
  DollarSign,
  Eye,
  Layers,
  Lock,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

function getPlanStyle(planId: PlanId): { text: string; badge: string } {
  switch (planId) {
    case "starter":
      return {
        text: "text-stone-700 dark:text-stone-300",
        badge: "border-stone-500/40 text-stone-700 dark:border-stone-400/40 dark:text-stone-300",
      };
    case "growth":
      return {
        text: "text-teal-700 dark:text-teal-400",
        badge: "border-teal-600/40 text-teal-700 dark:border-teal-400/40 dark:text-teal-400",
      };
    case "scale":
      return {
        text: "text-amber-700 dark:text-amber-400",
        badge: "border-amber-600/40 text-amber-700 dark:border-amber-400/40 dark:text-amber-400",
      };
    case "enterprise":
      return {
        text: "text-violet-700 dark:text-violet-400",
        badge: "border-violet-600/40 text-violet-700 dark:border-violet-400/40 dark:text-violet-400",
      };
    default:
      return {
        text: "text-primary",
        badge: "border-primary/40 text-primary",
      };
  }
}

function tenantUsage(tenantId: string) {
  const seed = tenantId.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  return {
    traders: 200 + (seed % 900),
    apiCallsPerDay: 40_000 + (seed % 800_000),
    storageGb: 12 + (seed % 200),
    eventsPerDay: 3_000 + (seed % 90_000),
  };
}

const pct = (used: number, limit: number) =>
  limit <= 0 ? 100 : Math.min(100, Math.round((used / limit) * 100));

const NOTIFICATION_TEMPLATES = [
  {
    id: "upgrade-notice",
    label: "Plan upgrade — tenant notice",
    note: "Confirms the new tier, its limits, and the effective date.",
  },
  {
    id: "downgrade-grace",
    label: "Plan downgrade + grace window",
    note: "Warns about removed features and how long they stay available.",
  },
  {
    id: "billing-adjustment",
    label: "Billing adjustment — proration",
    note: "Explains the proration charge or credit on the next invoice.",
  },
] as const;

const GRACE_PERIODS = [
  { days: 0, label: "No grace — revoke at effective time" },
  { days: 3, label: "3-day grace before removal" },
  { days: 7, label: "7-day grace before removal" },
  { days: 14, label: "14-day grace before removal" },
] as const;

const SEAT_OVERAGE_RATE_USD = 29;
const ACCOUNT_OVERAGE_BLOCK_SIZE = 500;
const ACCOUNT_OVERAGE_RATE_USD = 150;

const MODULE_ADDON_CATALOG = [
  {
    id: "battle-arena-pvp",
    label: "Battle Arena PvP Module",
    monthlyUsd: 399,
    entitlement: "PvP Trader Battles, matchmaking & escrow settlement",
  },
  {
    id: "ai-copilot-pro",
    label: "AI Copilot Pro",
    monthlyUsd: 299,
    entitlement: "AI Risk Forensics, operator copilot & anomaly detection",
  },
  {
    id: "dedicated-bridge-node",
    label: "Dedicated Bridge Node",
    monthlyUsd: 499,
    entitlement: "Isolated low-latency MT5 / cTrader / TradeLocker bridge",
  },
  {
    id: "whitelabel-domain-dkim",
    label: "White-Label Custom Domain & DKIM",
    monthlyUsd: 149,
    entitlement: "Custom vanity FQDN, ACME TLS 1.3 & SPF/DKIM auth",
  },
] as const;

export function PlanTransitionPage({ params }: { params: Record<string, string> }) {
  const { user, navigate } = usePlatform();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const storedTenants = useTenants();
  const tenantRows = useMemo(
    () => storedTenants.filter((t) => t.id !== "platform"),
    [storedTenants],
  );

  const plans = usePlans();
  const orderedPlanIds = useMemo(
    () => [...plans].sort((a, b) => a.priceMonthly - b.priceMonthly).map((p) => p.id),
    [plans],
  );

  const neighborPlan = (plan: PlanId): PlanId => {
    const i = orderedPlanIds.indexOf(plan);
    return orderedPlanIds[i + 1] ?? orderedPlanIds[i - 1] ?? orderedPlanIds[0] ?? "growth";
  };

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
    // plans is read once on mount before edits occur.
  }, []);

  const seededTenant = tenantRows.find((t) => t.id === params.tenant) ?? tenantRows[0];
  const [tenantId, setTenantId] = useState(seededTenant?.id ?? "");
  const [targetId, setTargetId] = useState<PlanId>(() => {
    const seeded = params.target as PlanId | undefined;
    if (seeded && orderedPlanIds.includes(seeded)) return seeded;
    return seededTenant ? neighborPlan(seededTenant.plan) : "growth";
  });

  const tenant = tenantRows.find((t) => t.id === tenantId) ?? seededTenant;
  const currentPlan = tenant ? plans.find((p) => p.id === tenant.plan) : undefined;
  const targetPlan = targetId ? plans.find((p) => p.id === targetId) : undefined;

  const [effective, setEffective] = useState<"immediate" | "cycle">("immediate");
  const [cascade, setCascade] = useState(true);
  const [graceDays, setGraceDays] = useState<number>(7);
  const [templateId, setTemplateId] = useState<string>(NOTIFICATION_TEMPLATES[0].id);
  const [acknowledged, setAcknowledged] = useState(false);

  const [cycleDayOverride, setCycleDayOverride] = useState<number | null>(null);
  const [seatOverageCount, setSeatOverageCount] = useState<number>(0);
  const [accountOverageBlocks, setAccountOverageBlocks] = useState<number>(0);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  // Sync deep-link route params whenever params.tenant or params.target updates.
  useEffect(() => {
    if (params.tenant) {
      const match = tenantRows.find((t) => t.id === params.tenant);
      if (match) {
        setTenantId(match.id);
        if (!params.target) {
          setTargetId(neighborPlan(match.plan));
        }
        setCycleDayOverride(null);
        setAcknowledged(false);
      }
    }
    if (params.target && plans.some((p) => p.id === params.target)) {
      setTargetId(params.target);
      setAcknowledged(false);
    }
  }, [params.tenant, params.target]);

  if (!tenant || !currentPlan || !targetPlan) {
    return (
      <Page className="gap-5">
        <PageContent className="gap-5">
          <p className="text-sm text-muted-foreground">No tenants on file.</p>
        </PageContent>
      </Page>
    );
  }

  const usage = tenantUsage(tenant.id);
  const isCurrent = targetPlan.id === currentPlan.id;
  const curIdx = orderedPlanIds.indexOf(currentPlan.id);
  const tgtIdx = orderedPlanIds.indexOf(targetPlan.id);
  const direction = tgtIdx > curIdx ? "upgrade" : tgtIdx < curIdx ? "downgrade" : "none";

  const checks: Array<{ label: string; used: number; current: number; target: number }> = [
    { label: "Traders", used: usage.traders, current: currentPlan.limits.traders, target: targetPlan.limits.traders },
    { label: "API calls/day", used: usage.apiCallsPerDay, current: currentPlan.limits.apiCallsPerDay, target: targetPlan.limits.apiCallsPerDay },
    { label: "Storage (GB)", used: usage.storageGb, current: currentPlan.limits.storageGb, target: targetPlan.limits.storageGb },
    { label: "Events/day", used: usage.eventsPerDay, current: currentPlan.limits.eventsPerDay, target: targetPlan.limits.eventsPerDay },
  ];
  const violations = checks.filter((c) => c.used > c.target);

  const bundle = (f: string) => f.startsWith("Everything in ");
  const gained = targetPlan.features.filter((f) => !currentPlan.features.includes(f) && !bundle(f));
  const lost = currentPlan.features.filter((f) => !targetPlan.features.includes(f) && !bundle(f));
  const priceDelta = targetPlan.priceMonthly - currentPlan.priceMonthly;
  const priceDeltaPct =
    currentPlan.priceMonthly > 0
      ? Math.round((priceDelta / currentPlan.priceMonthly) * 100)
      : null;

  const proration = computeProration({
    fromPrice: currentPlan.priceMonthly,
    toPrice: targetPlan.priceMonthly,
    anchorIso: tenant.billingCycleAnchor,
    cycle: tenant.billingCycle,
  });
  const { cycleDays } = proration;
  const effectiveCycleDay = cycleDayOverride ?? proration.cycleDay;

  const selectedAddons = MODULE_ADDON_CATALOG.filter((a) => selectedAddonIds.includes(a.id));
  const simulation = simulateMidCyclePlanTransition({
    fromPrice: currentPlan.priceMonthly,
    toPrice: targetPlan.priceMonthly,
    cycleDays,
    cycleDayOverride: effectiveCycleDay,
    seatOverageCount,
    seatOverageRateUsd: SEAT_OVERAGE_RATE_USD,
    accountOverageBlocks,
    accountOverageRateUsd: ACCOUNT_OVERAGE_RATE_USD,
    addons: selectedAddons.map((a) => ({
      id: a.id,
      label: a.label,
      monthlyUsd: a.monthlyUsd,
    })),
  });

  const {
    cycleDay,
    daysRemaining,
    unusedCredit: creditUnused,
    proratedNewPlanCharge: chargeRemaining,
    netImmediateInvoiceDue: netProration,
  } = simulation;

  const toggleAddon = (id: string, checked: boolean) => {
    setSelectedAddonIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id),
    );
  };

  const worstTargetPct = Math.max(...checks.map((c) => pct(c.used, c.target)));
  const canConfirm = canManage && !isCurrent && violations.length === 0 && acknowledged;
  const scheduled = tenant.scheduledPlan;

  const requiresTwoOperator =
    targetPlan.id === "enterprise" ||
    currentPlan.id === "enterprise" ||
    Math.abs(priceDelta) >= 3_000 ||
    Math.abs(netProration) >= 3_000;

  const mergedEnabledModules = Array.from(
    new Set([...(tenant.enabledModules ?? []), ...selectedAddonIds]),
  );

  const beforeStateSnapshot: Record<string, unknown> = {
    tenant: tenant.name,
    plan: `${currentPlan.name} (${formatCurrency(currentPlan.priceMonthly)}/mo)`,
    billingTiming: `Day ${proration.cycleDay} of ${cycleDays}-day cycle`,
    moduleAddOns: tenant.enabledModules?.length ? tenant.enabledModules.join(", ") : "None",
    seatOverage: "0 seats ($0/mo)",
    traderAccountOverage: "0 blocks ($0/mo)",
    recurringMonthlyTotal: formatCurrency(currentPlan.priceMonthly),
  };

  const afterStateSnapshot: Record<string, unknown> = {
    tenant: tenant.name,
    plan: `${targetPlan.name} (${formatCurrency(targetPlan.priceMonthly)}/mo)`,
    billingTiming:
      effective === "immediate"
        ? `Immediate (Day ${cycleDay} of ${cycleDays}, ${daysRemaining}d remaining)`
        : "Next billing cycle",
    moduleAddOns:
      selectedAddons.length > 0
        ? selectedAddons.map((a) => `${a.label} ($${a.monthlyUsd}/mo)`).join(", ")
        : "Unchanged",
    seatOverage: `${seatOverageCount} seats (${formatCurrency(seatOverageCount * SEAT_OVERAGE_RATE_USD)}/mo)`,
    traderAccountOverage: `${accountOverageBlocks} × ${ACCOUNT_OVERAGE_BLOCK_SIZE} accounts (${formatCurrency(accountOverageBlocks * ACCOUNT_OVERAGE_RATE_USD)}/mo)`,
    netImmediateInvoice:
      effective === "immediate"
        ? `${netProration >= 0 ? "+" : "−"}${formatCurrency(Math.abs(netProration))}`
        : "$0.00 (no mid-cycle proration)",
    recurringMonthlyTotal: formatCurrency(simulation.projectedNextMonthlyTotal),
  };

  const template = NOTIFICATION_TEMPLATES.find((t) => t.id === templateId) ?? NOTIFICATION_TEMPLATES[0];
  const subject =
    direction === "upgrade"
      ? `Your plan is upgrading to ${targetPlan.name}`
      : direction === "downgrade"
        ? `Your plan is moving to ${targetPlan.name}`
        : `Plan update for ${targetPlan.name}`;
  const previewBody = [
    `Hi ${tenant.name} team —`,
    effective === "immediate"
      ? `Your ${currentPlan.name} plan changes to ${targetPlan.name} today.`
      : `Your ${currentPlan.name} plan changes to ${targetPlan.name} at your next billing cycle.`,
    `Monthly base price: ${formatCurrency(currentPlan.priceMonthly)} to ${formatCurrency(targetPlan.priceMonthly)}/mo.`,
    selectedAddons.length > 0
      ? `Selected module add-ons: ${selectedAddons.map((a) => `${a.label} ($${a.monthlyUsd}/mo)`).join(", ")}.`
      : null,
    simulation.overagesTotal > 0
      ? `Projected monthly overages: ${formatCurrency(simulation.overagesTotal)}/mo (${seatOverageCount} extra seats, ${accountOverageBlocks * ACCOUNT_OVERAGE_BLOCK_SIZE} extra trader accounts).`
      : null,
    effective === "immediate"
      ? `Your immediate invoice includes a net ${netProration >= 0 ? "charge" : "credit"} of ${formatCurrency(Math.abs(netProration))} for the ${daysRemaining} remaining days.`
      : "No proration — this cycle runs to its end unchanged.",
    direction === "downgrade" && graceDays > 0
      ? `Removed features stay available for ${graceDays} days while you adjust.`
      : null,
    cascade
      ? "Modules and feature flags re-provision automatically."
      : "Modules and feature flags stay as-is until you enable them manually.",
  ]
    .filter(Boolean)
    .join("\n");

  const pickTenant = (id: string) => {
    setTenantId(id);
    const next = tenantRows.find((t) => t.id === id);
    if (next) setTargetId(neighborPlan(next.plan));
    setCycleDayOverride(null);
    setAcknowledged(false);
  };

  const handleCancelScheduledPlan = () => {
    if (!canManage || !scheduled) return;
    const scheduledName = plans.find((p) => p.id === scheduled.plan)?.name ?? scheduled.plan;
    updateTenant(tenant.id, { scheduledPlan: undefined });
    recordAudit({
      actor: user.name,
      action: "plans.scheduled_transition_cancelled",
      target: tenant.id,
      tenantId: tenant.id,
      severity: "warning",
      detail: `Cancelled scheduled plan transition for ${tenant.name} (was moving to ${scheduledName} on ${new Date(scheduled.scheduledFor).toLocaleDateString()}).`,
    });
    toast({
      title: "Scheduled transition cancelled",
      description: `${tenant.name} remains on ${currentPlan.name}.`,
    });
  };

  const executePlanTransition = (reason?: string) => {
    if (!canConfirm) return;
    let createdInvoiceNumber: string | undefined;

    if (effective === "immediate") {
      updateTenant(tenant.id, {
        plan: targetPlan.id as "starter" | "growth" | "scale" | "enterprise",
        scheduledPlan: undefined,
        ...(selectedAddonIds.length > 0 ? { enabledModules: mergedEnabledModules } : {}),
      });

      const lines: InvoiceLine[] = [
        {
          id: `l-credit-${Date.now().toString(36)}`,
          description: `Prorated credit — unused ${currentPlan.name} (${daysRemaining}d)`,
          quantity: 1,
          unitPrice: -Math.round(creditUnused * 100) / 100,
          amount: -Math.round(creditUnused * 100) / 100,
        },
        {
          id: `l-charge-${Date.now().toString(36)}`,
          description: `Prorated charge — ${targetPlan.name} (${daysRemaining}d)`,
          quantity: 1,
          unitPrice: Math.round(chargeRemaining * 100) / 100,
          amount: Math.round(chargeRemaining * 100) / 100,
        },
        ...simulation.addonLineItems.map((item) => ({
          id: `l-addon-${item.id}`,
          description: `Add-on — ${item.label} (${daysRemaining}d prorated)`,
          quantity: 1,
          unitPrice: Math.round(item.proratedUsd * 100) / 100,
          amount: Math.round(item.proratedUsd * 100) / 100,
        })),
        ...simulation.overageLineItems.map((item) => ({
          id: `l-ovg-${item.id}`,
          description: `Overage — ${item.label}`,
          quantity: 1,
          unitPrice: Math.round(item.totalUsd * 100) / 100,
          amount: Math.round(item.totalUsd * 100) / 100,
        })),
      ];
      const subtotal = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
      const taxableSubtotal = Math.max(0, subtotal);
      const tax = Math.round(taxableSubtotal * 0.18);
      const total = Math.round(subtotal + tax);

      const invRes = createInvoice(
        tenant.id,
        {
          status: total <= 0 ? "paid" : "sent",
          lines,
          subtotal,
          tax,
          total,
          notes: `Mid-cycle transition: ${currentPlan.name} to ${targetPlan.name}${reason ? ` · ${reason}` : ""}`,
        },
        user.name,
      );
      createdInvoiceNumber = invRes.invoice.invoiceNumber;
    } else {
      const nextCycle = nextBillingCycleStart(
        tenant.billingCycleAnchor ?? tenant.createdAt,
        tenant.billingCycle ?? "monthly",
      );
      updateTenant(tenant.id, {
        scheduledPlan: {
          plan: targetPlan.id as "starter" | "growth" | "scale" | "enterprise",
          scheduledFor: nextCycle,
        },
      });
    }

    const addonSummary =
      selectedAddons.length > 0
        ? `; add-ons: ${selectedAddons.map((a) => a.label).join(", ")}`
        : "";
    const overageSummary =
      simulation.overagesTotal > 0
        ? `; overages: ${formatCurrency(simulation.overagesTotal)}/mo`
        : "";
    const reasonSuffix = reason ? `; reason: ${reason}` : "";

    toast({
      title: effective === "immediate" ? "Plan transition applied" : "Plan transition scheduled",
      description: `${tenant.name}: ${currentPlan.name} to ${targetPlan.name} — effective ${
        effective === "immediate"
          ? `immediately${createdInvoiceNumber ? ` (invoice ${createdInvoiceNumber} issued)` : ""}`
          : "at the next billing cycle"
      }${addonSummary}${overageSummary}; "${template.label}" queued.`,
    });
    recordAudit({
      actor: user.name,
      action: "console.plan_transition_applied",
      target: tenant.id,
      tenantId: tenant.id,
      severity: "info",
      detail: `${tenant.name}: ${currentPlan.name} to ${targetPlan.name} (effective ${
        effective === "immediate"
          ? `immediately, Day ${cycleDay}/${cycleDays}, net invoice ${netProration >= 0 ? "+" : "-"}${formatCurrency(Math.abs(netProration))}${createdInvoiceNumber ? `, ${createdInvoiceNumber}` : ""}`
          : "next billing cycle"
      }${addonSummary}${overageSummary}; cascade ${cascade ? "on" : "off"}; grace ${graceDays}d; template "${template.id}"; acknowledged by ${user.name}${reasonSuffix})`,
    });
    setAcknowledged(false);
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
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  violations.length > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : requiresTwoOperator
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    violations.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : requiresTwoOperator
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {violations.length > 0
                  ? `${violations.length} limit violation${violations.length === 1 ? "" : "s"}`
                  : requiresTwoOperator
                    ? "Two-operator approval required"
                    : "Ready for transition"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Plan Transition Workflow
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Upgrade or downgrade a tenant&apos;s plan with limit validation, mid-cycle proration, add-on entitlements, and peer sign-off for high-value changes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("plans")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Plans &amp; Subscriptions
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Plan transition metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Monthly Price Change</span>
              <DollarSign
                className={cn(
                  "h-4 w-4 shrink-0",
                  priceDelta > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : priceDelta < 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {priceDelta > 0 ? "+" : priceDelta < 0 ? "−" : ""}
              {formatCurrency(Math.abs(priceDelta))}
            </p>
            <p className="mt-1 inline-flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
              <span className="font-mono font-medium">
                {priceDeltaPct !== null ? `${priceDeltaPct >= 0 ? "+" : ""}${priceDeltaPct}%` : "Custom"}
              </span>
              <span>· {currentPlan.name}</span>
              <ArrowRight className="h-2.5 w-2.5 rtl:rotate-180" aria-hidden="true" />
              <span>{targetPlan.name}</span>
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Net Proration (Immediate)</span>
              <CreditCard className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {effective === "immediate" ? formatCurrency(Math.abs(netProration)) : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {effective === "immediate"
                ? netProration >= 0
                  ? "Tenant is charged on confirm"
                  : "Tenant is credited on confirm"
                : "No proration at next cycle"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Days Left in Cycle</span>
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {daysRemaining} / {cycleDays}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Proration basis · day {cycleDay}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Usage vs Target</span>
              <Bell
                className={cn(
                  "h-4 w-4 shrink-0",
                  violations.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : worstTargetPct >= 80
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {worstTargetPct}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {violations.length > 0
                ? `${violations.length} limit${violations.length === 1 ? "" : "s"} exceeded — blocked`
                : "Worst-case ceiling usage"}
            </p>
          </div>
        </section>

        {/* 1 · Tenant + target plan */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">1 · Tenant &amp; target plan</span>
            <p className="text-xs text-muted-foreground">
              Select the prop firm and destination tier to preview entitlements, limits, and prorated billing impact.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Select value={tenant.id} onValueChange={pickTenant}>
                <SelectTrigger className="w-[240px]">
                  <SelectValue placeholder="Tenant" />
                </SelectTrigger>
                <SelectContent>
                  {tenantRows.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} · {t.plan}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Badge
                variant="outline"
                className={cn("capitalize", getPlanStyle(currentPlan.id).badge)}
              >
                Current: {currentPlan.name}
              </Badge>
              <Badge
                variant={
                  direction === "upgrade"
                    ? "default"
                    : direction === "downgrade"
                      ? "secondary"
                      : "outline"
                }
                className="gap-1 capitalize"
              >
                {direction === "upgrade" ? (
                  <ArrowUp className="h-3 w-3" />
                ) : direction === "downgrade" ? (
                  <ArrowDown className="h-3 w-3" />
                ) : null}
                {direction}
              </Badge>
              {requiresTwoOperator ? (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                >
                  Maker-Checker Required
                </Badge>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {plans.map((p) => {
                const selected = p.id === targetId;
                const current = p.id === currentPlan.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={current}
                    aria-pressed={selected}
                    onClick={() => {
                      setTargetId(p.id);
                      setAcknowledged(false);
                    }}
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
                    <span className="block font-mono text-xs tabular-nums text-muted-foreground">
                      {formatCurrency(p.priceMonthly)}/mo
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* 2 · Before / after comparison */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              2 · Before
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              after comparison
            </span>
            <p className="text-xs text-muted-foreground">
              Feature delta (bundle markers filtered) and today&apos;s usage against both plan ceilings — amber at 80% of the target, red when it exceeds it.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-emerald-500/30 bg-emerald-50/50 p-2.5 text-xs dark:bg-emerald-950/20">
                <span className="mb-1 block font-medium text-emerald-700 dark:text-emerald-400">
                  Gains on {targetPlan.name}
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
              <div className="rounded-md border border-rose-500/30 bg-rose-50/50 p-2.5 text-xs dark:bg-rose-950/20">
                <span className="mb-1 block font-medium text-rose-700 dark:text-rose-400">
                  Losses from {currentPlan.name}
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

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-1.5 pe-3 text-start font-medium">Limit</th>
                    <th className="py-1.5 pe-3 text-start font-medium">Today&apos;s usage</th>
                    <th className="py-1.5 pe-3 text-start font-medium">{currentPlan.name} ceiling</th>
                    <th className="py-1.5 pe-3 text-start font-medium">{targetPlan.name} ceiling</th>
                    <th className="py-1.5 text-start font-medium">After transition</th>
                  </tr>
                </thead>
                <tbody>
                  {checks.map((c) => {
                    const p = pct(c.used, c.target);
                    const over = c.used > c.target;
                    const near = !over && p >= 80;
                    return (
                      <tr key={c.label} className="border-b border-border/50">
                        <td className="py-1.5 pe-3 font-medium">{c.label}</td>
                        <td className="py-1.5 pe-3 font-mono tabular-nums">{formatCompact(c.used)}</td>
                        <td className="py-1.5 pe-3 font-mono tabular-nums text-muted-foreground">
                          {formatCompact(c.current)}
                        </td>
                        <td className="py-1.5 pe-3 font-mono tabular-nums text-muted-foreground">
                          {formatCompact(c.target)}
                        </td>
                        <td className="py-1.5">
                          <span
                            className={
                              over
                                ? "font-medium text-rose-600 dark:text-rose-400"
                                : near
                                  ? "font-medium text-amber-600 dark:text-amber-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                            }
                          >
                            {p}% — {over ? "exceeds target" : near ? "near limit" : "within limits"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {violations.length > 0 && (
              <p
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-50/60 p-2 text-xs font-medium text-rose-700 dark:bg-rose-950/20 dark:text-rose-400"
              >
                Transition blocked —{" "}
                {violations
                  .map(
                    (v) =>
                      `${formatCompact(v.used)} ${v.label.toLowerCase()} exceed the ${targetPlan.name} limit of ${formatCompact(v.target)}`,
                  )
                  .join("; ")}
                . Free capacity or upgrade instead.
              </p>
            )}
            {priceDelta !== 0 && (
              <p className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                Price change:{" "}
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {priceDelta > 0 ? "+" : "−"}
                  {formatCurrency(Math.abs(priceDelta))}/mo
                </span>{" "}
                ({currentPlan.name} {formatCurrency(currentPlan.priceMonthly)}
                <ArrowRight className="inline h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                {targetPlan.name} {formatCurrency(targetPlan.priceMonthly)})
              </p>
            )}
          </CardContent>
        </Card>

        {/* 3 · Interactive Mid-Cycle Proration & Add-On Simulator */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Calculator className="h-4 w-4 text-primary" />
                3 · Interactive Mid-Cycle Proration &amp; Add-On Simulator
              </span>
              <p className="text-xs text-muted-foreground">
                Model mid-cycle plan upgrades, operator seat &amp; trader account overages, and modular add-ons with live itemized invoice proration.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="gap-1 font-mono text-[11px]">
                <Calendar className="h-3 w-3" />
                Day {cycleDay} of {cycleDays} ({daysRemaining}d left)
              </Badge>
              {cycleDayOverride !== null ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setCycleDayOverride(null)}
                >
                  Reset to actual day ({proration.cycleDay})
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="sim-cycle-day" className="text-xs font-medium">
                    Cycle Day Override (Day 1 – {cycleDays})
                  </Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1, 10, 15, 22, cycleDays].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant={cycleDay === preset ? "default" : "outline"}
                        className="h-6 px-2 text-[10px]"
                        onClick={() => setCycleDayOverride(preset)}
                      >
                        D{preset}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={1}
                    max={cycleDays}
                    value={cycleDay}
                    onChange={(e) => setCycleDayOverride(Number(e.target.value))}
                    aria-label="Billing cycle day slider"
                    className="h-2 flex-1 cursor-pointer accent-primary"
                  />
                  <Input
                    id="sim-cycle-day"
                    type="number"
                    min={1}
                    max={cycleDays}
                    value={cycleDay}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) {
                        setCycleDayOverride(Math.min(cycleDays, Math.max(1, val)));
                      }
                    }}
                    className="h-8 w-20 font-mono text-xs tabular-nums"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Proration factor:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {Math.round(simulation.prorationRatio * 100)}%
                  </span>{" "}
                  ({daysRemaining} remaining days ÷ {cycleDays}-day billing cycle)
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="sim-seat-overage" className="text-xs font-medium">
                      Projected Seat Overage
                    </Label>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      ${SEAT_OVERAGE_RATE_USD}/seat
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={0}
                      max={50}
                      value={seatOverageCount}
                      onChange={(e) => setSeatOverageCount(Number(e.target.value))}
                      aria-label="Projected seat overage slider"
                      className="h-2 flex-1 cursor-pointer accent-primary"
                    />
                    <Input
                      id="sim-seat-overage"
                      type="number"
                      min={0}
                      max={50}
                      value={seatOverageCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          setSeatOverageCount(Math.min(50, Math.max(0, Math.round(val))));
                        }
                      }}
                      className="h-8 w-16 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {seatOverageCount} operator seats × ${SEAT_OVERAGE_RATE_USD} ={" "}
                    <span className="font-mono font-medium text-foreground">
                      {formatCurrency(seatOverageCount * SEAT_OVERAGE_RATE_USD)}/mo
                    </span>
                  </p>
                </div>

                <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="sim-account-overage" className="text-xs font-medium">
                      Active Trader Accounts
                    </Label>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      ${ACCOUNT_OVERAGE_RATE_USD}/500
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={0}
                      max={10}
                      value={accountOverageBlocks}
                      onChange={(e) => setAccountOverageBlocks(Number(e.target.value))}
                      aria-label="Active trader account overage blocks slider"
                      className="h-2 flex-1 cursor-pointer accent-primary"
                    />
                    <Input
                      id="sim-account-overage"
                      type="number"
                      min={0}
                      max={10}
                      value={accountOverageBlocks}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          setAccountOverageBlocks(Math.min(10, Math.max(0, Math.round(val))));
                        }
                      }}
                      className="h-8 w-16 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {accountOverageBlocks} blocks (
                    {(accountOverageBlocks * ACCOUNT_OVERAGE_BLOCK_SIZE).toLocaleString()} accts) ={" "}
                    <span className="font-mono font-medium text-foreground">
                      {formatCurrency(accountOverageBlocks * ACCOUNT_OVERAGE_RATE_USD)}/mo
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-1.5 text-xs font-medium">
                    <Layers className="h-3.5 w-3.5 text-primary" />
                    Toggleable Module Add-Ons
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    {selectedAddons.length} of {MODULE_ADDON_CATALOG.length} active
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {MODULE_ADDON_CATALOG.map((addon) => {
                    const checked = selectedAddonIds.includes(addon.id);
                    return (
                      <div
                        key={addon.id}
                        className={cn(
                          "flex items-start justify-between gap-2.5 rounded-lg border p-2.5 transition-colors",
                          checked ? "border-primary bg-primary/5" : "bg-card",
                        )}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <Label
                            htmlFor={`addon-${addon.id}`}
                            className="cursor-pointer text-xs font-medium leading-tight"
                          >
                            {addon.label}
                          </Label>
                          <p className="text-[10px] leading-snug text-muted-foreground">
                            {addon.entitlement}
                          </p>
                          <p className="font-mono text-[11px] font-semibold text-foreground">
                            +${addon.monthlyUsd}/mo
                          </p>
                        </div>
                        <Switch
                          id={`addon-${addon.id}`}
                          aria-label={`Toggle ${addon.label}`}
                          checked={checked}
                          onCheckedChange={(v) => toggleAddon(addon.id, v)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div className="space-y-3 rounded-lg border border-primary/25 bg-muted/30 p-4 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Receipt className="h-3.5 w-3.5 text-primary" />
                    Live Itemized Invoice Preview
                  </span>
                  <Badge
                    variant={effective === "immediate" ? "default" : "secondary"}
                    className="text-[10px]"
                  >
                    {effective === "immediate" ? "Immediate Proration" : "Simulated Preview"}
                  </Badge>
                </div>

                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Effective Invoice Date</dt>
                    <dd className="font-mono font-medium">
                      {new Date(simulation.effectiveInvoiceDate).toLocaleDateString()}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      Unused Plan Credit ({currentPlan.name} · {daysRemaining}d)
                    </dt>
                    <dd className="font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      −{formatCurrency(creditUnused)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      Prorated New Tier Charge ({targetPlan.name} · {daysRemaining}d)
                    </dt>
                    <dd className="font-mono font-medium tabular-nums">
                      +{formatCurrency(chargeRemaining)}
                    </dd>
                  </div>

                  {simulation.addonLineItems.length > 0 ? (
                    <div className="space-y-1 border-t border-border/60 pt-1.5">
                      <div className="flex justify-between gap-3 font-medium text-muted-foreground">
                        <span>Prorated Add-Ons ({daysRemaining}d)</span>
                        <span className="font-mono tabular-nums text-foreground">
                          +{formatCurrency(simulation.proratedAddonsTotal)}
                        </span>
                      </div>
                      {simulation.addonLineItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex justify-between gap-3 ps-2 text-[11px] text-muted-foreground"
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="font-mono tabular-nums">
                            +{formatCurrency(item.proratedUsd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {simulation.overageLineItems.length > 0 ? (
                    <div className="space-y-1 border-t border-border/60 pt-1.5">
                      <div className="flex justify-between gap-3 font-medium text-muted-foreground">
                        <span>Overage Charges</span>
                        <span className="font-mono tabular-nums text-foreground">
                          +{formatCurrency(simulation.overagesTotal)}
                        </span>
                      </div>
                      {simulation.overageLineItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex justify-between gap-3 ps-2 text-[11px] text-muted-foreground"
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="font-mono tabular-nums">
                            +{formatCurrency(item.totalUsd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex justify-between gap-3 border-t border-border pt-2 text-sm">
                    <dt className="font-semibold">
                      Net Immediate Invoice {netProration >= 0 ? "Total" : "Credit"}
                    </dt>
                    <dd
                      className={cn(
                        "font-mono font-bold tabular-nums",
                        netProration >= 0
                          ? "text-foreground"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {netProration < 0 ? "−" : ""}
                      {formatCurrency(Math.abs(netProration))}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 text-[11px] text-muted-foreground">
                    <dt>Projected Next Full Monthly Cycle</dt>
                    <dd className="font-mono font-medium tabular-nums text-foreground">
                      {formatCurrency(simulation.projectedNextMonthlyTotal)}/mo
                    </dd>
                  </div>
                </dl>

                {effective === "cycle" ? (
                  <p className="rounded border bg-background/70 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    Transition timing is set to{" "}
                    <span className="font-medium text-foreground">Next billing cycle</span> ($0 immediate proration). Switch to{" "}
                    <button
                      type="button"
                      onClick={() => setEffective("immediate")}
                      className="font-medium text-primary underline underline-offset-2"
                    >
                      Immediately (prorated)
                    </button>{" "}
                    to bill this invoice today.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2 rounded-lg border bg-card p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Module Entitlements Delta
                </p>
                {selectedAddons.length === 0 && gained.length === 0 && lost.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    No entitlement changes selected yet.
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px]">
                    {selectedAddons.map((a) => (
                      <li
                        key={a.id}
                        className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-400"
                      >
                        <Check className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>
                          <span className="font-medium">[Add-On] {a.label}:</span> {a.entitlement}
                        </span>
                      </li>
                    ))}
                    {gained.slice(0, 3).map((f) => (
                      <li
                        key={f}
                        className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-400"
                      >
                        <Check className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[Tier Gain] {f}</span>
                      </li>
                    ))}
                    {lost.slice(0, 2).map((f) => (
                      <li
                        key={f}
                        className="flex items-start gap-1.5 text-rose-600 dark:text-rose-400"
                      >
                        <X className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[Tier Removed] {f}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4 · Transition rules */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">4 · Transition rules</span>
            <p className="text-xs text-muted-foreground">
              When it applies, how entitlements cascade, how long removed features linger, and which notification the tenant receives.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Effective</Label>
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
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cascade-switch" className="text-xs text-muted-foreground">
                    Entitlement cascade
                  </Label>
                  <Switch
                    id="cascade-switch"
                    aria-label="Toggle entitlement cascade"
                    checked={cascade}
                    onCheckedChange={setCascade}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {cascade
                    ? "Re-provision dependent modules and feature flags as part of the transition."
                    : "Change only the plan record — modules and flags stay as-is until touched manually."}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Grace period (downgrades)</Label>
                <Select value={String(graceDays)} onValueChange={(v) => setGraceDays(Number(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GRACE_PERIODS.map((g) => (
                      <SelectItem key={g.days} value={String(g.days)}>
                        {g.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  {direction === "upgrade"
                    ? "Unused for upgrades — entitlements are added immediately."
                    : "Removed entitlements stay usable for this window before revocation."}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Tenant notification</Label>
                <Select value={templateId} onValueChange={setTemplateId}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NOTIFICATION_TEMPLATES.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">{template.note}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 5 · Tenant-facing preview */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">5 · Tenant-facing preview</span>
            <p className="text-xs text-muted-foreground">
              Preview of what {tenant.name} receives, rendered with their branding.
            </p>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="mb-3 flex items-center gap-2">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ background: tenant.branding.primaryColor }}
                  aria-hidden="true"
                >
                  {tenant.branding.initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{tenant.branding.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {tenant.branding.tagline ?? "Plan notification"}
                  </p>
                </div>
                <Badge variant="outline" className="ms-auto gap-1 text-[10px]">
                  <Eye className="h-3 w-3" /> Preview
                </Badge>
              </div>
              <p className="text-sm font-semibold">{subject}</p>
              <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                {previewBody}
              </p>
              <Separator className="my-3" />
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Bell className="h-3 w-3" /> Sent via &ldquo;{template.label}&rdquo; ·{" "}
                {effective === "immediate" ? "on confirm" : "at cycle rollover"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Scheduled change already on file */}
        {scheduled ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 text-amber-900 dark:text-amber-200">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Scheduled:</span>
              <span className="font-medium">{currentPlan.name}</span>
              <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
              <span className="font-medium">
                {plans.find((p) => p.id === scheduled.plan)?.name ?? scheduled.plan}
              </span>
              <span>
                on {new Date(scheduled.scheduledFor).toLocaleDateString()} — applies automatically when due.
              </span>
            </div>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 border-amber-600/40 text-xs"
                onClick={handleCancelScheduledPlan}
              >
                <Trash2 className="h-3 w-3" /> Cancel scheduled plan
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* 6 · Confirm */}
        <Card className="border-border/80">
          <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex max-w-2xl cursor-pointer items-start gap-2 text-xs">
              <Checkbox
                checked={acknowledged}
                disabled={!canManage}
                onCheckedChange={(v) => setAcknowledged(v === true)}
                className="mt-0.5 shrink-0"
              />
              <span>
                I understand this changes {tenant.name} from {currentPlan.name} to{" "}
                {targetPlan.name}
                {effective === "immediate"
                  ? `, takes effect immediately, generates a prorated invoice (${
                      netProration >= 0 ? "charge" : "credit"
                    } of ${formatCurrency(Math.abs(netProration))}),`
                  : ", takes effect at the next billing cycle,"}
                {direction === "downgrade" && graceDays > 0
                  ? ` keeps removed features active for ${graceDays} days,`
                  : ""}{" "}
                and re-provisions entitlements {cascade ? "automatically" : "manually"}.
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => navigate("plans")}>
                Cancel
              </Button>
              <Button
                disabled={!canConfirm}
                onClick={() => setConfirmDialogOpen(true)}
                title={
                  !canManage
                    ? "Read-only access — billing manage permission required"
                    : isCurrent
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
                    ? "Review & apply transition"
                    : "Review & schedule transition"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <SensitiveActionDialog
          open={confirmDialogOpen}
          onOpenChange={setConfirmDialogOpen}
          actionKey={requiresTwoOperator ? "plans.transition_apply" : "console.plan_transition_applied"}
          twoOperator={requiresTwoOperator}
          tenantId={tenant.id}
          title={`${effective === "immediate" ? "Apply" : "Schedule"} plan transition — ${tenant.name}`}
          consequence={
            effective === "immediate"
              ? `Moves ${tenant.name} from ${currentPlan.name} to ${targetPlan.name} immediately with net invoice ${
                  netProration >= 0 ? "charge" : "credit"
                } of ${formatCurrency(Math.abs(netProration))}.${
                  requiresTwoOperator ? " Requires peer Finance approval before executing." : ""
                }`
              : `Schedules ${tenant.name} to move from ${currentPlan.name} to ${targetPlan.name} at the next billing cycle.`
          }
          blastRadius={[
            `Plan tier: ${currentPlan.name} (${formatCurrency(currentPlan.priceMonthly)}/mo) to ${targetPlan.name} (${formatCurrency(targetPlan.priceMonthly)}/mo)`,
            selectedAddons.length > 0
              ? `Module add-ons enabled: ${selectedAddons.map((a) => a.label).join(", ")}`
              : "No extra module add-ons attached",
            `Projected recurring total: ${formatCurrency(simulation.projectedNextMonthlyTotal)}/mo`,
            `Entitlement cascade ${cascade ? "enabled" : "disabled"}; ${graceDays}-day downgrade grace window`,
          ]}
          beforeState={beforeStateSnapshot}
          afterState={afterStateSnapshot}
          approvalPayload={{
            tenantId: tenant.id,
            targetPlanId: targetPlan.id,
            enabledModules: mergedEnabledModules,
          }}
          requireReason
          onExecute={(reason) => executePlanTransition(reason)}
        />
      </PageContent>
    </Page>
  );
}
