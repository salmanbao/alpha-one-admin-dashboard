"use client";

import { useState, useSyncExternalStore } from "react";
import { CheckCircle2, Layers, ShieldAlert, XCircle } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function LocateDeskPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [newSymbol, setNewSymbol] = useState("TSLA");
  const [newShares, setNewShares] = useState("8000");
  const [newFee, setNewFee] = useState("0.012");

  const allocate = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        locateInventory: prev.locateInventory.map((loc) =>
          loc.id === id ? { ...loc, status: "allocated" } : loc,
        ),
      }),
      "HTB Short Locate Approved",
      `Allocated locate inventory ${id}`,
      user.name,
    );
    toast({
      title: "Short locate allocated",
      description: "Approved share borrow synced to trader order router.",
    });
  };

  const reject = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        locateInventory: prev.locateInventory.map((loc) =>
          loc.id === id ? { ...loc, status: "rejected", requestedShares: 0 } : loc,
        ),
      }),
      "HTB Short Locate Rejected",
      `Rejected locate request ${id}`,
      user.name,
    );
    toast({
      title: "Locate request rejected",
      description: "Trader desk notified of locate decline.",
    });
  };

  const addLocatePool = () => {
    const clean = newSymbol.trim().toUpperCase();
    if (!clean) return;
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        locateInventory: [
          {
            id: `loc-${Date.now().toString(36)}`,
            symbol: clean,
            borrowStatus: Number(newFee) > 0 ? "HTB" : "ETB",
            availableShares: Math.max(100, Number(newShares) || 1000),
            feePerShareUsd: Math.max(0, Number(newFee) || 0),
            requestedShares: 0,
            status: "available",
            requestedBy: "Desk Inventory",
          },
          ...prev.locateInventory,
        ],
      }),
      `Locate Pool Added (${clean})`,
      `${newShares} shares added at $${newFee}/sh`,
      user.name,
    );
    toast({
      title: "Locate inventory added",
      description: `${clean} borrow availability synced to Trader Short Locates.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Equities HTB Short-Locate Desk & Inventory"
        description="Manage Easy-to-Borrow (ETB) and Hard-to-Borrow (HTB) share locate pools, per-share borrow fees, and trader locate allocation requests."
        icon={Layers}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Tracked Equities Symbols"
            value={ops.locateInventory.length}
            deltaLabel="ETB & HTB locate universe"
            icon={Layers}
          />
          <MetricCard
            label="Allocated Share Blocks"
            value={ops.locateInventory.filter((l) => l.status === "allocated").length}
            deltaLabel="Active trader short borrows"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Total Available Shares"
            value={ops.locateInventory.reduce((s, l) => s + l.availableShares, 0).toLocaleString()}
            deltaLabel="Across DAS / Sterling / IBKR pools"
            icon={ShieldAlert}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Provision Locate Inventory Pool</CardTitle>
            <CardDescription>
              Add pre-cleared HTB borrow inventory with per-share pass-through fees.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs">Ticker</Label>
              <Input value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Available Shares</Label>
              <Input type="number" value={newShares} onChange={(e) => setNewShares(e.target.value)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Locate Fee ($/Share)</Label>
              <Input type="number" step="0.001" value={newFee} onChange={(e) => setNewFee(e.target.value)} className="h-8 font-mono text-xs" />
            </div>
            <div className="flex items-end">
              <Button size="sm" className="h-8 w-full" onClick={addLocatePool}>
                Add Locate Pool
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Short-Locate Inventory & Trader Requests</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Symbol &amp; Borrow Status</th>
                    <th className="px-4 py-2.5 text-right">Available Shares</th>
                    <th className="px-4 py-2.5 text-right">Fee / Share</th>
                    <th className="px-4 py-2.5 text-right">Requested</th>
                    <th className="px-4 py-2.5">Trader / Pool</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ops.locateInventory.map((loc) => (
                    <tr key={loc.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <span className="font-mono font-semibold">{loc.symbol}</span>{" "}
                        <Badge variant="outline" className="ml-1 text-[10px]">
                          {loc.borrowStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {loc.availableShares.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        ${loc.feePerShareUsd.toFixed(3)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {loc.requestedShares.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{loc.requestedBy}</td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            loc.status === "allocated"
                              ? "default"
                              : loc.status === "rejected"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {loc.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-1.5">
                        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => allocate(loc.id)}>
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Allocate
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => reject(loc.id)}>
                          <XCircle className="mr-1 h-3 w-3" />
                          Reject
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
