"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Pencil,
  Receipt,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hashStr } from "@/lib/platform/mock-data";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  acknowledgeSendAnomaly,
  clampTenantChannelOverage,
  updateSendBillingTier,
  useSendBillingStore,
  type SendBillingTier,
  type SendChannel,
} from "@/lib/platform/send-billing-store";
import { useTenants } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CHANNELS: SendChannel[] = ["email", "sms", "whatsapp", "push"];
const CHANNEL_LABEL: Record<SendChannel, string> = {
  email: "Email",
  sms: "SMS",
  whatsapp: "WhatsApp",
  push: "Push",
};

interface TenantUsage {
  id: string;
  tenant: string;
  tier: string;
  sends: Record<SendChannel, number>;
  baseline: Record<SendChannel, number>;
  providerCost: number;
  margin: number;
}

const SEED_BY_TENANT: Record<string, Omit<TenantUsage, "id" | "tenant" | "tier">> = {
  "tenant-alpha": {
    sends: { email: 482_000, sms: 12_400, whatsapp: 8_200, push: 190_000 },
    baseline: { email: 300_000, sms: 11_000, whatsapp: 7_400, push: 165_000 },
    providerCost: 412.4,
    margin: 28,
  },
  "tenant-beta": {
    sends: { email: 210_000, sms: 4_400, whatsapp: 1_200, push: 64_000 },
    baseline: { email: 205_000, sms: 4_600, whatsapp: 1_100, push: 60_000 },
    providerCost: 148.2,
    margin: 30,
  },
  "tenant-gamma": {
    sends: { email: 98_000, sms: 18_200, whatsapp: 3_100, push: 42_000 },
    baseline: { email: 96_000, sms: 6_000, whatsapp: 2_800, push: 38_000 },
    providerCost: 221.7,
    margin: 25,
  },
};

function buildTenantSendUsage(tenant: TenantContext): TenantUsage {
  const known = SEED_BY_TENANT[tenant.id];
  if (known) {
    return { id: tenant.id, tenant: tenant.name, tier: tenant.plan, ...known };
  }
  const h = hashStr(tenant.id);
  const scale =
    tenant.plan === "enterprise"
      ? 4
      : tenant.plan === "scale"
        ? 2.2
        : tenant.plan === "growth"
          ? 1.2
          : 0.5;
  const email = Math.round((35_000 + (h % 80_000)) * scale);
  const sms = Math.round((900 + (h % 3_200)) * scale);
  const whatsapp = Math.round((200 + (h % 900)) * scale);
  const push = Math.round((12_000 + (h % 35_000)) * scale);
  return {
    id: tenant.id,
    tenant: tenant.name,
    tier: tenant.plan,
    sends: { email, sms, whatsapp, push },
    baseline: {
      email: Math.round(email * 0.94),
      sms: Math.round(sms * 0.96),
      whatsapp: Math.round(whatsapp * 0.95),
      push: Math.round(push * 0.93),
    },
    providerCost:
      Math.round((email * 0.00045 + sms * 0.011 + whatsapp * 0.014 + push * 0.00018) * 10) / 10,
    margin: 28 + (h % 7),
  };
}

interface Line {
  id: string;
  tenantId: string;
  tenant: string;
  tier: string;
  channel: SendChannel;
  rawUnits: number;
  billableUnits: number;
  included: number;
  overageUnits: number;
  isClamped: boolean;
  ratePerUnit: number;
  ratePer1k: number;
  overageFee: number;
}

interface Anomaly {
  key: string;
  tenantId: string;
  tenant: string;
  channel: SendChannel;
  kind: "spike" | "drop";
  deltaPct: number;
  ackedAt?: string;
}

function tierLabel(plan: string): string {
  return plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : "Plan";
}

function usd(n: number): string {
  return formatCurrency(n);
}

export function SendBillingPage() {
  const { user, navigate } = usePlatform();
  const liveTenants = useTenants();
  const { tiers, clamps, ackedAnomalies } = useSendBillingStore();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly &&
    can(
      ["*", "platform.developer.manage", "platform.billing.manage", "platform.billing.*"],
      user,
    );

  const [editingTier, setEditingTier] = useState<SendBillingTier | null>(null);
  const [pendingTierSave, setPendingTierSave] = useState<{
    next: SendBillingTier;
    prev: SendBillingTier;
  } | null>(null);
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [clampConfirm, setClampConfirm] = useState<Line | null>(null);
  const [ackConfirm, setAckConfirm] = useState<Anomaly | null>(null);

  const rows = useMemo<TenantUsage[]>(
    () => liveTenants.filter((t) => t.id !== "platform").map(buildTenantSendUsage),
    [liveTenants],
  );

  const lines = useMemo<Line[]>(() => {
    const out: Line[] = [];
    for (const r of rows) {
      const tier = tiers.find((t) => t.plan === r.tier || t.id === r.tier) ?? tiers[0];
      if (!tier) continue;
      for (const ch of CHANNELS) {
        const rawUnits = r.sends[ch];
        const key = `${r.id}:${ch}`;
        const clampedMax = clamps[key];
        const isClamped = clampedMax !== undefined;
        const billableUnits = isClamped ? Math.min(rawUnits, clampedMax) : rawUnits;
        const included = tier.included[ch] ?? 0;
        const overageUnits = Math.max(0, billableUnits - included);
        const ratePerUnit = tier.overageRate[ch] ?? 0;
        // Support legacy per-1k values seamlessly if present (> 0.5)
        const normalizedPerUnit = ratePerUnit > 0.5 ? ratePerUnit / 1000 : ratePerUnit;
        const overageFee = Math.round(overageUnits * normalizedPerUnit * 100) / 100;
        out.push({
          id: key,
          tenantId: r.id,
          tenant: r.tenant,
          tier: tier.plan,
          channel: ch,
          rawUnits,
          billableUnits,
          included,
          overageUnits,
          isClamped,
          ratePerUnit: normalizedPerUnit,
          ratePer1k: normalizedPerUnit * 1000,
          overageFee,
        });
      }
    }
    return out;
  }, [rows, tiers, clamps]);

  const anomalies = useMemo<Anomaly[]>(() => {
    const out: Anomaly[] = [];
    for (const r of rows) {
      for (const ch of CHANNELS) {
        const base = r.baseline[ch];
        const cur = r.sends[ch];
        if (!base) continue;
        const key = `${r.id}:${ch}`;
        const ackedAt = ackedAnomalies[key];
        if (ackedAt) continue;
        const ratio = cur / base;
        const deltaPct = Math.round((ratio - 1) * 100);
        if (ratio >= 1.5) {
          out.push({ key, tenantId: r.id, tenant: r.tenant, channel: ch, kind: "spike", deltaPct });
        } else if (ratio <= 0.5) {
          out.push({ key, tenantId: r.id, tenant: r.tenant, channel: ch, kind: "drop", deltaPct });
        }
      }
    }
    return out;
  }, [rows, ackedAnomalies]);

  const selectedTenant = useMemo(
    () => (selectedTenantId ? rows.find((r) => r.id === selectedTenantId) ?? null : null),
    [rows, selectedTenantId],
  );

  const overageByTenant = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      if (l.overageFee > 0) map.set(l.tenantId, (map.get(l.tenantId) ?? 0) + l.overageFee);
    }
    return map;
  }, [lines]);

  const totalOverage = lines.reduce((s, l) => s + l.overageFee, 0);
  const totalCost = rows.reduce((s, r) => s + r.providerCost, 0);
  const totalBillable =
    rows.reduce((s, r) => s + r.providerCost * (1 + r.margin / 100), 0) + totalOverage;
  const avgMargin = rows.length
    ? Math.round((rows.reduce((s, r) => s + r.margin, 0) / rows.length) * 10) / 10
    : 0;

  const handleSaveTierForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTier) return;
    const prev = tiers.find((t) => t.id === editingTier.id);
    if (!prev) return;
    const next = editingTier;
    setEditingTier(null);
    setPendingTierSave({ next, prev });
  };

  const exportOverage = () => {
    exportToCsv(
      lines,
      [
        { key: "tenant", header: "Tenant", value: (l) => l.tenant },
        { key: "tier", header: "Plan Tier", value: (l) => l.tier },
        { key: "channel", header: "Channel", value: (l) => l.channel },
        { key: "rawUnits", header: "Sent Units", value: (l) => l.rawUnits },
        { key: "billableUnits", header: "Billable Units", value: (l) => l.billableUnits },
        { key: "included", header: "Included Quota", value: (l) => l.included },
        { key: "overageUnits", header: "Overage Units", value: (l) => l.overageUnits },
        { key: "ratePer1k", header: "Rate ($/1k)", value: (l) => l.ratePer1k.toFixed(2) },
        { key: "overageFee", header: "Overage Fee (USD)", value: (l) => l.overageFee.toFixed(2) },
        { key: "clamped", header: "Clamped", value: (l) => (l.isClamped ? "yes" : "no") },
      ],
      `send-overage-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (lines.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "billing.overage_export",
      target: "send-billing",
      severity: "info",
      detail: `Exported ${lines.length} invoice lines (overage ${usd(totalOverage)}) to platform billing.`,
    });
  };

  const tenantCols: Column<TenantUsage>[] = useMemo(
    () => [
      {
        key: "tenant",
        header: "Tenant",
        sortValue: (r) => r.tenant,
        cell: (r) => (
          <button
            type="button"
            className="text-start font-medium text-foreground hover:text-primary hover:underline"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: r.id });
            }}
          >
            {r.tenant}
          </button>
        ),
      },
      {
        key: "tier",
        header: "Plan Tier",
        sortValue: (r) => r.tier,
        cell: (r) => <StatusBadge tone="info">{tierLabel(r.tier)}</StatusBadge>,
      },
      ...CHANNELS.map(
        (ch): Column<TenantUsage> => ({
          key: ch,
          header: CHANNEL_LABEL[ch],
          numeric: true,
          sortValue: (r) => r.sends[ch],
          cell: (r) => (
            <span className="font-mono text-xs tabular-nums">{r.sends[ch].toLocaleString()}</span>
          ),
        }),
      ),
      {
        key: "cost",
        header: "Provider Cost",
        numeric: true,
        sortValue: (r) => r.providerCost,
        cell: (r) => <span className="font-mono tabular-nums">{usd(r.providerCost)}</span>,
      },
      {
        key: "margin",
        header: "Margin",
        numeric: true,
        sortValue: (r) => r.margin,
        cell: (r) => <span className="font-mono tabular-nums">{r.margin}%</span>,
      },
      {
        key: "billable",
        header: "Billable",
        numeric: true,
        sortValue: (r) => r.providerCost * (1 + r.margin / 100) + (overageByTenant.get(r.id) ?? 0),
        cell: (r) => {
          const overage = overageByTenant.get(r.id) ?? 0;
          return (
            <div className="text-end">
              <span className="font-mono font-medium tabular-nums">
                {usd(r.providerCost * (1 + r.margin / 100) + overage)}
              </span>
              {overage > 0 ? (
                <span className="block text-[10px] font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                  +{usd(overage)} overage
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        key: "anomaly",
        header: "Anomaly",
        sortValue: (r) => {
          const mine = anomalies.filter((a) => a.tenantId === r.id);
          return mine.length ? Math.max(...mine.map((a) => Math.abs(a.deltaPct))) : -1;
        },
        cell: (r) => {
          const mine = anomalies.filter((a) => a.tenantId === r.id);
          if (!mine.length) return <span className="text-muted-foreground">—</span>;
          const worst = [...mine].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct))[0];
          return (
            <StatusBadge tone={worst.kind === "spike" ? "warning" : "danger"}>
              {worst.kind} {worst.deltaPct > 0 ? "+" : ""}
              {worst.deltaPct}%
            </StatusBadge>
          );
        },
      },
    ],
    [anomalies, overageByTenant, navigate],
  );

  const lineCols: Column<Line>[] = useMemo(
    () => [
      {
        key: "tenant",
        header: "Tenant",
        sortValue: (l) => l.tenant,
        cell: (l) => <span className="font-medium text-foreground">{l.tenant}</span>,
      },
      {
        key: "channel",
        header: "Channel",
        sortValue: (l) => l.channel,
        cell: (l) => CHANNEL_LABEL[l.channel],
      },
      {
        key: "billableUnits",
        header: "Billable Units",
        numeric: true,
        sortValue: (l) => l.billableUnits,
        cell: (l) => (
          <div className="text-end font-mono tabular-nums">
            <span>{l.billableUnits.toLocaleString()}</span>
            {l.isClamped ? (
              <span className="block text-[10px] text-muted-foreground">
                raw {l.rawUnits.toLocaleString()} (clamped)
              </span>
            ) : null}
          </div>
        ),
      },
      {
        key: "included",
        header: "Included",
        numeric: true,
        sortValue: (l) => l.included,
        cell: (l) => <span className="font-mono tabular-nums">{l.included.toLocaleString()}</span>,
      },
      {
        key: "overageUnits",
        header: "Overage",
        numeric: true,
        sortValue: (l) => l.overageUnits,
        cell: (l) =>
          l.overageUnits > 0 ? (
            <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {l.overageUnits.toLocaleString()}
            </span>
          ) : (
            <span className="font-mono tabular-nums text-muted-foreground">0</span>
          ),
      },
      {
        key: "ratePer1k",
        header: "$/1k",
        numeric: true,
        sortValue: (l) => l.ratePer1k,
        cell: (l) => <span className="font-mono tabular-nums">${l.ratePer1k.toFixed(2)}</span>,
      },
      {
        key: "overageFee",
        header: "Overage Fee",
        numeric: true,
        sortValue: (l) => l.overageFee,
        cell: (l) =>
          l.overageFee > 0 ? (
            <span className="font-mono font-medium tabular-nums">{usd(l.overageFee)}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (l) => (
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs whitespace-nowrap"
              disabled={!canManage || l.overageUnits === 0}
              onClick={() => setClampConfirm(l)}
            >
              {l.isClamped && l.overageUnits === 0 ? "Clamped" : "Clamp"}
            </Button>
          </div>
        ),
      },
    ],
    [canManage],
  );

  const anomalyCols: Column<Anomaly>[] = useMemo(
    () => [
      {
        key: "tenant",
        header: "Tenant",
        sortValue: (a) => a.tenant,
        cell: (a) => <span className="font-medium text-foreground">{a.tenant}</span>,
      },
      {
        key: "channel",
        header: "Channel",
        sortValue: (a) => a.channel,
        cell: (a) => CHANNEL_LABEL[a.channel],
      },
      {
        key: "kind",
        header: "Flag",
        sortValue: (a) => a.kind,
        cell: (a) => (
          <StatusBadge tone={a.kind === "spike" ? "warning" : "danger"}>{a.kind}</StatusBadge>
        ),
      },
      {
        key: "deltaPct",
        header: "vs Baseline",
        numeric: true,
        sortValue: (a) => Math.abs(a.deltaPct),
        cell: (a) => (
          <span className="font-mono tabular-nums">
            {a.deltaPct > 0 ? "+" : ""}
            {a.deltaPct}%
          </span>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (a) => (
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs whitespace-nowrap"
              disabled={!canManage}
              onClick={() => setAckConfirm(a)}
            >
              Acknowledge
            </Button>
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  anomalies.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    anomalies.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {anomalies.length > 0
                  ? `${anomalies.length} active send-volume anomaly flag(s)`
                  : "All messaging channels within baseline"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Send-Based Usage Billing &amp; Metering
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Metered email, SMS, WhatsApp, and push sends rolled into billable overage lines with persisted clamps, rate-card edits, and baseline anomaly flags.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={exportOverage}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Overage CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("tenant-api-usage")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" />
              API Usage
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("platform-billing")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Platform Billing
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column Executive KPI Strip */}
        <section
          aria-label="Send billing metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Billable (Month)</span>
              <Receipt className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {usd(totalBillable)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Avg margin {avgMargin}%</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Provider Cost</span>
              <CreditCard className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {usd(totalCost)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {rows.length} active tenant(s)
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Overage Billed</span>
              <FileSpreadsheet
                className={cn(
                  "h-4 w-4 shrink-0",
                  totalOverage > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {usd(totalOverage)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {Object.keys(clamps).length} persisted clamp(s) applied
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Anomaly Flags</span>
              <TriangleAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  anomalies.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {anomalies.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {Object.keys(ackedAnomalies).length} rebaselined
            </p>
          </div>
        </section>

        <Tabs defaultValue="tenants" className="min-w-0">
          <div className="overflow-x-auto pb-1">
            <TabsList className="h-auto w-fit flex-wrap justify-start gap-1">
              <TabsTrigger value="tenants" className="text-xs">
                Per-Tenant Rollup
              </TabsTrigger>
              <TabsTrigger value="lines" className="text-xs">
                Invoice Lines ({lines.length})
              </TabsTrigger>
              <TabsTrigger value="tiers" className="text-xs">
                Plan-Tier Thresholds
              </TabsTrigger>
              <TabsTrigger value="anomalies" className="text-xs">
                Anomaly Flags ({anomalies.length})
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="tenants" className="mt-3 space-y-3">
            <Card className="border-border/80">
              <CardContent className="p-0">
                <DataTable
                  columns={tenantCols}
                  data={rows}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => setSelectedTenantId(r.id)}
                  pageSize={10}
                  searchableText={(r) => `${r.tenant} ${r.tier}`}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="lines" className="mt-3 space-y-3">
            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Invoice-Line Rollup by Channel</CardTitle>
                <CardDescription>
                  Included quota units are free; units above threshold bill at $/1k. Clamping waives overage and persists across reloads.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <DataTable
                  columns={lineCols}
                  data={lines}
                  rowKey={(l) => l.id}
                  onRowClick={(l) => setSelectedTenantId(l.tenantId)}
                  pageSize={12}
                  searchableText={(l) => `${l.tenant} ${l.channel} ${l.tier}`}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="tiers" className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {tiers.map((t) => (
                <Card key={t.id} className="border-border/80">
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{tierLabel(t.plan)}</p>
                      <div className="flex items-center gap-1">
                        <StatusBadge tone="info">{usd(t.monthlyFee)}/mo</StatusBadge>
                        {canManage ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            aria-label={`Edit ${tierLabel(t.plan)} rate card`}
                            onClick={() => setEditingTier(structuredClone(t))}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead>
                          <tr className="text-start text-[10px] text-muted-foreground">
                            <th className="py-1 text-start font-medium">Channel</th>
                            <th className="py-1 text-end font-medium">Included</th>
                            <th className="py-1 text-end font-medium">$/1k over</th>
                          </tr>
                        </thead>
                        <tbody>
                          {CHANNELS.map((ch) => {
                            const rawRate = t.overageRate[ch] ?? 0;
                            const per1k = rawRate > 0.5 ? rawRate : rawRate * 1000;
                            return (
                              <tr key={ch} className="border-t border-border/60">
                                <td className="py-1.5">{CHANNEL_LABEL[ch]}</td>
                                <td className="py-1.5 text-end font-mono tabular-nums">
                                  {(t.included[ch] ?? 0).toLocaleString()}
                                </td>
                                <td className="py-1.5 text-end font-mono tabular-nums">
                                  ${per1k.toFixed(2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Margin target: {t.marginPct}% · Overage = (billable − included) ÷ 1000 × rate.
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="anomalies" className="mt-3 space-y-3">
            {anomalies.length === 0 ? (
              <Card className="border-border/80">
                <CardContent className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
                  <FileSpreadsheet className="h-4 w-4" />
                  No messaging channels deviate ±50% from trailing 3-month baseline.
                </CardContent>
              </Card>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-600/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:border-amber-400/30 dark:text-amber-300">
                  <div className="flex items-start gap-2">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {anomalies.length} active send-volume anomaly flag(s). Spikes may signal runaway automation or leaked API keys.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate("tenant-api-usage")}
                  >
                    Inspect API Usage
                  </Button>
                </div>
                <Card className="border-border/80">
                  <CardContent className="p-0">
                    <DataTable
                      columns={anomalyCols}
                      data={anomalies}
                      rowKey={(a) => a.key}
                      onRowClick={(a) => setSelectedTenantId(a.tenantId)}
                      pageSize={10}
                      searchableText={(a) => `${a.tenant} ${a.channel} ${a.kind}`}
                    />
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>
        </Tabs>

        <p className="text-[11px] text-muted-foreground">
          Reconciles into{" "}
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => navigate("platform-billing")}
          >
            Platform Billing &amp; Invoices
          </button>{" "}
          and{" "}
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => navigate("tenant-api-usage")}
          >
            Tenant API Usage
          </button>
          .
        </p>
      </PageContent>

      {/* Edit Rate Card Dialog */}
      <Dialog open={editingTier !== null} onOpenChange={(o) => !o && setEditingTier(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          {editingTier ? (
            <form onSubmit={handleSaveTierForm}>
              <DialogHeader>
                <DialogTitle>Edit Rate Card — {tierLabel(editingTier.plan)}</DialogTitle>
                <DialogDescription>
                  Update monthly fee, margin target, included quotas, and per-1k overage rates. Requires 2FA confirmation.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="tier-fee">Monthly Fee ($)</Label>
                    <Input
                      id="tier-fee"
                      type="number"
                      min={0}
                      value={editingTier.monthlyFee}
                      onChange={(e) =>
                        setEditingTier({
                          ...editingTier,
                          monthlyFee: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="tier-margin">Margin Target (%)</Label>
                    <Input
                      id="tier-margin"
                      type="number"
                      min={0}
                      max={100}
                      value={editingTier.marginPct}
                      onChange={(e) =>
                        setEditingTier({
                          ...editingTier,
                          marginPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>
                {CHANNELS.map((ch) => {
                  const rawRate = editingTier.overageRate[ch] ?? 0;
                  const per1k = rawRate > 0.5 ? rawRate : Number((rawRate * 1000).toFixed(4));
                  return (
                    <div key={ch} className="grid grid-cols-2 gap-3 rounded-md border p-3">
                      <div className="space-y-1">
                        <Label htmlFor={`tier-inc-${ch}`}>{CHANNEL_LABEL[ch]} Included</Label>
                        <Input
                          id={`tier-inc-${ch}`}
                          type="number"
                          min={0}
                          value={editingTier.included[ch] ?? 0}
                          onChange={(e) =>
                            setEditingTier({
                              ...editingTier,
                              included: {
                                ...editingTier.included,
                                [ch]: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="font-mono tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`tier-rate-${ch}`}>{CHANNEL_LABEL[ch]} $/1k over</Label>
                        <Input
                          id={`tier-rate-${ch}`}
                          type="number"
                          min={0}
                          step="0.05"
                          value={per1k}
                          onChange={(e) =>
                            setEditingTier({
                              ...editingTier,
                              overageRate: {
                                ...editingTier.overageRate,
                                [ch]: Math.max(0, Number(e.target.value) || 0) / 1000,
                              },
                            })
                          }
                          className="font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingTier(null)}>
                  Cancel
                </Button>
                <Button type="submit">Verify 2FA &amp; Save</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Sensitive Action for Rate Card Save */}
      <SensitiveActionDialog
        open={pendingTierSave !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTierSave(null);
        }}
        actionKey="send_billing.tier_update"
        title={
          pendingTierSave
            ? `Update ${tierLabel(pendingTierSave.next.plan)} Rate Card`
            : "Update Rate Card"
        }
        consequence="Recalculates billable overage projections across every tenant on this plan tier immediately."
        requireReason
        beforeState={
          pendingTierSave
            ? {
                monthlyFee: pendingTierSave.prev.monthlyFee,
                marginPct: pendingTierSave.prev.marginPct,
                includedEmail: pendingTierSave.prev.included.email,
              }
            : undefined
        }
        afterState={
          pendingTierSave
            ? {
                monthlyFee: pendingTierSave.next.monthlyFee,
                marginPct: pendingTierSave.next.marginPct,
                includedEmail: pendingTierSave.next.included.email,
              }
            : undefined
        }
        onExecute={() => {
          if (!pendingTierSave) return;
          updateSendBillingTier(pendingTierSave.next, user.name);
          toast({
            title: `${tierLabel(pendingTierSave.next.plan)} rate card saved`,
            description: "Overage projections recalculated across tenants.",
          });
        }}
      />

      {/* Sensitive Action for Overage Clamp */}
      <SensitiveActionDialog
        open={clampConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setClampConfirm(null);
        }}
        actionKey="send_billing.overage_clamp"
        title={
          clampConfirm
            ? `Clamp ${clampConfirm.tenant} ${CHANNEL_LABEL[clampConfirm.channel]} Overage`
            : "Clamp Overage"
        }
        consequence={
          clampConfirm
            ? `Caps billable ${CHANNEL_LABEL[clampConfirm.channel]} units from ${clampConfirm.billableUnits.toLocaleString()} down to ${clampConfirm.included.toLocaleString()}, waiving ${usd(clampConfirm.overageFee)}.`
            : "Waives tenant overage charges."
        }
        tenantId={clampConfirm?.tenantId}
        requireReason
        beforeState={
          clampConfirm
            ? {
                billableUnits: clampConfirm.billableUnits,
                overageFeeUsd: clampConfirm.overageFee,
              }
            : undefined
        }
        afterState={
          clampConfirm
            ? {
                billableUnits: clampConfirm.included,
                overageFeeUsd: 0,
              }
            : undefined
        }
        onExecute={() => {
          if (!clampConfirm) return;
          clampTenantChannelOverage(
            clampConfirm.tenantId,
            clampConfirm.tenant,
            clampConfirm.channel,
            clampConfirm.included,
            clampConfirm.overageFee,
            user.name,
          );
          toast({
            title: "Clamped to included quota",
            description: `${clampConfirm.tenant} ${CHANNEL_LABEL[clampConfirm.channel]} overage (${usd(clampConfirm.overageFee)}) waived.`,
          });
        }}
      />

      {/* Acknowledge Anomaly Confirmation */}
      <AlertDialog open={ackConfirm !== null} onOpenChange={(o) => !o && setAckConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Rebaseline {ackConfirm?.tenant}{" "}
              {ackConfirm ? CHANNEL_LABEL[ackConfirm.channel] : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {ackConfirm
                ? `Acknowledges the ${ackConfirm.kind} (${ackConfirm.deltaPct > 0 ? "+" : ""}${ackConfirm.deltaPct}%) and clears this anomaly flag from active alerts.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!ackConfirm) return;
                acknowledgeSendAnomaly(
                  ackConfirm.tenantId,
                  ackConfirm.tenant,
                  ackConfirm.channel,
                  user.name,
                );
                toast({
                  title: "Anomaly acknowledged",
                  description: `${ackConfirm.tenant} ${CHANNEL_LABEL[ackConfirm.channel]} rebaselined.`,
                });
                setAckConfirm(null);
              }}
            >
              Acknowledge &amp; Reset Baseline
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reactive Tenant Rollup Sheet */}
      <Sheet
        open={selectedTenant !== null}
        onOpenChange={(o) => {
          if (!o) setSelectedTenantId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedTenant ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedTenant.tenant}</SheetTitle>
                <SheetDescription>
                  Tier: {tierLabel(selectedTenant.tier)} · Margin {selectedTenant.margin}%
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border bg-muted/40 p-3">
                    <p className="text-xs text-muted-foreground">Provider Cost</p>
                    <p className="font-mono font-bold tabular-nums">
                      {usd(selectedTenant.providerCost)}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/40 p-3">
                    <p className="text-xs text-muted-foreground">Total Overage</p>
                    <p className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {usd(overageByTenant.get(selectedTenant.id) ?? 0)}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Channel Breakdown
                  </p>
                  {lines
                    .filter((l) => l.tenantId === selectedTenant.id)
                    .map((l) => (
                      <div key={l.id} className="space-y-1 rounded-lg border p-3 text-xs">
                        <div className="flex items-center justify-between font-medium">
                          <span>{CHANNEL_LABEL[l.channel]}</span>
                          <span
                            className={cn(
                              "font-mono tabular-nums",
                              l.overageFee > 0
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-muted-foreground",
                            )}
                          >
                            {l.overageFee > 0
                              ? `+${usd(l.overageFee)} overage`
                              : l.isClamped
                                ? "Clamped to quota"
                                : "Within quota"}
                          </span>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 text-muted-foreground tabular-nums">
                          <span>Billable: {l.billableUnits.toLocaleString()}</span>
                          <span>Included: {l.included.toLocaleString()}</span>
                          <span>
                            Baseline: {selectedTenant.baseline[l.channel].toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedTenantId(null);
                      navigate("tenant-api-usage");
                    }}
                  >
                    <Activity className="me-1.5 h-3.5 w-3.5" /> API Usage
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const id = selectedTenant.id;
                      setSelectedTenantId(null);
                      navigate("tenant-detail", { id });
                    }}
                  >
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" /> View Tenant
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
