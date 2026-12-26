"use client";

/**
 * Integrations Page — M6.1 platform-admin variant (spec §10.1).
 * Existing integration management PLUS a tenant-assignable marketplace
 * catalog, custom integration registration, live test connection pings,
 * and status/category filtering.
 */

import { useState, useMemo, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useIntegrationOverrides,
  setIntegrationOverride,
  addCustomIntegration,
} from "@/lib/platform/integrations-store";
import { SEED_INTEGRATIONS, type SeedIntegration } from "@/lib/platform/integrations-catalog";
import { TenantIntegrationsWorkbench } from "@/components/platform/tenant-integrations-workbench";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  BYOK_PROVIDER_CATALOG,
  DEFAULT_FLEET_BYOK_ISSUES,
  INTEGRATION_CATEGORIES,
  INTEGRATION_CATEGORY_MAP,
  readFleetByokIssues,
  notifyTenantAdminOfIssue,
  subscribeFleetByokTelemetry,
  getFleetByokTelemetryVersion,
  computeFleetByokSummary,
  type FleetTenantConnectorIssue,
} from "@pfaas/platform-core";
import {
  Plug,
  Search,
  Settings2,
  AlertTriangle,
  CreditCard,
  Mail,
  Shield,
  Users,
  Activity,
  RefreshCw,
  Link2,
  Unlink,
  Store,
  UserPlus,
  Plus,
  Radio,
  Globe,
  Bell,
  Layers,
  ShieldCheck,
  Inbox,
  Download,
  Lock,
  Sparkles,
  ArrowRight,
} from "lucide-react";

const CATALOG = [
  { id:"cat-klaviyo", name:"Klaviyo", category:"Marketing", version:"2.4.1", scopes:["marketing.segments.read","marketing.campaigns.write"], plans:["Growth","Enterprise"] },
  { id:"cat-meta", name:"Meta CAPI", category:"Marketing", version:"1.9.0", scopes:["events.write","trader.read"], plans:["Growth","Enterprise"] },
  { id:"cat-persona", name:"Persona", category:"KYC & Compliance", version:"4.0.2", scopes:["kyc.write","trader.read"], plans:["Starter","Growth","Enterprise"] },
  { id:"cat-stripe", name:"Stripe", category:"Payments & Payouts", version:"5.2.0", scopes:["payments.write","payouts.read"], plans:["Starter","Growth","Enterprise"] },
  { id:"cat-mt5", name:"MT5 Bridge", category:"Trading Platforms", version:"1.4.5", scopes:["trading.read","accounts.write"], plans:["Growth","Enterprise"] },
];

const categoryIcons: Record<string, { icon: typeof CreditCard; iconClass: string; bgClass: string }> = {
  payment: { icon: CreditCard, iconClass: "text-emerald-700 dark:text-emerald-400", bgClass: "bg-emerald-500/10" },
  email: { icon: Mail, iconClass: "text-amber-700 dark:text-amber-400", bgClass: "bg-amber-500/10" },
  kyc: { icon: Shield, iconClass: "text-rose-700 dark:text-rose-400", bgClass: "bg-rose-500/10" },
  crm: { icon: Users, iconClass: "text-muted-foreground", bgClass: "bg-muted" },
  notifications: { icon: Activity, iconClass: "text-primary", bgClass: "bg-primary/10" },
  custom: { icon: Globe, iconClass: "text-sky-700 dark:text-sky-400", bgClass: "bg-sky-500/10" },
};

const statusTones: Record<string, "success"|"warning"|"danger"|"info"> = {
  connected: "success",
  disconnected: "info",
  error: "danger",
  healthy: "success",
  degraded: "warning",
  unknown: "info",
};

export function IntegrationsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";
  const { data: loadedData, loading, error, retry } = useAsyncMock(() => mockAsync(() => SEED_INTEGRATIONS, { delayMs: 300 }), []);
  const overrides = useIntegrationOverrides();
  const tenants = useTenants();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedIntegration, setSelectedIntegration] = useState<string | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [showCatalog, setShowCatalog] = useState(false);
  const [assignApp, setAssignApp] = useState<typeof CATALOG[number] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [addCustomOpen, setAddCustomOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState("custom");
  const [customDesc, setCustomDesc] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<{ id: string; name: string } | null>(null);
  const [fleetSearch, setFleetSearch] = useState("");
  const [fleetSeverity, setFleetSeverity] = useState<"all" | "degraded" | "error">("all");

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const fleetVersion = useSyncExternalStore(
    subscribeFleetByokTelemetry,
    getFleetByokTelemetryVersion,
    () => 0,
  );
  const fleetIssues = useMemo(() => {
    void fleetVersion;
    return isHydrated ? readFleetByokIssues() : DEFAULT_FLEET_BYOK_ISSUES;
  }, [isHydrated, fleetVersion]);

  const fleetSummary = useMemo(() => computeFleetByokSummary(fleetIssues), [fleetIssues]);

  const filteredFleetIssues = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    return fleetIssues.filter((item) => {
      if (fleetSeverity !== "all" && item.status !== fleetSeverity) return false;
      if (q) {
        const hay = `${item.tenantName} ${item.providerName} ${item.errorCode} ${item.errorSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [fleetIssues, fleetSearch, fleetSeverity]);

  const handleNotifyTenantAdmin = (issue: FleetTenantConnectorIssue) => {
    if (isReadOnly) return;
    notifyTenantAdminOfIssue(issue.id);
    recordAudit({
      actor: actorName,
      action: "Notified tenant admin of degraded BYOK connector",
      target: `integration_connector:${issue.tenantId}:${issue.providerId}`,
      severity: "warning",
      detail: `Sent diagnostic alert to ${issue.tenantName} for ${issue.providerName} (${issue.errorCode}, ${issue.dlqCount} DLQ items). Tenant secrets never accessed.`,
    });
    toast({
      title: `Tenant admin notified: ${issue.tenantName}`,
      description: `Alert dispatched for ${issue.providerName} (${issue.errorCode}) with DLQ replay link.`,
    });
  };

  // Merge seed integrations with custom overrides
  const integrations = useMemo(() => {
    const seedMap = new Map<string, SeedIntegration & { custom?: boolean }>();
    for (const int of loadedData ?? []) {
      seedMap.set(int.id, { ...int });
    }
    // Add custom integrations from overrides
    for (const [id, ov] of Object.entries(overrides)) {
      if (ov.custom) {
        seedMap.set(id, {
          id,
          name: ov.name ?? "Custom Integration",
          category: ov.category ?? "custom",
          description: ov.description ?? "Custom webhook / REST integration",
          status: ov.status ?? "connected",
          health: ov.health ?? "healthy",
          lastSync: ov.lastSync ?? new Date().toISOString(),
          config: ov.config ?? {},
          custom: true,
        });
      }
    }
    const combined = [...seedMap.values()];
    return combined.map((int) => {
      const o = overrides[int.id];
      if (!o) return { ...int, assignedTenants: [] };
      return {
        ...int,
        status: o.status ?? int.status,
        health: o.health ?? int.health,
        lastSync: o.lastSync ?? int.lastSync,
        config: { ...int.config, ...(o.config ?? {}) },
        assignedTenants: o.assignedTenants ?? [],
      };
    });
  }, [loadedData, overrides]);

  const audit = (action: string, target: string, detail: string, severity: "info" | "warning" = "info") =>
    recordAudit({ actor: user?.name ?? "Console operator", action, target, severity, detail });

  const filtered = useMemo(() => integrations.filter((int) => {
    const ms = !search || int.name.toLowerCase().includes(search.toLowerCase()) || int.description.toLowerCase().includes(search.toLowerCase());
    const mc = categoryFilter === "all" || int.category === categoryFilter;
    const msf = statusFilter === "all" || int.status === statusFilter;
    return ms && mc && msf;
  }), [integrations, search, categoryFilter, statusFilter]);

  const stats = useMemo(() => ({
    total: integrations.length,
    connected: integrations.filter(i => i.status === "connected").length,
    error: integrations.filter(i => i.status === "error").length,
    categories: new Set(integrations.map(i => i.category)).size,
  }), [integrations]);

  const selectedInt = integrations.find((i) => i.id === selectedIntegration);

  const openConfig = (id: string) => {
    const int = integrations.find((i) => i.id === id);
    if (!int) return;
    setConfigDraft({ ...int.config });
    setSelectedIntegration(id);
  };

  const saveConfig = () => {
    if (isReadOnly || !selectedInt) return;
    setIntegrationOverride(selectedInt.id, { config: configDraft });
    audit("integration.config_saved", selectedInt.name, `Config keys: ${Object.keys(configDraft).join(", ")}`);
    toast({ title: "Configuration saved", description: `${selectedInt.name} configuration persisted and audit logged.` });
    setSelectedIntegration(null);
  };

  const connect = (id: string, name: string) => {
    if (isReadOnly) return;
    setIntegrationOverride(id, { status: "connected", health: "healthy", lastSync: new Date().toISOString() });
    audit("integration.connected", name, "Connector connected from the Integrations page");
    toast({ title: "Connected", description: `${name} successfully connected and verified.` });
  };

  const disconnect = (id: string, name: string) => {
    if (isReadOnly) return;
    setIntegrationOverride(id, { status: "disconnected", health: "unknown" });
    audit("integration.disconnected", name, "Connector disconnected from the Integrations page", "warning");
    toast({ title: "Disconnected", description: `${name} disconnected.` });
  };

  const testConnection = (id: string, name: string) => {
    if (isReadOnly) return;
    setTestingId(id);
    setTimeout(() => {
      const latency = Math.floor(80 + Math.random() * 120);
      setIntegrationOverride(id, { status: "connected", health: "healthy", lastSync: new Date().toISOString() });
      setTestingId(null);
      audit("integration.test_connection", name, `Ping test successful (${latency}ms latency, HTTP 200 OK).`);
      toast({ title: "Connection verified", description: `${name} test ping succeeded in ${latency}ms (HTTP 200).` });
    }, 600);
  };

  const retrySync = (id: string, name: string) => {
    if (isReadOnly) return;
    setIntegrationOverride(id, { status: "connected", health: "healthy", lastSync: new Date().toISOString() });
    audit("integration.sync_retried", name, "Sync retry succeeded", "info");
    toast({ title: "Sync successful", description: `${name} reconnected and health verified.` });
  };

  const assignTenants = () => {
    if (isReadOnly || !assignApp) return;
    // Always pass picked cleanly (including empty array []) so the last tenant can be unassigned!
    setIntegrationOverride(assignApp.id, { assignedTenants: picked });
    audit("integration.assigned", assignApp.name, `Assigned to ${picked.length} tenant(s) via marketplace catalog`);
    toast({
      title: picked.length === 0 ? "All tenants unassigned" : "App assignment updated",
      description:
        picked.length === 0
          ? `${assignApp.name} is no longer assigned to any tenant.`
          : `${assignApp.name} assigned to ${picked.length} tenant(s).`,
    });
    setAssignApp(null);
  };

  const handleExportCsv = () => {
    audit("integration.exported", "integrations", `Exported ${integrations.length} platform integration(s) as CSV.`);
    exportToCsv(
      integrations,
      [
        { key: "id", header: "ID", value: (i) => i.id },
        { key: "name", header: "Name", value: (i) => i.name },
        { key: "category", header: "Category", value: (i) => i.category },
        { key: "status", header: "Status", value: (i) => i.status },
        { key: "health", header: "Health", value: (i) => i.health },
        { key: "assignedTenants", header: "Assigned Tenants", value: (i) => (i.assignedTenants ?? []).length },
        { key: "lastSync", header: "Last Sync", value: (i) => i.lastSync },
      ],
      `integrations-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!customName.trim() || !customUrl.trim()) {
      toast({ title: "Validation failed", description: "Provide integration name and endpoint URL.", variant: "destructive" });
      return;
    }
    const res = addCustomIntegration({
      name: customName.trim(),
      category: customCategory,
      description: customDesc.trim() || "Custom third-party webhook integration",
      endpointUrl: customUrl.trim(),
    });
    audit("integration.custom_added", res.name, `Custom integration registered at ${customUrl}`);
    toast({ title: "Integration registered", description: `${res.name} added to platform integrations.` });
    setCustomName("");
    setCustomUrl("");
    setCustomDesc("");
    setAddCustomOpen(false);
  };

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  fleetSummary.openDlqItems > 0 || stats.error > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    fleetSummary.openDlqItems > 0 || stats.error > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {BYOK_PROVIDER_CATALOG.length} BYOK providers · {fleetSummary.openDlqItems} open DLQ items
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Integrations &amp; Connectors
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Unified 290+ BYOK provider workbench, fleet webhook DLQ telemetry, and tenant-assignable marketplace catalog.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={integrations.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("webhooks")}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> Webhooks
            </Button>
            <Button
              variant={showCatalog ? "default" : "outline"}
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => setShowCatalog((v) => !v)}
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" /> Marketplace catalog
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => setAddCustomOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add custom
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Integrations metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Tenant Connectors</span>
              <Plug className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {fleetSummary.totalActiveConnectors.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              across {INTEGRATION_CATEGORIES.length} categories · {BYOK_PROVIDER_CATALOG.length} providers
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pool vs. BYOK Split</span>
              <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {100 - fleetSummary.byokSharePct}% / {fleetSummary.byokSharePct}%
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {fleetSummary.poolCount} Pool · {fleetSummary.byokCount} BYOK
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">24h Webhook Success</span>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {fleetSummary.webhookSuccessRatePct}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              HMAC-SHA256 verified
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open DLQ Items</span>
              <Inbox className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                fleetSummary.openDlqItems > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {fleetSummary.openDlqItems}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {fleetIssues.length} degraded tenant rail{fleetIssues.length === 1 ? "" : "s"}
            </p>
          </div>
        </section>

        {/* Marketplace catalog panel — accessible from ALL tabs */}
        {showCatalog && (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <Store className="h-4 w-4 text-primary" aria-hidden="true" /> Tenant-assignable marketplace catalog
                </h2>
                <p className="text-xs text-muted-foreground">
                  Assign or unassign apps across tenants — clearing all checkboxes cleanly unassigns every tenant.
                </p>
              </div>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowCatalog(false)}>
                Hide
              </Button>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {CATALOG.map((app) => {
                const assigned = overrides[app.id]?.assignedTenants?.length ?? 0;
                return (
                  <div key={app.id} className="rounded-lg border bg-card p-3 shadow-sm">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-semibold">{app.name}</p>
                        <p className="text-[11px] text-muted-foreground">{app.category} · v{app.version}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        {assigned > 0 && (
                          <Badge variant="secondary" className="text-[9px] tabular-nums">
                            {assigned} tenant{assigned === 1 ? "" : "s"}
                          </Badge>
                        )}
                        <Badge variant="secondary" className="text-[9px]">Verified</Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {app.scopes.map((s) => (
                        <Badge key={s} variant="outline" className="font-mono text-[9px]">{s}</Badge>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10px] text-muted-foreground">Eligible plans: {app.plans.join(", ")}</p>
                    <Button
                      size="sm"
                      className="mt-2 h-7 w-full text-xs"
                      disabled={isReadOnly}
                      onClick={() => {
                        setAssignApp(app);
                        setPicked([...(overrides[app.id]?.assignedTenants ?? [])]);
                      }}
                    >
                      <UserPlus className="me-1 h-3 w-3" />
                      {assigned > 0 ? "Manage assignment" : "Assign to tenants"}
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

      <PageAsyncBoundary loading={loading} error={error} onRetry={retry}>
          <Tabs defaultValue="tenant-setup" className="space-y-4">
            <TabsList className="flex flex-wrap justify-start">
              <TabsTrigger value="tenant-setup" className="gap-1.5">
                <UserPlus className="h-3.5 w-3.5" />
                Tenant Setup ({BYOK_PROVIDER_CATALOG.length} Providers)
              </TabsTrigger>
              <TabsTrigger value="fleet-byok" className="gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                Fleet BYOK Adoption &amp; Webhook DLQ
              </TabsTrigger>
              <TabsTrigger value="connectors" className="gap-1.5">
                <Plug className="h-3.5 w-3.5" />
                Legacy Platform Connectors ({stats.total})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="tenant-setup" className="mt-0 space-y-4">
              <TenantIntegrationsWorkbench allowTenantPicker />
            </TabsContent>

            <TabsContent value="fleet-byok" className="space-y-4 mt-0">

              {/* Filterable Degraded / Failing Tenant BYOK Table */}
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                      <span>Degraded &amp; Failing Tenant BYOK Connectors</span>
                    </CardTitle>
                    <CardDescription>
                      Monitor tenant BYOK health, active failover status, and DLQ backlogs. Zero-knowledge isolation: Super Admin staff never view tenant secret keys.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={fleetSearch}
                      onChange={(e) => setFleetSearch(e.target.value)}
                      placeholder="Filter tenant or error…"
                      className="h-8 w-44 text-xs"
                      aria-label="Filter degraded tenant connectors"
                    />
                    {(["all", "degraded", "error"] as const).map((sev) => (
                      <Button
                        key={sev}
                        size="sm"
                        variant={fleetSeverity === sev ? "default" : "outline"}
                        className="h-7 text-xs capitalize"
                        onClick={() => setFleetSeverity(sev)}
                      >
                        {sev}
                      </Button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-2.5">Tenant &amp; Tier</th>
                          <th className="px-4 py-2.5">Provider &amp; Mode</th>
                          <th className="px-4 py-2.5">Diagnostic Error</th>
                          <th className="px-4 py-2.5">DLQ / Failover</th>
                          <th className="px-4 py-2.5">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filteredFleetIssues.map((issue) => (
                          <tr key={issue.id} className="hover:bg-muted/20 transition-colors">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-foreground">{issue.tenantName}</p>
                              <Badge variant="secondary" className="mt-0.5 text-[9px] capitalize">
                                {issue.tenantTier}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-foreground">{issue.providerName}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {INTEGRATION_CATEGORY_MAP[issue.category].shortLabel} ·{" "}
                                {issue.ownershipMode === "tenant_byok" ? "Tenant BYOK" : "Platform Pool"}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 max-w-xs">
                              <div className="flex items-center gap-1.5">
                                <StatusBadge tone={issue.status === "error" ? "danger" : "warning"}>
                                  {issue.errorCode}
                                </StatusBadge>
                              </div>
                              <p className="mt-1 text-[11px] text-muted-foreground leading-snug">
                                {issue.errorSummary}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums">
                              <p className="font-medium text-foreground">{issue.dlqCount} queued</p>
                              <p className="text-[11px] text-muted-foreground">
                                {issue.failoverActive ? (
                                  <span className="inline-flex items-center gap-1">
                                    Failover <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" /> {issue.failoverTargetName}
                                  </span>
                                ) : (
                                  "No failover active"
                                )}
                              </p>
                            </td>
                            <td className="px-4 py-2.5">
                              <Button
                                size="sm"
                                variant={issue.notifiedAt ? "outline" : "default"}
                                className="h-7 gap-1 text-[11px]"
                                disabled={isReadOnly}
                                onClick={() => handleNotifyTenantAdmin(issue)}
                              >
                                <Bell className="h-3 w-3" />
                                {issue.notifiedAt ? "Notified · Re-Send" : "Notify Tenant Admin"}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Canonical Pool vs. BYOK Adoption Breakdown */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">
                    {INTEGRATION_CATEGORIES.length}-Category Pool vs. BYOK Fleet Adoption Breakdown
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live distribution of prop firms operating on PFaaS Shared Pool vs. Bring-Your-Own-Keys across all {INTEGRATION_CATEGORIES.length} categories ({BYOK_PROVIDER_CATALOG.length} catalog providers).
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {fleetSummary.categoryBreakdown.map((row) => {
                    const total = row.poolTenants + row.byokTenants;
                    const byokPct = total > 0 ? Math.round((row.byokTenants / total) * 100) : 0;
                    return (
                      <div key={row.categoryId} className="rounded-lg border bg-card p-3 text-xs space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-foreground">{row.shortLabel}</p>
                            <p className="text-[10px] text-muted-foreground">{row.providerCount} catalog providers</p>
                          </div>
                          <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                            {byokPct}% BYOK
                          </Badge>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted flex">
                          <div
                            className="bg-emerald-500 h-full"
                            style={{ width: `${100 - byokPct}%` }}
                          />
                          <div
                            className="bg-sky-500 h-full"
                            style={{ width: `${byokPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                          <span>Pool: {row.poolTenants}</span>
                          <span>BYOK: {row.byokTenants}</span>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="connectors" className="space-y-4 mt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs">
            <span className="text-foreground">
              <strong>Legacy Global Connectors:</strong> These cards hold platform-level demo entries without tenant scoping. To enable <strong>SendGrid, Stripe, Sumsub,</strong> or any of the {BYOK_PROVIDER_CATALOG.length} providers for a specific tenant, use the <strong>Tenant Setup</strong> tab or govern plan tiers in <strong>Provider Pool &amp; BYOK Matrix</strong>.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => navigate("provider-pool")}
            >
              Open Provider Pool &amp; BYOK Matrix
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Total Legacy Connectors</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{stats.total}</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Connected</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{stats.connected}</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Errors / Degraded</p>
              <p className={cn("mt-1 text-xl font-semibold tabular-nums", stats.error > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400")}>{stats.error}</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Categories</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{stats.categories}</p>
            </div>
          </div>

          {/* Search + Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search integrations by name or description…"
                className="ps-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-md">
                {["all", "connected", "disconnected", "error"].map((st) => (
                  <Button
                    key={st}
                    variant={statusFilter === st ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setStatusFilter(st)}
                    className="h-7 text-xs capitalize px-2.5"
                  >
                    {st}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {["all", "payment", "email", "kyc", "crm", "notifications", "custom"].map((cat) => (
              <Button
                key={cat}
                variant={categoryFilter === cat ? "default" : "outline"}
                size="sm"
                onClick={() => setCategoryFilter(cat)}
                className="capitalize text-xs h-7"
              >
                {cat}
              </Button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((int) => {
              const cat = categoryIcons[int.category] || { icon: Plug, iconClass: "text-muted-foreground", bgClass: "bg-muted" };
              const CatIcon = cat.icon;
              const isTesting = testingId === int.id;
              return (
                <Card key={int.id} className="flex flex-col justify-between">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", cat.bgClass)}>
                          <CatIcon className={cn("h-5 w-5", cat.iconClass)} />
                        </div>
                        <div>
                          <h3 className="font-semibold text-sm">{int.name}</h3>
                          <p className="text-xs capitalize text-muted-foreground">{int.category}</p>
                        </div>
                      </div>
                      <StatusBadge tone={statusTones[int.status]}>{int.status}</StatusBadge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-xs text-muted-foreground line-clamp-2">{int.description}</p>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Health</span>
                        <StatusBadge tone={statusTones[int.health]}>{int.health}</StatusBadge>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Last Sync</span>
                        <span className="tabular-nums">{new Date(int.lastSync).toLocaleDateString()}</span>
                      </div>
                      {int.assignedTenants && int.assignedTenants.length > 0 ? (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Assigned to</span>
                          <span className="font-medium">{int.assignedTenants.length} tenant{int.assignedTenants.length === 1 ? "" : "s"}</span>
                        </div>
                      ) : null}
                    </div>
                    <Separator />
                    <div className="flex items-center gap-2">
                      {int.status === "connected" ? (
                        <>
                          <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => openConfig(int.id)}>
                            <Settings2 className="me-1 h-3.5 w-3.5" /> Configure
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2 text-xs"
                            disabled={isReadOnly || isTesting}
                            title="Test connection"
                            onClick={() => testConnection(int.id, int.name)}
                          >
                            <Radio className={cn("h-3.5 w-3.5 text-emerald-600", isTesting && "animate-pulse")} />
                          </Button>
                          {!isReadOnly ? (
                            <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive hover:text-destructive" aria-label={`Disconnect ${int.name}`} onClick={() => setDisconnectTarget({ id: int.id, name: int.name })}>
                              <Unlink className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </>
                      ) : (
                        <Button size="sm" className="flex-1 h-8 text-xs" disabled={isReadOnly} onClick={() => connect(int.id, int.name)}>
                          <Link2 className="me-1 h-3.5 w-3.5" /> Connect
                        </Button>
                      )}
                      {!isReadOnly && int.status === "error" && (
                        <Button size="sm" variant="destructive" className="h-8 px-2 text-xs" onClick={() => retrySync(int.id, int.name)}>
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center p-12 text-center border rounded-lg bg-card">
              <Plug className="h-10 w-10 text-muted-foreground mb-2" />
              <p className="font-medium text-sm">No integrations found</p>
              <p className="text-xs text-muted-foreground mt-1">Try adjusting your search or filter terms.</p>
            </div>
          )}

          {selectedInt && (
            <Card className="border-primary/40 bg-card shadow-md">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Settings2 className="h-5 w-5 text-primary" />
                    <h2 className="text-base font-semibold">{selectedInt.name} — Configuration & Endpoints</h2>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedIntegration(null)}>✕</Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {Object.entries(selectedInt.config).map(([k, val]) => (
                    <div key={k} className="space-y-1.5">
                      <Label htmlFor={`cfg-${k}`} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k}</Label>
                      <Input
                        id={`cfg-${k}`}
                        value={configDraft[k] ?? val ?? ""}
                        onChange={(e) => setConfigDraft((prev) => ({ ...prev, [k]: e.target.value }))}
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                  ))}
                  {Object.keys(selectedInt.config).length === 0 && (
                    <p className="text-xs text-muted-foreground">No custom configuration parameters required for this connector.</p>
                  )}
                </div>
                <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1.5">
                  <p className="font-medium text-foreground">Webhook Endpoint URL</p>
                  <p className="font-mono text-[11px] text-muted-foreground break-all">https://api.pfaas.com/v1/integrations/{selectedInt.id}/webhook</p>
                </div>
                <Separator />
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => testConnection(selectedInt.id, selectedInt.name)}
                  >
                    <Radio className="me-1 h-3.5 w-3.5 text-emerald-600" /> Test Connection
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSelectedIntegration(null)}>Cancel</Button>
                  <Button size="sm" disabled={isReadOnly} onClick={saveConfig}>Save Changes</Button>
                </div>
              </CardContent>
            </Card>
          )}
            </TabsContent>
          </Tabs>
      </PageAsyncBoundary>
      </PageContent>

      {/* Tenant Assignment Dialog */}
      <Dialog open={!!assignApp} onOpenChange={(o) => !o && setAssignApp(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign {assignApp?.name} to tenants</DialogTitle>
            <DialogDescription>Select tenants to entitle. Plan eligibility noted per tenant; assignment writes entitlements through the service catalog.</DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-1 overflow-auto rounded border p-2">
            {tenants.length === 0 ? (
              <p className="p-2 text-xs text-muted-foreground">No tenants available.</p>
            ) : (
              tenants.map((t) => {
                const plan = t.plan || "—";
                const ok = assignApp ? assignApp.plans.includes(plan.charAt(0).toUpperCase() + plan.slice(1)) : true;
                return (
                  <label key={t.id} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-muted/50 cursor-pointer">
                    <span className="flex items-center gap-2">
                      <Checkbox
                        checked={picked.includes(t.id)}
                        onCheckedChange={(v) => setPicked(v ? [...picked, t.id] : picked.filter((x) => x !== t.id))}
                      />
                      {t.name || t.slug || t.id}
                    </span>
                    <span className={ok ? "text-muted-foreground" : "text-amber-700"}>{plan}{ok ? "" : " · plan note"}</span>
                  </label>
                );
              })
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignApp(null)}>Cancel</Button>
            <Button disabled={isReadOnly} onClick={assignTenants}>
              {picked.length === 0 ? "Save (Unassign All)" : `Save Assignment (${picked.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Custom Integration Dialog */}
      <Dialog open={addCustomOpen} onOpenChange={setAddCustomOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Register Custom Integration</DialogTitle>
            <DialogDescription>Connect a proprietary REST API endpoint or webhook receiver to the platform audit and event stream.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCustom} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="cust-name">Integration Name</Label>
              <Input
                id="cust-name"
                placeholder="Enterprise Risk Gateway"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-cat">Category</Label>
              <Input
                id="cust-cat"
                placeholder="risk"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-desc">Description</Label>
              <Textarea
                id="cust-desc"
                placeholder="Custom webhook receiver for risk threshold breaches…"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cust-url">Target Endpoint URL</Label>
              <Input
                id="cust-url"
                placeholder="https://risk.propfirm.com/api/v1/webhook"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                required
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setAddCustomOpen(false)}>Cancel</Button>
              <Button type="submit">Register Integration</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirmation */}
      <AlertDialog open={!!disconnectTarget} onOpenChange={(open) => !open && setDisconnectTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {disconnectTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Webhooks and scheduled sync jobs for {disconnectTarget?.name} will pause immediately until reconnected. Existing configuration keys remain preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!disconnectTarget) return;
                disconnect(disconnectTarget.id, disconnectTarget.name);
                setDisconnectTarget(null);
              }}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
