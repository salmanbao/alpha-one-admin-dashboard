"use client";

import { useState } from "react";
import {
  CalendarClock,
  Crown,
  Gift,
  Sliders,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { computeVipLtvMetrics } from "@/lib/platform/trader-desk-logic";
import {
  updateVipTrader,
  useTraderDeskStore,
  type VipTraderProfile,
} from "@/lib/platform/trader-desk-store";

export function VipTraderDeskPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();

  const [editing, setEditing] = useState<VipTraderProfile | null>(null);
  const [accountManager, setAccountManager] = useState("");
  const [customSplitPct, setCustomSplitPct] = useState("90");
  const [payoutCadence, setPayoutCadence] = useState<VipTraderProfile["payoutCadence"]>("weekly");
  const [nextCheckInDate, setNextCheckInDate] = useState("");

  const openConfig = (vip: VipTraderProfile) => {
    setEditing(vip);
    setAccountManager(vip.accountManager);
    setCustomSplitPct(String(vip.customSplitPct));
    setPayoutCadence(vip.payoutCadence);
    setNextCheckInDate(vip.nextCheckInDate);
  };

  const handleSaveOverrides = () => {
    if (!editing) return;
    const split = Math.min(98, Math.max(70, Number(customSplitPct) || 90));
    updateVipTrader(editing.id, {
      accountManager,
      customSplitPct: split,
      payoutCadence,
      nextCheckInDate,
    });
    toast({
      title: `VIP Overrides Applied (${editing.traderName})`,
      description: `${split}% profit split · ${payoutCadence.replace(/_/g, " ")} payouts · AM: ${accountManager}`,
    });
    setEditing(null);
  };

  const totalPayouts = store.vipTraders.reduce((s, v) => s + v.totalPayoutsUsd, 0);
  const totalNetContribution = store.vipTraders.reduce(
    (s, v) => s + computeVipLtvMetrics(v).netFirmContributionUsd,
    0,
  );

  return (
    <Page>
      <PageHeader
        title="VIP & Whale Trader Relationship Desk"
        description="Dedicated retention workbench for the top 1–2% highest-LTV funded traders — assign Account Managers, configure 95% profit-split or weekly-payout overrides, monitor LTV vs. A-Book contribution, and dispatch VIP rewards."
        icon={Crown}
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Active VIP / Whale Roster"
            value={store.vipTraders.length}
            deltaLabel="Top 1–2% LTV funded cohort"
            tone="positive"
            icon={Crown}
          />
          <MetricCard
            label="Cumulative VIP Payouts"
            value={formatCurrency(totalPayouts, tenant.currency)}
            deltaLabel="Backed by A-Book STP offset"
            tone="default"
            icon={TrendingUp}
          />
          <MetricCard
            label="Net Firm Contribution (Fees + A-Book)"
            value={formatCurrency(totalNetContribution, tenant.currency)}
            deltaLabel="Positive net VIP desk margin"
            tone={totalNetContribution >= 0 ? "positive" : "warning"}
            icon={UserCheck}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {store.vipTraders.map((vip) => {
            const metrics = computeVipLtvMetrics(vip);
            return (
              <Card key={vip.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <span>{vip.traderName}</span>
                      </CardTitle>
                      <CardDescription className="text-xs">{vip.traderEmail}</CardDescription>
                    </div>
                    <Badge variant="default" className="text-[10px]">
                      {metrics.tier}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/20 p-2.5 font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Gross Fees LTV</div>
                      <div className="font-semibold">{formatCurrency(metrics.grossFeesUsd, tenant.currency)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Total Payouts</div>
                      <div className="font-semibold">{formatCurrency(vip.totalPayoutsUsd, tenant.currency)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">A-Book Net Offset</div>
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatCurrency(vip.aBookNetPnlUsd, tenant.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Net Firm Margin</div>
                      <div className="font-semibold text-primary">
                        {formatCurrency(metrics.netFirmContributionUsd, tenant.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11.5px]">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account Manager</span>
                      <span className="font-medium text-foreground">{vip.accountManager}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Custom Overrides</span>
                      <span className="font-mono font-semibold text-foreground">
                        {vip.customSplitPct}% Split · {vip.payoutCadence.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Next Retention Check-In</span>
                      <span className="inline-flex items-center gap-1 font-mono text-foreground">
                        <CalendarClock className="h-3 w-3" /> {vip.nextCheckInDate}
                      </span>
                    </div>
                  </div>

                  {vip.lastRewardSent ? (
                    <div className="rounded bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">Last VIP Perk:</span> {vip.lastRewardSent}
                    </div>
                  ) : null}

                  <p className="text-[11px] text-muted-foreground">{vip.notes}</p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openConfig(vip)}
                      className="h-8 flex-1 gap-1.5 text-xs"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Edit Overrides
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const perk = "VIP Engraved Funded Plaque + Priority Wire Lane";
                        updateVipTrader(vip.id, { lastRewardSent: perk });
                        toast({
                          title: `VIP Merch & Perk Dispatched (${vip.traderName})`,
                          description: perk,
                        });
                      }}
                      className="h-8 flex-1 gap-1.5 text-xs"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      Send VIP Reward
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Configure VIP Relationship &amp; Overrides · {editing?.traderName}</DialogTitle>
              <DialogDescription>
                Assign Account Manager, custom profit split, payout cadence, and next check-in date.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Assigned Account Manager</Label>
                <Select value={accountManager} onValueChange={setAccountManager}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Julian Vance (VIP Desk Lead)">Julian Vance (VIP Desk Lead)</SelectItem>
                    <SelectItem value="Rachel Kim (Senior AM)">Rachel Kim (Senior AM)</SelectItem>
                    <SelectItem value="David Thorne (Head of Risk)">David Thorne (Head of Risk)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="vip-split" className="text-xs">Custom Profit Split (%)</Label>
                  <Input
                    id="vip-split"
                    type="number"
                    min={70}
                    max={98}
                    value={customSplitPct}
                    onChange={(e) => setCustomSplitPct(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Payout Cadence Override</Label>
                  <Select
                    value={payoutCadence}
                    onValueChange={(v) => setPayoutCadence(v as VipTraderProfile["payoutCadence"])}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="weekly">Weekly Priority</SelectItem>
                      <SelectItem value="on_demand_48h">On-Demand 48h</SelectItem>
                      <SelectItem value="biweekly">Biweekly Standard</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="vip-checkin" className="text-xs">Next Retention Check-In Date</Label>
                <Input
                  id="vip-checkin"
                  type="date"
                  value={nextCheckInDate}
                  onChange={(e) => setNextCheckInDate(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveOverrides}>Save VIP Overrides</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
