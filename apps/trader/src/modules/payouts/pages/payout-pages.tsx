"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  KeyRound,
  Landmark,
  Lock,
  MessageSquareWarning,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  DEFAULT_RISE_TREASURY_STATE,
  evaluateConsistencyRule,
  getRiseTreasuryVersion,
  mutateRiseInvite,
  readRiseTreasuryState,
  subscribeRiseTreasury,
} from "@pfaas/platform-core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCountLabel } from "@/components/shell/header-helpers";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  addWithdrawalMethod,
  closeAllAccountPositions,
  getActiveAccount,
  removeWithdrawalMethod,
  requestTraderPayout,
  setDefaultWithdrawalMethod,
  useTraderStore,
  type TraderAccount,
  type WithdrawalMethodItem,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { EmbeddedKycEsignModal } from "../components/embedded-kyc-esign-modal";
import { PayoutStatusTracker } from "../components/payout-status-tracker";

function resolveEvalFeeRefundUsd(account: TraderAccount): number {
  if (account.completedPayouts > 0) return 0;
  if (account.programName.toLowerCase().includes("instant")) return 0;
  if (account.startingBalance >= 200_000) return 999;
  if (account.startingBalance >= 100_000) return 529;
  if (account.startingBalance >= 50_000) return 319;
  return 199;
}

function resolveConsistencyPolicy(account: TraderAccount): {
  applicable: boolean;
  capPct: number;
  label: string;
} {
  const lower = account.programName.toLowerCase();
  if (lower.includes("2-step")) {
    return { applicable: false, capPct: 100, label: "N/A on 2-Step Evaluation" };
  }
  if (lower.includes("instant")) {
    return { applicable: true, capPct: 35, label: "Max 35% Best-Day Share (Instant)" };
  }
  return { applicable: true, capPct: 45, label: "Max 45% Best-Day Share (1-Step)" };
}

function isPayoutDateEligible(nextEligibleDate: string): boolean {
  const norm = nextEligibleDate.trim().toLowerCase();
  if (norm.includes("available") || norm.includes("now") || norm.includes("eligible")) {
    return true;
  }
  if (norm.includes("after")) return false;
  const parsed = Date.parse(nextEligibleDate);
  if (Number.isNaN(parsed)) return true;
  return parsed <= Date.now();
}

function maskDestination(type: WithdrawalMethodItem["type"], raw: string): string {
  const trimmed = raw.trim();
  if (type === "rise" || type === "wise") {
    const [user, domain] = trimmed.split("@");
    if (!domain) return trimmed;
    return `${user.slice(0, 2)}•••@${domain}`;
  }
  if (trimmed.length <= 10) return trimmed;
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`;
}

export function PayoutEligibilityPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const [selectedId, setSelectedId] = useState(
    fundedAccounts[0]?.id ?? store.accounts[0]?.id ?? "",
  );
  const acc =
    store.accounts.find((a) => a.id === selectedId) ?? getActiveAccount(store);
  const openPosCount = store.positions.filter((p) => p.accountId === acc.id).length;
  const availableProfit = Math.max(0, Number((acc.balance - acc.startingBalance).toFixed(2)));
  const trades = store.closedTrades.filter((t) => t.accountId === acc.id);

  // Profitable trading days breakdown
  const pnlByDay = new Map<string, number>();
  for (const t of trades) {
    const day = t.closedAt.slice(0, 10);
    pnlByDay.set(day, (pnlByDay.get(day) ?? 0) + t.netPnl);
  }
  const profitableDaysCount = Array.from(pnlByDay.values()).filter((v) => v > 0).length;
  const effectiveProfitableDays = Math.max(
    profitableDaysCount,
    acc.phase === "funded" ? Math.min(acc.tradingDaysCompleted, acc.minTradingDays) : profitableDaysCount,
  );

  const consistencyPolicy = resolveConsistencyPolicy(acc);
  const consistency = evaluateConsistencyRule(trades, consistencyPolicy.capPct);
  const consistencyPassed = !consistencyPolicy.applicable || consistency.passesRule;

  const cycleEligible = acc.phase === "funded" && isPayoutDateEligible(acc.nextPayoutEligibleDate);
  const hasVerifiedMethod = store.withdrawalMethods.some((m) => m.verified);
  const taxFormSigned = store.taxResidency.status === "signed";
  const agreementSigned = Boolean(store.kyc.agreementSignedAt);
  const kycVerified = store.kyc.status === "verified";
  const kycOrAgreementPending = !kycVerified || !agreementSigned;

  const checks: Array<{
    label: string;
    ok: boolean;
    detail: string;
    actionHref?: string;
    actionLabel?: string;
    hardGate: boolean;
  }> = [
    {
      label: "Funded Live Account Status",
      ok: acc.phase === "funded",
      detail: acc.phase === "funded" ? `Active Funded (${acc.profitSplitPct}% split)` : `Evaluation Stage (${acc.phase.replace("_", " ")})`,
      hardGate: true,
    },
    {
      label: "Payout Cycle / Next Eligible Date",
      ok: cycleEligible,
      detail: acc.nextPayoutEligibleDate || "Available Now",
      hardGate: true,
    },
    {
      label: "KYC Identity & Liveness Verified",
      ok: kycVerified,
      detail: store.kyc.status.replace("_", " "),
      hardGate: true,
    },
    {
      label: "Funded Contractor Agreement Signed",
      ok: agreementSigned,
      detail: agreementSigned
        ? `Signed ${store.kyc.agreementSignedAt?.slice(0, 10)}`
        : "Signature required before disbursement",
      hardGate: true,
    },
    {
      label: "Tax Residency Form (W-8BEN / W-9)",
      ok: taxFormSigned,
      detail: taxFormSigned
        ? `${store.taxResidency.formType} on file (${store.taxResidency.signedAt?.slice(0, 10) ?? "Signed"})`
        : "Required before payout release",
      actionHref: !taxFormSigned ? "/tax-documents" : undefined,
      actionLabel: "Sign Tax Form",
      hardGate: true,
    },
    {
      label: "Verified Withdrawal Destination",
      ok: hasVerifiedMethod,
      detail: hasVerifiedMethod
        ? `${formatCountLabel(store.withdrawalMethods.filter((m) => m.verified).length, "verified method")} on file`
        : "Add & verify a payout method",
      actionHref: !hasVerifiedMethod ? "/withdrawal-methods" : undefined,
      actionLabel: "Add Method",
      hardGate: true,
    },
    {
      label: "Minimum & Profitable Trading Days",
      ok: acc.tradingDaysCompleted >= acc.minTradingDays,
      detail: `${acc.tradingDaysCompleted}/${acc.minTradingDays} total days · ${formatCountLabel(effectiveProfitableDays, "profitable day")}`,
      hardGate: true,
    },
    {
      label: "Minimum Realized Profit ($100+)",
      ok: availableProfit >= 100,
      detail: formatUsd(availableProfit),
      hardGate: true,
    },
    {
      label: `Consistency Rule (${consistencyPolicy.label})`,
      ok: consistencyPassed,
      detail: !consistencyPolicy.applicable
        ? "Not required on 2-Step plans"
        : consistencyPassed
          ? `${consistency.bestDaySharePct}% best-day share (${consistencyPolicy.capPct}% max)`
          : `${consistency.bestDaySharePct}% best-day share · Need +${formatUsd(consistency.additionalProfitNeededUsd)} more profit`,
      hardGate: true,
    },
    {
      label: "No Open Positions",
      ok: openPosCount === 0,
      detail: formatCountLabel(openPosCount, "open position"),
      hardGate: true,
    },
  ];

  const allHardGatesPassed = checks.filter((c) => c.hardGate).every((c) => c.ok);

  const handleFlatten = () => {
    const count = closeAllAccountPositions(acc.id);
    toast({
      title: `Closed ${formatCountLabel(count, "open position")} on ${acc.id}`,
      description: "Account is now flat and ready for payout submission.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payout Eligibility Checker"
        description="Pre-flight compliance check across Funded status, payout cycle, KYC, Funded Agreement, W-8BEN/W-9 tax form, consistency, and flat positions."
        actions={
          allHardGatesPassed ? (
            <Button asChild>
              <Link href={`/payout-request?account=${encodeURIComponent(acc.id)}`}>
                Proceed to Request Payout
              </Link>
            </Button>
          ) : (
            <Button disabled title="Complete all required eligibility gates below to request a payout">
              <Lock className="mr-1.5 h-3.5 w-3.5" />
              Proceed to Request Payout
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="space-y-0.5">
            <div className="text-sm font-medium">Inspect Account</div>
            <div className="text-xs text-muted-foreground">
              {acc.programName} · Drawdown:{" "}
              {acc.trailingDrawdown ? `EOD Trailing ${acc.maxDrawdownPct}%` : `Static Balance ${acc.maxDrawdownPct}%`}
            </div>
          </div>
          <Select value={acc.id} onValueChange={setSelectedId}>
            <SelectTrigger className="w-full truncate sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {store.accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.id} — {a.label} ({a.phase === "funded" ? "Funded" : "Eval"})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Safety Buffer / Trailing DD Protection Notice */}
      <Card
        className={
          acc.trailingDrawdown
            ? "border-amber-500/40 bg-amber-500/[0.08]"
            : "border-primary/25 bg-primary/[0.04]"
        }
      >
        <CardContent className="flex items-start gap-3 py-4 text-xs">
          <ShieldAlert
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              acc.trailingDrawdown ? "text-amber-600" : "text-primary"
            }`}
          />
          <div className="space-y-1">
            <div className="font-semibold text-foreground">
              {acc.trailingDrawdown
                ? "Trailing Drawdown Safety Buffer Protection Notice"
                : "Static Drawdown Cushion Guidance"}
            </div>
            <p className="text-muted-foreground leading-relaxed">
              {acc.trailingDrawdown
                ? `On EOD Trailing drawdown accounts, withdrawing 100% of realized profit resets your balance to ${formatUsd(acc.startingBalance)} where your trailing floor is locked — leaving $0 drawdown buffer and causing an immediate breach on your next losing tick. Retain at least a 2%–4% profit cushion (${formatUsd(acc.startingBalance * 0.02)}–${formatUsd(acc.startingBalance * 0.04)}) inside the account.`
                : `Your static drawdown floor remains anchored at ${formatUsd(acc.startingBalance * (1 - acc.maxDrawdownPct / 100))}. Retaining a 2% profit buffer (${formatUsd(acc.startingBalance * 0.02)}) provides extra breathing room above starting capital.`}
            </p>
          </div>
        </CardContent>
      </Card>

      {openPosCount > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold text-foreground">
                  {formatCountLabel(openPosCount, "open position")} on {acc.id}
                </div>
                <p className="text-xs text-muted-foreground">
                  All open positions must be closed before submitting a payout request.
                </p>
              </div>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline" className="shrink-0 whitespace-nowrap">
                  Close open positions
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Close {formatCountLabel(openPosCount, "open position")} on {acc.id}?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    This immediately closes every open trade on {acc.id} at current market prices so
                    your account is flat for payout review. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleFlatten}>
                    Close all positions
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      ) : null}

      {kycOrAgreementPending ? (
        <Card className="border-destructive/40 bg-destructive/10">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <div className="font-semibold text-foreground">
                  KYC Verification &amp; Funded Agreement Required
                </div>
                <p className="text-xs text-muted-foreground">
                  Upload Government ID + Proof of Address + selfie liveness and e-sign your Funded Agreement right here.
                </p>
              </div>
            </div>
            <Button size="sm" onClick={() => setKycModalOpen(true)}>
              Complete KYC &amp; E-Sign
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!consistencyPassed && consistencyPolicy.applicable ? (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex flex-col gap-2 py-4 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">
                Consistency Rule Not Met ({consistency.bestDaySharePct}% vs {consistencyPolicy.capPct}% Max)
              </div>
              <p className="text-muted-foreground">
                Best single trading day ({consistency.bestDayDate ?? "Recent"}) generated{" "}
                <strong className="font-mono text-foreground">{formatUsd(consistency.bestDayPnlUsd)}</strong>.
                Earn an additional{" "}
                <strong className="font-mono text-amber-800 dark:text-amber-300">
                  {formatUsd(consistency.additionalProfitNeededUsd)}
                </strong>{" "}
                in realized profits on subsequent days to unlock payout eligibility.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {checks.map((c) => (
          <Card
            key={c.label}
            className={!c.ok ? "border-amber-500/35 bg-amber-500/[0.03]" : undefined}
          >
            <CardContent className="flex items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{c.label}</div>
                <div className="text-xs text-muted-foreground">{c.detail}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {c.actionHref && c.actionLabel ? (
                  <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                    <Link href={c.actionHref}>{c.actionLabel}</Link>
                  </Button>
                ) : null}
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                    c.ok
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {c.ok ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Passed
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" />
                      Required
                    </>
                  )}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <EmbeddedKycEsignModal open={kycModalOpen} onOpenChange={setKycModalOpen} />
    </div>
  );
}

export function PayoutRequestPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [submittedPayoutId, setSubmittedPayoutId] = useState<string | null>(null);

  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const paramAccId = params.get("account");
  const initialAccId = fundedAccounts.some((a) => a.id === paramAccId)
    ? (paramAccId as string)
    : (fundedAccounts[0]?.id ?? "");

  const [accountId, setAccountId] = useState(initialAccId);
  const account = fundedAccounts.find((a) => a.id === accountId) ?? fundedAccounts[0];
  const availableProfit = account
    ? Math.max(0, Number((account.balance - account.startingBalance).toFixed(2)))
    : 0;
  const openPositions = account
    ? store.positions.filter((p) => p.accountId === account.id)
    : [];
  const openPosCount = openPositions.length;

  const [amount, setAmount] = useState(
    availableProfit > 0 ? String(Math.floor(availableProfit)) : "0",
  );
  const [includeFeeRefund, setIncludeFeeRefund] = useState(true);

  const defaultMethod =
    store.withdrawalMethods.find((m) => m.isDefault) ?? store.withdrawalMethods[0];
  const [methodId, setMethodId] = useState(defaultMethod?.id ?? "");

  const chosenMethod =
    store.withdrawalMethods.find((m) => m.id === methodId) ?? defaultMethod;
  const minRequired = chosenMethod?.minUsd ?? 100;

  const handleAccountChange = (nextId: string) => {
    setAccountId(nextId);
    const nextAcc = fundedAccounts.find((a) => a.id === nextId);
    const nextAvail = nextAcc
      ? Math.max(0, Math.floor(nextAcc.balance - nextAcc.startingBalance))
      : 0;
    setAmount(String(nextAvail));
  };

  const applyCushionPreset = (cushionPct: number) => {
    if (!account) return;
    const cushionUsd = Number(((account.startingBalance * cushionPct) / 100).toFixed(2));
    const withdrawable = Math.max(0, Number((availableProfit - cushionUsd).toFixed(2)));
    setAmount(String(withdrawable));
  };

  const handleFlattenPositions = () => {
    if (!account) return;
    const floatingPnl = openPositions.reduce((s, p) => s + p.unrealizedPnl, 0);
    const expectedBalance = Number((account.balance + floatingPnl).toFixed(2));
    const expectedAvail = Math.max(0, Math.floor(expectedBalance - account.startingBalance));
    const closedCount = closeAllAccountPositions(account.id);
    if (
      Number(amount) === 0 ||
      Number(amount) > expectedAvail ||
      Math.abs(Number(amount) - Math.floor(availableProfit)) < 1
    ) {
      setAmount(String(expectedAvail));
    }
    toast({
      title: `Closed ${formatCountLabel(closedCount, "open position")}`,
      description: `${account.id} is now flat with ${formatUsd(expectedAvail)} realized profit unlocked.`,
    });
  };

  const gross = Math.max(0, Number(amount) || 0);
  const splitPct = account?.profitSplitPct ?? 80;
  const traderProfitShareUsd = Number(((gross * splitPct) / 100).toFixed(2));
  const firmShareUsd = Number((gross - traderProfitShareUsd).toFixed(2));
  const eligibleFeeRefundUsd = account ? resolveEvalFeeRefundUsd(account) : 0;
  const appliedFeeRefundUsd = includeFeeRefund ? eligibleFeeRefundUsd : 0;
  const railProcessingFeeUsd = chosenMethod?.type === "bank_wire" ? 25 : 0;
  const netDisbursedUsd = Math.max(
    0,
    Number((traderProfitShareUsd + appliedFeeRefundUsd - railProcessingFeeUsd).toFixed(2)),
  );

  const postPayoutBalance = account
    ? Number(Math.max(account.startingBalance, account.balance - gross).toFixed(2))
    : 0;
  const remainingProfitCushionUsd = account
    ? Math.max(0, Number((availableProfit - gross).toFixed(2)))
    : 0;
  const remainingCushionPct = account
    ? Number(((remainingProfitCushionUsd / account.startingBalance) * 100).toFixed(2))
    : 0;

  // Post-payout drawdown headroom calculation
  const staticFloorUsd = account
    ? account.startingBalance * (1 - account.maxDrawdownPct / 100)
    : 0;
  const postPayoutDdHeadroomUsd = account
    ? account.trailingDrawdown
      ? remainingProfitCushionUsd
      : Math.max(0, Number((postPayoutBalance - staticFloorUsd).toFixed(2)))
    : 0;
  const lowCushionWarning = account && gross > 0 && remainingCushionPct < 2;

  const kycBlocked = store.kyc.status !== "verified" || !store.kyc.agreementSignedAt;
  const taxBlocked = store.taxResidency.status !== "signed";
  const cooldownActive = Boolean(
    chosenMethod?.cooldownEndsAt && Date.parse(chosenMethod.cooldownEndsAt) > Date.now(),
  );
  const belowMin = gross < minRequired;
  const exceedsAvail = gross > availableProfit;
  const isBlocked =
    !account ||
    kycBlocked ||
    taxBlocked ||
    openPosCount > 0 ||
    !chosenMethod ||
    cooldownActive ||
    belowMin ||
    exceedsAvail;

  const submittedPayout = submittedPayoutId
    ? store.payouts.find((p) => p.id === submittedPayoutId) ?? null
    : null;

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const riseVersion = useSyncExternalStore(
    subscribeRiseTreasury,
    getRiseTreasuryVersion,
    () => 0,
  );
  const riseTreasury = useMemo(() => {
    void riseVersion;
    return isHydrated ? readRiseTreasuryState() : DEFAULT_RISE_TREASURY_STATE;
  }, [isHydrated, riseVersion]);
  const traderRiseInvite =
    riseTreasury.invites.find((inv) => inv.id === "RIS-INV-7721") ??
    riseTreasury.invites[0] ??
    null;

  const handleCompleteRiseOnboarding = () => {
    if (!traderRiseInvite) return;
    mutateRiseInvite(traderRiseInvite.id, "mark_onboarded");
    toast({
      title: "RiseID Contractor Onboarding Verified",
      description: `contractor.onboarded synced to Prop Admin treasury for ${traderRiseInvite.payoutRef}.`,
    });
  };

  const handleOpenOtpConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlocked) return;
    setOtpCode("");
    setOtpModalOpen(true);
  };

  const handleConfirmOtpAndSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    if (!/^\d{6}$/.test(otpCode.trim())) {
      toast({
        title: "Invalid 6-digit verification code",
        description: "Enter the 6-digit 2FA / Email OTP code to authorize withdrawal.",
        variant: "destructive",
      });
      return;
    }
    const res = requestTraderPayout({
      accountId: account.id,
      grossAmountUsd: gross,
      methodId,
      includeFeeRefund: includeFeeRefund && eligibleFeeRefundUsd > 0,
    });
    if (!res.ok) {
      toast({ title: "Payout blocked", description: res.message, variant: "destructive" });
      return;
    }
    setOtpModalOpen(false);
    setSubmittedPayoutId(res.payout.id);
    toast({
      title: `Payout ${res.payout.id} authorized & queued`,
      description: `${formatUsd(res.payout.netPayoutUsd)} net disbursement routed to ${res.payout.methodLabel}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Request Profit Split Payout"
        description="Choose how much profit to withdraw, pick a verified payout method, and confirm with 2FA."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/withdrawal-methods">Manage Withdrawal Methods</Link>
          </Button>
        }
      />

      {submittedPayout ? (
        <Card className="border-emerald-500/40 bg-emerald-500/[0.06]">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Payout Request {submittedPayout.id} Live Status
              </CardTitle>
              <CardDescription>
                {formatUsd(submittedPayout.netPayoutUsd)} net to {submittedPayout.methodLabel} · Ref{" "}
                <span className="font-mono">{submittedPayout.txHashOrRef}</span>
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/payout-detail?id=${submittedPayout.id}`}>
                Open Settlement Statement
                <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <PayoutStatusTracker payout={submittedPayout} />
          </CardContent>
        </Card>
      ) : null}

      {!account ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            You do not have an active funded account yet. Pass an evaluation or switch to a funded account.
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleOpenOtpConfirm} className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            {openPosCount > 0 ? (
              <Card className="border-amber-500/40 bg-amber-500/10">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-2.5 text-sm">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground">
                        Close {formatCountLabel(openPosCount, "open position")} before requesting a payout
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Close active trades on {account.id} to lock realized profit ({formatUsd(availableProfit)} available).
                      </p>
                    </div>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full shrink-0 whitespace-nowrap sm:w-auto"
                      >
                        Close open positions
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Close {formatCountLabel(openPosCount, "open position")} on {account.id}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This immediately closes every active trade on {account.id} at current
                          market prices so you can submit your payout request. This action cannot be
                          undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleFlattenPositions}>
                          Close all positions
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </CardContent>
              </Card>
            ) : null}

            {kycBlocked ? (
              <Card className="border-destructive/40 bg-destructive/10">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <div className="font-semibold text-destructive">
                      KYC Verification &amp; Funded Agreement Required
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Identity status is {store.kyc.status.replace("_", " ")}. Complete embedded KYC + Proof of Address and e-sign now.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => setKycModalOpen(true)}>
                      Complete KYC &amp; E-Sign
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/verification">Full Wizard</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {taxBlocked ? (
              <Card className="border-amber-500/40 bg-amber-500/10">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 text-sm">
                    <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-semibold text-foreground">
                        Tax Residency Form (W-8BEN / W-9) Pending
                      </div>
                      <p className="text-xs text-muted-foreground">
                        IRS &amp; international contractor compliance requires a signed W-9 or W-8BEN on file prior to disbursement.
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/tax-documents">Complete Tax Form</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            {traderRiseInvite ? (
              <Card
                className={
                  traderRiseInvite.stage === "awaiting_rise_invite"
                    ? "border-amber-500/40 bg-amber-500/10"
                    : "border-emerald-500/40 bg-emerald-500/5"
                }
              >
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 text-sm">
                    {traderRiseInvite.stage === "awaiting_rise_invite" ? (
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                        <span>
                          {traderRiseInvite.stage === "awaiting_rise_invite"
                            ? "Riseworks Contractor Invite Action Required"
                            : "Riseworks RiseID Verified"}
                        </span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {traderRiseInvite.payoutRef} · ${traderRiseInvite.amountUsd.toLocaleString()}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {traderRiseInvite.stage === "awaiting_rise_invite"
                          ? `Accept your Riseworks email invite (${traderRiseInvite.traderEmail}) to verify your RiseID and unlock payroll disbursement.`
                          : `Verified RiseID ${traderRiseInvite.riseId ?? "RISE-ID-99412"} — eligible for instant Riseworks batch settlement.`}
                      </p>
                    </div>
                  </div>
                  {traderRiseInvite.stage === "awaiting_rise_invite" ? (
                    <Button size="sm" onClick={handleCompleteRiseOnboarding}>
                      Complete RiseID Onboarding
                    </Button>
                  ) : (
                    <Badge className="bg-emerald-600 text-white shrink-0">
                      contractor.onboarded
                    </Badge>
                  )}
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wallet className="h-4 w-4 text-primary" />
                  Payout &amp; Safety Cushion Configuration
                </CardTitle>
                <CardDescription>
                  Account must be flat with at least {formatUsd(minRequired)} gross profit for{" "}
                  {chosenMethod?.label ?? "selected method"}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1.5">
                    <Label>Funded Account</Label>
                    <Select value={account.id} onValueChange={handleAccountChange}>
                      <SelectTrigger className="w-full truncate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fundedAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.id} — {a.label} (
                            {formatUsd(Math.max(0, a.balance - a.startingBalance))} avail)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="pay-amt">Gross Profit to Withdraw ($)</Label>
                    <Input
                      id="pay-amt"
                      type="number"
                      min={minRequired}
                      max={availableProfit}
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="font-mono"
                    />
                    <div className="text-[11px] text-muted-foreground">
                      Withdrawable realized profit:{" "}
                      <span className="font-mono font-semibold text-foreground">
                        {formatUsd(availableProfit)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Safety Buffer / Profit Cushion Retention Presets */}
                <div className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">
                      Safety Buffer / Profit Cushion Retention
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Retained Cushion: {formatUsd(remainingProfitCushionUsd)} ({remainingCushionPct}%)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { pct: 0, label: "Keep 0% (Max)" },
                      { pct: 2, label: `Keep 2% Cushion (${formatUsd(account.startingBalance * 0.02)})` },
                      { pct: 4, label: `Keep 4% Cushion (${formatUsd(account.startingBalance * 0.04)})` },
                    ].map((preset) => (
                      <Button
                        key={preset.pct}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => applyCushionPreset(preset.pct)}
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>

                  {lowCushionWarning ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <strong>
                          Low Post-Payout Buffer ({remainingCushionPct}% remaining)
                        </strong>
                        {account.trailingDrawdown
                          ? " — On trailing drawdown accounts, leaving less than a 2% cushion exposes your account to immediate breach once your trailing floor locks at starting balance."
                          : " — Leaving at least a 2% cushion protects your starting balance from normal intraday volatility."}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* 1st-Payout Evaluation Fee Refund Toggle */}
                {eligibleFeeRefundUsd > 0 ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                        <Award className="h-4 w-4" />
                        <span>1st-Payout Evaluation Fee Refund Eligible</span>
                        <Badge className="bg-emerald-600 text-white font-mono text-[10px]">
                          +{formatUsd(eligibleFeeRefundUsd)}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Automatically refund 100% of your base challenge fee with this first funded withdrawal.
                      </p>
                    </div>
                    <Switch
                      checked={includeFeeRefund}
                      onCheckedChange={setIncludeFeeRefund}
                      aria-label="Include 1st-payout evaluation fee refund"
                    />
                  </div>
                ) : null}

                <div className="min-w-0 space-y-1.5">
                  <Label>Settlement Destination</Label>
                  <Select value={methodId} onValueChange={setMethodId}>
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {store.withdrawalMethods.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label} · {m.destinationMasked} (Min ${m.minUsd} ·{" "}
                          {m.type === "bank_wire" ? "$25 fee" : "$0 fee"} · {m.settlementSla})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {chosenMethod?.type === "rise" ? (
                  <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <div className="font-semibold text-foreground">
                        Riseworks KYC-Match Requirement
                      </div>
                      <p className="text-muted-foreground">
                        Your Riseworks onboarding invitation and payout will be issued to{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {chosenMethod.destinationMasked}
                        </span>
                        . Legal name on Rise must match your verified KYC identity ({store.profile.fullName}).
                      </p>
                    </div>
                  </div>
                ) : null}

                {cooldownActive ? (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>
                      24-Hour Whitelist Security Cooldown active on {chosenMethod?.label} until{" "}
                      <span className="font-mono">
                        {chosenMethod?.cooldownEndsAt?.slice(0, 16).replace("T", " ")} UTC
                      </span>
                      . Select another verified destination or wait for lock expiry.
                    </span>
                  </div>
                ) : null}

                {belowMin ? (
                  <p className="text-xs text-destructive">
                    {chosenMethod?.label ?? "Selected method"} requires at least{" "}
                    {formatUsd(minRequired)} gross withdrawal.
                  </p>
                ) : exceedsAvail ? (
                  <p className="text-xs text-destructive">
                    Requested amount exceeds withdrawable realized profit (
                    {formatUsd(availableProfit)}).
                  </p>
                ) : null}

                <Button type="submit" disabled={isBlocked}>
                  <KeyRound className="mr-1.5 h-4 w-4" />
                  Authorize &amp; Submit Payout ({formatUsd(netDisbursedUsd)})
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Settlement Breakdown</CardTitle>
              <CardDescription>
                {account.profitSplitPct}/{100 - account.profitSplitPct} Split ·{" "}
                {chosenMethod?.settlementSla ?? "Fast Track"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Profit Withdrawn</span>
                <span className="font-mono tabular-nums">{formatUsd(gross)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Trader Profit Split ({splitPct}%)
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {formatUsd(traderProfitShareUsd)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">
                  Firm Share ({100 - splitPct}%)
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  -{formatUsd(firmShareUsd)}
                </span>
              </div>
              {appliedFeeRefundUsd > 0 ? (
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                  <span>1st Payout Fee Refund</span>
                  <span className="font-mono font-semibold tabular-nums">
                    +{formatUsd(appliedFeeRefundUsd)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">
                  Rail Processing Fee ({chosenMethod?.type === "bank_wire" ? "SWIFT Wire" : "Zero-Fee Rail"})
                </span>
                <span className="font-mono tabular-nums">
                  {railProcessingFeeUsd > 0 ? `-${formatUsd(railProcessingFeeUsd)}` : "$0.00"}
                </span>
              </div>
              <div className="flex justify-between border-t pt-2.5 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Net Disbursed</span>
                <span className="font-mono tabular-nums">{formatUsd(netDisbursedUsd)}</span>
              </div>

              <div className="space-y-2 border-t pt-3 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>Post-Payout Balance</span>
                  <span className="font-mono font-medium text-foreground tabular-nums">
                    {formatUsd(postPayoutBalance)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Drawdown cushion after payout</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      lowCushionWarning
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {formatUsd(postPayoutDdHeadroomUsd)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Profit Cushion Retained</span>
                  <span className="font-mono tabular-nums">
                    {formatUsd(remainingProfitCushionUsd)} ({remainingCushionPct}%)
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </form>
      )}

      {/* 2FA / Email OTP Confirmation Dialog */}
      <Dialog open={otpModalOpen} onOpenChange={setOtpModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" />
              2FA / Email OTP Payout Authorization
            </DialogTitle>
            <DialogDescription>
              Confirm disbursement of{" "}
              <strong className="font-mono text-foreground">{formatUsd(netDisbursedUsd)}</strong> to{" "}
              <strong className="text-foreground">{chosenMethod?.label}</strong> (
              <span className="font-mono">{chosenMethod?.destinationMasked}</span>).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmOtpAndSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="payout-otp" className="text-xs">
                  6-Digit Authenticator / Email OTP Code
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setOtpCode("482910")}
                >
                  Use Demo OTP (482910)
                </Button>
              </div>
              <Input
                id="payout-otp"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="text-center font-mono text-lg tracking-[0.4em]"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setOtpModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={otpCode.trim().length !== 6}>
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                Verify &amp; Release Payout
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <EmbeddedKycEsignModal open={kycModalOpen} onOpenChange={setKycModalOpen} />
    </div>
  );
}

export function PayoutHistoryPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "paid" | "processing" | "rejected"
  >("ALL");
  const [query, setQuery] = useState("");

  const paidPayouts = store.payouts.filter((p) => p.status === "paid");
  const inQueuePayouts = store.payouts.filter(
    (p) => p.status !== "paid" && p.status !== "rejected",
  );
  const rejectedPayouts = store.payouts.filter((p) => p.status === "rejected");

  const totalSettled = paidPayouts.reduce((s, p) => s + p.netPayoutUsd, 0);
  const totalProcessing = inQueuePayouts.reduce((s, p) => s + p.netPayoutUsd, 0);
  const totalGrossSettled = paidPayouts.reduce((s, p) => s + p.grossProfitUsd, 0);
  const totalFeeRefunds = paidPayouts.reduce((s, p) => s + (p.feeRefundUsd ?? 0), 0);
  const totalFirmShare = paidPayouts.reduce(
    (s, p) => s + (p.grossProfitUsd - (p.grossProfitUsd * p.traderSharePct) / 100),
    0,
  );

  // Dynamic average settlement SLA across settled payouts
  const slaSamplesHrs = paidPayouts
    .map((p) => {
      if (!p.settledAt) return null;
      const start = Date.parse(p.requestedAt);
      const end = Date.parse(p.settledAt);
      if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
      return (end - start) / 3_600_000;
    })
    .filter((v): v is number => v !== null);
  const avgSlaLabel =
    slaSamplesHrs.length > 0
      ? `${(slaSamplesHrs.reduce((a, b) => a + b, 0) / slaSamplesHrs.length).toFixed(1)} hrs`
      : paidPayouts.length > 0
        ? "< 24 hrs"
        : "—";

  const filteredPayouts = store.payouts.filter((p) => {
    if (statusFilter === "paid" && p.status !== "paid") return false;
    if (statusFilter === "processing" && (p.status === "paid" || p.status === "rejected")) {
      return false;
    }
    if (statusFilter === "rejected" && p.status !== "rejected") return false;
    const q = query.trim().toLowerCase();
    if (
      q &&
      !`${p.id} ${p.accountId} ${p.methodLabel} ${p.txHashOrRef}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const maxNetUsd = Math.max(1, ...store.payouts.map((p) => p.netPayoutUsd));

  const findPayoutCertificateHref = (payoutId: string, accountId: string) => {
    const cert = store.documents.find(
      (d) =>
        d.kind === "certificate" &&
        (d.title.toLowerCase().includes("payout") ||
          d.refCode.includes(payoutId) ||
          d.accountId === accountId),
    );
    return cert ? `/document-viewer?id=${cert.id}` : "/certificates";
  };

  const handleExportCsv = () => {
    const header =
      "PayoutID,AccountID,GrossProfitUSD,TraderSharePct,FeeRefundUSD,ProcessingFeeUSD,NetPayoutUSD,Method,Status,Reference,RequestedAt,SettledAt\n";
    const rows = filteredPayouts
      .map((p) =>
        [
          p.id,
          p.accountId,
          p.grossProfitUsd.toFixed(2),
          p.traderSharePct,
          (p.feeRefundUsd ?? 0).toFixed(2),
          (p.processingFeeUsd ?? 0).toFixed(2),
          p.netPayoutUsd.toFixed(2),
          `"${p.methodLabel}"`,
          p.status,
          p.txHashOrRef,
          p.requestedAt,
          p.settledAt ?? "",
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.profile.tenantId}-payout-ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Payout history CSV exported" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payout History"
        description="Audited settlement ledger, profit-split summaries, dynamic SLA telemetry, and downloadable CSV statements."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
            <Button asChild size="sm">
              <Link href="/payout-request">Request New Payout</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Total Settled Net"
          value={formatUsd(totalSettled)}
          hint={`${formatCountLabel(paidPayouts.length, "paid payout")}`}
          tone="positive"
          icon={<Landmark className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Gross vs Firm Share"
          value={formatUsd(totalGrossSettled)}
          hint={`Firm share: ${formatUsd(totalFirmShare)} · Refunds: +${formatUsd(totalFeeRefunds)}`}
        />
        <KpiMetricCard
          label="In Active Queue"
          value={formatUsd(totalProcessing)}
          hint={`${inQueuePayouts.length} pending · ${rejectedPayouts.length} rejected excluded`}
        />
        <KpiMetricCard
          label="Avg Settlement SLA"
          value={avgSlaLabel}
          hint={
            slaSamplesHrs.length > 0
              ? `Measured across ${formatCountLabel(slaSamplesHrs.length, "settled payout")}`
              : "24-hour payout guarantee"
          }
        />
      </div>

      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 xl:flex-row xl:items-end xl:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="text-base font-semibold text-foreground">
              Settlement &amp; Withdrawal Ledger
            </CardTitle>
            <CardDescription className="text-xs">
              Audited profit split settlements, evaluation fee refunds, blockchain hashes, and bank transfer references.
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="inline-flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {[
                { id: "ALL" as const, label: `All (${store.payouts.length})` },
                { id: "paid" as const, label: `Settled (${paidPayouts.length})` },
                { id: "processing" as const, label: `In Queue (${inQueuePayouts.length})` },
                { id: "rejected" as const, label: `Rejected (${rejectedPayouts.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === t.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ID, method, or reference..."
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredPayouts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  No payouts match &ldquo;{query.trim() || statusFilter}&rdquo;
                </p>
                <p className="text-xs text-muted-foreground">
                  Reset your search or status filter to view all withdrawal records.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatusFilter("ALL");
                  setQuery("");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                      <TableHead className="pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Payout Ref
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Source Account
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Settlement Rail
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Split
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Net Disbursed
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Live Status Tracker
                      </TableHead>
                      <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPayouts.map((p) => {
                      const barPct = Math.max(
                        8,
                        Math.min(100, Math.round((p.netPayoutUsd / maxNetUsd) * 100)),
                      );
                      const isCrypto =
                        p.methodLabel.toLowerCase().includes("usdc") ||
                        p.methodLabel.toLowerCase().includes("usdt") ||
                        p.methodLabel.toLowerCase().includes("crypto") ||
                        p.methodLabel.toLowerCase().includes("bitcoin");
                      return (
                        <TableRow key={p.id} className="transition-colors hover:bg-muted/35">
                          <TableCell className="py-3.5 pl-6 align-middle">
                            <div className="font-mono text-xs font-semibold text-foreground">
                              {p.id}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {p.requestedAt.slice(0, 10)} · {p.txHashOrRef}
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <div className="font-mono text-xs font-medium text-foreground">
                              {p.accountId}
                            </div>
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              Gross {formatUsd(p.grossProfitUsd)}
                              {p.feeRefundUsd ? ` · +$${p.feeRefundUsd} refund` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                              {isCrypto ? (
                                <Wallet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <Landmark className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              )}
                              <span>{p.methodLabel}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle font-mono text-xs font-semibold text-foreground tabular-nums">
                            {p.traderSharePct}%
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2.5">
                              <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted lg:block">
                                <div
                                  className={`h-full rounded-full ${
                                    p.status === "rejected"
                                      ? "bg-destructive/60"
                                      : "bg-emerald-600 dark:bg-emerald-400"
                                  }`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  p.status === "rejected"
                                    ? "text-muted-foreground line-through"
                                    : "text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {formatUsd(p.netPayoutUsd)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <PayoutStatusTracker payout={p} compact />
                          </TableCell>
                          <TableCell className="py-3.5 pr-6 text-right align-middle">
                            <div className="inline-flex items-center gap-1">
                              {p.status === "paid" ? (
                                <Button variant="ghost" size="sm" asChild>
                                  <Link
                                    href={findPayoutCertificateHref(p.id, p.accountId)}
                                    className="whitespace-nowrap text-xs"
                                  >
                                    <Award className="mr-1 h-3.5 w-3.5 text-primary" />
                                    Certificate
                                  </Link>
                                </Button>
                              ) : null}
                              <Button variant="ghost" size="sm" asChild>
                                <Link
                                  href={`/payout-detail?id=${p.id}`}
                                  className="whitespace-nowrap"
                                >
                                  Inspect
                                  <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                                </Link>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile <768px Stacked Cards */}
              <div className="divide-y divide-border/70 md:hidden">
                {filteredPayouts.map((p) => (
                  <div key={p.id} className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold text-foreground">
                          {p.id}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {p.requestedAt.slice(0, 10)} · {p.accountId}
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            p.status === "rejected"
                              ? "text-muted-foreground line-through"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {formatUsd(p.netPayoutUsd)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {p.traderSharePct}% of {formatUsd(p.grossProfitUsd)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">{p.methodLabel}</span>
                      <span className="font-mono">{p.txHashOrRef}</span>
                    </div>
                    <PayoutStatusTracker payout={p} compact />
                    <div className="flex justify-end gap-2 pt-1">
                      {p.status === "paid" ? (
                        <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                          <Link href={findPayoutCertificateHref(p.id, p.accountId)}>
                            <Award className="mr-1 h-3 w-3 text-primary" />
                            Certificate
                          </Link>
                        </Button>
                      ) : null}
                      <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                        <Link href={`/payout-detail?id=${p.id}`}>
                          Statement
                          <ArrowUpRight className="ml-1 h-3 w-3" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>
            Showing {filteredPayouts.length} of {store.payouts.length} settlement records.
          </span>
          <Link
            href="/withdrawal-methods"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
          >
            Manage Withdrawal Rails
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function PayoutDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const payout = store.payouts.find((p) => p.id === params.get("id")) ?? store.payouts[0];
  const matchedMethod = payout
    ? store.withdrawalMethods.find((m) =>
        payout.methodLabel.toLowerCase().includes(m.label.toLowerCase()),
      )
    : undefined;
  const matchedCert = payout
    ? store.documents.find(
        (d) =>
          d.kind === "certificate" &&
          (d.title.toLowerCase().includes("payout") || d.accountId === payout.accountId),
      )
    : undefined;

  const copyRef = (val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: "Reference copied", description: val });
  };

  if (!payout) {
    return (
      <div className="space-y-6">
        <PageHeader title="Payout Settlement Statement" description="No payout record found." />
      </div>
    );
  }

  const traderSplitUsd = Number(
    ((payout.grossProfitUsd * payout.traderSharePct) / 100).toFixed(2),
  );
  const firmShareUsd = Number((payout.grossProfitUsd - traderSplitUsd).toFixed(2));
  const feeRefundUsd = payout.feeRefundUsd ?? 0;
  const processingFeeUsd = payout.processingFeeUsd ?? 0;

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={`Payout Settlement Statement · ${payout.id}`}
          description="Official institutional profit-split statement, UTC audit trail, and automated risk sign-off."
          actions={
            <div className="flex flex-wrap gap-2">
              {payout.status === "paid" ? (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={matchedCert ? `/document-viewer?id=${matchedCert.id}` : "/certificates"}
                  >
                    <Award className="mr-1.5 h-4 w-4 text-primary" />
                    Payout Certificate
                  </Link>
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-4 w-4" />
                Print / Save PDF
              </Button>
              <Button size="sm" variant="ghost" asChild>
                <Link href="/payout-history">All Payouts</Link>
              </Button>
            </div>
          }
        />
      </div>

      <Card className="border-border/90 print:border-0 print:shadow-none">
        <CardHeader className="flex flex-col gap-4 border-b border-border/70 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-serif text-xl font-bold tracking-tight text-foreground">
                {store.profile.tenantName}
              </span>
              <Badge variant="outline" className="font-mono text-[10px] uppercase">
                Treasury Settlement Statement
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Independent Contractor Profit-Split Disbursement Record · Statement #{payout.id}
            </p>
          </div>
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <Badge
              variant={
                payout.status === "paid"
                  ? "default"
                  : payout.status === "rejected"
                    ? "destructive"
                    : "secondary"
              }
              className="uppercase"
            >
              {payout.status.replace("_", " ")}
            </Badge>
            <div className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
              <span>Ref: {payout.txHashOrRef}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 print:hidden"
                aria-label="Copy transaction reference"
                onClick={() => copyRef(payout.txHashOrRef)}
              >
                <Copy className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-6 text-sm">
          {/* Trader & Beneficiary Metadata */}
          <div className="grid gap-4 rounded-xl border border-border/70 bg-muted/20 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-muted-foreground">Trader Legal Name</div>
              <div className="mt-0.5 font-semibold text-foreground">{store.profile.fullName}</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                ID: {store.profile.traderId}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Funded Account</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">
                {payout.accountId}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Split Ratio: {payout.traderSharePct}/{100 - payout.traderSharePct}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Disbursement Rail &amp; Destination</div>
              <div className="mt-0.5 font-semibold text-foreground">{payout.methodLabel}</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                {matchedMethod?.destinationMasked ?? "Verified Beneficiary"} · MT103/Tx:{" "}
                {payout.txHashOrRef}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">UTC Timestamps</div>
              <div className="mt-0.5 font-mono text-[11px] text-foreground">
                Req: {payout.requestedAt.slice(0, 19).replace("T", " ")} UTC
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                Set:{" "}
                {payout.settledAt
                  ? `${payout.settledAt.slice(0, 19).replace("T", " ")} UTC`
                  : "Pending Settlement"}
              </div>
            </div>
          </div>

          {/* Pipeline Tracker & Rejection Review Note */}
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4">
            <div className="mb-2 text-xs font-semibold text-foreground">
              Settlement Pipeline &amp; Automated Risk Audit
            </div>
            <PayoutStatusTracker payout={payout} />
          </div>

          {payout.status === "rejected" ? (
            <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="font-semibold text-destructive">
                  Risk Desk Rejection Determination
                </div>
                <p className="text-foreground/90">
                  {payout.reviewNote ||
                    "This withdrawal request did not pass automated compliance review. Contact the Risk Desk to review trade-level telemetry."}
                </p>
              </div>
              <Button variant="destructive" size="sm" className="shrink-0 print:hidden" asChild>
                <Link href="/support">
                  <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" />
                  Dispute Decision
                </Link>
              </Button>
            </div>
          ) : null}

          {/* Itemized Financial Breakdown */}
          <div className="overflow-hidden rounded-xl border border-border/80">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/35">
                  <TableHead className="text-xs">Settlement Line Item</TableHead>
                  <TableHead className="text-xs">Calculation Basis</TableHead>
                  <TableHead className="text-right text-xs">Amount (USD)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                <TableRow>
                  <TableCell className="font-medium">Gross Realized Profit Withdrawn</TableCell>
                  <TableCell className="text-muted-foreground">
                    Account {payout.accountId} flat balance deduction
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatUsd(payout.grossProfitUsd)}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    Firm Performance Share ({100 - payout.traderSharePct}%)
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Proprietary capital allocation split
                  </TableCell>
                  <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                    -{formatUsd(firmShareUsd)}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    Trader Profit Split ({payout.traderSharePct}%)
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    Independent contractor performance reward
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular-nums">
                    {formatUsd(traderSplitUsd)}
                  </TableCell>
                </TableRow>
                {feeRefundUsd > 0 ? (
                  <TableRow>
                    <TableCell className="font-medium text-emerald-700 dark:text-emerald-400">
                      1st-Payout Evaluation Fee Refund
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      100% refundable base evaluation fee credit
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      +{formatUsd(feeRefundUsd)}
                    </TableCell>
                  </TableRow>
                ) : null}
                {processingFeeUsd > 0 ? (
                  <TableRow>
                    <TableCell className="font-medium">Wire / Rail Processing Fee</TableCell>
                    <TableCell className="text-muted-foreground">{payout.methodLabel}</TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                      -{formatUsd(processingFeeUsd)}
                    </TableCell>
                  </TableRow>
                ) : null}
                {typeof payout.safetyBufferKeptUsd === "number" ? (
                  <TableRow>
                    <TableCell className="font-medium">Safety Buffer Retained in Account</TableCell>
                    <TableCell className="text-muted-foreground">
                      Remains live as drawdown cushion
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground tabular-nums">
                      {formatUsd(payout.safetyBufferKeptUsd)}
                    </TableCell>
                  </TableRow>
                ) : null}
                <TableRow className="bg-emerald-500/[0.06] font-semibold">
                  <TableCell className="text-sm">Net Disbursed to Trader</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    Via {payout.methodLabel}
                  </TableCell>
                  <TableCell className="text-right font-mono text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatUsd(payout.netPayoutUsd)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          {/* Automated Risk Audit Sign-Off Badges */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">Risk &amp; Compliance Sign-Off:</span>
              {[
                "Consistency Rule Audited",
                "News Window Clear",
                "Flat Position Verified",
                "AML / OFAC Screened",
              ].map((badge) => (
                <Badge
                  key={badge}
                  variant="outline"
                  className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
                >
                  <ShieldCheck className="h-3 w-3" />
                  {badge}
                </Badge>
              ))}
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              Audit Hash: SHA256-{payout.id}-{payout.txHashOrRef.slice(-6)}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const RAIL_CONFIG: Record<
  WithdrawalMethodItem["type"],
  {
    name: string;
    network: string;
    currency: string;
    minUsd: number;
    feeLabel: string;
    sla: string;
    isCrypto: boolean;
    placeholder: string;
    formatHint: string;
  }
> = {
  usdt_trc20: {
    name: "USDT (TRC-20 · Tron)",
    network: "TRC-20 (Tron)",
    currency: "USDT",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "TY7vApexMkt9kL2xQ4pR8mN1vC3zW6bH9",
    formatHint: "Valid Tron address (starts with T, 34 Base58 characters)",
  },
  usdc_trc20: {
    name: "USDC (TRC-20 · Tron)",
    network: "TRC-20 (Tron)",
    currency: "USDC",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "TR4mApexUsdc7pW2kL9qN5xJ8vB1cZ4fD2",
    formatHint: "Valid Tron address (starts with T, 34 Base58 characters)",
  },
  usdc_erc20: {
    name: "USDC (ERC-20 · Ethereum)",
    network: "ERC-20 (Ethereum)",
    currency: "USDC",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
    formatHint: "Valid EVM address (0x followed by 40 hex characters)",
  },
  usdt_sol: {
    name: "USDT (Solana SPL)",
    network: "Solana (SPL)",
    currency: "USDT",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    formatHint: "Valid Solana Base58 public key (32–44 characters)",
  },
  usdc_poly: {
    name: "USDC (Polygon PoS)",
    network: "Polygon (PoS)",
    currency: "USDC",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
    formatHint: "Valid Polygon EVM address (0x followed by 40 hex characters)",
  },
  rise: {
    name: "Rise (Riseworks Global)",
    network: "Riseworks Payroll",
    currency: "USD",
    minUsd: 100,
    feeLabel: "$0",
    sla: "Same business day",
    isCrypto: false,
    placeholder: "trader@domain.com",
    formatHint: "Email registered with Riseworks (must match KYC legal name)",
  },
  wise: {
    name: "Wise Transfer",
    network: "Wise Borderless",
    currency: "USD",
    minUsd: 100,
    feeLabel: "$0",
    sla: "Same business day",
    isCrypto: false,
    placeholder: "trader@domain.com",
    formatHint: "Verified Wise account email address",
  },
  bank_wire: {
    name: "Bank Wire / SWIFT / SEPA",
    network: "SWIFT / IBAN",
    currency: "USD",
    minUsd: 500,
    feeLabel: "$25",
    sla: "1–2 business days",
    isCrypto: false,
    placeholder: "GB29NWBK60161331926819",
    formatHint: "Valid IBAN (e.g. GB29NWBK60161331926819, no spaces required)",
  },
  bitcoin: {
    name: "Bitcoin (BTC)",
    network: "Bitcoin Mainnet",
    currency: "BTC",
    minUsd: 100,
    feeLabel: "$0",
    sla: "1–3 hours",
    isCrypto: true,
    placeholder: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
    formatHint: "Valid BTC bech32 (bc1...) or legacy (1.../3...) address",
  },
};

function validateDestinationFormat(
  type: WithdrawalMethodItem["type"],
  dest: string,
  swiftBic?: string,
  bankName?: string,
): { ok: true } | { ok: false; message: string } {
  const val = dest.trim();
  if (!val) return { ok: false, message: "Destination address / account is required." };

  switch (type) {
    case "usdt_trc20":
    case "usdc_trc20":
      if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(val)) {
        return {
          ok: false,
          message: "Invalid TRC-20 address. Must start with 'T' and be exactly 34 Base58 characters.",
        };
      }
      return { ok: true };
    case "usdc_erc20":
    case "usdc_poly":
      if (!/^0x[0-9a-fA-F]{40}$/.test(val)) {
        return {
          ok: false,
          message: "Invalid EVM address. Must start with '0x' followed by 40 hexadecimal characters.",
        };
      }
      return { ok: true };
    case "usdt_sol":
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(val)) {
        return {
          ok: false,
          message: "Invalid Solana SPL address (expected 32–44 Base58 characters).",
        };
      }
      return { ok: true };
    case "bitcoin":
      if (!/^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(val)) {
        return {
          ok: false,
          message: "Invalid Bitcoin address (must be bc1... bech32 or 1.../3... legacy).",
        };
      }
      return { ok: true };
    case "rise":
    case "wise":
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        return { ok: false, message: "Enter a valid email address for Rise / Wise disbursement." };
      }
      return { ok: true };
    case "bank_wire": {
      if (!bankName?.trim() || bankName.trim().length < 2) {
        return { ok: false, message: "Enter the receiving Bank Name." };
      }
      const cleanBic = (swiftBic ?? "").replace(/\s+/g, "").toUpperCase();
      if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(cleanBic)) {
        return {
          ok: false,
          message: "Invalid SWIFT/BIC code (expected 8 or 11 alphanumeric characters, e.g. NWBKGB2L).",
        };
      }
      const cleanIban = val.replace(/\s+/g, "").toUpperCase();
      if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(cleanIban)) {
        return {
          ok: false,
          message: "Invalid IBAN format (e.g. GB29NWBK60161331926819).",
        };
      }
      return { ok: true };
    }
  }
}

export function WithdrawalMethodsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const { ops: archetypeOps } = useTenantArchetype();
  const [type, setType] = useState<WithdrawalMethodItem["type"]>("usdt_trc20");
  const [label, setLabel] = useState("");
  const [dest, setDest] = useState("");
  const [bankName, setBankName] = useState("");
  const [swiftBic, setSwiftBic] = useState("");
  const [cryptoRiskConfirmed, setCryptoRiskConfirmed] = useState(false);

  // 2FA confirmation modal state for add OR remove
  const [pendingAction, setPendingAction] = useState<
    | null
    | { kind: "add" }
    | { kind: "remove"; methodId: string; methodLabel: string }
  >(null);
  const [twoFaOtp, setTwoFaOtp] = useState("");

  const activeRail = RAIL_CONFIG[type];

  const handleRequestAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      toast({ title: "Enter an account nickname", variant: "destructive" });
      return;
    }
    const validation = validateDestinationFormat(type, dest, swiftBic, bankName);
    if (!validation.ok) {
      toast({
        title: "Invalid destination format",
        description: validation.message,
        variant: "destructive",
      });
      return;
    }
    if (activeRail.isCrypto && !cryptoRiskConfirmed) {
      toast({
        title: "Confirm blockchain network risk",
        description: `Confirm that your wallet supports ${activeRail.network} before whitelisting.`,
        variant: "destructive",
      });
      return;
    }
    setTwoFaOtp("");
    setPendingAction({ kind: "add" });
  };

  const handleConfirm2FaAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAction) return;
    if (!/^\d{6}$/.test(twoFaOtp.trim())) {
      toast({
        title: "Enter 6-digit 2FA code",
        description: "Verify your 2FA code to modify payout destinations.",
        variant: "destructive",
      });
      return;
    }

    if (pendingAction.kind === "add") {
      const masked = maskDestination(type, dest.replace(/\s+/g, ""));
      const added = addWithdrawalMethod({
        type,
        label: label.trim(),
        destinationMasked: masked,
        currency: activeRail.currency,
        network: activeRail.network,
        bankName: type === "bank_wire" ? bankName.trim() : undefined,
        swiftBic: type === "bank_wire" ? swiftBic.replace(/\s+/g, "").toUpperCase() : undefined,
        beneficiaryName: store.profile.fullName,
        verified: true,
      });
      setLabel("");
      setDest("");
      setBankName("");
      setSwiftBic("");
      setCryptoRiskConfirmed(false);
      setPendingAction(null);
      toast({
        title: `${added.label} whitelisted`,
        description: added.cooldownEndsAt
          ? "24-hour whitelist security cooldown active before first payout."
          : "Destination verified and ready for withdrawals.",
      });
      return;
    }

    const res = removeWithdrawalMethod(pendingAction.methodId);
    setPendingAction(null);
    if (!res.ok) {
      toast({
        title: "Cannot remove method",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({ title: `Removed ${pendingAction.methodLabel}` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawal Methods & Payout Rails"
        description="Manage whitelisted stablecoin wallets (TRC-20, ERC-20, Solana, Polygon), Riseworks, Wise, and SWIFT bank accounts."
        actions={
          store.profile.withdrawalWhitelistLock ? (
            <Badge variant="outline" className="gap-1.5 border-emerald-500/40 bg-emerald-500/10 py-1 text-xs text-emerald-700 dark:text-emerald-400">
              <Lock className="h-3.5 w-3.5" />
              24h Whitelist Lock Enabled
            </Badge>
          ) : null
        }
      />

      {/* Fee & Limits Schedule */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">
            Institutional Payout Fee &amp; Limits Schedule
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Stablecoins (TRC-20 / ERC-20 / SOL / Polygon)",
              meta: "Min $100 · $0 Firm Fee · 1–3 hrs",
            },
            {
              title: "Rise (Riseworks Global)",
              meta: "Min $100 · $0 Firm Fee · Same biz day",
            },
            {
              title: "Wise Borderless",
              meta: "Min $100 · $0 Firm Fee · Same biz day",
            },
            {
              title: "Bank Wire / SWIFT / SEPA",
              meta: "Min $500 · $25 Wire Fee · 1–2 biz days",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-lg border border-border/80 bg-muted/25 p-3">
              <div className="font-semibold text-foreground">{item.title}</div>
              <div className="mt-1 font-mono text-[11px] text-muted-foreground">{item.meta}</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-emerald-500/30 bg-emerald-500/[0.04]">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Chainalysis / TRM KYT Screening &amp; Multi-Chain Crypto Whitelist
            </div>
            <p className="text-xs text-muted-foreground">
              {archetypeOps.cryptoWallets.filter((w) => w.status === "active").length} active ·{" "}
              {archetypeOps.cryptoWallets.filter((w) => w.status === "cooldown").length} in 24h security cooldown ·{" "}
              All destinations pre-screened via KYT (max risk score{" "}
              {Math.max(0, ...archetypeOps.cryptoWallets.map((w) => w.kytScore))}/100).
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/crypto-wallets">
              Manage Crypto Wallets <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {store.withdrawalMethods.map((m) => {
            const hasCooldown = Boolean(
              m.cooldownEndsAt && Date.parse(m.cooldownEndsAt) > Date.now(),
            );
            return (
              <Card key={m.id}>
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span>{m.label}</span>
                        {m.isDefault ? <Badge>Default</Badge> : null}
                        {m.network ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {m.network}
                          </Badge>
                        ) : null}
                        {hasCooldown ? (
                          <Badge
                            variant="outline"
                            className="gap-1 border-amber-500/50 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                          >
                            <Clock className="h-3 w-3" />
                            24h Security Cooldown
                          </Badge>
                        ) : null}
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        {m.destinationMasked} · Min ${m.minUsd} ·{" "}
                        {m.type === "bank_wire" ? "$25 fee" : "$0 fee"} · {m.settlementSla}
                      </p>
                      {m.bankName || m.swiftBic ? (
                        <p className="text-[11px] text-muted-foreground">
                          Bank: {m.bankName ?? "—"} · SWIFT: {m.swiftBic ?? "—"} · Beneficiary:{" "}
                          {m.beneficiaryName ?? store.profile.fullName}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {!m.isDefault ? (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDefaultWithdrawalMethod(m.id);
                          toast({ title: `${m.label} set as default` });
                        }}
                      >
                        Set Default
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${m.label}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          setTwoFaOtp("");
                          setPendingAction({
                            kind: "remove",
                            methodId: m.id,
                            methodLabel: m.label,
                          });
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Add Settlement Destination</CardTitle>
            <CardDescription>
              Strict address validation + 2FA confirmation required.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRequestAdd} className="space-y-3.5">
              <div className="min-w-0 space-y-1">
                <Label>Rail Type</Label>
                <Select
                  value={type}
                  onValueChange={(v) => {
                    setType(v as WithdrawalMethodItem["type"]);
                    setDest("");
                    setCryptoRiskConfirmed(false);
                  }}
                >
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="usdt_trc20">USDT (TRC-20 · Tron)</SelectItem>
                    <SelectItem value="usdc_trc20">USDC (TRC-20 · Tron)</SelectItem>
                    <SelectItem value="usdc_erc20">USDC (ERC-20 · Ethereum)</SelectItem>
                    <SelectItem value="usdt_sol">USDT (Solana SPL)</SelectItem>
                    <SelectItem value="usdc_poly">USDC (Polygon PoS)</SelectItem>
                    <SelectItem value="rise">Rise (Riseworks Global)</SelectItem>
                    <SelectItem value="wise">Wise Transfer</SelectItem>
                    <SelectItem value="bank_wire">Bank Wire / SWIFT (Min $500)</SelectItem>
                    <SelectItem value="bitcoin">Bitcoin (BTC)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="wm-label">Account Nickname</Label>
                <Input
                  id="wm-label"
                  placeholder={`e.g. Primary ${activeRail.currency} Wallet`}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>

              {type === "bank_wire" ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="wm-beneficiary" className="text-xs">
                      Beneficiary Name (Locked to Verified KYC)
                    </Label>
                    <Input
                      id="wm-beneficiary"
                      value={store.profile.fullName}
                      readOnly
                      disabled
                      className="bg-muted/60 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wm-bank" className="text-xs">
                      Receiving Bank Name
                    </Label>
                    <Input
                      id="wm-bank"
                      placeholder="e.g. Barclays Bank UK PLC"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wm-swift" className="text-xs">
                      SWIFT / BIC Code
                    </Label>
                    <Input
                      id="wm-swift"
                      placeholder="e.g. BUKBGB22"
                      value={swiftBic}
                      onChange={(e) => setSwiftBic(e.target.value.toUpperCase())}
                      className="font-mono uppercase"
                    />
                  </div>
                </>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="wm-dest">
                  {type === "bank_wire"
                    ? "IBAN / Account Number"
                    : type === "rise" || type === "wise"
                      ? "Account Email Address"
                      : `${activeRail.network} Wallet Address`}
                </Label>
                <Input
                  id="wm-dest"
                  placeholder={activeRail.placeholder}
                  value={dest}
                  onChange={(e) => setDest(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-[11px] text-muted-foreground">{activeRail.formatHint}</p>
              </div>

              {type === "rise" ? (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 text-[11px] text-muted-foreground">
                  <strong className="text-foreground">KYC-Email Match Notice:</strong> Your Riseworks account email and legal name must match your verified{" "}
                  {store.profile.tenantName} KYC profile ({store.profile.fullName}) to prevent AML rejection.
                </div>
              ) : null}

              {activeRail.isCrypto ? (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px]">
                  <Checkbox
                    checked={cryptoRiskConfirmed}
                    onCheckedChange={(v) => setCryptoRiskConfirmed(Boolean(v))}
                    className="mt-0.5"
                  />
                  <span className="text-amber-900 dark:text-amber-200">
                    I confirm this address is a self-custody or exchange wallet supporting{" "}
                    <strong>{activeRail.network}</strong>. Transfers sent to unsupported networks cannot be recovered.
                  </span>
                </label>
              ) : null}

              <Button type="submit" className="w-full">
                <Plus className="mr-1.5 h-4 w-4" />
                Verify with 2FA &amp; Save
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* 2FA Confirmation Dialog for Adding/Removing Destinations */}
      <Dialog open={Boolean(pendingAction)} onOpenChange={(o) => !o && setPendingAction(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" />
              2FA Security Verification
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.kind === "remove"
                ? `Confirm permanent removal of "${pendingAction.methodLabel}" from your whitelisted payout rails.`
                : `Confirm whitelisting "${label.trim()}" (${activeRail.name}) for profit-split payouts.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirm2FaAction} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="wm-2fa-otp" className="text-xs">
                  6-Digit Authenticator Code
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setTwoFaOtp("739204")}
                >
                  Use Demo Code (739204)
                </Button>
              </div>
              <Input
                id="wm-2fa-otp"
                maxLength={6}
                value={twoFaOtp}
                onChange={(e) => setTwoFaOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="text-center font-mono text-lg tracking-[0.4em]"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setPendingAction(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={pendingAction?.kind === "remove" ? "destructive" : "default"}
                disabled={twoFaOtp.trim().length !== 6}
              >
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                {pendingAction?.kind === "remove" ? "Confirm Removal" : "Whitelist Destination"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
