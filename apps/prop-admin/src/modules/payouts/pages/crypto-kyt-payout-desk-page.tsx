"use client";

import { useSyncExternalStore } from "react";
import { CheckCircle2, ShieldAlert, Wallet } from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function CryptoKytPayoutDeskPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const activateWallet = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.map((w) =>
          w.id === id ? { ...w, status: "active", cooldownEndsAtIso: undefined } : w,
        ),
      }),
      "Crypto Payout Address Cleared",
      `KYT & whitelist verified for wallet ${id}`,
      user.name,
    );
    toast({
      title: "Wallet cleared for Fireblocks payout",
      description: "24h cooldown waived / completed after KYT confirmation.",
    });
  };

  const blockWallet = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.map((w) =>
          w.id === id ? { ...w, status: "blocked" } : w,
        ),
      }),
      "Crypto Payout Address Blocked",
      `Blocked address ${id} at payout desk`,
      user.name,
    );
    toast({
      title: "Wallet blocked",
      description: "Destination removed from automated stablecoin settlement.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Crypto Multi-Chain Whitelist & KYT Payout Desk"
        description="Verify Chainalysis/TRM Labs KYT scores, enforce 24-hour new-address cooldown locks, and release USDT/USDC payouts across TRC20, ERC20, SOL, ARB, and BASE."
        icon={Wallet}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Whitelisted Destinations"
            value={ops.cryptoWallets.length}
            deltaLabel="Multi-chain trader addresses"
            icon={Wallet}
          />
          <MetricCard
            label="Active / Cleared"
            value={ops.cryptoWallets.filter((w) => w.status === "active").length}
            deltaLabel="Eligible for instant Fireblocks sign-off"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="In 24h Cooldown or Blocked"
            value={ops.cryptoWallets.filter((w) => w.status !== "active").length}
            deltaLabel="Protected against account takeover"
            icon={ShieldAlert}
            tone="warning"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trader Stablecoin Whitelist &amp; KYT Queue</CardTitle>
            <CardDescription>
              Synced live with Trader Portal /crypto-wallets and Super Admin KYT Governance.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Label &amp; Network</th>
                    <th className="px-4 py-2.5">Address</th>
                    <th className="px-4 py-2.5 text-right">KYT Risk Score</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Compliance Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ops.cryptoWallets.map((w) => (
                    <tr key={w.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold">{w.label}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{w.chain}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{w.address}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{w.kytScore}/100</td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            w.status === "active"
                              ? "default"
                              : w.status === "cooldown"
                                ? "secondary"
                                : "destructive"
                          }
                        >
                          {w.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-1.5">
                        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => activateWallet(w.id)}>
                          Clear &amp; Activate
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => blockWallet(w.id)}>
                          Block
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
