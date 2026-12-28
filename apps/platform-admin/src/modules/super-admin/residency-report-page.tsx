"use client";

/**
 * Data Residency Report — live tenant region pins & data-class mapping.
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  useTenants,
  DATA_CLASSES,
  DATA_CLASS_MAP,
  dataLocationFor,
  type DataClass,
} from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import { downloadText, sha256Hex } from "./bundle-utils";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  Eye,
  Globe,
  Layers,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface ResidencyRow {
  tenantId: string;
  name: string;
  plan: string;
  region?: string;
  locations: Record<DataClass, { location: string; pinned: boolean }>;
  pinned: boolean;
}

export function ResidencyReportPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canConfigurePin = !isReadOnly && can(["*", "platform.tenants.manage"], user);

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 300 }), []);

  const tenants = useTenants();
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [pinFilter, setPinFilter] = useState<"all" | "pinned" | "unpinned">("all");
  const [regionFilter, setRegionFilter] = useState<string>("all");

  const rows = useMemo<ResidencyRow[]>(
    () =>
      tenants
        .filter((t) => t.id !== "platform")
        .map((t: TenantContext) => {
          const locations = {} as ResidencyRow["locations"];
          for (const cls of DATA_CLASSES) locations[cls] = dataLocationFor(t, cls);
          return {
            tenantId: t.id,
            name: t.name,
            plan: t.plan,
            ...(t.region ? { region: t.region } : {}),
            locations,
            pinned: Boolean(t.region),
          };
        }),
    [tenants],
  );

  const availableRegions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.region) set.add(r.region);
    }
    return Array.from(set).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (pinFilter === "pinned" && !r.pinned) return false;
      if (pinFilter === "unpinned" && r.pinned) return false;
      if (regionFilter !== "all" && (r.region ?? "unpinned") !== regionFilter) return false;
      return true;
    });
  }, [rows, pinFilter, regionFilter]);

  const stats = useMemo(() => {
    const pinned = rows.filter((r) => r.pinned);
    return {
      total: rows.length,
      pinned: pinned.length,
      unpinned: rows.length - pinned.length,
      regions: availableRegions.length,
      regionList: availableRegions,
      classes: DATA_CLASSES.length,
    };
  }, [rows, availableRegions]);

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "name", header: "Tenant Name", value: (r) => r.name },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "region", header: "Region Pin", value: (r) => r.region ?? "unpinned" },
        { key: "pinned", header: "Pin Status", value: (r) => (r.pinned ? "pinned" : "unpinned") },
        ...DATA_CLASSES.map((cls) => ({
          key: cls,
          header: DATA_CLASS_MAP[cls].label,
          value: (r: ResidencyRow) => r.locations[cls].location,
        })),
      ],
      `data-residency-report-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "residency.report_exported_csv",
      target: "residency-report",
      severity: "info",
      detail: `Exported data residency CSV (${filteredRows.length} tenants).`,
    });
  };

  const handleExportJsonAttestation = () => {
    const payload = {
      schema: "pfaas.data-residency-attestation.v1",
      generatedAt: new Date().toISOString(),
      generatedBy: user.name,
      dataClasses: DATA_CLASSES.map((cls) => ({
        key: cls,
        ...DATA_CLASS_MAP[cls],
      })),
      tenants: filteredRows,
    };
    const digest = sha256Hex(JSON.stringify(payload));
    const sealed = JSON.stringify({ ...payload, sha256: digest }, null, 2);
    const filename = `data-residency-attestation-${new Date().toISOString().slice(0, 10)}.json`;
    downloadText(sealed, filename, "application/json");
    recordAudit({
      actor: user.name,
      action: "residency.attestation_exported",
      target: "residency-report",
      severity: "info",
      detail: `Downloaded SHA-256 residency attestation (${filteredRows.length} tenants, sha256:${digest.slice(0, 12)}…).`,
    });
    toast({
      title: "Residency attestation downloaded",
      description: `${filename} sealed with SHA-256 digest ${digest.slice(0, 12)}….`,
    });
  };

  const columns: Column<ResidencyRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <div className="min-w-0">
          <p className="text-sm font-medium">{r.name}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{r.tenantId}</p>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "pin",
      header: "Region Pin",
      cell: (r) =>
        r.region ? (
          <span className="flex items-center gap-1 text-xs font-medium">
            <MapPin className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden />
            {r.region}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Unpinned</span>
        ),
      sortValue: (r) => r.region ?? "",
    },
    {
      key: "coreKyc",
      header: "Core / KYC Region",
      cell: (r) => (
        <div className="text-xs">
          <p className="font-mono font-medium">{r.locations.core.location}</p>
          <p className="text-[10px] text-muted-foreground">
            KYC: {r.locations.kyc.location}
          </p>
        </div>
      ),
      sortValue: (r) => r.locations.core.location,
    },
    {
      key: "backups",
      header: "Audit / Backups",
      cell: (r) => (
        <div className="text-xs">
          <p className="font-mono font-medium">{r.locations.backups.location}</p>
          <p className="text-[10px] text-muted-foreground">
            Audit: {r.locations.audit.location}
          </p>
        </div>
      ),
      sortValue: (r) => r.locations.backups.location,
    },
    {
      key: "status",
      header: "Pin Status",
      cell: (r) => (
        <StatusBadge tone={r.pinned ? "success" : "warning"}>
          {r.pinned ? "pinned" : "unpinned"}
        </StatusBadge>
      ),
      sortValue: (r) => (r.pinned ? 0 : 1),
    },
    {
      key: "actions",
      header: "Breakdown",
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1 px-2 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTenantId(r.tenantId);
          }}
        >
          <Eye className="h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ];

  const selectedRow = selectedTenantId
    ? rows.find((r) => r.tenantId === selectedTenantId) ?? null
    : null;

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
                  stats.unpinned > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.unpinned > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.unpinned > 0
                  ? `${stats.unpinned} tenant${stats.unpinned === 1 ? "" : "s"} using default fallback region`
                  : "All tenants explicitly region-pinned"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Data Residency Report
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect live region placement across all {stats.classes} tracked data classes derived from each tenant&apos;s stored residency pin and fallback defaults.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              onClick={handleExportJsonAttestation}
              disabled={filteredRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              JSON Attestation
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading residency report…"
        >
          {/* ══ ZONE 2: 4-Column Clickable KPI Strip ══ */}
          <section
            aria-label="Residency metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setPinFilter((f) => (f === "pinned" ? "all" : "pinned"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                pinFilter === "pinned" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenants Pinned</span>
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.pinned} / {stats.total}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter pinned tenants
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPinFilter((f) => (f === "unpinned" ? "all" : "unpinned"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
                pinFilter === "unpinned"
                  ? "border-primary ring-1 ring-primary/30"
                  : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Unpinned Tenants</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    stats.unpinned > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.unpinned}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Using platform fallback defaults
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Regions in Use</span>
                <Globe className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.regions}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {stats.regionList.join(", ") || "No explicit pins"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Data Classes Tracked</span>
                <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.classes}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click any row for 7-class map
              </p>
            </div>
          </section>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <Select value={regionFilter} onValueChange={setRegionFilter}>
              <SelectTrigger className="h-8 w-[190px] text-xs" aria-label="Filter by region">
                <SelectValue placeholder="All regions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All regions</SelectItem>
                <SelectItem value="unpinned">Unpinned (default)</SelectItem>
                {availableRegions.map((reg) => (
                  <SelectItem key={reg} value={reg}>
                    {reg}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={pinFilter}
              onValueChange={(v) => setPinFilter(v as typeof pinFilter)}
            >
              <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by pin status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pinned">Pinned only</SelectItem>
                <SelectItem value="unpinned">Unpinned only</SelectItem>
              </SelectContent>
            </Select>

            {(regionFilter !== "all" || pinFilter !== "all") ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setRegionFilter("all");
                  setPinFilter("all");
                }}
              >
                Reset filters
              </Button>
            ) : null}
          </div>

          <Card className="min-w-0">
            <CardContent className="overflow-x-auto p-0">
              <DataTable<ResidencyRow>
                columns={columns}
                data={filteredRows}
                rowKey={(r) => r.tenantId}
                onRowClick={(r) => setSelectedTenantId(r.tenantId)}
                searchableText={(r) => `${r.name} ${r.tenantId} ${r.region ?? "unpinned"}`}
                searchPlaceholder="Search tenants or regions…"
                pageSize={10}
                emptyTitle="No matching tenants"
                emptyDescription="Adjust the region or pin-status filter to inspect tenants."
              />
            </CardContent>
          </Card>

          {/* Published Data-Class Map Policy */}
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Published Data-Class Placement Policy</h2>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2.5 text-xs text-muted-foreground sm:grid-cols-2">
              {DATA_CLASSES.map((cls) => {
                const policy = DATA_CLASS_MAP[cls];
                return (
                  <div key={cls} className="rounded-md border p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">{policy.label}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {policy.followsPin ? "follows pin" : "execution mirror"}
                      </Badge>
                    </div>
                    <p className="mt-1">{policy.description}</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="flex items-start gap-2.5 rounded-lg border border-amber-600/25 bg-amber-500/5 p-3 text-xs text-muted-foreground">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden
            />
            <span>
              Residency locations derive live from each tenant&apos;s stored region pin. Unpinned tenants explicitly display platform fallback regions rather than implying isolated pinning.
            </span>
          </div>
        </PageAsyncBoundary>

        {/* Tenant 7-Class Residency Sheet */}
        <Sheet
          open={selectedRow !== null}
          onOpenChange={(o) => {
            if (!o) setSelectedTenantId(null);
          }}
        >
          <SheetContent size="md">
            {selectedRow ? (
              <>
                <SheetHeader>
                  <SheetTitle className="flex flex-wrap items-center gap-2">
                    <span>{selectedRow.name}</span>
                    <StatusBadge tone={selectedRow.pinned ? "success" : "warning"}>
                      {selectedRow.pinned ? "pinned" : "unpinned"}
                    </StatusBadge>
                  </SheetTitle>
                  <SheetDescription>
                    Plan: {selectedRow.plan} · Region pin:{" "}
                    {selectedRow.region ?? "Unpinned (default fallback)"}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-2.5 text-sm">
                  {DATA_CLASSES.map((cls) => {
                    const loc = selectedRow.locations[cls];
                    const policy = DATA_CLASS_MAP[cls];
                    return (
                      <div key={cls} className="space-y-1 rounded-md border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-xs sm:text-sm">{policy.label}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {loc.location}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{policy.description}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {policy.followsPin
                            ? loc.pinned
                              ? "Pinned to tenant region"
                              : "Fallback default region"
                            : "Execution mirror"}
                        </p>
                      </div>
                    );
                  })}
                </SheetBody>
                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                    Close
                  </Button>
                  {canConfigurePin ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        const tid = selectedRow.tenantId;
                        setSelectedTenantId(null);
                        navigate("tenant-detail", { id: tid, tab: "configuration" });
                      }}
                    >
                      Configure Tenant Region Pin
                      <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                    </Button>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
