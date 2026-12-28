"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants, updateTenant } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { recordAudit } from "@/lib/platform/console-store";
import { useSavedViews } from "@/lib/platform/saved-views";
import { daysUntilPurge } from "@/lib/platform/retention";
import { usageFor } from "@/lib/platform/usage-facts";
import { TenantOffboardingWizard } from "./TenantOffboardingWizard";
import { cn } from "@/lib/utils";
import {
  Bookmark,
  ChevronDown,
  Lock,
  PackageX,
  Download,
  AlertCircle,
  Clock,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Trash2,
  Plus,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface OffboardingTenantRow {
  id: string;
  tenant: string;
  tenantId: string;
  status: TenantContext["status"];
  plan: TenantContext["plan"];
  dataSize: string;
  storageGbNum: number;
  retentionPeriod: string;
  purgeStatus: "none" | "scheduled" | "completed" | "blocked";
  daysUntilPurge?: number;
  lastExport?: string;
}

function tenantStatusTone(s: TenantContext["status"]): "success" | "warning" | "danger" | "info" | "muted" {
  switch (s) {
    case "active":
      return "success";
    case "trial":
    case "invited":
      return "info";
    case "suspended":
    case "offboarding":
    case "provisioning_failed":
      return "danger";
    case "provisioning":
    case "onboarding":
    case "rolled_back":
      return "warning";
    case "terminated":
    default:
      return "muted";
  }
}

function purgeStatusTone(s: OffboardingTenantRow["purgeStatus"]): "success" | "warning" | "danger" | "muted" {
  switch (s) {
    case "scheduled":
      return "warning";
    case "blocked":
      return "danger";
    case "completed":
      return "muted";
    case "none":
    default:
      return "success";
  }
}

function formatUtcDateTime(iso: string, mounted: boolean): string {
  if (!mounted) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} UTC`;
}

const RETENTION_PERIODS: { label: string; value: string; days: number }[] = [
  { label: "30 days", value: "30d", days: 30 },
  { label: "90 days", value: "90d", days: 90 },
  { label: "1 year", value: "1y", days: 365 },
  { label: "2 years", value: "2y", days: 730 },
  { label: "Indefinite", value: "indefinite", days: 0 },
];

interface PendingAction {
  tenantId: string;
  tenant: string;
  action: "purge" | "export" | "restore";
}

const OFFBOARDING_STORAGE_KEY = "pfaas:platform-admin:tenant-offboarding";

interface PersistedOffboardingState {
  retentionOverrides: Record<string, string>;
  purgedTenantIds: string[];
  exportedAtByTenant: Record<string, string>;
}

function readPersistedOffboarding(): PersistedOffboardingState {
  if (typeof window === "undefined") {
    return { retentionOverrides: {}, purgedTenantIds: [], exportedAtByTenant: {} };
  }
  try {
    const raw = window.localStorage.getItem(OFFBOARDING_STORAGE_KEY);
    if (!raw) return { retentionOverrides: {}, purgedTenantIds: [], exportedAtByTenant: {} };
    const parsed = JSON.parse(raw) as Partial<PersistedOffboardingState>;
    return {
      retentionOverrides:
        parsed.retentionOverrides && typeof parsed.retentionOverrides === "object"
          ? parsed.retentionOverrides
          : {},
      purgedTenantIds: Array.isArray(parsed.purgedTenantIds) ? parsed.purgedTenantIds : [],
      exportedAtByTenant:
        parsed.exportedAtByTenant && typeof parsed.exportedAtByTenant === "object"
          ? parsed.exportedAtByTenant
          : {},
    };
  } catch {
    return { retentionOverrides: {}, purgedTenantIds: [], exportedAtByTenant: {} };
  }
}

export function TenantOffboardingPage() {
  const { user, router, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageTenants = !isReadOnlyRole && can("platform.tenants.manage", user);
  const canExportData =
    !isReadOnlyRole && can(["platform.tenants.export", "platform.tenants.manage"], user);

  const tenants = useTenants();
  const { views, saveView, deleteView } = useSavedViews("tenant-offboarding", user?.id ?? "anon");

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>(router.params.status ?? "all");
  const [purgeFilter, setPurgeFilter] = useState<string>(router.params.purge ?? "all");
  // Hydrate persisted state inside useEffect so SSR and first client render match.
  const [retentionOverrides, setRetentionOverrides] = useState<Record<string, string>>({});
  const [purgedTenantIds, setPurgedTenantIds] = useState<Set<string>>(() => new Set());
  const [exportedAtByTenant, setExportedAtByTenant] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const storageHydratedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    setNowMs(Date.now());
    const stored = readPersistedOffboarding();
    setRetentionOverrides(stored.retentionOverrides);
    setPurgedTenantIds(new Set(stored.purgedTenantIds));
    setExportedAtByTenant(stored.exportedAtByTenant);
    storageHydratedRef.current = true;
  }, []);

  useEffect(() => {
    setStatusFilter(router.params.status ?? "all");
    setPurgeFilter(router.params.purge ?? "all");
  }, [router.params.status, router.params.purge]);

  const updateFilterParams = (nextStatus: string, nextPurge: string) => {
    setStatusFilter(nextStatus);
    setPurgeFilter(nextPurge);
    const params: Record<string, string> = { ...router.params };
    if (nextStatus === "all") delete params.status;
    else params.status = nextStatus;
    if (nextPurge === "all") delete params.purge;
    else params.purge = nextPurge;
    navigate("tenant-offboarding", params, { replace: true });
  };

  const resetFilters = () => {
    setStatusFilter("all");
    setPurgeFilter("all");
    navigate("tenant-offboarding", {}, { replace: true });
  };

  const [wizardOpen, setWizardOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [wizardTenantId, setWizardTenantId] = useState<string>(router.params.tenant ?? "");
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  const tenantFilterId = router.params.tenant ?? "";

  const tenantRoster = tenants.filter((t) => t.id !== "platform");

  const { loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
    { keepPreviousData: true },
  );

  useEffect(() => {
    if (!storageHydratedRef.current || typeof window === "undefined") return;
    try {
      const payload: PersistedOffboardingState = {
        retentionOverrides,
        purgedTenantIds: [...purgedTenantIds],
        exportedAtByTenant,
      };
      window.localStorage.setItem(OFFBOARDING_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* ignore quota errors */
    }
  }, [retentionOverrides, purgedTenantIds, exportedAtByTenant]);

  const allOffboardingRows = useMemo((): OffboardingTenantRow[] => {
    return tenantRoster.map((t) => {
      const isTerminatedOrOffboarding = t.status === "terminated" || t.status === "offboarding";
      const isPurged = purgedTenantIds.has(t.id);
      const purgeStatus: OffboardingTenantRow["purgeStatus"] = isPurged
        ? "completed"
        : Boolean(t.purgeScheduledFor)
          ? "scheduled"
          : t.status === "suspended"
            ? "blocked"
            : "none";

      const usage = usageFor(t.id);
      const storageGbNum =
        typeof usage?.storageGb === "number" && Number.isFinite(usage.storageGb)
          ? usage.storageGb
          : -1;
      const dataSize = storageGbNum >= 0 ? `${storageGbNum} GB` : "—";
      const defaultRetention = isTerminatedOrOffboarding ? "90d" : "30d";
      const retentionPeriod = retentionOverrides[t.id] ?? defaultRetention;
      const retentionDays =
        RETENTION_PERIODS.find((p) => p.value === retentionPeriod)?.days ?? 90;

      const remaining =
        isTerminatedOrOffboarding && nowMs !== null
          ? daysUntilPurge(t, retentionDays, nowMs)
          : null;

      return {
        id: `off-${t.id}`,
        tenant: t.name,
        tenantId: t.id,
        status: t.status,
        plan: t.plan,
        dataSize,
        storageGbNum,
        retentionPeriod,
        purgeStatus,
        daysUntilPurge: remaining ?? undefined,
        lastExport: exportedAtByTenant[t.id],
      };
    });
  }, [tenantRoster, exportedAtByTenant, retentionOverrides, purgedTenantIds, nowMs]);

  const filteredRows = useMemo(() => {
    return allOffboardingRows.filter((r) => {
      if (tenantFilterId && r.tenantId !== tenantFilterId) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (purgeFilter !== "all" && r.purgeStatus !== purgeFilter) return false;
      return true;
    });
  }, [allOffboardingRows, tenantFilterId, statusFilter, purgeFilter]);

  const stats = useMemo(
    () => ({
      terminatedCount: allOffboardingRows.filter(
        (r) => r.status === "terminated" || r.status === "offboarding",
      ).length,
      scheduledPurges: allOffboardingRows.filter((r) => r.purgeStatus === "scheduled").length,
      blockedPurges: allOffboardingRows.filter((r) => r.purgeStatus === "blocked").length,
      lastExportCount: Object.keys(exportedAtByTenant).length,
    }),
    [allOffboardingRows, exportedAtByTenant],
  );

  const columns: Column<OffboardingTenantRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <button
          type="button"
          className="flex items-center gap-2 text-start hover:underline underline-offset-2"
          onClick={(e) => {
            e.stopPropagation();
            navigate("tenant-detail", { id: r.tenantId });
          }}
        >
          <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center shrink-0">
            <span className="text-xs font-medium text-muted-foreground">{r.tenant[0]}</span>
          </div>
          <span className="font-medium">{r.tenant}</span>
        </button>
      ),
      sortValue: (r) => r.tenant,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge tone={tenantStatusTone(r.status)}>{r.status.replace(/_/g, " ")}</StatusBadge>,
      sortValue: (r) => r.status,
    },
    {
      key: "plan",
      header: "Plan",
      cell: (r) => <span className="text-xs text-muted-foreground capitalize">{r.plan}</span>,
      sortValue: (r) => r.plan,
    },
    {
      key: "dataSize",
      header: "Data Size",
      numeric: true,
      cell: (r) => <span className="text-sm tabular-nums">{r.dataSize}</span>,
      sortValue: (r) => r.storageGbNum,
    },
    {
      key: "retentionPeriod",
      header: "Retention",
      cell: (r) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Select
            value={r.retentionPeriod}
            disabled={!canManageTenants}
            onValueChange={(next) => {
              if (!canManageTenants) return;
              setRetentionOverrides((prev) => ({ ...prev, [r.tenantId]: next }));
              recordAudit({
                actor: user?.name ?? "Console operator",
                action: "tenant.retention_updated",
                target: r.tenantId,
                tenantId: r.tenantId,
                severity: "info",
                detail: `Retention policy set to ${next} for ${r.tenant}`,
              });
              toast({
                title: "Retention updated",
                description: `${r.tenant} retention window set to ${next}.`,
              });
            }}
          >
            <SelectTrigger className="h-7 w-28 text-[11px]" aria-label={`Retention window for ${r.tenant}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RETENTION_PERIODS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ),
      sortValue: (r) => r.retentionPeriod,
    },
    {
      key: "purgeStatus",
      header: "Purge Status",
      cell: (r) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <StatusBadge tone={purgeStatusTone(r.purgeStatus)}>
            {r.purgeStatus}
          </StatusBadge>
          {typeof r.daysUntilPurge === "number" ? (
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {r.daysUntilPurge}d {r.purgeStatus === "scheduled" ? "until purge" : "until eligible"}
            </div>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.purgeStatus,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => {
        const isTerminatedOrOffboarding = r.status === "terminated" || r.status === "offboarding";
        const canRestore =
          canManageTenants && isTerminatedOrOffboarding && r.purgeStatus !== "completed";

        return (
          <div className="flex items-center gap-1 whitespace-nowrap">
            {isTerminatedOrOffboarding && r.purgeStatus !== "completed" && canManageTenants ? (
              <Button
                size="sm"
                variant="destructive"
                className="h-7 px-2 text-xs"
                disabled={r.retentionPeriod === "indefinite"}
                title={
                  r.retentionPeriod === "indefinite"
                    ? "Indefinite retention cannot be scheduled for purge"
                    : undefined
                }
                onClick={(e) => {
                  e.stopPropagation();
                  setPending({ tenantId: r.tenantId, tenant: r.tenant, action: "purge" });
                }}
              >
                <Trash2 className="h-3 w-3 me-1" /> Schedule Purge
              </Button>
            ) : canExportData ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setPending({ tenantId: r.tenantId, tenant: r.tenant, action: "export" });
                }}
              >
                <Download className="h-3 w-3 me-1" /> Export
              </Button>
            ) : null}
            {canRestore ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-emerald-600 hover:text-emerald-700"
                onClick={(e) => {
                  e.stopPropagation();
                  setPending({ tenantId: r.tenantId, tenant: r.tenant, action: "restore" });
                }}
                aria-label={`Restore ${r.tenant} from purge window`}
              >
                <RotateCcw className="h-3 w-3 me-1" /> Restore
              </Button>
            ) : null}
            {!canManageTenants && !canExportData ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedRowId(r.tenantId);
                }}
              >
                Inspect
              </Button>
            ) : null}
          </div>
        );
      },
      sortValue: () => "",
    },
  ];

  const handleLaunchWizard = () => {
    if (!canManageTenants) return;
    if (tenantFilterId) {
      setWizardTenantId(tenantFilterId);
      setWizardOpen(true);
    } else if (tenantRoster.length > 0) {
      setWizardTenantId((prev) => prev || tenantRoster[0].id);
      setPickerOpen(true);
    }
  };

  const hasActiveFilters =
    statusFilter !== "all" || purgeFilter !== "all" || Boolean(tenantFilterId);

  return (
    <Page>
      <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                stats.scheduledPurges > 0
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : stats.terminatedCount > 0 || stats.blockedPurges > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  stats.scheduledPurges > 0
                    ? "bg-rose-500"
                    : stats.terminatedCount > 0 || stats.blockedPurges > 0
                      ? "bg-amber-500"
                      : "bg-emerald-500",
                )}
              />
              {stats.scheduledPurges > 0
                ? `${stats.scheduledPurges} purge${stats.scheduledPurges === 1 ? "" : "s"} scheduled`
                : stats.terminatedCount > 0
                  ? `${stats.terminatedCount} in retention`
                  : "Retention nominal"}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {tenantRoster.length} governed tenant{tenantRoster.length === 1 ? "" : "s"}
            </span>
            {!canManageTenants ? (
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Lock className="h-3 w-3" /> Read-only
              </Badge>
            ) : null}
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
              Tenant Offboarding
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage data export archives, retention windows, two-operator purge scheduling, and grace-period restoration.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          {tenantFilterId ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs whitespace-nowrap shrink-0"
              onClick={resetFilters}
            >
              Show all tenants
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("ai-copilot")}
            className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
          </Button>
          {canManageTenants ? (
            <Button
              size="sm"
              variant="destructive"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap shrink-0"
              onClick={handleLaunchWizard}
              disabled={tenantRoster.length === 0}
            >
              <Plus className="h-3.5 w-3.5" /> Offboard tenant…
            </Button>
          ) : null}
        </div>
      </header>
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={true}
          loadingLabel="Loading offboarding data…"
        >
          <section
            aria-label="Tenant offboarding metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => updateFilterParams(statusFilter === "offboarding" ? "all" : "offboarding", purgeFilter)}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "offboarding" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Offboarding / Terminated</span>
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.terminatedCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Inside retention or archived</p>
            </button>

            <button
              type="button"
              onClick={() => updateFilterParams(statusFilter, purgeFilter === "scheduled" ? "all" : "scheduled")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                purgeFilter === "scheduled" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Scheduled Purges</span>
                <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.scheduledPurges}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Two-operator approved</p>
            </button>

            <button
              type="button"
              onClick={() => updateFilterParams(statusFilter, purgeFilter === "blocked" ? "all" : "blocked")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                purgeFilter === "blocked" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Blocked (Suspended)</span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.blockedPurges}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Holding retention lock</p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Recent Exports</span>
                <Download className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.lastExportCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Archive packages downloaded</p>
            </div>
          </section>

          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <PackageX className="h-4 w-4" /> Tenant Offboarding Queue
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" className="h-8 gap-1 text-xs">
                      <Bookmark className="h-3 w-3" /> Views ({views.length})
                      <ChevronDown className="h-3 w-3" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel className="text-xs">Saved Offboarding Views</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {views.length === 0 ? (
                      <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                        No saved views yet
                      </DropdownMenuItem>
                    ) : (
                      views.map((view) => (
                        <DropdownMenuItem
                          key={view.id}
                          className="text-xs flex items-center justify-between gap-2"
                          onClick={() => {
                            updateFilterParams(
                              view.filters.status ?? "all",
                              view.filters.purge ?? "all",
                            );
                            toast({
                              title: "View applied",
                              description: `Loaded saved view "${view.name}".`,
                            });
                          }}
                        >
                          <span className="truncate">{view.name}</span>
                          <button
                            type="button"
                            aria-label={`Delete view ${view.name}`}
                            className="text-muted-foreground hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteView(view.id);
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </DropdownMenuItem>
                      ))
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-xs flex items-center gap-1"
                      onClick={() => setSaveViewOpen(true)}
                    >
                      <Plus className="h-3 w-3" /> Save current filters
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={filteredRows}
                rowKey={(r) => r.id}
                onRowClick={(r) => setSelectedRowId(r.tenantId)}
                searchableText={(r) => `${r.tenant} ${r.status} ${r.plan} ${r.purgeStatus}`}
                searchPlaceholder="Search tenants…"
                emptyTitle="No tenants match filters"
                emptyDescription="Adjust status or purge filters to see other tenants."
                pageSize={10}
                toolbar={
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={statusFilter}
                      onValueChange={(next) => updateFilterParams(next, purgeFilter)}
                    >
                      <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by tenant status">
                        <SelectValue placeholder="All statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="suspended">Suspended</SelectItem>
                        <SelectItem value="offboarding">Offboarding</SelectItem>
                        <SelectItem value="terminated">Terminated</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={purgeFilter}
                      onValueChange={(next) => updateFilterParams(statusFilter, next)}
                    >
                      <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by purge status">
                        <SelectValue placeholder="All purge states" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All purge states</SelectItem>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="blocked">Blocked</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="none">None</SelectItem>
                      </SelectContent>
                    </Select>
                    {hasActiveFilters ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1 px-2.5 text-xs"
                        onClick={resetFilters}
                      >
                        <RotateCcw className="h-3 w-3" /> Reset
                      </Button>
                    ) : null}
                  </div>
                }
                exportCsv={{
                  filename: "tenant-offboarding",
                  headers: ["Tenant ID", "Tenant", "Status", "Plan", "Data Size", "Retention", "Purge Status"],
                  toRow: (r) => [
                    r.tenantId,
                    r.tenant,
                    r.status,
                    r.plan,
                    r.dataSize,
                    r.retentionPeriod,
                    r.purgeStatus,
                  ],
                }}
              />
            </CardContent>
          </Card>

          <Card className="bg-muted/30">
            <CardContent className="p-4">
              <h3 className="text-sm font-medium mb-2">Retention Policy Windows</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {RETENTION_PERIODS.map((p) => (
                  <div key={p.value} className="rounded bg-background border p-3">
                    <span className="text-xs font-medium text-muted-foreground">{p.label}</span>
                    <div className="mt-1 text-xs tabular-nums">
                      {p.days > 0 ? `${p.days} days retention` : "Archive retained"}
                    </div>
                  </div>
                ))}
              </div>
              <Separator className="my-3" />
              <p className="text-xs text-muted-foreground">
                Terminated and offboarding tenants remain recoverable inside their configured retention window.
                Permanent purge actions are two-operator approved and immutable in the audit ledger.
              </p>
            </CardContent>
          </Card>
        </PageAsyncBoundary>

        {/* Single SensitiveActionDialog for all destructive/restorative actions */}
        {pending && (
          <SensitiveActionDialog
            open={true}
            onOpenChange={(o) => { if (!o) setPending(null); }}
            actionKey={`tenant.${pending.action}`}
            tenantId={pending.tenantId}
            title={
              pending.action === "purge"
                ? `Schedule Purge — ${pending.tenant}`
                : pending.action === "restore"
                  ? `Restore — ${pending.tenant}`
                  : `Export — ${pending.tenant}`
            }
            consequence={
              pending.action === "purge"
                ? `Requests a two-operator purge schedule for ${pending.tenant} after ${RETENTION_PERIODS.find((policy) => policy.value === (retentionOverrides[pending.tenantId] ?? "90d"))?.label ?? "the configured retention period"}. This mock records the schedule; it does not immediately delete tenant data or run a physical deletion job.`
                : pending.action === "restore"
                  ? `Restoring ${pending.tenant} from the retention window reinstates active trading access and clears the purge schedule.`
                  : `Exporting a data package for ${pending.tenant} generates a downloadable archive of configuration, trade history, and compliance records.`
            }
            twoOperator={pending.action === "purge"}
            requireReason={pending.action === "purge" || pending.action === "restore"}
            approvalPayload={
              pending.action === "purge"
                ? {
                    tenantId: pending.tenantId,
                    retentionDays:
                      RETENTION_PERIODS.find(
                        (policy) =>
                          policy.value ===
                          (retentionOverrides[pending.tenantId] ?? "90d"),
                      )?.days ?? 90,
                  }
                : undefined
            }
            detail={
              pending.action === "purge"
                ? "Runbook TEN-09 · two-operator purge scheduling"
                : pending.action === "restore"
                  ? "Reactivate grade · 2FA + reason required"
                  : "Read-only archive export"
            }
            onExecute={(reason) => {
              const target = tenantRoster.find((t) => t.id === pending.tenantId);
              if (pending.action === "purge") {
                const retentionDays =
                  RETENTION_PERIODS.find(
                    (policy) =>
                      policy.value ===
                      (retentionOverrides[pending.tenantId] ?? "90d"),
                  )?.days ?? 90;
                const scheduledFor = new Date(
                  Date.now() + retentionDays * 24 * 60 * 60 * 1000,
                ).toISOString();
                updateTenant(pending.tenantId, {
                  purgeScheduledFor: scheduledFor,
                });
                recordAudit({
                  actor: user?.name ?? "Console operator",
                  action: "tenant.purge_scheduled",
                  target: pending.tenantId,
                  tenantId: pending.tenantId,
                  severity: "critical",
                  detail: `Purge scheduled for ${pending.tenant} in ${retentionDays} days. Reason: ${reason || "Retention policy"}.`,
                });
                toast({
                  title: "Purge scheduled",
                  description: `Purge for ${pending.tenant} scheduled in ${retentionDays} days.`,
                });
              } else if (pending.action === "restore") {
                updateTenant(pending.tenantId, {
                  status: "active",
                  purgeScheduledFor: undefined,
                  statusHistory: [
                    ...(target?.statusHistory ?? []),
                    {
                      status: "active",
                      at: new Date().toISOString(),
                      by: user?.name ?? "Console operator",
                      reason: reason || "Restored from offboarding retention window",
                    },
                  ],
                });
                recordAudit({
                  actor: user?.name ?? "Console operator",
                  action: "tenant.restored",
                  target: pending.tenantId,
                  tenantId: pending.tenantId,
                  severity: "warning",
                  detail: `Restored ${pending.tenant} to active status. Reason: ${reason || "Retention restore"}.`,
                });
                toast({
                  title: "Tenant restored",
                  description: `${pending.tenant} has been restored to active status.`,
                });
              } else {
                const nowIso = new Date().toISOString();
                const bundle = {
                  exportedAt: nowIso,
                  exportedBy: user?.name ?? "Console operator",
                  tenant: target ?? { id: pending.tenantId, name: pending.tenant },
                };
                if (typeof window !== "undefined") {
                  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
                    type: "application/json;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${pending.tenantId}-offboarding-archive.json`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                }
                setExportedAtByTenant((prev) => ({ ...prev, [pending.tenantId]: nowIso }));
                recordAudit({
                  actor: user?.name ?? "Console operator",
                  action: "tenant.archive_exported",
                  target: pending.tenantId,
                  tenantId: pending.tenantId,
                  severity: "info",
                  detail: `Exported offboarding data archive for ${pending.tenant}.`,
                });
                toast({
                  title: "Archive exported",
                  description: `Downloaded data package for ${pending.tenant}.`,
                });
              }
              setPending(null);
            }}
            onApprovalInitiated={(request) => {
              toast({
                title: "Approval requested",
                description: `${request.actionLabel} — a second operator must approve within 10 minutes.`,
              });
            }}
          />
        )}

        {/* Tenant picker before opening Offboarding Wizard */}
        <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Select tenant to offboard</DialogTitle>
              <DialogDescription>
                Choose the prop firm entering the two-operator offboarding workflow.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="offboard-tenant-select" className="text-xs">Tenant</Label>
              <Select value={wizardTenantId} onValueChange={setWizardTenantId}>
                <SelectTrigger id="offboard-tenant-select">
                  <SelectValue placeholder="Choose tenant…" />
                </SelectTrigger>
                <SelectContent>
                  {tenantRoster.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPickerOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={!wizardTenantId}
                onClick={() => {
                  setPickerOpen(false);
                  setWizardOpen(true);
                }}
              >
                Continue to offboarding wizard
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {wizardTenantId ? (
          <TenantOffboardingWizard
            tenantId={wizardTenantId}
            open={wizardOpen}
            onOpenChange={setWizardOpen}
          />
        ) : null}

        {/* Offboarding Inspector Sheet */}
        {(() => {
          const detailRow = selectedRowId
            ? allOffboardingRows.find((r) => r.tenantId === selectedRowId) ?? null
            : null;
          const detailTenant = detailRow
            ? tenantRoster.find((t) => t.id === detailRow.tenantId) ?? null
            : null;
          const canRestore =
            canManageTenants &&
            detailRow &&
            (detailRow.status === "terminated" || detailRow.status === "offboarding") &&
            detailRow.purgeStatus !== "completed";
          const canPurge = Boolean(
            canRestore && detailRow.retentionPeriod !== "indefinite",
          );
          return (
            <Sheet open={detailRow !== null} onOpenChange={(o) => { if (!o) setSelectedRowId(null); }}>
              <SheetContent size="lg">
                {detailRow ? (
                  <>
                    <SheetHeader>
                      <SheetTitle>{detailRow.tenant} — Offboarding Record</SheetTitle>
                      <SheetDescription>
                        Status: {detailRow.status} · Plan: {detailRow.plan} · Data volume: {detailRow.dataSize}
                      </SheetDescription>
                    </SheetHeader>
                    <SheetBody className="space-y-4 text-sm">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">Purge Status</p>
                          <p className="font-medium capitalize mt-0.5">{detailRow.purgeStatus}</p>
                        </div>
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">Retention Window</p>
                          <p className="font-medium mt-0.5">
                            {RETENTION_PERIODS.find((p) => p.value === detailRow.retentionPeriod)?.label ?? detailRow.retentionPeriod}
                          </p>
                        </div>
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">Purge Date / Eligibility</p>
                          <p className="font-mono text-sm mt-0.5 tabular-nums">
                            {typeof detailRow.daysUntilPurge === "number"
                              ? `${detailRow.daysUntilPurge} days ${
                                  detailRow.purgeStatus === "scheduled"
                                    ? "until scheduled purge"
                                    : "until eligible"
                                }`
                              : "Not available"}
                          </p>
                        </div>
                        <div className="rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">Last Archive Export</p>
                          <p className="text-xs mt-0.5">
                            {detailRow.lastExport ? formatUtcDateTime(detailRow.lastExport, mounted) : "None in this session"}
                          </p>
                        </div>
                      </div>

                      {detailTenant?.statusHistory && detailTenant.statusHistory.length > 0 ? (
                        <div className="rounded-md border p-3 space-y-2">
                          <p className="text-xs font-medium">Lifecycle History</p>
                          <div className="space-y-1.5 text-xs">
                            {detailTenant.statusHistory.slice(-5).reverse().map((h, i) => (
                              <div key={i} className="flex items-start justify-between gap-2 border-b last:border-b-0 pb-1.5 last:pb-0">
                                <div>
                                  <span className="font-medium capitalize">{h.status}</span>
                                  {h.reason ? <p className="text-muted-foreground">{h.reason}</p> : null}
                                </div>
                                <span className="text-[11px] text-muted-foreground shrink-0">{h.by}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap gap-2 pt-1">
                        {canExportData ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPending({ tenantId: detailRow.tenantId, tenant: detailRow.tenant, action: "export" })}
                          >
                            <Download className="h-3.5 w-3.5 me-1" /> Export Archive
                          </Button>
                        ) : null}
                        {canRestore ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPending({ tenantId: detailRow.tenantId, tenant: detailRow.tenant, action: "restore" })}
                          >
                            <RotateCcw className="h-3.5 w-3.5 me-1" /> Restore Tenant
                          </Button>
                        ) : null}
                        {canPurge ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            title={
                              detailRow.retentionPeriod === "indefinite"
                                ? "Indefinite retention cannot be scheduled for purge"
                                : undefined
                            }
                            onClick={() => setPending({ tenantId: detailRow.tenantId, tenant: detailRow.tenant, action: "purge" })}
                          >
                            <Trash2 className="h-3.5 w-3.5 me-1" /> Schedule Purge
                          </Button>
                        ) : null}
                      </div>
                    </SheetBody>
                    <SheetFooter className="flex-wrap sm:justify-between">
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setSelectedRowId(null)}>
                          Close
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedRowId(null);
                            navigate("tenant-detail", { id: detailRow.tenantId });
                          }}
                        >
                          View Tenant
                        </Button>
                      </div>
                      {canManageTenants ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setWizardTenantId(detailRow.tenantId);
                            setSelectedRowId(null);
                            setWizardOpen(true);
                          }}
                        >
                          Launch Offboarding Wizard
                        </Button>
                      ) : null}
                    </SheetFooter>
                  </>
                ) : null}
              </SheetContent>
            </Sheet>
          );
        })()}
      </PageContent>
      <PromptDialog
        open={saveViewOpen}
        onOpenChange={setSaveViewOpen}
        title="Save offboarding view"
        description="Save current status and purge filters for quick recall."
        label="View name"
        defaultValue={`View ${views.length + 1}`}
        confirmLabel="Save view"
        onConfirm={(name) => {
          saveView(name, { status: statusFilter, purge: purgeFilter });
          toast({ title: "View saved", description: `Saved offboarding view "${name}".` });
        }}
      />
    </Page>
  );
}