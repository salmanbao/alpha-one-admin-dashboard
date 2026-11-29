"use client";

/**
 * R10-A3 — Challenge Commercial Policy (operator-facing).
 *
 * Operator workbench over `challenge-commercial-policy-store`:
 *   • Free retry, size-change, fee-credit, refund policy configuration.
 *   • Coupon engine (create, enable/disable, validate & redeem).
 *   • Applied policies keyed by `${subject}:${challengeId}` with free retry & refund actions.
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tag, Plus, RefreshCw, CreditCard, Trash2, CheckCircle2 } from "lucide-react";
import {
  addCoupon,
  applyRefund,
  checkFreeRetryEligibility,
  consumeFreeRetry,
  getCommercialPolicies,
  getCommercialStats,
  redeemCoupon,
  removeCoupon,
  updateCommercialPolicy,
  updateCoupon,
  useChallengeCommercialVersion,
  type AppliedPolicy,
  type CouponConfig,
} from "@/lib/challenge-commercial-policy-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";

export function ChallengeCommercialPolicyPage() {
  const { runtime, user } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Operator";
  useChallengeCommercialVersion();

  const state = getCommercialPolicies();
  const stats = getCommercialStats();
  const appliedList = Object.values(state.appliedPolicies);

  // Create Coupon Dialog
  const [createCouponOpen, setCreateCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponDesc, setCouponDesc] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState("15");
  const [maxUses, setMaxUses] = useState("100");
  const [expiresAt, setExpiresAt] = useState("");

  // Redeem / Test Coupon Dialog
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemSubject, setRedeemSubject] = useState("Liam Vance");
  const [redeemChallengeId, setRedeemChallengeId] = useState("chal-100k-01");

  // Issue Free Retry Dialog
  const [retryOpen, setRetryOpen] = useState(false);
  const [retrySubject, setRetrySubject] = useState("Liam Vance");
  const [retryChallengeId, setRetryChallengeId] = useState("chal-100k-01");
  const [retryProfitPct, setRetryProfitPct] = useState("4.2");
  const [retryDrawdownPct, setRetryDrawdownPct] = useState("3.5");
  const [retryDays, setRetryDays] = useState("7");

  // Apply Refund Dialog
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundSubject, setRefundSubject] = useState("Liam Vance");
  const [refundChallengeId, setRefundChallengeId] = useState("chal-100k-01");
  const [refundAmount, setRefundAmount] = useState("499");

  const handleCreateCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = couponCode.trim().toUpperCase();
    if (!trimmedCode) {
      toast({ title: "Code required", description: "Enter a coupon code.", variant: "destructive" });
      return;
    }
    const val = Number(discountValue);
    const limit = Math.max(1, Number(maxUses) || 1);
    if (!Number.isFinite(val) || val <= 0) {
      toast({ title: "Invalid discount", description: "Discount must be greater than zero.", variant: "destructive" });
      return;
    }
    addCoupon(
      {
        code: trimmedCode,
        description: couponDesc.trim() || `${trimmedCode} commercial promo`,
        discountType,
        discountValue: val,
        maxUses: limit,
        expiresAt: expiresAt || undefined,
        applicablePrograms: [],
        enabled: true,
      },
      actor,
    );
    toast({ title: "Coupon created", description: `${trimmedCode} is now active.` });
    setCouponCode("");
    setCouponDesc("");
    setCreateCouponOpen(false);
  };

  const handleRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemCode.trim() || !redeemSubject.trim() || !redeemChallengeId.trim()) {
      toast({ title: "Missing fields", description: "Fill code, trader subject, and challenge ID.", variant: "destructive" });
      return;
    }
    const res = redeemCoupon(redeemCode.trim(), redeemSubject.trim(), redeemChallengeId.trim());
    if (!res.ok) {
      toast({ title: "Redemption rejected", description: res.error ?? "Invalid coupon", variant: "destructive" });
      return;
    }
    toast({ title: "Coupon redeemed", description: `Applied "${redeemCode.trim().toUpperCase()}" for ${redeemSubject}.` });
    setRedeemOpen(false);
  };

  const handleIssueRetry = (e: React.FormEvent) => {
    e.preventDefault();
    const check = checkFreeRetryEligibility(retrySubject.trim(), retryChallengeId.trim(), {
      profitPct: Number(retryProfitPct) || 0,
      drawdownPct: Number(retryDrawdownPct) || 0,
      tradingDays: Number(retryDays) || 0,
      breaches: 0,
    });
    if (!check.eligible) {
      toast({ title: "Not eligible for free retry", description: check.reason, variant: "destructive" });
      return;
    }
    const ok = consumeFreeRetry(retrySubject.trim(), retryChallengeId.trim(), actor);
    if (ok) {
      toast({ title: "Free retry issued", description: `Issued for ${retrySubject} (${retryChallengeId}).` });
      setRetryOpen(false);
    } else {
      toast({ title: "No retries remaining", variant: "destructive" });
    }
  };

  const handleApplyRefund = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ title: "Invalid amount", description: "Enter a positive refund amount.", variant: "destructive" });
      return;
    }
    const ok = applyRefund(refundSubject.trim(), refundChallengeId.trim(), amt, actor);
    if (ok) {
      toast({ title: "Refund applied", description: `${formatCurrency(amt, currency)} credited for ${refundSubject}.` });
      setRefundOpen(false);
    } else {
      toast({ title: "Refund ineligible", description: "Refund policy is disabled or already applied for this challenge.", variant: "destructive" });
    }
  };

  const couponCols: Column<CouponConfig>[] = [
    {
      key: "code",
      header: "Code",
      sortValue: (c) => c.code,
      cell: (c) => <span className="font-mono text-xs font-semibold">{c.code}</span>,
    },
    {
      key: "description",
      header: "Description",
      cell: (c) => <span className="text-xs text-muted-foreground">{c.description}</span>,
    },
    {
      key: "discount",
      header: "Discount",
      cell: (c) => (
        <Badge variant="outline" className="text-[10px]">
          {c.discountType === "percentage" ? `${c.discountValue}% off` : `${formatCurrency(c.discountValue, currency)} off`}
        </Badge>
      ),
    },
    {
      key: "uses",
      header: "Usage",
      numeric: true,
      cell: (c) => (
        <span className="text-xs tabular-nums">
          {c.currentUses} / {c.maxUses}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => (
        <StatusBadge tone={c.enabled ? "success" : "muted"}>
          {c.enabled ? "Active" : "Paused"}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (c) => (
        <div className="flex items-center justify-end gap-1.5">
          <Switch
            checked={c.enabled}
            aria-label={`Toggle coupon ${c.code}`}
            onCheckedChange={(v) => updateCoupon(c.id, { enabled: v }, actor)}
          />
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-destructive"
            aria-label={`Delete coupon ${c.code}`}
            onClick={() => removeCoupon(c.id, actor)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const appliedCols: Column<AppliedPolicy>[] = [
    { key: "subject", header: "Trader / Subject", sortValue: (p) => p.subject, cell: (p) => <span className="text-xs font-medium">{p.subject}</span> },
    { key: "challengeId", header: "Challenge ID", sortValue: (p) => p.challengeId, cell: (p) => <span className="font-mono text-xs">{p.challengeId}</span> },
    { key: "coupon", header: "Coupon", cell: (p) => p.couponApplied ? <Badge variant="secondary" className="font-mono text-[10px]">{p.couponApplied}</Badge> : <span className="text-xs text-muted-foreground">—</span> },
    { key: "freeRetries", header: "Retries Used / Left", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{p.freeRetriesUsed} / {p.freeRetriesRemaining}</span> },
    { key: "feeCredit", header: "Fee Credit", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{formatCurrency(p.feeCreditAmount, currency)}</span> },
    { key: "refund", header: "Refund", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{formatCurrency(p.refundAmount, currency)}</span> },
  ];

  return (
    <Page>
      <PageHeader
        title="Challenge Commercial Policies"
        description="Configure free retry, size-change, fee-credit, and refund rules alongside promo coupons."
        icon={Tag}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setRedeemOpen(true)}>
              <CheckCircle2 className="mr-1 h-4 w-4" /> Redeem Coupon
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRetryOpen(true)}>
              <RefreshCw className="mr-1 h-4 w-4" /> Issue Free Retry
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRefundOpen(true)}>
              <CreditCard className="mr-1 h-4 w-4" /> Apply Refund
            </Button>
            <Button size="sm" onClick={() => setCreateCouponOpen(true)}>
              <Plus className="mr-1 h-4 w-4" /> Create Coupon
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Coupons" value={stats.totalCoupons} />
          <MetricCard label="Active Coupons" value={stats.activeCoupons} tone="positive" />
          <MetricCard label="Free Retries Issued" value={stats.freeRetriesIssued} />
          <MetricCard label="Fee Credits / Refunds" value={`${stats.feeCreditsApplied} / ${stats.refundsApplied}`} />
        </div>

        {/* Rule switches & thresholds */}
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Free Retry Policy</span>
                <Switch
                  checked={state.freeRetryPolicy.enabled}
                  aria-label="Enable free retry policy"
                  onCheckedChange={(v) => updateCommercialPolicy("freeRetryPolicy", { enabled: v }, actor)}
                />
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-muted-foreground">Max Retries</p>
                <p className="font-semibold tabular-nums">{state.freeRetryPolicy.maxFreeRetries}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Cooldown</p>
                <p className="font-semibold tabular-nums">{state.freeRetryPolicy.cooldownDays} days</p>
              </div>
              <div>
                <p className="text-muted-foreground">Min Profit / Max DD</p>
                <p className="font-semibold tabular-nums">
                  +{state.freeRetryPolicy.conditions.minProfitPct}% / {state.freeRetryPolicy.conditions.maxDrawdownPct}%
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Min Trading Days</p>
                <p className="font-semibold tabular-nums">{state.freeRetryPolicy.conditions.minTradingDays} days</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Fee Credit &amp; First-Payout Refund</span>
                <Switch
                  checked={state.refundPolicy.enabled}
                  aria-label="Enable refund policy"
                  onCheckedChange={(v) => updateCommercialPolicy("refundPolicy", { enabled: v }, actor)}
                />
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-muted-foreground">Fee Credit Rate</p>
                <p className="font-semibold tabular-nums">
                  {state.feeCreditPolicy.creditPct}% (up to {formatCurrency(state.feeCreditPolicy.maxCreditAmount ?? 0, currency)})
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Refund Rate &amp; Timing</p>
                <p className="font-semibold tabular-nums">
                  {state.refundPolicy.refundPct}% ({state.refundPolicy.timing})
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Size Upgrades</p>
                <p className="font-semibold">
                  {state.sizeChangePolicy.allowUpgrade ? `Up to ${state.sizeChangePolicy.maxChangePct}%` : "Disabled"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Fee Credit Trigger</p>
                <p className="font-semibold">{state.feeCreditPolicy.applicationTiming}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Coupons table */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Promo Coupons ({state.coupons.length})</h2>
            <Button size="sm" variant="outline" onClick={() => setCreateCouponOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Coupon
            </Button>
          </div>
          <DataTable
            columns={couponCols}
            data={state.coupons}
            rowKey={(c) => c.id}
            searchableText={(c) => `${c.code} ${c.description}`}
            pageSize={6}
            emptyTitle="No coupons configured"
            emptyDescription="Create a promo code for challenge checkout discounts."
          />
        </section>

        {/* Applied policies ledger */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Applied Commercial Policies ({appliedList.length})</h2>
          <DataTable
            columns={appliedCols}
            data={appliedList}
            rowKey={(p) => `${p.subject}:${p.challengeId}`}
            searchableText={(p) => `${p.subject} ${p.challengeId} ${p.couponApplied ?? ""}`}
            pageSize={8}
            emptyTitle="No policy applications yet"
            emptyDescription="Coupon redemptions, free retries, fee credits, and refunds appear here."
          />
        </section>
      </PageContent>

      {/* Create Coupon Modal */}
      <Dialog open={createCouponOpen} onOpenChange={setCreateCouponOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Commercial Coupon</DialogTitle>
            <DialogDescription>Issue a discount code redeemable on challenge checkout.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCoupon} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="coupon-code">Code</Label>
              <Input id="coupon-code" placeholder="ALPHA25" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="coupon-desc">Description</Label>
              <Input id="coupon-desc" placeholder="25% off $100K 2-Step Evaluation" value={couponDesc} onChange={(e) => setCouponDesc(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Discount Type</Label>
                <Select value={discountType} onValueChange={(v) => setDiscountType(v as "percentage" | "fixed")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage (%)</SelectItem>
                    <SelectItem value="fixed">Fixed ({currency})</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="coupon-val">Value</Label>
                <Input id="coupon-val" type="number" min="1" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="coupon-max-uses">Max Uses</Label>
                <Input id="coupon-max-uses" type="number" min="1" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="coupon-expires">Expires (optional)</Label>
                <Input id="coupon-expires" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateCouponOpen(false)}>Cancel</Button>
              <Button type="submit">Create Coupon</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Redeem Coupon Modal */}
      <Dialog open={redeemOpen} onOpenChange={setRedeemOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Redeem Coupon for Challenge</DialogTitle>
            <DialogDescription>Validate and apply an active coupon to a trader challenge.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRedeem} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="redeem-code">Coupon Code</Label>
              <Input id="redeem-code" placeholder="ALPHA25" value={redeemCode} onChange={(e) => setRedeemCode(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="redeem-subject">Trader Name / ID</Label>
              <Input id="redeem-subject" value={redeemSubject} onChange={(e) => setRedeemSubject(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="redeem-challenge">Challenge ID</Label>
              <Input id="redeem-challenge" value={redeemChallengeId} onChange={(e) => setRedeemChallengeId(e.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRedeemOpen(false)}>Cancel</Button>
              <Button type="submit">Redeem</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Issue Free Retry Modal */}
      <Dialog open={retryOpen} onOpenChange={setRetryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Free Retry</DialogTitle>
            <DialogDescription>Verifies policy eligibility and cooldown before issuing a free retry.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueRetry} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="retry-subject">Trader Name / ID</Label>
              <Input id="retry-subject" value={retrySubject} onChange={(e) => setRetrySubject(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="retry-challenge">Challenge ID</Label>
              <Input id="retry-challenge" value={retryChallengeId} onChange={(e) => setRetryChallengeId(e.target.value)} required />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="retry-profit">Profit %</Label>
                <Input id="retry-profit" type="number" step="0.1" value={retryProfitPct} onChange={(e) => setRetryProfitPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="retry-dd">Drawdown %</Label>
                <Input id="retry-dd" type="number" step="0.1" value={retryDrawdownPct} onChange={(e) => setRetryDrawdownPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="retry-days">Days</Label>
                <Input id="retry-days" type="number" value={retryDays} onChange={(e) => setRetryDays(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRetryOpen(false)}>Cancel</Button>
              <Button type="submit">Issue Free Retry</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Apply Refund Modal */}
      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Apply First-Payout Fee Refund</DialogTitle>
            <DialogDescription>Records a challenge fee refund up to the configured policy cap.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleApplyRefund} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="refund-subject">Trader Name / ID</Label>
              <Input id="refund-subject" value={refundSubject} onChange={(e) => setRefundSubject(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="refund-challenge">Challenge ID</Label>
              <Input id="refund-challenge" value={refundChallengeId} onChange={(e) => setRefundChallengeId(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="refund-amt">Amount ({currency})</Label>
              <Input id="refund-amt" type="number" min="1" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
              <Button type="submit">Apply Refund</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}