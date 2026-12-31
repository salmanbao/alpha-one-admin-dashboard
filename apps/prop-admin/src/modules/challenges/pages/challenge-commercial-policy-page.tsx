"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  GitBranch,
  Lock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import type { ChallengeRuleSpec } from "@pfaas/platform-core";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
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
import { Checkbox } from "@/components/ui/checkbox";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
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
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantAccounts, getTenantBreaches } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  compareRuleVersions,
  getRuleVersions,
  publishNewRuleVersion,
  useRuleVersioningVersion,
} from "@/lib/rule-versioning-store";
import { cn } from "@/lib/utils";
import { effectiveBreachStatus } from "@/modules/risk/breach-store";
import {
  COMMERCIAL_PROGRAM_SCOPES,
  auditCommercialPolicyHealth,
  buildAppliedPoliciesCsvRows,
  buildCouponsCsvRows,
  enrichCoupons,
  filterCoupons,
  generatePromoCode,
  simulatePromoMarginImpact,
  validateCommercialThresholds,
  validateCouponInput,
  type CommercialThresholdInput,
  type CouponFilterState,
  type CouponFormInput,
  type CouponStatusKey,
  type PromoMarginSimInput,
} from "@/modules/challenges/challenge-commercial-policy-logic";

function couponStatusTone(s: CouponStatusKey): "success" | "warning" | "danger" | "muted" {
  switch (s) {
    case "active":
      return "success";
    case "paused":
      return "warning";
    case "expired":
    case "depleted":
      return "danger";
    default:
      return "muted";
  }
}

export function ChallengeCommercialPolicyPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdate = hasPermission(user, "challenge.update");
  const actor = user?.name ?? "Operator";
  useChallengeCommercialVersion();
  useRuleVersioningVersion();

  const state = getCommercialPolicies();
  const stats = getCommercialStats();
  const appliedList = Object.values(state.appliedPolicies);
  const ruleVersions = getRuleVersions();
  const tenantAccounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const tenantBreaches = React.useMemo(() => getTenantBreaches(tid), [tid]);

  const enrichedCoupons = React.useMemo(() => enrichCoupons(state.coupons), [state.coupons]);
  const healthIssues = React.useMemo(
    () => auditCommercialPolicyHealth(state, enrichedCoupons),
    [state, enrichedCoupons],
  );

  const [couponFilter, setCouponFilter] = React.useState<CouponFilterState>({
    search: "",
    status: "all",
  });
  const visibleCoupons = React.useMemo(
    () => filterCoupons(enrichedCoupons, couponFilter),
    [enrichedCoupons, couponFilter],
  );
  const visibleCouponIds = React.useMemo(
    () => visibleCoupons.map((c) => c.coupon.id),
    [visibleCoupons],
  );
  const selection = useRowSelection("commercial-coupons", visibleCouponIds);

  // Promo Margin Simulator state
  const [simInput, setSimInput] = React.useState<PromoMarginSimInput>({
    baseTicketUsd: 549,
    discountType: "percentage",
    discountValue: 20,
    affiliatePct: 12,
    pspPct: 3.5,
    expectedPassRatePct: 10,
    refundOnFirstPayout: true,
    expectedPayoutCostPerPassUsd: 1400,
  });
  const simOutput = React.useMemo(() => simulatePromoMarginImpact(simInput), [simInput]);

  // Edit Thresholds Modal
  const [editPoliciesOpen, setEditPoliciesOpen] = React.useState(false);
  const [thresholds, setThresholds] = React.useState<CommercialThresholdInput>({
    maxFreeRetries: state.freeRetryPolicy.maxFreeRetries,
    cooldownDays: state.freeRetryPolicy.cooldownDays,
    retryMinProfitPct: state.freeRetryPolicy.conditions.minProfitPct,
    retryMaxDdPct: state.freeRetryPolicy.conditions.maxDrawdownPct,
    retryMinDays: state.freeRetryPolicy.conditions.minTradingDays,
    feeCreditPct: state.feeCreditPolicy.creditPct,
    feeCreditCapUsd: state.feeCreditPolicy.maxCreditAmount ?? 500,
    feeCreditTiming: state.feeCreditPolicy.applicationTiming,
    refundPct: state.refundPolicy.refundPct,
    refundMaxUsd: state.refundPolicy.maxRefundAmount ?? 1000,
    refundTiming: state.refundPolicy.timing,
    sizeAllowUpgrade: state.sizeChangePolicy.allowUpgrade,
    sizeAllowDowngrade: state.sizeChangePolicy.allowDowngrade,
    sizeMaxChangePct: state.sizeChangePolicy.maxChangePct,
    sizeUpgradeFeePct: state.sizeChangePolicy.feeStructure.upgradeFeePct,
    sizeDowngradeRefundPct: state.sizeChangePolicy.feeStructure.downgradeRefundPct,
    sizeRequireApproval: state.sizeChangePolicy.requireApproval,
  });

  const openEditPolicies = () => {
    setThresholds({
      maxFreeRetries: state.freeRetryPolicy.maxFreeRetries,
      cooldownDays: state.freeRetryPolicy.cooldownDays,
      retryMinProfitPct: state.freeRetryPolicy.conditions.minProfitPct,
      retryMaxDdPct: state.freeRetryPolicy.conditions.maxDrawdownPct,
      retryMinDays: state.freeRetryPolicy.conditions.minTradingDays,
      feeCreditPct: state.feeCreditPolicy.creditPct,
      feeCreditCapUsd: state.feeCreditPolicy.maxCreditAmount ?? 500,
      feeCreditTiming: state.feeCreditPolicy.applicationTiming,
      refundPct: state.refundPolicy.refundPct,
      refundMaxUsd: state.refundPolicy.maxRefundAmount ?? 1000,
      refundTiming: state.refundPolicy.timing,
      sizeAllowUpgrade: state.sizeChangePolicy.allowUpgrade,
      sizeAllowDowngrade: state.sizeChangePolicy.allowDowngrade,
      sizeMaxChangePct: state.sizeChangePolicy.maxChangePct,
      sizeUpgradeFeePct: state.sizeChangePolicy.feeStructure.upgradeFeePct,
      sizeDowngradeRefundPct: state.sizeChangePolicy.feeStructure.downgradeRefundPct,
      sizeRequireApproval: state.sizeChangePolicy.requireApproval,
    });
    setEditPoliciesOpen(true);
  };

  const handleSavePolicies = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpdate) return;
    const errs = validateCommercialThresholds(thresholds);
    if (errs.length > 0) {
      toast({ title: "Invalid thresholds", description: errs[0], variant: "destructive" });
      return;
    }
    updateCommercialPolicy(
      "freeRetryPolicy",
      {
        maxFreeRetries: thresholds.maxFreeRetries,
        cooldownDays: thresholds.cooldownDays,
        conditions: {
          ...state.freeRetryPolicy.conditions,
          minProfitPct: thresholds.retryMinProfitPct,
          maxDrawdownPct: thresholds.retryMaxDdPct,
          minTradingDays: thresholds.retryMinDays,
        },
      },
      actor,
    );
    updateCommercialPolicy(
      "feeCreditPolicy",
      {
        creditPct: thresholds.feeCreditPct,
        maxCreditAmount: thresholds.feeCreditCapUsd,
        applicationTiming: thresholds.feeCreditTiming,
      },
      actor,
    );
    updateCommercialPolicy(
      "refundPolicy",
      {
        refundPct: thresholds.refundPct,
        maxRefundAmount: thresholds.refundMaxUsd,
        timing: thresholds.refundTiming,
      },
      actor,
    );
    updateCommercialPolicy(
      "sizeChangePolicy",
      {
        allowUpgrade: thresholds.sizeAllowUpgrade,
        allowDowngrade: thresholds.sizeAllowDowngrade,
        maxChangePct: thresholds.sizeMaxChangePct,
        feeStructure: {
          upgradeFeePct: thresholds.sizeUpgradeFeePct,
          downgradeRefundPct: thresholds.sizeDowngradeRefundPct,
        },
        requireApproval: thresholds.sizeRequireApproval,
      },
      actor,
    );
    setEditPoliciesOpen(false);
    toast({ title: "Commercial thresholds saved", description: "Updated all 4 policy modules." });
  };

  // Create / Edit Coupon Modal
  const [couponModalOpen, setCouponModalOpen] = React.useState(false);
  const [editingCouponId, setEditingCouponId] = React.useState<string | null>(null);
  const [couponForm, setCouponForm] = React.useState<CouponFormInput>({
    code: "",
    description: "",
    discountType: "percentage",
    discountValue: 15,
    maxUses: 100,
    expiresAt: "",
    applicablePrograms: [],
    enabled: true,
  });
  const [deleteCouponTarget, setDeleteCouponTarget] = React.useState<CouponConfig | null>(null);

  const openCreateCoupon = () => {
    setEditingCouponId(null);
    setCouponForm({
      code: "",
      description: "",
      discountType: "percentage",
      discountValue: 15,
      maxUses: 100,
      expiresAt: "",
      applicablePrograms: [],
      enabled: true,
    });
    setCouponModalOpen(true);
  };

  const openEditCoupon = (c: CouponConfig) => {
    setEditingCouponId(c.id);
    setCouponForm({
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      maxUses: c.maxUses,
      expiresAt: c.expiresAt ?? "",
      applicablePrograms: [...c.applicablePrograms],
      enabled: c.enabled,
    });
    setCouponModalOpen(true);
  };

  const handleSaveCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpdate) return;
    const errs = validateCouponInput(couponForm, state.coupons, editingCouponId);
    if (errs.length > 0) {
      toast({ title: "Invalid coupon", description: errs[0], variant: "destructive" });
      return;
    }
    const cleanCode = couponForm.code.trim().toUpperCase();
    if (editingCouponId) {
      updateCoupon(
        editingCouponId,
        {
          code: cleanCode,
          description: couponForm.description.trim() || `${cleanCode} promo`,
          discountType: couponForm.discountType,
          discountValue: couponForm.discountValue,
          maxUses: couponForm.maxUses,
          expiresAt: couponForm.expiresAt || undefined,
          applicablePrograms: couponForm.applicablePrograms,
          enabled: couponForm.enabled,
        },
        actor,
      );
      toast({ title: "Coupon updated", description: cleanCode });
    } else {
      addCoupon(
        {
          code: cleanCode,
          description: couponForm.description.trim() || `${cleanCode} commercial promo`,
          discountType: couponForm.discountType,
          discountValue: couponForm.discountValue,
          maxUses: couponForm.maxUses,
          expiresAt: couponForm.expiresAt || undefined,
          applicablePrograms: couponForm.applicablePrograms,
          enabled: couponForm.enabled,
        },
        actor,
      );
      toast({ title: "Coupon created", description: `${cleanCode} added.` });
    }
    setCouponModalOpen(false);
  };

  // Redeem / Free Retry / Refund Dialogs
  const [redeemOpen, setRedeemOpen] = React.useState(false);
  const [redeemCode, setRedeemCode] = React.useState("");
  const [redeemSubject, setRedeemSubject] = React.useState("Liam Vance");
  const [redeemChallengeId, setRedeemChallengeId] = React.useState("chal-100k-01");

  const [retryOpen, setRetryOpen] = React.useState(false);
  const [retryAccountId, setRetryAccountId] = React.useState(() => tenantAccounts[0]?.id ?? "");

  const [refundOpen, setRefundOpen] = React.useState(false);
  const [refundSubject, setRefundSubject] = React.useState("Liam Vance");
  const [refundChallengeId, setRefundChallengeId] = React.useState("chal-100k-01");
  const [refundAmount, setRefundAmount] = React.useState("499");

  // Rule Versioning Dialog & Diff state
  const [publishVersionOpen, setPublishVersionOpen] = React.useState(false);
  const [diffFromId, setDiffFromId] = React.useState(ruleVersions[1]?.id ?? ruleVersions[0]?.id ?? "");
  const [diffToId, setDiffToId] = React.useState(ruleVersions[0]?.id ?? "");
  const [rvProgramId, setRvProgramId] = React.useState("eval-2step-100k");
  const [rvDrawdownBasis, setRvDrawdownBasis] = React.useState<ChallengeRuleSpec["drawdownBasis"]>("static_equity");
  const [rvDailyLoss, setRvDailyLoss] = React.useState("5");
  const [rvMaxDd, setRvMaxDd] = React.useState("10");
  const [rvTarget1, setRvTarget1] = React.useState("8");
  const [rvConsistency, setRvConsistency] = React.useState("35");
  const [rvMinDays, setRvMinDays] = React.useState("4");
  const [rvMaxLots, setRvMaxLots] = React.useState("20");
  const [rvPrice, setRvPrice] = React.useState("529");
  const [rvNews, setRvNews] = React.useState(true);
  const [rvWeekend, setRvWeekend] = React.useState(true);
  const [rvEa, setRvEa] = React.useState(true);
  const [rvCopy, setRvCopy] = React.useState(false);
  const [rvChangeNote, setRvChangeNote] = React.useState("");

  const activeDiffs = compareRuleVersions(diffFromId, diffToId);

  const selectedRetryAccount = React.useMemo(
    () => tenantAccounts.find((a) => a.id === retryAccountId) ?? tenantAccounts[0] ?? null,
    [tenantAccounts, retryAccountId],
  );
  const selectedRetryMetrics = React.useMemo(() => {
    if (!selectedRetryAccount) {
      return { profitPct: 0, drawdownPct: 0, tradingDays: 0, breaches: 0 };
    }
    const rawProfitPct =
      ((selectedRetryAccount.equity - selectedRetryAccount.balance) /
        Math.max(1, selectedRetryAccount.balance)) *
      100;
    const profitPct = Number(Math.max(0, rawProfitPct).toFixed(2));
    const drawdownPct = Number(Math.max(0, -rawProfitPct).toFixed(2));
    const tradingDays = selectedRetryAccount.createdAt
      ? Math.max(
          1,
          Math.min(
            30,
            Math.floor(
              (Date.now() - new Date(selectedRetryAccount.createdAt).getTime()) /
                (24 * 60 * 60 * 1000),
            ),
          ),
        )
      : 7;
    const breaches = tenantBreaches.filter(
      (b) => b.accountId === selectedRetryAccount.id && effectiveBreachStatus(b) === "open",
    ).length;
    return { profitPct, drawdownPct, tradingDays, breaches };
  }, [selectedRetryAccount, tenantBreaches]);

  const retryEligibility = selectedRetryAccount
    ? checkFreeRetryEligibility(
        selectedRetryAccount.traderName,
        selectedRetryAccount.login,
        selectedRetryMetrics,
      )
    : null;

  const totalRedemptions = enrichedCoupons.reduce((s, c) => s + c.coupon.currentUses, 0);
  const totalBurnUsd = enrichedCoupons.reduce((s, c) => s + c.estDiscountBurnUsd, 0);
  const highDilutionCount = enrichedCoupons.filter(
    (c) => c.statusKey === "active" && c.marginRiskFlag === "high_dilution",
  ).length;
  const totalCreditedUsd = appliedList.reduce((s, a) => s + a.feeCreditAmount + a.refundAmount, 0);
  const totalPinnedAccounts = ruleVersions.reduce((s, rv) => s + rv.pinnedActiveAccounts, 0);

  const handleBulkCouponToggle = (enabled: boolean) => {
    if (!canUpdate) return;
    for (const id of selection.selectedIds) {
      updateCoupon(id, { enabled }, actor);
    }
    toast({
      title: `${enabled ? "Activated" : "Paused"} ${selection.count} coupon(s)`,
    });
    selection.clear();
  };

  const handleRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    const res = redeemCoupon(redeemCode.trim(), redeemSubject.trim(), redeemChallengeId.trim());
    if (!res.ok) {
      toast({ title: "Redemption rejected", description: res.error ?? "Invalid coupon", variant: "destructive" });
      return;
    }
    toast({ title: "Coupon redeemed", description: `Applied ${redeemCode.toUpperCase()} for ${redeemSubject}.` });
    setRedeemOpen(false);
  };

  const handleIssueRetry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRetryAccount || !retryEligibility?.eligible) {
      toast({
        title: "Not eligible for free retry",
        description: retryEligibility?.reason ?? "Select an eligible account.",
        variant: "destructive",
      });
      return;
    }
    if (consumeFreeRetry(selectedRetryAccount.traderName, selectedRetryAccount.login, actor)) {
      toast({ title: "Free retry issued", description: `${selectedRetryAccount.traderName} (${selectedRetryAccount.login})` });
      setRetryOpen(false);
    }
  };

  const handleApplyRefund = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ title: "Invalid amount", variant: "destructive" });
      return;
    }
    if (applyRefund(refundSubject.trim(), refundChallengeId.trim(), amt, actor)) {
      toast({ title: "Refund applied", description: `${formatCurrency(amt, currency)} credited.` });
      setRefundOpen(false);
    } else {
      toast({ title: "Refund ineligible", description: "Policy disabled or already refunded.", variant: "destructive" });
    }
  };

  const handlePublishRuleVersion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpdate) return;
    const progName = rvProgramId === "eval-1step-100k" ? "$100K 1-Step Express" : "$100K 2-Step Pro";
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
      summary: `Published ${res.version.programName} ${res.version.version} — existing accounts grandfathered.`,
      severity: "warning",
      module: "challenges",
    });
    setDiffToId(res.version.id);
    setRvChangeNote("");
    setPublishVersionOpen(false);
    toast({ title: `Published ${res.version.programName} ${res.version.version}` });
  };

  const appliedCols: Column<AppliedPolicy>[] = [
    { key: "subject", header: "Trader", sortValue: (p) => p.subject, cell: (p) => <span className="text-xs font-medium">{p.subject}</span> },
    { key: "challengeId", header: "Challenge ID", sortValue: (p) => p.challengeId, cell: (p) => <span className="font-mono text-xs">{p.challengeId}</span> },
    { key: "coupon", header: "Coupon", cell: (p) => p.couponApplied ? <Badge variant="secondary" className="font-mono text-[10px]">{p.couponApplied}</Badge> : "—" },
    { key: "freeRetries", header: "Retries Used / Left", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{p.freeRetriesUsed} / {p.freeRetriesRemaining}</span> },
    { key: "feeCredit", header: "Fee Credit", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{formatCurrency(p.feeCreditAmount, currency)}</span> },
    { key: "refund", header: "Refund", numeric: true, cell: (p) => <span className="text-xs tabular-nums">{formatCurrency(p.refundAmount, currency)}</span> },
  ];

  const statusTabs: { key: "all" | CouponStatusKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: enrichedCoupons.length },
    { key: "active", label: "Active", count: enrichedCoupons.filter((c) => c.statusKey === "active").length },
    { key: "paused", label: "Paused", count: enrichedCoupons.filter((c) => c.statusKey === "paused").length },
    { key: "expired", label: "Expired", count: enrichedCoupons.filter((c) => c.statusKey === "expired").length },
    { key: "depleted", label: "Depleted", count: enrichedCoupons.filter((c) => c.statusKey === "depleted").length },
  ];

  return (
    <Page>
      <PageHeader
        title="Challenge Commercial Policies"
        description="Retries, size-changes, fee credits, refunds, promo dilution economics, and immutable rule versioning."
        icon={Tag}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                exportToCsv("applied-commercial-policies.csv", buildAppliedPoliciesCsvRows(appliedList));
                toast({ title: "Exported ledger CSV" });
              }}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" disabled={!canUpdate} onClick={() => setRedeemOpen(true)}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Redeem
            </Button>
            <Button size="sm" variant="outline" disabled={!canUpdate} onClick={() => setRetryOpen(true)}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Free Retry
            </Button>
            <Button size="sm" variant="outline" disabled={!canUpdate} onClick={() => setRefundOpen(true)}>
              <CreditCard className="mr-1.5 h-3.5 w-3.5" /> Refund
            </Button>
            <Button size="sm" disabled={!canUpdate} onClick={openCreateCoupon}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Create Coupon
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. Policy edits, coupons, and refunds are disabled.
            </span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Coupons"
            value={stats.activeCoupons}
            deltaLabel={`${state.coupons.length} total · ${highDilutionCount} high-dilution`}
            tone={highDilutionCount > 0 ? "warning" : "positive"}
            icon={Tag}
          />
          <MetricCard
            label="Coupon Redemptions"
            value={totalRedemptions.toLocaleString()}
            deltaLabel={`Est. ${formatCurrency(totalBurnUsd, currency)} discount burn`}
            icon={Sparkles}
          />
          <MetricCard
            label="Retries / Credits / Refunds"
            value={`${stats.freeRetriesIssued} / ${stats.feeCreditsApplied} / ${stats.refundsApplied}`}
            deltaLabel={`${formatCurrency(totalCreditedUsd, currency)} total credited`}
            icon={CreditCard}
          />
          <MetricCard
            label="Rule Snapshots"
            value={ruleVersions.length}
            deltaLabel={`${totalPinnedAccounts.toLocaleString()} grandfathered accounts`}
            icon={GitBranch}
            tone="info"
          />
        </div>

        {/* Commercial Guardrail Alerts */}
        {healthIssues.length > 0 ? (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="space-y-2 p-4 text-xs">
              {healthIssues.map((issue) => (
                <div key={issue.id} className="flex items-start justify-between gap-2 rounded-lg border bg-card px-3 py-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <div>
                      <p className="font-semibold">{issue.title}</p>
                      <p className="text-muted-foreground">{issue.detail}</p>
                    </div>
                  </div>
                  <StatusBadge tone={issue.severity === "warning" ? "warning" : "info"}>
                    {issue.severity}
                  </StatusBadge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <Tabs defaultValue="policies" className="space-y-4">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="policies">Policies &amp; Promo Economics</TabsTrigger>
            <TabsTrigger value="coupons">Promo Coupons ({state.coupons.length})</TabsTrigger>
            <TabsTrigger value="versions">Rule Versioning ({ruleVersions.length})</TabsTrigger>
            <TabsTrigger value="ledger">Applied Ledger ({appliedList.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: Policies & Promo Economics */}
          <TabsContent value="policies" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Free Retry Policy</CardTitle>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!canUpdate} onClick={openEditPolicies}>
                        <Pencil className="mr-1 h-3 w-3" /> Edit
                      </Button>
                      <Switch disabled={!canUpdate} checked={state.freeRetryPolicy.enabled} onCheckedChange={(v) => updateCommercialPolicy("freeRetryPolicy", { enabled: v }, actor)} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-muted-foreground">Max Retries</p><p className="font-semibold">{state.freeRetryPolicy.maxFreeRetries}</p></div>
                  <div><p className="text-muted-foreground">Cooldown</p><p className="font-semibold">{state.freeRetryPolicy.cooldownDays} days</p></div>
                  <div><p className="text-muted-foreground">Min Profit / Max DD</p><p className="font-semibold">+{state.freeRetryPolicy.conditions.minProfitPct}% / {state.freeRetryPolicy.conditions.maxDrawdownPct}%</p></div>
                  <div><p className="text-muted-foreground">Min Trading Days</p><p className="font-semibold">{state.freeRetryPolicy.conditions.minTradingDays} days</p></div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Size Change Policy</CardTitle>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!canUpdate} onClick={openEditPolicies}>
                        <Pencil className="mr-1 h-3 w-3" /> Edit
                      </Button>
                      <Switch disabled={!canUpdate} checked={state.sizeChangePolicy.enabled} onCheckedChange={(v) => updateCommercialPolicy("sizeChangePolicy", { enabled: v }, actor)} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-muted-foreground">Upgrade / Downgrade</p><p className="font-semibold">{state.sizeChangePolicy.allowUpgrade ? "Up Yes" : "Up No"} · {state.sizeChangePolicy.allowDowngrade ? "Down Yes" : "Down No"}</p></div>
                  <div><p className="text-muted-foreground">Max Change</p><p className="font-semibold">{state.sizeChangePolicy.maxChangePct}%</p></div>
                  <div><p className="text-muted-foreground">Upgrade Fee / Down Ref</p><p className="font-semibold">{state.sizeChangePolicy.feeStructure.upgradeFeePct}% / {state.sizeChangePolicy.feeStructure.downgradeRefundPct}%</p></div>
                  <div><p className="text-muted-foreground">Approval Gate</p><p className="font-semibold">{state.sizeChangePolicy.requireApproval ? "Manual Required" : "Auto-Approved"}</p></div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">Fee Credit Policy</CardTitle>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!canUpdate} onClick={openEditPolicies}>
                        <Pencil className="mr-1 h-3 w-3" /> Edit
                      </Button>
                      <Switch disabled={!canUpdate} checked={state.feeCreditPolicy.enabled} onCheckedChange={(v) => updateCommercialPolicy("feeCreditPolicy", { enabled: v }, actor)} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-muted-foreground">Credit Rate</p><p className="font-semibold">{state.feeCreditPolicy.creditPct}%</p></div>
                  <div><p className="text-muted-foreground">Max Credit Cap</p><p className="font-semibold">{formatCurrency(state.feeCreditPolicy.maxCreditAmount ?? 0, currency)}</p></div>
                  <div><p className="text-muted-foreground">Application Timing</p><p className="font-semibold capitalize">{state.feeCreditPolicy.applicationTiming}</p></div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">First-Payout Refund Policy</CardTitle>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!canUpdate} onClick={openEditPolicies}>
                        <Pencil className="mr-1 h-3 w-3" /> Edit
                      </Button>
                      <Switch disabled={!canUpdate} checked={state.refundPolicy.enabled} onCheckedChange={(v) => updateCommercialPolicy("refundPolicy", { enabled: v }, actor)} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-muted-foreground">Refund Rate</p><p className="font-semibold">{state.refundPolicy.refundPct}%</p></div>
                  <div><p className="text-muted-foreground">Max Refund Cap</p><p className="font-semibold">{formatCurrency(state.refundPolicy.maxRefundAmount ?? 0, currency)}</p></div>
                  <div><p className="text-muted-foreground">Payout Trigger</p><p className="font-semibold capitalize">{state.refundPolicy.timing}</p></div>
                </CardContent>
              </Card>
            </div>

            {/* Promo Margin & Dilution Simulator */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Promo Margin &amp; Dilution Simulator</CardTitle>
                    <CardDescription>Stress-test coupon depth against affiliate/PSP drag, fee refunds, and expected payouts.</CardDescription>
                  </div>
                  <StatusBadge tone={simOutput.verdict === "healthy" ? "success" : simOutput.verdict === "tight" ? "warning" : "danger"}>
                    {simOutput.verdict.toUpperCase()} ({simOutput.netMarginPct}%)
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <div className="space-y-1"><Label className="text-[11px]">Base Ticket ($)</Label><Input type="number" className="h-8 text-xs" value={simInput.baseTicketUsd} onChange={(e) => setSimInput((s) => ({ ...s, baseTicketUsd: Number(e.target.value) || 0 }))} /></div>
                  <div className="space-y-1"><Label className="text-[11px]">Type</Label><Select value={simInput.discountType} onValueChange={(v) => setSimInput((s) => ({ ...s, discountType: v as "percentage" | "fixed" }))}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percentage">% Off</SelectItem><SelectItem value="fixed">$ Off</SelectItem></SelectContent></Select></div>
                  <div className="space-y-1"><Label className="text-[11px]">Discount</Label><Input type="number" className="h-8 text-xs" value={simInput.discountValue} onChange={(e) => setSimInput((s) => ({ ...s, discountValue: Number(e.target.value) || 0 }))} /></div>
                  <div className="space-y-1"><Label className="text-[11px]">Affiliate %</Label><Input type="number" className="h-8 text-xs" value={simInput.affiliatePct} onChange={(e) => setSimInput((s) => ({ ...s, affiliatePct: Number(e.target.value) || 0 }))} /></div>
                  <div className="space-y-1"><Label className="text-[11px]">Pass Rate %</Label><Input type="number" className="h-8 text-xs" value={simInput.expectedPassRatePct} onChange={(e) => setSimInput((s) => ({ ...s, expectedPassRatePct: Number(e.target.value) || 0 }))} /></div>
                  <div className="flex items-end justify-between rounded-md border px-2.5 py-1.5"><span>Refund?</span><Switch checked={simInput.refundOnFirstPayout} onCheckedChange={(c) => setSimInput((s) => ({ ...s, refundOnFirstPayout: c }))} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono">
                  <div className="rounded-lg border bg-muted/30 p-2.5"><p className="font-sans text-[10px] text-muted-foreground">Net Ticket</p><p className="text-sm font-bold">{formatCurrency(simOutput.netTicketUsd, currency)}</p></div>
                  <div className="rounded-lg border bg-muted/30 p-2.5"><p className="font-sans text-[10px] text-muted-foreground">Drag + Payouts + Refund</p><p className="text-sm font-bold text-rose-600">-{formatCurrency(simOutput.acquisitionDragUsd + simOutput.expectedPayoutCostUsd + simOutput.expectedRefundCostUsd, currency)}</p></div>
                  <div className="rounded-lg border bg-muted/30 p-2.5"><p className="font-sans text-[10px] text-muted-foreground">Net Contribution</p><p className={cn("text-sm font-bold", simOutput.netContributionUsd < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400")}>{formatCurrency(simOutput.netContributionUsd, currency)}</p></div>
                  <div className="rounded-lg border bg-muted/30 p-2.5"><p className="font-sans text-[10px] text-muted-foreground">Max Safe Discount (≥20% mgn)</p><p className="text-sm font-bold text-primary">{simOutput.maxSafeDiscountPct}%</p></div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: Promo Coupons */}
          <TabsContent value="coupons" className="space-y-4">
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {statusTabs.map((t) => {
                      const active = couponFilter.status === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setCouponFilter((f) => ({ ...f, status: t.key }))}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:bg-muted",
                          )}
                        >
                          {t.label}
                          <span className="rounded-full bg-background/20 px-1.5 text-[10px] font-semibold">{t.count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      exportToCsv("commercial-coupons.csv", buildCouponsCsvRows(visibleCoupons));
                      toast({ title: "Exported coupons CSV" });
                    }}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" /> Export Coupons
                  </Button>
                </div>
                <div className="relative max-w-md">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8 text-xs"
                    placeholder="Search coupon code, description, program..."
                    value={couponFilter.search}
                    onChange={(e) => setCouponFilter((f) => ({ ...f, search: e.target.value }))}
                  />
                </div>
              </CardContent>
            </Card>

            {selection.count > 0 ? (
              <BulkActionsBar count={selection.count} total={visibleCouponIds.length} onClear={selection.clear}>
                <Button size="sm" variant="outline" disabled={!canUpdate} onClick={() => handleBulkCouponToggle(true)}>
                  <PlayCircle className="mr-1.5 h-3.5 w-3.5" /> Activate
                </Button>
                <Button size="sm" variant="outline" disabled={!canUpdate} onClick={() => handleBulkCouponToggle(false)}>
                  <PauseCircle className="mr-1.5 h-3.5 w-3.5" /> Pause
                </Button>
              </BulkActionsBar>
            ) : null}

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-muted/50 uppercase text-muted-foreground">
                    <tr>
                      <th className="w-10 px-3 py-3 text-center">
                        <Checkbox
                          checked={selection.isAllSelected(visibleCouponIds) && visibleCouponIds.length > 0}
                          onCheckedChange={() => selection.toggleAll(visibleCouponIds)}
                          aria-label="Select all visible coupons"
                        />
                      </th>
                      <th className="px-3 py-3 text-left">Code</th>
                      <th className="px-3 py-3 text-left">Discount &amp; Risk</th>
                      <th className="px-3 py-3 text-right">Usage</th>
                      <th className="px-3 py-3 text-left">Scope</th>
                      <th className="px-3 py-3 text-left">Status</th>
                      <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleCoupons.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No coupons match this filter.</td></tr>
                    ) : (
                      visibleCoupons.map(({ coupon: c, statusKey, utilizationPct, marginRiskFlag }) => (
                        <tr key={c.id} className="hover:bg-muted/30">
                          <td className="px-3 py-2.5 text-center">
                            <Checkbox checked={selection.isSelected(c.id)} onCheckedChange={() => selection.toggle(c.id)} aria-label={`Select ${c.code}`} />
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-mono font-bold">{c.code}</p>
                            <p className="text-[11px] text-muted-foreground">{c.description}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-[10px]">
                                {c.discountType === "percentage" ? `${c.discountValue}% off` : `${formatCurrency(c.discountValue, currency)} off`}
                              </Badge>
                              {marginRiskFlag === "high_dilution" ? (
                                <StatusBadge tone="danger">High Dilution</StatusBadge>
                              ) : marginRiskFlag === "tight" ? (
                                <StatusBadge tone="warning">Tight</StatusBadge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {c.currentUses} / {c.maxUses} ({utilizationPct}%)
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-muted-foreground">
                            {c.applicablePrograms.length > 0 ? c.applicablePrograms.join(", ") : "All Programs"}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge tone={couponStatusTone(statusKey)}>{statusKey}</StatusBadge>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Switch disabled={!canUpdate} checked={c.enabled} onCheckedChange={(v) => updateCoupon(c.id, { enabled: v }, actor)} />
                              <Button size="icon" variant="ghost" className="h-7 w-7" disabled={!canUpdate} onClick={() => openEditCoupon(c)}><Pencil className="h-3.5 w-3.5" /></Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" disabled={!canUpdate} onClick={() => setDeleteCouponTarget(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* TAB 3: Rule Versioning & Grandfathering */}
          <TabsContent value="versions" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    <GitBranch className="h-4 w-4 text-primary" />
                    Challenge Rule Versioning &amp; Grandfathering ({ruleVersions.length})
                  </CardTitle>
                  <CardDescription>Immutable snapshots for new signups; active accounts stay pinned.</CardDescription>
                </div>
                <Button size="sm" disabled={!canUpdate} onClick={() => setPublishVersionOpen(true)}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Publish New Version
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  {ruleVersions.map((rv) => (
                    <div key={rv.id} className="space-y-2 rounded-lg border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold">{rv.programName}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{rv.version} · {rv.createdAt.slice(0, 10)}</p>
                        </div>
                        <StatusBadge tone={rv.status === "active_default" ? "success" : "info"}>
                          {rv.status === "active_default" ? "Active" : "Grandfathered"}
                        </StatusBadge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{rv.changeNote}</p>
                      <div className="grid grid-cols-2 gap-1 rounded bg-muted/40 p-2 font-mono text-[11px]">
                        <span>Target: {rv.spec.phase1TargetPct}%</span>
                        <span>DD: {rv.spec.dailyLossPct}%/{rv.spec.maxDrawdownPct}%</span>
                        <span>Consist: ≤{rv.spec.consistencyMaxDayPct}%</span>
                        <span>Min Days: {rv.spec.minTradingDays}d</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /><strong>{rv.pinnedActiveAccounts}</strong> pinned</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Version Diff Inspector</span>
                    <div className="flex items-center gap-2 text-xs">
                      <select value={diffFromId} onChange={(e) => setDiffFromId(e.target.value)} className="h-8 rounded border bg-background px-2 text-xs">
                        {ruleVersions.map((v) => <option key={v.id} value={v.id}>{v.programName} {v.version}</option>)}
                      </select>
                      <span>→</span>
                      <select value={diffToId} onChange={(e) => setDiffToId(e.target.value)} className="h-8 rounded border bg-background px-2 text-xs">
                        {ruleVersions.map((v) => <option key={v.id} value={v.id}>{v.programName} {v.version}</option>)}
                      </select>
                    </div>
                  </div>
                  {activeDiffs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No parameter differences between selected snapshots.</p>
                  ) : (
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {activeDiffs.map((d) => (
                        <div key={d.field} className="rounded border bg-background px-2.5 py-1.5 text-[11px]">
                          <p className="font-medium">{d.label}</p>
                          <p className="font-mono text-muted-foreground"><span className="line-through">{d.previous}</span> → <span className="font-semibold text-primary">{d.next}</span></p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Applied Ledger */}
          <TabsContent value="ledger">
            <Card>
              <CardHeader><CardTitle className="text-base">Applied Commercial Policies ({appliedList.length})</CardTitle></CardHeader>
              <CardContent>
                <DataTable
                  columns={appliedCols}
                  data={appliedList}
                  rowKey={(p) => `${p.subject}:${p.challengeId}`}
                  searchableText={(p) => `${p.subject} ${p.challengeId} ${p.couponApplied ?? ""}`}
                  pageSize={8}
                  emptyTitle="No policy applications yet"
                  emptyDescription="Coupon redemptions, free retries, fee credits, and refunds appear here."
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Edit All Thresholds Dialog */}
      <Dialog open={editPoliciesOpen} onOpenChange={setEditPoliciesOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Commercial Policy Thresholds</DialogTitle>
            <DialogDescription>Configure Free Retry, Size Change, Fee Credit, and First-Payout Refund rules.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePolicies} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="space-y-1"><Label>Max Free Retries</Label><Input type="number" value={thresholds.maxFreeRetries} onChange={(e) => setThresholds((t) => ({ ...t, maxFreeRetries: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Cooldown (days)</Label><Input type="number" value={thresholds.cooldownDays} onChange={(e) => setThresholds((t) => ({ ...t, cooldownDays: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Retry Min Profit %</Label><Input type="number" step={0.5} value={thresholds.retryMinProfitPct} onChange={(e) => setThresholds((t) => ({ ...t, retryMinProfitPct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Retry Max DD %</Label><Input type="number" step={0.5} value={thresholds.retryMaxDdPct} onChange={(e) => setThresholds((t) => ({ ...t, retryMaxDdPct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Retry Min Days</Label><Input type="number" value={thresholds.retryMinDays} onChange={(e) => setThresholds((t) => ({ ...t, retryMinDays: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Fee Credit %</Label><Input type="number" value={thresholds.feeCreditPct} onChange={(e) => setThresholds((t) => ({ ...t, feeCreditPct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Fee Credit Cap ($)</Label><Input type="number" value={thresholds.feeCreditCapUsd} onChange={(e) => setThresholds((t) => ({ ...t, feeCreditCapUsd: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Refund %</Label><Input type="number" value={thresholds.refundPct} onChange={(e) => setThresholds((t) => ({ ...t, refundPct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Refund Cap ($)</Label><Input type="number" value={thresholds.refundMaxUsd} onChange={(e) => setThresholds((t) => ({ ...t, refundMaxUsd: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Size Max Change %</Label><Input type="number" value={thresholds.sizeMaxChangePct} onChange={(e) => setThresholds((t) => ({ ...t, sizeMaxChangePct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Upgrade Fee %</Label><Input type="number" value={thresholds.sizeUpgradeFeePct} onChange={(e) => setThresholds((t) => ({ ...t, sizeUpgradeFeePct: Number(e.target.value) || 0 }))} /></div>
              <div className="space-y-1"><Label>Downgrade Refund %</Label><Input type="number" value={thresholds.sizeDowngradeRefundPct} onChange={(e) => setThresholds((t) => ({ ...t, sizeDowngradeRefundPct: Number(e.target.value) || 0 }))} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="flex items-center justify-between rounded border px-2.5 py-2"><span>Allow Upgrade</span><Switch checked={thresholds.sizeAllowUpgrade} onCheckedChange={(c) => setThresholds((t) => ({ ...t, sizeAllowUpgrade: c }))} /></div>
              <div className="flex items-center justify-between rounded border px-2.5 py-2"><span>Allow Downgrade</span><Switch checked={thresholds.sizeAllowDowngrade} onCheckedChange={(c) => setThresholds((t) => ({ ...t, sizeAllowDowngrade: c }))} /></div>
              <div className="flex items-center justify-between rounded border px-2.5 py-2"><span>Req. Approval</span><Switch checked={thresholds.sizeRequireApproval} onCheckedChange={(c) => setThresholds((t) => ({ ...t, sizeRequireApproval: c }))} /></div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditPoliciesOpen(false)}>Cancel</Button>
              <Button type="submit">Save Thresholds</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Coupon Dialog */}
      <Dialog open={couponModalOpen} onOpenChange={setCouponModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCouponId ? "Edit Coupon" : "Create Commercial Coupon"}</DialogTitle>
            <DialogDescription>Configure discount value, usage cap, expiry, and program scope.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCoupon} className="space-y-3 text-xs">
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <Label>Code</Label>
                <Input value={couponForm.code} onChange={(e) => setCouponForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="ALPHA25" />
              </div>
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setCouponForm((f) => ({ ...f, code: generatePromoCode("ALPHA") }))}>
                Generate
              </Button>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input value={couponForm.description} onChange={(e) => setCouponForm((f) => ({ ...f, description: e.target.value }))} placeholder="Q1 promo discount" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={couponForm.discountType} onValueChange={(v) => setCouponForm((f) => ({ ...f, discountType: v as "percentage" | "fixed" }))}>
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage (%)</SelectItem>
                    <SelectItem value="fixed">Fixed ({currency})</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Value</Label>
                <Input type="number" value={couponForm.discountValue} onChange={(e) => setCouponForm((f) => ({ ...f, discountValue: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label>Max Uses</Label>
                <Input type="number" value={couponForm.maxUses} onChange={(e) => setCouponForm((f) => ({ ...f, maxUses: Number(e.target.value) || 1 }))} />
              </div>
              <div className="space-y-1">
                <Label>Expires (optional)</Label>
                <Input type="date" value={couponForm.expiresAt} onChange={(e) => setCouponForm((f) => ({ ...f, expiresAt: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Program Scope (empty = All Programs)</Label>
              <div className="flex flex-wrap gap-1.5">
                {COMMERCIAL_PROGRAM_SCOPES.map((prog) => {
                  const active = couponForm.applicablePrograms.includes(prog);
                  return (
                    <button
                      key={prog}
                      type="button"
                      onClick={() =>
                        setCouponForm((f) => ({
                          ...f,
                          applicablePrograms: active
                            ? f.applicablePrograms.filter((p) => p !== prog)
                            : [...f.applicablePrograms, prog],
                        }))
                      }
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px]",
                        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      {prog}
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCouponModalOpen(false)}>Cancel</Button>
              <Button type="submit">{editingCouponId ? "Save Coupon" : "Create Coupon"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Redeem / Issue Free Retry / Refund / Publish Version / Delete Dialogs */}
      <Dialog open={redeemOpen} onOpenChange={setRedeemOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Redeem Coupon</DialogTitle></DialogHeader>
          <form onSubmit={handleRedeem} className="space-y-3 text-xs">
            <div className="space-y-1"><Label>Code</Label><Input value={redeemCode} onChange={(e) => setRedeemCode(e.target.value)} required /></div>
            <div className="space-y-1"><Label>Trader</Label><Input value={redeemSubject} onChange={(e) => setRedeemSubject(e.target.value)} required /></div>
            <div className="space-y-1"><Label>Challenge ID</Label><Input value={redeemChallengeId} onChange={(e) => setRedeemChallengeId(e.target.value)} required /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setRedeemOpen(false)}>Cancel</Button><Button type="submit">Redeem</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={retryOpen} onOpenChange={setRetryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Free Retry</DialogTitle>
            <DialogDescription>Live policy eligibility check against selected trader account.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueRetry} className="space-y-3 text-xs">
            <select value={selectedRetryAccount?.id ?? ""} onChange={(e) => setRetryAccountId(e.target.value)} className="h-9 w-full rounded border bg-background px-2 text-xs">
              {tenantAccounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.traderName} · {acc.login} ({acc.status})</option>)}
            </select>
            {retryEligibility ? (
              <div className={cn("rounded-md border p-2.5", retryEligibility.eligible ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10")}>
                <p className="font-semibold">{retryEligibility.eligible ? "Eligible for Free Retry" : "Not Eligible"}</p>
                {retryEligibility.reason ? <p className="text-muted-foreground">{retryEligibility.reason}</p> : null}
              </div>
            ) : null}
            <DialogFooter><Button type="button" variant="outline" onClick={() => setRetryOpen(false)}>Cancel</Button><Button type="submit" disabled={!retryEligibility?.eligible}>Issue Free Retry</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Apply First-Payout Fee Refund</DialogTitle></DialogHeader>
          <form onSubmit={handleApplyRefund} className="space-y-3 text-xs">
            <div className="space-y-1"><Label>Trader</Label><Input value={refundSubject} onChange={(e) => setRefundSubject(e.target.value)} required /></div>
            <div className="space-y-1"><Label>Challenge ID</Label><Input value={refundChallengeId} onChange={(e) => setRefundChallengeId(e.target.value)} required /></div>
            <div className="space-y-1"><Label>Amount ({currency})</Label><Input type="number" min="1" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button><Button type="submit">Apply Refund</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={publishVersionOpen} onOpenChange={setPublishVersionOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Publish Immutable Rule Version</DialogTitle></DialogHeader>
          <form onSubmit={handlePublishRuleVersion} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Program</Label><select value={rvProgramId} onChange={(e) => setRvProgramId(e.target.value)} className="h-9 w-full rounded border bg-background px-2 text-xs"><option value="eval-2step-100k">$100K 2-Step Pro</option><option value="eval-1step-100k">$100K 1-Step Express</option></select></div>
              <div className="space-y-1"><Label>Drawdown</Label><select value={rvDrawdownBasis} onChange={(e) => setRvDrawdownBasis(e.target.value as ChallengeRuleSpec["drawdownBasis"])} className="h-9 w-full rounded border bg-background px-2 text-xs"><option value="static_equity">Static Equity</option><option value="static_balance">Static Balance</option><option value="trailing_eod">Trailing EOD</option><option value="trailing_equity">Trailing Intraday</option></select></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1"><Label>Target %</Label><Input type="number" value={rvTarget1} onChange={(e) => setRvTarget1(e.target.value)} /></div>
              <div className="space-y-1"><Label>Daily %</Label><Input type="number" value={rvDailyLoss} onChange={(e) => setRvDailyLoss(e.target.value)} /></div>
              <div className="space-y-1"><Label>Max DD %</Label><Input type="number" value={rvMaxDd} onChange={(e) => setRvMaxDd(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div className="space-y-1"><Label>Consist %</Label><Input type="number" value={rvConsistency} onChange={(e) => setRvConsistency(e.target.value)} /></div>
              <div className="space-y-1"><Label>Min Days</Label><Input type="number" value={rvMinDays} onChange={(e) => setRvMinDays(e.target.value)} /></div>
              <div className="space-y-1"><Label>Max Lots</Label><Input type="number" value={rvMaxLots} onChange={(e) => setRvMaxLots(e.target.value)} /></div>
              <div className="space-y-1"><Label>Fee ($)</Label><Input type="number" value={rvPrice} onChange={(e) => setRvPrice(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded border p-2">
              <label className="flex items-center justify-between"><span>News</span><Switch checked={rvNews} onCheckedChange={setRvNews} /></label>
              <label className="flex items-center justify-between"><span>Weekend</span><Switch checked={rvWeekend} onCheckedChange={setRvWeekend} /></label>
              <label className="flex items-center justify-between"><span>EAs</span><Switch checked={rvEa} onCheckedChange={setRvEa} /></label>
              <label className="flex items-center justify-between"><span>Copy</span><Switch checked={rvCopy} onCheckedChange={setRvCopy} /></label>
            </div>
            <div className="space-y-1"><Label>Change Note</Label><Input value={rvChangeNote} onChange={(e) => setRvChangeNote(e.target.value)} required placeholder="Mandatory audit note..." /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setPublishVersionOpen(false)}>Cancel</Button><Button type="submit">Publish Version</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteCouponTarget)} onOpenChange={(o) => !o && setDeleteCouponTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete coupon {deleteCouponTarget?.code}?</AlertDialogTitle>
            <AlertDialogDescription>Removes this coupon permanently. Prior redemptions stay in the ledger.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deleteCouponTarget) removeCoupon(deleteCouponTarget.id, actor); setDeleteCouponTarget(null); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
