"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  getLiveGraduationsVersion,
  listLiveGraduations,
  publishCrossAppEvent,
  subscribeLiveGraduations,
  upsertLiveGraduation,
  type LiveGraduationRecord,
} from "@pfaas/platform-core";
import {
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  Landmark,
  Send,
  Sliders,
  TrendingUp,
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
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

const LP_VENUES = [
  "LMAX Institutional LD4 (A-Book STP)",
  "PrimeXM Equinix NY4 (A-Book)",
  "Finalto Institutional FIX 4.4",
  "Cboe FX Direct Prime",
];

export function SimToLiveDeskPage() {
  const { tenant, user } = usePlatform();

  const gradVersion = useSyncExternalStore(
    subscribeLiveGraduations,
    getLiveGraduationsVersion,
    () => 0,
  );
  const records = useMemo(() => {
    void gradVersion;
    return listLiveGraduations();
  }, [gradVersion]);

  // Configurable graduation triggers
  const [minPayoutsTrigger, setMinPayoutsTrigger] = useState("3");
  const [minNetProfitPctTrigger, setMinNetProfitPctTrigger] = useState("15");

  // Invite / Allocate modal
  const [editing, setEditing] = useState<LiveGraduationRecord | null>(null);
  const [lpVenue, setLpVenue] = useState(LP_VENUES[0]);
  const [allocatedUsd, setAllocatedUsd] = useState("200000");
  const [interviewSlot, setInterviewSlot] = useState("Thu, 15:00 UTC · Risk Desk Call");

  const openEditor = (rec: LiveGraduationRecord) => {
    setEditing(rec);
    setLpVenue(rec.lpVenue);
    setAllocatedUsd(String(rec.allocatedLiveCapitalUsd));
    setInterviewSlot(rec.interviewSlot ?? "Thu, 15:00 UTC · Risk Desk Call");
  };

  const handleDispatchInvite = () => {
    if (!editing) return;
    const updated: LiveGraduationRecord = {
      ...editing,
      lpVenue,
      allocatedLiveCapitalUsd: Math.max(25_000, Number(allocatedUsd) || 100_000),
      interviewSlot,
      status: editing.status === "live_active" ? "live_active" : "invited",
    };
    upsertLiveGraduation(updated);
    emitLifecycle({
      entity: { kind: "graduation", id: updated.id },
      name: "graduation.invited",
      actor: "prop-admin",
      payload: {
        traderName: updated.traderName,
        simAccountId: updated.simAccountId,
        allocatedLiveCapitalUsd: updated.allocatedLiveCapitalUsd,
        lpVenue: updated.lpVenue,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `invite:${updated.id}:${updated.allocatedLiveCapitalUsd}`,
    });
    publishCrossAppEvent({
      type: "graduation.invited",
      source: "prop-admin",
      tenantId: tenant.id,
      actor: user.name,
      severity: "info",
      title: `Live Capital Invitation Sent · ${updated.traderName}`,
      detail: `${formatCurrency(updated.allocatedLiveCapitalUsd)} on ${updated.lpVenue} · Trader Portal /live-graduation updated.`,
      targetView: "live-graduation",
    });
    recordAudit({
      action: "graduation.invite",
      target: updated.id,
      detail: `Allocated ${formatCurrency(updated.allocatedLiveCapitalUsd)} A-Book margin on ${updated.lpVenue} for ${updated.traderName}.`,
    });
    toast({
      title: `Live Capital Invitation Sent (${updated.traderName})`,
      description: `Synced to Trader Portal /live-graduation with LP sub-account ${updated.liveSubAccountLogin}.`,
    });
    setEditing(null);
  };

  const handleForceActivate = (rec: LiveGraduationRecord) => {
    upsertLiveGraduation({ ...rec, status: "live_active" });
    emitLifecycle({
      entity: { kind: "graduation", id: rec.id },
      name: "graduation.activated",
      actor: "prop-admin",
      payload: {
        liveSubAccountLogin: rec.liveSubAccountLogin,
        traderName: rec.traderName,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `activate:${rec.id}`,
    });
    toast({
      title: `Live A-Book Activated (${rec.liveSubAccountLogin})`,
      description: `${rec.traderName} is now live on ${rec.lpVenue}.`,
    });
  };

  const totalLiveCapital = records
    .filter((r) => r.status === "live_active" || r.status === "accepted")
    .reduce((sum, r) => sum + r.allocatedLiveCapitalUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Sim-to-Live Graduation & A-Book Desk"
        description="Transition consistently profitable simulated funded traders onto real broker/LP A-Book capital with profit-buffer carryover and Risk Desk interview workflows."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active A-Book Capital"
            value={formatCurrency(totalLiveCapital)}
            deltaLabel={`${records.filter((r) => r.status === "live_active").length} traders routing live STP`}
            tone="positive"
            icon={Landmark}
          />
          <MetricCard
            label="Eligible / Invited Queue"
            value={String(records.filter((r) => r.status !== "live_active").length)}
            deltaLabel={`Trigger: ≥${minPayoutsTrigger} payouts & ≥+${minNetProfitPctTrigger}% net`}
            icon={Award}
          />
          <MetricCard
            label="Real Live vs. Sim P&L Split"
            value="+$42.8K / -$18.4K"
            deltaLabel="A-Book hedged LP offset net positive"
            tone="positive"
            icon={TrendingUp}
          />
          <MetricCard
            label="Primary Institutional Venue"
            value="LMAX LD4"
            deltaLabel="0.8ms bridge RTT · FIX 4.4"
            icon={Building2}
          />
        </div>

        {/* Configurable Graduation Triggers */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sliders className="h-4 w-4 text-primary" />
              Automated Sim-to-Live Graduation Rules
            </CardTitle>
            <CardDescription>
              Traders crossing both thresholds automatically surface in the graduation queue below.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-4 text-xs">
            <div className="space-y-1">
              <Label htmlFor="min-payouts" className="text-xs">Min Verified Payouts</Label>
              <Input
                id="min-payouts"
                type="number"
                min={1}
                max={12}
                value={minPayoutsTrigger}
                onChange={(e) => setMinPayoutsTrigger(e.target.value)}
                className="h-8 w-36 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="min-profit" className="text-xs">Min Cumulative Net Profit %</Label>
              <Input
                id="min-profit"
                type="number"
                min={5}
                max={50}
                value={minNetProfitPctTrigger}
                onChange={(e) => setMinNetProfitPctTrigger(e.target.value)}
                className="h-8 w-40 font-mono text-xs"
              />
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                toast({
                  title: "Graduation Rules Saved",
                  description: `Auto-flagging funded traders with ≥${minPayoutsTrigger} payouts and ≥+${minNetProfitPctTrigger}% net return.`,
                })
              }
            >
              Save Trigger Policy
            </Button>
          </CardContent>
        </Card>

        {/* Graduation Queue Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sim-to-Live Pipeline &amp; LP Allocations</CardTitle>
            <CardDescription>
              Invitations and status updates sync live to the Trader Portal (/live-graduation).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Trader &amp; Sim Login</th>
                    <th className="px-4 py-2.5 text-right">Track Record</th>
                    <th className="px-4 py-2.5 text-right">Buffer Carryover</th>
                    <th className="px-4 py-2.5">LP Venue &amp; Live Sub-Account</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{rec.traderName}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {rec.simAccountId} · {rec.traderEmail}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <div>{rec.completedPayouts} payouts</div>
                        <div className="text-emerald-600 dark:text-emerald-400">
                          +{rec.netProfitPct}% net
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(rec.profitBufferCarryoverUsd)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{rec.lpVenue}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {rec.liveSubAccountLogin} · {formatCurrency(rec.allocatedLiveCapitalUsd)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={rec.status === "live_active" ? "default" : "secondary"}
                          className="font-mono text-[10px]"
                        >
                          {rec.status.replace("_", " ").toUpperCase()}
                        </Badge>
                        {rec.interviewSlot ? (
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                            <CalendarClock className="h-3 w-3" />
                            {rec.interviewSlot}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => openEditor(rec)}
                          >
                            <Send className="mr-1 h-3 w-3" />
                            {rec.status === "eligible" ? "Invite & Allocate" : "Configure LP"}
                          </Button>
                          {rec.status !== "live_active" ? (
                            <Button
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleForceActivate(rec)}
                            >
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Activate Live
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* LP Allocation & Interview Invite Dialog */}
        <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Configure Live A-Book Graduation · {editing?.traderName}</DialogTitle>
              <DialogDescription>
                Assign external LP margin venue, live capital allocation, and Risk Desk briefing slot.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Liquidity Provider Venue</Label>
                <Select value={lpVenue} onValueChange={setLpVenue}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LP_VENUES.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="live-cap-usd" className="text-xs">Live Margin Capital Allocation (USD)</Label>
                <Input
                  id="live-cap-usd"
                  type="number"
                  step="25000"
                  value={allocatedUsd}
                  onChange={(e) => setAllocatedUsd(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="interview-slot" className="text-xs">Risk Desk Interview Slot</Label>
                <Input
                  id="interview-slot"
                  value={interviewSlot}
                  onChange={(e) => setInterviewSlot(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={handleDispatchInvite}>
                Dispatch Live Graduation Invite
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
