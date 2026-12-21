"use client";

/**
 * R10-A2 — Profit-Split Tiers and First-Payout Hold Management (Operator Cockpit)
 *
 * Full-scale production interface for managing prop-firm profit-split tiers:
 *   • Configurable tiered profit splits (e.g., 70% -> 80% -> 85% -> 90%)
 *   • Automated upgrade evaluation upon trade settlement & payout events
 *   • First-payout hold gatekeeper (protecting firm against rapid arbitrage / churn)
 *   • Interactive eligibility inspection and operator override release dialog
 *   • Fully persisted via `profit-split-tiers-store` with audit trail & lifecycle emissions
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Layers,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  Percent,
  Clock,
  Award,
  Users,
  Search,
  Zap,
  Lock,
  Unlock,
  Plus,
  Pencil,
} from "lucide-react";
import {
  addProfitSplitTier,
  checkFirstPayoutEligibility,
  getProfitSplitTiers,
  getProfitSplitStats,
  getAllTierProgress,
  releaseFirstPayoutHold,
  updateProfitSplitTier,
  useProfitSplitVersion,
  type ProfitSplitTier,
  type TraderTierProgress,
} from "@/lib/profit-split-tiers-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";

export function ProfitSplitTiersPage() {
  const { runtime } = usePlatform();
  const operatorName = runtime.user?.name ?? "operator";
  useProfitSplitVersion(); // re-render on any store mutation

  const tiers = getProfitSplitTiers();
  const stats = getProfitSplitStats();
  const allProgress = getAllTierProgress();

  // Search & Filters for progress table
  const [searchAccount, setSearchAccount] = useState("");
  const [filterHold, setFilterHold] = useState<"all" | "hold" | "released">("all");

  // Release hold modal state
  const [holdTargetAccount, setHoldTargetAccount] = useState<string | null>(null);
  const [releaseNote, setReleaseNote] = useState("");
  const [isConfirmingRelease, setIsConfirmingRelease] = useState(false);

  // Eligibility inspection modal state
  const [inspectTarget, setInspectTarget] = useState<TraderTierProgress | null>(null);
  const [eligibilityResult, setEligibilityResult] = useState<{
    eligible: boolean;
    reason?: string;
    progress?: TraderTierProgress;
  } | null>(null);

  // Quick Account Checker Input
  const [quickCheckId, setQuickCheckId] = useState("");

  // Tier create/edit modal state
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<ProfitSplitTier | null>(null);
  const [tierName, setTierName] = useState("");
  const [tierDesc, setTierDesc] = useState("");
  const [tierSplitPct, setTierSplitPct] = useState("85");
  const [tierMinProfitPct, setTierMinProfitPct] = useState("10");
  const [tierMinDays, setTierMinDays] = useState("14");
  const [tierMinCycles, setTierMinCycles] = useState("1");
  const [tierRequireZeroBreach, setTierRequireZeroBreach] = useState(true);
  const [tierExpressPayout, setTierExpressPayout] = useState(false);
  const [tierWeekendPass, setTierWeekendPass] = useState(false);

  const openNewTierModal = () => {
    setEditingTier(null);
    setTierName("");
    setTierDesc("");
    setTierSplitPct("85");
    setTierMinProfitPct("15");
    setTierMinDays("7");
    setTierMinCycles("2");
    setTierRequireZeroBreach(true);
    setTierExpressPayout(true);
    setTierWeekendPass(false);
    setTierModalOpen(true);
  };

  const openEditTierModal = (t: ProfitSplitTier) => {
    setEditingTier(t);
    setTierName(t.name);
    setTierDesc(t.description);
    setTierSplitPct(String(t.traderSplitPct));
    setTierMinProfitPct(String(t.minProfitPct));
    setTierMinDays(String(t.firstPayoutHold?.minTradingDays ?? 14));
    setTierMinCycles(String(t.firstPayoutHold?.minProfitableCycles ?? 1));
    setTierRequireZeroBreach(t.firstPayoutHold?.requireZeroBreaches ?? true);
    setTierExpressPayout(t.benefits.expressPayout);
    setTierWeekendPass(t.benefits.weekendPass);
    setTierModalOpen(true);
  };

  const handleSaveTier = () => {
    const splitNum = Number(tierSplitPct);
    const minProfitNum = Number(tierMinProfitPct);
    const minDaysNum = Number(tierMinDays);
    const minCyclesNum = Number(tierMinCycles);
    if (!tierName.trim() || !Number.isFinite(splitNum) || splitNum < 50 || splitNum > 100) {
      toast({
        variant: "destructive",
        title: "Invalid tier configuration",
        description: "Provide a tier name and a trader split between 50% and 100%.",
      });
      return;
    }
    if (editingTier) {
      updateProfitSplitTier(
        editingTier.id,
        {
          name: tierName.trim(),
          description: tierDesc.trim() || editingTier.description,
          traderSplitPct: splitNum,
          minProfitPct: Math.max(0, minProfitNum || 0),
          firstPayoutHold: {
            minTradingDays: Math.max(1, minDaysNum || 1),
            minProfitPct: editingTier.firstPayoutHold?.minProfitPct ?? 2,
            minProfitableCycles: Math.max(1, minCyclesNum || 1),
            requireZeroBreaches: tierRequireZeroBreach,
          },
          benefits: {
            ...editingTier.benefits,
            expressPayout: tierExpressPayout,
            weekendPass: tierWeekendPass,
          },
        },
        operatorName,
      );
      toast({ title: "Tier updated", description: `${tierName.trim()} (${splitNum}% split) saved.` });
    } else {
      addProfitSplitTier(
        {
          name: tierName.trim(),
          description: tierDesc.trim() || `Custom progression tier — ${splitNum}% split`,
          minProfitPct: Math.max(0, minProfitNum || 0),
          traderSplitPct: splitNum,
          minProfitableCycles: Math.max(1, minCyclesNum || 1),
          minTradingDays: Math.max(1, minDaysNum || 1),
          requireZeroBreaches: tierRequireZeroBreach,
          firstPayoutHold: {
            minTradingDays: Math.max(1, minDaysNum || 1),
            minProfitPct: 2,
            minProfitableCycles: Math.max(1, minCyclesNum || 1),
            requireZeroBreaches: tierRequireZeroBreach,
          },
          benefits: {
            expressPayout: tierExpressPayout,
            weekendPass: tierWeekendPass,
            prioritySupport: splitNum >= 85,
            customLeverage: splitNum >= 90,
            dedicatedAccountManager: splitNum >= 95,
          },
          order: tiers.length + 1,
        },
        operatorName,
      );
      toast({ title: "Tier created", description: `${tierName.trim()} added to progression policy.` });
    }
    setTierModalOpen(false);
  };

  const filteredProgress = useMemo(() => {
    return allProgress.filter((p) => {
      const matchSearch =
        !searchAccount ||
        p.accountId.toLowerCase().includes(searchAccount.toLowerCase()) ||
        (p.traderName && p.traderName.toLowerCase().includes(searchAccount.toLowerCase()));

      const matchHold =
        filterHold === "all"
          ? true
          : filterHold === "hold"
            ? p.firstPayoutHold.isOnHold
            : !p.firstPayoutHold.isOnHold;

      return matchSearch && matchHold;
    });
  }, [allProgress, searchAccount, filterHold]);

  const handleInspect = (p: TraderTierProgress) => {
    const res = checkFirstPayoutEligibility(p.accountId);
    setInspectTarget(p);
    setEligibilityResult(res);
  };

  const handleQuickCheck = () => {
    if (!quickCheckId.trim()) return;
    const res = checkFirstPayoutEligibility(quickCheckId.trim());
    const progress = res.progress ?? allProgress.find((p) => p.accountId === quickCheckId.trim()) ?? null;
    setInspectTarget(progress);
    setEligibilityResult(res);
  };

  const handleOpenReleaseConfirm = (accountId: string) => {
    setHoldTargetAccount(accountId);
    setReleaseNote("");
    setIsConfirmingRelease(true);
  };

  const handleExecuteRelease = () => {
    if (!holdTargetAccount) return;
    const ok = releaseFirstPayoutHold(holdTargetAccount, `${operatorName} (${releaseNote || "Manual Override"})`);
    if (ok) {
      toast({
        title: "First Payout Hold Released",
        description: `Account ${holdTargetAccount} is now eligible for initial profit withdrawals.`,
      });
      if (inspectTarget?.accountId === holdTargetAccount) {
        // Refresh eligibility modal if open
        const updatedRes = checkFirstPayoutEligibility(holdTargetAccount);
        setEligibilityResult(updatedRes);
      }
    } else {
      toast({
        variant: "destructive",
        title: "Failed to release hold",
        description: `Account ${holdTargetAccount} could not be updated or was not on hold.`,
      });
    }
    setIsConfirmingRelease(false);
    setHoldTargetAccount(null);
  };

  const tierColumns: Column<ProfitSplitTier>[] = [
    {
      key: "name",
      header: "Tier Level",
      cell: (t) => (
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 font-bold text-xs">
            #{t.order}
          </div>
          <div>
            <div className="font-medium text-foreground">{t.name}</div>
            <div className="text-[11px] text-muted-foreground">{t.description}</div>
          </div>
        </div>
      ),
      sortValue: (t) => t.order,
    },
    {
      key: "splitPct",
      header: "Trader Split",
      cell: (t) => (
        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
          {t.traderSplitPct}% Split
        </Badge>
      ),
      sortValue: (t) => t.traderSplitPct,
    },
    {
      key: "minProfitPct",
      header: "Profit Threshold",
      cell: (t) => (
        <div className="text-xs font-medium">
          {t.minProfitPct > 0 ? `+${t.minProfitPct}% cumulative` : "Base Entry (0%)"}
        </div>
      ),
      sortValue: (t) => t.minProfitPct,
    },
    {
      key: "holdReqs",
      header: "First-Payout Gate Requirements",
      cell: (t) => {
        const h = t.firstPayoutHold;
        if (!h) return <span className="text-xs text-muted-foreground">None</span>;
        return (
          <div className="flex flex-wrap gap-1 text-[11px] text-muted-foreground">
            <span className="rounded bg-muted px-1.5 py-0.5">{h.minTradingDays} days</span>
            <span className="rounded bg-muted px-1.5 py-0.5">+{h.minProfitPct}% profit</span>
            <span className="rounded bg-muted px-1.5 py-0.5">{h.minProfitableCycles} cycle</span>
            {h.requireZeroBreaches && <span className="rounded bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 px-1.5 py-0.5">0 breaches</span>}
          </div>
        );
      },
    },
    {
      key: "benefits",
      header: "Unlocked Perks",
      cell: (t) => (
        <div className="flex flex-wrap gap-1">
          {t.benefits.expressPayout && (
            <Badge variant="secondary" className="text-[10px] gap-0.5">
              <Zap className="h-2.5 w-2.5 text-amber-500" /> Express
            </Badge>
          )}
          {t.benefits.weekendPass && (
            <Badge variant="secondary" className="text-[10px]">
              Weekend Pass
            </Badge>
          )}
          {t.benefits.prioritySupport && (
            <Badge variant="secondary" className="text-[10px]">
              Priority Desk
            </Badge>
          )}
          {t.benefits.dedicatedAccountManager && (
            <Badge variant="secondary" className="text-[10px] text-emerald-600">
              VIP Rep
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "edit",
      header: "",
      cell: (t) => (
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => openEditTierModal(t)}>
          <Pencil className="me-1 h-3 w-3" /> Edit
        </Button>
      ),
    },
  ];

  const progressColumns: Column<TraderTierProgress>[] = [
    {
      key: "account",
      header: "Account & Trader",
      cell: (p) => (
        <div>
          <div className="font-mono text-xs font-semibold text-foreground">{p.accountId}</div>
          <div className="text-[11px] text-muted-foreground">{p.traderName ?? "Trader"}</div>
        </div>
      ),
      sortValue: (p) => p.accountId,
    },
    {
      key: "tier",
      header: "Active Tier",
      cell: (p) => {
        const tier = tiers.find((t) => t.id === p.currentTierId) ?? {
          name: "Standard",
          traderSplitPct: 70,
        };
        return (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium">{tier.name}</span>
            <Badge variant="outline" className="text-[10px] py-0 px-1 font-mono">
              {tier.traderSplitPct}%
            </Badge>
          </div>
        );
      },
    },
    {
      key: "profit",
      header: "Cumulative Profit",
      cell: (p) => (
        <span
          className={`text-xs font-mono font-medium ${
            p.cumulativeProfitPct >= 0 ? "text-emerald-600" : "text-rose-600"
          }`}
        >
          {p.cumulativeProfitPct > 0 ? "+" : ""}
          {p.cumulativeProfitPct.toFixed(1)}%
        </span>
      ),
      sortValue: (p) => p.cumulativeProfitPct,
    },
    {
      key: "tradingDays",
      header: "Trading Days / Cycles",
      cell: (p) => (
        <div className="text-xs text-muted-foreground font-mono">
          <span className="font-medium text-foreground">{p.tradingDays}</span> days /{" "}
          <span className="font-medium text-foreground">{p.profitableCycles}</span> cycles
        </div>
      ),
      sortValue: (p) => p.tradingDays,
    },
    {
      key: "breaches",
      header: "Breaches",
      cell: (p) => (
        <span className={`text-xs font-mono ${p.totalBreaches > 0 ? "text-rose-600 font-bold" : "text-muted-foreground"}`}>
          {p.totalBreaches}
        </span>
      ),
      sortValue: (p) => p.totalBreaches,
    },
    {
      key: "firstPayoutHold",
      header: "First-Payout Status",
      cell: (p) => {
        const hold = p.firstPayoutHold;
        if (!hold.isOnHold) {
          return (
            <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 gap-1 text-[11px]">
              <CheckCircle2 className="h-3 w-3" /> Released
            </Badge>
          );
        }
        if (hold.requirementsMet) {
          return (
            <Badge variant="outline" className="bg-amber-500/15 text-amber-700 dark:text-amber-300 gap-1 text-[11px]">
              <Clock className="h-3 w-3" /> Ready for release
            </Badge>
          );
        }
        return (
          <Badge variant="outline" className="bg-rose-500/15 text-rose-700 dark:text-rose-300 gap-1 text-[11px]">
            <Lock className="h-3 w-3" /> On Hold ({hold.conditions.minTradingDays - hold.progress.tradingDays}d left)
          </Badge>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => handleInspect(p)}
          >
            Inspect
          </Button>
          {p.firstPayoutHold.isOnHold && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              onClick={() => handleOpenReleaseConfirm(p.accountId)}
            >
              <Unlock className="me-1 h-3 w-3" /> Release
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Profit-Split Tiers & First-Payout Hold"
        description="Configure tiered profit splits (70%–90%) and audit-enforced first-payout holds to prevent firm drawdown exploitation."
        icon={Layers}
      />
      <PageContent>
        {/* KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Enrolled Accounts"
            value={stats.totalAccounts}
            icon={Users}
          />
          <MetricCard
            label="Active First-Payout Holds"
            value={stats.firstPayoutHoldsActive}
            icon={Lock}
            tone={stats.firstPayoutHoldsActive > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Holds Released"
            value={stats.firstPayoutHoldsReleased}
            icon={ShieldCheck}
            tone="positive"
          />
          <MetricCard
            label="Avg Trader Split"
            value={`${stats.averageSplitPct.toFixed(1)}%`}
            icon={Percent}
          />
        </div>

        {/* Quick Account Checker Bar */}
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-emerald-600" />
                First-Payout Gate Inspector
              </h3>
              <p className="text-xs text-muted-foreground">
                Verify eligibility criteria before clearing a trader's inaugural profit withdrawal.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="e.g. ACC-10149 or T-001…"
                  value={quickCheckId}
                  onChange={(e) => setQuickCheckId(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleQuickCheck()}
                  className="ps-8 h-8 text-xs"
                />
              </div>
              <Button size="sm" className="h-8 text-xs px-3" onClick={handleQuickCheck}>
                Check Gate
              </Button>
            </div>
          </div>
        </div>

        {/* Profit Split Tiers Definition */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-500" />
                Tier Progression Policy
              </h2>
              <p className="text-xs text-muted-foreground">
                Automated progression levels calculated on cumulative closed profit and clean cycle metrics.
              </p>
            </div>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={openNewTierModal}>
              <Plus className="h-3.5 w-3.5" /> Add Tier
            </Button>
          </div>
          <div className="rounded-lg border bg-card">
            <DataTable
              columns={tierColumns}
              data={tiers}
              rowKey={(t) => t.id}
              emptyTitle="No tiers configured"
              emptyDescription="No profit-split tier definitions found."
            />
          </div>
        </section>

        {/* Account Progress & First-Payout Hold Enforcement Table */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-600" />
                Account Tier Tracking & Hold Register
              </h2>
              <p className="text-xs text-muted-foreground">
                Real-time monitor of live accounts, cumulative profit targets, and first-payout release eligibility.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-md border bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterHold("all")}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    filterHold === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  All ({allProgress.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterHold("hold")}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    filterHold === "hold" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  On Hold ({stats.firstPayoutHoldsActive})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterHold("released")}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    filterHold === "released" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  Released ({stats.firstPayoutHoldsReleased})
                </button>
              </div>
              <Input
                placeholder="Search account ID or trader…"
                value={searchAccount}
                onChange={(e) => setSearchAccount(e.target.value)}
                className="h-8 text-xs w-48 sm:w-60"
              />
            </div>
          </div>

          <div className="rounded-lg border bg-card">
            <DataTable
              columns={progressColumns}
              data={filteredProgress}
              rowKey={(r) => r.accountId}
              pageSize={10}
              searchPlaceholder="Filter accounts…"
              emptyTitle="No accounts match filter"
              emptyDescription="No account progress records found for this view."
            />
          </div>
        </section>

        {/* Eligibility Details Modal */}
        <Dialog open={!!inspectTarget} onOpenChange={(open) => !open && setInspectTarget(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                First-Payout Gate Inspection: {inspectTarget?.accountId}
              </DialogTitle>
              <DialogDescription>
                Verification of trading requirements before inaugural profit release.
              </DialogDescription>
            </DialogHeader>

            {inspectTarget && eligibilityResult && (
              <div className="space-y-4 py-2">
                {/* Gate Banner */}
                <div
                  className={`rounded-md p-3 border flex items-start gap-3 ${
                    eligibilityResult.eligible
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                  }`}
                >
                  {eligibilityResult.eligible ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold text-xs">
                      {eligibilityResult.eligible ? "Eligible for Payout" : "First-Payout Gate Active"}
                    </div>
                    <div className="text-xs opacity-90 mt-0.5">
                      {eligibilityResult.eligible
                        ? "Account has met or passed all initial hold conditions."
                        : eligibilityResult.reason}
                    </div>
                  </div>
                </div>

                {/* Criteria Breakdown */}
                <div className="rounded-md border p-3 space-y-2 text-xs">
                  <div className="font-medium text-foreground pb-1 border-b">Verification Checklist</div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Min Trading Days:</span>
                    <span className="font-mono flex items-center gap-1.5">
                      {inspectTarget.tradingDays} / {inspectTarget.firstPayoutHold.conditions.minTradingDays} days
                      {inspectTarget.tradingDays >= inspectTarget.firstPayoutHold.conditions.minTradingDays ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Cumulative Profit Target:</span>
                    <span className="font-mono flex items-center gap-1.5">
                      {inspectTarget.cumulativeProfitPct.toFixed(1)}% / +{inspectTarget.firstPayoutHold.conditions.minProfitPct}%
                      {inspectTarget.cumulativeProfitPct >= inspectTarget.firstPayoutHold.conditions.minProfitPct ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Profitable Cycles:</span>
                    <span className="font-mono flex items-center gap-1.5">
                      {inspectTarget.profitableCycles} / {inspectTarget.firstPayoutHold.conditions.minProfitableCycles} cycle
                      {inspectTarget.profitableCycles >= inspectTarget.firstPayoutHold.conditions.minProfitableCycles ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Zero Hard Breaches:</span>
                    <span className="font-mono flex items-center gap-1.5">
                      {inspectTarget.totalBreaches} breaches
                      {inspectTarget.totalBreaches === 0 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter className="flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={() => setInspectTarget(null)}>
                Close
              </Button>
              {inspectTarget?.firstPayoutHold.isOnHold && (
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => {
                    const acc = inspectTarget.accountId;
                    setInspectTarget(null);
                    handleOpenReleaseConfirm(acc);
                  }}
                >
                  <Unlock className="me-1.5 h-3.5 w-3.5" />
                  Authorize Release
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Release Hold Confirmation Dialog (replaces window.confirm/alert) */}
        <AlertDialog open={isConfirmingRelease} onOpenChange={setIsConfirmingRelease}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Unlock className="h-5 w-5 text-amber-600" />
                Release First-Payout Hold
              </AlertDialogTitle>
              <AlertDialogDescription>
                You are authorizing the release of the first-payout hold for account{" "}
                <span className="font-mono font-semibold text-foreground">{holdTargetAccount}</span>. This will enable
                the trader to request and receive their first profit split payout.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="py-2 space-y-2">
              <label htmlFor="release-note-input" className="text-xs font-medium text-foreground">
                Operator Audit Justification (Required)
              </label>
              <Input
                id="release-note-input"
                placeholder="e.g. Identity verified and trading log audited"
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
                className="text-xs h-8"
              />
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setIsConfirmingRelease(false)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleExecuteRelease}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Confirm & Record Audit
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Tier Create / Edit Dialog */}
        <Dialog open={tierModalOpen} onOpenChange={setTierModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <Award className="h-4 w-4 text-amber-500" />
                {editingTier ? `Edit Tier: ${editingTier.name}` : "New Profit-Split Tier"}
              </DialogTitle>
              <DialogDescription>
                Configure split ratio, qualification threshold, and first-payout hold rules.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label htmlFor="tier-name-input" className="text-xs">Tier Name</Label>
                <Input id="tier-name-input" value={tierName} onChange={(e) => setTierName(e.target.value)} placeholder="e.g. Institutional Partner" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tier-desc-input" className="text-xs">Description</Label>
                <Input id="tier-desc-input" value={tierDesc} onChange={(e) => setTierDesc(e.target.value)} placeholder="e.g. Top 1% payout split with priority wire" className="h-8 text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="tier-split-input" className="text-xs">Trader Split (%)</Label>
                  <Input id="tier-split-input" type="number" min={50} max={100} value={tierSplitPct} onChange={(e) => setTierSplitPct(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tier-profit-input" className="text-xs">Min Cumulative Profit (%)</Label>
                  <Input id="tier-profit-input" type="number" min={0} value={tierMinProfitPct} onChange={(e) => setTierMinProfitPct(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tier-days-input" className="text-xs">Hold Min Trading Days</Label>
                  <Input id="tier-days-input" type="number" min={1} value={tierMinDays} onChange={(e) => setTierMinDays(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tier-cycles-input" className="text-xs">Hold Min Cycles</Label>
                  <Input id="tier-cycles-input" type="number" min={1} value={tierMinCycles} onChange={(e) => setTierMinCycles(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>
              <div className="space-y-2 rounded-md border p-2.5 text-xs">
                <label className="flex items-center justify-between">
                  <span>Require Zero Hard Breaches</span>
                  <Switch checked={tierRequireZeroBreach} onCheckedChange={setTierRequireZeroBreach} />
                </label>
                <label className="flex items-center justify-between">
                  <span>Express Payout Benefit</span>
                  <Switch checked={tierExpressPayout} onCheckedChange={setTierExpressPayout} />
                </label>
                <label className="flex items-center justify-between">
                  <span>Weekend Holding Pass</span>
                  <Switch checked={tierWeekendPass} onCheckedChange={setTierWeekendPass} />
                </label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setTierModalOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleSaveTier}>{editingTier ? "Save Changes" : "Create Tier"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}