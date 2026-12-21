"use client";

import { useState } from "react";
import Link from "next/link";
import { emitLifecycle } from "@pfaas/lifecycle";
import { writeArchetypeOpsState, type CryptoWhitelistWallet } from "@pfaas/platform-core";
import { ArrowLeft, CheckCircle2, Clock, Plus, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

export function CryptoWalletsPage() {
  const { ops } = useTenantArchetype();
  const { toast } = useToast();
  const [label, setLabel] = useState("");
  const [chain, setChain] = useState<CryptoWhitelistWallet["chain"]>("ARB");
  const [address, setAddress] = useState("");
  const [inspectedWallet, setInspectedWallet] = useState<CryptoWhitelistWallet | null>(null);

  const activeCount = ops.cryptoWallets.filter((w) => w.status === "active").length;
  const cooldownCount = ops.cryptoWallets.filter((w) => w.status === "cooldown").length;

  const handleAddWallet = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAddr = address.trim();
    if (cleanAddr.length < 16) {
      toast({
        title: "Invalid Wallet Address",
        description: "Enter a full on-chain payout address (16+ characters).",
        variant: "destructive",
      });
      return;
    }

    const now = new Date();
    const cooldownEnd = new Date(now.getTime() + ops.cryptoRiskConfig.whitelistedCooldownHours * 3600 * 1000);
    const walletLabel = label.trim() || `${chain} Payout Wallet`;

    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: [
          {
            id: `wal-${chain.toLowerCase()}-${prev.cryptoWallets.length + 1}`,
            label: walletLabel,
            chain,
            address: cleanAddr,
            status: "cooldown",
            kytScore: 9,
            addedAtIso: now.toISOString(),
            cooldownEndsAtIso: cooldownEnd.toISOString(),
          },
          ...prev.cryptoWallets,
        ],
      }),
      `Crypto Wallet Whitelisted (${chain})`,
      `${walletLabel} queued for ${ops.cryptoRiskConfig.whitelistedCooldownHours}h KYT cooldown`,
      "Alex Rivera",
    );

    emitLifecycle({
      entity: { kind: "payout", id: cleanAddr.slice(0, 12) },
      name: "payout-method.added",
      actor: "trader",
      payload: { chain, label: walletLabel },
    });

    toast({
      title: `Wallet Added (${chain})`,
      description: `${walletLabel} entered a ${ops.cryptoRiskConfig.whitelistedCooldownHours}h security cooldown & Chainalysis/TRM KYT check.`,
    });
    setLabel("");
    setAddress("");
  };

  const handleRemoveWallet = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.filter((w) => w.id !== id),
      }),
      "Crypto Wallet Removed",
      `Removed whitelisted address ${id}`,
      "Alex Rivera",
    );
    toast({
      title: "Wallet Removed",
      description: "Whitelisted payout address removed from custody vault.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crypto Wallet Whitelist & 24h Cooldown Guard"
        description="Manage pre-screened TRC20, ERC20, Solana, Arbitrum, and Base addresses protected by Chainalysis/TRM KYT scoring and mandatory 24-hour withdrawal cooldowns."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Withdrawal Methods", href: "/withdrawal-methods" },
          { label: "Crypto Wallets" },
        ]}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/withdrawal-methods">
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Withdrawal Methods
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Active Payout Wallets"
          value={String(activeCount)}
          hint="Cleared 24h security lock"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="In 24h Cooldown"
          value={String(cooldownCount)}
          hint="Pending anti-hijack timer"
          tone={cooldownCount > 0 ? "warning" : "default"}
          icon={<Clock className="h-4 w-4 text-amber-500" />}
        />
        <KpiMetricCard
          label="KYT Screening Engine"
          value="Chainalysis + TRM"
          hint="Low-risk threshold <= 25"
          icon={<ShieldCheck className="h-4 w-4 text-primary" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Whitelisted Stablecoin Payout Addresses</CardTitle>
            <CardDescription>
              Synced directly with Prop Admin KYT Payout Desk and Platform Treasury Monitor.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ops.cryptoWallets.length === 0 ? (
              <TraderEmptyState
                icon={Wallet}
                title="No whitelisted crypto wallets yet"
                description="Submit an on-chain address using the form to begin the 24-hour KYT security cooldown."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Label</TableHead>
                    <TableHead className="text-xs">Chain</TableHead>
                    <TableHead className="text-xs">Address</TableHead>
                    <TableHead className="text-end text-xs">KYT Score</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-end text-xs">Remove</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ops.cryptoWallets.map((w) => (
                    <TableRow
                      key={w.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => setInspectedWallet(w)}
                    >
                      <TableCell className="text-xs font-semibold">{w.label}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[10px]">{w.chain}</Badge>
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate font-mono text-xs text-muted-foreground">
                        {w.address}
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        {w.kytScore}/100
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            w.status === "active"
                              ? "default"
                              : w.status === "cooldown"
                                ? "secondary"
                                : "destructive"
                          }
                          className="text-[10px] capitalize"
                        >
                          {w.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveWallet(w.id);
                          }}
                          aria-label={`Remove ${w.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="h-4 w-4 text-primary" />
              Whitelist New Address
            </CardTitle>
            <CardDescription>
              New addresses undergo a {ops.cryptoRiskConfig.whitelistedCooldownHours}h cooldown lock.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddWallet} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <Label htmlFor="wal-label" className="text-xs">Wallet Label</Label>
                <Input
                  id="wal-label"
                  placeholder="e.g. Ledger Cold Vault"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Settlement Network</Label>
                <Select
                  value={chain}
                  onValueChange={(val) => setChain(val as CryptoWhitelistWallet["chain"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARB">Arbitrum (USDC / USDT)</SelectItem>
                    <SelectItem value="TRC20">TRON TRC20 (USDT)</SelectItem>
                    <SelectItem value="ERC20">Ethereum ERC20 (USDC / USDT)</SelectItem>
                    <SelectItem value="SOL">Solana SPL (USDC)</SelectItem>
                    <SelectItem value="BASE">Base L2 (USDC)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wal-addr" className="text-xs">Public Address</Label>
                <Input
                  id="wal-addr"
                  placeholder="0x... or T..."
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <Button type="submit" className="w-full gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Submit &amp; Start KYT Cooldown
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <TraderDetailDrawer
        open={Boolean(inspectedWallet)}
        onClose={() => setInspectedWallet(null)}
        title={inspectedWallet ? inspectedWallet.label : "Wallet Audit"}
        subtitle={inspectedWallet ? `${inspectedWallet.chain} · KYT Risk Score ${inspectedWallet.kytScore}/100` : undefined}
      >
        {inspectedWallet ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Public Settlement Address</div>
              <div className="mt-1 break-all font-mono text-foreground">{inspectedWallet.address}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">KYT Status</div>
                <div className="mt-1 font-semibold capitalize">{inspectedWallet.status}</div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">Cooldown Expiry</div>
                <div className="mt-1 font-mono tabular-nums">
                  {inspectedWallet.cooldownEndsAtIso ? inspectedWallet.cooldownEndsAtIso.slice(0, 16).replace("T", " ") : "Cleared"}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}
