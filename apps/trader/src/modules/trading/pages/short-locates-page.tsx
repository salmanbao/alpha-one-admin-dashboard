"use client";

import { useState } from "react";
import Link from "next/link";
import { emitLifecycle } from "@pfaas/lifecycle";
import { writeArchetypeOpsState } from "@pfaas/platform-core";
import { ArrowLeft, CheckCircle2, Layers, Plus, ShieldCheck } from "lucide-react";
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
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

export function ShortLocatesPage() {
  const { ops } = useTenantArchetype();
  const { toast } = useToast();
  const [symbol, setSymbol] = useState("NVDA");
  const [shares, setShares] = useState("500");
  const [inspectedLocateId, setInspectedLocateId] = useState<string | null>(null);

  const selectedEntry = ops.locateInventory.find((l) => l.symbol === symbol) ?? ops.locateInventory[0];
  const parsedShares = Math.max(100, Number(shares) || 100);
  const estimatedCost = Number((parsedShares * (selectedEntry?.feePerShareUsd ?? 0.018)).toFixed(2));

  const allocatedCount = ops.locateInventory.filter((l) => l.status === "allocated").length;
  const totalFeeUsd = ops.locateInventory
    .filter((l) => l.status === "allocated")
    .reduce((sum, l) => sum + l.requestedShares * l.feePerShareUsd, 0);

  const handleRequestLocate = (e: React.FormEvent) => {
    e.preventDefault();
    const symClean = symbol.trim().toUpperCase();
    writeArchetypeOpsState(
      (prev) => {
        const exists = prev.locateInventory.some((item) => item.symbol === symClean);
        if (exists) {
          return {
            ...prev,
            locateInventory: prev.locateInventory.map((item) =>
              item.symbol === symClean
                ? {
                    ...item,
                    requestedShares: item.requestedShares + parsedShares,
                    availableShares: Math.max(0, item.availableShares - parsedShares),
                    status: "allocated",
                    requestedBy: "Alex Rivera",
                  }
                : item,
            ),
          };
        }
        return {
          ...prev,
          locateInventory: [
            {
              id: `loc-${symClean.toLowerCase()}-${prev.locateInventory.length + 1}`,
              symbol: symClean,
              borrowStatus: "HTB",
              availableShares: 5000,
              feePerShareUsd: 0.022,
              requestedShares: parsedShares,
              status: "allocated",
              requestedBy: "Alex Rivera",
            },
            ...prev.locateInventory,
          ],
        };
      },
      `HTB Locate Requested (${symClean})`,
      `Alex Rivera allocated ${parsedShares} shares of ${symClean} at $${estimatedCost}`,
      "Alex Rivera",
    );

    emitLifecycle({
      entity: { kind: "trade", id: `locate-${symClean}` },
      name: "trade.modified",
      actor: "trader",
      payload: { symbol: symClean, shares: parsedShares, estimatedCost },
    });

    toast({
      title: `Locate Allocated: ${parsedShares} ${symClean}`,
      description: `Pass-through borrow fee: $${estimatedCost.toFixed(2)} synced with Prop Admin Locate Desk.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Short-Locate Desk & HTB Inventory"
        description="Reserve Hard-to-Borrow (HTB) share locates from DAS Trader / Sterling / IBKR borrow pools before shorting restricted tickers."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Equities Buying-Power", href: "/equities-margin" },
          { label: "Short Locates" },
        ]}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/equities-margin">
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Buying-Power
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Active Borrow Pools"
          value={String(ops.locateInventory.length)}
          hint="ETB + HTB broker feeds"
          icon={<Layers className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="My Allocated Tickers"
          value={String(allocatedCount)}
          hint="Active intraday short locates"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Accrued Locate Fees"
          value={formatUsd(totalFeeUsd)}
          hint="Pass-through short borrow ledger"
          icon={<ShieldCheck className="h-4 w-4 text-primary" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Live ETB / HTB Short Locate Pool</CardTitle>
            <CardDescription>
              Synchronized in real time with Prop Admin HTB Locate Desk inventory.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ops.locateInventory.length === 0 ? (
              <TraderEmptyState
                icon={Layers}
                title="No HTB locate pools loaded"
                description="Use the reservation form to request share locates from prime borrow desks."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Symbol</TableHead>
                    <TableHead className="text-xs">Borrow</TableHead>
                    <TableHead className="text-end text-xs">Pool Shares</TableHead>
                    <TableHead className="text-end text-xs">Fee / Share</TableHead>
                    <TableHead className="text-end text-xs">Allocated</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ops.locateInventory.map((item) => (
                    <TableRow
                      key={item.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => setInspectedLocateId(item.id)}
                    >
                      <TableCell className="font-mono text-xs font-semibold">{item.symbol}</TableCell>
                      <TableCell>
                        <Badge variant={item.borrowStatus === "HTB" ? "destructive" : "secondary"} className="text-[10px]">
                          {item.borrowStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        {item.availableShares.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        ${item.feePerShareUsd.toFixed(3)}
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs font-semibold tabular-nums">
                        {item.requestedShares.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.status === "allocated" ? "default" : "outline"} className="text-[10px] capitalize">
                          {item.status}
                        </Badge>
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
            <CardTitle className="text-base">Reserve Short Locate</CardTitle>
            <CardDescription>Instant allocation from prime locate brokers.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRequestLocate} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs">Ticker Symbol</Label>
                <Select value={symbol} onValueChange={setSymbol}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ops.locateInventory.map((item) => (
                      <SelectItem key={item.id} value={item.symbol}>
                        {item.symbol} ({item.borrowStatus} · ${item.feePerShareUsd}/sh)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loc-shares" className="text-xs">Share Quantity</Label>
                <Input
                  id="loc-shares"
                  type="number"
                  min={100}
                  step={100}
                  value={shares}
                  onChange={(e) => setShares(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="rounded-lg border bg-muted/25 p-3 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Est. Borrow Fee:</span>
                  <span className="font-semibold">${estimatedCost.toFixed(2)}</span>
                </div>
              </div>
              <Button type="submit" className="w-full gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Request &amp; Lock Short Locate
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {(() => {
        const loc = ops.locateInventory.find((i) => i.id === inspectedLocateId);
        return (
          <TraderDetailDrawer
            open={Boolean(loc)}
            onClose={() => setInspectedLocateId(null)}
            title={loc ? `${loc.symbol} · Short Locate Detail` : "Locate Detail"}
            subtitle={loc ? `${loc.borrowStatus} Pool · $${loc.feePerShareUsd.toFixed(3)}/sh` : undefined}
          >
            {loc ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Available Pool</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">{loc.availableShares.toLocaleString()} sh</div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Allocated to Account</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">{loc.requestedShares.toLocaleString()} sh</div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Accrued Fee</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums">
                    {formatUsd(loc.requestedShares * loc.feePerShareUsd)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-muted-foreground">Status</div>
                  <div className="mt-1 font-semibold capitalize">{loc.status}</div>
                </div>
              </div>
            ) : null}
          </TraderDetailDrawer>
        );
      })()}
    </div>
  );
}
