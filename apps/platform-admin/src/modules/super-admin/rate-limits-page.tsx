"use client";

/**
 * Rate Limits Page — Terra Operations Control Plane.
 *
 * Per-plan tier rate limit editor (requests/min, burst, concurrent, monthly quota)
 * with strict finite positive numeric validation on inline edits and tier creation.
 * Persists via `rate-limits-store.ts`.
 */

import { useState, useMemo } from "react";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Lock,
  Gauge,
  Activity,
  Clock,
  CheckCircle2,
  Settings2,
  Save,
  Key,
  Zap,
  Download,
  Sparkles,
} from "lucide-react";
import {
  useRateLimitTiers,
  updateTier,
  createTier,
  changeTierPolicy,
  type RateLimitTier,
} from "@/lib/platform/rate-limits-store";

type OveragePolicy = "throttle" | "bill" | "hard_stop";

const OVERAGE_POLICY_OPTIONS: Array<{ value: OveragePolicy; label: string; summary: string }> = [
  {
    value: "throttle",
    label: "Throttle (HTTP 429)",
    summary: "Smoothly rate-limits burst calls above ceiling with Retry-After headers; zero unexpected overage charges.",
  },
  {
    value: "bill",
    label: "Bill Overage (Metered)",
    summary: "Permits sustained traffic above quota and meters excess calls onto the tenant's monthly invoice.",
  },
  {
    value: "hard_stop",
    label: "Hard Stop (Circuit Break)",
    summary: "Immediately rejects requests once monthly quota is exhausted until manually lifted or cycle resets.",
  },
];

function overagePolicyClass(policy: OveragePolicy): string {
  if (policy === "bill") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  if (policy === "hard_stop") {
    return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
  return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
}

const statusTones: Record<string, "success" | "warning" | "danger"> = {
  active: "success",
  deprecated: "warning",
  disabled: "danger",
};

interface TierEditDraft {
  requestsPerMin: string;
  burstLimit: string;
  concurrentConns: string;
  monthlyQuota: string;
}

export function RateLimitsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const rateLimitTiers = useRateLimitTiers();
  const [editingTier, setEditingTier] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<TierEditDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Create Tier dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newReqPerMin, setNewReqPerMin] = useState("250");
  const [newBurstLimit, setNewBurstLimit] = useState("60");
  const [newConcurrent, setNewConcurrent] = useState("20");
  const [newMonthlyQuota, setNewMonthlyQuota] = useState("100000");
  const [newOveragePolicy, setNewOveragePolicy] = useState<OveragePolicy>("throttle");

  // Change Policy dialog state
  const [policyTier, setPolicyTier] = useState<RateLimitTier | null>(null);
  const [selectedPolicy, setSelectedPolicy] = useState<OveragePolicy>("throttle");

  const startEdit = (tier: RateLimitTier) => {
    if (isReadOnly) return;
    setEditingTier(tier.id);
    setEditError(null);
    setEditDraft({
      requestsPerMin: String(tier.requestsPerMin),
      burstLimit: String(tier.burstLimit),
      concurrentConns: String(tier.concurrentConns),
      monthlyQuota: String(tier.monthlyQuota),
    });
  };

  const cancelEdit = () => {
    setEditingTier(null);
    setEditDraft(null);
    setEditError(null);
  };

  const saveEdit = (tierId: string) => {
    if (isReadOnly || !editDraft) return;
    const tier = rateLimitTiers.find((t) => t.id === tierId);
    if (!tier) return;

    const rpm = Number(editDraft.requestsPerMin);
    const burst = Number(editDraft.burstLimit);
    const conc = Number(editDraft.concurrentConns);
    const quota = Number(editDraft.monthlyQuota);

    if (
      !Number.isFinite(rpm) || rpm <= 0 ||
      !Number.isFinite(burst) || burst <= 0 ||
      !Number.isFinite(conc) || conc <= 0 ||
      !Number.isFinite(quota) || quota <= 0
    ) {
      const msg = "All limits must be finite numbers greater than 0.";
      setEditError(msg);
      toast({
        title: "Invalid rate limit value",
        description: msg,
        variant: "destructive",
      });
      return;
    }

    const cleanRpm = Math.round(rpm);
    const cleanBurst = Math.round(burst);
    const cleanConc = Math.round(conc);
    const cleanQuota = Math.round(quota);

    updateTier(
      {
        ...tier,
        requestsPerMin: cleanRpm,
        burstLimit: cleanBurst,
        concurrentConns: cleanConc,
        monthlyQuota: cleanQuota,
      },
      actorName,
    );
    toast({
      title: "Rate limits saved",
      description: `${tier.name}: ${cleanRpm.toLocaleString()} req/min, ${cleanBurst.toLocaleString()} burst, ${cleanConc.toLocaleString()} concurrent, ${cleanQuota.toLocaleString()} monthly.`,
    });
    cancelEdit();
  };

  const openCreateTier = () => {
    if (isReadOnly) return;
    setNewName("");
    setNewDescription("");
    setNewReqPerMin("250");
    setNewBurstLimit("60");
    setNewConcurrent("20");
    setNewMonthlyQuota("100000");
    setNewOveragePolicy("throttle");
    setCreateOpen(true);
  };

  const handleConfirmCreateTier = () => {
    if (isReadOnly) return;
    if (!newName.trim()) {
      toast({ title: "Tier name required", description: "Provide a name for the rate-limit tier.", variant: "destructive" });
      return;
    }
    const rpm = Number(newReqPerMin);
    const burst = Number(newBurstLimit);
    const conc = Number(newConcurrent);
    const quota = Number(newMonthlyQuota);

    if (
      !Number.isFinite(rpm) || rpm <= 0 ||
      !Number.isFinite(burst) || burst <= 0 ||
      !Number.isFinite(conc) || conc <= 0 ||
      !Number.isFinite(quota) || quota <= 0
    ) {
      toast({
        title: "Invalid tier limits",
        description: "Requests/min, burst limit, concurrent connections, and monthly quota must be finite numbers greater than 0.",
        variant: "destructive",
      });
      return;
    }

    const created = createTier(
      {
        name: newName.trim(),
        description: newDescription.trim() || "Configured API gateway throughput tier",
        requestsPerMin: Math.round(rpm),
        burstLimit: Math.round(burst),
        concurrentConns: Math.round(conc),
        monthlyQuota: Math.round(quota),
        overagePolicy: newOveragePolicy,
        status: "active",
      },
      actorName,
    );
    toast({
      title: "Tier created",
      description: `${created.name} added (${created.requestsPerMin.toLocaleString()} req/min, ${created.overagePolicy.replace("_", " ")}).`,
    });
    setCreateOpen(false);
  };

  const openPolicyDialog = (tier: RateLimitTier) => {
    if (isReadOnly) return;
    setPolicyTier(tier);
    setSelectedPolicy(tier.overagePolicy);
  };

  const handleConfirmPolicy = () => {
    if (isReadOnly || !policyTier) return;
    changeTierPolicy(policyTier.id, selectedPolicy, actorName);
    toast({
      title: "Overage policy updated",
      description: `${policyTier.name} set to ${selectedPolicy.replace("_", " ")}.`,
    });
    setPolicyTier(null);
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "rate_limits.exported",
      target: "rate-limits",
      severity: "info",
      detail: `Exported ${rateLimitTiers.length} API rate-limit tier(s) as CSV.`,
    });
    exportToCsv(
      rateLimitTiers,
      [
        { key: "id", header: "ID", value: (t) => t.id },
        { key: "name", header: "Tier", value: (t) => t.name },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "requestsPerMin", header: "Requests/Min", value: (t) => t.requestsPerMin },
        { key: "burstLimit", header: "Burst Limit", value: (t) => t.burstLimit },
        { key: "concurrentConns", header: "Concurrent Connections", value: (t) => t.concurrentConns },
        { key: "monthlyQuota", header: "Monthly Quota", value: (t) => t.monthlyQuota },
        { key: "overagePolicy", header: "Overage Policy", value: (t) => t.overagePolicy },
      ],
      `rate-limits-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const stats = useMemo(
    () => ({
      total: rateLimitTiers.length,
      active: rateLimitTiers.filter((t) => t.status === "active").length,
      avgReqPerMin: rateLimitTiers.length
        ? Math.round(rateLimitTiers.reduce((s, t) => s + t.requestsPerMin, 0) / rateLimitTiers.length)
        : 0,
      avgMonthlyQuota: rateLimitTiers.length
        ? Math.round(rateLimitTiers.reduce((s, t) => s + t.monthlyQuota, 0) / rateLimitTiers.length)
        : 0,
      hardStopCount: rateLimitTiers.filter((t) => t.overagePolicy === "hard_stop").length,
    }),
    [rateLimitTiers],
  );

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                {stats.active} of {stats.total} tiers actively enforcing
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                API Rate Limits &amp; Quota Policies
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure per-tier throughput ceilings, burst capacity, concurrency caps, and overage enforcement policies.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={rateLimitTiers.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("api-keys")}
            >
              <Key className="h-3.5 w-3.5" aria-hidden="true" /> API Keys
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("api-analytics")}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> API Analytics
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={openCreateTier}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" /> Create Tier
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading rate limit tiers…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Rate limit metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Tiers</span>
                <Gauge className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.hardStopCount} configured with hard stop
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Tiers</span>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Enforced at API gateway edge
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Throughput</span>
                <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.avgReqPerMin.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                requests / minute average
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Monthly Quota</span>
                <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.avgMonthlyQuota.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                calls per billing cycle
              </p>
            </div>
          </section>

          {/* Tier cards */}
          <div className="grid gap-4">
            {rateLimitTiers.map((tier) => {
              const isEditing = editingTier === tier.id && editDraft !== null;
              return (
                <Card key={tier.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Gauge className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                        <h2 className="text-lg font-semibold">{tier.name}</h2>
                        <StatusBadge tone={statusTones[tier.status]}>{tier.status}</StatusBadge>
                      </div>
                      {!isReadOnly ? (
                        <div className="flex items-center gap-2">
                          {isEditing ? (
                            <>
                              <Button size="sm" variant="ghost" onClick={cancelEdit}>Cancel</Button>
                              <Button size="sm" onClick={() => saveEdit(tier.id)}>
                                <Save className="me-1 h-3 w-3" /> Save
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => startEdit(tier)}>
                              <Settings2 className="me-1 h-3 w-3" /> Edit
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </div>
                    <p className="text-sm text-muted-foreground">{tier.description}</p>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-2">
                        <label htmlFor={`rpm-${tier.id}`} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Requests/Min
                        </label>
                        {isEditing ? (
                          <Input
                            id={`rpm-${tier.id}`}
                            type="number"
                            min={1}
                            value={editDraft.requestsPerMin}
                            onChange={(e) => {
                              setEditError(null);
                              setEditDraft({ ...editDraft, requestsPerMin: e.target.value });
                            }}
                            className="h-8 font-mono tabular-nums"
                          />
                        ) : (
                          <div className="rounded-md bg-muted/50 p-2">
                            <span className="font-mono text-lg font-bold tabular-nums">{tier.requestsPerMin.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label htmlFor={`burst-${tier.id}`} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Burst Limit
                        </label>
                        {isEditing ? (
                          <Input
                            id={`burst-${tier.id}`}
                            type="number"
                            min={1}
                            value={editDraft.burstLimit}
                            onChange={(e) => {
                              setEditError(null);
                              setEditDraft({ ...editDraft, burstLimit: e.target.value });
                            }}
                            className="h-8 font-mono tabular-nums"
                          />
                        ) : (
                          <div className="rounded-md bg-muted/50 p-2">
                            <span className="font-mono text-lg font-bold tabular-nums">{tier.burstLimit.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label htmlFor={`conc-${tier.id}`} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Concurrent Connections
                        </label>
                        {isEditing ? (
                          <Input
                            id={`conc-${tier.id}`}
                            type="number"
                            min={1}
                            value={editDraft.concurrentConns}
                            onChange={(e) => {
                              setEditError(null);
                              setEditDraft({ ...editDraft, concurrentConns: e.target.value });
                            }}
                            className="h-8 font-mono tabular-nums"
                          />
                        ) : (
                          <div className="rounded-md bg-muted/50 p-2">
                            <span className="font-mono text-lg font-bold tabular-nums">{tier.concurrentConns.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label htmlFor={`quota-${tier.id}`} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Monthly Quota
                        </label>
                        {isEditing ? (
                          <Input
                            id={`quota-${tier.id}`}
                            type="number"
                            min={1}
                            value={editDraft.monthlyQuota}
                            onChange={(e) => {
                              setEditError(null);
                              setEditDraft({ ...editDraft, monthlyQuota: e.target.value });
                            }}
                            className="h-8 font-mono tabular-nums"
                          />
                        ) : (
                          <div className="rounded-md bg-muted/50 p-2">
                            <span className="font-mono text-lg font-bold tabular-nums">{tier.monthlyQuota.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {isEditing && editError ? (
                      <p className="mt-2 text-xs text-destructive" role="alert">{editError}</p>
                    ) : null}

                    <Separator className="my-4" />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">Overage Policy:</span>
                        <Badge
                          variant="outline"
                          className={cn("text-[10px] capitalize", overagePolicyClass(tier.overagePolicy))}
                        >
                          {tier.overagePolicy.replace("_", " ")}
                        </Badge>
                      </div>
                      {!isReadOnly && !isEditing && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openPolicyDialog(tier)}
                        >
                          <Settings2 className="me-1 h-3 w-3" /> Change Policy
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Create Rate-Limit Tier Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Rate-Limit Tier</DialogTitle>
            <DialogDescription>
              Define throughput ceilings, burst capacity, and overage enforcement for API gateway keys.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rl-name" className="text-xs">Tier name</Label>
              <Input
                id="rl-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. High-Frequency Partner"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rl-desc" className="text-xs">Description</Label>
              <Input
                id="rl-desc"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Intended tenants or bridge workload profile"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rl-rpm" className="text-xs">Requests / minute</Label>
                <Input id="rl-rpm" type="number" min={1} value={newReqPerMin} onChange={(e) => setNewReqPerMin(e.target.value)} className="font-mono tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rl-burst" className="text-xs">Burst limit</Label>
                <Input id="rl-burst" type="number" min={1} value={newBurstLimit} onChange={(e) => setNewBurstLimit(e.target.value)} className="font-mono tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rl-conc" className="text-xs">Concurrent connections</Label>
                <Input id="rl-conc" type="number" min={1} value={newConcurrent} onChange={(e) => setNewConcurrent(e.target.value)} className="font-mono tabular-nums" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rl-quota" className="text-xs">Monthly quota</Label>
                <Input id="rl-quota" type="number" min={1} value={newMonthlyQuota} onChange={(e) => setNewMonthlyQuota(e.target.value)} className="font-mono tabular-nums" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Overage enforcement policy</Label>
              <Select value={newOveragePolicy} onValueChange={(v) => setNewOveragePolicy(v as OveragePolicy)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OVERAGE_POLICY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleConfirmCreateTier} disabled={!newName.trim()}>Create Tier</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Update Overage Policy Dialog */}
      <Dialog open={policyTier !== null} onOpenChange={(open) => { if (!open) setPolicyTier(null); }}>
        <DialogContent className="max-w-lg">
          {policyTier && (
            <>
              <DialogHeader>
                <DialogTitle>Update Overage Policy — {policyTier.name}</DialogTitle>
                <DialogDescription>
                  Choose how the API gateway responds when a tenant on this tier exceeds its quota.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                {OVERAGE_POLICY_OPTIONS.map((opt) => {
                  const active = selectedPolicy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedPolicy(opt.value)}
                      className={cn(
                        "w-full rounded-lg border p-3 text-start transition-colors",
                        active ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{opt.label}</span>
                        {active && <Badge variant="default" className="text-[10px]">Selected</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{opt.summary}</p>
                    </button>
                  );
                })}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPolicyTier(null)}>Cancel</Button>
                <Button onClick={handleConfirmPolicy}>Apply Policy</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
