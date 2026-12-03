"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  Plus,
  Printer,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { evaluateConsistencyRule } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  requestTraderPayout,
  setDefaultWithdrawalMethod,
  useTraderStore,
  type WithdrawalMethodItem,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

export function PayoutEligibilityPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const [selectedId, setSelectedId] = useState(fundedAccounts[0]?.id ?? store.accounts[0].id);
  const acc =
    store.accounts.find((a) => a.id === selectedId) ?? getActiveAccount(store);
  const openPosCount = store.positions.filter((p) => p.accountId === acc.id).length;
  const availableProfit = Math.max(0, acc.balance - acc.startingBalance);
  const trades = store.closedTrades.filter((t) => t.accountId === acc.id);
  const consistency = evaluateConsistencyRule(trades, 45);

  const checks = [
    {
      label: "Funded Live Status",
      ok: acc.phase === "funded",
      detail: acc.phase === "funded" ? "Active Funded" : "Evaluation Phase",
    },
    {
      label: "KYC Identity & Liveness Verified",
      ok: store.kyc.status === "verified",
      detail: store.kyc.status.replace("_", " "),
    },
    {
      label: "Minimum Trading Days Met",
      ok: acc.tradingDaysCompleted >= acc.minTradingDays,
      detail: `${acc.tradingDaysCompleted}/${acc.minTradingDays} days`,
    },
    {
      label: "Positive Realized Profit Buffer",
      ok: availableProfit >= 100,
      detail: formatUsd(availableProfit),
    },
    {
      label: "Consistency Rule (Max 45% Best Day)",
      ok: consistency.passesRule,
      detail: `${consistency.bestDaySharePct}% best-day share`,
    },
    {
      label: "Flat / Zero Open Positions",
      ok: openPosCount === 0,
      detail: `${openPosCount} open position(s)`,
    },
  ];

  const handleFlatten = () => {
    const count = closeAllAccountPositions(acc.id);
    toast({
      title: `Closed ${count} position(s) on ${acc.id}`,
      description: "Account is now flat and ready for payout submission.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payout Eligibility Checker"
        description="Verify KYC, minimum trading days, consistency rule, realized profit buffer, and zero open positions before requesting."
        actions={
          <Button asChild>
            <Link href="/payout-request">Proceed to Request Payout</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="text-sm font-medium">Inspect Account</div>
          <Select value={acc.id} onValueChange={setSelectedId}>
            <SelectTrigger className="w-full truncate sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {store.accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.id} — {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {openPosCount > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold text-foreground">
                  {openPosCount} Open Position(s) Detected on {acc.id}
                </div>
                <p className="text-xs text-muted-foreground">
                  Prop payout compliance requires all positions to be closed before submitting a profit split withdrawal.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={handleFlatten}>
              Close Open Positions &amp; Unlock
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {checks.map((c) => (
          <Card key={c.label}>
            <CardContent className="flex items-center justify-between gap-3 py-4">
              <div>
                <div className="text-sm font-semibold">{c.label}</div>
                <div className="text-xs text-muted-foreground">{c.detail}</div>
              </div>
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  c.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {c.ok ? "Passed" : "Attention"}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function PayoutRequestPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();

  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const [accountId, setAccountId] = useState(fundedAccounts[0]?.id ?? "");
  const account = fundedAccounts.find((a) => a.id === accountId) ?? fundedAccounts[0];
  const availableProfit = account
    ? Math.max(0, Number((account.balance - account.startingBalance).toFixed(2)))
    : 0;
  const openPosCount = account
    ? store.positions.filter((p) => p.accountId === account.id).length
    : 0;

  const [amount, setAmount] = useState(
    availableProfit > 0 ? String(Math.floor(availableProfit)) : "0",
  );
  const defaultMethod =
    store.withdrawalMethods.find((m) => m.isDefault) ?? store.withdrawalMethods[0];
  const [methodId, setMethodId] = useState(defaultMethod?.id ?? "");

  const chosenMethod =
    store.withdrawalMethods.find((m) => m.id === methodId) ?? defaultMethod;
  const minRequired = chosenMethod?.minUsd ?? 100;

  const handleAccountChange = (nextId: string) => {
    setAccountId(nextId);
    const nextAcc = fundedAccounts.find((a) => a.id === nextId);
    const nextAvail = nextAcc ? Math.max(0, Math.floor(nextAcc.balance - nextAcc.startingBalance)) : 0;
    setAmount(String(nextAvail));
  };

  const handleFlattenPositions = () => {
    if (!account) return;
    const closedCount = closeAllAccountPositions(account.id);
    const refreshedAvail = Math.max(0, Math.floor(account.balance - account.startingBalance));
    if (Number(amount) === 0 && refreshedAvail > 0) {
      setAmount(String(refreshedAvail));
    }
    toast({
      title: `Closed ${closedCount} open position(s)`,
      description: `${account.id} is now flat and unlocked for profit withdrawal.`,
    });
  };

  const gross = Math.max(0, Number(amount) || 0);
  const splitPct = account?.profitSplitPct ?? 80;
  const netUsd = Number(((gross * splitPct) / 100).toFixed(2));
  const postPayoutBalance = account ? Number((account.balance - gross).toFixed(2)) : 0;

  const kycBlocked = store.kyc.status !== "verified";
  const belowMin = gross < minRequired;
  const exceedsAvail = gross > availableProfit;
  const isBlocked = !account || kycBlocked || openPosCount > 0 || belowMin || exceedsAvail;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    const res = requestTraderPayout({
      accountId: account.id,
      grossAmountUsd: gross,
      methodId,
    });
    if (!res.ok) {
      toast({ title: "Payout blocked", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `Payout ${res.payout.id} requested`,
      description: `${formatUsd(res.payout.netPayoutUsd)} queued to ${res.payout.methodLabel}.`,
    });
    router.push(`/payout-detail?id=${res.payout.id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Request Profit Split Payout"
        description="Submit realized profits for settlement across your verified USDC, Wise, or bank wire rails."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/withdrawal-methods">Manage Withdrawal Methods</Link>
          </Button>
        }
      />

      {!account ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            You do not have an active funded account yet. Pass an evaluation or switch to a funded account.
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {openPosCount > 0 ? (
              <Card className="border-amber-500/40 bg-amber-500/10">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 text-sm">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-semibold text-foreground">
                        Flatten {openPosCount} Open Position(s) Before Requesting
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Close active trades on {account.id} to lock realized profit ({formatUsd(availableProfit)} available).
                      </p>
                    </div>
                  </div>
                  <Button type="button" size="sm" onClick={handleFlattenPositions}>
                    Close Open Positions &amp; Unlock
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            {kycBlocked ? (
              <Card className="border-destructive/40 bg-destructive/10">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <div className="font-semibold text-destructive">KYC Verification Required</div>
                    <p className="text-xs text-muted-foreground">
                      Identity verification status is currently {store.kyc.status.replace("_", " ")}.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/verification">Verify Identity</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wallet className="h-4 w-4 text-primary" />
                  Payout Configuration
                </CardTitle>
                <CardDescription>
                  Account must be flat with at least {formatUsd(minRequired)} gross profit for {chosenMethod?.label ?? "selected method"}.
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
                            {a.id} — {a.label} ({formatUsd(Math.max(0, a.balance - a.startingBalance))} avail)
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
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span className="text-[11px] text-muted-foreground">
                        Available: <span className="font-mono font-medium text-foreground">{formatUsd(availableProfit)}</span>
                      </span>
                      <div className="flex gap-1">
                        {[0.25, 0.5, 0.75, 1].map((pct) => (
                          <Button
                            key={pct}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 font-mono text-[11px]"
                            onClick={() =>
                              setAmount(
                                pct === 1
                                  ? String(Math.floor(availableProfit * 100) / 100)
                                  : String(Math.floor(availableProfit * pct)),
                              )
                            }
                          >
                            {pct === 1 ? "Max" : `${pct * 100}%`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label>Settlement Destination</Label>
                  <Select value={methodId} onValueChange={setMethodId}>
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {store.withdrawalMethods.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label} · {m.destinationMasked} (Min ${m.minUsd} · {m.settlementSla})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {belowMin ? (
                  <p className="text-xs text-destructive">
                    {chosenMethod?.label ?? "Selected method"} requires at least {formatUsd(minRequired)} gross withdrawal.
                  </p>
                ) : exceedsAvail ? (
                  <p className="text-xs text-destructive">
                    Requested amount exceeds withdrawable realized profit ({formatUsd(availableProfit)}).
                  </p>
                ) : null}

                <Button type="submit" disabled={isBlocked}>
                  <ShieldCheck className="mr-1.5 h-4 w-4" />
                  Submit Payout Request ({formatUsd(netUsd)})
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Settlement Preview</CardTitle>
              <CardDescription>
                {account.profitSplitPct}/{100 - account.profitSplitPct} Profit Split · {chosenMethod?.settlementSla}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Profit</span>
                <span className="font-mono tabular-nums">{formatUsd(gross)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Firm Share ({100 - splitPct}%)</span>
                <span className="font-mono tabular-nums">-{formatUsd(gross - netUsd)}</span>
              </div>
              <div className="flex justify-between border-t pt-2.5 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Net To Trader</span>
                <span className="font-mono tabular-nums">{formatUsd(netUsd)}</span>
              </div>
              <div className="flex justify-between border-t pt-2.5 text-xs text-muted-foreground">
                <span>Post-Payout Account Balance</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {formatUsd(Math.max(account.startingBalance, postPayoutBalance))}
                </span>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}

export function PayoutHistoryPage() {
  const store = useTraderStore();
  const totalSettled = store.payouts
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.netPayoutUsd, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payout History"
        description="Track settlement statuses, profit split breakdowns, and blockchain/wire references."
        actions={
          <Button asChild>
            <Link href="/payout-request">Request New Payout</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Total Settled"
          value={formatUsd(totalSettled)}
          hint="Verified payouts received"
          tone="positive"
          icon={<Landmark className="h-4 w-4" />}
        />
        <KpiMetricCard label="Payout Requests" value={String(store.payouts.length)} hint="All-time withdrawals" />
        <KpiMetricCard label="Avg Settlement SLA" value="2.4 hrs" hint="USDC TRC-20 fast lane" />
      </div>

      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Split</TableHead>
                <TableHead>Net Payout</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {store.payouts.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono text-xs">{p.id}</TableCell>
                  <TableCell className="font-mono text-xs">{p.accountId}</TableCell>
                  <TableCell className="text-xs">{p.methodLabel}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{p.traderSharePct}%</TableCell>
                  <TableCell className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatUsd(p.netPayoutUsd)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.status === "paid" ? "default" : "secondary"}>
                      {p.status.replace("_", " ")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/payout-detail?id=${p.id}`}>Inspect</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function PayoutDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const payout = store.payouts.find((p) => p.id === params.get("id")) ?? store.payouts[0];

  const copyRef = (val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: "Reference copied", description: val });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={payout ? `Payout Receipt ${payout.id}` : "Payout Detail"}
        description="Immutable settlement audit trail and profit-split verification."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" />
              Print Receipt
            </Button>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/payout-history">All Payouts</Link>
            </Button>
          </div>
        }
      />
      {payout ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {formatUsd(payout.netPayoutUsd)} · {payout.methodLabel}
              </CardTitle>
              <CardDescription>Reference: {payout.txHashOrRef}</CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyRef(payout.txHashOrRef)}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Reference
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4 border-t pt-4 text-sm sm:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Account</div>
              <div className="font-mono font-semibold">{payout.accountId}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Gross / Share</div>
              <div className="font-mono font-semibold tabular-nums">
                {formatUsd(payout.grossProfitUsd)} @ {payout.traderSharePct}%
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Requested Date</div>
              <div className="font-mono text-xs">{payout.requestedAt.slice(0, 10)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Status</div>
              <Badge>{payout.status.replace("_", " ")}</Badge>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function WithdrawalMethodsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [type, setType] = useState<WithdrawalMethodItem["type"]>("usdc_trc20");
  const [label, setLabel] = useState("");
  const [dest, setDest] = useState("");

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !dest.trim()) {
      toast({ title: "Enter a label and destination", variant: "destructive" });
      return;
    }
    addWithdrawalMethod({
      type,
      label: label.trim(),
      destinationMasked: dest.trim(),
      currency: "USD",
    });
    setLabel("");
    setDest("");
    toast({ title: "Withdrawal method saved & verified" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawal Methods"
        description="Manage verified USDC wallets, Wise accounts, and bank wire beneficiaries."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {store.withdrawalMethods.map((m) => (
            <Card key={m.id}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <CreditCard className="mt-0.5 h-5 w-5 text-primary" />
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>{m.label}</span>
                      {m.isDefault ? <Badge>Default</Badge> : null}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {m.destinationMasked} · Min ${m.minUsd} · {m.settlementSla}
                    </p>
                  </div>
                </div>
                {!m.isDefault ? (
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
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Add Settlement Destination</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdd} className="space-y-3">
              <div className="min-w-0 space-y-1">
                <Label>Rail Type</Label>
                <Select
                  value={type}
                  onValueChange={(v) => setType(v as WithdrawalMethodItem["type"])}
                >
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="usdc_trc20">USDC (TRC-20)</SelectItem>
                    <SelectItem value="wise">Wise Transfer</SelectItem>
                    <SelectItem value="bank_wire">Bank Wire / ACH (Min $500)</SelectItem>
                    <SelectItem value="bitcoin">Bitcoin (BTC)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="wm-label">Account Nickname</Label>
                <Input
                  id="wm-label"
                  placeholder="e.g. Ledger USDC Wallet"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wm-dest">Wallet / IBAN / Account</Label>
                <Input
                  id="wm-dest"
                  placeholder="e.g. TAb3••••88Qm"
                  value={dest}
                  onChange={(e) => setDest(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="mr-1.5 h-4 w-4" />
                Save Destination
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
