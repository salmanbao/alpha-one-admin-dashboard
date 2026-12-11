"use client";

/**
 * Rate Limits Page — API rate limit configuration (M21 API Gateway).
 *
 * Stitch screen: (new)
 * Tier 1 — Per-plan tier rate limit editor (requests/min, burst, concurrent).
 *
 * P0-4: tier edits / Create Tier / Change Policy persist under
 * pfaas:platform-admin:rate-limits. Acceptance test: action → reload →
 * state + audit row + toast agree.
 */

import { useState, useMemo } from "react";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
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
} from "lucide-react";
import { useRateLimitTiers, updateTier, createTier, changeTierPolicy, type RateLimitTier } from "@/lib/platform/rate-limits-store";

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

const overagePolicyColors: Record<string, string> = {
  throttle: "#705c30",
  bill: "#4a7c59",
  hard_stop: "#b83230",
};

const statusTones: Record<string, "success" | "warning" | "danger"> = {
  active: "success",
  deprecated: "warning",
  disabled: "danger",
};

export function RateLimitsPage() {
  const { navigate } = usePlatform();
  const rateLimitTiers = useRateLimitTiers();
  const [editingTier, setEditingTier] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, Record<string, number | string>>>({});

  // Create Tier dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newReqPerMin, setNewReqPerMin] = useState(250);
  const [newBurstLimit, setNewBurstLimit] = useState(60);
  const [newConcurrent, setNewConcurrent] = useState(20);
  const [newMonthlyQuota, setNewMonthlyQuota] = useState(100000);
  const [newOveragePolicy, setNewOveragePolicy] = useState<OveragePolicy>("throttle");

  // Change Policy dialog state
  const [policyTier, setPolicyTier] = useState<RateLimitTier | null>(null);
  const [selectedPolicy, setSelectedPolicy] = useState<OveragePolicy>("throttle");

  const startEdit = (tierId: string, tier: RateLimitTier) => {
    setEditingTier(tierId);
    setEditValues({
      [tierId]: {
        requestsPerMin: tier.requestsPerMin,
        burstLimit: tier.burstLimit,
        concurrentConns: tier.concurrentConns,
        monthlyQuota: tier.monthlyQuota,
      },
    });
  };

  const cancelEdit = () => {
    setEditingTier(null);
    setEditValues({});
  };

  const saveEdit = (tierId: string) => {
    const values = editValues[tierId];
    const tier = rateLimitTiers.find((t) => t.id === tierId);
    if (!tier || !values) return;
    updateTier({
      ...tier,
      requestsPerMin: Number(values.requestsPerMin ?? tier.requestsPerMin),
      burstLimit: Number(values.burstLimit ?? tier.burstLimit),
      concurrentConns: Number(values.concurrentConns ?? tier.concurrentConns),
      monthlyQuota: Number(values.monthlyQuota ?? tier.monthlyQuota),
    });
    toast({
      title: "Rate limits saved",
      description: `${tier.name}: ${values.requestsPerMin} req/min, ${values.burstLimit} burst, ${values.concurrentConns} concurrent, ${values.monthlyQuota} monthly.`,
    });
    setEditingTier(null);
    setEditValues({});
  };

  const updateValue = (tierId: string, field: string, value: string) => {
    setEditValues((prev) => ({
      ...prev,
      [tierId]: {
        ...prev[tierId],
        [field]: value === "" ? 0 : Number(value),
      },
    }));
  };

  const openCreateTier = () => {
    setNewName("");
    setNewDescription("");
    setNewReqPerMin(250);
    setNewBurstLimit(60);
    setNewConcurrent(20);
    setNewMonthlyQuota(100000);
    setNewOveragePolicy("throttle");
    setCreateOpen(true);
  };

  const handleConfirmCreateTier = () => {
    if (!newName.trim()) {
      toast({ title: "Tier name required", description: "Provide a name for the rate-limit tier.", variant: "destructive" });
      return;
    }
    const created = createTier({
      name: newName.trim(),
      description: newDescription.trim() || "Configured API gateway throughput tier",
      requestsPerMin: Math.max(1, Number(newReqPerMin) || 60),
      burstLimit: Math.max(1, Number(newBurstLimit) || 10),
      concurrentConns: Math.max(1, Number(newConcurrent) || 5),
      monthlyQuota: Math.max(100, Number(newMonthlyQuota) || 10000),
      overagePolicy: newOveragePolicy,
      status: "active",
    });
    toast({ title: "Tier created", description: `${created.name} added (${created.requestsPerMin} req/min, ${created.overagePolicy.replace("_", " ")}).` });
    setCreateOpen(false);
  };

  const openPolicyDialog = (tier: RateLimitTier) => {
    setPolicyTier(tier);
    setSelectedPolicy(tier.overagePolicy);
  };

  const handleConfirmPolicy = () => {
    if (!policyTier) return;
    changeTierPolicy(policyTier.id, selectedPolicy);
    toast({
      title: "Overage policy updated",
      description: `${policyTier.name} → ${selectedPolicy.replace("_", " ")}.`,
    });
    setPolicyTier(null);
  };

  const stats = useMemo(() => ({
    total: rateLimitTiers.length,
    active: rateLimitTiers.filter((t) => t.status === "active").length,
    avgReqPerMin: rateLimitTiers.length ? Math.round(rateLimitTiers.reduce((s, t) => s + t.requestsPerMin, 0) / rateLimitTiers.length) : 0,
    avgMonthlyQuota: rateLimitTiers.length ? Math.round(rateLimitTiers.reduce((s, t) => s + t.monthlyQuota, 0) / rateLimitTiers.length) : 0,
  }), [rateLimitTiers]);

  return (
    <Page>
      <PageHeader
        title="API Rate Limits"
        description="Configure per-tier rate limits and quotas."
        icon={Lock}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("api-keys")}>
              <Key className="mr-1 h-4 w-4" /> API Keys
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("api-analytics")}>
              <Activity className="mr-1 h-4 w-4" /> API Analytics
            </Button>
            <Button size="sm" onClick={openCreateTier}>
              <Zap className="mr-1 h-4 w-4" /> Create Tier
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => undefined}
          hasData={true}
          loadingLabel="Loading rate limit tiers…"
        >
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Total Tiers" value={stats.total} icon={Gauge} />
          <MetricCard label="Active Tiers" value={stats.active} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Avg Req/Min" value={stats.avgReqPerMin} icon={Activity} />
          <MetricCard label="Avg Monthly Quota" value={stats.avgMonthlyQuota.toLocaleString()} icon={Clock} />
        </div>

        {/* Tier cards */}
        <div className="grid gap-4">
          {rateLimitTiers.map((tier) => (
            <Card key={tier.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gauge className="h-5 w-5 text-muted-foreground" />
                    <h2 className="text-lg font-semibold">{tier.name}</h2>
                    <StatusBadge tone={statusTones[tier.status]}>{tier.status}</StatusBadge>
                  </div>
                  <div className="flex items-center gap-2">
                    {editingTier === tier.id ? (
                      <>
                        <Button size="sm" variant="ghost" onClick={cancelEdit}>Cancel</Button>
                        <Button size="sm" onClick={() => saveEdit(tier.id)}>
                          <Save className="mr-1 h-3 w-3" /> Save
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => startEdit(tier.id, tier)}>
                        <Settings2 className="mr-1 h-3 w-3" /> Edit
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{tier.description}</p>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Requests/Min</label>
                    {editingTier === tier.id ? (
                      <Input
                        type="number"
                        value={editValues[tier.id]?.requestsPerMin ?? tier.requestsPerMin}
                        onChange={(e) => updateValue(tier.id, "requestsPerMin", e.target.value)}
                        className="h-8"
                      />
                    ) : (
                      <div className="rounded-md bg-muted/50 p-2">
                        <span className="text-lg font-bold">{tier.requestsPerMin.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Burst Limit</label>
                    {editingTier === tier.id ? (
                      <Input
                        type="number"
                        value={editValues[tier.id]?.burstLimit ?? tier.burstLimit}
                        onChange={(e) => updateValue(tier.id, "burstLimit", e.target.value)}
                        className="h-8"
                      />
                    ) : (
                      <div className="rounded-md bg-muted/50 p-2">
                        <span className="text-lg font-bold">{tier.burstLimit.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Concurrent Connections</label>
                    {editingTier === tier.id ? (
                      <Input
                        type="number"
                        value={editValues[tier.id]?.concurrentConns ?? tier.concurrentConns}
                        onChange={(e) => updateValue(tier.id, "concurrentConns", e.target.value)}
                        className="h-8"
                      />
                    ) : (
                      <div className="rounded-md bg-muted/50 p-2">
                        <span className="text-lg font-bold">{tier.concurrentConns}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Monthly Quota</label>
                    {editingTier === tier.id ? (
                      <Input
                        type="number"
                        value={editValues[tier.id]?.monthlyQuota ?? tier.monthlyQuota}
                        onChange={(e) => updateValue(tier.id, "monthlyQuota", e.target.value)}
                        className="h-8"
                      />
                    ) : (
                      <div className="rounded-md bg-muted/50 p-2">
                        <span className="text-lg font-bold">{tier.monthlyQuota.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </div>

                <Separator className="my-4" />

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">Overage Policy:</span>
                    <Badge
                      variant="outline"
                      className="text-[10px] capitalize"
                      style={{ borderColor: overagePolicyColors[tier.overagePolicy], color: overagePolicyColors[tier.overagePolicy] }}
                    >
                      {tier.overagePolicy.replace("_", " ")}
                    </Badge>
                  </div>
                  {editingTier !== tier.id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openPolicyDialog(tier)}
                    >
                      <Settings2 className="mr-1 h-3 w-3" /> Change Policy
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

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
                  <Input id="rl-rpm" type="number" min={1} value={newReqPerMin} onChange={(e) => setNewReqPerMin(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rl-burst" className="text-xs">Burst limit</Label>
                  <Input id="rl-burst" type="number" min={1} value={newBurstLimit} onChange={(e) => setNewBurstLimit(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rl-conc" className="text-xs">Concurrent connections</Label>
                  <Input id="rl-conc" type="number" min={1} value={newConcurrent} onChange={(e) => setNewConcurrent(Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rl-quota" className="text-xs">Monthly quota</Label>
                  <Input id="rl-quota" type="number" min={100} value={newMonthlyQuota} onChange={(e) => setNewMonthlyQuota(Number(e.target.value))} />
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
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          active ? "border-primary bg-primary/5" : "hover:bg-muted/40"
                        }`}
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
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}