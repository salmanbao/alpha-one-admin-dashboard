"use client";

import { useState } from "react";
import { ArrowRightLeft, Coins, ShieldCheck, Vault } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";

interface CustodyVaultRow {
  id: string;
  vaultName: string;
  provider: "Fireblocks MPC" | "BitGo Custody";
  asset: "USDC" | "USDT";
  chain: "ARB" | "TRC20" | "SOL" | "BASE" | "ERC20";
  hotBalanceUsd: number;
  coldReserveUsd: number;
  pendingPayoutsUsd: number;
  status: "balanced" | "low_hot_liquidity";
}

const INITIAL_VAULTS: CustodyVaultRow[] = [
  {
    id: "vlt-arb-usdc",
    vaultName: "Arbitrum USDC Payout Pool",
    provider: "Fireblocks MPC",
    asset: "USDC",
    chain: "ARB",
    hotBalanceUsd: 485000,
    coldReserveUsd: 1850000,
    pendingPayoutsUsd: 112000,
    status: "balanced",
  },
  {
    id: "vlt-trc-usdt",
    vaultName: "TRON USDT Settlement Hot Vault",
    provider: "Fireblocks MPC",
    asset: "USDT",
    chain: "TRC20",
    hotBalanceUsd: 94000,
    coldReserveUsd: 960000,
    pendingPayoutsUsd: 88000,
    status: "low_hot_liquidity",
  },
  {
    id: "vlt-sol-usdc",
    vaultName: "Solana USDC Fast Rail",
    provider: "BitGo Custody",
    asset: "USDC",
    chain: "SOL",
    hotBalanceUsd: 310000,
    coldReserveUsd: 620000,
    pendingPayoutsUsd: 41000,
    status: "balanced",
  },
  {
    id: "vlt-base-usdc",
    vaultName: "Base L2 Institutional Reserve",
    provider: "Fireblocks MPC",
    asset: "USDC",
    chain: "BASE",
    hotBalanceUsd: 265000,
    coldReserveUsd: 780000,
    pendingPayoutsUsd: 29000,
    status: "balanced",
  },
];

export function CryptoTreasuryMonitorPage() {
  const [vaults, setVaults] = useState<CustodyVaultRow[]>(INITIAL_VAULTS);

  const totalHot = vaults.reduce((s, v) => s + v.hotBalanceUsd, 0);
  const totalCold = vaults.reduce((s, v) => s + v.coldReserveUsd, 0);
  const totalPending = vaults.reduce((s, v) => s + v.pendingPayoutsUsd, 0);
  const lowAlerts = vaults.filter((v) => v.status === "low_hot_liquidity").length;

  const sweepToHot = (id: string) => {
    setVaults((prev) =>
      prev.map((v) =>
        v.id === id && v.coldReserveUsd >= 150000
          ? {
              ...v,
              hotBalanceUsd: v.hotBalanceUsd + 150000,
              coldReserveUsd: v.coldReserveUsd - 150000,
              status: "balanced",
            }
          : v,
      ),
    );
    toast({
      title: "MPC vault rebalance executed",
      description: "Transferred $150,000 from Cold Vault to Hot Payout Pool via Fireblocks policy.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Multi-Chain Crypto Treasury & MPC Custody Monitor"
        description="Real-time stablecoin hot/cold vault balances across Fireblocks & BitGo for Crypto prop firm payouts on ARB, TRC20, SOL, BASE, and ERC20."
        icon={Vault}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Hot Payout Liquidity"
            value={formatCurrency(totalHot)}
            deltaLabel="Available for instant settlement"
            icon={Coins}
          />
          <MetricCard
            label="Cold Reserve Vaults"
            value={formatCurrency(totalCold)}
            deltaLabel="Multi-sig cold treasury"
            icon={Vault}
          />
          <MetricCard
            label="Queued Crypto Payouts"
            value={formatCurrency(totalPending)}
            deltaLabel="Awaiting KYT sign-off"
            icon={ArrowRightLeft}
          />
          <MetricCard
            label="Low Liquidity Alerts"
            value={lowAlerts}
            deltaLabel={lowAlerts > 0 ? "Rebalance recommended" : "All rails covered"}
            icon={ShieldCheck}
            tone={lowAlerts > 0 ? "warning" : "positive"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Hot Payout Liquidity by Chain Rail</CardTitle>
              <CardDescription>Instant settlement depth across active MPC payout vaults</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={vaults.map((v) => ({ rail: `${v.asset}-${v.chain}`, hotUsd: v.hotBalanceUsd }))}
                xKey="rail"
                yKey="hotUsd"
                color="#16a34a"
                height={200}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Queued Payout Pressure by Rail</CardTitle>
              <CardDescription>Pending trader withdrawals awaiting KYT &amp; MPC sign-off</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={vaults.map((v) => ({ rail: `${v.asset}-${v.chain}`, queuedUsd: v.pendingPayoutsUsd }))}
                xKey="rail"
                yKey="queuedUsd"
                color="#d97706"
                height={200}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">MPC Vault Inventory by Chain & Stablecoin</CardTitle>
            <CardDescription>
              Rebalance hot payout pools from cold reserves when queued payouts approach hot-wallet thresholds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vault & Custody Provider</TableHead>
                  <TableHead>Rail</TableHead>
                  <TableHead className="text-end">Hot Balance</TableHead>
                  <TableHead className="text-end">Cold Reserve</TableHead>
                  <TableHead className="text-end">Queued Payouts</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vaults.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>
                      <div className="font-medium">{v.vaultName}</div>
                      <div className="text-xs text-muted-foreground">{v.provider}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {v.asset} · {v.chain}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {formatCurrency(v.hotBalanceUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {formatCurrency(v.coldReserveUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {formatCurrency(v.pendingPayoutsUsd)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={v.status === "balanced" ? "success" : "warning"}>
                        {v.status === "balanced" ? "balanced" : "low hot balance"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      <Button size="sm" variant="outline" onClick={() => sweepToHot(v.id)}>
                        Sweep +$150k to Hot
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
