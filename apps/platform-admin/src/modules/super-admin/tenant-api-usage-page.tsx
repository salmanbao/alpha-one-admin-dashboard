"use client";

/**
 * Tenant API Usage — per-tenant call telemetry, custom daily caps,
 * anomaly detection, and overage/burst RPM policies.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  setCustomLimit,
  setTenantApiPolicy,
  useApiPolicies,
  useCustomLimits,
  type ApiOveragePolicy,
} from "@/lib/platform/api-limits-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { USAGE } from "@/lib/platform/usage-facts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Download,
  Gauge,
  KeyRound,
  Lock,
  Save,
  Server,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface TenantApiSeed {
  callsPerDay: number;
  series: number[];
  avgLatencyMs: number;
  errorRatePct: number;
  rateLimited429: number;
}

const KNOWN_TELEMETRY: Record<string, TenantApiSeed> = {
  "tenant-alpha": {
    callsPerDay: 742_310,
    series: [640_000, 655_000, 702_000, 688_000, 731_000, 719_000, 742_310],
    avgLatencyMs: 132,
    errorRatePct: 0.45,
    rateLimited429: 610,
  },
  "tenant-beta": {
    callsPerDay: 88_400,
    series: [91_000, 89_000, 93_000, 87_000, 90_000, 86_000, 88_400],
    avgLatencyMs: 140,
    errorRatePct: 0.62,
    rateLimited429: 0,
  },
  "tenant-gamma": {
    callsPerDay: 1_284_900,
    series: [980_000, 1_050_000, 1_120_000, 1_180_000, 1_240_000, 1_260_000, 1_284_900],
    avgLatencyMs: 148,
    errorRatePct: 1.2,
    rateLimited429: 3_140,
  },
  "tenant-delta": {
    callsPerDay: 412_500,
    series: [330_000, 348_000, 360_000, 372_000, 390_000, 405_000, 412_500],
    avgLatencyMs: 118,
    errorRatePct: 0.28,
    rateLimited429: 42,
  },
};

const FALLBACK_PLAN_CAP: Record<string, number> = {
  starter: 100_000,
  growth: 1_000_000,
  scale: 5_000_000,
  enterprise: 10_000_000,
};

const POLICY_LABELS: Record<ApiOveragePolicy, string> = {
  throttle: "Throttle (429)",
  bill: "Bill Overage",
  hard_stop: "Hard Stop",
};

interface EnrichedApiRow {
  tenantId: string;
  name: string;
  plan: string;
  status: string;
  callsPerDay: number;
  series: number[];
  avgLatencyMs: number;
  errorRatePct: number;
  rateLimited429: number;
  planCap: number;
  customVal: number | null;
  limit: number;
  usagePct: number;
  wow: number;
  daysToLimit: number | null;
  overagePolicy: ApiOveragePolicy;
  burstRpmOverride: number | null;
  anomalies: Anomaly[];
}

type Anomaly = { key: "err" | "over" | "risk" | "spike" | "429"; label: string; tone: "destructive" | "secondary" | "default" };

function forecastDaysToLimit(series: number[], callsPerDay: number, limit: number): number | null {
  if (callsPerDay >= limit) return 0;
  if (series.length < 2) return null;
  const slope = (series[series.length - 1] - series[0]) / (series.length - 1);
  if (slope <= 0) return null;
  const days = (limit - callsPerDay) / slope;
  return days > 365 ? null : Math.ceil(days);
}

function anomaliesFor(
  callsPerDay: number,
  series: number[],
  errorRatePct: number,
  rateLimited429: number,
  limit: number,
): Anomaly[] {
  const out: Anomaly[] = [];
  const usage = (callsPerDay / Math.max(1, limit)) * 100;
  const wow =
    series.length >= 2 ? ((series[series.length - 1] - series[0]) / Math.max(1, series[0])) * 100 : 0;
  if (errorRatePct >= 1) out.push({ key: "err", label: "High error rate", tone: "destructive" });
  if (usage >= 100) out.push({ key: "over", label: "Over limit", tone: "destructive" });
  else if (usage >= 80) out.push({ key: "risk", label: "Rate-limit risk", tone: "secondary" });
  if (wow >= 25) out.push({ key: "spike", label: "Usage spike", tone: "default" });
  if (rateLimited429 > 0) out.push({ key: "429", label: "429s served", tone: "default" });
  return out;
}

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}k` : `${n}`;

function Sparkline({ series, danger }: { series: number[]; danger: boolean }) {
  const safeSeries = series.length > 0 ? series : [0];
  const max = Math.max(...safeSeries, 1);
  const w = 64;
  const h = 20;
  if (safeSeries.length <= 1) {
    const y = h - (safeSeries[0] / max) * (h - 2) - 1;
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="7-day call trend" role="img">
        <line
          x1="0"
          y1={y.toFixed(1)}
          x2={w}
          y2={y.toFixed(1)}
          stroke={danger ? "var(--destructive)" : "var(--brand-primary)"}
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  const step = w / (safeSeries.length - 1);
  const points = safeSeries.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="7-day call trend" role="img">
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={danger ? "var(--destructive)" : "var(--brand-primary)"}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

type PendingSensitive =
  | {
      kind: "limit_set";
      row: EnrichedApiRow;
      nextLimit: number;
    }
  | {
      kind: "policy_set";
      row: EnrichedApiRow;
      overagePolicy: ApiOveragePolicy;
      burstRpmOverride: number | null;
    };

export function TenantApiUsagePage() {
  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 400 }),
    [],
  );
  const { navigate, user } = usePlatform();
  const tenants = useTenants();
  const plans = usePlans();
  const customLimits = useCustomLimits();
  const apiPolicies = useApiPolicies();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);
  const canReadTenants = can("platform.tenants.read", user);

  const [anomalyFilter, setAnomalyFilter] = useState<"all" | "any" | Anomaly["key"]>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");

  // Mutually exclusive dialog states (no nested dialogs!)
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [limitTarget, setLimitTarget] = useState<EnrichedApiRow | null>(null);
  const [limitValue, setLimitValue] = useState("");
  const [resetTarget, setResetTarget] = useState<EnrichedApiRow | null>(null);

  const [policyTarget, setPolicyTarget] = useState<EnrichedApiRow | null>(null);
  const [draftPolicy, setDraftPolicy] = useState<ApiOveragePolicy>("throttle");
  const [draftBurstRpm, setDraftBurstRpm] = useState("");

  const [pendingSensitive, setPendingSensitive] = useState<PendingSensitive | null>(null);

  const allRows = useMemo<EnrichedApiRow[]>(() => {
    return tenants
      .filter((t) => t.id !== "platform")
      .map((tenant) => {
        const planCap =
          plans.find((p) => p.id === tenant.plan)?.limits.apiCallsPerDay ??
          FALLBACK_PLAN_CAP[tenant.plan] ??
          100_000;
        const usageFallback = USAGE.find((u) => u.tenantId === tenant.id);
        const telemetry: TenantApiSeed = KNOWN_TELEMETRY[tenant.id] ?? {
          callsPerDay: usageFallback?.apiCallsPerDay ?? (tenant.status === "active" ? 28_000 : 1_800),
          series: (() => {
            const base = usageFallback?.apiCallsPerDay ?? (tenant.status === "active" ? 28_000 : 1_800);
            return [0.84, 0.88, 0.91, 0.94, 0.96, 0.99, 1].map((m) => Math.round(base * m));
          })(),
          avgLatencyMs: tenant.status === "active" ? 124 : 95,
          errorRatePct: tenant.status === "active" ? 0.31 : 0.1,
          rateLimited429: 0,
        };
        const customVal = customLimits[tenant.id] ?? null;
        const limit = customVal != null ? customVal : planCap;
        const usagePct = (telemetry.callsPerDay / Math.max(1, limit)) * 100;
        const wow =
          telemetry.series.length >= 2
            ? ((telemetry.series[telemetry.series.length - 1] - telemetry.series[0]) /
                Math.max(1, telemetry.series[0])) *
              100
            : 0;
        const daysToLimit = forecastDaysToLimit(telemetry.series, telemetry.callsPerDay, limit);
        const policyObj = apiPolicies[tenant.id];
        return {
          tenantId: tenant.id,
          name: tenant.name,
          plan: tenant.plan,
          status: tenant.status,
          callsPerDay: telemetry.callsPerDay,
          series: telemetry.series,
          avgLatencyMs: telemetry.avgLatencyMs,
          errorRatePct: telemetry.errorRatePct,
          rateLimited429: telemetry.rateLimited429,
          planCap,
          customVal,
          limit,
          usagePct,
          wow,
          daysToLimit,
          overagePolicy: policyObj?.overagePolicy ?? "throttle",
          burstRpmOverride: policyObj?.burstRpmOverride ?? null,
          anomalies: anomaliesFor(
            telemetry.callsPerDay,
            telemetry.series,
            telemetry.errorRatePct,
            telemetry.rateLimited429,
            limit,
          ),
        };
      });
  }, [tenants, plans, customLimits, apiPolicies]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (planFilter !== "all" && r.plan !== planFilter) return false;
      if (anomalyFilter === "any" && r.anomalies.length === 0) return false;
      if (anomalyFilter !== "all" && anomalyFilter !== "any") {
        if (!r.anomalies.some((a) => a.key === anomalyFilter)) return false;
      }
      return true;
    });
  }, [allRows, planFilter, anomalyFilter]);

  const totalCalls = allRows.reduce((s, r) => s + r.callsPerDay, 0);
  const total429 = allRows.reduce((s, r) => s + r.rateLimited429, 0);
  const avgErrorRate =
    allRows.reduce((s, r) => s + r.errorRatePct * r.callsPerDay, 0) / Math.max(1, totalCalls);
  const anomalyCount = allRows.filter((r) => r.anomalies.length > 0).length;
  const selectedItem = allRows.find((r) => r.tenantId === selectedTenantId) ?? null;

  const openLimitDialog = (row: EnrichedApiRow) => {
    setSelectedTenantId(null);
    setLimitTarget(row);
    setLimitValue(String(row.customVal ?? row.planCap));
  };

  const openPolicyDialog = (row: EnrichedApiRow) => {
    setSelectedTenantId(null);
    setPolicyTarget(row);
    setDraftPolicy(row.overagePolicy);
    setDraftBurstRpm(row.burstRpmOverride != null ? String(row.burstRpmOverride) : "");
  };

  const proceedLimitApply = () => {
    if (!limitTarget) return;
    const parsed = Number(limitValue.replace(/[,_\s]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast({
        title: "Invalid limit",
        description: "Enter a positive number of calls per day.",
        variant: "destructive",
      });
      return;
    }
    const target = limitTarget;
    setLimitTarget(null);
    setPendingSensitive({ kind: "limit_set", row: target, nextLimit: Math.round(parsed) });
  };

  const proceedPolicyApply = () => {
    if (!policyTarget) return;
    const cleanBurst = draftBurstRpm.trim();
    let parsedBurst: number | null = null;
    if (cleanBurst) {
      const n = Number(cleanBurst.replace(/[,_\s]/g, ""));
      if (!Number.isFinite(n) || n <= 0) {
        toast({
          title: "Invalid burst RPM",
          description: "Enter a positive number for burst requests/min or leave blank.",
          variant: "destructive",
        });
        return;
      }
      parsedBurst = Math.round(n);
    }
    const target = policyTarget;
    setPolicyTarget(null);
    setPendingSensitive({
      kind: "policy_set",
      row: target,
      overagePolicy: draftPolicy,
      burstRpmOverride: parsedBurst,
    });
  };

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "name", header: "Tenant", value: (r) => r.name },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "callsPerDay", header: "Calls/Day", value: (r) => r.callsPerDay },
        { key: "avgLatencyMs", header: "Avg Latency (ms)", value: (r) => r.avgLatencyMs },
        { key: "errorRatePct", header: "Error Rate (%)", value: (r) => r.errorRatePct.toFixed(2) },
        { key: "rateLimited429", header: "429s Served", value: (r) => r.rateLimited429 },
        { key: "effectiveLimit", header: "Effective Limit", value: (r) => r.limit },
        { key: "limitSource", header: "Limit Source", value: (r) => (r.customVal != null ? "custom" : "plan_cap") },
        { key: "usagePct", header: "Usage (%)", value: (r) => r.usagePct.toFixed(1) },
        { key: "overagePolicy", header: "Overage Policy", value: (r) => r.overagePolicy },
        { key: "burstRpm", header: "Burst RPM Override", value: (r) => r.burstRpmOverride ?? "" },
        { key: "anomalies", header: "Anomalies", value: (r) => r.anomalies.map((a) => a.label).join("; ") },
      ],
      `tenant-api-usage-${Date.now()}.csv`,
    );
    if (filteredRows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "api.usage_export",
        target: "tenant-api-usage",
        tenantId: "platform",
        severity: "info",
        detail: `Exported ${filteredRows.length} tenant API telemetry record(s) to CSV.`,
      });
    }
  };

  const cols: Column<EnrichedApiRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (r) => r.name,
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="font-medium text-foreground">{r.name}</span>
            <Badge variant="outline" className="ms-1.5 text-[10px] capitalize">
              {r.plan}
            </Badge>
          </div>
        </div>
      ),
    },
    {
      key: "calls",
      header: "Calls/day",
      sortValue: (r) => r.callsPerDay,
      cell: (r) => <span className="font-mono text-xs tabular-nums">{compact(r.callsPerDay)}</span>,
    },
    {
      key: "trend",
      header: "7-day trend",
      sortValue: (r) => r.wow,
      cell: (r) => (
        <Sparkline series={r.series} danger={r.anomalies.some((a) => a.tone === "destructive")} />
      ),
    },
    {
      key: "latency",
      header: "Latency / Err",
      sortValue: (r) => r.errorRatePct,
      cell: (r) => (
        <div className="flex flex-col">
          <span className="font-mono text-xs tabular-nums text-foreground">{r.avgLatencyMs} ms</span>
          <span
            className={cn(
              "font-mono text-[11px] tabular-nums",
              r.errorRatePct >= 1 ? "font-medium text-rose-600 dark:text-rose-400" : "text-muted-foreground",
            )}
          >
            {r.errorRatePct.toFixed(2)}% err
          </span>
        </div>
      ),
    },
    {
      key: "limit",
      header: "Rate limit",
      sortValue: (r) => r.limit,
      cell: (r) => (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs tabular-nums text-foreground">{compact(r.limit)}</span>
            <span className="text-[11px] text-muted-foreground">
              {r.customVal != null ? "(custom)" : "(plan cap)"}
            </span>
          </div>
          <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                r.usagePct >= 100
                  ? "bg-rose-500 dark:bg-rose-400"
                  : r.usagePct >= 80
                    ? "bg-amber-500 dark:bg-amber-400"
                    : "bg-primary",
              )}
              style={{ width: `${Math.min(100, (r.callsPerDay / Math.max(1, r.limit)) * 100)}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: "usage",
      header: "Usage",
      sortValue: (r) => r.usagePct,
      cell: (r) => (
        <span
          className={cn(
            "font-mono text-xs font-medium tabular-nums",
            r.usagePct >= 100
              ? "text-rose-600 dark:text-rose-400"
              : r.usagePct >= 80
                ? "text-amber-600 dark:text-amber-400"
                : "text-foreground",
          )}
        >
          {r.usagePct.toFixed(1)}%
        </span>
      ),
    },
    {
      key: "policy",
      header: "Overage Policy",
      sortValue: (r) => r.overagePolicy,
      cell: (r) => (
        <div className="flex flex-col">
          <Badge variant="outline" className="w-fit text-[10px]">
            {POLICY_LABELS[r.overagePolicy]}
          </Badge>
          {r.burstRpmOverride != null ? (
            <span className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
              {r.burstRpmOverride.toLocaleString()} rpm burst
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "anomalies",
      header: "Anomalies",
      sortValue: (r) => r.anomalies.length,
      cell: (r) =>
        r.anomalies.length === 0 ? (
          <StatusBadge tone="success">None</StatusBadge>
        ) : (
          <div className="flex flex-wrap gap-1">
            {r.anomalies.map((a) => (
              <Badge
                key={a.key}
                variant={a.tone === "destructive" ? "destructive" : a.tone === "secondary" ? "secondary" : "default"}
                className="text-[10px]"
              >
                {a.label}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      key: "actions",
      header: <span className="block text-end">Actions</span>,
      sortValue: (r) => r.tenantId,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => openLimitDialog(r)}
              >
                <Save className="h-3 w-3" /> Limit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                aria-label={`Configure overage policy for ${r.name}`}
                onClick={() => openPolicyDialog(r)}
              >
                <SlidersHorizontal className="h-3 w-3" />
              </Button>
            </>
          ) : null}
          {canReadTenants ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              aria-label={`Open ${r.name} details`}
              onClick={() => navigate("tenant-detail", { id: r.tenantId })}
            >
              <ArrowRight className="h-3 w-3 rtl:rotate-180" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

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
                  anomalyCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    anomalyCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {anomalyCount > 0
                  ? `${anomalyCount} tenant${anomalyCount === 1 ? "" : "s"} flagging API anomalies`
                  : "All tenant API traffic nominal"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant API Usage
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live per-tenant API consumption, custom daily limits, burst RPM overrides, overage policies, and anomaly detection.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("usage-metering")}
            >
              Usage Metering
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("rate-limits")}
            >
              <Shield className="me-1 h-3.5 w-3.5" /> Rate Limits
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("api-keys")}
            >
              <KeyRound className="me-1 h-3.5 w-3.5" /> API Keys
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("headless-api-governance")}
            >
              <Server className="me-1 h-3.5 w-3.5" /> Headless &amp; CRM APIs
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={Boolean(hydrated)}>
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="API usage summary"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Calls/Day</span>
                <Server className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {compact(totalCalls)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Across {allRows.length} live tenants</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Weighted Error Rate</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    avgErrorRate >= 1 ? "text-rose-600 dark:text-rose-400" : "text-primary",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {avgErrorRate.toFixed(2)}%
              </p>
              <p className="mt-1 text-xs text-muted-foreground">SLO alert threshold: 1.00%</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">429s Served</span>
                <Zap className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {compact(total429)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Rate-limit rejections today</p>
            </div>

            <button
              type="button"
              onClick={() => setAnomalyFilter((prev) => (prev === "any" ? "all" : "any"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                anomalyFilter === "any" && "ring-2 ring-amber-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenants With Anomalies</span>
                <Bell className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {anomalyCount}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Click to filter anomalous tenants</p>
            </button>
          </section>

          {/* Filter pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center rounded-md border bg-muted/30 p-0.5">
              {([
                { id: "all", label: "All" },
                { id: "any", label: "Any anomaly" },
                { id: "err", label: "High error" },
                { id: "over", label: "Over limit" },
                { id: "risk", label: "Rate risk" },
                { id: "spike", label: "Spike" },
                { id: "429", label: "429s" },
              ] as const).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setAnomalyFilter(pill.id)}
                  className={cn(
                    "rounded px-2.5 py-1 text-[11px] font-medium transition-colors",
                    anomalyFilter === pill.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap items-center rounded-md border bg-muted/30 p-0.5">
              <button
                type="button"
                onClick={() => setPlanFilter("all")}
                className={cn(
                  "rounded px-2.5 py-1 text-[11px] font-medium transition-colors",
                  planFilter === "all"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All plans
              </button>
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlanFilter(p.id)}
                  className={cn(
                    "rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                    planFilter === p.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <Card>
            <CardContent className="pt-4">
              <DataTable
                columns={cols}
                data={filteredRows}
                rowKey={(r) => r.tenantId}
                pageSize={10}
                searchableText={(r) =>
                  `${r.name} ${r.tenantId} ${r.plan} ${r.overagePolicy} ${r.anomalies.map((a) => a.label).join(" ")}`
                }
                searchPlaceholder="Search tenant, ID, plan, policy, or anomaly…"
                onRowClick={(r) => setSelectedTenantId(r.tenantId)}
              />
            </CardContent>
          </Card>

          <div className="rounded-lg border bg-muted/40 p-4 text-xs text-muted-foreground">
            <p className="mb-1.5 font-medium text-foreground">Anomaly key</p>
            <ul className="list-inside list-disc space-y-1">
              <li><strong>High error rate</strong> — error rate ≥ 1%</li>
              <li><strong>Over limit</strong> — usage ≥ 100% of effective limit</li>
              <li><strong>Rate-limit risk</strong> — usage ≥ 80% of effective limit</li>
              <li><strong>Usage spike</strong> — week-over-week increase ≥ 25%</li>
              <li><strong>429s served</strong> — tenant hit rate limits today</li>
            </ul>
          </div>
        </PageAsyncBoundary>

        {/* Telemetry Inspector Sheet */}
        <Sheet open={selectedItem !== null} onOpenChange={(o) => { if (!o) setSelectedTenantId(null); }}>
          <SheetContent size="lg">
            {selectedItem ? (
              <>
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-primary" />
                    {selectedItem.name} — API Telemetry
                  </SheetTitle>
                  <SheetDescription>
                    Plan: {selectedItem.plan} · Effective cap: {compact(selectedItem.limit)}/day{" "}
                    {selectedItem.customVal != null ? "(custom)" : "(plan cap)"}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Daily Calls</p>
                      <p className="font-mono text-base font-semibold tabular-nums">{compact(selectedItem.callsPerDay)}</p>
                    </div>
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Cap Forecast</p>
                      <p className="font-mono text-base font-semibold tabular-nums">
                        {selectedItem.daysToLimit === 0
                          ? "At/Over limit"
                          : selectedItem.daysToLimit === null
                            ? "Stable (>365d)"
                            : `~${selectedItem.daysToLimit}d to cap`}
                      </p>
                    </div>
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Error Rate / 429s</p>
                      <p className="font-mono text-sm font-medium tabular-nums">
                        {selectedItem.errorRatePct.toFixed(2)}% · {selectedItem.rateLimited429.toLocaleString()} 429s
                      </p>
                    </div>
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Overage Policy</p>
                      <p className="text-sm font-medium">
                        {POLICY_LABELS[selectedItem.overagePolicy]}
                        {selectedItem.burstRpmOverride != null ? ` (${selectedItem.burstRpmOverride} rpm)` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="mb-2 text-xs font-medium">7-day Call Volume</p>
                    <div className="grid grid-cols-7 gap-1 text-center font-mono text-[11px] tabular-nums">
                      {selectedItem.series.map((val, idx) => (
                        <div key={idx} className="rounded bg-muted/60 px-1 py-1.5">
                          <div className="text-[10px] text-muted-foreground">D-{6 - idx}</div>
                          <div>{compact(val)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="mb-2 text-xs font-medium">Detected Anomalies</p>
                    {selectedItem.anomalies.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No active API anomalies for this tenant.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedItem.anomalies.map((a) => (
                          <Badge
                            key={a.key}
                            variant={a.tone === "destructive" ? "destructive" : a.tone === "secondary" ? "secondary" : "default"}
                            className="text-xs"
                          >
                            {a.label}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  {canReadTenants ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const tid = selectedItem.tenantId;
                        setSelectedTenantId(null);
                        navigate("tenant-detail", { id: tid });
                      }}
                    >
                      Open Tenant Detail
                      <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                    </Button>
                  ) : null}
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                    Close
                  </Button>
                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => openPolicyDialog(selectedItem)}>
                        <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" /> Overage Policy
                      </Button>
                      <Button size="sm" onClick={() => openLimitDialog(selectedItem)}>
                        <Save className="me-1.5 h-3.5 w-3.5" /> Edit Daily Limit
                      </Button>
                    </div>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Custom Daily Limit Dialog — closes before opening Reset or 2FA dialog */}
        <Dialog open={limitTarget !== null} onOpenChange={(open) => { if (!open) setLimitTarget(null); }}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Custom API limit</DialogTitle>
              <DialogDescription>
                {limitTarget?.name} — overrides the {limitTarget ? compact(limitTarget.planCap) : ""}/day plan cap.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="custom-limit">Calls per day</Label>
              <Input
                id="custom-limit"
                inputMode="numeric"
                value={limitValue}
                onChange={(e) => setLimitValue(e.target.value)}
                placeholder="800000"
              />
            </div>
            <DialogFooter className="sm:justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const target = limitTarget;
                  setLimitTarget(null);
                  if (target) setResetTarget(target);
                }}
              >
                Reset to plan cap
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setLimitTarget(null)}>Cancel</Button>
                <Button size="sm" onClick={proceedLimitApply}>Review (2FA)</Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Overage Policy & Burst RPM Dialog — closes before opening 2FA dialog */}
        <Dialog open={policyTarget !== null} onOpenChange={(open) => { if (!open) setPolicyTarget(null); }}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>API Overage &amp; Burst Policy</DialogTitle>
              <DialogDescription>
                Configure how {policyTarget?.name} is handled above its daily cap and set an optional burst RPM override.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="policy-mode" className="text-xs">Overage Policy</Label>
                <Select value={draftPolicy} onValueChange={(v) => setDraftPolicy(v as ApiOveragePolicy)}>
                  <SelectTrigger id="policy-mode" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="throttle">Throttle (serve 429s)</SelectItem>
                    <SelectItem value="bill">Bill Overage (allow &amp; meter)</SelectItem>
                    <SelectItem value="hard_stop">Hard Stop (reject excess)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="burst-rpm" className="text-xs">Burst RPM Override (optional)</Label>
                <Input
                  id="burst-rpm"
                  inputMode="numeric"
                  value={draftBurstRpm}
                  onChange={(e) => setDraftBurstRpm(e.target.value)}
                  placeholder="Leave blank for plan default"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={() => setPolicyTarget(null)}>Cancel</Button>
              <Button size="sm" onClick={proceedPolicyApply}>Review (2FA)</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Standalone Reset AlertDialog (never nested inside Dialog) */}
        <AlertDialog open={resetTarget !== null} onOpenChange={(o) => { if (!o) setResetTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset API limit to plan cap?</AlertDialogTitle>
              <AlertDialogDescription>
                {resetTarget?.name} will revert to the default {resetTarget ? compact(resetTarget.planCap) : ""}/day plan limit. Any excess calls above the plan cap will follow the active overage policy.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (!resetTarget) return;
                  const target = resetTarget;
                  setResetTarget(null);
                  setCustomLimit(target.tenantId, target.name, null, target.planCap, user.name, "Reset to plan cap");
                  toast({
                    title: "Custom limit cleared",
                    description: `${target.name} now uses its plan cap (${compact(target.planCap)}/day).`,
                  });
                }}
              >
                Reset to plan cap
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* 2FA SensitiveActionDialogs */}
        {pendingSensitive?.kind === "limit_set" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingSensitive(null); }}
            actionKey="api.limit_change"
            requireReason
            tenantId={pendingSensitive.row.tenantId}
            title={`Set custom daily API limit — ${pendingSensitive.row.name}`}
            consequence={`Override ${pendingSensitive.row.name}'s daily API cap from ${compact(pendingSensitive.row.limit)}/day to ${compact(pendingSensitive.nextLimit)}/day.`}
            beforeState={{
              tenantId: pendingSensitive.row.tenantId,
              dailyLimit: pendingSensitive.row.limit,
              source: pendingSensitive.row.customVal != null ? "custom" : "plan_cap",
            }}
            afterState={{
              tenantId: pendingSensitive.row.tenantId,
              dailyLimit: pendingSensitive.nextLimit,
              source: "custom",
            }}
            onExecute={(reason) => {
              setCustomLimit(
                pendingSensitive.row.tenantId,
                pendingSensitive.row.name,
                pendingSensitive.nextLimit,
                pendingSensitive.row.planCap,
                user.name,
                reason,
              );
              toast({
                title: "Custom limit applied",
                description: `${pendingSensitive.row.name}: ${compact(pendingSensitive.nextLimit)}/day persisted and audit-logged.`,
              });
            }}
          />
        ) : null}

        {pendingSensitive?.kind === "policy_set" ? (
          <SensitiveActionDialog
            open
            onOpenChange={(o) => { if (!o) setPendingSensitive(null); }}
            actionKey="api.overage_policy_updated"
            requireReason
            tenantId={pendingSensitive.row.tenantId}
            title={`Update API overage policy — ${pendingSensitive.row.name}`}
            consequence={`Switch ${pendingSensitive.row.name} from ${POLICY_LABELS[pendingSensitive.row.overagePolicy]} to ${POLICY_LABELS[pendingSensitive.overagePolicy]}.`}
            beforeState={{
              tenantId: pendingSensitive.row.tenantId,
              overagePolicy: pendingSensitive.row.overagePolicy,
              burstRpmOverride: pendingSensitive.row.burstRpmOverride,
            }}
            afterState={{
              tenantId: pendingSensitive.row.tenantId,
              overagePolicy: pendingSensitive.overagePolicy,
              burstRpmOverride: pendingSensitive.burstRpmOverride,
            }}
            onExecute={(reason) => {
              setTenantApiPolicy(
                pendingSensitive.row.tenantId,
                pendingSensitive.row.name,
                {
                  overagePolicy: pendingSensitive.overagePolicy,
                  burstRpmOverride: pendingSensitive.burstRpmOverride,
                },
                user.name,
                reason,
              );
              toast({
                title: "API overage policy updated",
                description: `${pendingSensitive.row.name} set to ${POLICY_LABELS[pendingSensitive.overagePolicy]}.`,
              });
            }}
          />
        ) : null}
      </PageContent>
    </Page>
  );
}
