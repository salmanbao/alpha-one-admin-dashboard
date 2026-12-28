"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  dispatchFleetSymbolRiskAlert,
  escalateSyndicateCluster,
  useEnterpriseFleet,
  type SystemicSymbolPosition,
  type ToxicSyndicateCluster,
} from "@/lib/platform/enterprise-fleet-store";
import {
  evaluateSymbolConcentration,
  type SymbolExposureRisk,
} from "@/lib/platform/enterprise-fleet-logic";

interface EvaluatedSymbolRow {
  sym: SystemicSymbolPosition;
  risk: SymbolExposureRisk;
}

const ASSET_CLASSES = [
  "Metals",
  "Indices",
  "FX",
  "Energies",
  "Futures",
  "Equities",
  "Options",
  "Crypto",
] as const;

function formatUtcTimestamp(iso?: string): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)} UTC`;
}

export function SystemicSymbolRadarPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const { symbolExposures, syndicates } = useEnterpriseFleet();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const firmTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [assetFilter, setAssetFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<ToxicSyndicateCluster | null>(null);

  const evaluatedSymbols = useMemo<EvaluatedSymbolRow[]>(
    () =>
      symbolExposures.map((sym) => ({
        sym,
        risk: evaluateSymbolConcentration(sym),
      })),
    [symbolExposures],
  );

  const filteredSymbols = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedSymbols.filter(({ sym, risk }) => {
      if (assetFilter !== "all" && sym.assetClass !== assetFilter) return false;
      if (tierFilter !== "all" && risk.riskTier !== tierFilter) return false;
      if (q) {
        const hay = `${sym.symbol} ${sym.assetClass} ${sym.upcomingCatalyst}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluatedSymbols, searchQuery, assetFilter, tierFilter]);

  const summary = useMemo(() => {
    const gross = evaluatedSymbols.reduce((s, x) => s + x.risk.grossNotionalUsd, 0);
    const maxNet = evaluatedSymbols.reduce(
      (m, x) => Math.max(m, Math.abs(x.risk.netDirectionalUsd)),
      0,
    );
    const criticalSymbols = evaluatedSymbols.filter((x) => x.risk.riskTier === "critical").length;
    const openSyndicates = syndicates.filter((c) => c.status !== "mitigated").length;
    return { gross, maxNet, criticalSymbols, openSyndicates };
  }, [evaluatedSymbols, syndicates]);

  const selectedEntry = useMemo(
    () => evaluatedSymbols.find((x) => x.sym.id === selectedSymbolId) ?? null,
    [evaluatedSymbols, selectedSymbolId],
  );

  const tenantBreakdown = useMemo(() => {
    if (!selectedEntry || firmTenants.length === 0) return [];
    const { sym } = selectedEntry;
    const count = firmTenants.length;
    // Deterministic share weights summing to 100% across live tenants
    const weights = firmTenants.map((_, idx) => Math.max(1, count - idx));
    const totalWeight = weights.reduce((s, w) => s + w, 0);
    return firmTenants.map((t, idx) => {
      const share = weights[idx] / totalWeight;
      const longUsd = Math.round(sym.longNotionalUsd * share);
      const shortUsd = Math.round(sym.shortNotionalUsd * share);
      const netUsd = longUsd - shortUsd;
      return {
        tenantId: t.id,
        tenantName: t.name,
        plan: t.plan,
        longUsd,
        shortUsd,
        netUsd,
        sharePct: Math.round(share * 1000) / 10,
      };
    });
  }, [selectedEntry, firmTenants]);

  const handleExport = () => {
    exportToCsv(
      filteredSymbols,
      [
        { key: "symbol", header: "Symbol", value: (r) => r.sym.symbol },
        { key: "asset", header: "Asset Class", value: (r) => r.sym.assetClass },
        { key: "long", header: "Long Notional (USD)", value: (r) => r.sym.longNotionalUsd },
        { key: "short", header: "Short Notional (USD)", value: (r) => r.sym.shortNotionalUsd },
        { key: "net", header: "Net Directional (USD)", value: (r) => r.risk.netDirectionalUsd },
        { key: "skew", header: "Directional Skew (%)", value: (r) => r.risk.skewPct },
        { key: "tier", header: "Risk Tier", value: (r) => r.risk.riskTier },
        { key: "catalyst", header: "Upcoming Catalyst", value: (r) => r.sym.upcomingCatalyst },
        { key: "alertAt", header: "Last Alert Dispatched (UTC)", value: (r) => r.sym.alertDispatchedAt ?? "" },
      ],
      "systemic-symbol-concentration.csv",
    );
  };

  const columns: Column<EvaluatedSymbolRow>[] = useMemo(
    () => [
      {
        key: "symbol",
        header: "Symbol & Catalyst",
        cell: ({ sym }) => (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{sym.symbol}</span>
              <StatusBadge tone="muted">{sym.assetClass}</StatusBadge>
            </div>
            <p className="mt-0.5 whitespace-normal text-xs text-muted-foreground">
              {sym.upcomingCatalyst}
            </p>
            {sym.alertDispatchedAt ? (
              <p className="mt-0.5 font-mono text-[10.5px] text-amber-700 dark:text-amber-400">
                Alerted {formatUtcTimestamp(sym.alertDispatchedAt)}
              </p>
            ) : null}
          </div>
        ),
        sortValue: ({ sym }) => sym.symbol,
      },
      {
        key: "longNotionalUsd",
        header: "Long Notional",
        numeric: true,
        cell: ({ sym }) => (
          <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
            ${formatCompact(sym.longNotionalUsd)}
          </span>
        ),
        sortValue: ({ sym }) => sym.longNotionalUsd,
      },
      {
        key: "shortNotionalUsd",
        header: "Short Notional",
        numeric: true,
        cell: ({ sym }) => (
          <span className="font-mono text-xs tabular-nums text-rose-700 dark:text-rose-400">
            ${formatCompact(sym.shortNotionalUsd)}
          </span>
        ),
        sortValue: ({ sym }) => sym.shortNotionalUsd,
      },
      {
        key: "netDirectionalUsd",
        header: "Net Directional",
        numeric: true,
        cell: ({ risk }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
            {risk.dominantSide} ${formatCompact(Math.abs(risk.netDirectionalUsd))}
          </span>
        ),
        sortValue: ({ risk }) => Math.abs(risk.netDirectionalUsd),
      },
      {
        key: "skew",
        header: "Skew / Firms",
        numeric: true,
        cell: ({ sym, risk }) => (
          <div className="font-mono text-xs tabular-nums">
            <div className="text-foreground">{risk.skewPct}% skew</div>
            <div className="text-[11px] text-muted-foreground">
              {Math.min(sym.activeTenants, firmTenants.length || sym.activeTenants)}/
              {firmTenants.length || sym.totalTenants} active
            </div>
          </div>
        ),
        sortValue: ({ risk }) => risk.skewPct,
      },
      {
        key: "riskTier",
        header: "Risk Tier",
        cell: ({ risk }) => (
          <StatusBadge
            tone={
              risk.riskTier === "critical"
                ? "danger"
                : risk.riskTier === "elevated"
                  ? "warning"
                  : "success"
            }
          >
            {risk.riskTier}
          </StatusBadge>
        ),
        sortValue: ({ risk }) => risk.riskTier,
      },
      {
        key: "actions",
        header: "",
        cell: ({ sym, risk }) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedSymbolId(sym.id);
              }}
            >
              <Eye className="me-1 h-3.5 w-3.5" />
              Forensics
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant={risk.riskTier === "critical" ? "destructive" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  dispatchFleetSymbolRiskAlert(sym.id, user.name);
                  toast({
                    title: `Fleet Risk Alert sent for ${sym.symbol}`,
                    description: `Broadcasted directional hedging warning to ${firmTenants.length} live prop firms.`,
                  });
                }}
              >
                <BellRing className="me-1 h-3.5 w-3.5" />
                {sym.alertDispatchedAt ? "Re-Push" : "Push Alert"}
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [canManage, firmTenants.length, user.name],
  );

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
                  summary.criticalSymbols > 0 || summary.openSyndicates > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.criticalSymbols > 0 || summary.openSyndicates > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.criticalSymbols > 0
                  ? `${summary.criticalSymbols} critical symbol${summary.criticalSymbols === 1 ? "" : "s"} flagged`
                  : `${symbolExposures.length} symbols monitored live`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Systemic Symbol &amp; Toxic-Flow Radar
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Real-time net directional concentration across {firmTenants.length} live prop firm
                {firmTenants.length === 1 ? "" : "s"} ahead of macro catalysts, plus sub-500ms
                cross-tenant syndicate detection.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("global-market-calendar")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Market Calendar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("fraud-consortium")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Fraud Consortium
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
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Systemic symbol exposure metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Fleet Gross Open Notional
              </span>
              <Activity className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${formatCompact(summary.gross)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Aggregated across {firmTenants.length} active prop firms
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Peak Single-Symbol Net
              </span>
              <TrendingUp className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${formatCompact(summary.maxNet)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Highest one-sided tail risk
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTierFilter((prev) => (prev === "critical" ? "all" : "critical"))}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Critical Concentration
              </span>
              <Radar
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.criticalSymbols > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.criticalSymbols}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Above $50M net or 65% skew · click to filter
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Toxic Syndicates
              </span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.openSyndicates > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.openSyndicates}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Synchronized &lt;500ms clusters
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Symbol Concentration Table ══ */}
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Fleet-Wide Symbol Directional Concentration
                </CardTitle>
                <CardDescription>
                  Click any symbol row to inspect per-tenant exposure forensics, alert timestamps, and halt controls.
                </CardDescription>
              </div>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredSymbols.length} of {evaluatedSymbols.length} symbols
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search symbol or catalyst…"
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <Select value={assetFilter} onValueChange={setAssetFilter}>
                <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by asset class">
                  <SelectValue placeholder="Asset class" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Asset Classes</SelectItem>
                  {ASSET_CLASSES.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      {cls}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={tierFilter} onValueChange={setTierFilter}>
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by risk tier">
                  <SelectValue placeholder="Risk tier" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Risk Tiers</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="elevated">Elevated</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredSymbols}
              rowKey={(r) => r.sym.id}
              onRowClick={(r) => setSelectedSymbolId(r.sym.id)}
              pageSize={10}
              emptyTitle="No matching symbols"
              emptyDescription="Clear or relax the asset-class, risk-tier, or search filter."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Synchronized Toxic-Flow Syndicates ══ */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Synchronized Cross-Tenant Toxic-Flow Syndicates
            </CardTitle>
            <CardDescription>
              Flags accounts across 2+ independent prop firms firing identical or inverse-hedged orders within 500ms from shared VPS/ASN fingerprints. Escalating hashes the fingerprint and publishes directly to the Fraud Consortium Shield.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cluster &amp; Fingerprint</TableHead>
                  <TableHead>Affected Prop Firms</TableHead>
                  <TableHead className="text-end">Latency Window</TableHead>
                  <TableHead className="text-end">Exposure</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Escalation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {syndicates.map((syn) => (
                  <TableRow key={syn.id}>
                    <TableCell className="min-w-[200px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold">{syn.id}</span>
                        <StatusBadge tone="info">{syn.symbol}</StatusBadge>
                        <span className="text-xs text-muted-foreground">
                          {syn.accountCount} accounts
                        </span>
                      </div>
                      <div className="mt-0.5 whitespace-normal break-all font-mono text-xs text-muted-foreground">
                        {syn.sharedFingerprint}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs">
                      {syn.affectedTenantNames.join(", ")}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {syn.latencyWindowMs}ms
                    </TableCell>
                    <TableCell className="text-end font-mono font-semibold tabular-nums">
                      {formatCurrency(syn.estimatedExposureUsd)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          syn.status === "mitigated"
                            ? "success"
                            : syn.status === "escalated_consortium"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {syn.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      {canManage ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {syn.status !== "escalated_consortium" && syn.status !== "mitigated" && (
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => setEscalateTarget(syn)}
                            >
                              Escalate Consortium
                            </Button>
                          )}
                          {syn.status !== "mitigated" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => {
                                escalateSyndicateCluster(syn.id, "mitigated", user.name);
                                toast({
                                  title: "Syndicate marked mitigated",
                                  description: `${syn.id} risk containment confirmed.`,
                                });
                              }}
                            >
                              <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                              Mark Mitigated
                            </Button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Read-only</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Symbol Forensics Sheet ══ */}
      <Sheet
        open={selectedEntry !== null}
        onOpenChange={(open) => !open && setSelectedSymbolId(null)}
      >
        <SheetContent size="xl">
          {selectedEntry ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-mono">
                  {selectedEntry.sym.symbol}
                  <StatusBadge
                    tone={
                      selectedEntry.risk.riskTier === "critical"
                        ? "danger"
                        : selectedEntry.risk.riskTier === "elevated"
                          ? "warning"
                          : "success"
                    }
                  >
                    {selectedEntry.risk.riskTier}
                  </StatusBadge>
                </SheetTitle>
                <SheetDescription>
                  {selectedEntry.sym.assetClass} · Catalyst: {selectedEntry.sym.upcomingCatalyst}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                    <p className="text-muted-foreground">Gross Notional</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                      ${formatCompact(selectedEntry.risk.grossNotionalUsd)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                    <p className="text-muted-foreground">Net Directional</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                      {selectedEntry.risk.dominantSide} $
                      {formatCompact(Math.abs(selectedEntry.risk.netDirectionalUsd))}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                    <p className="text-muted-foreground">Directional Skew</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                      {selectedEntry.risk.skewPct}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                    <p className="text-muted-foreground">Last Alert Dispatched</p>
                    <p className="mt-1 font-mono text-xs font-medium text-foreground">
                      {formatUtcTimestamp(selectedEntry.sym.alertDispatchedAt)}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Per-Tenant Estimated Exposure Breakdown
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-border/80">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Prop Firm</TableHead>
                          <TableHead className="text-end">Long</TableHead>
                          <TableHead className="text-end">Short</TableHead>
                          <TableHead className="text-end">Share</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {tenantBreakdown.map((row) => (
                          <TableRow key={row.tenantId}>
                            <TableCell>
                              <button
                                type="button"
                                className="text-start text-xs font-medium text-primary hover:underline"
                                onClick={() => {
                                  setSelectedSymbolId(null);
                                  navigate("tenant-detail", { id: row.tenantId });
                                }}
                              >
                                {row.tenantName}
                              </button>
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                              ${formatCompact(row.longUsd)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums text-rose-700 dark:text-rose-400">
                              ${formatCompact(row.shortUsd)}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums text-muted-foreground">
                              {row.sharePct}%
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedSymbolId(null);
                      navigate("global-market-calendar");
                    }}
                  >
                    <CalendarClock className="me-1.5 h-3.5 w-3.5" />
                    Open Market Calendar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedSymbolId(null);
                      navigate("fraud-consortium");
                    }}
                  >
                    <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
                    Open Fraud Consortium
                  </Button>
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => setSelectedSymbolId(null)}
                >
                  Close
                </Button>
                {canManage ? (
                  <Button
                    size="sm"
                    variant={
                      selectedEntry.risk.riskTier === "critical" ? "destructive" : "default"
                    }
                    className="w-full sm:w-auto"
                    onClick={() => {
                      dispatchFleetSymbolRiskAlert(selectedEntry.sym.id, user.name);
                      toast({
                        title: `Fleet Risk Alert sent for ${selectedEntry.sym.symbol}`,
                        description: `Broadcasted directional hedging warning across ${firmTenants.length} firms.`,
                      });
                    }}
                  >
                    <BellRing className="me-1.5 h-3.5 w-3.5" />
                    {selectedEntry.sym.alertDispatchedAt ? "Re-Push Alert" : "Push Risk Alert"}
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Critical Syndicate Escalation Confirmation ══ */}
      <SensitiveActionDialog
        open={escalateTarget !== null}
        onOpenChange={(open) => !open && setEscalateTarget(null)}
        actionKey="fleet_risk.syndicate_escalated_consortium"
        title={`Escalate Syndicate ${escalateTarget?.id ?? ""} to Fraud Consortium`}
        consequence="Hashes the shared VPS/ASN fingerprint and publishes a critical multi-firm hedging alert to the Fraud Consortium Shield across all opted-in tenants."
        blastRadius={[
          `${escalateTarget?.accountCount ?? 0} linked accounts flagged across ${escalateTarget?.affectedTenantNames.join(", ") || "multiple firms"}`,
          `Estimated exposure: ${formatCurrency(escalateTarget?.estimatedExposureUsd ?? 0)}`,
          "Writes salted digest to Fraud Consortium and emits consortium.flagged event",
        ]}
        confirmPhrase={escalateTarget?.id}
        requireReason
        onExecute={(reason) => {
          if (!escalateTarget) return;
          escalateSyndicateCluster(escalateTarget.id, "escalated_consortium", user.name);
          toast({
            title: "Escalated to Fraud Consortium",
            description: `${escalateTarget.id} (${escalateTarget.accountCount} accounts) published to cross-tenant consortium shield. Reason logged: ${reason}`,
          });
          setEscalateTarget(null);
        }}
      />
    </Page>
  );
}
