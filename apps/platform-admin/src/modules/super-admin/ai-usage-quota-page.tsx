"use client";

/**
 * AI Usage Quota Page — Terra Operations Control Plane.
 *
 * Monthly inference quotas, rate limits, and spend tracking across AI models
 * and tenants. Both quota overrides and monthly counter resets route through
 * `SensitiveActionDialog` with 2FA step-up, required reason, and before/after
 * diff snapshots. Audit rows are written once inside `ai-quota-store`.
 */

import { useMemo, useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  AlertTriangle,
  Activity,
  DollarSign,
  BarChart3,
  SlidersHorizontal,
  RotateCcw,
  Download,
  Lock,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  useAiQuotas,
  applyQuotaOverride,
  resetCounters,
  type TenantQuota,
} from "@/lib/platform/ai-quota-store";

interface PendingOverride {
  tenant: string;
  model: string;
  currentMonthlyQuota: number;
  currentRateLimit: number;
  currentRemaining: number;
  currentStatus: TenantQuota["status"];
  used: number;
  nextMonthlyQuota: number;
  nextRateLimit: number;
  nextRemaining: number;
  nextStatus: TenantQuota["status"];
}

function computeStatus(used: number, monthlyQuota: number): TenantQuota["status"] {
  if (monthlyQuota <= 0) return "exceeded";
  const ratio = used / monthlyQuota;
  if (ratio >= 0.95) return "exceeded";
  if (ratio >= 0.75) return "warning";
  return "normal";
}

function statusTone(s: TenantQuota["status"]): "success" | "warning" | "danger" {
  return s === "exceeded" ? "danger" : s === "warning" ? "warning" : "success";
}

export function AiUsageQuotaPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "Console operator";

  const quotas = useAiQuotas();
  const [tenantFilter, setTenantFilter] = useState("all");

  // Quick override form state
  const [overrideTenant, setOverrideTenant] = useState("");
  const [overrideModel, setOverrideModel] = useState("");
  const [overrideQuota, setOverrideQuota] = useState("");
  const [overrideRateLimit, setOverrideRateLimit] = useState("");

  // Per-row edit dialog state (gathers values, then hands off to SensitiveActionDialog)
  const [editingRow, setEditingRow] = useState<TenantQuota | null>(null);
  const [rowQuota, setRowQuota] = useState("");
  const [rowRateLimit, setRowRateLimit] = useState("");

  // SensitiveActionDialog targets
  const [pendingOverride, setPendingOverride] = useState<PendingOverride | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const tenants = useMemo(
    () => Array.from(new Set(quotas.map((q) => q.tenant))),
    [quotas],
  );
  const models = useMemo(
    () => Array.from(new Set(quotas.map((q) => q.model))),
    [quotas],
  );
  const filtered = useMemo(
    () => quotas.filter((q) => tenantFilter === "all" || q.tenant === tenantFilter),
    [quotas, tenantFilter],
  );

  const stats = useMemo(() => {
    const totalUsed = quotas.reduce((s, q) => s + q.used, 0);
    const totalQuota = quotas.reduce((s, q) => s + q.monthlyQuota, 0);
    const totalSpend = quotas.reduce((s, q) => s + q.spend, 0);
    const exceeded = quotas.filter((q) => q.status === "exceeded").length;
    const utilizationPct = totalQuota > 0 ? Math.round((totalUsed / totalQuota) * 100) : 0;
    return { totalUsed, totalQuota, totalSpend, exceeded, utilizationPct };
  }, [quotas]);

  const stageOverride = (
    row: TenantQuota,
    rawQuota: string,
    rawRate: string,
  ) => {
    const parsedQuota = Number(rawQuota);
    const parsedRate = Number(rawRate);
    const nextMonthly =
      Number.isFinite(parsedQuota) && parsedQuota > 0
        ? Math.max(1, Math.round(parsedQuota))
        : row.monthlyQuota;
    const nextRate =
      Number.isFinite(parsedRate) && parsedRate > 0
        ? Math.max(1, Math.round(parsedRate))
        : row.rateLimit;
    setPendingOverride({
      tenant: row.tenant,
      model: row.model,
      currentMonthlyQuota: row.monthlyQuota,
      currentRateLimit: row.rateLimit,
      currentRemaining: row.remaining,
      currentStatus: row.status,
      used: row.used,
      nextMonthlyQuota: nextMonthly,
      nextRateLimit: nextRate,
      nextRemaining: Math.max(0, nextMonthly - row.used),
      nextStatus: computeStatus(row.used, nextMonthly),
    });
  };

  const openEditRow = (q: TenantQuota) => {
    if (isReadOnly) return;
    setEditingRow(q);
    setRowQuota(String(q.monthlyQuota));
    setRowRateLimit(String(q.rateLimit));
  };

  const handleRowEditContinue = () => {
    if (!editingRow) return;
    const target = editingRow;
    setEditingRow(null);
    stageOverride(target, rowQuota, rowRateLimit);
  };

  const handleQuickOverride = () => {
    const match = quotas.find(
      (q) => q.tenant === overrideTenant && q.model === overrideModel,
    );
    if (!match) {
      toast({
        title: "Allocation not found",
        description: `No quota allocation exists for ${overrideTenant} / ${overrideModel}.`,
        variant: "destructive",
      });
      return;
    }
    stageOverride(match, overrideQuota, overrideRateLimit);
    setOverrideTenant("");
    setOverrideModel("");
    setOverrideQuota("");
    setOverrideRateLimit("");
  };

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "tenant", header: "Tenant", value: (q) => q.tenant },
        { key: "model", header: "Model", value: (q) => q.model },
        { key: "used", header: "Used", value: (q) => q.used },
        { key: "monthlyQuota", header: "Monthly Quota", value: (q) => q.monthlyQuota },
        { key: "remaining", header: "Remaining", value: (q) => q.remaining },
        { key: "rateLimit", header: "Rate Limit (req/min)", value: (q) => q.rateLimit },
        { key: "requests", header: "Requests", value: (q) => q.requests },
        { key: "spend", header: "Spend (USD)", value: (q) => q.spend },
        { key: "status", header: "Status", value: (q) => q.status },
        { key: "resetsAt", header: "Resets", value: (q) => q.resetsAt },
      ],
      `ai-usage-quotas-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<TenantQuota>[] = [
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (q) => q.tenant,
      cell: (q) => <span className="font-medium text-foreground">{q.tenant}</span>,
    },
    {
      key: "model",
      header: "Model",
      sortValue: (q) => q.model,
      cell: (q) => (
        <Badge variant="outline" className="font-mono text-[10px]">
          {q.model}
        </Badge>
      ),
    },
    {
      key: "usage",
      header: "Usage / Quota",
      numeric: true,
      sortValue: (q) => (q.monthlyQuota > 0 ? q.used / q.monthlyQuota : 0),
      cell: (q) => {
        const pct = q.monthlyQuota > 0 ? Math.round((q.used / q.monthlyQuota) * 100) : 0;
        return (
          <div className="min-w-[140px]">
            <div className="flex justify-end gap-1.5 text-xs tabular-nums">
              <span className="font-medium">{q.used.toLocaleString()}</span>
              <span className="text-muted-foreground">/ {q.monthlyQuota.toLocaleString()} ({pct}%)</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  q.status === "exceeded"
                    ? "bg-rose-500"
                    : q.status === "warning"
                      ? "bg-amber-500"
                      : "bg-primary",
                )}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "remaining",
      header: "Remaining",
      numeric: true,
      sortValue: (q) => q.remaining,
      cell: (q) => <span className="tabular-nums text-xs">{q.remaining.toLocaleString()}</span>,
    },
    {
      key: "rateLimit",
      header: "Rate Limit",
      numeric: true,
      sortValue: (q) => q.rateLimit,
      cell: (q) => <span className="tabular-nums text-xs">{q.rateLimit} req/min</span>,
    },
    {
      key: "spend",
      header: "Spend",
      numeric: true,
      sortValue: (q) => q.spend,
      cell: (q) => (
        <span className="tabular-nums text-xs font-medium">
          {formatCurrencyValue(q.spend, "USD")}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (q) => q.status,
      cell: (q) => <StatusBadge tone={statusTone(q.status)}>{q.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (q) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            disabled={isReadOnly}
            onClick={() => openEditRow(q)}
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" /> Override
          </Button>
        </div>
      ),
    },
  ];

  const isHealthy = stats.exceeded === 0;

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
                    : "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {isHealthy
                  ? `Quotas nominal · ${stats.utilizationPct}% pool utilized`
                  : `${stats.exceeded} allocation${stats.exceeded === 1 ? "" : "s"} exceeded · HTTP 429 active`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                AI Usage Quota
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Monthly inference quotas, gateway rate limits, and spend ceilings across AI models and tenants.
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
            {!isReadOnly ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => setResetConfirmOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset Counters
              </Button>
            ) : null}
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
          aria-label="AI usage quota metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Used</span>
              <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.totalUsed.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {stats.utilizationPct}% of allocated pool
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Quota</span>
              <BarChart3 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.totalQuota.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              Across {quotas.length} active allocations
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Spend</span>
              <DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrencyValue(stats.totalSpend, "USD")}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Current billing period inference spend
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Exceeded</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4",
                  stats.exceeded > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.exceeded}
            </p>
            <p
              className={cn(
                "mt-1 text-[11px]",
                stats.exceeded > 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {stats.exceeded > 0 ? "Receiving gateway HTTP 429" : "All tenants within cap"}
            </p>
          </div>
        </section>

        {/* Tenant filter + DataTable */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-semibold">Tenant Quota Allocations</span>
            <Select value={tenantFilter} onValueChange={setTenantFilter}>
              <SelectTrigger className="h-8 w-[190px] text-xs" aria-label="Filter by tenant">
                <SelectValue placeholder="All tenants" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tenants</SelectItem>
                {tenants.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(q) => `${q.tenant}-${q.model}`}
              pageSize={10}
              emptyTitle="No quota allocations"
              emptyDescription="No quota records match the selected tenant filter."
            />
          </CardContent>
        </Card>

        {/* Quick Override bar */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <span className="text-sm font-semibold">Quick Quota Override</span>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Stage a monthly quota or rate-limit override for a tenant/model allocation. Step-up 2FA and an audit reason are required.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={overrideTenant} onValueChange={setOverrideTenant} disabled={isReadOnly}>
                <SelectTrigger className="h-8 w-[170px] text-xs" aria-label="Select tenant">
                  <SelectValue placeholder="Tenant" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={overrideModel} onValueChange={setOverrideModel} disabled={isReadOnly}>
                <SelectTrigger className="h-8 w-[200px] text-xs" aria-label="Select model">
                  <SelectValue placeholder="Model" />
                </SelectTrigger>
                <SelectContent>
                  {models.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={1}
                className="h-8 w-28 text-xs tabular-nums"
                placeholder="Quota"
                value={overrideQuota}
                onChange={(e) => setOverrideQuota(e.target.value)}
                disabled={isReadOnly}
              />
              <Input
                type="number"
                min={1}
                className="h-8 w-28 text-xs tabular-nums"
                placeholder="Req/min"
                value={overrideRateLimit}
                onChange={(e) => setOverrideRateLimit(e.target.value)}
                disabled={isReadOnly}
              />
              <Button
                size="sm"
                className="h-8 text-xs"
                onClick={handleQuickOverride}
                disabled={isReadOnly || !overrideTenant || !overrideModel}
              >
                Review &amp; Apply
              </Button>
            </div>
          </CardContent>
        </Card>

        {stats.exceeded > 0 ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              {stats.exceeded} allocation{stats.exceeded === 1 ? "" : "s"} exceeded monthly quota
            </div>
            <p className="mt-1">
              Rate limits are enforced at the model API gateway. Tenants exceeding quota receive HTTP 429 responses. Approved overrides recalculate remaining allowance and status immediately.
            </p>
          </div>
        ) : null}
      </PageContent>

      {/* Edit Row Quota Dialog (hands off to SensitiveActionDialog — never nested) */}
      <Dialog
        open={editingRow !== null}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
      >
        <DialogContent className="max-w-md">
          {editingRow ? (
            <>
              <DialogHeader>
                <DialogTitle>Edit Tenant Quota Override</DialogTitle>
                <DialogDescription>
                  Adjust monthly inference allowance and requests/minute ceiling for{" "}
                  {editingRow.tenant} ({editingRow.model}).
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-xs">
                  <p className="font-medium text-foreground">
                    {editingRow.tenant} · <code className="font-mono">{editingRow.model}</code>
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    Current consumption: {editingRow.used.toLocaleString()} /{" "}
                    {editingRow.monthlyQuota.toLocaleString()} requests
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="row-quota-limit" className="text-xs">
                      Monthly quota
                    </Label>
                    <Input
                      id="row-quota-limit"
                      type="number"
                      min={1}
                      value={rowQuota}
                      onChange={(e) => setRowQuota(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="row-rate-limit" className="text-xs">
                      Rate limit (req/min)
                    </Label>
                    <Input
                      id="row-rate-limit"
                      type="number"
                      min={1}
                      value={rowRateLimit}
                      onChange={(e) => setRowRateLimit(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditingRow(null)}>
                  Cancel
                </Button>
                <Button onClick={handleRowEditContinue}>Continue to 2FA</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* SensitiveActionDialog: Quota Override */}
      {pendingOverride ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setPendingOverride(null);
          }}
          actionKey="ai_quota.override"
          title={`Override quota for ${pendingOverride.tenant} (${pendingOverride.model})`}
          consequence="Updates monthly inference allowance and rate limit immediately at the gateway."
          blastRadius={[
            `Monthly quota changes from ${pendingOverride.currentMonthlyQuota.toLocaleString()} to ${pendingOverride.nextMonthlyQuota.toLocaleString()}`,
            `Remaining allowance recalculates from ${pendingOverride.currentRemaining.toLocaleString()} to ${pendingOverride.nextRemaining.toLocaleString()}`,
            `Rate limit changes from ${pendingOverride.currentRateLimit} to ${pendingOverride.nextRateLimit} req/min`,
            `Status updates from "${pendingOverride.currentStatus}" to "${pendingOverride.nextStatus}"`,
          ]}
          beforeState={{
            monthlyQuota: pendingOverride.currentMonthlyQuota,
            rateLimit: pendingOverride.currentRateLimit,
            remaining: pendingOverride.currentRemaining,
            status: pendingOverride.currentStatus,
          }}
          afterState={{
            monthlyQuota: pendingOverride.nextMonthlyQuota,
            rateLimit: pendingOverride.nextRateLimit,
            remaining: pendingOverride.nextRemaining,
            status: pendingOverride.nextStatus,
          }}
          requireReason
          onExecute={(reason) => {
            const result = applyQuotaOverride(
              pendingOverride.tenant,
              pendingOverride.model,
              pendingOverride.nextMonthlyQuota,
              pendingOverride.nextRateLimit,
              actor,
              reason,
            );
            toast({ title: result.title, description: result.description });
          }}
        />
      ) : null}

      {/* SensitiveActionDialog: Reset All Counters */}
      <SensitiveActionDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        actionKey="ai_quota.reset"
        title="Reset all AI usage counters"
        consequence={`Zeros monthly usage counters across all ${quotas.length} active tenant/model allocations.`}
        blastRadius={[
          `${stats.totalUsed.toLocaleString()} recorded requests will reset to 0`,
          "Remaining allowances will be restored to each allocation's full monthly quota",
          "Exceeded statuses clear to normal immediately",
        ]}
        beforeState={{
          allocations: quotas.length,
          totalUsed: stats.totalUsed,
          exceeded: stats.exceeded,
        }}
        afterState={{
          allocations: quotas.length,
          totalUsed: 0,
          exceeded: 0,
        }}
        requireReason
        onExecute={(reason) => {
          const result = resetCounters(actor, reason);
          toast({ title: result.title, description: result.description });
        }}
      />
    </Page>
  );
}
