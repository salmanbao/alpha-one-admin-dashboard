"use client";

import { useMemo, useState, type ComponentType } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Fingerprint,
  Globe,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { IN_FLIGHT_PAYOUT_STATUSES } from "@/lib/platform/payout-filters";
import { usePayouts, type PlatformPayout } from "@/lib/platform/payout-store";
import {
  PROVIDERS,
  providerStatusTone,
  type Provider,
} from "@/lib/platform/provider-catalog";
import { cn } from "@/lib/utils";

const PayoutCapabilityIcon: Record<string, ComponentType<{ className?: string }>> = {
  riseworks: ShieldCheck,
  crypto: DollarSign,
  paypal: DollarSign,
  skrill: DollarSign,
  "bank-transfer": Globe,
};

const PROVIDER_TENANT_SETS: Record<string, string[]> = {
  riseworks: ["tenant-alpha", "tenant-beta", "tenant-gamma", "tenant-delta"],
  "swift-sepa-wire": ["tenant-alpha", "tenant-beta", "tenant-gamma", "tenant-delta"],
  nowpayments: ["tenant-alpha", "tenant-beta"],
  match2pay: ["tenant-beta"],
  "paypal-payouts": ["tenant-alpha", "tenant-beta", "tenant-gamma"],
  "skrill-payouts": ["tenant-alpha", "tenant-gamma"],
};

const formatLatency = (ms: number | null): string =>
  ms === null ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;

const formatPct = (v: number | null): string =>
  v === null ? "—" : `${v.toFixed(1)}%`;

const formatRelative = (at: number, nowMs: number): string => {
  const diff = Math.max(0, nowMs - at);
  if (diff < 60_000) return `${Math.max(1, Math.floor(diff / 1000))}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
};

function formatNativeTotals(totals: Array<[string, number]>): string {
  if (totals.length === 0) return "—";
  return totals.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

function payoutsMatchingProvider(p: Provider, all: PlatformPayout[]): PlatformPayout[] {
  const inFlight = all.filter((row) => IN_FLIGHT_PAYOUT_STATUSES.includes(row.status));
  if (p.payoutCapability === "bank-transfer") {
    return inFlight.filter((row) => row.method === "bank-transfer");
  }
  if (p.payoutCapability === "paypal") {
    return inFlight.filter((row) => row.method === "paypal");
  }
  if (p.payoutCapability === "skrill") {
    return inFlight.filter((row) => row.method === "skrill");
  }
  if (p.payoutCapability === "crypto") {
    return inFlight.filter((row) => row.method === "crypto");
  }
  // riseworks is an aggregator/contractor rail spanning multiple methods
  return [];
}

interface EnrichedProvider extends Provider {
  liveInFlight: number;
  liveCurrencyTotals: Array<[string, number]>;
  isCatalogFallback: boolean;
}

export function PayoutProviderHealthBoard() {
  const { navigate, user } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove =
    !isReadOnly && can(["*", "payout.approve", "payout.*", "platform.billing.*"], user);

  const tenantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const [statusFilter, setStatusFilter] = useState<"all" | Provider["status"]>("all");
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [lastProbeAt, setLastProbeAt] = useState<number>(() => Date.now());
  const [probeCounts, setProbeCounts] = useState<Record<string, number>>({});

  const payoutProviders = useMemo((): EnrichedProvider[] => {
    return PROVIDERS.filter((p) => p.payoutCapability !== "none").map((p) => {
      const matched = payoutsMatchingProvider(p, payouts);
      const isCatalogFallback = p.payoutCapability === "riseworks";
      const curMap = new Map<string, number>();
      for (const row of matched) {
        curMap.set(row.currency, (curMap.get(row.currency) ?? 0) + row.amount);
      }
      const probedAt = probeCounts[p.id] ? lastProbeAt : p.lastSuccessAt;
      return {
        ...p,
        lastSuccessAt: p.status === "down" ? p.lastSuccessAt : Math.max(p.lastSuccessAt, probedAt),
        liveInFlight: isCatalogFallback ? (p.payoutsInFlight ?? 0) : matched.length,
        liveCurrencyTotals: [...curMap.entries()].sort((a, b) => b[1] - a[1]),
        isCatalogFallback,
      };
    });
  }, [payouts, lastProbeAt, probeCounts]);

  const filteredProviders = useMemo(
    () =>
      statusFilter === "all"
        ? payoutProviders
        : payoutProviders.filter((p) => p.status === statusFilter),
    [payoutProviders, statusFilter],
  );

  const operational = payoutProviders.filter((p) => p.status === "operational").length;
  const degraded = payoutProviders.filter((p) => p.status === "degraded").length;
  const down = payoutProviders.filter((p) => p.status === "down").length;

  const tenantsServed = useMemo(() => {
    const set = new Set<string>();
    payoutProviders.forEach((p) => {
      (PROVIDER_TENANT_SETS[p.id] ?? []).forEach((t) => set.add(t));
    });
    return set.size;
  }, [payoutProviders]);

  const selectedProvider = useMemo(
    () =>
      selectedProviderId
        ? payoutProviders.find((p) => p.id === selectedProviderId) ?? null
        : null,
    [payoutProviders, selectedProviderId],
  );

  const handleRunProbe = (targetId?: string) => {
    if (isReadOnly) return;
    const now = Date.now();
    const targets = targetId
      ? payoutProviders.filter((p) => p.id === targetId)
      : payoutProviders;
    setLastProbeAt(now);
    setProbeCounts((prev) => {
      const next = { ...prev };
      for (const p of targets) {
        next[p.id] = (next[p.id] ?? 0) + 1;
      }
      return next;
    });
    recordAudit({
      actor: user.name,
      action: "payout.provider_health.probed",
      target: targetId ?? "all-payout-rails",
      severity: "info",
      detail: `Executed live health probe across ${targets.length} payout rail(s).`,
    });
    toast({
      title: targetId ? `Health probe completed` : "All payout rails probed",
      description: `Checked ${targets.length} rail${targets.length === 1 ? "" : "s"} — ${degraded} degraded, ${down} down.`,
    });
  };

  const handleExport = () => {
    if (filteredProviders.length === 0) return;
    exportToCsv(
      filteredProviders,
      [
        { key: "id", header: "Provider ID", value: (p) => p.id },
        { key: "name", header: "Provider", value: (p) => p.name },
        { key: "capability", header: "Rail Capability", value: (p) => p.payoutCapability },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "latencyMs", header: "Latency (ms)", value: (p) => p.latencyMs ?? "" },
        { key: "errorRatePct", header: "Error Rate %", value: (p) => p.errorRatePct ?? "" },
        { key: "inFlight", header: "In-Flight Payouts", value: (p) => p.liveInFlight },
        {
          key: "nativeVolume",
          header: "In-Flight Volume (Native)",
          value: (p) => formatNativeTotals(p.liveCurrencyTotals),
        },
        { key: "tenantsUsing", header: "Tenants Using", value: (p) => p.tenantsUsing },
        { key: "config", header: "Config", value: (p) => p.config },
      ],
      `payout-provider-health-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.provider_health.exported",
      target: "payout-provider-health",
      severity: "info",
      detail: `Exported ${filteredProviders.length} payout rail health snapshot(s) (status filter: ${statusFilter}).`,
    });
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  down > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : degraded > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    down > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : degraded > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {down > 0
                  ? `${down} rail down · ${degraded} degraded`
                  : degraded > 0
                    ? `${degraded} rail degraded · ${operational} operational`
                    : `All ${operational} payout rails operational`}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Provider Health Board
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live rail telemetry across Bank Wire (SWIFT/SEPA), Riseworks, crypto, PayPal, and Skrill — reconciled with the shared provider registry and active payout queue.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredProviders.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            {degraded > 0 || down > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("provider-incident-runbook")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Incident Runbook
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                onClick={() => handleRunProbe()}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Run Health Probe
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Payout provider health metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Payout Rails</span>
              <Globe className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {payoutProviders.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Includes SWIFT/SEPA bank wire rail
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === "operational" ? "all" : "operational"))
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "operational"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Operational</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {operational}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Within latency &amp; error budget
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === "degraded" ? "all" : "degraded"))
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "degraded" || statusFilter === "down"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Degraded / Down</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  down > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : degraded > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {degraded + down}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {degraded} degraded · {down} down
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenants Served</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantsServed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Distinct firms across payout rails
            </p>
          </div>
        </section>

        {/* ══ Filter Bar ══ */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as "all" | Provider["status"])}
          >
            <SelectTrigger className="w-full sm:w-[190px]" aria-label="Filter rails by status">
              <SelectValue placeholder="All rail statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses ({payoutProviders.length})</SelectItem>
              <SelectItem value="operational">Operational ({operational})</SelectItem>
              <SelectItem value="degraded">Degraded ({degraded})</SelectItem>
              <SelectItem value="down">Down ({down})</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Last probe snapshot: <span className="font-mono tabular-nums">{formatRelative(lastProbeAt, Date.now())}</span>
          </p>
        </div>

        {/* ══ Provider Cards Grid ══ */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProviders.map((p) => {
            const Icon = p.icon;
            const CapabilityIcon = PayoutCapabilityIcon[p.payoutCapability] ?? Globe;
            return (
              <Card
                key={p.id}
                className={cn(
                  "flex flex-col justify-between border-border/80 transition",
                  p.status === "degraded" && "border-amber-500/40 dark:border-amber-400/40",
                  p.status === "down" && "border-rose-500/40 dark:border-rose-400/40",
                )}
              >
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="shrink-0 rounded-md bg-muted p-2">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{p.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{p.type}</p>
                    </div>
                  </div>
                  <StatusBadge tone={providerStatusTone(p.status)}>{p.status}</StatusBadge>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Rail capability</span>
                    <span className="flex items-center gap-1 font-medium capitalize">
                      <CapabilityIcon className="h-3 w-3" />
                      {p.payoutCapability}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Latency</span>
                    <span className="font-mono font-medium tabular-nums">
                      {formatLatency(p.latencyMs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Error rate</span>
                    <span
                      className={cn(
                        "font-mono font-medium tabular-nums",
                        (p.errorRatePct ?? 0) > 1
                          ? "text-amber-600 dark:text-amber-400"
                          : "",
                      )}
                    >
                      {formatPct(p.errorRatePct)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Tenants using</span>
                    <span className="font-mono font-medium tabular-nums">{p.tenantsUsing}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/60 pt-1.5">
                    <span className="flex items-center gap-1 font-mono text-muted-foreground">
                      <Fingerprint className="h-3 w-3" />
                      {p.credentialFingerprint}
                    </span>
                    <StatusBadge tone={p.config === "Configured" ? "success" : "warning"}>
                      {p.config}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/60 pt-1.5">
                    <span className="text-muted-foreground">
                      {p.isCatalogFallback ? "In-flight (catalog)" : "In-flight (live)"}
                    </span>
                    <span className="font-mono font-medium tabular-nums">{p.liveInFlight}</span>
                  </div>
                  {!p.isCatalogFallback && p.liveCurrencyTotals.length > 0 ? (
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-muted-foreground">Queue volume</span>
                      <span className="text-end font-mono text-[11px] font-medium tabular-nums">
                        {formatNativeTotals(p.liveCurrencyTotals)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between border-t border-border/60 pt-1.5">
                    <span className="text-muted-foreground">Last success</span>
                    <span className="font-mono font-medium tabular-nums">
                      {formatRelative(p.lastSuccessAt, lastProbeAt)}
                    </span>
                  </div>
                  {p.lastFailure ? (
                    <div className="flex items-center justify-between border-t border-border/60 pt-1.5">
                      <span className="text-muted-foreground">Last failure</span>
                      <span className="font-mono font-medium text-rose-600 dark:text-rose-400">
                        {p.lastFailure.code}
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-2.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 text-xs"
                      onClick={() => setSelectedProviderId(p.id)}
                      aria-label={`Inspect ${p.name} rail`}
                    >
                      Inspect Rail
                    </Button>
                    {p.status !== "operational" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs border-amber-500/40 text-amber-800 dark:border-amber-400/40 dark:text-amber-300"
                        onClick={() => navigate("provider-incident-runbook")}
                      >
                        <BookOpen className="me-1 h-3 w-3" /> Runbook
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </PageContent>

      {/* Rail Detail Sheet */}
      <Sheet
        open={selectedProvider !== null}
        onOpenChange={(open) => !open && setSelectedProviderId(null)}
      >
        <SheetContent size="lg">
          {selectedProvider && (() => {
            const tenantNames = (PROVIDER_TENANT_SETS[selectedProvider.id] ?? []).map(
              (id) => tenantNameMap.get(id) ?? id,
            );
            return (
              <>
                <SheetHeader>
                  <SheetTitle>{selectedProvider.name}</SheetTitle>
                  <SheetDescription>
                    {selectedProvider.type} · {selectedProvider.payoutCapability} rail
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-xs">
                  <div className="flex items-center justify-between rounded-md border border-border/80 p-3">
                    <span className="text-muted-foreground">Rail status</span>
                    <StatusBadge tone={providerStatusTone(selectedProvider.status)}>
                      {selectedProvider.status}
                    </StatusBadge>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md border border-border/80 p-2.5">
                      <p className="text-muted-foreground">Latency</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {formatLatency(selectedProvider.latencyMs)}
                      </p>
                    </div>
                    <div className="rounded-md border border-border/80 p-2.5">
                      <p className="text-muted-foreground">Error rate</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {formatPct(selectedProvider.errorRatePct)}
                      </p>
                    </div>
                    <div className="rounded-md border border-border/80 p-2.5">
                      <p className="text-muted-foreground">
                        {selectedProvider.isCatalogFallback ? "In-flight (catalog)" : "In-flight (live)"}
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {selectedProvider.liveInFlight}
                      </p>
                    </div>
                    <div className="rounded-md border border-border/80 p-2.5">
                      <p className="text-muted-foreground">Last success</p>
                      <p className="mt-0.5 font-mono font-medium tabular-nums">
                        {formatRelative(selectedProvider.lastSuccessAt, lastProbeAt)}
                      </p>
                    </div>
                  </div>
                  {selectedProvider.liveCurrencyTotals.length > 0 ? (
                    <div className="rounded-md border border-border/80 p-3">
                      <p className="font-medium">Live In-Flight Queue (Native)</p>
                      <p className="mt-1 font-mono text-muted-foreground tabular-nums">
                        {formatNativeTotals(selectedProvider.liveCurrencyTotals)}
                      </p>
                    </div>
                  ) : null}
                  <div className="space-y-1.5 rounded-md border border-border/80 p-3">
                    <p className="font-medium">Credentials &amp; Assigned Tenants</p>
                    <p className="font-mono text-muted-foreground">
                      {selectedProvider.credentialFingerprint}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {tenantNames.length > 0 ? (
                        tenantNames.map((name) => (
                          <Badge key={name} variant="secondary" className="text-[10px]">
                            {name}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-muted-foreground">All configured tenants</span>
                      )}
                    </div>
                  </div>
                  {selectedProvider.lastFailure ? (
                    <div className="space-y-1 rounded-md border border-rose-500/40 bg-rose-500/5 p-3 dark:border-rose-400/40 dark:bg-rose-950/20">
                      <p className="font-medium text-rose-700 dark:text-rose-300">
                        Last Failure: {selectedProvider.lastFailure.code}
                      </p>
                      <p className="text-muted-foreground">
                        Recorded {formatRelative(selectedProvider.lastFailure.at, lastProbeAt)}
                      </p>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selectedProvider.status !== "operational" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-amber-500/40 text-amber-800 dark:border-amber-400/40 dark:text-amber-300"
                        onClick={() => {
                          setSelectedProviderId(null);
                          navigate("provider-incident-runbook");
                        }}
                      >
                        <BookOpen className="me-1.5 h-3.5 w-3.5" />
                        Open Incident Runbook
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedProviderId(null);
                        navigate("payout-operations");
                      }}
                    >
                      <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                      Open Payout Operations
                    </Button>
                  </div>
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedProviderId(null)}>
                    Close
                  </Button>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isReadOnly ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRunProbe(selectedProvider.id)}
                      >
                        <Activity className="me-1.5 h-3.5 w-3.5" />
                        Probe Rail
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      onClick={() => {
                        const providerId = selectedProvider.id;
                        setSelectedProviderId(null);
                        navigate("provider-registry", { provider: providerId });
                      }}
                    >
                      <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                      Provider Registry
                    </Button>
                  </div>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
