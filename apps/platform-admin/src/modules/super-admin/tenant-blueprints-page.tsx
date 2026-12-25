"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  CopyPlus,
  Download,
  GitCompare,
  Link2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  attachSiblingToBlueprint,
  cloneGoldenBlueprintToBrand,
  reconcileAllBlueprintDrift,
  reconcileSiblingDrift,
  useEnterpriseFleet,
  type TenantBlueprint,
} from "@/lib/platform/enterprise-fleet-store";
import { computeConfigDrift } from "@/lib/platform/enterprise-fleet-logic";

function sanitizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40);
}

function finalizeSlug(value: string): string {
  return sanitizeSlugInput(value).replace(/^-+|-+$/g, "");
}

function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return `${d.toISOString().slice(0, 10)} UTC`;
}

export function TenantBlueprintsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageBlueprints =
    !isReadOnlyRole && can(["platform.tenants.manage", "platform.config.manage"], user);

  const tenants = useTenants();
  const { blueprints, holdingGroups } = useEnterpriseFleet();

  const propTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  // Search & filters
  const [search, setSearch] = useState("");
  const [assetFilter, setAssetFilter] = useState<string>("all");
  const [driftFilter, setDriftFilter] = useState<"all" | "drifted" | "in_sync" | "critical">("all");

  // Clone dialog state
  const [cloneBlueprintId, setCloneBlueprintId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [holdingGroupName, setHoldingGroupName] = useState(
    holdingGroups[0]?.name ?? "Apex Quantitative Holdings",
  );
  const [cloneTouched, setCloneTouched] = useState(false);

  // Attach existing tenant dialog state
  const [attachBlueprint, setAttachBlueprint] = useState<TenantBlueprint | null>(null);
  const [attachTenantId, setAttachTenantId] = useState("none");
  const [attachHoldingGroup, setAttachHoldingGroup] = useState(
    holdingGroups[0]?.name ?? "Apex Quantitative Holdings",
  );

  // Confirm reconcile AlertDialog state
  const [reconcileTarget, setReconcileTarget] = useState<{
    mode: "single" | "all";
    blueprintId: string;
    blueprintName: string;
    tenantId?: string;
    tenantName?: string;
    driftCount: number;
  } | null>(null);

  const driftAnalysis = useMemo(() => {
    let totalSiblings = 0;
    let driftedSiblings = 0;
    let criticalDrifts = 0;
    const rows = blueprints.map((bp) => {
      const siblingDiffs = bp.siblings.map((sib) => {
        totalSiblings += 1;
        const diffs = computeConfigDrift(bp.goldenConfig, sib.currentConfig);
        if (diffs.length > 0) driftedSiblings += 1;
        criticalDrifts += diffs.filter((d) => d.severity === "critical").length;
        return { sibling: sib, diffs };
      });
      const bpDriftedCount = siblingDiffs.filter((s) => s.diffs.length > 0).length;
      const bpCriticalCount = siblingDiffs.reduce(
        (sum, s) => sum + s.diffs.filter((d) => d.severity === "critical").length,
        0,
      );
      return { blueprint: bp, siblingDiffs, bpDriftedCount, bpCriticalCount };
    });
    return { rows, totalSiblings, driftedSiblings, criticalDrifts };
  }, [blueprints]);

  const assetOptions = useMemo(
    () => Array.from(new Set(blueprints.map((b) => b.assetFocus))),
    [blueprints],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return driftAnalysis.rows.filter(({ blueprint, siblingDiffs, bpDriftedCount, bpCriticalCount }) => {
      if (assetFilter !== "all" && blueprint.assetFocus !== assetFilter) return false;
      if (driftFilter === "drifted" && bpDriftedCount === 0) return false;
      if (driftFilter === "critical" && bpCriticalCount === 0) return false;
      if (driftFilter === "in_sync" && (bpDriftedCount > 0 || siblingDiffs.length === 0)) return false;
      if (!q) return true;
      const haystack = [
        blueprint.name,
        blueprint.sourceTenantName,
        blueprint.assetFocus,
        blueprint.version,
        ...siblingDiffs.map((s) => `${s.sibling.tenantName} ${s.sibling.holdingGroupName}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [driftAnalysis.rows, search, assetFilter, driftFilter]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) + (assetFilter !== "all" ? 1 : 0) + (driftFilter !== "all" ? 1 : 0);

  const clearFilters = () => {
    setSearch("");
    setAssetFilter("all");
    setDriftFilter("all");
  };

  // Collision check against live tenants + existing siblings
  const normalizedSlug = finalizeSlug(slug);
  const candidateTenantId = normalizedSlug ? `tenant-${normalizedSlug}` : "";
  const existingSiblingIds = useMemo(
    () => new Set(blueprints.flatMap((b) => b.siblings.map((s) => s.tenantId))),
    [blueprints],
  );
  const slugCollision =
    normalizedSlug.length > 0 &&
    (propTenants.some((t) => t.slug === normalizedSlug || t.id === candidateTenantId) ||
      existingSiblingIds.has(candidateTenantId));

  const resetCloneDialog = () => {
    setBrandName("");
    setSlug("");
    setSlugTouched(false);
    setHoldingGroupName(holdingGroups[0]?.name ?? "Apex Quantitative Holdings");
    setCloneTouched(false);
  };

  const handleClone = () => {
    if (!canManageBlueprints || !cloneBlueprintId) return;
    setCloneTouched(true);
    if (!brandName.trim() || !normalizedSlug) {
      toast({
        title: "Missing sister brand details",
        description: "Provide the new sister brand name and subdomain slug.",
        variant: "destructive",
      });
      return;
    }
    if (slugCollision) {
      toast({
        title: "Slug already exists",
        description: `A tenant or sibling brand with slug "${normalizedSlug}" already exists.`,
        variant: "destructive",
      });
      return;
    }
    const created = cloneGoldenBlueprintToBrand(
      cloneBlueprintId,
      { brandName: brandName.trim(), slug: normalizedSlug, holdingGroupName },
      user.name,
    );
    if (!created) return;
    toast({
      title: "Sister brand cloned from Golden Blueprint",
      description: `${created.name} (${created.domain}) created with 0 config drift.`,
    });
    resetCloneDialog();
    setCloneBlueprintId(null);
  };

  const handleConfirmReconcile = () => {
    if (!canManageBlueprints || !reconcileTarget) return;
    if (reconcileTarget.mode === "single" && reconcileTarget.tenantId) {
      reconcileSiblingDrift(reconcileTarget.blueprintId, reconcileTarget.tenantId, user.name);
      toast({
        title: "Configuration drift reconciled",
        description: `${reconcileTarget.tenantName} synchronized back to golden blueprint parameters.`,
      });
    } else {
      const count = reconcileAllBlueprintDrift(reconcileTarget.blueprintId, user.name);
      toast({
        title: "All drifted siblings reconciled",
        description: `Synchronized ${count} sibling brand${count === 1 ? "" : "s"} to ${reconcileTarget.blueprintName}.`,
      });
    }
    setReconcileTarget(null);
  };

  const unattachedTenantsForDialog = useMemo(() => {
    if (!attachBlueprint) return [];
    const attached = new Set(attachBlueprint.siblings.map((s) => s.tenantId));
    return propTenants.filter((t) => !attached.has(t.id) && t.id !== attachBlueprint.sourceTenantId);
  }, [attachBlueprint, propTenants]);

  const handleAttachExisting = () => {
    if (!canManageBlueprints || !attachBlueprint || attachTenantId === "none") return;
    const t = propTenants.find((x) => x.id === attachTenantId);
    if (!t) return;
    const ok = attachSiblingToBlueprint(
      attachBlueprint.id,
      { id: t.id, name: t.name },
      attachHoldingGroup,
      user.name,
    );
    if (ok) {
      toast({
        title: "Existing tenant attached",
        description: `${t.name} is now tracked against ${attachBlueprint.name}.`,
      });
      setAttachBlueprint(null);
      setAttachTenantId("none");
    } else {
      toast({
        title: "Already attached",
        description: `${t.name} is already a sibling of ${attachBlueprint.name}.`,
        variant: "destructive",
      });
    }
  };

  const handleExportDriftCsv = () => {
    const flatRows: Array<{
      blueprint: string;
      version: string;
      assetFocus: string;
      sibling: string;
      holdingGroup: string;
      field: string;
      goldenValue: string;
      siblingValue: string;
      severity: string;
    }> = [];
    for (const { blueprint, siblingDiffs } of filteredRows) {
      for (const { sibling, diffs } of siblingDiffs) {
        if (diffs.length === 0) {
          flatRows.push({
            blueprint: blueprint.name,
            version: blueprint.version,
            assetFocus: blueprint.assetFocus,
            sibling: sibling.tenantName,
            holdingGroup: sibling.holdingGroupName,
            field: "All fields in sync",
            goldenValue: "—",
            siblingValue: "—",
            severity: "ok",
          });
        } else {
          for (const d of diffs) {
            flatRows.push({
              blueprint: blueprint.name,
              version: blueprint.version,
              assetFocus: blueprint.assetFocus,
              sibling: sibling.tenantName,
              holdingGroup: sibling.holdingGroupName,
              field: d.label,
              goldenValue: d.goldenValue,
              siblingValue: d.siblingValue,
              severity: d.severity,
            });
          }
        }
      }
    }
    exportToCsv(
      flatRows,
      [
        { key: "blueprint", header: "Blueprint", value: (r) => r.blueprint },
        { key: "version", header: "Version", value: (r) => r.version },
        { key: "assetFocus", header: "Asset Focus", value: (r) => r.assetFocus },
        { key: "sibling", header: "Sibling Brand", value: (r) => r.sibling },
        { key: "holdingGroup", header: "Holding Group", value: (r) => r.holdingGroup },
        { key: "field", header: "Drifted Field", value: (r) => r.field },
        { key: "goldenValue", header: "Golden Value", value: (r) => r.goldenValue },
        { key: "siblingValue", header: "Sibling Value", value: (r) => r.siblingValue },
        { key: "severity", header: "Severity", value: (r) => r.severity },
      ],
      "blueprint-drift-report.csv",
    );
    recordAudit({
      actor: user.name,
      action: "blueprint.drift_csv_exported",
      target: "blueprint-drift-report.csv",
      severity: "info",
      detail: `Exported ${flatRows.length} blueprint drift report row(s) to CSV.`,
    });
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Terra Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  driftAnalysis.criticalDrifts > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : driftAnalysis.driftedSiblings > 0
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    driftAnalysis.criticalDrifts > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : driftAnalysis.driftedSiblings > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {driftAnalysis.driftedSiblings > 0
                  ? `${driftAnalysis.driftedSiblings} drifted sibling${driftAnalysis.driftedSiblings === 1 ? "" : "s"}`
                  : "All tracked siblings in sync"}
              </span>
              {!canManageBlueprints ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Golden Blueprints &amp; Drift
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Clone a verified golden prop-firm template—challenge catalog, drawdown caps, KYC, checkout stack, email templates, and RBAC—to launch sister brands in minutes and eliminate sibling drift.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportDriftCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Drift CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManageBlueprints ? (
              <Button
                size="sm"
                onClick={() => {
                  if (blueprints[0]) setCloneBlueprintId(blueprints[0].id);
                }}
                disabled={blueprints.length === 0}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                Clone Golden Blueprint
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Blueprint metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={clearFilters}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Golden Blueprints</span>
              <CopyPlus className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {blueprints.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Versioned canonical templates
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tracked Sibling Brands</span>
              <GitCompare className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {driftAnalysis.totalSiblings}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Linked across holding groups
            </p>
          </div>

          <button
            type="button"
            onClick={() => setDriftFilter(driftFilter === "drifted" ? "all" : "drifted")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Drifted Siblings</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  driftAnalysis.driftedSiblings > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {driftAnalysis.driftedSiblings}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Deviating from golden template
            </p>
          </button>

          <button
            type="button"
            onClick={() => setDriftFilter(driftFilter === "critical" ? "all" : "critical")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Critical Risk Drifts</span>
              <CheckCircle2
                className={cn(
                  "h-4 w-4 shrink-0",
                  driftAnalysis.criticalDrifts > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {driftAnalysis.criticalDrifts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Drawdown / payout split mismatches
            </p>
          </button>
        </section>

        {/* ══ Filter Toolbar ══ */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search blueprints, source tenants, or sibling brands…"
              className="h-8 ps-8 pe-8 text-xs"
              aria-label="Search blueprints"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <Select value={assetFilter} onValueChange={setAssetFilter}>
            <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Filter by asset focus">
              <SelectValue placeholder="Asset focus" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All asset classes</SelectItem>
              {assetOptions.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={driftFilter} onValueChange={(v) => setDriftFilter(v as typeof driftFilter)}>
            <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by drift status">
              <SelectValue placeholder="Drift status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All drift states</SelectItem>
              <SelectItem value="drifted">Has drift</SelectItem>
              <SelectItem value="critical">Critical drift</SelectItem>
              <SelectItem value="in_sync">In sync</SelectItem>
            </SelectContent>
          </Select>

          {activeFilterCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 gap-1 text-xs">
              <X className="h-3.5 w-3.5" />
              Clear ({activeFilterCount})
            </Button>
          ) : null}
        </div>

        {/* ══ Blueprint Cards ══ */}
        {filteredRows.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <GitCompare className="h-8 w-8 text-muted-foreground/60" />
              <div>
                <p className="text-sm font-medium text-foreground">No blueprints match your filters</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Clear search or adjust the asset focus and drift status filters.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </CardContent>
          </Card>
        ) : (
          filteredRows.map(({ blueprint, siblingDiffs, bpDriftedCount }) => (
            <Card key={blueprint.id}>
              <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{blueprint.name}</CardTitle>
                    <StatusBadge tone="info">v{blueprint.version}</StatusBadge>
                    <StatusBadge tone="muted">{blueprint.assetFocus}</StatusBadge>
                  </div>
                  <CardDescription className="mt-1">
                    Source Golden Tenant: {blueprint.sourceTenantName} · Daily DD {blueprint.goldenConfig.dailyDrawdownLimitPct}% / Max DD {blueprint.goldenConfig.maxDrawdownLimitPct}% · Split Cap {blueprint.goldenConfig.payoutSplitCapPct}% · KYC {blueprint.goldenConfig.kycProvider}
                  </CardDescription>
                </div>
                {canManageBlueprints ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {bpDriftedCount > 0 ? (
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() =>
                          setReconcileTarget({
                            mode: "all",
                            blueprintId: blueprint.id,
                            blueprintName: blueprint.name,
                            driftCount: bpDriftedCount,
                          })
                        }
                      >
                        <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                        Reconcile All Drifted ({bpDriftedCount})
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAttachBlueprint(blueprint);
                        setAttachTenantId("none");
                        setAttachHoldingGroup(holdingGroups[0]?.name ?? "Apex Quantitative Holdings");
                      }}
                    >
                      <Link2 className="me-1.5 h-3.5 w-3.5" />
                      Attach Existing Tenant
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCloneBlueprintId(blueprint.id)}
                    >
                      <CopyPlus className="me-1.5 h-3.5 w-3.5" />
                      Launch Sister Brand
                    </Button>
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                {siblingDiffs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-6 text-center">
                    <GitCompare className="h-6 w-6 text-muted-foreground/60" />
                    <p className="text-xs font-medium text-foreground">
                      No sibling brands attached to this blueprint yet
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Launch a new sister brand from this golden template or attach an existing tenant to start monitoring configuration drift.
                    </p>
                  </div>
                ) : (
                  siblingDiffs.map(({ sibling, diffs }) => (
                    <div key={sibling.tenantId} className="rounded-lg border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{sibling.tenantName}</span>
                            <span className="text-xs text-muted-foreground">({sibling.holdingGroupName})</span>
                            <StatusBadge
                              tone={
                                diffs.length === 0
                                  ? "success"
                                  : diffs.some((d) => d.severity === "critical")
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {diffs.length === 0
                                ? "In Sync"
                                : `${diffs.length} Drift Field${diffs.length > 1 ? "s" : ""}`}
                            </StatusBadge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Last reconciled: {formatUtcDate(sibling.lastReconciledAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate("tenant-detail", { id: sibling.tenantId })}
                          >
                            Open Tenant
                          </Button>
                          {canManageBlueprints ? (
                            <Button
                              size="sm"
                              variant={diffs.length > 0 ? "default" : "outline"}
                              disabled={diffs.length === 0}
                              onClick={() =>
                                setReconcileTarget({
                                  mode: "single",
                                  blueprintId: blueprint.id,
                                  blueprintName: blueprint.name,
                                  tenantId: sibling.tenantId,
                                  tenantName: sibling.tenantName,
                                  driftCount: diffs.length,
                                })
                              }
                            >
                              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                              Reconcile Drift
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      {diffs.length > 0 ? (
                        <div className="mt-3">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Configuration Field</TableHead>
                                <TableHead>Golden Blueprint Value</TableHead>
                                <TableHead>Sibling Current Value</TableHead>
                                <TableHead>Severity</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {diffs.map((d) => (
                                <TableRow key={d.key}>
                                  <TableCell className="font-medium">{d.label}</TableCell>
                                  <TableCell className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                                    {d.goldenValue}
                                  </TableCell>
                                  <TableCell className="font-mono text-xs text-rose-700 dark:text-rose-400">
                                    {d.siblingValue}
                                  </TableCell>
                                  <TableCell>
                                    <StatusBadge
                                      tone={
                                        d.severity === "critical"
                                          ? "danger"
                                          : d.severity === "warning"
                                            ? "warning"
                                            : "info"
                                      }
                                    >
                                      {d.severity}
                                    </StatusBadge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ))
        )}
      </PageContent>

      {/* Clone Blueprint Dialog */}
      <Dialog
        open={!!cloneBlueprintId}
        onOpenChange={(o) => {
          if (!o) {
            setCloneBlueprintId(null);
            resetCloneDialog();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Clone Golden Blueprint to Sister Brand</DialogTitle>
            <DialogDescription>
              Provisions a new onboarding tenant with identical challenge catalog, risk caps, checkout stack, and RBAC template.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="bp-brand">New Sister Brand Name</Label>
              <Input
                id="bp-brand"
                placeholder="e.g. Alpha Futures MENA"
                value={brandName}
                onChange={(e) => {
                  const next = e.target.value;
                  setBrandName(next);
                  if (!slugTouched) setSlug(finalizeSlug(next));
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bp-slug">Subdomain Slug</Label>
              <Input
                id="bp-slug"
                placeholder="alpha-mena"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(sanitizeSlugInput(e.target.value));
                }}
                onBlur={() => setSlug((s) => finalizeSlug(s))}
                aria-invalid={cloneTouched && (!normalizedSlug || slugCollision) ? true : undefined}
              />
              {slugCollision ? (
                <p role="alert" className="text-[11px] font-medium text-destructive">
                  A tenant or sibling brand with slug &quot;{normalizedSlug}&quot; already exists.
                </p>
              ) : (
                <p className="font-mono text-[11px] text-muted-foreground">
                  {normalizedSlug ? `${normalizedSlug}.alpha1.io` : "Subdomain preview appears here"}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Parent Holding Group</Label>
              {holdingGroups.length > 0 ? (
                <Select value={holdingGroupName} onValueChange={setHoldingGroupName}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose holding group" />
                  </SelectTrigger>
                  <SelectContent>
                    {holdingGroups.map((hg) => (
                      <SelectItem key={hg.id} value={hg.name}>
                        {hg.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={holdingGroupName}
                  onChange={(e) => setHoldingGroupName(e.target.value)}
                  placeholder="Holding group name"
                />
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCloneBlueprintId(null);
                resetCloneDialog();
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleClone}>Clone &amp; Provision</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Attach Existing Tenant Dialog */}
      <Dialog
        open={!!attachBlueprint}
        onOpenChange={(open) => {
          if (!open) {
            setAttachBlueprint(null);
            setAttachTenantId("none");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Attach Existing Tenant</DialogTitle>
            <DialogDescription>
              {attachBlueprint
                ? `Track an existing tenant against ${attachBlueprint.name} (v${attachBlueprint.version}) for configuration drift.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Tenant</Label>
              {unattachedTenantsForDialog.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                  All eligible tenants are already attached to this blueprint.
                </p>
              ) : (
                <Select value={attachTenantId} onValueChange={setAttachTenantId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a tenant" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Select a tenant…</SelectItem>
                    {unattachedTenantsForDialog.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.domain})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-1">
              <Label>Parent Holding Group</Label>
              <Select value={attachHoldingGroup} onValueChange={setAttachHoldingGroup}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose holding group" />
                </SelectTrigger>
                <SelectContent>
                  {holdingGroups.map((hg) => (
                    <SelectItem key={hg.id} value={hg.name}>
                      {hg.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAttachBlueprint(null);
                setAttachTenantId("none");
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={attachTenantId === "none" || unattachedTenantsForDialog.length === 0}
              onClick={handleAttachExisting}
            >
              Attach Tenant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reconcile Drift Confirmation AlertDialog */}
      <AlertDialog
        open={!!reconcileTarget}
        onOpenChange={(open) => {
          if (!open) setReconcileTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {reconcileTarget?.mode === "all"
                ? "Reconcile all drifted sibling brands?"
                : `Reconcile drift for ${reconcileTarget?.tenantName ?? "tenant"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {reconcileTarget?.mode === "all"
                ? `This overwrites drifted configuration fields across ${reconcileTarget.driftCount} sibling brand(s) to match ${reconcileTarget.blueprintName} and writes a warning audit entry.`
                : reconcileTarget
                  ? `This overwrites ${reconcileTarget.driftCount} drifted field(s) on ${reconcileTarget.tenantName} back to ${reconcileTarget.blueprintName} parameters and writes a warning audit entry.`
                  : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmReconcile}>
              Confirm Reconciliation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
