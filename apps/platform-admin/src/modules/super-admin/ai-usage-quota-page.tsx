"use client";

import { useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from "@pfaas/ui";
import { AlertTriangle, Activity, Gauge, DollarSign, BarChart3, SlidersHorizontal, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useAiQuotas,
  applyQuotaOverride,
  resetCounters,
  type TenantQuota,
} from "@/lib/platform/ai-quota-store";

export function AiUsageQuotaPage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "Console operator";
  const quotas = useAiQuotas();
  const [tenantFilter, setTenantFilter] = useState("all");
  const [overrideTenant, setOverrideTenant] = useState("");
  const [overrideModel, setOverrideModel] = useState("");
  const [overrideQuota, setOverrideQuota] = useState("");
  const [overrideRateLimit, setOverrideRateLimit] = useState("");

  // Reset Counters confirmation dialog state
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetReason, setResetReason] = useState("");

  // Per-row Edit Quota dialog state
  const [editingRow, setEditingRow] = useState<TenantQuota | null>(null);
  const [rowQuota, setRowQuota] = useState("");
  const [rowRateLimit, setRowRateLimit] = useState("");

  const tenants = Array.from(new Set(quotas.map((q) => q.tenant)));
  const filtered = quotas.filter((q) => tenantFilter === "all" || q.tenant === tenantFilter);

  const totalUsed = quotas.reduce((s, q) => s + q.used, 0);
  const totalQuota = quotas.reduce((s, q) => s + q.monthlyQuota, 0);
  const totalSpend = quotas.reduce((s, q) => s + q.spend, 0);
  const exceeded = quotas.filter((q) => q.status === "exceeded").length;

  const handleConfirmResetCounters = () => {
    if (resetReason.trim().length < 5) {
      toast({
        title: "Reason required",
        description: "Enter at least 5 characters explaining the quota counter reset.",
        variant: "destructive",
      });
      return;
    }
    const result = resetCounters();
    recordAudit({
      actor,
      action: "ai_quota.reset_counters_confirmed",
      target: "all-tenants",
      severity: "warning",
      detail: `Reset ${quotas.length} tenant/model counters (${totalUsed.toLocaleString()} prior requests) — reason: ${resetReason.trim()}`,
    });
    toast({ title: result.title, description: result.description });
    setResetReason("");
    setResetDialogOpen(false);
  };

  const openEditRow = (q: TenantQuota) => {
    setEditingRow(q);
    setRowQuota(String(q.monthlyQuota));
    setRowRateLimit(String(q.rateLimit));
  };

  const handleConfirmRowOverride = () => {
    if (!editingRow) return;
    const quotaNum = Number(rowQuota);
    const rateNum = Number(rowRateLimit);
    const result = applyQuotaOverride(
      editingRow.tenant,
      editingRow.model,
      Number.isFinite(quotaNum) && quotaNum > 0 ? quotaNum : undefined,
      Number.isFinite(rateNum) && rateNum > 0 ? rateNum : undefined,
    );
    toast({ title: result.title, description: result.description });
    setEditingRow(null);
  };

  const handleApplyOverride = () => {
    const quotaNum = Number(overrideQuota);
    const rateNum = Number(overrideRateLimit);
    const result = applyQuotaOverride(
      overrideTenant,
      overrideModel,
      Number.isFinite(quotaNum) && quotaNum > 0 ? quotaNum : undefined,
      Number.isFinite(rateNum) && rateNum > 0 ? rateNum : undefined,
    );
    toast({ title: result.title, description: result.description });
    setOverrideTenant("");
    setOverrideModel("");
    setOverrideQuota("");
    setOverrideRateLimit("");
  };

  return (
    <Page>
      <PageHeader
        title="AI Usage Quota"
        description="Monthly inference quotas, rate limits, and spend tracking across AI models and tenants."
        icon={Gauge}
        actions={
          <Button size="sm" variant="outline" onClick={() => setResetDialogOpen(true)}>
            <RotateCcw className="mr-1 h-4 w-4" /> Reset Counters
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading AI usage…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Total Used" value={totalUsed > 999 ? `${(totalUsed / 1000).toFixed(0)}k` : totalUsed} icon={Activity} />
            <MetricCard label="Total Quota" value={totalQuota > 999 ? `${(totalQuota / 1000).toFixed(0)}k` : totalQuota} icon={BarChart3} />
            <MetricCard label="Total Spend" value={formatCurrencyValue(totalSpend, "USD")} icon={DollarSign} tone="positive" />
            <MetricCard label="Exceeded" value={exceeded} icon={AlertTriangle} tone="negative" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Usage gauges */}
            <Card>
              <CardHeader className="pb-2"><span className="text-sm font-medium">Usage Overview</span></CardHeader>
              <CardContent className="space-y-3">
                {quotas.map((q) => {
                  const pct = Math.round((q.used / q.monthlyQuota) * 100);
                  return (
                    <div key={`${q.tenant}-${q.model}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{q.tenant}</span>
                        <span className="text-muted-foreground">{q.used.toLocaleString()} / {q.monthlyQuota.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          "h-2 flex-1 rounded-full bg-muted overflow-hidden",
                          q.status === "exceeded" ? "bg-rose-500/20" : q.status === "warning" ? "bg-amber-500/20" : "",
                        )}>
                          <div className={cn(
                            "h-full rounded-full transition-all",
                            q.status === "exceeded" ? "bg-rose-500" : q.status === "warning" ? "bg-amber-500" : "bg-primary",
                          )} style={{ width: `${Math.min(pct, 100)}%` }} />
                        </div>
                        <Badge variant="outline" className="text-[9px] w-12 justify-center">{pct}%</Badge>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Rate limits */}
            <Card>
              <CardHeader className="pb-2"><span className="text-sm font-medium">Rate Limits &amp; Reset</span></CardHeader>
              <CardContent className="space-y-2">
                {filtered.map((q) => (
                  <div key={`${q.tenant}-${q.model}`} className="flex items-center justify-between rounded-md border p-2.5 text-xs">
                    <div>
                      <span className="font-medium">{q.tenant}</span>
                      <p className="text-muted-foreground">{q.model}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground">{q.rateLimit} req/min</span>
                      <Badge variant={q.status === "exceeded" ? "destructive" : q.status === "warning" ? "outline" : "secondary"} className="text-[9px]">
                        {q.status === "exceeded" ? "Exceeded" : q.status === "warning" ? "Warning" : "OK"}
                      </Badge>
                      <span className="text-muted-foreground">Resets {q.resetsAt}</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Tenant detail table */}
          <Card>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Tenant Quota Detail</span></CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center gap-2 mb-2">
                <Select value={tenantFilter} onValueChange={(v) => setTenantFilter(v)}>
                  <SelectTrigger className="w-[180px]"><SelectValue placeholder="All tenants" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All tenants</SelectItem>
                    {tenants.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {filtered.length === 0 ? (
                <div className="text-center py-4 text-sm text-muted-foreground">No quota data for selected tenant.</div>
              ) : (
                <div className="space-y-2">
                  {filtered.map((q) => (
                    <div key={`${q.tenant}-${q.model}`} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{q.tenant}</span>
                            <Badge variant="outline" className="text-[9px]">{q.model}</Badge>
                            <Badge variant={q.status === "exceeded" ? "destructive" : q.status === "warning" ? "outline" : "secondary"} className="text-[9px]">
                              {q.status}
                            </Badge>
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5">{q.requests.toLocaleString()} requests · ${q.spend.toLocaleString()} spend</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-sm font-medium tabular-nums">{q.remaining.toLocaleString()} remaining</p>
                          <p className="text-[10px] text-muted-foreground">of {q.monthlyQuota.toLocaleString()} · resets {q.resetsAt}</p>
                        </div>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openEditRow(q)}>
                          <SlidersHorizontal className="mr-1 h-3 w-3" /> Edit Quota
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Override controls */}
          <Card>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Quota Overrides</span></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">Override monthly quota or rate limit for a specific tenant and model.</p>
              <div className="flex flex-wrap gap-2">
                <Select value={overrideTenant} onValueChange={setOverrideTenant}>
                  <SelectTrigger className="w-[160px]"><SelectValue placeholder="Tenant" /></SelectTrigger>
                  <SelectContent>
                    {tenants.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={overrideModel} onValueChange={setOverrideModel}>
                  <SelectTrigger className="w-[160px]"><SelectValue placeholder="Model" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ai-insights-v2">ai-insights-v2</SelectItem>
                    <SelectItem value="predictive-analytics-v1">predictive-analytics-v1</SelectItem>
                    <SelectItem value="ai-cost-tracker">ai-cost-tracker</SelectItem>
                    <SelectItem value="fine-tune-job-v1">fine-tune-job-v1</SelectItem>
                  </SelectContent>
                </Select>
                <Input className="h-8 w-24 text-xs" placeholder="Quota" value={overrideQuota} onChange={(e) => setOverrideQuota(e.target.value)} />
                <Input className="h-8 w-24 text-xs" placeholder="Rate limit" value={overrideRateLimit} onChange={(e) => setOverrideRateLimit(e.target.value)} />
                <Button size="sm" onClick={handleApplyOverride} disabled={!overrideTenant || !overrideModel}>Apply</Button>
              </div>
            </CardContent>
          </Card>

          <div className="rounded-lg border bg-amber-50/20 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <AlertTriangle className="h-3 w-3" /> {exceeded} tenant{exceeded !== 1 ? "s" : ""} have exceeded their monthly quota
            </div>
            <p className="mt-1">Rate limits are enforced at the model API gateway. Tenants exceeding quota receive HTTP 429 responses. Quota overrides take effect immediately.</p>
          </div>

          {/* Confirm AI Quota Counter Reset Dialog */}
          <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Confirm AI Quota Counter Reset</DialogTitle>
                <DialogDescription>
                  Resets monthly usage counters across all {quotas.length} active tenant/model allocations immediately.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-md border bg-muted/40 p-2.5">
                    <p className="text-muted-foreground">Allocations</p>
                    <p className="mt-0.5 font-semibold">{quotas.length}</p>
                  </div>
                  <div className="rounded-md border bg-muted/40 p-2.5">
                    <p className="text-muted-foreground">Requests Cleared</p>
                    <p className="mt-0.5 font-semibold tabular-nums">{totalUsed.toLocaleString()}</p>
                  </div>
                  <div className="rounded-md border bg-muted/40 p-2.5">
                    <p className="text-muted-foreground">Current Spend</p>
                    <p className="mt-0.5 font-semibold tabular-nums">{formatCurrencyValue(totalSpend, "USD")}</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-reset-reason" className="text-xs">Audit reason (required)</Label>
                  <Textarea
                    id="ai-reset-reason"
                    rows={3}
                    value={resetReason}
                    onChange={(e) => setResetReason(e.target.value)}
                    placeholder="e.g. Billing cycle rollover reconciliation or incident credit reset (min 5 characters)…"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setResetDialogOpen(false)}>Cancel</Button>
                <Button variant="destructive" onClick={handleConfirmResetCounters} disabled={resetReason.trim().length < 5}>
                  Reset All Counters
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Edit Tenant Quota Override Dialog */}
          <Dialog open={editingRow !== null} onOpenChange={(open) => { if (!open) setEditingRow(null); }}>
            <DialogContent className="max-w-md">
              {editingRow && (
                <>
                  <DialogHeader>
                    <DialogTitle>Edit Tenant Quota Override</DialogTitle>
                    <DialogDescription>
                      Adjust monthly inference allowance and requests/minute ceiling for {editingRow.tenant} ({editingRow.model}).
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
                      <p className="font-medium text-foreground">{editingRow.tenant} · <code className="font-mono">{editingRow.model}</code></p>
                      <p className="text-muted-foreground">Current consumption: {editingRow.used.toLocaleString()} / {editingRow.monthlyQuota.toLocaleString()} requests</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="row-quota-limit" className="text-xs">Monthly quota</Label>
                        <Input
                          id="row-quota-limit"
                          type="number"
                          min={100}
                          value={rowQuota}
                          onChange={(e) => setRowQuota(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="row-rate-limit" className="text-xs">Rate limit (req/min)</Label>
                        <Input
                          id="row-rate-limit"
                          type="number"
                          min={1}
                          value={rowRateLimit}
                          onChange={(e) => setRowRateLimit(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setEditingRow(null)}>Cancel</Button>
                    <Button onClick={handleConfirmRowOverride}>Save Override</Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}