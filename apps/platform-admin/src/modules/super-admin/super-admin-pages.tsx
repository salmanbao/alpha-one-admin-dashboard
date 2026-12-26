"use client";

/**
 * Super Admin Pages — platform-level administration.
 *
 * Spec section 6. Overview, Tenants, Module Catalog, System Health.
 * Only visible when the current user's application is super-admin.
 */

// Re-export the new lifecycle / detail / create pages so the view router
// can wire them up via a single import source.
export { TenantDetailPage } from "./tenant-detail-page";
export { TenantsPage } from "./tenants-page";
export { CreateTenantPage } from "./create-tenant-page";
export { TenantLifecyclePage } from "./tenant-lifecycle-page";
export { AdoptionFunnelPage } from "./adoption-funnel-page";
export { TenantHealthPage } from "./tenant-health-page";
export { TenantApiUsagePage } from "./tenant-api-usage-page";
export { TenantRiskPage } from "./tenant-risk-page";
export { TenantBrandingPage } from "./tenant-branding-page";
export { TenantContractsPage } from "./tenant-contracts-page";
export { ProvisioningSagaPage } from "./provisioning-saga-page";
export { TenantOffboardingPage } from "./tenant-offboarding-page";
export { TenantBenchmarkingPage } from "./tenant-benchmarking-page";
// Round 8: new platform operations screens
export { PlatformOperationsPage } from "./platform-operations-page";
export { EmergencyControlsPage } from "./emergency-controls-page";
export { CrossTenantQueuesPage } from "./cross-tenant-queues-page";
export { ProviderRegistryPage } from "./provider-registry-page";
export { JobsDashboardPage } from "./jobs-dashboard-page";
export { DeploymentsPage } from "./deployments-page";
export { BackupsDrPage } from "./backups-dr-page";
export { ApprovalCenterPage } from "./approval-center-page";
export { IncidentCenterPage } from "./incident-center-page";
export { FeatureFlagsPage } from "./feature-flags-page";
// Round 8b: deferred screens from the research inventory
export { ProfilePage } from "./profile-page";
export { MySessionsPage } from "./my-sessions-page";
export { TenantSessionsPage } from "./tenant-sessions-page";
export { SecurityOverviewPage } from "./security-overview-page";

// Stitch screens — platform admin scope
export { KnowledgeBasePage } from "./knowledge-base-page";
export { ChangelogPage } from "./changelog-page";
export { ModuleDetailPage } from "./module-detail-page";
export { ModuleSettingsPage } from "./module-settings-page";
export { ModelAuditLogPage } from "./model-audit-log-page";
export { ImpersonationAuditPage } from "./impersonation-audit-page";
export { AiUsageQuotaPage } from "./ai-usage-quota-page";
export { BridgeSyncLogPage } from "./bridge-sync-log-page";
export { GettingStartedPage } from "./getting-started-page";
export { PlatformArchitecturePage } from "./platform-architecture-page";
export { PlatformBillingPage } from "./platform-billing-page";
export { PlatformFinancialsPage } from "./platform-financials-page";
export { GlobalDefaultsPage } from "./global-defaults-page";
export { ReferenceDataPage } from "./reference-data-page";
export { OperatorDirectoryPage } from "./operator-directory-page";
export { RoleManagementPage } from "./role-management-page";
export { TenantViewAsPage } from "./tenant-view-as-page";
export { AbuseSignalsPage } from "./abuse-signals-page";
export { AnnouncementsPage } from "./announcements-page";
export { PlansPage } from "./plans-page";
export { PlatformAnalyticsPage } from "./platform-analytics-page";
export { DashboardManagerPage } from "./dashboard-manager-page";
export { PlatformAuditPage } from "./platform-audit-page";
export { SuperAdminOverviewPage } from "./super-overview";
export { SuperAdminOverviewPage as PlatformOverviewPage } from "./super-overview";
export { PlatformRolesPage } from "./platform-roles-page";
export { PlatformStaffPage } from "./platform-staff-page";
export { PlatformTransactionsPage } from "./platform-transactions-page";
export { SystemHealthPage } from "./system-health-page";
export { AuditLogPage } from "./audit-log-page";
export { PlatformPropFirmRolesPage } from "./platform-prop-firm-roles-page";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useTenants } from "@/lib/platform/tenant-store";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  Package,
  Server,
  ShieldCheck,
  Users,
  DollarSign,
  Activity,
  AlertTriangle,
  Cpu,
  Database,
  Globe,
  Zap,
  Search,
  Layers,
  Download,
  Flag,
  Lock,
  Sparkles,
} from "lucide-react";

export function ModuleCatalogPage() {
  const allModules = moduleRegistry.getAll();
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const { user, navigate } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");

  const categories = useMemo(
    () =>
      Array.from(
        new Set(allModules.map((m) => m.manifest.category ?? "general")),
      ).sort(),
    [allModules],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allModules.filter((m) => {
      const cat = m.manifest.category ?? "general";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      return (
        m.manifest.name.toLowerCase().includes(q) ||
        m.manifest.id.toLowerCase().includes(q) ||
        (m.manifest.description ?? "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (m.manifest.permissions ?? []).some((p) => p.id.toLowerCase().includes(q))
      );
    });
  }, [allModules, category, query]);

  const totalInstallations = useMemo(
    () =>
      allModules.reduce(
        (sum, m) => sum + tenants.filter((t) => t.enabledModules.includes(m.manifest.id)).length,
        0,
      ),
    [allModules, tenants],
  );
  const totalPermissions = useMemo(
    () => allModules.reduce((sum, m) => sum + (m.manifest.permissions?.length ?? 0), 0),
    [allModules],
  );

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Module ID", value: (m) => m.manifest.id },
        { key: "name", header: "Module Name", value: (m) => m.manifest.name },
        { key: "category", header: "Category", value: (m) => m.manifest.category ?? "general" },
        { key: "version", header: "Version", value: (m) => m.manifest.version },
        {
          key: "adopters",
          header: "Adopting Firms",
          value: (m) => tenants.filter((t) => t.enabledModules.includes(m.manifest.id)).length,
        },
        { key: "permissions", header: "Permission Scopes", value: (m) => m.manifest.permissions?.length ?? 0 },
      ],
      `service-catalog-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                {allModules.length} catalog modules registered
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {tenants.length} active prop firm{tenants.length === 1 ? "" : "s"}
              </span>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Service Catalog
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform modules, live tenant adoption counts, permission scopes, and module-level configuration entry points.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("feature-flags")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Flag className="h-3.5 w-3.5" /> Feature Flags
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Service catalog metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Catalog Modules</span>
              <Package className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {allModules.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {filtered.length} matching current filter
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Categories</span>
              <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {categories.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Functional service domains
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Installations</span>
              <Users className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalInstallations}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Across {tenants.length} non-platform tenant{tenants.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Permission Scopes</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalPermissions}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              RBAC gates enforced platform-wide
            </p>
          </div>
        </section>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search modules, categories, or permissions…"
              className="h-8 ps-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={category === "all" ? "default" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setCategory("all")}
            >
              All ({allModules.length})
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={category === cat ? "default" : "outline"}
                className="h-7 px-2.5 text-xs capitalize"
                onClick={() => setCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No modules match &ldquo;{query}&rdquo;.
              <div className="mt-3">
                <Button size="sm" variant="outline" onClick={() => { setQuery(""); setCategory("all"); }}>
                  Clear filters
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((m) => {
              const Icon = m.manifest.icon;
              const adopters = tenants.filter((t) => t.enabledModules.includes(m.manifest.id)).length;
              const apps = m.manifest.supportedApplications?.join(" · ") || "All apps";
              const permCount = m.manifest.permissions?.length ?? 0;
              const accent = m.manifest.accentColor || "var(--brand-primary)";
              return (
                <Card
                  key={m.manifest.id}
                  className={cn(
                    "flex cursor-pointer flex-col transition-colors hover:border-primary/40",
                  )}
                  onClick={() => navigate("module-detail", { module: m.manifest.id })}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start gap-3">
                      <div
                        className="rounded-md bg-primary/10 p-2 text-primary"
                        style={
                          m.manifest.accentColor
                            ? { background: `${accent}1a`, color: accent }
                            : undefined
                        }
                      >
                        {Icon ? <Icon className="h-5 w-5" /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{m.manifest.name}</span>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                            {m.manifest.version}
                          </span>
                        </div>
                        <p className="text-xs capitalize text-muted-foreground">{m.manifest.category}</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col">
                    <p className="mb-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                      {m.manifest.description}
                    </p>
                    <Separator className="my-2" />
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        <strong className="font-medium text-foreground">{adopters}</strong>/{tenants.length} firms
                      </span>
                      <span className="truncate">{apps}</span>
                    </div>
                    <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                      {permCount} permission scope{permCount === 1 ? "" : "s"}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate("module-detail", { module: m.manifest.id });
                        }}
                      >
                        Details
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isReadOnly}
                        className="h-7 flex-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate("module-settings", { module: m.manifest.id });
                        }}
                      >
                        Configure
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </PageContent>
    </Page>
  );
}

export function PlatformHealthPage() {
  const services = [
    { name: "API Gateway", status: "operational", latency: "42ms", icon: Globe },
    { name: "Database", status: "operational", latency: "8ms", icon: Database },
    { name: "MT5 Bridge", status: "operational", latency: "120ms", icon: Zap },
    { name: "Payment Processor", status: "degraded", latency: "850ms", icon: DollarSign },
    { name: "KYC Provider", status: "operational", latency: "310ms", icon: ShieldCheck },
    { name: "AI Engine", status: "operational", latency: "1.2s", icon: Cpu },
  ];

  const statusTone = (s: string) => s === "operational" ? "success" : s === "degraded" ? "warning" : "danger";

  return (
    <Page>
      <PageHeader title="System Health" description="Platform service status and metrics." icon={Server} />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Uptime (30d)" value="99.97%" icon={Activity} tone="positive" />
          <MetricCard label="Avg Latency" value="142ms" icon={Zap} />
          <MetricCard label="Error Rate" value="0.03%" icon={AlertTriangle} tone="positive" />
          <MetricCard label="Active Sessions" value="284" icon={Users} />
        </div>
        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Service status</span></CardHeader>
          <CardContent className="space-y-2">
            {services.map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.name} className="flex items-center gap-3 rounded-md border p-3">
                  <div className="rounded-md bg-muted p-2"><Icon className="h-4 w-4" /></div>
                  <div className="flex-1">
                    <p className="text-sm font-medium">{s.name}</p>
                    <p className="text-xs text-muted-foreground">Latency: {s.latency}</p>
                  </div>
                  <StatusBadge tone={statusTone(s.status)}>{s.status}</StatusBadge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
