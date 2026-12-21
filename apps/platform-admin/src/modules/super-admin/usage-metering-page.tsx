"use client";

/**
 * Tenant Usage & Overage (docs/21 CON-10) — audit finding #4 (HIGH).
 *
 * The dedicated overage-monitoring dashboard: per-tenant consumption —
 * accounts, API calls, storage, events/day — against the plan's
 * entitlements (CON-05 reads the same numbers for enforcement; BIL (V3)
 * bills from them). Each row shows usage vs the plan ceiling with a
 * utilisation bar; rows above the overage threshold (80%) get a warning
 * tone so the operator sees the tenant who is about to hit a limit (or
 * already has) before support does.
 *
 * Finding #4 increments:
 *  - a LIMIT FORECAST per tenant (deterministic 30-day trend → days
 *    until the soonest metric hits its ceiling) with a 'projected ≤90d'
 *    state, so APPROACHING limits are as visible as exceeded ones
 *  - proactive tools per flagged tenant: arm 80%/95% usage alerts and
 *    open a pre-filled 'Notify tenant' overage/upgrade notice
 *
 * Deterministic mock per tenant — no live counters in the frontend phase.
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { useTenants } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import { soonestLimit } from "@/lib/platform/usage-forecast";
import { PLAN_LIMITS, USAGE } from "@/lib/platform/usage-facts";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/platform/guards";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  areUsageAlertsArmed,
  toggleUsageAlerts,
  useUsageAlertsVersion,
} from "@/lib/platform/usage-alerts-store";
import {
  UsageNoticeDialog,
  type UsageNoticePrefill,
} from "@/modules/super-admin/usage-notice-dialog";
import { createInvoice, type Invoice, type InvoiceLine } from "@/lib/platform/invoice-store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  Gauge,
  HardDrive,
  Receipt,
  Search,
  Send,
  Server,
  TrendingUp,
  Users,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Deterministic per-tenant usage — owned by lib/platform/usage-facts   */
/* so the tenant health forecast reads the same numbers (audit #8).     */
/* ------------------------------------------------------------------ */

const pct = (used: number, limit: number) => Math.min(100, Math.round((used / limit) * 100));

const toneBar = (p: number) =>
  p >= 100 ? "bg-destructive" : p >= 80 ? "bg-amber-500" : "bg-emerald-500";

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : `${n}`;

/* ------------------------------------------------------------------ */
/* Row shape — metrics + limit forecast (finding #4)                   */
/* ------------------------------------------------------------------ */

type MetricKey = "accounts" | "apiCallsPerDay" | "storageGb" | "eventsPerDay";

interface RowMetric {
  key: MetricKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  used: number;
  limit: number;
  /** Utilisation %, capped at 100 for the bar. */
  p: number;
  fmt: (n: number) => string;
}

/** Plan tier order — for upgrade suggestions in tenant notices. */
const PLAN_TIERS: TenantContext["plan"][] = ["starter", "growth", "scale", "enterprise"];

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function UsageMeteringPage() {
  // Async seam (frontend-first): hydrate via the mock layer so the
  // loading skeleton + error/retry states are exercised; local
  // interactive state below stays authoritative once loaded.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { navigate, user } = usePlatform();
  const canManageBilling = can("platform.billing.manage", user);
  const canReadTenants = can("platform.tenants.read", user);
  const tenants = useTenants();
  const [query, setQuery] = useState("");
  const [bandFilter, setBandFilter] = useState<"all" | "over" | "near" | "projected">("all");

  /** Live tenants metered against their plan ceilings. */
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
        const limits = PLAN_LIMITS[tenant.plan];
        const metrics: RowMetric[] = [
          { key: "accounts", label: "Accounts", icon: Users, used: u.accounts, limit: limits.accounts, p: pct(u.accounts, limits.accounts), fmt: (n) => n.toLocaleString() },
          { key: "apiCallsPerDay", label: "API calls/day", icon: Activity, used: u.apiCallsPerDay, limit: limits.apiCallsPerDay, p: pct(u.apiCallsPerDay, limits.apiCallsPerDay), fmt: compact },
          { key: "storageGb", label: "Storage", icon: HardDrive, used: u.storageGb, limit: limits.storageGb, p: pct(u.storageGb, limits.storageGb), fmt: (n) => `${n} GB` },
          { key: "eventsPerDay", label: "Events/day", icon: Server, used: u.eventsPerDay, limit: limits.eventsPerDay, p: pct(u.eventsPerDay, limits.eventsPerDay), fmt: compact },
        ];
        const soon = soonestLimit(
          metrics.map((m) => ({ key: m.key, used: m.used, limit: m.limit, pctUsed: m.p })),
          tenant.id,
        );
        return {
          tenant,
          usage: u,
          limits,
          accountsPct: pct(u.accounts, limits.accounts),
          apiPct: pct(u.apiCallsPerDay, limits.apiCallsPerDay),
          storagePct: pct(u.storageGb, limits.storageGb),
          eventsPct: pct(u.eventsPerDay, limits.eventsPerDay),
          metrics,
          soon,
        };
      });
  }, [tenants]);

  const rowOver = (r: (typeof allRows)[number]) => r.metrics.some((m) => m.p >= 100);
  const rowNear = (r: (typeof allRows)[number]) => !rowOver(r) && r.metrics.some((m) => m.p >= 80);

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

  // finding #4 — proactive notification system (arm 80%/95% alerts),
  // persisted via the usage-alerts store so arming survives reload.
  useUsageAlertsVersion();
  const toggleAlerts = (tenantName: string, tenantId: string) => {
    const next = toggleUsageAlerts(tenantName, tenantId);
    toast({
      title: next ? "Usage alerts armed" : "Usage alerts muted",
      description: next
        ? `${tenantName} will be notified at 80% and 95% of each plan limit.`
        : `No more limit notifications for ${tenantName}.`,
    });
  };

  // finding #4 — tenant-facing overage/upgrade notice (editable, then sent)
  const [notice, setNotice] = useState<UsageNoticePrefill | null>(null);

  // Sprint 3 — Usage-to-Invoice & Revenue-Share Billing Generator
  const [invoiceRow, setInvoiceRow] = useState<(typeof rows)[number] | null>(null);
  const [revShareVolume, setRevShareVolume] = useState("125000");
  const [revShareRatePct, setRevShareRatePct] = useState("4");
  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null);

  const planBaseFee = (t: TenantContext) => {
    if (t.priceOverride && t.priceOverride > 0) return t.priceOverride;
    return t.plan === "enterprise" ? 12000 : t.plan === "scale" ? 4900 : t.plan === "growth" ? 1900 : 890;
  };

  const openInvoiceGenerator = (row: (typeof rows)[number]) => {
    setInvoiceRow(row);
    setCreatedInvoice(null);
    setRevShareVolume(row.tenant.plan === "enterprise" ? "450000" : row.tenant.plan === "scale" ? "210000" : "95000");
    setRevShareRatePct("4");
  };

  const computeInvoicePreview = (row: (typeof rows)[number]) => {
    const baseFee = planBaseFee(row.tenant);
    const apiExcessK = Math.max(0, Math.ceil((row.usage.apiCallsPerDay - row.limits.apiCallsPerDay) / 1000));
    const apiOverageUsd = Math.round(apiExcessK * 0.45 * 30);
    const storageExcessGb = Math.max(0, row.usage.storageGb - row.limits.storageGb);
    const storageOverageUsd = Math.round(storageExcessGb * 1.25);
    const vol = Math.max(0, Number(revShareVolume) || 0);
    const rate = Math.max(0, Math.min(50, Number(revShareRatePct) || 0));
    const revShareUsd = Math.round(vol * (rate / 100));

    const lines: InvoiceLine[] = [
      {
        id: `l-base-${Date.now()}`,
        description: `${row.tenant.plan.toUpperCase()} SaaS base subscription`,
        quantity: 1,
        unitPrice: baseFee,
        amount: baseFee,
      },
    ];
    if (apiOverageUsd > 0) {
      lines.push({
        id: `l-api-${Date.now()}`,
        description: `API call overage (${apiExcessK.toLocaleString()}k excess/day × 30d)`,
        quantity: apiExcessK,
        unitPrice: 13.5,
        amount: apiOverageUsd,
      });
    }
    if (storageOverageUsd > 0) {
      lines.push({
        id: `l-stg-${Date.now()}`,
        description: `Storage overage (${storageExcessGb} GB above plan cap)`,
        quantity: storageExcessGb,
        unitPrice: 1.25,
        amount: storageOverageUsd,
      });
    }
    if (revShareUsd > 0) {
      lines.push({
        id: `l-rev-${Date.now()}`,
        description: `Profit-split revenue share (${rate}% of $${vol.toLocaleString()} volume)`,
        quantity: 1,
        unitPrice: revShareUsd,
        amount: revShareUsd,
      });
    }
    const subtotal = lines.reduce((s, l) => s + l.amount, 0);
    const tax = Math.round(subtotal * 0.18);
    const total = subtotal + tax;
    return { baseFee, apiOverageUsd, storageOverageUsd, revShareUsd, lines, subtotal, tax, total };
  };

  const handleGenerateInvoice = () => {
    if (!invoiceRow) return;
    const calc = computeInvoicePreview(invoiceRow);
    const res = createInvoice(invoiceRow.tenant.id, {
      lines: calc.lines,
      subtotal: calc.subtotal,
      tax: calc.tax,
      total: calc.total,
      status: "sent",
      notes: `Generated from Usage Metering (${invoiceRow.tenant.plan} base + metered overages + ${revShareRatePct}% rev-share).`,
    });
    if (res.invoice?.id) {
      setCreatedInvoice(res.invoice);
      toast({
        title: `Invoice ${res.invoice.invoiceNumber} generated`,
        description: `${invoiceRow.tenant.name} billed $${calc.total.toLocaleString()} (incl. overages & rev-share).`,
      });
    }
  };
  const notifyTenant = (r: (typeof rows)[number]) => {
    const m = r.metrics.find((x) => x.key === r.soon.key) ?? r.metrics[0];
    const unit = m.key === "storageGb" ? " GB" : "";
    const forecast =
      r.soon.days === 0
        ? "is already over the ceiling"
        : Number.isFinite(r.soon.days)
          ? `is forecast to reach its limit in ~${r.soon.days} days at ~${r.soon.growth}% monthly growth`
          : "is not projected to reach its limit at the current trend";
    let upgradeText = "";
    for (let i = PLAN_TIERS.indexOf(r.tenant.plan) + 1; i < PLAN_TIERS.length && !upgradeText; i++) {
      const nextTier = PLAN_TIERS[i];
      const nextLimit = PLAN_LIMITS[nextTier][m.key];
      if (nextLimit >= m.used * 2) {
        upgradeText = `Recommended: upgrade to the ${nextTier} plan for a ${compact(nextLimit)}${unit} ${m.label.toLowerCase()} ceiling.`;
      }
    }
    if (!upgradeText) {
      upgradeText = `You are on our top tier — our team will reach out to discuss bespoke ${m.label.toLowerCase()} limits.`;
    }
    setNotice({
      tenantName: r.tenant.name,
      recipient: `admin@${r.tenant.slug}.example`,
      subject: `${r.tenant.name}: ${m.label} at ${m.p}% of the ${r.tenant.plan} plan limit`,
      message: [
        `Hi ${r.tenant.name} team,`,
        ``,
        `${m.label} usage ${forecast}. Current usage: ${m.fmt(m.used)} of ${m.fmt(m.limit)}${unit} (${m.p}% of your plan allowance).`,
        ``,
        upgradeText,
        ``,
        `If the trend continues, usage above ${m.fmt(m.limit)}${unit} will be capped from the next billing cycle to protect service stability.`,
        ``,
        `— Platform Operations`,
      ].join("\n"),
    });
  };

  return (
    <Page>
      <PageHeader
        title="Tenant Usage & Overage"
        description="Current usage against plan limits — API calls, storage, events, and accounts — with 90-day forecasts and proactive tenant upgrade tools."
        icon={Gauge}
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading usage metering…"
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Tenants metered"
            value={allRows.length}
            icon={Server}
            onClick={() => setBandFilter("all")}
            className={cn(bandFilter === "all" && "ring-1 ring-primary/40")}
          />
          <MetricCard
            label="Over plan limit"
            value={overLimit}
            icon={AlertTriangle}
            tone={overLimit > 0 ? "negative" : "positive"}
            onClick={() => setBandFilter((prev) => (prev === "over" ? "all" : "over"))}
            className={cn(bandFilter === "over" && "ring-1 ring-primary/60")}
          />
          <MetricCard
            label="Near limit (≥80%)"
            value={nearLimit}
            icon={Activity}
            tone={nearLimit > 0 ? "warning" : "positive"}
            onClick={() => setBandFilter((prev) => (prev === "near" ? "all" : "near"))}
            className={cn(bandFilter === "near" && "ring-1 ring-primary/60")}
          />
          <MetricCard
            label="Limit forecast ≤90d"
            value={projected}
            icon={TrendingUp}
            tone={projected > 0 ? "warning" : "positive"}
            deltaLabel="at the current 30-day trend"
            onClick={() => setBandFilter((prev) => (prev === "projected" ? "all" : "projected"))}
            className={cn(bandFilter === "projected" && "ring-1 ring-primary/60")}
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tenant name or plan…"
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

        {rows.length === 0 ? (
          <EmptyState
            title="No tenants match"
            description={query || bandFilter !== "all" ? "Try clearing the search term or limit filter." : "No tenants are metered yet."}
            icon={Search}
          />
        ) : (
          <div className="space-y-4">
            {rows.map((row) => {
              const { tenant, metrics, soon } = row;
              const worst = Math.max(...metrics.map((m) => m.p));
              const flagged = worst >= 80 || soon.days <= 90;
              const soonMetric = metrics.find((m) => m.key === soon.key) ?? metrics[0];
              const armed = areUsageAlertsArmed(tenant.name);
              const forecastText =
                soon.days === 0
                  ? `${soonMetric.label} is over its ceiling now`
                  : Number.isFinite(soon.days)
                    ? `${soonMetric.label} forecast to hit its ${soonMetric.fmt(soonMetric.limit)} limit in ~${soon.days} days (~${soon.growth}%/30d)`
                    : `No limit projected at the current trend (~${soon.growth}%/30d on ${soonMetric.label})`;
              return (
                <Card key={tenant.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{tenant.name}</p>
                        <Badge variant="outline" className="capitalize">{tenant.plan}</Badge>
                        <Badge
                          variant={
                            worst >= 100
                              ? "destructive"
                              : worst >= 80 || soon.days <= 90
                                ? "secondary"
                                : "default"
                          }
                          className="text-[9px]"
                        >
                          {worst >= 100
                            ? "over limit"
                            : worst >= 80
                              ? "near limit"
                              : soon.days <= 90
                                ? "projected ≤90d"
                                : "within plan"}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {flagged ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              title="Send the tenant a pre-filled notice with utilization, forecast, and upgrade recommendation"
                              onClick={() => notifyTenant(row)}
                            >
                              <Send className="h-3 w-3" /> Notify tenant
                            </Button>
                            <Button
                              size="sm"
                              variant={armed ? "secondary" : "outline"}
                              className="h-7 gap-1 text-xs"
                              aria-pressed={armed}
                              title="Notify the tenant at 80% and 95% of each plan limit"
                              onClick={() => toggleAlerts(tenant.name, tenant.id)}
                            >
                              {armed ? <BellRing className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                              {armed ? "Alerts armed" : "Arm alerts"}
                            </Button>
                          </>
                        ) : null}
                        {canManageBilling ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-xs"
                            onClick={() => openInvoiceGenerator(row)}
                          >
                            <Receipt className="h-3 w-3" /> Generate Invoice
                          </Button>
                        ) : null}
                        {canReadTenants ? (
                          <Button size="sm" variant="ghost" onClick={() => navigate("tenant-detail", { id: tenant.id })}>
                            Tenant detail <ArrowRight className="ms-1 h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      <TrendingUp className="me-1 inline h-3 w-3 align-[-1px]" />
                      {forecastText}
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {metrics.map((m) => (
                        <div key={m.label} className="space-y-1">
                          <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <m.icon className="h-3 w-3" /> {m.label}
                          </p>
                          <p className="text-sm font-semibold tabular-nums">
                            {m.fmt(m.used)}{" "}
                            <span className="text-[11px] font-normal text-muted-foreground">
                              / {m.fmt(m.limit)}
                            </span>
                          </p>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div className={`h-full rounded-full ${toneBar(m.p)}`} style={{ width: `${m.p}%` }} />
                          </div>
                          <p
                            className={`text-[10px] tabular-nums ${
                              m.p >= 100 ? "text-destructive" : m.p >= 80 ? "text-amber-600" : "text-muted-foreground"
                            }`}
                          >
                            {m.p}% of plan limit
                          </p>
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
          <UsageNoticeDialog prefill={notice} onClose={() => setNotice(null)} />
        ) : null}

        {/* Usage-to-Invoice & Rev-Share Billing Generator Dialog */}
        <Dialog open={Boolean(invoiceRow)} onOpenChange={(o) => !o && setInvoiceRow(null)}>
          <DialogContent className="sm:max-w-lg">
            {invoiceRow ? (() => {
              const preview = computeInvoicePreview(invoiceRow);
              return (
                <>
                  <DialogHeader>
                    <DialogTitle>Generate Overage &amp; Rev-Share Invoice</DialogTitle>
                    <DialogDescription>
                      Calculate {invoiceRow.tenant.name}&apos;s monthly invoice combining base SaaS fee, metered API/storage overages, and profit-split revenue share.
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

                    <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
                      <p className="font-semibold text-foreground">Invoice Line Preview</p>
                      {preview.lines.map((line) => (
                        <div key={line.id} className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">{line.description}</span>
                          <span className="font-mono font-medium tabular-nums">${line.amount.toLocaleString()}</span>
                        </div>
                      ))}
                      <div className="border-t pt-2 flex items-center justify-between text-muted-foreground">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">${preview.subtotal.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Tax (18%)</span>
                        <span className="font-mono tabular-nums">${preview.tax.toLocaleString()}</span>
                      </div>
                      <div className="border-t pt-2 flex items-center justify-between text-sm font-semibold text-foreground">
                        <span>Total Due</span>
                        <span className="font-mono tabular-nums">${preview.total.toLocaleString()}</span>
                      </div>
                    </div>

                    {createdInvoice ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50/50 p-3 text-xs dark:bg-emerald-950/20">
                        <div>
                          <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                            Created {createdInvoice.invoiceNumber}
                          </p>
                          <p className="text-muted-foreground">
                            Posted to Platform Billing ledger as Sent.
                          </p>
                        </div>
                        <Button
                          size="sm"
                          onClick={() => {
                            const id = createdInvoice.id;
                            setInvoiceRow(null);
                            navigate("invoice-detail", { id });
                          }}
                        >
                          Inspect Invoice <ArrowRight className="ms-1 h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setInvoiceRow(null)}>
                      Close
                    </Button>
                    {!createdInvoice ? (
                      <Button onClick={handleGenerateInvoice}>
                        <Receipt className="me-1.5 h-3.5 w-3.5" /> Create &amp; Send Invoice
                      </Button>
                    ) : null}
                  </DialogFooter>
                </>
              );
            })() : null}
          </DialogContent>
        </Dialog>

        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">How usage metering works</p>
          <p className="mt-1">
            Per-tenant consumption is measured against each plan&apos;s active entitlements. When a
            tenant approaches or crosses a ceiling, soft alerts notify operators ahead of billing
            reconciliation so upgrades can be arranged without disrupting live trading.
          </p>
        </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
