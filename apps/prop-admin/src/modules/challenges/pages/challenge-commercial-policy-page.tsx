"use client";

/**
 * R10-A3 — Challenge Commercial Policy (operator-facing).
 *
 * Operator workbench over `challenge-commercial-policy-store`:
 *   • Free retry, size-change, fee-credit, refund policy configuration.
 *   • Coupon engine (create, enable/disable, validate & redeem).
 *   • Applied policies keyed by `${subject}:${challengeId}` with free retry & refund actions.
 */

import { useMemo, useState } from "react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tag, Plus, RefreshCw, CreditCard, Trash2, CheckCircle2, GitBranch, ShieldCheck, Pencil } from "lucide-react";
import type { ChallengeRuleSpec } from "@pfaas/platform-core";
import { getTenantAccounts, getTenantBreaches } from "@/lib/platform/mock-data";
import { effectiveBreachStatus } from "@/modules/risk/breach-store";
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
import {
  compareRuleVersions,
  getRuleVersions,
  publishNewRuleVersion,
  useRuleVersioningVersion,
} from "@/lib/rule-versioning-store";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";

export function ChallengeCommercialPolicyPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Operator";
  useChallengeCommercialVersion();
  useRuleVersioningVersion();

  const state = getCommercialPolicies();
  const stats = getCommercialStats();
  const appliedList = Object.values(state.appliedPolicies);
  const ruleVersions = getRuleVersions();
  const tenantAccounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const tenantBreaches = useMemo(() => getTenantBreaches(tid), [tid]);

  // Editable Policy Thresholds Modal
  const [editPoliciesOpen, setEditPoliciesOpen] = useState(false);
  const [polMaxRetries, setPolMaxRetries] = useState(String(state.freeRetryPolicy.maxFreeRetries));
  const [polCooldownDays, setPolCooldownDays] = useState(String(state.freeRetryPolicy.cooldownDays));
  const [polMinProfitPct, setPolMinProfitPct] = useState(String(state.freeRetryPolicy.conditions.minProfitPct));
  const [polMaxDdPct, setPolMaxDdPct] = useState(String(state.freeRetryPolicy.conditions.maxDrawdownPct));
  const [polMinDays, setPolMinDays] = useState(String(state.freeRetryPolicy.conditions.minTradingDays));
  const [polFeeCreditPct, setPolFeeCreditPct] = useState(String(state.feeCreditPolicy.creditPct));
  const [polFeeCreditCap, setPolFeeCreditCap] = useState(String(state.feeCreditPolicy.maxCreditAmount ?? 500));
  const [polRefundPct, setPolRefundPct] = useState(String(state.refundPolicy.refundPct));

  const openEditPolicies = () => {
    setPolMaxRetries(String(state.freeRetryPolicy.maxFreeRetries));
    setPolCooldownDays(String(state.freeRetryPolicy.cooldownDays));
    setPolMinProfitPct(String(state.freeRetryPolicy.conditions.minProfitPct));
    setPolMaxDdPct(String(state.freeRetryPolicy.conditions.maxDrawdownPct));
    setPolMinDays(String(state.freeRetryPolicy.conditions.minTradingDays));
    setPolFeeCreditPct(String(state.feeCreditPolicy.creditPct));
    setPolFeeCreditCap(String(state.feeCreditPolicy.maxCreditAmount ?? 500));
    setPolRefundPct(String(state.refundPolicy.refundPct));
    setEditPoliciesOpen(true);
  };

  const handleSavePolicies = (e: React.FormEvent) => {
    e.preventDefault();
    updateCommercialPolicy(
      "freeRetryPolicy",
      {
        maxFreeRetries: Math.max(0, Math.min(10, Number(polMaxRetries) || 0)),
        cooldownDays: Math.max(0, Math.min(90, Number(polCooldownDays) || 0)),
        conditions: {
          ...state.freeRetryPolicy.conditions,
          minProfitPct: Math.max(0, Math.min(50, Number(polMinProfitPct) || 0)),
          maxDrawdownPct: Math.max(0.5, Math.min(30, Number(polMaxDdPct) || 5)),
          minTradingDays: Math.max(0, Math.min(60, Number(polMinDays) || 0)),
        },
      },
      actor,
    );
    updateCommercialPolicy(
      "feeCreditPolicy",
      {
        creditPct: Math.max(0, Math.min(100, Number(polFeeCreditPct) || 0)),
        maxCreditAmount: Math.max(0, Number(polFeeCreditCap) || 0),
      },
      actor,
    );
    updateCommercialPolicy(
      "refundPolicy",
      {
        refundPct: Math.max(0, Math.min(100, Number(polRefundPct) || 0)),
      },
      actor,
    );
    setEditPoliciesOpen(false);
    toast({
      title: "Commercial thresholds updated",
      description: "Free Retry, Fee Credit, and First-Payout Refund thresholds persisted.",
    });
  };

  // Delete coupon confirmation
  const [deleteCouponTarget, setDeleteCouponTarget] = useState<CouponConfig | null>(null);

  // Rule Versioning Dialog & Diff state
  const [publishVersionOpen, setPublishVersionOpen] = useState(false);
  const [diffFromId, setDiffFromId] = useState(ruleVersions[1]?.id ?? ruleVersions[0]?.id ?? "");
  const [diffToId, setDiffToId] = useState(ruleVersions[0]?.id ?? "");
  const [rvProgramId, setRvProgramId] = useState("eval-2step-100k");
  const [rvDrawdownBasis, setRvDrawdownBasis] = useState<ChallengeRuleSpec["drawdownBasis"]>("static_equity");
  const [rvDailyLoss, setRvDailyLoss] = useState("5");
  const [rvMaxDd, setRvMaxDd] = useState("10");
  const [rvTarget1, setRvTarget1] = useState("8");
  const [rvConsistency, setRvConsistency] = useState("35");
  const [rvMinDays, setRvMinDays] = useState("4");
  const [rvMaxLots, setRvMaxLots] = useState("20");
  const [rvPrice, setRvPrice] = useState("529");
  const [rvNews, setRvNews] = useState(true);
  const [rvWeekend, setRvWeekend] = useState(true);
  const [rvEa, setRvEa] = useState(true);
  const [rvCopy, setRvCopy] = useState(false);
  const [rvChangeNote, setRvChangeNote] = useState("");

  const activeDiffs = compareRuleVersions(diffFromId, diffToId);

  const handlePublishRuleVersion = (e: React.FormEvent) => {
    e.preventDefault();
    const progName =
      rvProgramId === "eval-1step-100k" ? "$100K 1-Step Express" : "$100K 2-Step Pro";
    const res = publishNewRuleVersion({
      programId: rvProgramId,
      programName: progName,
      actor,
      changeNote: rvChangeNote,
      spec: {
        phases: rvProgramId === "eval-1step-100k" ? 1 : 2,
        phase1TargetPct: Number(rvTarget1) || 8,
        phase2TargetPct: rvProgramId === "eval-1step-100k" ? 0 : 5,
        dailyLossPct: Number(rvDailyLoss) || 5,
        maxDrawdownPct: Number(rvMaxDd) || 10,
        drawdownBasis: rvDrawdownBasis,
        consistencyMaxDayPct: Number(rvConsistency) || 35,
        newsTradingAllowed: rvNews,
        weekendHoldingAllowed: rvWeekend,
        eaAllowed: rvEa,
        copyTradingAllowed: rvCopy,
        minTradingDays: Number(rvMinDays) || 4,
        maxLotSize: Number(rvMaxLots) || 20,
        basePriceUsd: Number(rvPrice) || 529,
        addonsEnabled: ["90% Profit Split", "No Time Limit", "1-Click Reset Protection"],
      },
    });
    if (!res.ok) {
      toast({ title: "Cannot publish rule version", description: res.error, variant: "destructive" });
      return;
    }
    recordAudit({
      action: "Published challenge rule version",
      entity: "challenge-rule-version",
      entityId: res.version.id,
      summary: `Published ${res.version.programName} ${res.version.version} — existing accounts grandfathered (${rvChangeNote.trim()}).`,
      severity: "warning",
      module: "challenges",
    });
    setDiffToId(res.version.id);
    setRvChangeNote("");
    setPublishVersionOpen(false);
    toast({
      title: `Published ${res.version.programName} ${res.version.version}`,
      description: "New checkouts use this version; existing active accounts stay grandfathered.",
    });
  };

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

  // Issue Free Retry Dialog — backed by real trader account selector
  const [retryOpen, setRetryOpen] = useState(false);
  const [retryAccountId, setRetryAccountId] = useState(() => tenantAccounts[0]?.id ?? "");

  const selectedRetryAccount = useMemo(
    () => tenantAccounts.find((a) => a.id === retryAccountId) ?? tenantAccounts[0] ?? null,
    [tenantAccounts, retryAccountId],
  );
  const selectedRetryMetrics = useMemo(() => {
    if (!selectedRetryAccount) {
      return { profitPct: 0, drawdownPct: 0, tradingDays: 0, breaches: 0 };
    }
    const rawProfitPct = ((selectedRetryAccount.equity - selectedRetryAccount.balance) / Math.max(1, selectedRetryAccount.balance)) * 100;
    const profitPct = Number(Math.max(0, rawProfitPct).toFixed(2));
    const drawdownPct = Number(Math.max(0, -rawProfitPct).toFixed(2));
    const tradingDays = selectedRetryAccount.createdAt
      ? Math.max(1, Math.min(30, Math.floor((Date.now() - new Date(selectedRetryAccount.createdAt).getTime()) / (24 * 60 * 60 * 1000))))
      : 7;
    const breaches = tenantBreaches.filter(
      (b) => b.accountId === selectedRetryAccount.id && effectiveBreachStatus(b) === "open",
    ).length;
    return { profitPct, drawdownPct, tradingDays, breaches };
  }, [selectedRetryAccount, tenantBreaches]);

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
    if (discountType === "percentage" && val > 100) {
      toast({ title: "Percentage exceeds 100%", description: "Percentage coupons cannot exceed 100%.", variant: "destructive" });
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
    if (!selectedRetryAccount) {
      toast({ title: "Select a trader account", description: "No tenant trading account selected.", variant: "destructive" });
      return;
    }
    const subject = selectedRetryAccount.traderName;
    const chalId = selectedRetryAccount.login;
    const check = checkFreeRetryEligibility(subject, chalId, selectedRetryMetrics);
    if (!check.eligible) {
      toast({ title: "Not eligible for free retry", description: check.reason, variant: "destructive" });
      return;
    }
    const ok = consumeFreeRetry(subject, chalId, actor);
    if (ok) {
      toast({ title: "Free retry issued", description: `Issued for ${subject} (${chalId}).` });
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
            onClick={() => setDeleteCouponTarget(c)}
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Free Retry Policy</span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={openEditPolicies}>
                    <Pencil className="mr-1 h-3 w-3" /> Edit Thresholds
                  </Button>
                  <Switch
                    checked={state.freeRetryPolicy.enabled}
                    aria-label="Enable free retry policy"
                    onCheckedChange={(v) => updateCommercialPolicy("freeRetryPolicy", { enabled: v }, actor)}
                  />
                </div>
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Fee Credit &amp; First-Payout Refund</span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={openEditPolicies}>
                    <Pencil className="mr-1 h-3 w-3" /> Edit Thresholds
                  </Button>
                  <Switch
                    checked={state.refundPolicy.enabled}
                    aria-label="Enable refund policy"
                    onCheckedChange={(v) => updateCommercialPolicy("refundPolicy", { enabled: v }, actor)}
                  />
                </div>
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

        {/* Immutable Rule Versioning & Grandfathering */}
        <section className="rounded-lg border bg-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <GitBranch className="h-4 w-4 text-primary" />
                Challenge Rule Versioning &amp; Grandfathering ({ruleVersions.length} snapshots)
              </h2>
              <p className="text-xs text-muted-foreground">
                Publishing a rule change snapshots a new immutable version for new signups while active accounts remain pinned to their original version.
              </p>
            </div>
            <Button size="sm" onClick={() => setPublishVersionOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Publish New Version
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {ruleVersions.map((rv) => (
              <div key={rv.id} className="rounded-lg border p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">{rv.programName}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{rv.version} · {rv.createdAt.slice(0, 10)}</div>
                  </div>
                  <StatusBadge tone={rv.status === "active_default" ? "success" : "info"}>
                    {rv.status === "active_default" ? "Active Default" : "Grandfathered"}
                  </StatusBadge>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{rv.changeNote}</p>
                <div className="grid grid-cols-2 gap-1.5 rounded bg-muted/40 p-2 font-mono text-[11px]">
                  <span>Target: {rv.spec.phase1TargetPct}%{rv.spec.phase2TargetPct > 0 ? `/${rv.spec.phase2TargetPct}%` : ""}</span>
                  <span>DD: {rv.spec.dailyLossPct}%/{rv.spec.maxDrawdownPct}%</span>
                  <span>Type: {rv.spec.drawdownBasis.replace("_", " ")}</span>
                  <span>Consist: ≤{rv.spec.consistencyMaxDayPct}%</span>
                  <span>Min Days: {rv.spec.minTradingDays}d</span>
                  <span>Max Lots: {rv.spec.maxLotSize}</span>
                </div>
                <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <strong className="text-foreground tabular-nums">{rv.pinnedActiveAccounts}</strong> pinned accounts
                  </span>
                  <span>{rv.spec.newsTradingAllowed ? "News OK" : "No News"} · {rv.spec.eaAllowed ? "EA OK" : "No EA"}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Version Diff Inspector</span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Baseline rule version"
                  value={diffFromId}
                  onChange={(e) => setDiffFromId(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {ruleVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.programName} {v.version}
                    </option>
                  ))}
                </select>
                <span className="text-muted-foreground">→</span>
                <select
                  aria-label="Target rule version"
                  value={diffToId}
                  onChange={(e) => setDiffToId(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {ruleVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.programName} {v.version}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {activeDiffs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No rule parameter differences between the two selected snapshots.</p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {activeDiffs.map((d) => (
                  <div key={d.field} className="rounded border bg-background px-2.5 py-1.5 text-[11px]">
                    <div className="font-medium text-foreground">{d.label}</div>
                    <div className="font-mono text-muted-foreground">
                      <span className="line-through">{d.previous}</span> →{" "}
                      <span className="font-semibold text-primary">{d.next}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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

      {/* Publish New Rule Version Modal */}
      <Dialog open={publishVersionOpen} onOpenChange={setPublishVersionOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Publish Immutable Rule Version</DialogTitle>
            <DialogDescription>
              Creates a new active version for future signups. Existing accounts remain grandfathered on their prior rule snapshot.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePublishRuleVersion} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="rv-program">Challenge Program</Label>
                <select
                  id="rv-program"
                  value={rvProgramId}
                  onChange={(e) => setRvProgramId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="eval-2step-100k">$100K 2-Step Pro</option>
                  <option value="eval-1step-100k">$100K 1-Step Express</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-dd-type">Drawdown Type</Label>
                <select
                  id="rv-dd-type"
                  value={rvDrawdownBasis}
                  onChange={(e) => setRvDrawdownBasis(e.target.value as ChallengeRuleSpec["drawdownBasis"])}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="static_equity">Static (Equity-Based)</option>
                  <option value="static_balance">Static (Balance-Based)</option>
                  <option value="trailing_eod">Trailing (End-of-Day)</option>
                  <option value="trailing_equity">Trailing (Intraday Equity)</option>
                  <option value="trailing_balance">Trailing (Balance)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="rv-t1">Phase 1 Target %</Label>
                <Input id="rv-t1" type="number" step="0.5" value={rvTarget1} onChange={(e) => setRvTarget1(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-daily">Daily Loss %</Label>
                <Input id="rv-daily" type="number" step="0.5" value={rvDailyLoss} onChange={(e) => setRvDailyLoss(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-maxdd">Max DD %</Label>
                <Input id="rv-maxdd" type="number" step="0.5" value={rvMaxDd} onChange={(e) => setRvMaxDd(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div className="space-y-1">
                <Label htmlFor="rv-cons">Consistency %</Label>
                <Input id="rv-cons" type="number" value={rvConsistency} onChange={(e) => setRvConsistency(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-days">Min Days</Label>
                <Input id="rv-days" type="number" value={rvMinDays} onChange={(e) => setRvMinDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-lots">Max Lots</Label>
                <Input id="rv-lots" type="number" value={rvMaxLots} onChange={(e) => setRvMaxLots(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-price">Fee ($)</Label>
                <Input id="rv-price" type="number" value={rvPrice} onChange={(e) => setRvPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-md border p-2.5 text-xs">
              <label className="flex items-center justify-between">
                <span>News Trading</span>
                <Switch checked={rvNews} onCheckedChange={setRvNews} />
              </label>
              <label className="flex items-center justify-between">
                <span>Weekend Holding</span>
                <Switch checked={rvWeekend} onCheckedChange={setRvWeekend} />
              </label>
              <label className="flex items-center justify-between">
                <span>EA / Bots Allowed</span>
                <Switch checked={rvEa} onCheckedChange={setRvEa} />
              </label>
              <label className="flex items-center justify-between">
                <span>Copy Trading</span>
                <Switch checked={rvCopy} onCheckedChange={setRvCopy} />
              </label>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rv-note">Mandatory Change Note (audited)</Label>
              <Input
                id="rv-note"
                placeholder="e.g. Adjusted consistency to 30% for Q1 risk posture"
                value={rvChangeNote}
                onChange={(e) => setRvChangeNote(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPublishVersionOpen(false)}>Cancel</Button>
              <Button type="submit">Publish Version &amp; Grandfather Active</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
                <Label htmlFor="coupon-val">
                  Value {discountType === "percentage" ? "(1–100%)" : `(${currency})`}
                </Label>
                <Input
                  id="coupon-val"
                  type="number"
                  min="1"
                  max={discountType === "percentage" ? "100" : undefined}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  required
                />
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

      {/* Issue Free Retry Modal — wired to real tenant account selector */}
      <Dialog open={retryOpen} onOpenChange={setRetryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Free Retry</DialogTitle>
            <DialogDescription>Select a real trader account to check live policy eligibility before issuing a free retry.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueRetry} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="retry-account-select">Trader Account</Label>
              <select
                id="retry-account-select"
                value={selectedRetryAccount?.id ?? ""}
                onChange={(e) => setRetryAccountId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                {tenantAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.traderName} · {acc.login} ({acc.phase} · {acc.status})
                  </option>
                ))}
              </select>
            </div>
            {selectedRetryAccount ? (
              <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-2.5 text-xs">
                <div>
                  <span className="text-muted-foreground">Live Profit:</span>{" "}
                  <strong className="font-mono">+{selectedRetryMetrics.profitPct}%</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Drawdown:</span>{" "}
                  <strong className="font-mono">{selectedRetryMetrics.drawdownPct}%</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Trading Days:</span>{" "}
                  <strong className="font-mono">{selectedRetryMetrics.tradingDays}d</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Open Breaches:</span>{" "}
                  <strong className="font-mono">{selectedRetryMetrics.breaches}</strong>
                </div>
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRetryOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!selectedRetryAccount}>Issue Free Retry</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Policy Thresholds Modal */}
      <Dialog open={editPoliciesOpen} onOpenChange={setEditPoliciesOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Commercial Policy Thresholds</DialogTitle>
            <DialogDescription>
              Configure Free Retry qualification limits, Fee Credit rates, and First-Payout Refund percentage.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePolicies} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="pol-max-retries" className="text-xs">Max Free Retries</Label>
                <Input id="pol-max-retries" type="number" min="0" max="10" value={polMaxRetries} onChange={(e) => setPolMaxRetries(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-cooldown" className="text-xs">Retry Cooldown (days)</Label>
                <Input id="pol-cooldown" type="number" min="0" max="90" value={polCooldownDays} onChange={(e) => setPolCooldownDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-min-profit" className="text-xs">Retry Min Profit (%)</Label>
                <Input id="pol-min-profit" type="number" step="0.5" min="0" value={polMinProfitPct} onChange={(e) => setPolMinProfitPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-max-dd" className="text-xs">Retry Max DD (%)</Label>
                <Input id="pol-max-dd" type="number" step="0.5" min="0.5" value={polMaxDdPct} onChange={(e) => setPolMaxDdPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-min-days" className="text-xs">Retry Min Days</Label>
                <Input id="pol-min-days" type="number" min="0" value={polMinDays} onChange={(e) => setPolMinDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-refund-pct" className="text-xs">First-Payout Refund (%)</Label>
                <Input id="pol-refund-pct" type="number" min="0" max="100" value={polRefundPct} onChange={(e) => setPolRefundPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-fc-pct" className="text-xs">Fee Credit Rate (%)</Label>
                <Input id="pol-fc-pct" type="number" min="0" max="100" value={polFeeCreditPct} onChange={(e) => setPolFeeCreditPct(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pol-fc-cap" className="text-xs">Fee Credit Cap ({currency})</Label>
                <Input id="pol-fc-cap" type="number" min="0" value={polFeeCreditCap} onChange={(e) => setPolFeeCreditCap(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditPoliciesOpen(false)}>Cancel</Button>
              <Button type="submit">Save Thresholds</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Coupon Delete */}
      <AlertDialog open={!!deleteCouponTarget} onOpenChange={(o) => !o && setDeleteCouponTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete coupon {deleteCouponTarget?.code}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {deleteCouponTarget?.code} ({deleteCouponTarget?.currentUses ?? 0} prior redemptions). Existing applied records remain in the ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                if (deleteCouponTarget) {
                  removeCoupon(deleteCouponTarget.id, actor);
                  toast({ title: "Coupon deleted", description: `${deleteCouponTarget.code} removed.` });
                }
                setDeleteCouponTarget(null);
              }}
            >
              Delete Coupon
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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