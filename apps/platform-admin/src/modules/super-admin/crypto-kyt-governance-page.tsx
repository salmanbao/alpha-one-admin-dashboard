"use client";

import { useState, useSyncExternalStore } from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";

export function CryptoKytGovernancePage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [maxRiskScore, setMaxRiskScore] = useState(35);
  const [cooldownHours, setCooldownHours] = useState<number>(
    ops.cryptoRiskConfig.whitelistedCooldownHours,
  );

  const quarantineWallet = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.map((w) =>
          w.id === id ? { ...w, status: "blocked", kytScore: Math.max(w.kytScore, 88) } : w,
        ),
      }),
      "KYT Wallet Quarantined",
      `Blocked address ${id} under Chainalysis/TRM threshold`,
      user.name,
    );
    toast({
      title: "Wallet quarantined",
      description: "Address blocked from all stablecoin payout dispatches.",
    });
  };

  const approveWallet = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.map((w) =>
          w.id === id ? { ...w, status: "active", kytScore: Math.min(w.kytScore, 12) } : w,
        ),
      }),
      "KYT Wallet Cleared",
      `Restored address ${id} after KYT review`,
      user.name,
    );
    toast({
      title: "Wallet cleared",
      description: "Address marked active for whitelisted stablecoin withdrawals.",
    });
  };

  const blockedCount = ops.cryptoWallets.filter((w) => w.status === "blocked").length;
  const cooldownCount = ops.cryptoWallets.filter((w) => w.status === "cooldown").length;

  return (
    <Page>
      <PageHeader
        title="Crypto KYT Screening & Sanctions Governance"
        description="Configure Chainalysis & TRM Labs KYT risk thresholds, mandatory new-address cooldown windows, and cross-tenant wallet quarantine enforcement."
        icon={ShieldCheck}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Whitelisted Addresses"
            value={ops.cryptoWallets.length}
            deltaLabel="Tracked across Crypto tenants"
            icon={ShieldCheck}
          />
          <MetricCard
            label="24h Cooldown Active"
            value={cooldownCount}
            deltaLabel="Pending settlement unlock"
            icon={AlertTriangle}
            tone={cooldownCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Quarantined / Blocked"
            value={blockedCount}
            deltaLabel="OFAC / mixer exposure holds"
            icon={ShieldAlert}
            tone={blockedCount > 0 ? "negative" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Platform KYT & Address Whitelisting Thresholds</CardTitle>
            <CardDescription>
              Any destination address exceeding the KYT risk score is automatically quarantined before Fireblocks signing.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Auto-Quarantine KYT Score (&ge;)</Label>
              <Input
                type="number"
                className="h-9 w-40 text-xs tabular-nums"
                value={maxRiskScore}
                onChange={(e) => setMaxRiskScore(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Whitelist Cooldown (Hours)</Label>
              <Input
                type="number"
                className="h-9 w-40 text-xs tabular-nums"
                value={cooldownHours}
                onChange={(e) => setCooldownHours(Number(e.target.value))}
              />
            </div>
            <Button
              size="sm"
              onClick={() => {
                toast({
                  title: "KYT governance policy updated",
                  description: `Threshold set to score >= ${maxRiskScore} with ${cooldownHours}h cooldown lock.`,
                });
              }}
            >
              Save KYT Governance Policy
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monitored Stablecoin Destination Wallets</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Label & Chain</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead className="text-right">KYT Risk Score</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Governance Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ops.cryptoWallets.map((w) => (
                  <TableRow key={w.id}>
                    <TableCell>
                      <div className="font-medium">{w.label}</div>
                      <div className="text-xs text-muted-foreground">{w.chain}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{w.address}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{w.kytScore}/100</TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          w.status === "active"
                            ? "success"
                            : w.status === "cooldown"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {w.status}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      {w.status === "blocked" ? (
                        <Button size="sm" variant="outline" onClick={() => approveWallet(w.id)}>
                          Clear Hold
                        </Button>
                      ) : (
                        <Button size="sm" variant="destructive" onClick={() => quarantineWallet(w.id)}>
                          Quarantine
                        </Button>
                      )}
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
