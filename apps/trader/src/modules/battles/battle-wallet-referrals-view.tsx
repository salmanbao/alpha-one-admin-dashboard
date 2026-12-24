"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Gift,
  Lock,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import {
  depositToBattleWallet,
  setBattleWalletKycVerified,
  withdrawFromBattleWallet,
  type BattleReferralState,
  type BattleWalletState,
  type EffectiveBattlesPolicy,
  type TenantBattlesSuiteConfig,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";

export function BattleWalletReferralsView({
  tenantId,
  wallet,
  referrals,
  tenantConfig,
  policy,
}: {
  tenantId: string;
  wallet: BattleWalletState;
  referrals: BattleReferralState;
  tenantConfig: TenantBattlesSuiteConfig;
  policy: EffectiveBattlesPolicy;
}) {
  const { toast } = useToast();
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [depositAmt, setDepositAmt] = useState(100);
  const [depositRail, setDepositRail] = useState<"USDT_TRC20" | "USDT_ERC20" | "CARD">(
    "USDT_TRC20",
  );
  const [withdrawAmt, setWithdrawAmt] = useState(100);
  const [withdrawRail, setWithdrawRail] = useState<"USDT_TRC20" | "CHALLENGE_VOUCHER">(
    "USDT_TRC20",
  );
  const [copiedRef, setCopiedRef] = useState(false);

  if (!policy.subModules.battle_wallet_referrals) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <h3 className="text-base font-semibold text-foreground">
            Battle Wallet & Refer-and-Earn Disabled
          </h3>
          <p className="max-w-md text-sm text-muted-foreground">
            The dedicated Battle Wallet & Referral Rewards sub-module is currently disabled by your prop firm.
          </p>
        </CardContent>
      </Card>
    );
  }

  const referralUrl = `https://battles.bynixcapital.com/r/${referrals.referralCode}`;

  const handleDeposit = () => {
    depositToBattleWallet(depositAmt, depositRail);
    toast({
      title: `Deposited ${formatUsd(depositAmt)}`,
      description: `Credited to your Battle Wallet via ${depositRail.replace("_", " ")}.`,
    });
    setDepositOpen(false);
  };

  const handleWithdraw = () => {
    const res = withdrawFromBattleWallet(withdrawAmt, withdrawRail, tenantId);
    if (!res.ok) {
      toast({ title: "Withdrawal blocked", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title:
        withdrawRail === "CHALLENGE_VOUCHER"
          ? "Converted to Prop Challenge Voucher"
          : "Withdrawal Submitted (Pending -> Approved -> Paid)",
      description: `${formatUsd(withdrawAmt)} processed from withdrawable battle winnings.`,
    });
    setWithdrawOpen(false);
  };

  const copyReferralLink = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(referralUrl).catch(() => undefined);
    }
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Wallet Balance Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Available Balance</p>
            <p className="mt-1 text-2xl font-bold text-foreground font-mono tabular-nums">
              {formatUsd(wallet.availableUsd)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Ready for tournament & Arena entry</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Escrowed in Live Battles</p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
              {formatUsd(wallet.escrowedUsd)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Locked until match settlement</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Withdrawable Winnings</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
              {formatUsd(wallet.withdrawableUsd)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              KYC gate at {formatUsd(tenantConfig.withdrawalKycThresholdUsd)} ·{" "}
              {wallet.kycVerified ? "KYC Verified" : "KYC Pending"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Lifetime Battle Winnings</p>
            <p className="mt-1 text-2xl font-bold text-foreground font-mono tabular-nums">
              {formatUsd(wallet.lifetimeWinningsUsd)}
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => setDepositOpen(true)}>
                <ArrowDownLeft className="mr-1 h-3.5 w-3.5" />
                Deposit
              </Button>
              <Button size="sm" variant="outline" onClick={() => setWithdrawOpen(true)}>
                <ArrowUpRight className="mr-1 h-3.5 w-3.5" />
                Withdraw
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Transaction Ledger */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-sm font-semibold text-foreground">
                  Battle Wallet Transaction Ledger
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                Instant prize credit & payout status
              </span>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {wallet.transactions.map((tx) => {
              const isWithdrawal = tx.type === "withdrawal";
              const stageIdx =
                tx.status === "paid" || tx.status === "completed"
                  ? 2
                  : tx.status === "approved"
                    ? 1
                    : 0;
              return (
                <div key={tx.id} className="space-y-2 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{tx.description}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {tx.type.replace("_", " ")} · {tx.rail?.replace("_", " ") ?? "Internal"} ·{" "}
                        <span className="uppercase">{tx.status}</span>
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        tx.amountUsd >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-foreground"
                      }`}
                    >
                      {tx.amountUsd >= 0 ? "+" : ""}
                      {formatUsd(tx.amountUsd)}
                    </span>
                  </div>
                  {isWithdrawal && (
                    <div className="flex items-center gap-2 pt-0.5 text-[10px] font-mono uppercase">
                      {(["Pending", "Approved", "Paid"] as const).map((step, i) => (
                        <div key={step} className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              i <= stageIdx
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-muted-foreground/60"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                i <= stageIdx ? "bg-emerald-500" : "bg-muted-foreground/30"
                              }`}
                            />
                            {step}
                          </span>
                          {i < 2 && <span className="text-border">→</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Refer-and-Earn Panel */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">
                Refer-and-Earn Viral Loop
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Earn {formatUsd(tenantConfig.referralBonusUsd)} per qualified battle trader plus{" "}
              {tenantConfig.referralFeeSharePct}% ongoing entry fee share.
            </p>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs">
              <span className="truncate text-foreground">{referralUrl}</span>
              <Button size="sm" variant="ghost" className="ml-auto h-7 px-2" onClick={copyReferralLink}>
                {copiedRef ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-muted/25 p-3 text-center font-mono tabular-nums">
              <div>
                <p className="font-sans text-[11px] text-muted-foreground">Invited</p>
                <p className="text-base font-bold text-foreground">{referrals.invitedCount}</p>
              </div>
              <div>
                <p className="font-sans text-[11px] text-muted-foreground">Qualified</p>
                <p className="text-base font-bold text-primary">{referrals.qualifiedCount}</p>
              </div>
              <div>
                <p className="font-sans text-[11px] text-muted-foreground">Earned</p>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(referrals.totalEarnedUsd)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                Recent Referred Traders
              </p>
              <div className="divide-y divide-border rounded-lg border border-border text-xs">
                {referrals.entries.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-semibold text-foreground">{entry.referredHandle}</span>
                      <span className="ml-2 text-muted-foreground">
                        {entry.battlesPlayed} battles
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      +{formatUsd(entry.bonusEarnedUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Deposit Modal */}
      <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deposit to Battle Wallet</DialogTitle>
            <DialogDescription>
              Funds are available immediately for paid tournaments, Sprints, and PvP Arena stakes.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Deposit Amount (USD)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                min={10}
                value={depositAmt}
                onChange={(e) => setDepositAmt(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Payment Rail</Label>
              <select
                value={depositRail}
                onChange={(e) =>
                  setDepositRail(e.target.value as "USDT_TRC20" | "USDT_ERC20" | "CARD")
                }
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                <option value="USDT_TRC20">USDT (TRC20 — Instant)</option>
                <option value="USDT_ERC20">USDT (ERC20)</option>
                <option value="CARD">Card Checkout</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDepositOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleDeposit}>Deposit {formatUsd(depositAmt)}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Withdraw Modal */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw Battle Winnings</DialogTitle>
            <DialogDescription>
              Withdrawable winnings: {formatUsd(wallet.withdrawableUsd)}. KYC verified threshold:{" "}
              {formatUsd(tenantConfig.withdrawalKycThresholdUsd)}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Amount (USD)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                min={20}
                max={wallet.withdrawableUsd}
                value={withdrawAmt}
                onChange={(e) => setWithdrawAmt(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Payout Destination</Label>
              <select
                value={withdrawRail}
                onChange={(e) =>
                  setWithdrawRail(e.target.value as "USDT_TRC20" | "CHALLENGE_VOUCHER")
                }
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                {tenantConfig.allowUsdtWithdrawal && (
                  <option value="USDT_TRC20">USDT TRC20 Wallet (Pending → Approved → Paid)</option>
                )}
                {tenantConfig.allowChallengeVoucherConversion && (
                  <option value="CHALLENGE_VOUCHER">Prop Challenge Credit Voucher (Instant)</option>
                )}
              </select>
            </div>
            {withdrawAmt >= tenantConfig.withdrawalKycThresholdUsd && !wallet.kycVerified ? (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
                <div className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Withdrawals of {formatUsd(tenantConfig.withdrawalKycThresholdUsd)}+ require
                    verified KYC identity before payout release.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    setBattleWalletKycVerified(true);
                    toast({
                      title: "KYC Verification Approved",
                      description: "Identity verified. You can now submit your withdrawal request.",
                    });
                  }}
                >
                  <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                  Complete Instant KYC Verification
                </Button>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                {wallet.kycVerified
                  ? "KYC identity verified. Instant voucher conversion incurs 0% fee."
                  : `Below ${formatUsd(tenantConfig.withdrawalKycThresholdUsd)} KYC threshold — ready for instant submission.`}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                withdrawAmt >= tenantConfig.withdrawalKycThresholdUsd && !wallet.kycVerified
              }
              onClick={handleWithdraw}
            >
              Confirm Withdrawal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
