"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, CreditCard, Landmark, Plus, ShieldCheck, Wallet } from "lucide-react";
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
  getActiveAccount,
  requestTraderPayout,
  setDefaultWithdrawalMethod,
  useTraderStore,
  type WithdrawalMethodItem,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

export function PayoutEligibilityPage() {
  const store = useTraderStore();
  const fundedAccounts = store.accounts.filter((a) => a.phase === "funded");
  const [selectedId, setSelectedId] = useState(fundedAccounts[0]?.id ?? store.accounts[0].id);
  const acc =
    fundedAccounts.find((a) => a.id === selectedId) ?? getActiveAccount(store);
  const openPosCount = store.positions.filter((p) => p.accountId === acc.id).length;
  const availableProfit = Math.max(0, acc.balance - acc.startingBalance);

  const checks = [
    { label: "Funded Live Status", ok: acc.phase === "funded", detail: acc.phase === "funded" ? "Active Funded" : "Evaluation Phase" },
    { label: "KYC Identity & Liveness Verified", ok: store.kyc.status === "verified", detail: store.kyc.status },
    { label: "Minimum Trading Days Met", ok: acc.tradingDaysCompleted >= acc.minTradingDays, detail: `${acc.tradingDaysCompleted}/${acc.minTradingDays} days` },
    { label: "Positive Realized Profit Buffer", ok: availableProfit >= 100, detail: formatUsd(availableProfit) },
    { label: "Flat / No Conflicting Open Positions", ok: openPosCount === 0, detail: `${openPosCount} open position(s)` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payout Eligibility Checker"
        description="Verify KYC, minimum trading days, realized profit buffer, and payout cycle gates before requesting."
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
            <SelectTrigger className="w-72">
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

      <div className="grid gap-4 md:grid-cols-2">
        {checks.map((c) => (
          <Card key={c.label}>
            <CardContent className="flex items-center justify-between py-4">
              <div>
                <div className="text-sm font-semibold">{c.label}</div>
                <div className="text-xs text-muted-foreground">{c.detail}</div>
              </div>
              <Badge variant={c.ok ? "default" : "secondary"}>
                {c.ok ? "Passed" : "Attention"}
              </Badge>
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
    ? Math.max(0, account.balance - account.startingBalance)
    : 0;

  const [amount, setAmount] = useState(
    availableProfit > 0 ? String(Math.floor(availableProfit)) : "0",
  );
  const defaultMethod =
    store.withdrawalMethods.find((m) => m.isDefault) ?? store.withdrawalMethods[0];
  const [methodId, setMethodId] = useState(defaultMethod?.id ?? "");

  const gross = Math.max(0, Number(amount) || 0);
  const splitPct = account?.profitSplitPct ?? 80;
  const netUsd = Number(((gross * splitPct) / 100).toFixed(2));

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
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-primary" />
                Payout Configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Funded Account</Label>
                  <Select value={account.id} onValueChange={setAccountId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {fundedAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.id} — {a.label} ({formatUsd(Math.max(0, a.balance - a.startingBalance))} avail)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pay-amt">Gross Profit to Withdraw ($)</Label>
                  <Input
                    id="pay-amt"
                    type="number"
                    min="100"
                    max={availableProfit}
                    step="10"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Withdrawable profit: {formatUsd(availableProfit)}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Settlement Destination</Label>
                <Select value={methodId} onValueChange={setMethodId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {store.withdrawalMethods.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label} · {m.destinationMasked} ({m.settlementSla})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button type="submit" disabled={gross < 100 || gross > availableProfit}>
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                Submit Payout Request ({formatUsd(netUsd)})
              </Button>
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Settlement Preview</CardTitle>
              <CardDescription>{account.profitSplitPct}/{100 - account.profitSplitPct} Profit Split</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross Profit</span>
                <span className="font-mono">{formatUsd(gross)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Firm Share ({100 - splitPct}%)</span>
                <span className="font-mono">-{formatUsd(gross - netUsd)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Net To Trader</span>
                <span className="font-mono">{formatUsd(netUsd)}</span>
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
        <KpiMetricCard label="Total Settled" value={formatUsd(totalSettled)} hint="Verified payouts received" tone="positive" icon={<Landmark className="h-4 w-4" />} />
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
                  <TableCell className="font-mono text-xs">{p.traderSharePct}%</TableCell>
                  <TableCell className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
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
  const payout = store.payouts.find((p) => p.id === params.get("id")) ?? store.payouts[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={payout ? `Payout Receipt ${payout.id}` : "Payout Detail"}
        description="Immutable settlement audit trail and profit-split verification."
      />
      {payout ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {formatUsd(payout.netPayoutUsd)} · {payout.methodLabel}
            </CardTitle>
            <CardDescription>Reference: {payout.txHashOrRef}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Account</div>
              <div className="font-mono font-semibold">{payout.accountId}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Gross / Share</div>
              <div className="font-mono font-semibold">
                {formatUsd(payout.grossProfitUsd)} @ {payout.traderSharePct}%
              </div>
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
                    <div className="flex items-center gap-2 font-semibold text-sm">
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
              <div className="space-y-1">
                <Label>Rail Type</Label>
                <Select
                  value={type}
                  onValueChange={(v) => setType(v as WithdrawalMethodItem["type"])}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="usdc_trc20">USDC (TRC-20)</SelectItem>
                    <SelectItem value="wise">Wise Transfer</SelectItem>
                    <SelectItem value="bank_wire">Bank Wire / ACH</SelectItem>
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
