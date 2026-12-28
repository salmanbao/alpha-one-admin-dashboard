"use client";

/**
 * SLA Monitoring — Terra Operations Control Plane.
 *
 * Measures contractual uptime, p95 API latency, first response, and MTTR
 * against plan-tier targets, integrates live provider SLA credits
 * (`sla-credits-store.ts`), open incidents (`incident-center-store.ts`),
 * and audited invoice SLA credit posting (`invoice-store.ts`).
 */

import { useMemo, useState, useEffect } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AreaSeries } from "@/components/platform/charts";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import type { TenantContext } from "@/lib/platform/types";
import { hashStr } from "@/lib/platform/mock-data";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  SLA_CREDIT_RATES,
  adjustSlaCredit,
  useSlaCreditRows,
  type SlaCreditRow,
} from "@/lib/platform/sla-credits-store";
import {
  applyInvoiceSlaCredit,
  useInvoices,
  type Invoice,
} from "@/lib/platform/invoice-store";
import {
  effectiveSeverity,
  readIncidents,
  useIncidentCenter,
} from "@/lib/platform/incident-center-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Gauge,
  Lightbulb,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  Timer,
  TrendingDown,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* SLA dictionary                                                      */
/* ------------------------------------------------------------------ */

type PlanTier = TenantContext["plan"];
type SlaKey = "uptime" | "latency" | "firstResponse" | "mttr";

interface SlaDef {
  key: SlaKey;
  label: string;
  unit: string;
  higherIsBetter: boolean;
  planTargets: Record<PlanTier, number>;
  format: (v: number) => string;
}

const SLAS: Record<SlaKey, SlaDef> = {
  uptime: {
    key: "uptime",
    label: "Uptime (30 d)",
    unit: "availability",
    higherIsBetter: true,
    planTargets: { starter: 99.5, growth: 99.7, scale: 99.9, enterprise: 99.95 },
    format: (v) => `${v.toFixed(2)}%`,
  },
  latency: {
    key: "latency",
    label: "p95 API latency",
    unit: "milliseconds",
    higherIsBetter: false,
    planTargets: { starter: 800, growth: 600, scale: 450, enterprise: 350 },
    format: (v) => `${Math.round(v)} ms`,
  },
  firstResponse: {
    key: "firstResponse",
    label: "First response",
    unit: "support ticket, hours",
    higherIsBetter: false,
    planTargets: { starter: 8, growth: 6, scale: 4, enterprise: 2 },
    format: (v) => `${v.toFixed(1)} h`,
  },
  mttr: {
    key: "mttr",
    label: "MTTR",
    unit: "mean time to restore, hours",
    higherIsBetter: false,
    planTargets: { starter: 12, growth: 8, scale: 6, enterprise: 4 },
    format: (v) => `${v.toFixed(1)} h`,
  },
};

const SLA_ORDER: SlaKey[] = ["uptime", "latency", "firstResponse", "mttr"];
const PLAN_TIERS: PlanTier[] = ["starter", "growth", "scale", "enterprise"];
const PLAN_LABEL: Record<PlanTier, string> = {
  starter: "Starter",
  growth: "Growth",
  scale: "Scale",
  enterprise: "Enterprise",
};

const meets = (value: number, target: number, def: SlaDef) =>
  def.higherIsBetter ? value >= target : value <= target;

/* ------------------------------------------------------------------ */
/* Row model + deterministic SLA computation                           */
/* ------------------------------------------------------------------ */

interface TenantSla {
  id: string;
  name: string;
  plan: PlanTier;
  values: Record<SlaKey, number>;
  breaches: SlaKey[];
}

function buildRows(tenants: TenantContext[]): TenantSla[] {
  return tenants
    .filter((t) => t.id !== "platform")
    .map((t) => {
      const h = hashStr(`sla-${t.id}`);
      const targets = {
        uptime: SLAS.uptime.planTargets[t.plan],
        latency: SLAS.latency.planTargets[t.plan],
        firstResponse: SLAS.firstResponse.planTargets[t.plan],
        mttr: SLAS.mttr.planTargets[t.plan],
      };
      const values: Record<SlaKey, number> = {
        uptime: Math.min(
          99.99,
          Number((targets.uptime - 0.3 + (h % 75) / 100).toFixed(2)),
        ),
        latency: Math.round(targets.latency + 150 - (h % 300)),
        firstResponse: Math.round((targets.firstResponse + 3 - (h % 70) / 10) * 10) / 10,
        mttr: Math.round((targets.mttr + 4 - (h % 80) / 10) * 10) / 10,
      };
      const breaches = SLA_ORDER.filter((k) => !meets(values[k], targets[k], SLAS[k]));
      return { id: t.id, name: t.name, plan: t.plan, values, breaches };
    });
}

function worstMiss(row: TenantSla): { key: SlaKey; gapText: string } | null {
  if (!row.breaches.length) return null;
  let worst: SlaKey = row.breaches[0];
  let worstRel = -Infinity;
  for (const key of row.breaches) {
    const def = SLAS[key];
    const target = def.planTargets[row.plan];
    const rel = Math.abs(row.values[key] - target) / Math.max(target, 0.01);
    if (rel > worstRel) {
      worstRel = rel;
      worst = key;
    }
  }
  const def = SLAS[worst];
  const target = def.planTargets[row.plan];
  const raw = row.values[worst] - target;
  const gapText = def.higherIsBetter
    ? `${def.format(Math.abs(raw))} below target`
    : `${def.format(Math.abs(raw))} over target`;
  return { key: worst, gapText };
}

/* ------------------------------------------------------------------ */
/* Deterministic 12-month trends (clamped & ending on today's value)   */
/* ------------------------------------------------------------------ */

function trendSeries(
  center: number,
  amplitude: number,
  worseDirection: -1 | 1,
  dp: number,
  bounds?: { min?: number; max?: number },
) {
  const step = amplitude * 0.07;
  return Array.from({ length: 12 }, (_, i) => {
    const monthsAgo = 11 - i;
    const raw =
      monthsAgo === 0
        ? center
        : center + Math.sin((monthsAgo + 1) / 2.1) * amplitude + worseDirection * monthsAgo * step;
    const clampedMin = bounds?.min !== undefined ? Math.max(bounds.min, raw) : raw;
    const clamped = bounds?.max !== undefined ? Math.min(bounds.max, clampedMin) : clampedMin;
    return {
      date: monthsAgo === 0 ? "Now" : `M-${monthsAgo}`,
      value: Number(clamped.toFixed(dp)),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Recommendations + Early-warning margins                             */
/* ------------------------------------------------------------------ */

const ADVICE: Record<SlaKey, (name: string, value: string, target: string) => string> = {
  uptime: (n, v, t) =>
    `${n} is at ${v} uptime against a ${t} plan target — review incident history and page the on-call for recurring degradation windows before renewal.`,
  latency: (n, v, t) =>
    `${n} p95 latency is ${v} against ${t} plan target — inspect hot endpoints, cache hit rate and region load; sustained misses need an infrastructure ticket.`,
  firstResponse: (n, v, t) =>
    `${n} averages ${v} first response against ${t} plan target — rebalance the support rota or add coverage in their business hours.`,
  mttr: (n, v, t) =>
    `${n} MTTR is ${v} against ${t} plan target — check incident runbook coverage and escalation lag; long restores usually mean manual steps.`,
};

const WARN_SETTINGS = ["Narrow", "Standard", "Wide"] as const;
const WARN_MARGINS: Record<SlaKey, number[]> = {
  uptime: [0.05, 0.1, 0.2],
  latency: [25, 50, 100],
  firstResponse: [0.5, 1, 2],
  mttr: [1, 2, 4],
};
const WARN_UNIT_SHORT: Record<SlaKey, string> = {
  uptime: "pts",
  latency: "ms",
  firstResponse: "h",
  mttr: "h",
};

function parseWarnSetting(raw: string | undefined): number {
  if (raw === undefined) return 1;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n >= WARN_SETTINGS.length) return 1;
  return n;
}

function nearMisses(row: TenantSla, setting: number): { key: SlaKey; gap: number }[] {
  // Already breaching tenants belong in the breach alerts card, never as compliant warnings.
  if (row.breaches.length > 0) return [];
  const safeSetting = Math.max(0, Math.min(WARN_SETTINGS.length - 1, setting));
  return SLA_ORDER.filter((key) => {
    const def = SLAS[key];
    const target = def.planTargets[row.plan];
    if (!meets(row.values[key], target, def)) return false;
    return Math.abs(row.values[key] - target) <= WARN_MARGINS[key][safeSetting];
  }).map((key) => ({
    key,
    gap: Math.abs(row.values[key] - SLAS[key].planTargets[row.plan]),
  }));
}

/* ------------------------------------------------------------------ */
/* Predictive projection                                               */
/* ------------------------------------------------------------------ */

const PROJECTION_HORIZON = 6;

function trendSlope(row: TenantSla, key: SlaKey): number {
  const def = SLAS[key];
  const h = hashStr(`slope-${row.id}-${key}`);
  const degrading = h % 3 !== 0;
  const scale = def.higherIsBetter
    ? 0.03 + (h % 5) * 0.015
    : Math.max(3, def.planTargets[row.plan] * 0.06) * (0.5 + (h % 5) / 10);
  const sign = def.higherIsBetter ? -1 : 1;
  return degrading ? sign * scale : -sign * scale * 0.5;
}

interface BreachProjection {
  row: TenantSla;
  key: SlaKey;
  months: number;
}

function projectBreaches(rows: TenantSla[], horizon: number): BreachProjection[] {
  const out: BreachProjection[] = [];
  for (const row of rows) {
    if (row.breaches.length) continue;
    for (const key of SLA_ORDER) {
      const def = SLAS[key];
      const target = def.planTargets[row.plan];
      const slope = trendSlope(row, key);
      const toward = def.higherIsBetter ? slope < 0 : slope > 0;
      if (!toward) continue;
      const distance = def.higherIsBetter
        ? row.values[key] - target
        : target - row.values[key];
      const months = Math.max(1, Math.ceil(distance / Math.abs(slope)));
      if (months <= horizon) out.push({ row, key, months });
    }
  }
  return out.sort(
    (a, b) =>
      a.months - b.months ||
      a.row.name.localeCompare(b.row.name) ||
      a.key.localeCompare(b.key),
  );
}

/* ------------------------------------------------------------------ */
/* Root-cause patterns                                                 */
/* ------------------------------------------------------------------ */

interface RootCause {
  atRisk: number;
  missCounts: Record<SlaKey, number>;
  totalMisses: number;
  topKey: SlaKey | null;
  worstTier: { plan: PlanTier; count: number; atRisk: number; avg: number } | null;
  pair: { a: SlaKey; b: SlaKey; both: number; ofA: number } | null;
}

function analyzeRootCause(rows: TenantSla[]): RootCause {
  const atRisk = rows.filter((r) => r.breaches.length > 0);
  const missCounts: Record<SlaKey, number> = {
    uptime: 0,
    latency: 0,
    firstResponse: 0,
    mttr: 0,
  };
  for (const r of atRisk) for (const k of r.breaches) missCounts[k] += 1;
  const totalMisses = SLA_ORDER.reduce((s, k) => s + missCounts[k], 0);
  const topKey =
    totalMisses === 0
      ? null
      : SLA_ORDER.reduce((a, b) => (missCounts[b] > missCounts[a] ? b : a), SLA_ORDER[0]);

  const tiers = PLAN_TIERS.map((plan) => {
    const inTier = rows.filter((r) => r.plan === plan);
    const risk = inTier.filter((r) => r.breaches.length > 0);
    return {
      plan,
      count: inTier.length,
      atRisk: risk.length,
      avg: inTier.length
        ? risk.reduce((s, r) => s + r.breaches.length, 0) / inTier.length
        : 0,
    };
  }).filter((t) => t.count > 0);

  const worstTier = tiers.length
    ? tiers.reduce((a, b) => (b.atRisk / b.count > a.atRisk / a.count ? b : a))
    : null;

  let pair: RootCause["pair"] = null;
  for (const a of SLA_ORDER) {
    const ofA = atRisk.filter((r) => r.breaches.includes(a)).length;
    if (!ofA) continue;
    for (const b of SLA_ORDER) {
      if (b === a) continue;
      const both = atRisk.filter(
        (r) => r.breaches.includes(a) && r.breaches.includes(b),
      ).length;
      if (both > 0 && (!pair || both > pair.both)) pair = { a, b, both, ofA };
    }
  }
  return { atRisk: atRisk.length, missCounts, totalMisses, topKey, worstTier, pair };
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function SlaMonitoringPage() {
  const { user, navigate, router } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canView = can(["*", "platform.sla.read"], user);
  const canManageCredits =
    !isReadOnly &&
    can(["*", "platform.billing.manage", "platform.incidents.*", "platform.tenants.manage"], user);

  const tenants = useTenants();
  const creditRows = useSlaCreditRows();
  const invoices = useInvoices();
  const incidentCenter = useIncidentCenter();

  const rows = useMemo(() => buildRows(tenants), [tenants]);

  const [planFilter, setPlanFilter] = useState<string>(() => {
    const p = router.params.plan;
    return p && (PLAN_TIERS as readonly string[]).includes(p) ? p : "all";
  });
  const [statusFilter, setStatusFilter] = useState<"all" | "compliant" | "at-risk">(() => {
    const s = router.params.status;
    return s === "compliant" || s === "at-risk" ? s : "all";
  });
  const [warnSetting, setWarnSetting] = useState<number>(() =>
    parseWarnSetting(router.params.warn),
  );
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);

  // Credit adjustment modal state
  const [adjustTarget, setAdjustTarget] = useState<SlaCreditRow | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  // Invoice application dialog + 2FA confirmation state (never nested)
  const [invoicePickerTarget, setInvoicePickerTarget] = useState<SlaCreditRow | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>("");
  const [pendingApply, setPendingApply] = useState<{
    credit: SlaCreditRow;
    invoice: Invoice;
  } | null>(null);

  // Pull external URL changes into state only when they actually differ
  useEffect(() => {
    const rawPlan = router.params.plan;
    const nextPlan = rawPlan && (PLAN_TIERS as readonly string[]).includes(rawPlan) ? rawPlan : "all";
    const rawStatus = router.params.status;
    const nextStatus: "all" | "compliant" | "at-risk" =
      rawStatus === "compliant" || rawStatus === "at-risk" ? rawStatus : "all";
    const nextWarn = parseWarnSetting(router.params.warn);

    setPlanFilter((cur) => (cur === nextPlan ? cur : nextPlan));
    setStatusFilter((cur) => (cur === nextStatus ? cur : nextStatus));
    setWarnSetting((cur) => (cur === nextWarn ? cur : nextWarn));
  }, [router.params.plan, router.params.status, router.params.warn]);

  const updateFilters = (patch: {
    plan?: string;
    status?: "all" | "compliant" | "at-risk";
    warn?: number;
  }) => {
    const nextPlan = patch.plan ?? planFilter;
    const nextStatus = patch.status ?? statusFilter;
    const nextWarn = Math.max(0, Math.min(WARN_SETTINGS.length - 1, patch.warn ?? warnSetting));

    setPlanFilter(nextPlan);
    setStatusFilter(nextStatus);
    setWarnSetting(nextWarn);

    // Preserve unrelated query params while keeping SLA params normalized.
    const nextParams: Record<string, string> = { ...router.params };
    if (nextPlan !== "all") nextParams.plan = nextPlan;
    else delete nextParams.plan;
    if (nextStatus !== "all") nextParams.status = nextStatus;
    else delete nextParams.status;
    if (nextWarn !== 1) nextParams.warn = String(nextWarn);
    else delete nextParams.warn;

    navigate("sla-monitoring", nextParams, { replace: true });
  };

  const resetFilters = () => updateFilters({ plan: "all", status: "all", warn: 1 });

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (planFilter === "all" || r.plan === planFilter) &&
          (statusFilter === "all" ||
            (statusFilter === "compliant" ? r.breaches.length === 0 : r.breaches.length > 0)),
      ),
    [rows, planFilter, statusFilter],
  );

  const selectedSla = useMemo(
    () => (selectedTenantId ? rows.find((r) => r.id === selectedTenantId) ?? null : null),
    [rows, selectedTenantId],
  );

  const compliant = filtered.filter((r) => r.breaches.length === 0);
  const atRisk = filtered.filter((r) => r.breaches.length > 0);

  const filteredCredits = useMemo(
    () =>
      creditRows.filter((c) => {
        if (planFilter !== "all" && c.plan !== planFilter) return false;
        if (statusFilter === "all") return true;
        const row = rows.find((r) => r.id === c.tenantId);
        if (!row) return true;
        return statusFilter === "compliant" ? row.breaches.length === 0 : row.breaches.length > 0;
      }),
    [creditRows, planFilter, statusFilter, rows],
  );

  const totalPendingCreditsUsd = filteredCredits
    .filter((c) => c.status === "pending")
    .reduce((s, c) => s + c.amount, 0);
  const totalAppliedCreditsUsd = filteredCredits
    .filter((c) => c.status === "applied")
    .reduce((s, c) => s + c.amount, 0);

  const portfolioUptime = filtered.length
    ? Math.min(
        100,
        Number(
          (filtered.reduce((s, r) => s + r.values.uptime, 0) / filtered.length).toFixed(2),
        ),
      )
    : 0;

  const portfolioFirstResponse = filtered.length
    ? Math.round(
        (filtered.reduce((s, r) => s + r.values.firstResponse, 0) / filtered.length) * 10,
      ) / 10
    : 0;

  const uptimeTrend = useMemo(
    () => trendSeries(portfolioUptime, 0.12, -1, 2, { min: 98.5, max: 100 }),
    [portfolioUptime],
  );
  const firstResponseTrend = useMemo(
    () => trendSeries(portfolioFirstResponse, 0.5, 1, 1, { min: 0.2 }),
    [portfolioFirstResponse],
  );

  const tiersInView = PLAN_TIERS.filter((p) => filtered.some((r) => r.plan === p));
  const activeUptimeTargetBadge = useMemo(() => {
    if (planFilter !== "all" && (PLAN_TIERS as readonly string[]).includes(planFilter)) {
      const p = planFilter as PlanTier;
      return `target ${SLAS.uptime.format(SLAS.uptime.planTargets[p])} ${PLAN_LABEL[p]}`;
    }
    if (tiersInView.length === 1) {
      const p = tiersInView[0];
      return `target ${SLAS.uptime.format(SLAS.uptime.planTargets[p])} ${PLAN_LABEL[p]}`;
    }
    return "targets vary by plan";
  }, [planFilter, tiersInView]);

  const projections = useMemo(
    () => projectBreaches(filtered, PROJECTION_HORIZON),
    [filtered],
  );
  const uniqueProjectedTenantCount = useMemo(
    () => new Set(projections.map((p) => p.row.id)).size,
    [projections],
  );

  const earlyWarnings = useMemo(
    () =>
      filtered
        .map((row) => ({ row, misses: nearMisses(row, warnSetting) }))
        .filter((e) => e.misses.length > 0)
        .sort(
          (a, b) =>
            b.misses.length - a.misses.length || a.row.name.localeCompare(b.row.name),
        ),
    [filtered, warnSetting],
  );

  const rootCause = useMemo(() => analyzeRootCause(filtered), [filtered]);

  const tenantIncidents = useMemo(() => {
    if (!selectedSla) return [];
    return readIncidents()
      .filter((inc) => inc.affectedTenantIds.includes(selectedSla.id))
      .map((inc) => ({
        ...inc,
        severity: effectiveSeverity(inc, incidentCenter.overrides),
      }));
  }, [selectedSla, incidentCenter.overrides]);

  const tenantCredits = useMemo(
    () => (selectedSla ? creditRows.filter((c) => c.tenantId === selectedSla.id) : []),
    [selectedSla, creditRows],
  );

  const candidateInvoicesForPicker = useMemo(() => {
    if (!invoicePickerTarget) return [];
    return invoices.filter(
      (inv) =>
        inv.tenantId === invoicePickerTarget.tenantId &&
        inv.status !== "cancelled" &&
        inv.subtotal > 0,
    );
  }, [invoices, invoicePickerTarget]);

  const exportSla = () => {
    recordAudit({
      actor: user.name,
      action: "sla.report_exported",
      target: "sla-monitoring",
      severity: "info",
      detail: `Exported SLA compliance report (${filtered.length} tenants, plan=${planFilter}, status=${statusFilter}).`,
    });
    exportToCsv(
      filtered,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.name },
        { key: "plan", header: "Plan tier", value: (r) => PLAN_LABEL[r.plan] },
        ...SLA_ORDER.flatMap((k) => [
          {
            key: `${k}-actual`,
            header: `${SLAS[k].label} (actual)`,
            value: (r: TenantSla) => r.values[k],
          },
          {
            key: `${k}-target`,
            header: `${SLAS[k].label} (plan target)`,
            value: (r: TenantSla) => SLAS[k].planTargets[r.plan],
          },
        ]),
        {
          key: "missed",
          header: "SLAs missed",
          value: (r) => r.breaches.map((k) => SLAS[k].label).join("; ") || "none",
        },
        {
          key: "creditsPendingUsd",
          header: "Pending SLA Credits (USD)",
          value: (r) =>
            creditRows
              .filter((c) => c.tenantId === r.id && c.status === "pending")
              .reduce((s, c) => s + c.amount, 0),
        },
        {
          key: "status",
          header: "Status",
          value: (r) => (r.breaches.length ? "At risk" : "Compliant"),
        },
      ],
      "tenant-sla-compliance.csv",
    );
  };

  const openAdjustDialog = (credit: SlaCreditRow) => {
    setSelectedTenantId(null);
    setAdjustTarget(credit);
    setAdjustAmount(String(credit.amount));
    setAdjustReason(credit.adjustment?.reason ?? "");
  };

  const handleSaveCreditAdjustment = () => {
    if (!adjustTarget || !canManageCredits) return;
    const numeric = Number(adjustAmount);
    const trimmedReason = adjustReason.trim();
    if (!Number.isFinite(numeric) || numeric < 0 || trimmedReason.length < 4) return;
    adjustSlaCredit(adjustTarget, numeric, trimmedReason, user.name);
    toast({
      title: "SLA credit adjusted",
      description: `${adjustTarget.tenantName} (${adjustTarget.incidentId}) set to ${formatCurrency(numeric)}.`,
    });
    setAdjustTarget(null);
    setAdjustAmount("");
    setAdjustReason("");
  };

  const openInvoicePicker = (credit: SlaCreditRow) => {
    setSelectedTenantId(null);
    const eligible = invoices.filter(
      (inv) => inv.tenantId === credit.tenantId && inv.status !== "cancelled" && inv.subtotal > 0,
    );
    setInvoicePickerTarget(credit);
    setSelectedInvoiceId(eligible[0]?.id ?? "");
  };

  const handleProceedToApplyCredit = () => {
    if (!invoicePickerTarget) return;
    const inv = candidateInvoicesForPicker.find((i) => i.id === selectedInvoiceId);
    if (!inv) return;
    const credit = invoicePickerTarget;
    setInvoicePickerTarget(null);
    setPendingApply({ credit, invoice: inv });
  };

  const columns: Column<TenantSla>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{r.name}</p>
          <p className="text-[11px] text-muted-foreground">{PLAN_LABEL[r.plan]} plan</p>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    ...SLA_ORDER.map((key): Column<TenantSla> => {
      const def = SLAS[key];
      return {
        key,
        header: def.label,
        cell: (r) => {
          const target = def.planTargets[r.plan];
          const ok = meets(r.values[key], target, def);
          return (
            <div className="flex flex-col gap-0.5">
              <span
                className={cn(
                  "tabular-nums font-medium",
                  ok ? "text-foreground" : "text-rose-600 dark:text-rose-400",
                )}
              >
                {def.format(r.values[key])}
              </span>
              <span className="text-[10px] tabular-nums text-muted-foreground">
                target {def.format(target)}
              </span>
            </div>
          );
        },
        sortValue: (r) => (def.higherIsBetter ? r.values[key] : -r.values[key]),
        numeric: true,
      };
    }),
    {
      key: "credits",
      header: "Credits",
      numeric: true,
      sortValue: (r) =>
        creditRows.filter((c) => c.tenantId === r.id).reduce((s, c) => s + c.amount, 0),
      cell: (r) => {
        const tenantSum = creditRows
          .filter((c) => c.tenantId === r.id)
          .reduce((s, c) => s + c.amount, 0);
        return tenantSum > 0 ? (
          <span className="font-mono text-xs font-medium tabular-nums text-amber-700 dark:text-amber-400">
            {formatCurrency(tenantSum)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
    {
      key: "status",
      header: "SLA status",
      cell: (r) => {
        const miss = worstMiss(r);
        return (
          <div className="flex flex-col gap-1">
            <StatusBadge tone={r.breaches.length === 0 ? "success" : "danger"}>
              {r.breaches.length === 0
                ? "Compliant"
                : `${r.breaches.length} SLA${r.breaches.length > 1 ? "s" : ""} missed`}
            </StatusBadge>
            {miss ? (
              <span className="text-[11px] text-muted-foreground">
                {SLAS[miss.key].label}: {miss.gapText}
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">All targets met</span>
            )}
          </div>
        );
      },
      sortValue: (r) => -r.breaches.length,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedTenantId(r.id);
            }}
          >
            Scorecard
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: r.id });
            }}
          >
            Tenant
            <ArrowRight className="ms-1 h-3 w-3 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  const creditColumns: Column<SlaCreditRow>[] = [
    {
      key: "tenantName",
      header: "Tenant & Incident",
      sortValue: (c) => `${c.tenantName} ${c.incidentId}`,
      cell: (c) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{c.tenantName}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            <span className="font-mono">{c.incidentId}</span> · {c.incidentTitle}
          </p>
        </div>
      ),
    },
    {
      key: "providerName",
      header: "Provider",
      sortValue: (c) => c.providerName,
      cell: (c) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium">{c.providerName}</span>
          <span className="text-[10px] capitalize text-muted-foreground">{PLAN_LABEL[c.plan]} tier</span>
        </div>
      ),
    },
    {
      key: "baseAmount",
      header: "Base Rate",
      numeric: true,
      sortValue: (c) => c.baseAmount,
      cell: (c) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatCurrency(c.baseAmount)}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Credit Amount",
      numeric: true,
      sortValue: (c) => c.amount,
      cell: (c) => (
        <div className="flex flex-col items-end">
          <span className="font-mono text-xs font-semibold tabular-nums">
            {formatCurrency(c.amount)}
          </span>
          {c.adjustment ? (
            <span className="text-[10px] text-amber-700 dark:text-amber-400">
              adjusted by {c.adjustment.by}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (c) => c.status,
      cell: (c) => (
        <StatusBadge tone={c.status === "applied" ? "success" : "warning"}>
          {c.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={!canManageCredits}
            onClick={(e) => {
              e.stopPropagation();
              openAdjustDialog(c);
            }}
          >
            Adjust
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={!canManageCredits || c.amount <= 0}
            onClick={(e) => {
              e.stopPropagation();
              openInvoicePicker(c);
            }}
          >
            <Receipt className="me-1 h-3 w-3" aria-hidden="true" />
            Apply to Invoice
          </Button>
        </div>
      ),
    },
  ];

  const filters = (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Plan tier (contract)
          </p>
          <Select value={planFilter} onValueChange={(v) => updateFilters({ plan: v })}>
            <SelectTrigger className="w-full sm:w-44" aria-label="Filter by plan tier">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All plan tiers</SelectItem>
              {PLAN_TIERS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PLAN_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            SLA status
          </p>
          <Select
            value={statusFilter}
            onValueChange={(v) => updateFilters({ status: v as "all" | "compliant" | "at-risk" })}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="Filter by SLA status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              <SelectItem value="compliant">Compliant only</SelectItem>
              <SelectItem value="at-risk">At risk only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button variant="outline" size="sm" className="mb-0.5" onClick={resetFilters}>
          Reset filters
        </Button>

        <div className="ms-auto flex items-center gap-2 text-[11px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            {filtered.length} of {rows.length} tenants in view
          </span>
        </div>
      </CardContent>
    </Card>
  );

  if (!canView) {
    return (
      <Page className="gap-5">
        <PageContent>
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Lock className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium">SLA Monitoring access required</p>
              <p className="text-xs text-muted-foreground">
                Your role does not include <code className="font-mono">platform.sla.read</code>.
              </p>
            </CardContent>
          </Card>
        </PageContent>
      </Page>
    );
  }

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
                  atRisk.length > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : earlyWarnings.length > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    atRisk.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : earlyWarnings.length > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {atRisk.length > 0
                  ? `${atRisk.length} tenant${atRisk.length === 1 ? "" : "s"} breaching SLA`
                  : earlyWarnings.length > 0
                    ? `${earlyWarnings.length} tenant${earlyWarnings.length === 1 ? "" : "s"} near threshold`
                    : "All SLA commitments met"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                SLA Monitoring
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Contractual uptime, API latency, support-response commitments, predictive drift, and live provider SLA credits across every prop firm.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={exportSla}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("incident-center")}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Incident Center
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {filters}

        {filtered.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <ShieldCheck className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium">No tenants match these filters</p>
                <p className="text-xs text-muted-foreground">
                  Widen the plan tier or status filter to bring tenants back into view.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
            <section
              aria-label="SLA portfolio metrics"
              className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
            >
              <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Portfolio uptime (30 d)
                  </span>
                  <Gauge className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <p
                  className={cn(
                    "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                    atRisk.length === 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : tiersInView.length > 0 &&
                          portfolioUptime <
                            Math.min(...tiersInView.map((t) => SLAS.uptime.planTargets[t]))
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-amber-700 dark:text-amber-400",
                  )}
                >
                  {SLAS.uptime.format(portfolioUptime)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  availability across tenants in view
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Tenants compliant
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {compliant.length} of {filtered.length}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  meeting every plan-tier SLA target
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    SLA breach alerts
                  </span>
                  <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <p
                  className={cn(
                    "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                    atRisk.length > 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                >
                  {atRisk.length}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {atRisk.length === 0 ? "none open" : `${formatCurrency(totalPendingCreditsUsd)} pending credits`}
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Avg first response
                  </span>
                  <Timer className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <p
                  className={cn(
                    "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                    atRisk.some((r) => r.breaches.includes("firstResponse"))
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-foreground",
                  )}
                >
                  {SLAS.firstResponse.format(portfolioFirstResponse)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  support tickets, hours
                </p>
              </div>
            </section>

            {/* ══ Deduplicated SLA Breach Alerts & Recommended Actions ══ */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  {atRisk.length > 0 ? (
                    <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  ) : (
                    <Lightbulb className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  )}
                  <CardTitle className="text-sm font-medium">
                    {atRisk.length > 0
                      ? `SLA Breach Alerts & Recommended Actions — ${atRisk.length} tenant${atRisk.length > 1 ? "s" : ""} at risk`
                      : "SLA Posture & Recommended Actions"}
                  </CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Consolidated breach alerts with remediation playbooks derived from rolling 30-day telemetry.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {atRisk.length === 0 ? (
                  <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      All {filtered.length} tenants in view meet every SLA target for their plan tier. Keep the current posture and re-check after the next incident review.
                    </span>
                  </div>
                ) : (
                  atRisk.map((r) => {
                    const miss = worstMiss(r);
                    if (!miss) return null;
                    const alsoMissed = r.breaches
                      .filter((k) => k !== miss.key)
                      .map((k) => SLAS[k].label);
                    return (
                      <div
                        key={r.id}
                        className="flex flex-col gap-2 rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs sm:flex-row sm:items-start"
                      >
                        <TrendingDown
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground">
                            {r.name}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({PLAN_LABEL[r.plan]} · {miss.gapText})
                            </span>
                          </p>
                          <p className="mt-0.5 text-muted-foreground">
                            {ADVICE[miss.key](
                              r.name,
                              SLAS[miss.key].format(r.values[miss.key]),
                              SLAS[miss.key].format(SLAS[miss.key].planTargets[r.plan]),
                            )}
                          </p>
                          {alsoMissed.length > 0 ? (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              Also missed: {alsoMissed.join(", ")}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => setSelectedTenantId(r.id)}
                          >
                            Scorecard
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => navigate("tenant-detail", { id: r.id })}
                          >
                            Tenant
                            <ArrowRight className="ms-1 h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* ══ Predictive Breach Projections ══ */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <CardTitle className="text-sm font-medium">
                    Predictive breach horizon ({PROJECTION_HORIZON} months)
                  </CardTitle>
                  <Badge variant="outline" className="ms-auto text-[10px] tabular-nums">
                    {uniqueProjectedTenantCount} unique tenant{uniqueProjectedTenantCount === 1 ? "" : "s"} · {projections.length} metric projection{projections.length === 1 ? "" : "s"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {projections.length === 0 ? (
                  <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      No compliant tenant in view is trending toward a breach inside {PROJECTION_HORIZON} months — every current trajectory stays within its plan-tier target.
                    </span>
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-muted-foreground">
                      {uniqueProjectedTenantCount} compliant tenant{uniqueProjectedTenantCount === 1 ? "" : "s"} ({projections.length} metric trajectory warning{projections.length === 1 ? "" : "s"}) are drifting toward their target.
                    </p>
                    {projections.map(({ row, key, months }) => {
                      const def = SLAS[key];
                      const target = def.planTargets[row.plan];
                      return (
                        <div
                          key={`${row.id}-${key}`}
                          className="flex flex-col gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs sm:flex-row sm:items-start"
                        >
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-foreground">
                              {row.name}{" "}
                              <span className="font-normal text-muted-foreground">
                                ({PLAN_LABEL[row.plan]})
                              </span>
                            </p>
                            <p className="text-muted-foreground">
                              {def.label} {def.format(row.values[key])} vs target {def.format(target)} — projected breach in ~{months} month{months === 1 ? "" : "s"} ({def.format(Math.abs(trendSlope(row, key)))}/month drift).
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 shrink-0 text-xs"
                            onClick={() => navigate("tenant-detail", { id: row.id })}
                          >
                            Tenant
                            <ArrowRight className="ms-1 h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                          </Button>
                        </div>
                      );
                    })}
                  </>
                )}
              </CardContent>
            </Card>

            {/* ══ Early-Warning Margin & Root Cause ══ */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <CardTitle className="text-sm font-medium">Early warning — inside the margin</CardTitle>
                    <div className="ms-auto flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">Margin</span>
                      <Select
                        value={String(warnSetting)}
                        onValueChange={(v) => updateFilters({ warn: Number(v) })}
                      >
                        <SelectTrigger className="h-8 w-28" aria-label="Early-warning margin">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {WARN_SETTINGS.map((label, i) => (
                            <SelectItem key={label} value={String(i)}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    Compliant tenants sitting within{" "}
                    {SLA_ORDER.map((k) => `${WARN_MARGINS[k][warnSetting]} ${WARN_UNIT_SHORT[k]}`).join(" · ")}.
                  </p>
                  {earlyWarnings.length === 0 ? (
                    <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>
                        No compliant tenant sits inside the {WARN_SETTINGS[warnSetting].toLowerCase()} margin.
                      </span>
                    </div>
                  ) : (
                    earlyWarnings.map(({ row, misses }) => (
                      <div
                        key={row.id}
                        className="flex items-start gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 p-3 text-xs"
                      >
                        <Clock
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground">
                            {row.name}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({PLAN_LABEL[row.plan]})
                            </span>
                          </p>
                          <p className="text-muted-foreground">
                            {misses
                              .map((m) => `${SLAS[m.key].label} ${SLAS[m.key].format(m.gap)} from target`)
                              .join(" · ")}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 shrink-0 text-xs"
                          onClick={() => setSelectedTenantId(row.id)}
                        >
                          Scorecard
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <CardTitle className="text-sm font-medium">Root-cause patterns</CardTitle>
                    <Badge variant="outline" className="ms-auto text-[10px] text-muted-foreground">
                      {rootCause.atRisk} tenant{rootCause.atRisk === 1 ? "" : "s"} at risk
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {rootCause.totalMisses === 0 ? (
                    <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>
                        No misses in view to analyze — every tenant meets every target for its plan tier.
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {SLA_ORDER.map((k) => {
                          const n = rootCause.missCounts[k];
                          const pct = Math.round((n / rootCause.totalMisses) * 100);
                          return (
                            <div key={k} className="flex items-center gap-3 text-xs">
                              <span className="w-28 shrink-0 text-muted-foreground">
                                {SLAS[k].label}
                              </span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className={cn(
                                    "h-full rounded-full",
                                    n > 0 ? "bg-rose-500 dark:bg-rose-400" : "bg-muted-foreground/30",
                                  )}
                                  style={{ width: `${n > 0 ? Math.max(4, pct) : 0}%` }}
                                />
                              </div>
                              <span className="w-16 shrink-0 text-end tabular-nums text-muted-foreground">
                                {n} · {pct}%
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <ul className="space-y-1.5 text-xs text-muted-foreground">
                        {rootCause.topKey ? (
                          <li>
                            <span className="font-medium text-foreground">
                              {SLAS[rootCause.topKey].label}
                            </span>{" "}
                            accounts for{" "}
                            {Math.round(
                              (rootCause.missCounts[rootCause.topKey] / rootCause.totalMisses) * 100,
                            )}
                            % of all {rootCause.totalMisses} misses.
                          </li>
                        ) : null}
                        {rootCause.worstTier ? (
                          <li>
                            <span className="font-medium text-foreground">
                              {PLAN_LABEL[rootCause.worstTier.plan]}
                            </span>{" "}
                            breaches most often ({rootCause.worstTier.atRisk} of {rootCause.worstTier.count} at risk, avg {rootCause.worstTier.avg.toFixed(1)} SLAs each).
                          </li>
                        ) : null}
                        {rootCause.pair ? (
                          <li>
                            When <span className="font-medium text-foreground">{SLAS[rootCause.pair.a].label}</span> slips,{" "}
                            <span className="font-medium text-foreground">{SLAS[rootCause.pair.b].label}</span> slips with it in{" "}
                            {Math.round((rootCause.pair.both / rootCause.pair.ofA) * 100)}% of cases ({rootCause.pair.both} of {rootCause.pair.ofA}).
                          </li>
                        ) : null}
                      </ul>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* ══ 12-Month Trends ══ */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-sm font-medium">Uptime — 12-month trend</CardTitle>
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      {activeUptimeTargetBadge}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <AreaSeries
                    data={uptimeTrend}
                    xKey="date"
                    yKey="value"
                    color="var(--chart-1)"
                    height={220}
                    formatValue={(v) => SLAS.uptime.format(v)}
                    label={`Portfolio uptime over 12 months, ending at ${SLAS.uptime.format(portfolioUptime)}; ${activeUptimeTargetBadge}.`}
                  />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Portfolio {SLAS.uptime.format(portfolioUptime)} today · tier targets{" "}
                    {tiersInView
                      .map((t) => `${PLAN_LABEL[t]} ${SLAS.uptime.format(SLAS.uptime.planTargets[t])}`)
                      .join(" · ")}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-sm font-medium">First response — 12-month trend</CardTitle>
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      lower is better
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <AreaSeries
                    data={firstResponseTrend}
                    xKey="date"
                    yKey="value"
                    color="var(--chart-2)"
                    height={220}
                    formatValue={(v) => SLAS.firstResponse.format(v)}
                    label={`Average support first response over 12 months, ending at ${SLAS.firstResponse.format(portfolioFirstResponse)}.`}
                  />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Portfolio {SLAS.firstResponse.format(portfolioFirstResponse)} today · tier targets{" "}
                    {tiersInView
                      .map(
                        (t) =>
                          `${PLAN_LABEL[t]} ${SLAS.firstResponse.format(SLAS.firstResponse.planTargets[t])}`,
                      )
                      .join(" · ")}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* ══ Tenant SLA Compliance Table ══ */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Tenant SLA compliance</CardTitle>
                <CardDescription className="text-xs">
                  Select a tenant row or click Scorecard to inspect live SLA credits and correlated incidents.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={columns}
                  data={filtered}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => setSelectedTenantId(r.id)}
                  searchableText={(r) => `${r.name} ${r.plan}`}
                  searchPlaceholder="Search tenants…"
                  pageSize={10}
                  emptyTitle="No tenants found"
                  emptyDescription="Adjust the plan tier or status filter."
                />
              </CardContent>
            </Card>

            {/* ══ Live Provider SLA Credit Ledger ══ */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-sm font-medium">
                      <CreditCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      Provider SLA Credit Ledger
                    </CardTitle>
                    <CardDescription className="mt-0.5 text-xs">
                      Derived live from high/critical provider incidents. Demo schedule:{" "}
                      {PLAN_TIERS.map((p) => `${PLAN_LABEL[p]} ${formatCurrency(SLA_CREDIT_RATES[p])}`).join(" · ")}.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                    <Badge variant="outline">
                      Pending {formatCurrency(totalPendingCreditsUsd)}
                    </Badge>
                    <Badge variant="outline">
                      Applied {formatCurrency(totalAppliedCreditsUsd)}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={creditColumns}
                  data={filteredCredits}
                  rowKey={(c) => c.id}
                  searchableText={(c) =>
                    `${c.tenantName} ${c.incidentId} ${c.incidentTitle} ${c.providerName} ${c.status}`
                  }
                  searchPlaceholder="Search credit ledger…"
                  pageSize={8}
                  emptyTitle="No qualifying SLA credits"
                  emptyDescription="High or critical provider incidents automatically accrue credits here."
                />
              </CardContent>
            </Card>
          </>
        )}
      </PageContent>

      {/* Tenant SLA Scorecard Sheet */}
      <Sheet
        open={selectedSla !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTenantId(null);
        }}
      >
        <SheetContent size="xl">
          {selectedSla ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedSla.name} — SLA Scorecard</SheetTitle>
                <SheetDescription>
                  {PLAN_LABEL[selectedSla.plan]} plan targets ·{" "}
                  {selectedSla.breaches.length === 0
                    ? "All SLAs compliant"
                    : `${selectedSla.breaches.length} SLA(s) missed`}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="space-y-2">
                  {SLA_ORDER.map((key) => {
                    const def = SLAS[key];
                    const val = selectedSla.values[key];
                    const target = def.planTargets[selectedSla.plan];
                    const ok = meets(val, target, def);
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between rounded-md border p-3"
                      >
                        <div>
                          <p className="font-medium text-foreground">{def.label}</p>
                          <p className="text-muted-foreground">Target {def.format(target)}</p>
                        </div>
                        <div className="text-end">
                          <p
                            className={cn(
                              "font-mono text-sm font-semibold tabular-nums",
                              ok
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400",
                            )}
                          >
                            {def.format(val)}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {ok ? "Met" : "Breached"}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Tenant Incidents */}
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-foreground">Correlated Incidents</p>
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {tenantIncidents.length}
                    </Badge>
                  </div>
                  {tenantIncidents.length === 0 ? (
                    <p className="text-muted-foreground">No recorded provider incidents affect this tenant.</p>
                  ) : (
                    tenantIncidents.map((inc) => (
                      <div
                        key={inc.id}
                        className="flex items-start justify-between gap-2 rounded-md border bg-muted/20 p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            <span className="font-mono text-[10px] text-muted-foreground">{inc.id}</span>{" "}
                            {inc.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Owner: {inc.owner} · {inc.started}
                          </p>
                        </div>
                        <StatusBadge
                          tone={
                            inc.severity === "critical" || inc.severity === "high"
                              ? "danger"
                              : inc.severity === "medium"
                                ? "warning"
                                : "success"
                          }
                        >
                          {inc.severity}
                        </StatusBadge>
                      </div>
                    ))
                  )}
                </div>

                {/* Live Tenant SLA Credits */}
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-foreground">Provider SLA Credits</p>
                    <span className="font-mono text-[11px] font-semibold tabular-nums">
                      {formatCurrency(tenantCredits.reduce((s, c) => s + c.amount, 0))}
                    </span>
                  </div>
                  {tenantCredits.length === 0 ? (
                    <p className="text-muted-foreground">
                      No qualifying high/critical incident credits accrued (tier rate:{" "}
                      {formatCurrency(SLA_CREDIT_RATES[selectedSla.plan])}).
                    </p>
                  ) : (
                    tenantCredits.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-col gap-2 rounded-md border bg-muted/20 p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {c.providerName} · {c.incidentId}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Base {formatCurrency(c.baseAmount)} · Effective {formatCurrency(c.amount)}
                            </p>
                          </div>
                          <StatusBadge tone={c.status === "applied" ? "success" : "warning"}>
                            {c.status}
                          </StatusBadge>
                        </div>
                        {canManageCredits ? (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => openAdjustDialog(c)}
                            >
                              Adjust Credit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={c.amount <= 0}
                              onClick={() => openInvoicePicker(c)}
                            >
                              Apply to Invoice
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedTenantId(null);
                    navigate("incident-center");
                  }}
                >
                  Open Incident Center
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                    Close
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const id = selectedSla.id;
                      setSelectedTenantId(null);
                      navigate("tenant-detail", { id });
                    }}
                  >
                    Open Tenant Profile
                    <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Adjust SLA Credit Dialog */}
      <Dialog
        open={adjustTarget !== null}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust SLA Credit</DialogTitle>
            <DialogDescription>
              {adjustTarget
                ? `${adjustTarget.tenantName} · ${adjustTarget.providerName} (${adjustTarget.incidentId})`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="sla-credit-amount">Credit amount (USD)</Label>
              <Input
                id="sla-credit-amount"
                type="number"
                min="0"
                step="10"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sla-credit-reason">Reason (required for audit trail)</Label>
              <Textarea
                id="sla-credit-reason"
                rows={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Explain why the plan-tier rate is being adjusted…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                !Number.isFinite(Number(adjustAmount)) ||
                Number(adjustAmount) < 0 ||
                adjustReason.trim().length < 4
              }
              onClick={handleSaveCreditAdjustment}
            >
              Save Adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invoice Picker Dialog (closes before opening SensitiveActionDialog) */}
      <Dialog
        open={invoicePickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setInvoicePickerTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select Invoice for SLA Credit</DialogTitle>
            <DialogDescription>
              {invoicePickerTarget
                ? `Apply ${formatCurrency(invoicePickerTarget.amount)} (${invoicePickerTarget.incidentId}) to ${invoicePickerTarget.tenantName}.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {candidateInvoicesForPicker.length === 0 ? (
            <p className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
              No active invoices with a positive subtotal were found for this tenant. Create an invoice from Platform Billing first.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              <Label htmlFor="sla-credit-invoice">Target invoice</Label>
              <Select value={selectedInvoiceId} onValueChange={setSelectedInvoiceId}>
                <SelectTrigger id="sla-credit-invoice" className="w-full">
                  <SelectValue placeholder="Choose invoice" />
                </SelectTrigger>
                <SelectContent>
                  {candidateInvoicesForPicker.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} — {formatCurrency(inv.total)} ({inv.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setInvoicePickerTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={candidateInvoicesForPicker.length === 0 || !selectedInvoiceId}
              onClick={handleProceedToApplyCredit}
            >
              Continue to 2FA
              <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sensitive Action 2FA Dialog for applying SLA credit to an invoice */}
      <SensitiveActionDialog
        open={pendingApply !== null}
        onOpenChange={(open) => {
          if (!open) setPendingApply(null);
        }}
        actionKey="billing.sla_credit_issued"
        title={
          pendingApply
            ? `Apply ${formatCurrency(pendingApply.credit.amount)} SLA credit to ${pendingApply.invoice.invoiceNumber}`
            : "Apply SLA credit"
        }
        consequence="Adds a negative SLA credit line item to the selected invoice and recalculates subtotal, tax, and total."
        tenantId={pendingApply?.credit.tenantId}
        requireReason
        beforeState={
          pendingApply
            ? {
                invoiceNumber: pendingApply.invoice.invoiceNumber,
                subtotal: pendingApply.invoice.subtotal,
                total: pendingApply.invoice.total,
              }
            : undefined
        }
        afterState={
          pendingApply
            ? {
                invoiceNumber: pendingApply.invoice.invoiceNumber,
                creditApplied: Math.min(pendingApply.credit.amount, pendingApply.invoice.subtotal),
                estimatedSubtotal: Math.max(
                  0,
                  pendingApply.invoice.subtotal - pendingApply.credit.amount,
                ),
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!pendingApply) return;
          const res = applyInvoiceSlaCredit(pendingApply.invoice.id, {
            amount: pendingApply.credit.amount,
            reason: `${pendingApply.credit.incidentId} (${pendingApply.credit.providerName}) — ${reason}`,
            actor: user.name,
          });
          toast({ title: res.title, description: res.description });
          setPendingApply(null);
        }}
      />
    </Page>
  );
}
