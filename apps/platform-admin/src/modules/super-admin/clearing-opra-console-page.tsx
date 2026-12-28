"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Download,
  FileCheck2,
  Layers,
  Lock,
  Network,
  Plus,
  Receipt,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  addClearingRoute,
  markOpraInvoiced,
  reconcileOpraSeats,
  useClearingOpra,
  type ClearingRouteRow,
} from "@/lib/platform/clearing-opra-store";
import { createInvoice, type InvoiceLine } from "@/lib/platform/invoice-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const PRO_SEAT_FEE_USD = 125;
const NON_PRO_SEAT_FEE_USD = 15;

type PendingControl =
  | { kind: "0dte"; route: ClearingRouteRow }
  | { kind: "status"; route: ClearingRouteRow; nextStatus: ClearingRouteRow["status"] };

const STATUS_TONE: Record<ClearingRouteRow["status"], "success" | "warning" | "danger"> = {
  active: "success",
  throttled: "warning",
  maintenance: "danger",
};

const ATTESTATION_TONE: Record<ClearingRouteRow["attestationStatus"], "success" | "warning" | "danger"> = {
  verified: "success",
  pending: "warning",
  overdue: "danger",
};

function computeOpraPassThrough(proSeats: number, nonProSeats: number) {
  const proAmount = proSeats * PRO_SEAT_FEE_USD;
  const nonProAmount = nonProSeats * NON_PRO_SEAT_FEE_USD;
  const subtotal = proAmount + nonProAmount;
  const tax = Math.round(subtotal * 0.18);
  return { proAmount, nonProAmount, subtotal, tax, total: subtotal + tax };
}

export function ClearingOpraConsolePage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const routes = useClearingOpra();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);
  const canReadTenants = can("platform.tenants.read", user);
  const canManageBilling = !isReadOnly && can(["*", "platform.billing.manage"], user);

  const liveTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const [brokerFilter, setBrokerFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ClearingRouteRow["status"]>("all");
  const [inspectorId, setInspectorId] = useState<string | null>(null);
  const [pendingControl, setPendingControl] = useState<PendingControl | null>(null);

  // Add Clearing Route modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newTenantId, setNewTenantId] = useState("");
  const [newBroker, setNewBroker] = useState<ClearingRouteRow["clearingBroker"]>("DAS Trader");
  const [newLicense, setNewLicense] = useState<ClearingRouteRow["marketDataLicense"]>("OPRA Level 2");
  const [newLocatePool, setNewLocatePool] = useState("150000");
  const [newProSeats, setNewProSeats] = useState("6");
  const [newNonProSeats, setNewNonProSeats] = useState("80");
  const [newCutoff, setNewCutoff] = useState("15:45 ET");
  const [newAutoLiquidate, setNewAutoLiquidate] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);

  // OPRA Seat Reconciliation modal state
  const [reconRoute, setReconRoute] = useState<ClearingRouteRow | null>(null);
  const [reconProSeats, setReconProSeats] = useState("0");
  const [reconNonProSeats, setReconNonProSeats] = useState("0");

  const activeRoutes = useMemo(() => routes.filter((r) => r.status === "active"), [routes]);
  const activeOpraFeeds = useMemo(
    () =>
      activeRoutes.filter((r) => r.marketDataLicense.startsWith("OPRA")).length,
    [activeRoutes],
  );
  const totalLocateCapacity = useMemo(
    () => activeRoutes.reduce((s, r) => s + r.locatePoolUsd, 0),
    [activeRoutes],
  );
  const zeroDteProtected = useMemo(
    () => routes.filter((r) => r.autoLiquidate0Dte).length,
    [routes],
  );
  const zeroDteCoveragePct = routes.length === 0 ? 0 : Math.round((zeroDteProtected / routes.length) * 100);

  const filteredRoutes = useMemo(
    () =>
      routes.filter((r) => {
        if (brokerFilter !== "all" && r.clearingBroker !== brokerFilter) return false;
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        return true;
      }),
    [routes, brokerFilter, statusFilter],
  );

  const inspectorRoute = useMemo(
    () => routes.find((r) => r.id === inspectorId) ?? null,
    [routes, inspectorId],
  );

  const openAddModal = () => {
    setAddError(null);
    if (!newTenantId && liveTenants.length > 0) {
      setNewTenantId(liveTenants[0].id);
    }
    setAddOpen(true);
  };

  const handleAddRoute = () => {
    if (!canManage) return;
    const tenant = liveTenants.find((t) => t.id === newTenantId);
    if (!tenant) {
      setAddError("Select a live tenant before adding a clearing route.");
      return;
    }
    const locatePoolUsd = Number(newLocatePool);
    const opraProSeats = Math.floor(Number(newProSeats));
    const opraNonProSeats = Math.floor(Number(newNonProSeats));
    if (!Number.isFinite(locatePoolUsd) || locatePoolUsd < 0) {
      setAddError("HTB locate credit line must be a non-negative dollar amount.");
      return;
    }
    if (!Number.isFinite(opraProSeats) || opraProSeats < 0 || !Number.isFinite(opraNonProSeats) || opraNonProSeats < 0) {
      setAddError("OPRA seat counts must be non-negative integers.");
      return;
    }

    const created = addClearingRoute(
      {
        tenantId: tenant.id,
        tenantName: tenant.name,
        clearingBroker: newBroker,
        marketDataLicense: newLicense,
        locatePoolUsd,
        opraProSeats,
        opraNonProSeats,
        attestationStatus: "pending",
        autoLiquidate0Dte: newAutoLiquidate,
        cutoffEt: newCutoff.trim() || "15:45 ET",
      },
      user.name,
    );
    setAddOpen(false);
    toast({
      title: `Clearing route ${created.id} added`,
      description: `Connected ${created.clearingBroker} (${created.marketDataLicense}) for ${tenant.name}.`,
    });
  };

  const openReconModal = (route: ClearingRouteRow) => {
    setInspectorId(null);
    setReconRoute(route);
    setReconProSeats(String(route.opraProSeats));
    setReconNonProSeats(String(route.opraNonProSeats));
  };

  const handleSaveReconciliation = () => {
    if (!reconRoute || !canManage) return;
    const pro = Math.max(0, Math.floor(Number(reconProSeats) || 0));
    const nonPro = Math.max(0, Math.floor(Number(reconNonProSeats) || 0));
    reconcileOpraSeats(reconRoute.id, pro, nonPro, user.name);
    toast({
      title: "OPRA seats reconciled",
      description: `${reconRoute.tenantName} (${reconRoute.id}) attested at ${pro} Pro / ${nonPro} Non-Pro seats.`,
    });
    setReconRoute(null);
  };

  const handlePostInvoice = (route: ClearingRouteRow) => {
    if (!canManageBilling) return;
    const proSeats = reconRoute?.id === route.id ? Math.max(0, Math.floor(Number(reconProSeats) || 0)) : route.opraProSeats;
    const nonProSeats = reconRoute?.id === route.id ? Math.max(0, Math.floor(Number(reconNonProSeats) || 0)) : route.opraNonProSeats;
    const calc = computeOpraPassThrough(proSeats, nonProSeats);
    const lines: InvoiceLine[] = [
      {
        id: `opra-pro-${route.id}`,
        description: `${route.marketDataLicense} Pro seats (${proSeats} × $${PRO_SEAT_FEE_USD}/mo)`,
        quantity: proSeats,
        unitPrice: PRO_SEAT_FEE_USD,
        amount: calc.proAmount,
      },
      {
        id: `opra-nonpro-${route.id}`,
        description: `${route.marketDataLicense} Non-Pro seats (${nonProSeats} × $${NON_PRO_SEAT_FEE_USD}/mo)`,
        quantity: nonProSeats,
        unitPrice: NON_PRO_SEAT_FEE_USD,
        amount: calc.nonProAmount,
      },
    ];
    const res = createInvoice(
      route.tenantId,
      {
        lines,
        subtotal: calc.subtotal,
        tax: calc.tax,
        total: calc.total,
        status: "sent",
        notes: `OPRA/SIP pass-through fee for ${route.id} (${route.clearingBroker}).`,
      },
      user.name,
    );
    if (!res.invoice?.id) {
      toast({
        title: "Invoice creation failed",
        description: res.description || "Could not locate tenant in billing ledger.",
        variant: "destructive",
      });
      return;
    }
    markOpraInvoiced(route.id, res.invoice.id, user.name);
    if (reconRoute?.id === route.id) setReconRoute(null);
    toast({
      title: `Pass-through invoice ${res.invoice.invoiceNumber} posted`,
      description: `${route.tenantName} billed $${calc.total.toLocaleString()} for ${route.marketDataLicense} seats.`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      filteredRoutes,
      [
        { key: "id", header: "Route ID", value: (r) => r.id },
        { key: "tenant", header: "Tenant", value: (r) => r.tenantName },
        { key: "broker", header: "Clearing Broker", value: (r) => r.clearingBroker },
        { key: "license", header: "Data License", value: (r) => r.marketDataLicense },
        { key: "locatePoolUsd", header: "HTB Locate Pool (USD)", value: (r) => r.locatePoolUsd },
        { key: "proSeats", header: "OPRA Pro Seats", value: (r) => r.opraProSeats },
        { key: "nonProSeats", header: "OPRA Non-Pro Seats", value: (r) => r.opraNonProSeats },
        { key: "attestation", header: "Attestation", value: (r) => r.attestationStatus },
        { key: "zeroDte", header: "Auto-Liquidate 0DTE", value: (r) => (r.autoLiquidate0Dte ? "yes" : "no") },
        { key: "cutoff", header: "Cutoff ET", value: (r) => r.cutoffEt },
        { key: "fixLatencyMs", header: "FIX Latency (ms)", value: (r) => r.fixLatencyMs },
        { key: "rejectRatePct", header: "Reject Rate (%)", value: (r) => r.rejectRatePct },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "invoiceId", header: "Invoice ID", value: (r) => r.invoiceId ?? "" },
      ],
      `clearing-opra-routes-${Date.now()}.csv`,
    );
    if (filteredRoutes.length > 0) {
      recordAudit({
        actor: user.name,
        action: "clearing.export",
        target: "clearing-opra",
        tenantId: "platform",
        severity: "info",
        detail: `Exported ${filteredRoutes.length} clearing route(s) to CSV.`,
      });
    }
  };

  const openControlFromInspector = (next: PendingControl) => {
    setInspectorId(null);
    setPendingControl(next);
  };

  const columns: Column<ClearingRouteRow>[] = [
    {
      key: "tenant",
      header: "Tenant / Route",
      sortValue: (r) => r.tenantName,
      cell: (row) => (
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{row.tenantName}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{row.id}</span>
        </div>
      ),
    },
    {
      key: "broker",
      header: "Clearing Broker",
      sortValue: (r) => r.clearingBroker,
      cell: (row) => <span className="text-sm text-foreground">{row.clearingBroker}</span>,
    },
    {
      key: "license",
      header: "Data License",
      sortValue: (r) => r.marketDataLicense,
      cell: (row) => (
        <div className="flex flex-col">
          <span className="text-xs text-foreground">{row.marketDataLicense}</span>
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {row.opraProSeats} Pro / {row.opraNonProSeats} Non-Pro
          </span>
        </div>
      ),
    },
    {
      key: "locatePoolUsd",
      header: <span className="block text-end">HTB Pool</span>,
      numeric: true,
      sortValue: (r) => r.locatePoolUsd,
      cell: (row) => (
        <span className="block text-end font-mono text-xs tabular-nums">
          ${row.locatePoolUsd.toLocaleString()}
        </span>
      ),
    },
    {
      key: "telemetry",
      header: "FIX Telemetry",
      sortValue: (r) => r.fixLatencyMs,
      cell: (row) => (
        <div className="font-mono text-[11px] tabular-nums">
          <span className={cn(row.fixLatencyMs > 20 ? "text-amber-600 dark:text-amber-400" : "text-foreground")}>
            {row.fixLatencyMs} ms
          </span>
          <span className="ms-1.5 text-muted-foreground">
            ({row.rejectRatePct.toFixed(2)}% rej)
          </span>
        </div>
      ),
    },
    {
      key: "zeroDte",
      header: "0DTE Guard",
      sortValue: (r) => (r.autoLiquidate0Dte ? 1 : 0),
      cell: (row) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Switch
            checked={row.autoLiquidate0Dte}
            disabled={!canManage}
            aria-label={`Toggle 0DTE guard for ${row.tenantName} ${row.clearingBroker}`}
            onCheckedChange={() => setPendingControl({ kind: "0dte", route: row })}
          />
          <span className="font-mono text-[10px] text-muted-foreground">{row.cutoffEt}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (row) => (
        <StatusBadge tone={STATUS_TONE[row.status]}>
          <span className="capitalize">{row.status}</span>
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: <span className="block text-end">Actions</span>,
      sortValue: (r) => r.attestationStatus,
      cell: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canManage ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => openReconModal(row)}
            >
              <FileCheck2 className="me-1 h-3 w-3" />
              OPRA
            </Button>
          ) : null}
          {canManage ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              onClick={() =>
                setPendingControl({
                  kind: "status",
                  route: row,
                  nextStatus: row.status === "active" ? "throttled" : "active",
                })
              }
            >
              {row.status === "active" ? "Throttle" : "Restore"}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const throttledCount = routes.filter((r) => r.status !== "active").length;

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
                  throttledCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    throttledCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {throttledCount > 0
                  ? `${throttledCount} clearing gateway${throttledCount === 1 ? "" : "s"} throttled or paused`
                  : "All FIX clearing gateways healthy"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Clearing &amp; OPRA Options Licensing Console
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Control FIX clearing routes, OPRA Pro/Non-Pro seat reconciliation, HTB locate pools, and automated 0DTE expiration guards.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {canManage ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={openAddModal}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Clearing Route
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Clearing and OPRA summary"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Clearing Venues</span>
              <Network className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {activeRoutes.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Of {routes.length} configured FIX/REST route{routes.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active OPRA Feeds</span>
              <Activity className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {activeOpraFeeds}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              OPRA Level 1 &amp; Level 2 active only
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active HTB Locate Pool</span>
              <Layers className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${(totalLocateCapacity / 1000).toFixed(0)}k
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Short-borrow credit on active routes
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">0DTE Guard Coverage</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {zeroDteCoveragePct}%
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {zeroDteProtected}/{routes.length} routes armed before 16:00 ET
            </p>
          </div>
        </section>

        {/* DataTable Card */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Tenant Clearing Gateways &amp; OPRA Licensing</CardTitle>
              <CardDescription className="text-xs">
                Click any row for FIX latency/reject telemetry, attestation status, and pass-through billing.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={brokerFilter} onValueChange={setBrokerFilter}>
                <SelectTrigger className="h-8 w-[160px] text-xs">
                  <SelectValue placeholder="All brokers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All brokers</SelectItem>
                  <SelectItem value="DAS Trader">DAS Trader</SelectItem>
                  <SelectItem value="Sterling">Sterling</SelectItem>
                  <SelectItem value="IBKR">IBKR</SelectItem>
                  <SelectItem value="Alpaca">Alpaca</SelectItem>
                </SelectContent>
              </Select>
              <div className="inline-flex items-center rounded-md border bg-muted/30 p-0.5">
                {(["all", "active", "throttled", "maintenance"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={cn(
                      "rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                      statusFilter === st
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <DataTable
              columns={columns}
              data={filteredRoutes}
              rowKey={(r) => r.id}
              onRowClick={(r) => setInspectorId(r.id)}
              pageSize={10}
              searchableText={(r) =>
                `${r.id} ${r.tenantName} ${r.tenantId} ${r.clearingBroker} ${r.marketDataLicense} ${r.status} ${r.attestationStatus}`
              }
              searchPlaceholder="Search route ID, tenant, broker, or license…"
              emptyTitle="No clearing routes match"
              emptyDescription="Adjust filters or add a new clearing gateway route."
            />
          </CardContent>
        </Card>

        {/* FIX Telemetry Inspector Sheet */}
        <Sheet open={inspectorRoute !== null} onOpenChange={(o) => { if (!o) setInspectorId(null); }}>
          <SheetContent size="lg">
            {inspectorRoute ? (
              <>
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <Network className="h-4 w-4 text-primary" />
                    {inspectorRoute.tenantName}
                  </SheetTitle>
                  <SheetDescription>
                    {inspectorRoute.clearingBroker} · {inspectorRoute.id}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">FIX Latency</p>
                      <p className={cn(
                        "mt-1 font-mono text-lg font-semibold tabular-nums",
                        inspectorRoute.fixLatencyMs > 20 ? "text-amber-600 dark:text-amber-400" : "text-foreground",
                      )}>
                        {inspectorRoute.fixLatencyMs} ms
                      </p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Reject Rate</p>
                      <p className={cn(
                        "mt-1 font-mono text-lg font-semibold tabular-nums",
                        inspectorRoute.rejectRatePct >= 0.3 ? "text-rose-600 dark:text-rose-400" : "text-foreground",
                      )}>
                        {inspectorRoute.rejectRatePct.toFixed(2)}%
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Gateway Status</span>
                      <StatusBadge tone={STATUS_TONE[inspectorRoute.status]}>
                        <span className="capitalize">{inspectorRoute.status}</span>
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Data License</span>
                      <span className="font-medium">{inspectorRoute.marketDataLicense}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Attestation Status</span>
                      <StatusBadge tone={ATTESTATION_TONE[inspectorRoute.attestationStatus]}>
                        <span className="capitalize">{inspectorRoute.attestationStatus}</span>
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">OPRA Seats (Pro / Non-Pro)</span>
                      <span className="font-mono tabular-nums">
                        {inspectorRoute.opraProSeats} / {inspectorRoute.opraNonProSeats}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">HTB Locate Pool</span>
                      <span className="font-mono tabular-nums">${inspectorRoute.locatePoolUsd.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">0DTE Auto-Liquidate</span>
                      <span>{inspectorRoute.autoLiquidate0Dte ? `Armed (${inspectorRoute.cutoffEt})` : "Paused"}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Pass-Through Invoice</span>
                      <span className="font-mono">{inspectorRoute.invoiceId ?? "Unbilled"}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canReadTenants ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const tid = inspectorRoute.tenantId;
                          setInspectorId(null);
                          navigate("tenant-detail", { id: tid });
                        }}
                      >
                        <Building2 className="me-1.5 h-3.5 w-3.5" />
                        Tenant Detail
                        <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
                      </Button>
                    ) : null}
                    {inspectorRoute.invoiceId ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const invId = inspectorRoute.invoiceId!;
                          setInspectorId(null);
                          navigate("invoice-detail", { id: invId });
                        }}
                      >
                        <Receipt className="me-1.5 h-3.5 w-3.5" />
                        Open Invoice
                      </Button>
                    ) : null}
                  </div>
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setInspectorId(null)}>
                    Close
                  </Button>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openReconModal(inspectorRoute)}
                      >
                        <FileCheck2 className="me-1.5 h-3.5 w-3.5" />
                        Reconcile OPRA
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openControlFromInspector({ kind: "0dte", route: inspectorRoute })}
                      >
                        {inspectorRoute.autoLiquidate0Dte ? "Pause 0DTE" : "Arm 0DTE"}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          openControlFromInspector({
                            kind: "status",
                            route: inspectorRoute,
                            nextStatus: inspectorRoute.status === "active" ? "throttled" : "active",
                          })
                        }
                      >
                        {inspectorRoute.status === "active" ? "Throttle Gateway" : "Restore Gateway"}
                      </Button>
                    </div>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Add Clearing Route Modal */}
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Add Clearing Route</DialogTitle>
              <DialogDescription>
                Connect a live tenant to a FIX/REST execution venue and register initial OPRA/SIP seat allocations.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="clr-tenant" className="text-xs">Tenant</Label>
                <Select value={newTenantId} onValueChange={setNewTenantId}>
                  <SelectTrigger id="clr-tenant" className="h-9 text-xs">
                    <SelectValue placeholder="Select a live tenant" />
                  </SelectTrigger>
                  <SelectContent>
                    {liveTenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="clr-broker" className="text-xs">Clearing Broker</Label>
                  <Select value={newBroker} onValueChange={(v) => setNewBroker(v as ClearingRouteRow["clearingBroker"])}>
                    <SelectTrigger id="clr-broker" className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DAS Trader">DAS Trader</SelectItem>
                      <SelectItem value="Sterling">Sterling</SelectItem>
                      <SelectItem value="IBKR">IBKR</SelectItem>
                      <SelectItem value="Alpaca">Alpaca</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="clr-license" className="text-xs">Market Data License</Label>
                  <Select value={newLicense} onValueChange={(v) => setNewLicense(v as ClearingRouteRow["marketDataLicense"])}>
                    <SelectTrigger id="clr-license" className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="OPRA Level 1">OPRA Level 1</SelectItem>
                      <SelectItem value="OPRA Level 2">OPRA Level 2</SelectItem>
                      <SelectItem value="Nasdaq TotalView">Nasdaq TotalView</SelectItem>
                      <SelectItem value="SIP Consolidated">SIP Consolidated</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="clr-pool" className="text-xs">HTB Pool (USD)</Label>
                  <Input id="clr-pool" type="number" min={0} value={newLocatePool} onChange={(e) => setNewLocatePool(e.target.value)} className="h-9 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="clr-pro" className="text-xs">OPRA Pro Seats</Label>
                  <Input id="clr-pro" type="number" min={0} value={newProSeats} onChange={(e) => setNewProSeats(e.target.value)} className="h-9 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="clr-nonpro" className="text-xs">Non-Pro Seats</Label>
                  <Input id="clr-nonpro" type="number" min={0} value={newNonProSeats} onChange={(e) => setNewNonProSeats(e.target.value)} className="h-9 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="clr-cutoff" className="text-xs">0DTE Cutoff (ET)</Label>
                  <Input id="clr-cutoff" value={newCutoff} onChange={(e) => setNewCutoff(e.target.value)} className="h-9 font-mono text-xs" />
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
                  <span className="font-medium text-foreground">Auto-liquidate 0DTE</span>
                  <Switch checked={newAutoLiquidate} onCheckedChange={setNewAutoLiquidate} />
                </div>
              </div>
              {addError ? (
                <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {addError}
                </div>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button onClick={handleAddRoute}>Create Route</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* OPRA Seat Reconciliation Modal */}
        <Dialog open={reconRoute !== null} onOpenChange={(o) => { if (!o) setReconRoute(null); }}>
          <DialogContent className="sm:max-w-md">
            {reconRoute ? (() => {
              const pro = Math.max(0, Math.floor(Number(reconProSeats) || 0));
              const nonPro = Math.max(0, Math.floor(Number(reconNonProSeats) || 0));
              const calc = computeOpraPassThrough(pro, nonPro);
              return (
                <>
                  <DialogHeader>
                    <DialogTitle>OPRA Seat Reconciliation — {reconRoute.id}</DialogTitle>
                    <DialogDescription>
                      Attest Pro and Non-Pro seats for {reconRoute.tenantName} ({reconRoute.marketDataLicense}) and optionally post a pass-through invoice.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="recon-pro" className="text-xs">Pro Seats (${PRO_SEAT_FEE_USD}/mo)</Label>
                        <Input id="recon-pro" type="number" min={0} value={reconProSeats} onChange={(e) => setReconProSeats(e.target.value)} className="h-9 font-mono text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="recon-nonpro" className="text-xs">Non-Pro Seats (${NON_PRO_SEAT_FEE_USD}/mo)</Label>
                        <Input id="recon-nonpro" type="number" min={0} value={reconNonProSeats} onChange={(e) => setReconNonProSeats(e.target.value)} className="h-9 font-mono text-xs" />
                      </div>
                    </div>
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Pro fee ({pro} seats)</span>
                        <span className="font-mono tabular-nums">${calc.proAmount.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Non-Pro fee ({nonPro} seats)</span>
                        <span className="font-mono tabular-nums">${calc.nonProAmount.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Tax (18%)</span>
                        <span className="font-mono tabular-nums">${calc.tax.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between border-t pt-1.5 text-sm font-semibold text-foreground">
                        <span>Pass-Through Total</span>
                        <span className="font-mono tabular-nums">${calc.total.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                  <DialogFooter className="flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setReconRoute(null)}>Cancel</Button>
                    <Button variant="secondary" onClick={handleSaveReconciliation}>
                      <FileCheck2 className="me-1.5 h-3.5 w-3.5" />
                      Save Attestation
                    </Button>
                    {canManageBilling ? (
                      <Button onClick={() => handlePostInvoice(reconRoute)}>
                        <Receipt className="me-1.5 h-3.5 w-3.5" />
                        Post Pass-Through Invoice
                      </Button>
                    ) : null}
                  </DialogFooter>
                </>
              );
            })() : null}
          </DialogContent>
        </Dialog>

        {/* Two-Operator High-Risk Control Dialogs */}
        {pendingControl?.kind === "0dte" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingControl(null); }}
            actionKey="clearing.0dte_toggle"
            twoOperator
            requireReason
            tenantId={pendingControl.route.tenantId}
            approvalPayload={{ id: pendingControl.route.id }}
            title={`${pendingControl.route.autoLiquidate0Dte ? "Pause" : "Arm"} 0DTE Guard — ${pendingControl.route.tenantName}`}
            consequence={`${pendingControl.route.autoLiquidate0Dte ? "Disable" : "Enable"} automated 0DTE expiration liquidation on ${pendingControl.route.clearingBroker} (${pendingControl.route.id}).`}
            beforeState={{
              routeId: pendingControl.route.id,
              autoLiquidate0Dte: pendingControl.route.autoLiquidate0Dte,
              cutoffEt: pendingControl.route.cutoffEt,
            }}
            afterState={{
              routeId: pendingControl.route.id,
              autoLiquidate0Dte: !pendingControl.route.autoLiquidate0Dte,
              cutoffEt: pendingControl.route.cutoffEt,
            }}
            onExecute={() => undefined}
          />
        ) : null}

        {pendingControl?.kind === "status" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingControl(null); }}
            actionKey="clearing.gateway_status"
            twoOperator
            requireReason
            tenantId={pendingControl.route.tenantId}
            approvalPayload={{ id: pendingControl.route.id, status: pendingControl.nextStatus }}
            title={`${pendingControl.nextStatus === "active" ? "Restore" : "Throttle"} ${pendingControl.route.clearingBroker} Gateway`}
            consequence={`Transition ${pendingControl.route.tenantName} (${pendingControl.route.id}) from ${pendingControl.route.status} to ${pendingControl.nextStatus}.`}
            beforeState={{
              routeId: pendingControl.route.id,
              status: pendingControl.route.status,
              broker: pendingControl.route.clearingBroker,
            }}
            afterState={{
              routeId: pendingControl.route.id,
              status: pendingControl.nextStatus,
              broker: pendingControl.route.clearingBroker,
            }}
            onExecute={() => undefined}
          />
        ) : null}
      </PageContent>
    </Page>
  );
}
