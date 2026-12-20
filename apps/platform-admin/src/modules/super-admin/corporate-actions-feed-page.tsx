"use client";

import { useState, useSyncExternalStore } from "react";
import { CalendarClock, CheckCircle2, Plus, Split } from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
  type CorporateActionItem,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";

export function CorporateActionsFeedPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [symbol, setSymbol] = useState("AAPL");
  const [actionType, setActionType] = useState<CorporateActionItem["actionType"]>("dividend");
  const [effectiveDate, setEffectiveDate] = useState("2026-12-30");
  const [ratioOrAmount, setRatioOrAmount] = useState("$0.25 / share");

  const scheduledCount = ops.corporateActions.filter((a) => a.status === "scheduled").length;
  const appliedCount = ops.corporateActions.filter((a) => a.status === "applied").length;

  const handlePublish = () => {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol || !ratioOrAmount.trim()) return;

    const newItem: CorporateActionItem = {
      id: `ca-${Date.now().toString(36)}`,
      symbol: cleanSymbol,
      actionType,
      effectiveDate,
      ratioOrAmount: ratioOrAmount.trim(),
      autoAdjustOpenOrders: true,
      status: "scheduled",
    };

    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        corporateActions: [newItem, ...prev.corporateActions],
      }),
      `Corporate action queued: ${cleanSymbol}`,
      `${actionType} (${ratioOrAmount}) effective ${effectiveDate}`,
      user.name,
    );

    toast({
      title: "Corporate action broadcast",
      description: `${cleanSymbol} ${actionType} published to Prop Admin & Trader portals.`,
    });
  };

  const applyAction = (id: string) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        corporateActions: prev.corporateActions.map((a) =>
          a.id === id ? { ...a, status: "applied" } : a,
        ),
      }),
      "Corporate action applied",
      `Adjusted open order strikes/quantities for ${id}`,
      user.name,
    );
    toast({
      title: "Corporate action applied",
      description: "Open equity/option ledgers updated across active tenants.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Equities Corporate Actions & Split/Dividend Feed"
        description="Global stock splits, cash dividends, ticker migrations, and trading halts propagated automatically to Equities & Options firms and trader portals."
        icon={Split}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Scheduled Corporate Actions"
            value={scheduledCount}
            deltaLabel="Pending ex-date adjustment"
            icon={CalendarClock}
          />
          <MetricCard
            label="Applied Adjustments"
            value={appliedCount}
            deltaLabel="Positions & working orders synced"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Auto-Adjust Open Orders"
            value={ops.corporateActions.filter((a) => a.autoAdjustOpenOrders).length}
            deltaLabel="Split & dividend stop/limit normalization"
            icon={Split}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Publish Corporate Action Webhook</CardTitle>
            <CardDescription>
              Broadcast an upcoming split, dividend, or trading halt across all Equities & Options tenants.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-5">
              <div className="space-y-1">
                <Label className="text-xs">Symbol</Label>
                <Input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Action Type</Label>
                <Select
                  value={actionType}
                  onValueChange={(v) => setActionType(v as CorporateActionItem["actionType"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dividend">Dividend</SelectItem>
                    <SelectItem value="split">Stock Split</SelectItem>
                    <SelectItem value="ticker_change">Ticker Change</SelectItem>
                    <SelectItem value="halt">Trading Halt</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Effective Date</Label>
                <Input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Ratio / Amount</Label>
                <Input
                  value={ratioOrAmount}
                  onChange={(e) => setRatioOrAmount(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex items-end">
                <Button size="sm" className="w-full h-9" onClick={handlePublish}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Publish Feed Event
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Active Corporate Actions Queue</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Action Type</TableHead>
                  <TableHead>Effective Date</TableHead>
                  <TableHead>Ratio / Adjustment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ops.corporateActions.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono font-semibold">{item.symbol}</TableCell>
                    <TableCell className="capitalize">{item.actionType.replace("_", " ")}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">{item.effectiveDate}</TableCell>
                    <TableCell className="text-xs">{item.ratioOrAmount}</TableCell>
                    <TableCell>
                      <StatusBadge tone={item.status === "applied" ? "success" : "warning"}>
                        {item.status}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={item.status === "scheduled" ? "default" : "outline"}
                        disabled={item.status === "applied"}
                        onClick={() => applyAction(item.id)}
                      >
                        {item.status === "scheduled" ? "Apply Adjustment" : "Applied"}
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
