"use client";

/**
 * Tenant Usage & Overage (docs/21 CON-10).
 *
 * Wired to live plans (plan-catalog-store), live tenants (discountPct +
 * ownerEmail), custom API limits (api-limits-store), usage alert arming,
 * and shared enforced hard-caps (usage-alerts-store). High-risk mutations
 * (hard-cap toggle, issuing overage invoice) go through SensitiveActionDialog
 * with zero nested dialogs.
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { DEFAULT_PLANS, usePlans } from "@/lib/platform/plan-catalog-store";
import { useCustomLimits } from "@/lib/platform/api-limits-store";
import type { TenantContext } from "@/lib/platform/types";
import { soonestLimit } from "@/lib/platform/usage-forecast";
import { PLAN_LIMITS, USAGE } from "@/lib/platform/usage-facts";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  areUsageAlertsArmed,
  setTenantCapEnforced,
  toggleUsageAlerts,
  useEnforcedCaps,
  useUsageAlertsVersion,
} from "@/lib/platform/usage-alerts-store";
import {
  UsageNoticeDialog,
  type UsageNoticePrefill,
} from "@/modules/super-admin/usage-notice-dialog";
import { createInvoice, type Invoice, type InvoiceLine } from "@/lib/platform/invoice-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  Download,
  Lock,
  Receipt,
  Search,
  Send,
  Server,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  HardDrive,
} from "lucide-react";

const rawPercent = (used: number, limit: number) =>
  Math.round((used / Math.max(1, limit)) * 100);

const barWidth = (p: number) => Math.min(100, Math.max(0, p));

const toneBar = (p: number) =>
  p >= 100 ? "bg-rose-500 dark:bg-rose-400" : p >= 80 ? "bg-amber-500 dark:bg-amber-400" : "bg-emerald-500 dark:bg-emerald-400";

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : `${n}`;

type MetricKey = "accounts" | "apiCallsPerDay" | "storageGb" | "eventsPerDay";

interface RowMetric {
  key: MetricKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  used: number;
  limit: number;
  /** Unclamped utilization % (can exceed 100%). */
  rawPct: number;
  /** Clamped 0–100 width for visual progress bar. */
  widthPct: number;
  fmt: (n: number) => string;
  overageUnits: number;
  overageEstUsd: number;
}

const PLAN_FALLBACK_LIMITS = {
  accounts: DEFAULT_PLANS[0].limits.traders,
  apiCallsPerDay: DEFAULT_PLANS[0].limits.apiCallsPerDay,
  storageGb: DEFAULT_PLANS[0].limits.storageGb,
  eventsPerDay: DEFAULT_PLANS[0].limits.eventsPerDay,
};

type PendingSensitive =
  | { kind: "cap"; tenantId: string; tenantName: string; nextEnforced: boolean }
  | {
      kind: "invoice";
      tenantId: string;
      tenantName: string;
      plan: string;
      calc: ReturnType<typeof calculateInvoiceBreakdown>;
      revShareRatePct: string;
    };

function calculateInvoiceBreakdown(
  tenant: TenantContext,
  usage: { accounts: number; apiCallsPerDay: number; storageGb: number; eventsPerDay: number },
  limits: { accounts: number; apiCallsPerDay: number; storageGb: number; eventsPerDay: number },
  baseFee: number,
  revShareVolume: string,
  revShareRatePct: string,
) {
  const discountPct = Math.max(0, Math.min(100, tenant.discountPct ?? 0));
  const discountedBase = Math.round(baseFee * (1 - discountPct / 100));

  const excessAccounts = Math.max(0, usage.accounts - limits.accounts);
  const accountsOverageUsd = Math.round(excessAccounts * 0.2);

  const apiExcessK = Math.max(0, Math.ceil((usage.apiCallsPerDay - limits.apiCallsPerDay) / 1000));
  const apiOverageUsd = Math.round(apiExcessK * 0.45 * 30);

  const storageExcessGb = Math.max(0, usage.storageGb - limits.storageGb);
  const storageOverageUsd = Math.round(storageExcessGb * 1.25);

  const eventsExcessK = Math.max(0, Math.ceil((usage.eventsPerDay - limits.eventsPerDay) / 1000));
  const eventsOverageUsd = Math.round(eventsExcessK * 0.08 * 30);

  const vol = Math.max(0, Number(revShareVolume) || 0);
  const rate = Math.max(0, Math.min(50, Number(revShareRatePct) || 0));
  const revShareUsd = Math.round(vol * (rate / 100));

  const lines: InvoiceLine[] = [
    {
      id: `l-base-${tenant.id}`,
      description: `${tenant.plan.toUpperCase()} SaaS base subscription${discountPct > 0 ? ` (${discountPct}% discount)` : ""}`,
      quantity: 1,
      unitPrice: discountedBase,
      amount: discountedBase,
    },
  ];
  if (accountsOverageUsd > 0) {
    lines.push({
      id: `l-acct-${tenant.id}`,
      description: `Account seat overage (${excessAccounts.toLocaleString()} accounts above cap)`,
      quantity: excessAccounts,
      unitPrice: 0.2,
      amount: accountsOverageUsd,
    });
  }
  if (apiOverageUsd > 0) {
    lines.push({
      id: `l-api-${tenant.id}`,
      description: `API call overage (${apiExcessK.toLocaleString()}k excess/day × 30d)`,
      quantity: apiExcessK,
      unitPrice: 13.5,
      amount: apiOverageUsd,
    });
  }
  if (storageOverageUsd > 0) {
    lines.push({
      id: `l-stg-${tenant.id}`,
      description: `Storage overage (${storageExcessGb} GB above plan cap)`,
      quantity: storageExcessGb,
      unitPrice: 1.25,
      amount: storageOverageUsd,
    });
  }
  if (eventsOverageUsd > 0) {
    lines.push({
      id: `l-evt-${tenant.id}`,
      description: `Event ingestion overage (${eventsExcessK.toLocaleString()}k excess/day × 30d)`,
      quantity: eventsExcessK,
      unitPrice: 2.4,
      amount: eventsOverageUsd,
    });
  }
  if (revShareUsd > 0) {
    lines.push({
      id: `l-rev-${tenant.id}`,
      description: `Profit-split revenue share (${rate}% of $${vol.toLocaleString()} volume)`,
      quantity: 1,
      unitPrice: revShareUsd,
      amount: revShareUsd,
    });
  }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const tax = Math.round(subtotal * 0.18);
  const total = subtotal + tax;
  return {
    baseFee,
    discountPct,
    discountedBase,
    accountsOverageUsd,
    apiOverageUsd,
    storageOverageUsd,
    eventsOverageUsd,
    revShareUsd,
    lines,
    subtotal,
    tax,
    total,
  };
}

export function UsageMeteringPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);

  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManageInfra = !isReadOnly && can(["*", "platform.infra.manage"], user);
  const canManageBilling = !isReadOnly && can(["*", "platform.billing.manage"], user);
  const canReadTenants = can("platform.tenants.read", user);

  const tenants = useTenants();
  const plans = usePlans();
  const customLimits = useCustomLimits();
  const enforcedCaps = useEnforcedCaps();
  useUsageAlertsVersion();

  const [query, setQuery] = useState("");
  const [bandFilter, setBandFilter] = useState<"all" | "over" | "near" | "projected">("all");
  const [notice, setNotice] = useState<UsageNoticePrefill | null>(null);

  // Invoice generator modal + confirmation handoff (zero nested dialogs)
  const [invoiceRowTenantId, setInvoiceRowTenantId] = useState<string | null>(null);
  const [revShareVolume, setRevShareVolume] = useState("125000");
  const [revShareRatePct, setRevShareRatePct] = useState("4");
  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null);
  const [pendingSensitive, setPendingSensitive] = useState<PendingSensitive | null>(null);

  const resolveLimitsForTenant = useMemo(() => {
    return (tenant: TenantContext) => {
      const catalogPlan = plans.find((p) => p.id === tenant.plan);
      const staticFallback = PLAN_LIMITS[tenant.plan] ?? PLAN_FALLBACK_LIMITS;
      const base = catalogPlan
        ? {
            accounts: catalogPlan.limits.traders,
            apiCallsPerDay: catalogPlan.limits.apiCallsPerDay,
            storageGb: catalogPlan.limits.storageGb,
            eventsPerDay: catalogPlan.limits.eventsPerDay,
          }
        : staticFallback;
      const customApi = customLimits[tenant.id];
      return {
        ...base,
        apiCallsPerDay: customApi != null ? customApi : base.apiCallsPerDay,
        hasCustomApi: customApi != null,
      };
    };
  }, [plans, customLimits]);

  const planBaseFee = (t: TenantContext) => {
    if (t.priceOverride && t.priceOverride > 0) return t.priceOverride;
    const catalogPlan = plans.find((p) => p.id === t.plan);
    if (catalogPlan) return catalogPlan.priceMonthly;
    return t.plan === "enterprise" ? 12000 : t.plan === "scale" ? 4900 : t.plan === "growth" ? 1900 : 890;
  };

  const allRows = useMemo(() => {
    return tenants
      .filter((t) => t.id !== "platform")
      .map((tenant) => {
        const matched = USAGE.find((u) => u.tenantId === tenant.id);
        const u = matched ?? {
          tenantId: tenant.id,
          accounts: tenant.status === "active" ? 180 : 12,
          apiCallsPerDay: tenant.status === "active" ? 28_000 : 1_800,
          storageGb: tenant.status === "active" ? 24 : 2,
          eventsPerDay: tenant.status === "active" ? 85_000 : 4_200,
        };
        const limits = resolveLimitsForTenant(tenant);
        const apiExcessK = Math.max(0, Math.ceil((u.apiCallsPerDay - limits.apiCallsPerDay) / 1000));
        const storageExcess = Math.max(0, u.storageGb - limits.storageGb);
        const acctExcess = Math.max(0, u.accounts - limits.accounts);
        const evtExcessK = Math.max(0, Math.ceil((u.eventsPerDay - limits.eventsPerDay) / 1000));

        const makeMetric = (
          key: MetricKey,
          label: string,
          icon: React.ComponentType<{ className?: string }>,
          used: number,
          limit: number,
          fmt: (n: number) => string,
          overageUnits: number,
          overageEstUsd: number,
        ): RowMetric => {
          const r = rawPercent(used, limit);
          return { key, label, icon, used, limit, rawPct: r, widthPct: barWidth(r), fmt, overageUnits, overageEstUsd };
        };

        const metrics: RowMetric[] = [
          makeMetric("accounts", "Accounts", Users, u.accounts, limits.accounts, (n) => n.toLocaleString(), acctExcess, Math.round(acctExcess * 0.2)),
          makeMetric("apiCallsPerDay", "API calls/day", Activity, u.apiCallsPerDay, limits.apiCallsPerDay, compact, apiExcessK * 1000, Math.round(apiExcessK * 0.45 * 30)),
          makeMetric("storageGb", "Storage", HardDrive, u.storageGb, limits.storageGb, (n) => `${n} GB`, storageExcess, Math.round(storageExcess * 1.25)),
          makeMetric("eventsPerDay", "Events/day", Server, u.eventsPerDay, limits.eventsPerDay, compact, evtExcessK * 1000, Math.round(evtExcessK * 0.08 * 30)),
        ];

        const soon = soonestLimit(
          metrics.map((m) => ({ key: m.key, used: m.used, limit: m.limit, pctUsed: m.rawPct })),
          tenant.id,
        );
        return {
          tenant,
          usage: u,
          limits,
          metrics,
          soon,
          enforced: Boolean(enforcedCaps[tenant.id]),
        };
      });
  }, [tenants, resolveLimitsForTenant, enforcedCaps]);

  const rowOver = (r: (typeof allRows)[number]) => r.metrics.some((m) => m.rawPct >= 100);
  const rowNear = (r: (typeof allRows)[number]) => !rowOver(r) && r.metrics.some((m) => m.rawPct >= 80);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((r) => {
      if (bandFilter === "over" && !rowOver(r)) return false;
      if (bandFilter === "near" && !rowNear(r)) return false;
      if (bandFilter === "projected" && r.soon.days > 90) return false;
      if (!q) return true;
      return (
        r.tenant.name.toLowerCase().includes(q) ||
        r.tenant.id.toLowerCase().includes(q) ||
        r.tenant.plan.toLowerCase().includes(q)
      );
    });
  }, [allRows, query, bandFilter]);

  const overLimit = allRows.filter(rowOver).length;
  const nearLimit = allRows.filter(rowNear).length;
  const projected = allRows.filter((r) => r.soon.days <= 90).length;
  const invoiceRow = allRows.find((r) => r.tenant.id === invoiceRowTenantId) ?? null;

  const handleToggleAlerts = (tenantName: string, tenantId: string) => {
    if (!canManageInfra) return;
    const next = toggleUsageAlerts(tenantName, tenantId, user.name);
    toast({
      title: next ? "Usage alerts armed" : "Usage alerts muted",
      description: next
        ? `${tenantName} will be notified at 80% and 95% of each plan limit.`
        : `No more limit notifications for ${tenantName}.`,
    });
  };

  const notifyTenant = (r: (typeof allRows)[number]) => {
    const m = r.metrics.find((x) => x.key === r.soon.key) ?? r.metrics[0];
    const forecast =
      r.soon.days === 0
        ? "is already over the ceiling"
        : Number.isFinite(r.soon.days)
          ? `is forecast to reach its limit in ~${r.soon.days} days at ~${r.soon.growth}% monthly growth`
          : "is not projected to reach its limit at the current trend";

    const sortedPlans = [...plans].sort((a, b) => a.priceMonthly - b.priceMonthly);
    const currentIdx = sortedPlans.findIndex((p) => p.id === r.tenant.plan);
    let upgradeText = "";
    for (let i = Math.max(0, currentIdx + 1); i < sortedPlans.length && !upgradeText; i++) {
      const candidate = sortedPlans[i];
      const nextLimit =
        m.key === "accounts"
          ? candidate.limits.traders
          : m.key === "apiCallsPerDay"
            ? candidate.limits.apiCallsPerDay
            : m.key === "storageGb"
              ? candidate.limits.storageGb
              : candidate.limits.eventsPerDay;
      if (nextLimit >= m.used * 1.5) {
        upgradeText = `Recommended: upgrade to the ${candidate.name} plan for a ${m.fmt(nextLimit)} ${m.label.toLowerCase()} ceiling.`;
      }
    }
    if (!upgradeText) {
      upgradeText = `You are on our top tier — our team will reach out to discuss bespoke ${m.label.toLowerCase()} limits.`;
    }
    setNotice({
      tenantId: r.tenant.id,
      tenantName: r.tenant.name,
      recipient: r.tenant.ownerEmail ?? `admin@${r.tenant.slug}.example`,
      subject: `${r.tenant.name}: ${m.label} at ${m.rawPct}% of the ${r.tenant.plan} plan limit`,
      message: [
        `Hi ${r.tenant.name} team,`,
        ``,
        `${m.label} usage ${forecast}. Current usage: ${m.fmt(m.used)} of ${m.fmt(m.limit)} (${m.rawPct}% of your plan allowance).`,
        ``,
        upgradeText,
        ``,
        `If the trend continues, usage above ${m.fmt(m.limit)} will be capped from the next billing cycle to protect service stability.`,
        ``,
        `— Platform Operations`,
      ].join("\n"),
    });
  };

  const openInvoiceGenerator = (row: (typeof allRows)[number]) => {
    setInvoiceRowTenantId(row.tenant.id);
    setCreatedInvoice(null);
    setRevShareVolume(row.tenant.plan === "enterprise" ? "450000" : row.tenant.plan === "scale" ? "210000" : "95000");
    setRevShareRatePct("4");
  };

  const executeIssueInvoice = (pending: Extract<PendingSensitive, { kind: "invoice" }>, reason: string) => {
    const res = createInvoice(
      pending.tenantId,
      {
        lines: pending.calc.lines,
        subtotal: pending.calc.subtotal,
        tax: pending.calc.tax,
        total: pending.calc.total,
        status: "sent",
        notes: `Generated from Usage Metering (${pending.plan} base + metered overages + ${pending.revShareRatePct}% rev-share). Reason: ${reason}`,
      },
      user.name,
    );
    if (!res.invoice?.id) {
      toast({
        title: "Invoice generation failed",
        description: res.description || "Unable to create invoice in billing ledger.",
        variant: "destructive",
      });
      return;
    }
    setCreatedInvoice(res.invoice);
    toast({
      title: `Invoice ${res.invoice.invoiceNumber} issued`,
      description: `${pending.tenantName} billed $${pending.calc.total.toLocaleString()} (incl. overages & rev-share).`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      rows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenant.id },
        { key: "tenant", header: "Tenant", value: (r) => r.tenant.name },
        { key: "plan", header: "Plan", value: (r) => r.tenant.plan },
        { key: "accounts", header: "Accounts Used", value: (r) => r.usage.accounts },
        { key: "accountsLimit", header: "Accounts Limit", value: (r) => r.limits.accounts },
        { key: "api", header: "API Calls/Day", value: (r) => r.usage.apiCallsPerDay },
        { key: "apiLimit", header: "API Limit/Day", value: (r) => r.limits.apiCallsPerDay },
        { key: "storage", header: "Storage (GB)", value: (r) => r.usage.storageGb },
        { key: "storageLimit", header: "Storage Limit (GB)", value: (r) => r.limits.storageGb },
        { key: "events", header: "Events/Day", value: (r) => r.usage.eventsPerDay },
        { key: "eventsLimit", header: "Events Limit/Day", value: (r) => r.limits.eventsPerDay },
        { key: "hardCap", header: "Hard Cap Enforced", value: (r) => (r.enforced ? "yes" : "no") },
        { key: "forecastDays", header: "Days To Limit", value: (r) => (Number.isFinite(r.soon.days) ? r.soon.days : "n/a") },
      ],
      `usage-metering-${Date.now()}.csv`,
    );
    if (rows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "usage.export",
        target: "usage-metering",
        tenantId: "platform",
        severity: "info",
        detail: `Exported ${rows.length} tenant usage metering snapshot(s) to CSV.`,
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
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  overLimit > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : nearLimit > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    overLimit > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : nearLimit > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {overLimit > 0
                  ? `${overLimit} tenant${overLimit === 1 ? "" : "s"} over plan limit`
                  : nearLimit > 0
                    ? `${nearLimit} tenant${nearLimit === 1 ? "" : "s"} approaching ceiling`
                    : "All tenants within plan entitlements"}
              </span>
              {!canManageInfra ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Usage &amp; Overage Metering
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live entitlements across accounts, API calls, storage, and daily events — with hard-cap enforcement, 90-day forecasts, and overage billing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("plans")}
            >
              Plans
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("tenant-api-usage")}
            >
              API Usage
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("send-billing")}
            >
              Send Billing
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading usage metering…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Usage metering summary"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setBandFilter("all")}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                bandFilter === "all" && "ring-2 ring-primary/50",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenants Metered</span>
                <Server className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {allRows.length}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Synced with live plan catalog</p>
            </button>

            <button
              type="button"
              onClick={() => setBandFilter((prev) => (prev === "over" ? "all" : "over"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                bandFilter === "over" && "ring-2 ring-rose-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Over Plan Limit</span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {overLimit}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Exceeding ≥100% of entitlement</p>
            </button>

            <button
              type="button"
              onClick={() => setBandFilter((prev) => (prev === "near" ? "all" : "near"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                bandFilter === "near" && "ring-2 ring-amber-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Near Limit (≥80%)</span>
                <Activity className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {nearLimit}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Approaching billing threshold</p>
            </button>

            <button
              type="button"
              onClick={() => setBandFilter((prev) => (prev === "projected" ? "all" : "projected"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                bandFilter === "projected" && "ring-2 ring-amber-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Forecast ≤90d</span>
                <TrendingUp className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {projected}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">At current 30-day growth trend</p>
            </button>
          </section>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative max-w-sm flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tenant name, ID, or plan…"
                className="h-8 ps-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {([
                { id: "all", label: "All tenants" },
                { id: "over", label: "Over limit" },
                { id: "near", label: "Near limit" },
                { id: "projected", label: "Forecast ≤90d" },
              ] as const).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={bandFilter === tab.id ? "default" : "outline"}
                  onClick={() => setBandFilter(tab.id)}
                  className="h-7 px-2.5 text-xs"
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>

          {createdInvoice ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              <div>
                <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Issued {createdInvoice.invoiceNumber}
                </p>
                <p className="text-muted-foreground">
                  Posted to Platform Billing ledger for {createdInvoice.tenantName} (${createdInvoice.total.toLocaleString()}).
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => navigate("invoice-detail", { id: createdInvoice.id })}
              >
                Inspect Invoice
                <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
              </Button>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <EmptyState
              title="No tenants match"
              description={query || bandFilter !== "all" ? "Try clearing the search term or limit filter." : "No tenants are metered yet."}
              icon={Search}
            />
          ) : (
            <div className="space-y-4">
              {rows.map((row) => {
                const { tenant, metrics, soon, enforced } = row;
                const worst = Math.max(...metrics.map((m) => m.rawPct));
                const flagged = worst >= 80 || soon.days <= 90;
                const soonMetric = metrics.find((m) => m.key === soon.key) ?? metrics[0];
                const armed = areUsageAlertsArmed(tenant.name, tenant.id);
                const estOverageTotal = metrics.reduce((s, m) => s + m.overageEstUsd, 0);
                const forecastText =
                  soon.days === 0
                    ? `${soonMetric.label} is over its ceiling now (${soonMetric.rawPct}%)`
                    : Number.isFinite(soon.days)
                      ? `${soonMetric.label} forecast to hit its ${soonMetric.fmt(soonMetric.limit)} limit in ~${soon.days} days (~${soon.growth}%/30d)`
                      : `No limit projected at the current trend (~${soon.growth}%/30d on ${soonMetric.label})`;

                return (
                  <Card key={tenant.id}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-foreground">{tenant.name}</p>
                          <Badge variant="outline" className="capitalize">{tenant.plan}</Badge>
                          {tenant.discountPct && tenant.discountPct > 0 ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {tenant.discountPct}% contract discount
                            </Badge>
                          ) : null}
                          <Badge
                            variant={
                              worst >= 100
                                ? "destructive"
                                : worst >= 80 || soon.days <= 90
                                  ? "secondary"
                                  : "default"
                            }
                            className="text-[10px]"
                          >
                            {worst >= 100
                              ? "over limit"
                              : worst >= 80
                                ? "near limit"
                                : soon.days <= 90
                                  ? "projected ≤90d"
                                  : "within plan"}
                          </Badge>
                          {enforced ? (
                            <Badge variant="outline" className="gap-1 border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-300">
                              <ShieldBan className="h-3 w-3" /> Hard cap enforced
                            </Badge>
                          ) : null}
                          {estOverageTotal > 0 ? (
                            <span className="font-mono text-[11px] font-medium tabular-nums text-rose-700 dark:text-rose-400">
                              Est. overage: ${estOverageTotal.toLocaleString()}/mo
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {flagged && canManageInfra ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 text-xs"
                                onClick={() => notifyTenant(row)}
                              >
                                <Send className="h-3 w-3" /> Notify tenant
                              </Button>
                              <Button
                                size="sm"
                                variant={armed ? "secondary" : "outline"}
                                className="h-7 gap-1 text-xs"
                                aria-pressed={armed}
                                onClick={() => handleToggleAlerts(tenant.name, tenant.id)}
                              >
                                {armed ? <BellRing className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                                {armed ? "Alerts armed" : "Arm alerts"}
                              </Button>
                            </>
                          ) : null}

                          {canManageInfra ? (
                            <Button
                              size="sm"
                              variant={enforced ? "destructive" : "outline"}
                              className="h-7 gap-1 text-xs"
                              onClick={() =>
                                setPendingSensitive({
                                  kind: "cap",
                                  tenantId: tenant.id,
                                  tenantName: tenant.name,
                                  nextEnforced: !enforced,
                                })
                              }
                            >
                              {enforced ? <ShieldCheck className="h-3 w-3" /> : <ShieldBan className="h-3 w-3" />}
                              {enforced ? "Lift Hard Cap" : "Enforce Hard Cap"}
                            </Button>
                          ) : null}

                          {canManageInfra && canManageBilling ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              onClick={() => openInvoiceGenerator(row)}
                            >
                              <Receipt className="h-3 w-3" /> Issue Overage Invoice
                            </Button>
                          ) : null}

                          {canReadTenants ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs"
                              onClick={() => navigate("tenant-detail", { id: tenant.id })}
                            >
                              Tenant detail
                              <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <p className="text-[11px] text-muted-foreground">
                        <TrendingUp className="me-1 inline h-3 w-3 align-[-1px]" />
                        {forecastText}
                      </p>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {metrics.map((m) => (
                          <div key={m.key} className="space-y-1">
                            <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                              <m.icon className="h-3 w-3" /> {m.label}
                              {m.key === "apiCallsPerDay" && row.limits.hasCustomApi ? (
                                <span className="ms-1 text-[10px] text-primary">(custom)</span>
                              ) : null}
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-foreground">
                              {m.fmt(m.used)}{" "}
                              <span className="text-[11px] font-normal text-muted-foreground">
                                / {m.fmt(m.limit)}
                              </span>
                            </p>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full transition-all", toneBar(m.rawPct))}
                                style={{ width: `${m.widthPct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] tabular-nums">
                              <span
                                className={cn(
                                  m.rawPct >= 100
                                    ? "font-medium text-rose-600 dark:text-rose-400"
                                    : m.rawPct >= 80
                                      ? "font-medium text-amber-600 dark:text-amber-400"
                                      : "text-muted-foreground",
                                )}
                              >
                                {m.rawPct}% of plan limit
                              </span>
                              {m.overageEstUsd > 0 ? (
                                <span className="font-mono text-rose-600 dark:text-rose-400">
                                  +${m.overageEstUsd.toLocaleString()}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {notice ? (
            <UsageNoticeDialog
              prefill={notice}
              actorName={user.name}
              onClose={() => setNotice(null)}
            />
          ) : null}

          {/* Invoice Preview Dialog — closes BEFORE opening SensitiveActionDialog (no nesting) */}
          <Dialog open={invoiceRow !== null} onOpenChange={(o) => { if (!o) setInvoiceRowTenantId(null); }}>
            <DialogContent className="sm:max-w-lg">
              {invoiceRow ? (() => {
                const preview = calculateInvoiceBreakdown(
                  invoiceRow.tenant,
                  invoiceRow.usage,
                  invoiceRow.limits,
                  planBaseFee(invoiceRow.tenant),
                  revShareVolume,
                  revShareRatePct,
                );
                return (
                  <>
                    <DialogHeader>
                      <DialogTitle>Issue Overage &amp; Rev-Share Invoice</DialogTitle>
                      <DialogDescription>
                        Review {invoiceRow.tenant.name}&apos;s invoice combining base plan{preview.discountPct > 0 ? ` (${preview.discountPct}% discount)` : ""}, all metered overages (accounts, API, storage, events), and revenue share.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="rev-vol">Gross Profit-Split Volume ($)</Label>
                          <Input
                            id="rev-vol"
                            type="number"
                            min={0}
                            value={revShareVolume}
                            onChange={(e) => setRevShareVolume(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="rev-rate">Platform Rev-Share (%)</Label>
                          <Input
                            id="rev-rate"
                            type="number"
                            min={0}
                            max={50}
                            step="0.5"
                            value={revShareRatePct}
                            onChange={(e) => setRevShareRatePct(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-xs">
                        <p className="font-semibold text-foreground">Invoice Line Preview</p>
                        {preview.lines.map((line) => (
                          <div key={line.id} className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">{line.description}</span>
                            <span className="font-mono font-medium tabular-nums">${line.amount.toLocaleString()}</span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between border-t pt-2 text-muted-foreground">
                          <span>Subtotal</span>
                          <span className="font-mono tabular-nums">${preview.subtotal.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Tax (18%)</span>
                          <span className="font-mono tabular-nums">${preview.tax.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center justify-between border-t pt-2 text-sm font-semibold text-foreground">
                          <span>Total Due</span>
                          <span className="font-mono tabular-nums">${preview.total.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setInvoiceRowTenantId(null)}>
                        Cancel
                      </Button>
                      <Button
                        onClick={() => {
                          const targetTenant = invoiceRow.tenant;
                          const rateCopy = revShareRatePct;
                          setInvoiceRowTenantId(null);
                          setPendingSensitive({
                            kind: "invoice",
                            tenantId: targetTenant.id,
                            tenantName: targetTenant.name,
                            plan: targetTenant.plan,
                            calc: preview,
                            revShareRatePct: rateCopy,
                          });
                        }}
                      >
                        <Receipt className="me-1.5 h-3.5 w-3.5" /> Review &amp; Issue (2FA)
                      </Button>
                    </DialogFooter>
                  </>
                );
              })() : null}
            </DialogContent>
          </Dialog>

          {/* Sensitive Action Confirmations (mutually exclusive) */}
          {pendingSensitive?.kind === "cap" ? (
            <SensitiveActionDialog
              open
              onOpenChange={(o) => { if (!o) setPendingSensitive(null); }}
              actionKey="usage.hard_cap_toggle"
              requireReason
              tenantId={pendingSensitive.tenantId}
              title={`${pendingSensitive.nextEnforced ? "Enforce" : "Lift"} hard usage cap — ${pendingSensitive.tenantName}`}
              consequence={
                pendingSensitive.nextEnforced
                  ? "Requests and ingestion exceeding plan entitlements will be hard-capped until upgraded or lifted."
                  : "Soft overage metering resumes; excess usage continues uninterrupted and accrues overage charges."
              }
              beforeState={{ tenantId: pendingSensitive.tenantId, hardCapEnforced: !pendingSensitive.nextEnforced }}
              afterState={{ tenantId: pendingSensitive.tenantId, hardCapEnforced: pendingSensitive.nextEnforced }}
              onExecute={(reason) => {
                setTenantCapEnforced(
                  pendingSensitive.tenantId,
                  pendingSensitive.tenantName,
                  pendingSensitive.nextEnforced,
                  user.name,
                  reason,
                );
                toast({
                  title: pendingSensitive.nextEnforced ? "Hard cap enforced" : "Hard cap lifted",
                  description: `${pendingSensitive.tenantName} cap policy persisted and audit-logged.`,
                });
              }}
            />
          ) : null}

          {pendingSensitive?.kind === "invoice" ? (
            <SensitiveActionDialog
              open
              onOpenChange={(o) => { if (!o) setPendingSensitive(null); }}
              actionKey="usage.issue_invoice"
              requireReason
              tenantId={pendingSensitive.tenantId}
              title={`Issue overage invoice — ${pendingSensitive.tenantName}`}
              consequence={`Post a Sent invoice totaling $${pendingSensitive.calc.total.toLocaleString()} (incl. tax & metered overages) to Platform Billing.`}
              beforeState={{ tenantId: pendingSensitive.tenantId, status: "unbilled" }}
              afterState={{
                tenantId: pendingSensitive.tenantId,
                status: "sent",
                subtotalUsd: pendingSensitive.calc.subtotal,
                totalUsd: pendingSensitive.calc.total,
                lineCount: pendingSensitive.calc.lines.length,
              }}
              onExecute={(reason) => executeIssueInvoice(pendingSensitive, reason)}
            />
          ) : null}
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
