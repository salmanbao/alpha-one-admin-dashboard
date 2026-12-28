"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useTenants } from "@/lib/platform/tenant-store";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { useKillSwitches } from "@/lib/platform/module-kill-switch-store";
import { useConfigEcosystem } from "@/lib/platform/config-ecosystem-store";
import {
  getModuleDependents,
  isPlatformKernelModule,
} from "@/lib/platform/module-settings-schemas";
import { cn } from "@/lib/utils";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { DrawerCopyButton, DrawerSection } from "@/components/platform/drawer-parts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowRight,
  Blocks,
  Download,
  Eye,
  Flag,
  GitBranch,
  LayoutDashboard,
  LayoutGrid,
  List,
  Lock,
  Package,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";

type TierFilter = "all" | "kernel" | "core" | "addon" | "killed" | "overrides";
type SortKey = "adoption" | "name" | "permissions" | "surface";
type ViewMode = "grid" | "table";

export function ModuleCatalogPage() {
  const allModules = moduleRegistry.getAll();
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const killSwitches = useKillSwitches();
  const configEcosystem = useConfigEcosystem();
  const { user, navigate, isImpersonating } = usePlatform();
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [category, setCategory] = useState("all");
  const [sortBy, setSortBy] = useState<SortKey>("adoption");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [inspectId, setInspectId] = useState<string | null>(null);

  const disabledMap = useMemo(() => {
    const map = new Map<string, (typeof killSwitches)[number]>();
    for (const ks of killSwitches) {
      if (ks.disabled) map.set(ks.moduleId, ks);
    }
    return map;
  }, [killSwitches]);

  const overrideCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of Object.values(configEcosystem.moduleSettings)) {
      counts.set(entry.moduleId, (counts.get(entry.moduleId) ?? 0) + 1);
    }
    return counts;
  }, [configEcosystem.moduleSettings]);

  const categories = useMemo(
    () =>
      Array.from(
        new Set(allModules.map((m) => m.manifest.category ?? "general")),
      ).sort(),
    [allModules],
  );

  const enriched = useMemo(() => {
    return allModules.map((mod) => {
      const id = mod.manifest.id;
      const isKernel = isPlatformKernelModule(id);
      const isAddon = !isKernel && Boolean(mod.manifest.optional);
      const adopters = isKernel
        ? 0
        : tenants.filter((t) => t.enabledModules.includes(id)).length;
      const adoptionPct =
        !isKernel && tenants.length > 0 ? Math.round((adopters / tenants.length) * 100) : 0;
      const permCount = mod.manifest.permissions?.length ?? 0;
      const widgetCount = mod.widgets?.length ?? 0;
      const routeCount = mod.routes?.length ?? 0;
      const killSwitch = disabledMap.get(id);
      const overrides = overrideCounts.get(id) ?? 0;
      const dependents = getModuleDependents(id, allModules);
      return {
        mod,
        id,
        isKernel,
        isAddon,
        adopters,
        adoptionPct,
        permCount,
        widgetCount,
        routeCount,
        killSwitch,
        isKilled: Boolean(killSwitch),
        overrides,
        dependents,
      };
    });
  }, [allModules, tenants, disabledMap, overrideCounts]);

  const kernelCount = useMemo(() => enriched.filter((e) => e.isKernel).length, [enriched]);
  const coreCount = useMemo(() => enriched.filter((e) => !e.isKernel && !e.isAddon).length, [enriched]);
  const addonCount = useMemo(() => enriched.filter((e) => e.isAddon).length, [enriched]);
  const killedEntries = useMemo(() => enriched.filter((e) => e.isKilled), [enriched]);
  const totalOverrides = Object.keys(configEcosystem.moduleSettings).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter((e) => {
      const cat = e.mod.manifest.category ?? "general";
      if (category !== "all" && cat !== category) return false;
      if (tierFilter === "kernel" && !e.isKernel) return false;
      if (tierFilter === "core" && (e.isKernel || e.isAddon)) return false;
      if (tierFilter === "addon" && !e.isAddon) return false;
      if (tierFilter === "killed" && !e.isKilled) return false;
      if (tierFilter === "overrides" && e.overrides === 0) return false;
      if (!q) return true;
      return (
        e.mod.manifest.name.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        (e.mod.manifest.description ?? "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (e.mod.manifest.permissions ?? []).some((p) => p.id.toLowerCase().includes(q)) ||
        (e.mod.manifest.capabilities ?? []).some((c) => c.toLowerCase().includes(q)) ||
        (e.mod.manifest.dependencies ?? []).some((d) => d.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.mod.manifest.name.localeCompare(b.mod.manifest.name);
      if (sortBy === "permissions") {
        return b.permCount - a.permCount || a.mod.manifest.name.localeCompare(b.mod.manifest.name);
      }
      if (sortBy === "surface") {
        return (
          b.widgetCount +
          b.routeCount -
          (a.widgetCount + a.routeCount) ||
          a.mod.manifest.name.localeCompare(b.mod.manifest.name)
        );
      }
      // adoption (kernel floats first so operators always spot it quickly)
      if (a.isKernel !== b.isKernel) return a.isKernel ? -1 : 1;
      return b.adoptionPct - a.adoptionPct || a.mod.manifest.name.localeCompare(b.mod.manifest.name);
    });
  }, [enriched, category, tierFilter, query, sortBy]);

  const tenantModuleCount = Math.max(1, enriched.filter((e) => !e.isKernel).length);
  const totalInstallations = useMemo(
    () => enriched.reduce((sum, e) => sum + e.adopters, 0),
    [enriched],
  );
  const avgModulesPerFirm =
    tenants.length > 0 ? (totalInstallations / tenants.length).toFixed(1) : "0.0";
  const totalPermissions = useMemo(
    () => enriched.reduce((sum, e) => sum + e.permCount, 0),
    [enriched],
  );

  const inspected = useMemo(
    () => (inspectId ? enriched.find((e) => e.id === inspectId) ?? null : null),
    [enriched, inspectId],
  );

  const inspectedOverrideScopes = useMemo(() => {
    if (!inspected) return [];
    return Object.values(configEcosystem.moduleSettings).filter(
      (entry) => entry.moduleId === inspected.id,
    );
  }, [configEcosystem.moduleSettings, inspected]);

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Module ID", value: (e) => e.id },
        { key: "name", header: "Module Name", value: (e) => e.mod.manifest.name },
        {
          key: "tier",
          header: "Tier",
          value: (e) => (e.isKernel ? "Platform Kernel" : e.isAddon ? "Add-on" : "Core"),
        },
        { key: "category", header: "Category", value: (e) => e.mod.manifest.category ?? "general" },
        { key: "version", header: "Version", value: (e) => e.mod.manifest.version },
        { key: "status", header: "Fleet Status", value: (e) => (e.isKernel ? "Protected" : e.isKilled ? "Kill-Switched" : "Operational") },
        { key: "adopters", header: "Adopting Firms", value: (e) => (e.isKernel ? "Control Plane" : `${e.adopters}/${tenants.length}`) },
        { key: "permissions", header: "Permission Scopes", value: (e) => e.permCount },
        { key: "overrides", header: "Saved Overrides", value: (e) => e.overrides },
        { key: "dependencies", header: "Dependencies", value: (e) => (e.mod.manifest.dependencies ?? []).join(";") },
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
                {allModules.length} modules registered
              </span>
              {killedEntries.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setTierFilter("killed")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-500/15 dark:text-rose-300"
                >
                  <ShieldAlert className="h-3 w-3" />
                  {killedEntries.length} kill-switched
                </button>
              ) : null}
              {totalOverrides > 0 ? (
                <Badge variant="outline" className="gap-1 text-[10px] tabular-nums">
                  <SlidersHorizontal className="h-3 w-3" /> {totalOverrides} config override{totalOverrides === 1 ? "" : "s"}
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
                Service Catalog
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform kernel and tenant-facing modules, live kill-switch health, tenant adoption, RBAC scopes, and configuration entry points.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("module-settings")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" /> Module Settings
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("dashboard-manager")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard Manager
            </Button>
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

        {/* ══ Active Kill-Switch Alert Banner ══ */}
        {killedEntries.length > 0 ? (
          <div className="flex flex-col gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">
                  {killedEntries.length} module{killedEntries.length === 1 ? " is" : "s are"} currently kill-switched fleet-wide
                </p>
                <p className="mt-0.5 text-rose-800/90 dark:text-rose-300/90">
                  Access is blocked across subscribed tenant workspaces until released from Module Detail.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {killedEntries.map((k) => (
                <Button
                  key={k.id}
                  size="sm"
                  variant="outline"
                  className="h-7 border-rose-500/40 bg-background text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                  onClick={() => navigate("module-detail", { module: k.id })}
                >
                  Inspect &amp; Release {k.mod.manifest.name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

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
              {kernelCount} Kernel · {coreCount} Core · {addonCount} Add-ons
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
              Avg {avgModulesPerFirm} / {tenantModuleCount} modules per firm
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setTierFilter((prev) => (prev === "killed" ? "all" : "killed"))
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40",
              killedEntries.length > 0 ? "border-rose-500/40" : "border-border/80",
              tierFilter === "killed" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Kill-Switched Modules</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  killedEntries.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p
              className={cn(
                "mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums",
                killedEntries.length > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground",
              )}
            >
              {killedEntries.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {killedEntries.length > 0 ? "Click to filter affected modules" : "All tenant modules operational"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Overrides &amp; RBAC Scopes</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalOverrides} <span className="text-sm font-normal text-muted-foreground">/ {totalPermissions}</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Persisted overrides · declared RBAC scopes
            </p>
          </div>
        </section>

        {/* ══ Toolbar: Search, Tier Filter, Category, Sort & View Toggle ══ */}
        <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative max-w-md flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search modules, IDs, permissions, capabilities, dependencies…"
                className="h-8 ps-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="Sort modules">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="adoption">Sort: Adoption</SelectItem>
                  <SelectItem value="name">Sort: Name (A–Z)</SelectItem>
                  <SelectItem value="permissions">Sort: Permissions</SelectItem>
                  <SelectItem value="surface">Sort: Widgets &amp; Routes</SelectItem>
                </SelectContent>
              </Select>

              <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-pressed={viewMode === "grid"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-medium transition-colors",
                    viewMode === "grid"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" /> Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-medium transition-colors",
                    viewMode === "table"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <List className="h-3.5 w-3.5" /> Table
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
            {(
              [
                { id: "all", label: `All (${enriched.length})` },
                { id: "kernel", label: `Platform Kernel (${kernelCount})` },
                { id: "core", label: `Core (${coreCount})` },
                { id: "addon", label: `Add-ons (${addonCount})` },
                { id: "killed", label: `Kill-Switched (${killedEntries.length})` },
                {
                  id: "overrides",
                  label: `Has Overrides (${enriched.filter((e) => e.overrides > 0).length})`,
                },
              ] as Array<{ id: TierFilter; label: string }>
            ).map((pill) => (
              <Button
                key={pill.id}
                size="sm"
                variant={tierFilter === pill.id ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setTierFilter(pill.id)}
              >
                {pill.label}
              </Button>
            ))}

            <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />

            <Button
              size="sm"
              variant={category === "all" ? "secondary" : "ghost"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setCategory("all")}
            >
              All domains
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={category === cat ? "secondary" : "ghost"}
                className="h-7 px-2.5 text-xs capitalize"
                onClick={() => setCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        {/* ══ Module Grid / Table ══ */}
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No modules match the active filters.
              <div className="mt-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setTierFilter("all");
                    setCategory("all");
                  }}
                >
                  Clear filters
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : viewMode === "grid" ? (
          <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((entry) => {
              const { mod, id, isKernel, isAddon, adopters, adoptionPct, permCount, widgetCount, routeCount, isKilled, overrides } = entry;
              const Icon = mod.manifest.icon ?? Blocks;
              const accent = mod.manifest.accentColor || "var(--brand-primary)";
              const depCount = mod.manifest.dependencies?.length ?? 0;

              return (
                <Card
                  key={id}
                  className={cn(
                    "flex cursor-pointer flex-col transition-colors hover:border-primary/40",
                    isKernel && "border-primary/35 bg-primary/[0.02]",
                    isKilled && "border-rose-500/45 bg-rose-500/[0.02]",
                  )}
                  onClick={() => navigate("module-detail", { module: id })}
                >
                  <CardHeader className="pb-2.5">
                    <div className="flex items-start gap-3">
                      <div
                        className="shrink-0 rounded-lg bg-primary/10 p-2 text-primary"
                        style={
                          mod.manifest.accentColor
                            ? { background: `${accent}1a`, color: accent }
                            : undefined
                        }
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {mod.manifest.name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                            v{mod.manifest.version}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={isKernel ? "default" : isAddon ? "outline" : "secondary"}
                            className="h-4 px-1.5 text-[10px]"
                          >
                            {isKernel ? "Platform Kernel" : isAddon ? "Add-on" : "Core"}
                          </Badge>
                          <span className="text-[11px] capitalize text-muted-foreground">
                            {mod.manifest.category ?? "general"}
                          </span>
                          {isKilled ? (
                            <StatusBadge tone="danger">Kill-Switched</StatusBadge>
                          ) : null}
                          {overrides > 0 ? (
                            <Badge variant="outline" className="h-4 border-amber-500/40 px-1.5 text-[10px] text-amber-700 dark:text-amber-300 tabular-nums">
                              {overrides} override{overrides === 1 ? "" : "s"}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-1 flex-col">
                    <p className="mb-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                      {mod.manifest.description}
                    </p>

                    {isKernel ? (
                      <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs">
                        <p className="font-medium text-foreground">
                          Control-plane console kernel
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                          {routeCount} console routes · {permCount} RBAC scopes
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground tabular-nums">
                            <strong className="font-semibold text-foreground">{adopters}</strong>/{tenants.length} firms
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {adoptionPct}%
                          </span>
                        </div>
                        <Progress value={adoptionPct} className="h-1.5" />
                      </div>
                    )}

                    <Separator className="my-3" />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                      <span>{permCount} permission{permCount === 1 ? "" : "s"}</span>
                      <span>
                        {isKernel
                          ? `${routeCount} routes`
                          : `${widgetCount} widget${widgetCount === 1 ? "" : "s"}`}
                      </span>
                      <span>{depCount} dep{depCount === 1 ? "" : "s"}</span>
                    </div>

                    <div className="mt-3 flex gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectId(id);
                        }}
                      >
                        <Eye className="me-1 h-3.5 w-3.5" /> Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate("module-detail", { module: id });
                        }}
                      >
                        Details
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 flex-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate("module-settings", { module: id });
                        }}
                      >
                        {isReadOnly ? "View Settings" : "Settings"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Module</TableHead>
                      <TableHead>Tier / Domain</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-end">Adoption</TableHead>
                      <TableHead className="text-end">Permissions</TableHead>
                      <TableHead className="text-end">Overrides</TableHead>
                      <TableHead className="text-end">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((entry) => {
                      const Icon = entry.mod.manifest.icon ?? Blocks;
                      return (
                        <TableRow
                          key={entry.id}
                          className="cursor-pointer"
                          onClick={() => navigate("module-detail", { module: entry.id })}
                        >
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                              <div className="min-w-0">
                                <p className="font-medium text-foreground">
                                  {entry.mod.manifest.name}
                                </p>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {entry.id} · v{entry.mod.manifest.version}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant={entry.isKernel ? "default" : entry.isAddon ? "outline" : "secondary"}
                                className="text-[10px]"
                              >
                                {entry.isKernel ? "Kernel" : entry.isAddon ? "Add-on" : "Core"}
                              </Badge>
                              <span className="text-xs capitalize text-muted-foreground">
                                {entry.mod.manifest.category ?? "general"}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {entry.isKernel ? (
                              <StatusBadge tone="info">Protected Kernel</StatusBadge>
                            ) : entry.isKilled ? (
                              <StatusBadge tone="danger">Kill-Switched</StatusBadge>
                            ) : (
                              <StatusBadge tone="success">Operational</StatusBadge>
                            )}
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            {entry.isKernel
                              ? `${entry.routeCount} routes`
                              : `${entry.adopters}/${tenants.length} (${entry.adoptionPct}%)`}
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            {entry.permCount}
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            {entry.overrides}
                          </TableCell>
                          <TableCell className="text-end">
                            <div
                              className="inline-flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => setInspectId(entry.id)}
                              >
                                Inspect
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => navigate("module-settings", { module: entry.id })}
                              >
                                {isReadOnly ? "View" : "Settings"}
                              </Button>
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
        )}
      </PageContent>

      {/* ══ Quick-Inspect Drawer ══ */}
      <Sheet open={inspected !== null} onOpenChange={(o) => !o && setInspectId(null)}>
        <SheetContent size="lg">
          {inspected ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>{inspected.mod.manifest.name}</SheetTitle>
                  <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                    v{inspected.mod.manifest.version}
                  </Badge>
                  <DrawerCopyButton
                    value={inspected.id}
                    label="Copy ID"
                    toastTitle="Module ID copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </div>
                <SheetDescription>
                  {inspected.mod.manifest.description}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Tier</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {inspected.isKernel ? "Platform Kernel" : inspected.isAddon ? "Optional Add-on" : "Core Module"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Fleet Status</p>
                    <div className="mt-0.5">
                      {inspected.isKernel ? (
                        <StatusBadge tone="info">Protected Kernel</StatusBadge>
                      ) : inspected.isKilled ? (
                        <StatusBadge tone="danger">Kill-Switched</StatusBadge>
                      ) : (
                        <StatusBadge tone="success">Operational</StatusBadge>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Category</p>
                    <p className="mt-0.5 capitalize font-medium text-foreground">
                      {inspected.mod.manifest.category ?? "general"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">
                      {inspected.isKernel ? "Console Surface" : "Tenant Adoption"}
                    </p>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                      {inspected.isKernel
                        ? `${inspected.routeCount} routes`
                        : `${inspected.adopters}/${tenants.length} (${inspected.adoptionPct}%)`}
                    </p>
                  </div>
                </div>

                <DrawerSection
                  title="Dependency Graph"
                  badge={
                    <GitBranch className="h-3.5 w-3.5 text-muted-foreground" />
                  }
                >
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-lg border p-3 space-y-1.5">
                      <p className="text-[11px] font-medium text-muted-foreground">
                        Upstream Dependencies ({inspected.mod.manifest.dependencies?.length ?? 0})
                      </p>
                      {(inspected.mod.manifest.dependencies ?? []).length === 0 ? (
                        <p className="text-muted-foreground">None</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {(inspected.mod.manifest.dependencies ?? []).map((dep) => (
                            <button
                              key={dep}
                              type="button"
                              onClick={() => {
                                setInspectId(null);
                                navigate("module-detail", { module: dep });
                              }}
                              className="rounded border bg-muted/40 px-2 py-0.5 font-mono text-[11px] hover:border-primary/50 hover:text-primary"
                            >
                              {dep}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="rounded-lg border p-3 space-y-1.5">
                      <p className="text-[11px] font-medium text-muted-foreground">
                        Downstream Dependents ({inspected.dependents.length})
                      </p>
                      {inspected.dependents.length === 0 ? (
                        <p className="text-muted-foreground">None</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {inspected.dependents.map((dep) => (
                            <button
                              key={dep.manifest.id}
                              type="button"
                              onClick={() => {
                                setInspectId(null);
                                navigate("module-detail", { module: dep.manifest.id });
                              }}
                              className="rounded border bg-muted/40 px-2 py-0.5 font-mono text-[11px] hover:border-primary/50 hover:text-primary"
                            >
                              {dep.manifest.id}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </DrawerSection>

                <DrawerSection
                  title="Active Override Scopes"
                  badge={
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {inspectedOverrideScopes.length}
                    </Badge>
                  }
                >
                  {inspectedOverrideScopes.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-3 text-muted-foreground">
                      Using factory defaults across all scopes.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {inspectedOverrideScopes.map((ov) => (
                        <div
                          key={`${ov.moduleId}:${ov.tenantId}`}
                          className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-medium">
                              {ov.tenantId === "global"
                                ? "Global Platform Default"
                                : tenants.find((t) => t.id === ov.tenantId)?.name ?? ov.tenantId}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {Object.keys(ov.values).length} parameter(s) · by {ov.updatedBy}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => {
                              setInspectId(null);
                              navigate("module-settings", {
                                module: ov.moduleId,
                                tenant: ov.tenantId,
                              });
                            }}
                          >
                            Open
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </DrawerSection>

                {(inspected.mod.manifest.capabilities ?? []).length > 0 ? (
                  <DrawerSection title="Capabilities">
                    <div className="flex flex-wrap gap-1.5">
                      {(inspected.mod.manifest.capabilities ?? []).map((cap) => (
                        <Badge key={cap} variant="secondary" className="text-[11px] font-normal">
                          {cap}
                        </Badge>
                      ))}
                    </div>
                  </DrawerSection>
                ) : null}
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const id = inspected.id;
                      setInspectId(null);
                      navigate("module-settings", { module: id });
                    }}
                  >
                    <Settings2 className="me-1.5 h-3.5 w-3.5" />
                    {isReadOnly ? "View Settings" : "Configure Settings"}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const id = inspected.id;
                      setInspectId(null);
                      navigate("module-detail", { module: id });
                    }}
                  >
                    Open Module Detail
                    <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
