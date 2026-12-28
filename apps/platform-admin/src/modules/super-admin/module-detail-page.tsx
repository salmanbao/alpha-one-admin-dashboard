"use client";

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DrawerCopyButton, DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { useKillSwitches, toggleKillSwitch } from "@/lib/platform/module-kill-switch-store";
import { useTenants, updateTenant } from "@/lib/platform/tenant-store";
import { getModuleGovernanceViews } from "@/lib/platform/module-catalog";
import { useConfigEcosystem } from "@/lib/platform/config-ecosystem-store";
import { useConsoleStore, recordAudit } from "@/lib/platform/console-store";
import { useRoles } from "@/lib/platform/role-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  getModuleDependents,
  isPlatformKernelModule,
} from "@/lib/platform/module-settings-schemas";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Blocks,
  Building2,
  Compass,
  Download,
  GitBranch,
  History,
  LayoutGrid,
  Lock,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

function roleGrantsPermission(rolePerms: string[], requiredPerm: string): boolean {
  if (rolePerms.includes("*")) return true;
  if (rolePerms.includes(requiredPerm)) return true;
  return rolePerms.some(
    (p) => p.endsWith(".*") && requiredPerm.startsWith(p.slice(0, -1)),
  );
}

function formatPermCheck(perm?: string | string[]): string {
  if (!perm) return "Authenticated";
  return Array.isArray(perm) ? perm.join(" | ") : perm;
}

function downloadJsonFile(filename: string, payload: unknown) {
  if (typeof window === "undefined") return;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ModuleDetailPage({ params }: { params?: Record<string, string> }) {
  const { navigate, user, isImpersonating } = usePlatform();
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const [confirmKillSwitchOpen, setConfirmKillSwitchOpen] = useState(false);
  const [sidebarQuery, setSidebarQuery] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  // Kernel Routes & Navigation filters
  const [routeQuery, setRouteQuery] = useState("");
  const [routeGroupFilter, setRouteGroupFilter] = useState("all");

  // Kernel RBAC filter
  const [permQuery, setPermQuery] = useState("");

  // Tenant Entitlements filters
  const [tenantQuery, setTenantQuery] = useState("");
  const [tenantPlanFilter, setTenantPlanFilter] = useState("all");
  const [tenantStateFilter, setTenantStateFilter] = useState<"all" | "enabled" | "disabled">("all");

  const allModules = moduleRegistry.getAll();
  const moduleId = params?.module;
  const selectedModule = useMemo(
    () =>
      (moduleId ? allModules.find((m) => m.manifest.id === moduleId) : undefined) ??
      allModules[0],
    [allModules, moduleId],
  );

  const activeId = selectedModule?.manifest.id ?? "";
  const activeName = selectedModule?.manifest.name ?? "Unknown Module";
  const isKernel = isPlatformKernelModule(activeId);

  const killSwitches = useKillSwitches();
  const killSwitchRecord = killSwitches.find((k) => k.moduleId === activeId);
  const fleetDisabled = !isKernel && (killSwitchRecord?.disabled ?? false);

  const configEcosystem = useConfigEcosystem();
  const consoleStore = useConsoleStore();
  const platformRoles = useRoles("platform");
  const tenants = useTenants();
  const nonPlatformTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const entitledCount = useMemo(
    () => nonPlatformTenants.filter((t) => t.enabledModules.includes(activeId)).length,
    [nonPlatformTenants, activeId],
  );
  const adoptionPct =
    nonPlatformTenants.length > 0
      ? Math.round((entitledCount / nonPlatformTenants.length) * 100)
      : 0;

  const manifest = selectedModule?.manifest;
  const widgets = selectedModule?.widgets ?? [];
  const routes = useMemo(() => selectedModule?.routes ?? [], [selectedModule]);
  const navigationItems = useMemo(() => {
    const navRoot = selectedModule?.navigation?.[0];
    return navRoot?.children ?? [];
  }, [selectedModule]);

  const permissions = useMemo(() => manifest?.permissions ?? [], [manifest]);
  const dependencies = useMemo(() => manifest?.dependencies ?? [], [manifest]);
  const dependents = useMemo(
    () => getModuleDependents(activeId, allModules),
    [activeId, allModules],
  );
  const governanceViews = useMemo(
    () => getModuleGovernanceViews(activeId),
    [activeId],
  );

  const moduleOverrides = useMemo(
    () =>
      Object.values(configEcosystem.moduleSettings).filter(
        (ov) => ov.moduleId === activeId,
      ),
    [configEcosystem.moduleSettings, activeId],
  );

  const navGroupCounts = useMemo(() => {
    const map = new Map<string, typeof navigationItems>();
    for (const item of navigationItems) {
      const grp = item.group ?? "General";
      const list = map.get(grp) ?? [];
      list.push(item);
      map.set(grp, list);
    }
    return Array.from(map.entries());
  }, [navigationItems]);

  const filteredSidebarModules = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return allModules;
    return allModules.filter(
      (m) =>
        m.manifest.name.toLowerCase().includes(q) ||
        m.manifest.id.toLowerCase().includes(q) ||
        (m.manifest.category ?? "").toLowerCase().includes(q),
    );
  }, [allModules, sidebarQuery]);

  const navLookupByView = useMemo(() => {
    const map = new Map<string, (typeof navigationItems)[number]>();
    for (const item of navigationItems) {
      if (item.href) map.set(item.href, item);
    }
    return map;
  }, [navigationItems]);

  const filteredRoutes = useMemo(() => {
    const q = routeQuery.trim().toLowerCase();
    return routes.filter((r) => {
      const navItem = navLookupByView.get(r.viewId);
      const grp = navItem?.group ?? "Other / Detail";
      if (routeGroupFilter !== "all" && grp !== routeGroupFilter) return false;
      if (!q) return true;
      return (
        r.label.toLowerCase().includes(q) ||
        r.viewId.toLowerCase().includes(q) ||
        grp.toLowerCase().includes(q) ||
        formatPermCheck(r.permission).toLowerCase().includes(q)
      );
    });
  }, [routes, navLookupByView, routeGroupFilter, routeQuery]);

  const filteredPermissions = useMemo(() => {
    const q = permQuery.trim().toLowerCase();
    if (!q) return permissions;
    return permissions.filter(
      (p) =>
        p.id.toLowerCase().includes(q) ||
        p.label.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q),
    );
  }, [permissions, permQuery]);

  const filteredTenants = useMemo(() => {
    const q = tenantQuery.trim().toLowerCase();
    return nonPlatformTenants.filter((t) => {
      const enabled = t.enabledModules.includes(activeId);
      if (tenantPlanFilter !== "all" && t.plan !== tenantPlanFilter) return false;
      if (tenantStateFilter === "enabled" && !enabled) return false;
      if (tenantStateFilter === "disabled" && enabled) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.domain.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [nonPlatformTenants, activeId, tenantPlanFilter, tenantStateFilter, tenantQuery]);

  const moduleAudit = useMemo(() => {
    return consoleStore.audit
      .filter((ev) => {
        const targetMatch = ev.target?.includes(activeId) ?? false;
        const actionMatch =
          ev.action.startsWith("module.") || ev.action.startsWith("module_settings.");
        return targetMatch || (isKernel && ev.action.startsWith("console.")) || (actionMatch && ev.detail?.toLowerCase().includes(activeId.toLowerCase()));
      })
      .slice(0, 40);
  }, [consoleStore.audit, activeId, isKernel]);

  const handleToggleKillSwitch = (reason?: string) => {
    if (!selectedModule || isKernel || isReadOnly) return;
    const nextDisabled = !fleetDisabled;
    const res = toggleKillSwitch(activeId, activeName, nextDisabled, {
      id: user.id,
      name: user.name,
    });
    recordAudit({
      actor: user.name,
      action: nextDisabled ? "module.kill_switch_engaged" : "module.kill_switch_released",
      target: activeId,
      severity: nextDisabled ? "critical" : "info",
      detail: `${nextDisabled ? "Engaged" : "Released"} fleet kill switch for ${activeName}${reason ? ` — reason: ${reason}` : ""}`,
    });
    toast({ title: res.title, description: res.description });
  };

  const handleToggleTenantEntitlement = (tenantId: string, currentlyEnabled: boolean) => {
    if (isReadOnly || isKernel) return;
    const target = tenants.find((t) => t.id === tenantId);
    if (!target || !selectedModule) return;
    const nextModules = currentlyEnabled
      ? target.enabledModules.filter((id) => id !== activeId)
      : Array.from(new Set([...target.enabledModules, activeId]));
    updateTenant(tenantId, { enabledModules: nextModules });
    recordAudit({
      actor: user.name,
      action: currentlyEnabled ? "module.tenant_revoked" : "module.tenant_granted",
      target: `${tenantId}:${activeId}`,
      tenantId,
      severity: currentlyEnabled ? "warning" : "info",
      detail: `${currentlyEnabled ? "Revoked" : "Granted"} module ${activeName} (${activeId}) for ${target.name}`,
    });
    toast({
      title: currentlyEnabled ? "Entitlement revoked" : "Entitlement granted",
      description: `${activeName} ${currentlyEnabled ? "disabled" : "enabled"} for ${target.name}.`,
    });
  };

  const handleBulkEntitlement = (enable: boolean) => {
    if (isReadOnly || isKernel || filteredTenants.length === 0) return;
    let changed = 0;
    for (const t of filteredTenants) {
      const has = t.enabledModules.includes(activeId);
      if (enable && !has) {
        updateTenant(t.id, {
          enabledModules: Array.from(new Set([...t.enabledModules, activeId])),
        });
        changed += 1;
      } else if (!enable && has) {
        updateTenant(t.id, {
          enabledModules: t.enabledModules.filter((id) => id !== activeId),
        });
        changed += 1;
      }
    }
    if (changed === 0) {
      toast({
        title: "No changes needed",
        description: `All filtered tenants already have ${activeName} ${enable ? "enabled" : "disabled"}.`,
      });
      return;
    }
    recordAudit({
      actor: user.name,
      action: enable ? "module.bulk_granted" : "module.bulk_revoked",
      target: activeId,
      severity: enable ? "info" : "warning",
      detail: `${enable ? "Enabled" : "Disabled"} ${activeName} across ${changed} filtered tenant(s).`,
    });
    toast({
      title: `${enable ? "Enabled" : "Disabled"} for ${changed} tenant${changed === 1 ? "" : "s"}`,
      description: `Updated entitlements for ${activeName}.`,
    });
  };

  const handleRolloutChange = (tenantId: string, pct: number) => {
    if (isReadOnly || isKernel) return;
    const target = tenants.find((t) => t.id === tenantId);
    if (!target) return;
    updateTenant(tenantId, {
      moduleRollout: { ...target.moduleRollout, [activeId]: pct },
    });
    recordAudit({
      actor: user.name,
      action: "module.rollout_updated",
      target: `${tenantId}:${activeId}`,
      tenantId,
      severity: "info",
      detail: `Updated ${activeName} rollout to ${pct}% for ${target.name}.`,
    });
    toast({
      title: "Rollout updated",
      description: `${target.name} rollout for ${activeName} set to ${pct}%.`,
    });
  };

  const handleExportSnapshot = () => {
    downloadJsonFile(`module-${activeId}-snapshot.json`, {
      exportedAt: new Date().toISOString(),
      module: {
        id: activeId,
        name: activeName,
        version: manifest?.version ?? "1.0.0",
        category: manifest?.category,
        isPlatformKernel: isKernel,
        dependencies,
        dependents: dependents.map((d) => d.manifest.id),
        permissions,
        capabilities: manifest?.capabilities ?? [],
        routesCount: routes.length,
        widgetsCount: widgets.length,
      },
      killSwitch: isKernel ? { protected: true, disabled: false } : (killSwitchRecord ?? { disabled: false }),
      overrides: moduleOverrides,
      entitlements: isKernel
        ? undefined
        : nonPlatformTenants.map((t) => ({
            tenantId: t.id,
            tenantName: t.name,
            enabled: t.enabledModules.includes(activeId),
            rolloutPct: t.moduleRollout[activeId] ?? (t.enabledModules.includes(activeId) ? 100 : 0),
          })),
    });
    toast({
      title: "Module snapshot exported",
      description: `Downloaded module-${activeId}-snapshot.json`,
    });
  };

  const secondTabLabel = isKernel
    ? `Routes & Nav (${routes.length})`
    : `Tenants (${entitledCount}/${nonPlatformTenants.length})`;

  const thirdTabLabel = isKernel
    ? `RBAC Matrix (${permissions.length})`
    : `Widgets & Perms (${widgets.length}/${permissions.length})`;

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {isKernel ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
                >
                  <Shield className="h-3 w-3" />
                  Protected Platform Kernel
                </span>
              ) : fleetDisabled ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Fleet Kill-Switched
                </span>
              ) : (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                  Fleet Operational
                </span>
              )}
              <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                v{manifest?.version ?? "1.0.0"}
              </Badge>
              {manifest?.category ? (
                <Badge variant="secondary" className="text-[10px] capitalize">
                  {manifest.category}
                </Badge>
              ) : null}
              <DrawerCopyButton
                value={activeId}
                label={activeId}
                toastTitle="Module ID copied"
                variant="ghost"
                className="h-6 px-1.5 font-mono text-[10px]"
              />
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                {activeName}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {manifest?.description ||
                  "Inspect module capabilities, dependencies, RBAC permissions, and governance controls."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs"
              onClick={() => navigate("module-catalog")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Modules
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs"
              onClick={() => navigate("module-settings", { module: activeId })}
            >
              <Settings2 className="h-3.5 w-3.5" />
              {isReadOnly ? "View Settings" : "Module Settings"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs"
              onClick={handleExportSnapshot}
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </Button>
            {selectedModule && !isKernel ? (
              <Button
                size="sm"
                variant={fleetDisabled ? "default" : "destructive"}
                disabled={isReadOnly}
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setConfirmKillSwitchOpen(true)}
              >
                {fleetDisabled ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Release Kill Switch
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Engage Kill Switch
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </header>

        {isReadOnly ? (
          <DrawerReadOnlyNotice message="Read-only mode active — kill switches, tenant entitlements, bulk toggles, and rollout adjustments are disabled." />
        ) : null}

        {/* ══ ZONE 2: Context-Adaptive 4-Column KPI Strip ══ */}
        {isKernel ? (
          <section
            aria-label="Platform kernel metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-primary/30 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Console State</span>
                <Shield className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-serif text-xl font-semibold tracking-tight text-foreground">
                Protected Kernel
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Self-kill-switch disabled by design
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Routes &amp; Domains</span>
                <Compass className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {routes.length} <span className="text-sm font-normal text-muted-foreground">/ {navGroupCounts.length}</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Registered views · nav domains
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">RBAC Permissions</span>
                <Lock className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {permissions.length} <span className="text-sm font-normal text-muted-foreground">/ {platformRoles.length} roles</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Control-plane scopes mapped
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Saved Settings</span>
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {moduleOverrides.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Persisted global override record(s)
              </p>
            </div>
          </section>
        ) : (
          <section
            aria-label="Module metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Fleet State</span>
                {fleetDisabled ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                ) : (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                )}
              </div>
              <p
                className={cn(
                  "mt-3 font-serif text-xl font-semibold tracking-tight",
                  fleetDisabled ? "text-rose-700 dark:text-rose-400" : "text-foreground",
                )}
              >
                {fleetDisabled ? "Kill-Switched" : "Operational"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {dependents.length} downstream dependent{dependents.length === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Entitled Tenants</span>
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {entitledCount}/{nonPlatformTenants.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {adoptionPct}% fleet adoption
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Widgets &amp; Deps</span>
                <LayoutGrid className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {widgets.length} <span className="text-sm font-normal text-muted-foreground">/ {dependencies.length}</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Registered widgets · upstream deps
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Permissions &amp; Overrides</span>
                <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {permissions.length} <span className="text-sm font-normal text-muted-foreground">/ {moduleOverrides.length}</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                RBAC scopes · saved overrides
              </p>
            </div>
          </section>
        )}

        {/* ══ Main Layout: Searchable Switcher + Contextual Tabs ══ */}
        <div className="grid gap-4 lg:grid-cols-[290px_1fr]">
          <Card className="h-fit">
            <CardHeader className="space-y-2.5 pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Modules ({allModules.length})</span>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={sidebarQuery}
                  onChange={(e) => setSidebarQuery(e.target.value)}
                  placeholder="Filter modules…"
                  aria-label="Filter modules"
                  className="h-8 ps-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="scrollbar-thin max-h-[640px] space-y-1.5 overflow-y-auto">
              {filteredSidebarModules.map((m) => {
                const isSelected = m.manifest.id === activeId;
                const isModKernel = isPlatformKernelModule(m.manifest.id);
                const isKilled =
                  !isModKernel &&
                  killSwitches.some((k) => k.moduleId === m.manifest.id && k.disabled);
                const hasOverride = Object.values(configEcosystem.moduleSettings).some(
                  (ov) => ov.moduleId === m.manifest.id,
                );
                const ModIcon = m.manifest.icon ?? Blocks;
                return (
                  <button
                    key={m.manifest.id}
                    type="button"
                    onClick={() => navigate("module-detail", { module: m.manifest.id })}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-start transition-colors",
                      isSelected
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-card hover:bg-muted/50",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ModIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{m.manifest.name}</p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {isModKernel ? "Kernel" : m.manifest.optional ? "Add-on" : "Core"} · {m.manifest.id}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {hasOverride ? (
                        <span
                          title="Has saved parameter overrides"
                          className="h-2 w-2 rounded-full bg-amber-500"
                        />
                      ) : null}
                      {isKilled ? (
                        <Badge variant="destructive" className="text-[9px]">
                          OFF
                        </Badge>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <div className="min-w-0 space-y-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
              <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
                <TabsTrigger value="overview" className="text-xs">
                  Overview &amp; Architecture
                </TabsTrigger>
                <TabsTrigger value="surface" className="text-xs">
                  {secondTabLabel}
                </TabsTrigger>
                <TabsTrigger value="capabilities" className="text-xs">
                  {thirdTabLabel}
                </TabsTrigger>
                <TabsTrigger value="audit" className="text-xs">
                  Audit Trail ({moduleAudit.length})
                </TabsTrigger>
              </TabsList>

              {/* ── Tab 1: Overview & Architecture ── */}
              <TabsContent value="overview" className="mt-0 space-y-4">
                {fleetDisabled ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-900 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold">Fleet Kill Switch Engaged</p>
                      <p className="mt-0.5">
                        Disabled by {killSwitchRecord?.disabledBy ?? "Platform Admin"}
                        {killSwitchRecord?.disabledAt
                          ? ` on ${new Date(killSwitchRecord.disabledAt).toLocaleString()}`
                          : ""}
                        . Release the kill switch to restore access across tenants.
                      </p>
                    </div>
                    {!isReadOnly ? (
                      <Button
                        size="sm"
                        className="shrink-0"
                        onClick={() => setConfirmKillSwitchOpen(true)}
                      >
                        <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Release Kill Switch
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                <Card>
                  <CardHeader className="pb-2">
                    <span className="text-sm font-semibold">Manifest Metadata</span>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-4">
                      <div>
                        <p className="text-muted-foreground">Module ID</p>
                        <p className="mt-0.5 font-mono font-semibold">{activeId}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Version</p>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums">
                          v{manifest?.version ?? "1.0.0"}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Category</p>
                        <p className="mt-0.5 capitalize font-semibold">
                          {manifest?.category ?? "general"}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Tier</p>
                        <p className="mt-0.5 font-semibold">
                          {isKernel ? "Platform Kernel" : manifest?.optional ? "Optional Add-on" : "Core Module"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="me-1 text-muted-foreground">Apps:</span>
                      {(manifest?.supportedApplications ?? ["super-admin"]).map((app) => (
                        <Badge key={app} variant="outline" className="font-mono text-[10px]">
                          {app}
                        </Badge>
                      ))}
                      {(manifest?.capabilities ?? []).map((cap) => (
                        <Badge key={cap} variant="secondary" className="text-[10px]">
                          {cap}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <GitBranch className="h-4 w-4 text-primary" />
                      Dependency Graph
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-3 md:grid-cols-2 text-xs">
                    <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                      <p className="font-medium text-muted-foreground">
                        Upstream Dependencies ({dependencies.length})
                      </p>
                      {dependencies.length === 0 ? (
                        <p className="text-muted-foreground">No upstream module dependencies.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {dependencies.map((dep) => (
                            <button
                              key={dep}
                              type="button"
                              onClick={() => navigate("module-detail", { module: dep })}
                              className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] hover:border-primary/50 hover:text-primary"
                            >
                              {dep}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
                      <p className="font-medium text-muted-foreground">
                        Downstream Dependents ({dependents.length})
                      </p>
                      {dependents.length === 0 ? (
                        <p className="text-muted-foreground">
                          {isKernel
                            ? "All console views run inside this control-plane kernel."
                            : "No other modules declare a dependency on this module."}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {dependents.map((dep) => (
                            <button
                              key={dep.manifest.id}
                              type="button"
                              onClick={() => navigate("module-detail", { module: dep.manifest.id })}
                              className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] hover:border-primary/50 hover:text-primary"
                            >
                              {dep.manifest.id}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {governanceViews.length > 0 ? (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Compass className="h-4 w-4 text-primary" />
                        Platform Governance Consoles ({governanceViews.length})
                      </div>
                    </CardHeader>
                    <CardContent className="grid gap-2 sm:grid-cols-2">
                      {governanceViews.map((gov) => (
                        <button
                          key={gov.viewId}
                          type="button"
                          onClick={() => navigate(gov.viewId)}
                          className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2.5 text-start text-xs transition-colors hover:border-primary/50 hover:text-primary"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{gov.label}</p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                              {gov.viewId}
                            </p>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </button>
                      ))}
                    </CardContent>
                  </Card>
                ) : null}

                {isKernel && navGroupCounts.length > 0 ? (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          Console Domain Map ({navGroupCounts.length} domains)
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => setActiveTab("surface")}
                        >
                          Browse all {routes.length} routes
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="grid gap-2.5 sm:grid-cols-2">
                      {navGroupCounts.map(([groupName, items]) => (
                        <div
                          key={groupName}
                          className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{groupName}</p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              {items.length} navigation item{items.length === 1 ? "" : "s"}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 px-2 text-[11px]"
                            onClick={() => {
                              setRouteGroupFilter(groupName);
                              setActiveTab("surface");
                            }}
                          >
                            Filter
                          </Button>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ) : null}

                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        Active Parameter Overrides ({moduleOverrides.length})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => navigate("module-settings", { module: activeId })}
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        Open in Module Settings
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="text-xs">
                    {moduleOverrides.length === 0 ? (
                      <p className="rounded-lg border border-dashed p-4 text-center text-muted-foreground">
                        All scopes currently inherit canonical factory defaults.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {moduleOverrides.map((ov) => (
                          <div
                            key={`${ov.moduleId}:${ov.tenantId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                          >
                            <div>
                              <p className="font-medium text-foreground">
                                {ov.tenantId === "global"
                                  ? "Global Platform Default"
                                  : tenants.find((t) => t.id === ov.tenantId)?.name ?? ov.tenantId}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {Object.keys(ov.values).length} parameter(s) · updated by {ov.updatedBy} ·{" "}
                                {new Date(ov.updatedAt).toLocaleString()}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              onClick={() =>
                                navigate("module-settings", {
                                  module: ov.moduleId,
                                  tenant: ov.tenantId,
                                })
                              }
                            >
                              Edit Override
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* ── Tab 2: Kernel Routes OR Tenant Entitlements ── */}
              <TabsContent value="surface" className="mt-0 space-y-4">
                {isKernel ? (
                  <Card>
                    <CardHeader className="space-y-3 pb-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm font-semibold">
                          Console Routes &amp; Navigation ({filteredRoutes.length}/{routes.length})
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <div className="relative">
                            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                              value={routeQuery}
                              onChange={(e) => setRouteQuery(e.target.value)}
                              placeholder="Search route, viewId, permission…"
                              className="h-7 w-56 ps-8 text-xs"
                            />
                          </div>
                          <Select value={routeGroupFilter} onValueChange={setRouteGroupFilter}>
                            <SelectTrigger className="h-7 w-48 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All navigation groups</SelectItem>
                              {navGroupCounts.map(([grp]) => (
                                <SelectItem key={grp} value={grp}>
                                  {grp}
                                </SelectItem>
                              ))}
                              <SelectItem value="Other / Detail">Other / Detail</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="max-h-[560px] overflow-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Route Label</TableHead>
                              <TableHead>View ID</TableHead>
                              <TableHead>Group</TableHead>
                              <TableHead>Required Permission</TableHead>
                              <TableHead className="text-end">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredRoutes.map((r) => {
                              const navItem = navLookupByView.get(r.viewId);
                              const grp = navItem?.group ?? "Other / Detail";
                              return (
                                <TableRow key={r.viewId}>
                                  <TableCell className="text-xs font-medium">{r.label}</TableCell>
                                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                                    <div className="inline-flex items-center gap-1">
                                      <span>{r.viewId}</span>
                                      <DrawerCopyButton
                                        value={r.viewId}
                                        iconOnly
                                        variant="ghost"
                                        toastTitle="View ID copied"
                                        className="h-5 w-5"
                                      />
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-xs text-muted-foreground">
                                    {grp}
                                  </TableCell>
                                  <TableCell className="font-mono text-[10px] text-muted-foreground">
                                    {formatPermCheck(r.permission)}
                                  </TableCell>
                                  <TableCell className="text-end">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-6 gap-1 px-2 text-[11px]"
                                      onClick={() => navigate(r.viewId)}
                                    >
                                      Open <ArrowUpRight className="h-3 w-3" />
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardHeader className="space-y-3 pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          Per-Tenant Entitlements ({entitledCount} of {nonPlatformTenants.length} enabled)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly || filteredTenants.length === 0}
                            onClick={() => handleBulkEntitlement(true)}
                          >
                            Enable Filtered ({filteredTenants.length})
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly || filteredTenants.length === 0}
                            onClick={() => handleBulkEntitlement(false)}
                          >
                            Disable Filtered
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-[200px] flex-1">
                          <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input
                            value={tenantQuery}
                            onChange={(e) => setTenantQuery(e.target.value)}
                            placeholder="Search tenant name or domain…"
                            className="h-7 ps-8 text-xs"
                          />
                        </div>
                        <Select value={tenantPlanFilter} onValueChange={setTenantPlanFilter}>
                          <SelectTrigger className="h-7 w-36 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All plans</SelectItem>
                            <SelectItem value="starter">Starter</SelectItem>
                            <SelectItem value="growth">Growth</SelectItem>
                            <SelectItem value="scale">Scale</SelectItem>
                            <SelectItem value="enterprise">Enterprise</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select
                          value={tenantStateFilter}
                          onValueChange={(v) => setTenantStateFilter(v as "all" | "enabled" | "disabled")}
                        >
                          <SelectTrigger className="h-7 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All states</SelectItem>
                            <SelectItem value="enabled">Enabled</SelectItem>
                            <SelectItem value="disabled">Disabled</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {filteredTenants.length === 0 ? (
                        <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                          No tenants match your active filter.
                        </p>
                      ) : (
                        filteredTenants.map((t) => {
                          const isEntitled = t.enabledModules.includes(activeId);
                          const missingDeps = dependencies.filter(
                            (dep) => !t.enabledModules.includes(dep),
                          );
                          const rolloutPct =
                            t.moduleRollout[activeId] ?? (isEntitled ? 100 : 0);
                          return (
                            <div
                              key={t.id}
                              className="flex flex-col gap-3 rounded-md border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-medium">{t.name}</span>
                                  <Badge variant="outline" className="text-[10px] capitalize">
                                    {t.plan}
                                  </Badge>
                                  {isEntitled && missingDeps.length > 0 ? (
                                    <Badge
                                      variant="outline"
                                      className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                                    >
                                      <AlertTriangle className="h-3 w-3" />
                                      Missing dep: {missingDeps.join(", ")}
                                    </Badge>
                                  ) : null}
                                </div>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {t.domain}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {isEntitled ? (
                                  <Select
                                    value={String(rolloutPct)}
                                    disabled={isReadOnly}
                                    onValueChange={(v) => handleRolloutChange(t.id, Number(v))}
                                  >
                                    <SelectTrigger className="h-7 w-20 font-mono text-[11px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {[10, 25, 50, 100].map((pct) => (
                                        <SelectItem key={pct} value={String(pct)} className="font-mono text-xs">
                                          {pct}%
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() =>
                                    navigate("module-settings", {
                                      module: activeId,
                                      tenant: t.id,
                                    })
                                  }
                                >
                                  Settings
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => navigate("tenant-detail", { id: t.id })}
                                >
                                  Tenant
                                </Button>
                                <Switch
                                  checked={isEntitled}
                                  disabled={isReadOnly}
                                  aria-label={`Toggle ${activeName} for ${t.name}`}
                                  onCheckedChange={() =>
                                    handleToggleTenantEntitlement(t.id, isEntitled)
                                  }
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* ── Tab 3: Kernel RBAC Matrix OR Widgets & Permissions ── */}
              <TabsContent value="capabilities" className="mt-0 space-y-4">
                {isKernel ? (
                  <Card>
                    <CardHeader className="space-y-3 pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          RBAC Permission Matrix ({filteredPermissions.length}/{permissions.length})
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                              value={permQuery}
                              onChange={(e) => setPermQuery(e.target.value)}
                              placeholder="Search permission scope…"
                              className="h-7 w-52 ps-8 text-xs"
                            />
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => navigate("platform-roles")}
                          >
                            Manage Roles
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="max-h-[560px] overflow-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Permission Scope</TableHead>
                              <TableHead>Description</TableHead>
                              <TableHead>Granted By Roles</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredPermissions.map((perm) => {
                              const grantingRoles = platformRoles.filter((role) =>
                                roleGrantsPermission(role.permissions, perm.id),
                              );
                              return (
                                <TableRow key={perm.id}>
                                  <TableCell>
                                    <p className="font-mono text-[11px] font-semibold text-foreground">
                                      {perm.id}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      {perm.label}
                                    </p>
                                  </TableCell>
                                  <TableCell className="max-w-xs text-xs text-muted-foreground">
                                    {perm.description ?? "—"}
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap gap-1">
                                      {grantingRoles.length === 0 ? (
                                        <span className="text-[11px] text-muted-foreground">
                                          Wildcard / Super Admin only
                                        </span>
                                      ) : (
                                        grantingRoles.map((r) => (
                                          <Badge
                                            key={r.id}
                                            variant="secondary"
                                            className="text-[10px]"
                                          >
                                            {r.name}
                                          </Badge>
                                        ))
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    <Card>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">
                            Registered Widgets ({widgets.length})
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => navigate("dashboard-manager")}
                          >
                            Dashboard Manager
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {widgets.length === 0 ? (
                          <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                            No dashboard widgets declared for this module.
                          </p>
                        ) : (
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {widgets.map((w) => (
                              <div key={w.id} className="rounded-md border bg-card p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-foreground">{w.title}</span>
                                  <Badge variant="outline" className="font-mono text-[9px] tabular-nums">
                                    {w.defaultSize.w}×{w.defaultSize.h}
                                  </Badge>
                                </div>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {w.id} · {w.category} · {w.permission}
                                </p>
                                {w.feature ? (
                                  <Badge variant="secondary" className="text-[9px]">
                                    flag: {w.feature}
                                  </Badge>
                                ) : null}
                                {w.description ? (
                                  <p className="pt-0.5 text-[11px] text-muted-foreground">
                                    {w.description}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="pb-2">
                        <span className="text-sm font-semibold">
                          Declared Permissions ({permissions.length})
                        </span>
                      </CardHeader>
                      <CardContent>
                        {permissions.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No module-scoped permissions declared.
                          </p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {permissions.map((perm) => (
                              <div key={perm.id} className="rounded-md border p-2.5 text-xs">
                                <p className="font-mono font-semibold text-foreground">{perm.id}</p>
                                <p className="text-muted-foreground">{perm.label}</p>
                                {perm.description ? (
                                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {perm.description}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </>
                )}
              </TabsContent>

              {/* ── Tab 4: Module Audit Trail ── */}
              <TabsContent value="audit" className="mt-0">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <History className="h-4 w-4 text-primary" />
                        Recent Governance &amp; Audit Events ({moduleAudit.length})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => navigate("platform-audit")}
                      >
                        Platform Audit Log
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {moduleAudit.length === 0 ? (
                      <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                        No audit events recorded for {activeName} in this session yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {moduleAudit.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-col gap-1 rounded-md border bg-muted/20 p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-foreground">
                                  {ev.action}
                                </span>
                                <StatusBadge
                                  tone={
                                    ev.severity === "critical"
                                      ? "danger"
                                      : ev.severity === "warning"
                                        ? "warning"
                                        : "info"
                                  }
                                >
                                  {ev.severity}
                                </StatusBadge>
                              </div>
                              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {new Date(ev.at).toLocaleString()}
                              </span>
                            </div>
                            {ev.detail ? (
                              <p className="text-muted-foreground">{ev.detail}</p>
                            ) : null}
                            <p className="text-[10px] text-muted-foreground">
                              Actor: {ev.actor} {ev.target ? `· Target: ${ev.target}` : ""}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </PageContent>

      {!isKernel ? (
        <SensitiveActionDialog
          open={confirmKillSwitchOpen}
          onOpenChange={setConfirmKillSwitchOpen}
          actionKey={fleetDisabled ? "module.kill_switch_release" : "module.kill_switch_engage"}
          title={
            fleetDisabled
              ? `Release fleet kill switch for ${activeName}`
              : `Engage fleet kill switch for ${activeName}`
          }
          consequence={
            fleetDisabled
              ? `Restores ${activeName} routes and widgets across all ${entitledCount} entitled tenant workspaces.`
              : `Immediately disables ${activeName} across all ${entitledCount} entitled tenants fleet-wide and logs an emergency governance event.`
          }
          blastRadius={[
            `${entitledCount} entitled tenant workspace(s) affected`,
            fleetDisabled
              ? "Module routes and widgets re-enabled"
              : "Module routes and widgets blocked fleet-wide",
            ...(dependents.length > 0
              ? [
                  `Downstream dependents impacted: ${dependents.map((d) => d.manifest.name).join(", ")}`,
                ]
              : []),
          ]}
          confirmPhrase={fleetDisabled ? undefined : activeId}
          requireReason
          onExecute={(reason) => {
            handleToggleKillSwitch(reason);
            setConfirmKillSwitchOpen(false);
          }}
        />
      ) : null}
    </Page>
  );
}
