"use client";

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Activity,
  Building2,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  GitBranch,
  Layers,
  Lock,
  Network,
  Search,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { tenantModuleCatalog } from "@/lib/platform/module-catalog";
import { useTenants } from "@/lib/platform/tenant-store";

interface ArchitecturePillar {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  status: "active" | "beta" | "deprecated";
  modules: string[];
  statusCode: string;
}

const pillars: ArchitecturePillar[] = [
  {
    id: "mod-01",
    title: "Modular Frontend Runtime",
    description:
      "Composable micro-frontend architecture with dynamic module loading, tenant-scoped navigation trees, and feature-flag-gated widget surfaces.",
    icon: Layers,
    status: "active",
    modules: ["super-admin", "prop-admin", "trader", "kyc", "payouts", "challenges", "risk", "analytics"],
    statusCode: "v4.2.8",
  },
  {
    id: "mod-02",
    title: "Multi-Tenant RBAC Enclaves",
    description:
      "Isolated permission enclaves per tenant with role hierarchies, permission matrices, audit trails, and impersonation controls.",
    icon: Shield,
    status: "active",
    modules: ["super-admin", "prop-admin", "trader"],
    statusCode: "v3.1.2",
  },
  {
    id: "mod-03",
    title: "Trading Bridge & Execution",
    description:
      "MT5/MT4 bridge integration with position sync, trade copy, drawdown calculation, and real-time market data pipelines.",
    icon: Zap,
    status: "active",
    modules: ["trading", "challenges", "risk"],
    statusCode: "v2.8.4",
  },
  {
    id: "mod-04",
    title: "Payout & Settlement Rails",
    description:
      "Multi-currency payout engine with crypto on-ramps, bank statement reconciliation, and compliance audit trails.",
    icon: Database,
    status: "active",
    modules: ["payouts", "settings"],
    statusCode: "v1.9.3",
  },
  {
    id: "mod-05",
    title: "KYC & Compliance Engine",
    description:
      "Identity verification pipeline with provider marketplace, risk scoring, AML case management, and document review workflows.",
    icon: Shield,
    status: "active",
    modules: ["kyc", "compliance"],
    statusCode: "v2.1.0",
  },
  {
    id: "mod-06",
    title: "AI/ML Inference Fabric",
    description:
      "Model deployment pipeline with SHAP attribution, cost tracking, quota enforcement, and cryptographic audit logging.",
    icon: Cpu,
    status: "beta",
    modules: ["ai-insights", "predictive-analytics", "fine-tuning"],
    statusCode: "v0.9.2",
  },
];

export function PlatformArchitecturePage() {
  const { user, navigate } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const canInspectCatalog = hasPermission(user, "platform.config.manage");

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);

  const allTenants = useTenants();
  const liveTenantCount = useMemo(
    () => allTenants.filter((t) => t.id !== "platform").length,
    [allTenants],
  );

  // Compute live, consistent module counts directly from the catalog registry
  const catalogStats = useMemo(() => {
    const total = tenantModuleCatalog.length;
    const core = tenantModuleCatalog.filter((m) => !m.manifest.optional).length;
    const optional = tenantModuleCatalog.filter((m) => Boolean(m.manifest.optional)).length;
    return { total, core, optional, deprecated: 0 };
  }, []);

  const [search, setSearch] = useState("");
  const activePillars = pillars.filter((p) => p.status === "active").length;
  const betaPillars = pillars.filter((p) => p.status === "beta").length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pillars.filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.modules.some((m) => m.toLowerCase().includes(q)),
    );
  }, [search]);

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (p) => p.id },
        { key: "title", header: "Pillar", value: (p) => p.title },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "version", header: "Version", value: (p) => p.statusCode },
        { key: "modules", header: "Mapped Surfaces", value: (p) => p.modules.join(" ") },
        { key: "description", header: "Description", value: (p) => p.description },
      ],
      `platform-architecture-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                Blueprint v4.2.8 · {liveTenantCount} Active Enclave{liveTenantCount === 1 ? "" : "s"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Architecture
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                How the PFaaS platform composes modular frontends, multi-tenant RBAC enclaves,
                trading bridges, and institutional data pipelines.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {canInspectCatalog ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("module-catalog")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Search className="h-3.5 w-3.5" /> Inspect Manifest
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading architecture…"
        >
          {/* ══ 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Platform architecture metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Pillars</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activePillars}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                +{betaPillars} beta pillar{betaPillars === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Catalog Modules</span>
                <Layers className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {catalogStats.total}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {catalogStats.core} core · {catalogStats.optional} optional
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenant Enclaves</span>
                <Activity className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {liveTenantCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Live from tenant registry
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Schema Kernel</span>
                <GitBranch className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                v4.2.8
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                STATIC_SSR + DYNAMIC_CLIENT
              </p>
            </div>
          </section>

          <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <Network className="h-4 w-4 text-primary" /> PFaaS Architecture Blueprint v4.2
            </div>
            <p className="mt-1 tabular-nums">
              Schema: v4.2.8 · Kernel: micro-frontend-runtime-nitro · Active tenants:{" "}
              {liveTenantCount} enclave{liveTenantCount === 1 ? "" : "s"} · Catalog:{" "}
              {catalogStats.total} sellable modules
            </p>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pillars, surfaces, IDs…"
                className="ps-9"
                aria-label="Search architecture pillars"
              />
            </div>

            {filtered.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <Building2 className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">No pillars found</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try a different search term.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {filtered.map((p) => (
                  <Card key={p.id} className="transition-shadow hover:shadow-md">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <p.icon className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold">{p.title}</h3>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {p.id}
                              </Badge>
                              <Badge
                                variant={
                                  p.status === "active"
                                    ? "secondary"
                                    : p.status === "beta"
                                      ? "outline"
                                      : "destructive"
                                }
                                className="text-[10px]"
                              >
                                {p.status}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {p.modules.map((m) => (
                                <Badge key={m} variant="secondary" className="text-[10px]">
                                  {m}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                          {p.statusCode}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Quick stats — synchronized with live registry & tenant store */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Composition</span>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Rendering</span>
                  <span className="font-medium">STATIC_SSR + DYNAMIC_CLIENT</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Runtime</span>
                  <span className="font-medium">micro-frontend-runtime-nitro</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Kernel</span>
                  <span className="font-mono font-medium">v4.2.8</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tenant enclaves</span>
                  <span className="font-medium tabular-nums">{liveTenantCount} active</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Catalog Distribution</span>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Core modules</span>
                  <span className="font-medium tabular-nums">{catalogStats.core} active</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Optional modules</span>
                  <span className="font-medium tabular-nums">{catalogStats.optional} add-ons</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Deprecated</span>
                  <span className="font-medium tabular-nums">{catalogStats.deprecated}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Total catalog modules</span>
                  <span className="font-medium tabular-nums">{catalogStats.total}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Compliance</span>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> SOC 2 Type II
                  </span>
                  <span className="font-medium">Certified</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> SEC 17a-4
                  </span>
                  <span className="font-medium">Compliant</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Database className="h-3 w-3 text-amber-600 dark:text-amber-400" /> WORM store
                  </span>
                  <span className="font-medium">Enabled</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <GitBranch className="h-3 w-3" /> Schema hash
                  </span>
                  <span className="font-mono text-[10px]">0x9f4a...21c4</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
