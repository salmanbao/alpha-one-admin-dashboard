"use client";

/**
 * Tenant Marketing Usage — Terra Operations Control Plane.
 *
 * Backed by `marketing-usage-store` with real tenant IDs from `tenant-store`.
 * Quota adjustments route through `SensitiveActionDialog` with `twoOperator`
 * and `actionKey: "marketing.quota.adjust"`, passing the exact payload shape
 * `{ effectiveDate, limits, justification }` expected by `applyMarketingApproval`.
 * Throttle/restore actions route through `SensitiveActionDialog` calling
 * `setMarketingThrottle` directly after 2FA step-up. Zero nested Sheet+Dialog.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useMarketingUsage, setMarketingThrottle, type TenantMarketingUsage } from "@/lib/platform/marketing-usage-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Download,
  Settings2,
  Users,
  Send,
  DollarSign,
  AlertTriangle,
  Mail,
  MessageSquare,
  Bell,
  MessagesSquare,
  Eye,
  SlidersHorizontal,
  Ban,
  ShieldCheck,
  Lock,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

type ChannelKey = "email" | "sms" | "whatsapp" | "push";

const channelMeta: Record<ChannelKey, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  email: { label: "Email", icon: Mail },
  sms: { label: "SMS", icon: MessageSquare },
  whatsapp: { label: "WhatsApp", icon: MessagesSquare },
  push: { label: "Push", icon: Bell },
};

const ALL_CHANNELS: ChannelKey[] = ["email", "sms", "whatsapp", "push"];

function safePct(used: number, cap: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(cap) || cap <= 0) return 0;
  return Math.round((used / cap) * 100);
}

function statusTone(status: TenantMarketingUsage["status"]): "success" | "warning" | "danger" {
  return status === "throttled" ? "danger" : status === "near_limit" ? "warning" : "success";
}

function statusLabel(status: TenantMarketingUsage["status"]): string {
  return status === "throttled" ? "throttled" : status === "near_limit" ? "near limit" : "healthy";
}

function QuotaBar({ used, cap }: { used: number; cap: number }) {
  const pct = Math.min(100, safePct(used, cap));
  const tone = pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="min-w-[120px]">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className={cn("font-semibold tabular-nums", pct >= 90 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
          {pct}%
        </span>
        <span className="tabular-nums text-muted-foreground">
          {used.toLocaleString()} / {cap.toLocaleString()}
        </span>
      </div>
      <div
        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Quota consumed"
      >
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface PendingQuotaAdjust {
  row: TenantMarketingUsage;
  effectiveDate: string;
  limits: Record<ChannelKey, number>;
  justification: string;
}

interface PendingThrottle {
  row: TenantMarketingUsage;
  throttled: boolean;
}

export function MarketingPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "Console operator";

  const usageRows = useMarketingUsage();
  const tenants = useTenants();

  const [statusFilter, setStatusFilter] = useState<"all" | TenantMarketingUsage["status"]>("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);

  // Quota adjustment input dialog (closes Sheet first — never nested)
  const [quotaFormTarget, setQuotaFormTarget] = useState<TenantMarketingUsage | null>(null);
  const [formEmailCap, setFormEmailCap] = useState("");
  const [formSmsCap, setFormSmsCap] = useState("");
  const [formWhatsappCap, setFormWhatsappCap] = useState("");
  const [formPushCap, setFormPushCap] = useState("");
  const [formEffectiveDate, setFormEffectiveDate] = useState("");
  const [formJustification, setFormJustification] = useState("");

  // SensitiveActionDialog targets (mutually exclusive with Sheet and Dialog)
  const [pendingAdjust, setPendingAdjust] = useState<PendingQuotaAdjust | null>(null);
  const [pendingThrottle, setPendingThrottle] = useState<PendingThrottle | null>(null);

  const detailRow = useMemo(
    () => (detailId ? usageRows.find((r) => r.tenantId === detailId) ?? null : null),
    [detailId, usageRows],
  );

  const detailTenant = useMemo(
    () => (detailRow ? tenants.find((t) => t.id === detailRow.tenantId) ?? null : null),
    [detailRow, tenants],
  );

  const filtered = useMemo(
    () => usageRows.filter((r) => statusFilter === "all" || r.status === statusFilter),
    [usageRows, statusFilter],
  );

  const kpis = useMemo(() => {
    const active = usageRows.length;
    const totalSent = usageRows.reduce(
      (s, r) => s + r.emailSent + r.smsSent + r.whatsappSent + r.pushSent,
      0,
    );
    const totalSpend = usageRows.reduce((s, r) => s + r.monthlySpendUsd, 0);
    const attention = usageRows.filter((r) => r.status !== "healthy").length;
    const throttled = usageRows.filter((r) => r.status === "throttled").length;
    return { active, totalSent, totalSpend, attention, throttled };
  }, [usageRows]);

  const openQuotaForm = (row: TenantMarketingUsage) => {
    if (isReadOnly) return;
    setDetailId(null);
    setQuotaFormTarget(row);
    setFormEmailCap(String(row.emailCap));
    setFormSmsCap(String(row.smsCap));
    setFormWhatsappCap(String(row.whatsappCap));
    setFormPushCap(String(row.pushCap));
    setFormEffectiveDate(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
    setFormJustification("");
  };

  const handleQuotaFormContinue = () => {
    if (!quotaFormTarget) return;
    const justification = formJustification.trim();
    if (!formEffectiveDate || justification.length < 10) {
      toast({
        title: "Missing details",
        description: "Provide an effective date and at least 10 characters of justification.",
        variant: "destructive",
      });
      return;
    }
    const limits: Record<ChannelKey, number> = {
      email: Math.max(0, Math.round(Number(formEmailCap) || 0)),
      sms: Math.max(0, Math.round(Number(formSmsCap) || 0)),
      whatsapp: Math.max(0, Math.round(Number(formWhatsappCap) || 0)),
      push: Math.max(0, Math.round(Number(formPushCap) || 0)),
    };
    const row = quotaFormTarget;
    setQuotaFormTarget(null);
    setPendingAdjust({
      row,
      effectiveDate: formEffectiveDate,
      limits,
      justification,
    });
  };

  const openThrottleDialog = (row: TenantMarketingUsage, throttled: boolean) => {
    if (isReadOnly) return;
    setDetailId(null);
    setPendingThrottle({ row, throttled });
  };

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "tenantName", header: "Tenant", value: (r) => r.tenantName },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "emailSent", header: "Email Sent", value: (r) => r.emailSent },
        { key: "emailCap", header: "Email Cap", value: (r) => r.emailCap },
        { key: "smsSent", header: "SMS Sent", value: (r) => r.smsSent },
        { key: "smsCap", header: "SMS Cap", value: (r) => r.smsCap },
        { key: "whatsappSent", header: "WhatsApp Sent", value: (r) => r.whatsappSent },
        { key: "whatsappCap", header: "WhatsApp Cap", value: (r) => r.whatsappCap },
        { key: "pushSent", header: "Push Sent", value: (r) => r.pushSent },
        { key: "pushCap", header: "Push Cap", value: (r) => r.pushCap },
        { key: "monthlySpendUsd", header: "Monthly Spend (USD)", value: (r) => r.monthlySpendUsd },
        { key: "status", header: "Status", value: (r) => r.status },
      ],
      `tenant-marketing-usage-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<TenantMarketingUsage>[] = [
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (r) => r.tenantName,
      cell: (r) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{r.tenantName}</span>
            <Badge variant="secondary" className="text-[10px] capitalize">
              {r.plan}
            </Badge>
          </div>
          <span className="mt-0.5 block font-mono text-[10px] text-muted-foreground">
            {r.tenantId}
          </span>
        </div>
      ),
    },
    {
      key: "email",
      header: "Email Usage",
      sortValue: (r) => safePct(r.emailSent, r.emailCap),
      cell: (r) => <QuotaBar used={r.emailSent} cap={r.emailCap} />,
    },
    {
      key: "sms",
      header: "SMS Usage",
      sortValue: (r) => safePct(r.smsSent, r.smsCap),
      cell: (r) => <QuotaBar used={r.smsSent} cap={r.smsCap} />,
    },
    {
      key: "monthlySpendUsd",
      header: "Spend (30d)",
      numeric: true,
      sortValue: (r) => r.monthlySpendUsd,
      cell: (r) => (
        <span className="text-xs font-medium tabular-nums">
          ${r.monthlySpendUsd.toLocaleString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (r) => <StatusBadge tone={statusTone(r.status)}>{statusLabel(r.status)}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex flex-wrap items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => setDetailId(r.tenantId)}
          >
            <Eye className="me-1 h-3 w-3" aria-hidden="true" /> Detail
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            disabled={isReadOnly}
            onClick={() => openQuotaForm(r)}
          >
            <SlidersHorizontal className="me-1 h-3 w-3" aria-hidden="true" /> Quota
          </Button>
          {r.status === "throttled" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              disabled={isReadOnly}
              onClick={() => openThrottleDialog(r, false)}
            >
              <CheckCircle2 className="me-1 h-3 w-3" aria-hidden="true" /> Restore
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
              disabled={isReadOnly}
              onClick={() => openThrottleDialog(r, true)}
            >
              <Ban className="me-1 h-3 w-3" aria-hidden="true" /> Throttle
            </Button>
          )}
        </div>
      ),
    },
  ];

  const isHealthy = kpis.attention === 0;

  return (
    <Page>
      <PageContent>
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isHealthy
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {isHealthy
                  ? `${kpis.active} metered tenants · all healthy`
                  : `${kpis.attention} tenant${kpis.attention === 1 ? "" : "s"} near cap or throttled (${kpis.throttled} throttled)`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Marketing Usage
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant send metering backed by live tenant IDs, dual-controlled quota adjustments, and dispatch throttling.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => setPolicyOpen(true)}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" /> Quota Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column Executive KPI Strip */}
        <section
          aria-label="Marketing usage metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Metered Tenants</span>
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.active}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Synced from tenant registry
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Sends (30d)</span>
              <Send className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.totalSent.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Email, SMS, WhatsApp, and push combined
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Monthly Spend</span>
              <DollarSign className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              ${kpis.totalSpend.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Estimated provider dispatch cost
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Needs Attention</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4",
                  kpis.attention > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.attention}
            </p>
            <p
              className={cn(
                "mt-1 text-[11px]",
                kpis.attention > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {kpis.throttled} throttled · {kpis.attention - kpis.throttled} near cap
            </p>
          </div>
        </section>

        {/* Usage DataTable */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold">Tenants</h2>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | TenantMarketingUsage["status"])}
            >
              <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="healthy">Healthy</SelectItem>
                <SelectItem value="near_limit">Near limit</SelectItem>
                <SelectItem value="throttled">Throttled</SelectItem>
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(r) => r.tenantId}
              onRowClick={(r) => setDetailId(r.tenantId)}
              searchableText={(r) => `${r.tenantName} ${r.tenantId} ${r.plan}`}
              searchPlaceholder="Search tenants…"
              pageSize={10}
              emptyTitle="No matching tenants"
              emptyDescription="Try clearing the status filter or search query."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/80 bg-muted/20 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Metering rules</p>
          <p className="mt-1">
            Quota utilization turns amber at 75% and flags near-limit at 90%. Quota cap adjustments route to the Approval Center (two-operator approval with real effective date and justification payload). Throttling blocks marketing categories only — transactional payout and security emails continue delivering.
          </p>
        </div>
      </PageContent>

      {/* Tenant Drilldown Sheet (no nested dialogs — buttons close Sheet first) */}
      <Sheet
        open={detailRow !== null}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
      >
        <SheetContent size="lg">
          {detailRow ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span>{detailRow.tenantName}</span>
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    {detailRow.plan}
                  </Badge>
                  <StatusBadge tone={statusTone(detailRow.status)}>
                    {statusLabel(detailRow.status)}
                  </StatusBadge>
                </SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  {detailRow.tenantId} · Spend ${detailRow.monthlySpendUsd.toLocaleString()}/mo
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5">
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold">Channel Quotas</h3>
                  {ALL_CHANNELS.map((ch) => {
                    const meta = channelMeta[ch];
                    const Icon = meta.icon;
                    const sent =
                      ch === "email"
                        ? detailRow.emailSent
                        : ch === "sms"
                          ? detailRow.smsSent
                          : ch === "whatsapp"
                            ? detailRow.whatsappSent
                            : detailRow.pushSent;
                    const cap =
                      ch === "email"
                        ? detailRow.emailCap
                        : ch === "sms"
                          ? detailRow.smsCap
                          : ch === "whatsapp"
                            ? detailRow.whatsappCap
                            : detailRow.pushCap;
                    return (
                      <div key={ch} className="space-y-1 rounded-md border bg-muted/20 p-3">
                        <div className="flex items-center gap-2 text-xs font-medium">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <span>{meta.label}</span>
                        </div>
                        <QuotaBar used={sent} cap={cap} />
                      </div>
                    );
                  })}
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">Approved Quota History</h3>
                  {detailTenant?.quotaHistory && detailTenant.quotaHistory.length > 0 ? (
                    <div className="space-y-2">
                      {detailTenant.quotaHistory.map((h, i) => (
                        <div key={`${h.at}-${i}`} className="rounded-md border px-3 py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{h.change}</span>
                            <StatusBadge tone={h.state === "applied" ? "success" : "warning"}>
                              {h.state}
                            </StatusBadge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {h.at} · by {h.by}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No approved quota adjustments recorded for this tenant yet.
                    </p>
                  )}
                </section>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setDetailId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly}
                    onClick={() => openQuotaForm(detailRow)}
                  >
                    <SlidersHorizontal className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Adjust Quota
                  </Button>
                  {detailRow.status === "throttled" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isReadOnly}
                      onClick={() => openThrottleDialog(detailRow, false)}
                    >
                      <CheckCircle2 className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Restore Dispatch
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={isReadOnly}
                      onClick={() => openThrottleDialog(detailRow, true)}
                    >
                      <Ban className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Throttle Tenant
                    </Button>
                  )}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Quota Adjustment Input Dialog (hands off to SensitiveActionDialog — never nested) */}
      <Dialog
        open={quotaFormTarget !== null}
        onOpenChange={(open) => {
          if (!open) setQuotaFormTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {quotaFormTarget ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Adjust Quota — {quotaFormTarget.tenantName}
                </DialogTitle>
                <DialogDescription>
                  Enter new channel caps, effective date, and justification. The request routes through 2FA and two-operator approval before applying.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="mkt-email-cap" className="text-xs">
                      Email cap
                    </Label>
                    <Input
                      id="mkt-email-cap"
                      type="number"
                      min={0}
                      value={formEmailCap}
                      onChange={(e) => setFormEmailCap(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mkt-sms-cap" className="text-xs">
                      SMS cap
                    </Label>
                    <Input
                      id="mkt-sms-cap"
                      type="number"
                      min={0}
                      value={formSmsCap}
                      onChange={(e) => setFormSmsCap(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mkt-wa-cap" className="text-xs">
                      WhatsApp cap
                    </Label>
                    <Input
                      id="mkt-wa-cap"
                      type="number"
                      min={0}
                      value={formWhatsappCap}
                      onChange={(e) => setFormWhatsappCap(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mkt-push-cap" className="text-xs">
                      Push cap
                    </Label>
                    <Input
                      id="mkt-push-cap"
                      type="number"
                      min={0}
                      value={formPushCap}
                      onChange={(e) => setFormPushCap(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mkt-effective-date" className="text-xs">
                    Effective date
                  </Label>
                  <Input
                    id="mkt-effective-date"
                    type="date"
                    value={formEffectiveDate}
                    onChange={(e) => setFormEffectiveDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mkt-justification" className="text-xs">
                    Justification (min 10 characters)
                  </Label>
                  <Textarea
                    id="mkt-justification"
                    rows={3}
                    value={formJustification}
                    onChange={(e) => setFormJustification(e.target.value)}
                    placeholder="e.g. Approved plan upgrade and seasonal campaign headroom."
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setQuotaFormTarget(null)}>
                  Cancel
                </Button>
                <Button onClick={handleQuotaFormContinue}>
                  <ShieldCheck className="me-1 h-4 w-4" aria-hidden="true" /> Continue to 2FA
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* SensitiveActionDialog: Two-operator Marketing Quota Adjustment */}
      {pendingAdjust ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setPendingAdjust(null);
          }}
          actionKey="marketing.quota.adjust"
          tenantId={pendingAdjust.row.tenantId}
          title={`Adjust marketing quota — ${pendingAdjust.row.tenantName}`}
          consequence={`Queues new per-channel limits effective ${pendingAdjust.effectiveDate} for second-operator approval.`}
          blastRadius={[
            `Email cap: ${pendingAdjust.row.emailCap.toLocaleString()} to ${pendingAdjust.limits.email.toLocaleString()}`,
            `SMS cap: ${pendingAdjust.row.smsCap.toLocaleString()} to ${pendingAdjust.limits.sms.toLocaleString()}`,
            `WhatsApp cap: ${pendingAdjust.row.whatsappCap.toLocaleString()} to ${pendingAdjust.limits.whatsapp.toLocaleString()}`,
            `Push cap: ${pendingAdjust.row.pushCap.toLocaleString()} to ${pendingAdjust.limits.push.toLocaleString()}`,
          ]}
          beforeState={{
            emailCap: pendingAdjust.row.emailCap,
            smsCap: pendingAdjust.row.smsCap,
            whatsappCap: pendingAdjust.row.whatsappCap,
            pushCap: pendingAdjust.row.pushCap,
          }}
          afterState={{
            emailCap: pendingAdjust.limits.email,
            smsCap: pendingAdjust.limits.sms,
            whatsappCap: pendingAdjust.limits.whatsapp,
            pushCap: pendingAdjust.limits.push,
            effectiveDate: pendingAdjust.effectiveDate,
          }}
          detail={`Effective ${pendingAdjust.effectiveDate} · justification: ${pendingAdjust.justification}`}
          requireReason
          twoOperator
          approvalPayload={{
            effectiveDate: pendingAdjust.effectiveDate,
            limits: pendingAdjust.limits,
            justification: pendingAdjust.justification,
          }}
          onExecute={() => undefined}
          onApprovalInitiated={(req) =>
            toast({
              title: "Quota adjustment pending approval",
              description: `Request ${req.id} routed to the Approval Center for ${pendingAdjust.row.tenantName}.`,
            })
          }
        />
      ) : null}

      {/* SensitiveActionDialog: Throttle / Restore Marketing Dispatch */}
      {pendingThrottle ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setPendingThrottle(null);
          }}
          actionKey={pendingThrottle.throttled ? "marketing.throttle" : "marketing.unthrottle"}
          tenantId={pendingThrottle.row.tenantId}
          title={
            pendingThrottle.throttled
              ? `Throttle marketing dispatch — ${pendingThrottle.row.tenantName}`
              : `Restore marketing dispatch — ${pendingThrottle.row.tenantName}`
          }
          consequence={
            pendingThrottle.throttled
              ? "Blocks marketing campaigns at the next dispatch attempt. Transactional payout and security messages continue."
              : "Restores marketing dispatch eligibility based on current quota utilization."
          }
          beforeState={{ status: pendingThrottle.row.status }}
          afterState={{
            status: pendingThrottle.throttled
              ? "throttled"
              : safePct(pendingThrottle.row.emailSent, pendingThrottle.row.emailCap) >= 90
                ? "near_limit"
                : "healthy",
          }}
          requireReason
          onExecute={(reason) => {
            const updated = setMarketingThrottle(
              pendingThrottle.row.tenantId,
              pendingThrottle.throttled,
              actor,
              reason,
            );
            if (updated) {
              toast({
                title: pendingThrottle.throttled ? "Tenant throttled" : "Dispatch restored",
                description: `${updated.tenantName} status is now "${statusLabel(updated.status)}".`,
              });
            }
          }}
        />
      ) : null}

      {/* Quota Policy Dialog */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4" aria-hidden="true" /> Platform Quota Policy
            </DialogTitle>
            <DialogDescription>
              Rules enforced by the metering engine for every tenant.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {[
              ["Soft warning", "Utilization bars turn amber at 75% of the channel cap."],
              ["Near limit", "At 90% utilization the tenant status flags near limit automatically."],
              ["Dual-controlled adjustments", "Per-channel cap changes require an effective date, justification, and second-operator approval."],
              ["Selective throttling", "Throttling halts marketing categories only; transactional payout and security emails stay active."],
            ].map(([title, body]) => (
              <div key={title} className="rounded-md border px-3 py-2">
                <p className="text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setPolicyOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
