"use client";

/**
 * Platform Overview Page — Global PFaaS dashboard.
 *
 * Stitch screen: platform_overview
 * Tier 1 — Platform Admin core dashboard with KPIs, tenant distribution,
 * module adoption, MRR trajectory, and operational intelligence.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  toast,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { recordAudit } from "@/lib/platform/console-store";
import {
  Building2,
  Users,
  DollarSign,
  Package,
  Activity,
  AlertTriangle,
  Zap,
  TrendingUp,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Wallet,
  LifeBuoy,
  ArrowRightLeft,
} from "lucide-react";
import {
  tenants as rosterTenants,
  getTenantTraders,
  getTenantKyc,
  getTenantBreaches,
  getTenantPayouts,
  getTenantTickets,
} from "@/lib/platform/mock-data";
import { healthOf, type Health } from "@/lib/platform/tenant-health";
import { moduleRegistry } from "@/lib/platform/module-registry";

const tenantStatusTone = (s: string) =>
  s === "active"
    ? "success"
    : s === "trial"
      ? "info"
      : s === "suspended"
        ? "danger"
        : s === "terminated"
          ? "muted"
          : s === "invited"
            ? "info"
            : "warning";

export function PlatformOverviewPage() {
  const { navigate, user } = usePlatform();
  const canManageTenants = can("platform.tenants.manage", user);
  const canReadTenants = can("platform.tenants.read", user);
  const canReadQueues = can("platform.queues.read", user);
  const canReadIncidents = can("platform.incidents.read", user);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertChannel, setAlertChannel] = useState<"email" | "slack" | "pagerduty">("email");
  const [alertTarget, setAlertTarget] = useState(user.email || "ops@pfaas.io");
  const [alertSeverity, setAlertSeverity] = useState<"all" | "high" | "critical">("high");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv");
  const [meshOpen, setMeshOpen] = useState(false);

  // Async seam (frontend-first): the tenant roster resolves via the mock
  // layer so the dashboard exercises real loading/error/retry states.
  const {
    data: loadedTenants,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => rosterTenants, { delayMs: 500 }), []);
  const allTenants = loadedTenants ?? [];

  // KPIs
  const totalTraders = allTenants.reduce((s, t) => s + getTenantTraders(t.id).length, 0);
  const plans = usePlans();
  const totalRevenue = allTenants.reduce((s, t) => s + (t.plan === "enterprise" ? plans.find(p => p.id === "enterprise")?.priceMonthly ?? 890 : t.plan === "scale" ? plans.find(p => p.id === "scale")?.priceMonthly ?? 890 : 890), 0);
  const allModules = moduleRegistry.getAll();
  const tenantFacingModules = allModules.filter((m) => m.manifest.id !== "super-admin");
  const activeTenants = allTenants.filter((t) => t.status === "active").length;

  // Cross-tenant queue roll-up (finding #5) — the same per-tenant sums the
  // cross-tenant-queues screen computes, surfaced here as the unified
  // dashboard so operators don't need to open three screens to triage.
  const queues = useMemo(() => {
    let kyc = 0;
    let risk = 0;
    let payouts = 0;
    let tickets = 0;
    for (const t of allTenants) {
      kyc += getTenantKyc(t.id).filter((k) => k.status === "pending" || k.status === "review").length;
      risk += getTenantBreaches(t.id).filter((b) => b.status === "open").length;
      payouts += getTenantPayouts(t.id).filter((p) => p.status === "pending").length;
      tickets += getTenantTickets(t.id).filter((tk) => tk.status === "open").length;
    }
    return { kyc, risk, payouts, tickets };
  }, [allTenants]);

  // Tenants needing operator attention (watch/critical bands).
  const attentionTenants = allTenants.filter((t) => healthOf(t) !== "healthy").length;

  // Health filter chips on the Tenant Distribution card (finding #5).
  const [healthFilter, setHealthFilter] = useState<Health | "all">("all");
  const healthCounts = useMemo(() => {
    const counts: Record<Health, number> = { healthy: 0, watch: 0, critical: 0 };
    for (const t of allTenants) counts[healthOf(t)] += 1;
    return counts;
  }, [allTenants]);
  const visibleTenants =
    healthFilter === "all"
      ? allTenants
      : allTenants.filter((t) => healthOf(t) === healthFilter);

  // MRR trajectory data (12-month record)
  const mrrData = useMemo(() => [
    { month: "JUN 24", value: 210000 },
    { month: "AUG 24", value: 245000 },
    { month: "OCT 24", value: 288000 },
    { month: "DEC 24", value: 325000 },
    { month: "FEB 25", value: 365000 },
    { month: "APR 25", value: 410000 },
    { month: "MAY 25", value: 482500 },
  ], []);

  // Revenue breakdown
  const revenueBreakdown = useMemo(() => [
    { label: "Tier-1 Enterprise Base (L4 SLA)", value: 290000, pct: 60.1 },
    { label: "Active Trader Quota Overages", value: 118250, pct: 24.5 },
    { label: "Add-On Module ARR Run-Rate", value: 74250, pct: 15.4 },
  ], []);

  const handleSubscribeAlerts = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertTarget.trim()) return;
    try {
      window.localStorage.setItem(
        "pfaas:platform-admin:alert-subscription:v1",
        JSON.stringify({ channel: alertChannel, target: alertTarget.trim(), severity: alertSeverity }),
      );
    } catch {
      // ignore storage errors
    }
    recordAudit({
      actor: user.name,
      action: "platform.alerts_subscribed",
      target: alertTarget.trim(),
      severity: "info",
      detail: `Subscribed ${alertChannel} (${alertTarget.trim()}) to ${alertSeverity}+ platform alerts`,
    });
    toast({
      title: "Platform alert subscription active",
      description: `Routing ${alertSeverity.toUpperCase()}+ alerts to ${alertTarget.trim()} via ${alertChannel}.`,
    });
    setAlertsOpen(false);
  };

  const handleExportReport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (exportFormat === "json") {
      const payload = JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          activeTenants,
          totalTenants: allTenants.length,
          totalTraders,
          platformMrrUsd: totalRevenue,
          queues,
          tenants: allTenants.map((t) => ({
            id: t.id,
            name: t.name,
            plan: t.plan,
            status: t.status,
            traders: getTenantTraders(t.id).length,
          })),
        },
        null,
        2,
      );
      triggerTextFileDownload(`platform-overview-${stamp}.json`, payload, "application/json;charset=utf-8");
    } else {
      const rows = [
        ["Tenant ID", "Name", "Plan", "Status", "Traders", "Health"],
        ...allTenants.map((t) => [
          t.id,
          t.name,
          t.plan,
          t.status,
          String(getTenantTraders(t.id).length),
          healthOf(t),
        ]),
      ];
      const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      triggerTextFileDownload(`platform-overview-${stamp}.csv`, csv, "text/csv;charset=utf-8");
    }
    recordAudit({
      actor: user.name,
      action: "platform.report_exported",
      target: `platform-overview-${stamp}.${exportFormat}`,
      severity: "info",
      detail: `Exported platform overview snapshot (${exportFormat.toUpperCase()}) across ${allTenants.length} tenants`,
    });
    toast({
      title: "Platform report downloaded",
      description: `Exported platform-overview-${stamp}.${exportFormat}.`,
    });
    setExportOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Platform Overview"
        description="Global PFaaS infrastructure health, multi-tenant billing analytics, and capability module penetration."
        icon={Activity}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAlertsOpen(true)}>
              <AlertTriangle className="me-1 h-4 w-4" /> Subscribe to Platform Alerts
            </Button>
            <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
              <Package className="me-1 h-4 w-4" /> Export Platform Report
            </Button>
            {canManageTenants ? (
              <Button size="sm" onClick={() => navigate("create-tenant")}>
                <Building2 className="me-1 h-4 w-4" /> Create Tenant
                <ChevronRight className="ms-1 h-4 w-4" />
              </Button>
            ) : null}
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={loadedTenants !== undefined}
          loadingLabel="Loading platform overview…"
        >
        {/* Compliance badges */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="me-1 h-3 w-3" /> SOC 2 Type II Certified
          </Badge>
          <Badge variant="outline" className="border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400">
            <Activity className="me-1 h-3 w-3" /> SEC Rule 17a-4 WORM
          </Badge>
          <Badge variant="default" className="bg-primary text-primary-foreground">
            <Zap className="me-1 h-3 w-3" /> Global Mesh: {activeTenants} Tenants Active
          </Badge>
        </div>

        {/* Incident banner */}
        <div className="rounded-lg border bg-amber-50 dark:bg-amber-950/20 p-4 text-amber-900 dark:text-amber-200">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Degraded Latency Notice — Node US-EAST-02 (cTrader Gateway)</p>
                <p className="text-sm mt-0.5">Failover routes actively mitigating via Equinix LD4 transit mesh. Zero order packet drops registered in the last 15 minutes.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge variant="outline" className="border-amber-500">+8.4ms jitter</Badge>
              <Button size="sm" variant="outline" onClick={() => setMeshOpen(true)}>View Routing Mesh</Button>
            </div>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Prop Firms"
            value={`${activeTenants} / ${allTenants.length}`}
            icon={Building2}
            tone="positive"
            onClick={canReadTenants ? () => navigate("tenants") : undefined}
          />
          <MetricCard label="Total Active Traders" value={formatCompact(totalTraders)} icon={Users} />
          <MetricCard label="Platform MRR" value={formatCurrency(totalRevenue * 100)} icon={DollarSign} tone="positive" />
          <MetricCard
            label="Module Catalog"
            value={`${tenantFacingModules.length} / ${tenantFacingModules.length}`}
            icon={Package}
            onClick={() => navigate("module-catalog")}
          />
        </div>

        {/* Cross-Tenant Operations — unified roll-up (finding #5) */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Cross-Tenant Operations</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Unified queue roll-up across every tenant — triage systemic issues from one place.
                </p>
              </div>
              {attentionTenants > 0 ? (
                <Badge variant="outline" className="border-amber-500/50 bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
                  <AlertTriangle className="me-1 h-3 w-3" /> {attentionTenants} need attention
                </Badge>
              ) : (
                <Badge variant="outline" className="border-emerald-500/50 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="me-1 h-3 w-3" /> All tenants healthy
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                disabled={!canReadQueues}
                onClick={() => navigate("cross-tenant-queues")}
                className="rounded-lg border p-3 text-start transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5" /> KYC awaiting review
                </div>
                <p className="mt-1 text-xl font-bold tabular-nums">{queues.kyc}</p>
              </button>
              <button
                type="button"
                disabled={!canReadQueues}
                onClick={() => navigate("cross-tenant-queues")}
                className="rounded-lg border p-3 text-start transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <AlertTriangle className="h-3.5 w-3.5" /> Open risk breaches
                </div>
                <p className="mt-1 text-xl font-bold tabular-nums">{queues.risk}</p>
              </button>
              <button
                type="button"
                disabled={!canReadQueues}
                onClick={() => navigate("cross-tenant-queues")}
                className="rounded-lg border p-3 text-start transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Wallet className="h-3.5 w-3.5" /> Pending payouts
                </div>
                <p className="mt-1 text-xl font-bold tabular-nums">{queues.payouts}</p>
              </button>
              <button
                type="button"
                disabled={!canReadQueues}
                onClick={() => navigate("cross-tenant-queues")}
                className="rounded-lg border p-3 text-start transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <LifeBuoy className="h-3.5 w-3.5" /> Open support tickets
                </div>
                <p className="mt-1 text-xl font-bold tabular-nums">{queues.tickets}</p>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Quick access:</span>
              {canReadQueues ? (
                <Button size="sm" variant="outline" onClick={() => navigate("cross-tenant-queues")}>
                  <ArrowRightLeft className="me-1.5 h-3.5 w-3.5" /> Operational queues
                  <ChevronRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => navigate("tenant-health")}>
                <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Tenant health
                <ChevronRight className="ms-1 h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="outline" onClick={() => navigate("tenant-sessions")}>
                <Users className="me-1.5 h-3.5 w-3.5" /> Active sessions
                <ChevronRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* MRR Trajectory Chart */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">MRR Trajectory &amp; Subscription Revenue Breakdown</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Continuous growth trajectory across {allTenants.length} institutional PFaaS tenancies with tiered volume add-ons.</p>
              </div>
              <Badge variant="secondary" className="text-[11px]">12-month history</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {/* MRR Chart */}
            <div className="h-40 w-full rounded-lg bg-muted/30 p-4">
              <svg className="h-full w-full" viewBox="0 0 800 160" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="mrrGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--brand-primary)" stopOpacity="0.25" />
                    <stop offset="1" stopColor="var(--brand-primary)" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Grid lines */}
                <line x1="0" y1="40" x2="800" y2="40" stroke="var(--muted-foreground)" strokeOpacity="0.2" strokeDasharray="4 4" />
                <line x1="0" y1="80" x2="800" y2="80" stroke="var(--muted-foreground)" strokeOpacity="0.2" strokeDasharray="4 4" />
                <line x1="0" y1="120" x2="800" y2="120" stroke="var(--muted-foreground)" strokeOpacity="0.2" strokeDasharray="4 4" />
                {/* Area */}
                <polygon
                  fill="url(#mrrGradient)"
                  points="0,140 57,132 114,125 171,115 228,102 285,92 342,84 400,71 457,58 514,42 571,28 628,12 685,12 742,12 800,12 800,155 0,155"
                />
                {/* Line */}
                <path
                  d="M0,140 Q57,132 114,125 T228,102 T342,84 T457,58 T571,28 L685,12 L800,12"
                  fill="none"
                  stroke="var(--brand-primary)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {/* Data points */}
                {mrrData.map((d, i) => {
                  const x = (i / (mrrData.length - 1)) * 800;
                  const y = 155 - (d.value / 500000) * 140;
                  return (
                    <circle
                      key={d.month}
                      cx={x}
                      cy={y}
                      r={i === mrrData.length - 1 ? 6 : 4}
                      fill="var(--background)"
                      stroke="var(--brand-primary)"
                      strokeWidth="2.5"
                    />
                  );
                })}
              </svg>
            </div>
            {/* Month labels */}
            <div className="flex justify-between text-[11px] font-mono text-muted-foreground mt-2">
              {mrrData.map((d) => (
                <span key={d.month} className={d.month === "MAY 25" ? "font-bold text-primary" : ""}>
                  {d.month} (${Math.round(d.value / 1000)}k)
                </span>
              ))}
            </div>

            <Separator className="my-4" />

            {/* Revenue breakdown */}
            <div className="grid gap-4 sm:grid-cols-3">
              {revenueBreakdown.map((item) => (
                <div key={item.label} className="rounded-lg bg-muted/50 p-4">
                  <p className="text-[11px] font-semibold text-muted-foreground">{item.label}</p>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="text-xl font-bold">{formatCurrency(item.value)}</span>
                    <span className="text-xs font-semibold text-primary">{item.pct.toFixed(1)}% Share</span>
                  </div>
                  <Progress value={item.pct} className="mt-3 h-1.5" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Two-column grid: Tenant Distribution + Module Adoption */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Tenant Distribution */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">Tenant Distribution &amp; Health</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Isolated sovereign schema clusters across LD4 and NY4.</p>
                </div>
                <Badge variant="secondary" className="text-[10px]">{activeTenants} Active</Badge>
              </div>
            </CardHeader>
            <CardContent>
              {/* Health filter chips (finding #5) — slice the roster by band. */}
              <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter tenants by health">
                {([
                  { key: "all", label: "All", count: allTenants.length },
                  { key: "healthy", label: "Healthy", count: healthCounts.healthy },
                  { key: "watch", label: "Watch", count: healthCounts.watch },
                  { key: "critical", label: "Critical", count: healthCounts.critical },
                ] as const).map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    aria-pressed={healthFilter === chip.key}
                    onClick={() => setHealthFilter(chip.key)}
                    className={
                      healthFilter === chip.key
                        ? "rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground"
                        : "rounded-full border px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/60"
                    }
                  >
                    {chip.label} · {chip.count}
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                {visibleTenants.length === 0 && (
                  <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                    No tenants in this health band — try another filter.
                  </p>
                )}
                {visibleTenants.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigate("tenant-detail", { tenant: t.id })}
                    className="flex w-full items-center justify-between rounded-lg border p-3 text-start transition-colors hover:bg-muted/50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                        style={{ background: t.branding.primaryColor }}
                      >
                        {t.branding.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold truncate">{t.name}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">{t.plan}</Badge>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-muted-foreground mt-0.5">
                          <span className="font-medium text-foreground">{formatCompact(getTenantTraders(t.id).length)} traders</span>
                          <span className="text-muted-foreground/40">·</span>
                          <span>cTrader / MT5 Dual</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge tone={tenantStatusTone(t.status)}>{t.status}</StatusBadge>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Module Adoption */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">Module Adoption &amp; Capability</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Platform module distribution across active tenant fleets.</p>
                </div>
                <Badge variant="secondary" className="text-[10px]">{tenantFacingModules.length} Deployed</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {tenantFacingModules.map((m) => {
                  const adopters = allTenants.filter((t) => t.enabledModules.includes(m.manifest.id)).length;
                  const pct = allTenants.length ? Math.round((adopters / allTenants.length) * 100) : 0;
                  const Icon = m.manifest.icon;
                  return (
                    <button
                      key={m.manifest.id}
                      type="button"
                      onClick={() => navigate("module-detail", { module: m.manifest.id })}
                      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start transition-colors hover:bg-muted/50"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {Icon ? (
                          <div className="rounded-md bg-muted p-1.5">
                            <Icon className="h-4 w-4 text-muted-foreground" />
                          </div>
                        ) : null}
                        <span className="text-sm truncate">{m.manifest.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-muted-foreground">{adopters}/{allTenants.length}</span>
                        <Progress value={pct} className="w-16 h-1.5" />
                        <Badge variant="outline" className="text-[9px] capitalize">{pct}%</Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Subscribe to Platform Alerts Dialog */}
      <Dialog open={alertsOpen} onOpenChange={setAlertsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Subscribe to Platform Alerts</DialogTitle>
            <DialogDescription>
              Configure real-time operational alerting for broker bridge jitter, payout exceptions, and tenant SLA breaches.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubscribeAlerts} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Delivery Channel</Label>
                <Select value={alertChannel} onValueChange={(v) => setAlertChannel(v as "email" | "slack" | "pagerduty")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="slack">Slack Webhook</SelectItem>
                    <SelectItem value="pagerduty">PagerDuty On-Call</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Minimum Severity</Label>
                <Select value={alertSeverity} onValueChange={(v) => setAlertSeverity(v as "all" | "high" | "critical")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Advisories</SelectItem>
                    <SelectItem value="high">High &amp; Critical</SelectItem>
                    <SelectItem value="critical">Critical Only (SEV-1)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Destination Address / Channel</Label>
              <Input value={alertTarget} onChange={(e) => setAlertTarget(e.target.value)} placeholder="ops@pfaas.io or #platform-incidents" required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAlertsOpen(false)}>Cancel</Button>
              <Button type="submit">Save Subscription</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Export Platform Report Dialog */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export Platform Overview Report</DialogTitle>
            <DialogDescription>
              Download a point-in-time snapshot of all {allTenants.length} prop firm tenants, MRR totals, and cross-tenant operational queues.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Export Format</Label>
              <Select value={exportFormat} onValueChange={(v) => setExportFormat(v as "csv" | "json")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">CSV Spreadsheet (Tenant Roster &amp; Health)</SelectItem>
                  <SelectItem value="json">JSON Telemetry Snapshot (Full Metrics + Queues)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportOpen(false)}>Cancel</Button>
            <Button onClick={handleExportReport}>Download Report</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Routing Mesh Diagnostics Sheet */}
      <Sheet open={meshOpen} onOpenChange={setMeshOpen}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Global Broker Routing Mesh</SheetTitle>
            <SheetDescription>
              Live transit latency and automatic failover paths across Equinix LD4, NY4, and TY3 gateways.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-3">
            {[
              { node: "US-EAST-02 (NY4 cTrader)", latency: "24.8ms (+8.4ms jitter)", status: "Failover Active", tone: "warning" as const },
              { node: "EU-WEST-01 (LD4 MT5 Primary)", latency: "9.2ms", status: "Optimal", tone: "success" as const },
              { node: "EU-WEST-02 (LD4 Transit Backup)", latency: "11.4ms", status: "Carrying US-EAST-02", tone: "info" as const },
              { node: "AP-NORTH-01 (TY3 TradeLocker)", latency: "14.1ms", status: "Optimal", tone: "success" as const },
            ].map((item) => (
              <div key={item.node} className="flex items-center justify-between rounded-lg border p-3 text-xs">
                <div>
                  <p className="font-semibold text-sm">{item.node}</p>
                  <p className="font-mono text-muted-foreground">{item.latency}</p>
                </div>
                <StatusBadge tone={item.tone}>{item.status}</StatusBadge>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 pt-2">
              {canReadIncidents ? (
                <Button size="sm" onClick={() => { setMeshOpen(false); navigate("incident-center"); }}>
                  Open Incident Center
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => { setMeshOpen(false); navigate("broker-servers"); }}>
                Manage Trading Servers
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </Page>
  );
}
