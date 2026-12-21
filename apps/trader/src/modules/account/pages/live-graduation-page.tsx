"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  Landmark,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  getLiveGraduationsVersion,
  listLiveGraduations,
  publishCrossAppEvent,
  subscribeLiveGraduations,
  upsertLiveGraduation,
  type LiveGraduationRecord,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { useTraderStore } from "@/lib/trader-store";

const INTERVIEW_SLOTS = [
  "Thu, 15:00 UTC · Risk Desk Call",
  "Fri, 13:30 UTC · Risk Desk Call",
  "Mon, 16:00 UTC · Institutional Desk Onboarding",
];

const COMPARISON_ROWS = [
  {
    feature: "Order Routing & Execution",
    sim: "Simulated B-Book Liquidity Feed",
    live: "Direct Institutional A-Book STP (LMAX LD4)",
  },
  {
    feature: "Profit Split & Payout Cadence",
    sim: "80%–90% Split · Bi-Weekly / On-Demand",
    live: "90% Live Profit Split · Daily Wire / Rise Payouts",
  },
  {
    feature: "Starting Profit Buffer Carryover",
    sim: "Resets on payout withdrawal",
    live: "100% Earned Sim Buffer Carried Over to Live Equity",
  },
  {
    feature: "Slippage & Market Depth",
    sim: "Zero-slippage synthetic fills",
    live: "Real L2 Exchange Liquidity & Live Fill Receipts",
  },
  {
    feature: "Consistency & Scaling Cap",
    sim: "Max $400K Simulated Allocation",
    live: "Institutional Allocation up to $2,000,000",
  },
];

export function LiveGraduationPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  const gradVersion = useSyncExternalStore(
    subscribeLiveGraduations,
    getLiveGraduationsVersion,
    () => 0,
  );
  const graduations = useMemo(() => {
    void gradVersion;
    return listLiveGraduations();
  }, [gradVersion]);

  const myGrad: LiveGraduationRecord = useMemo(() => {
    return (
      graduations.find(
        (g) =>
          g.traderEmail.toLowerCase() === store.profile.email.toLowerCase() ||
          g.traderId === store.profile.traderId,
      ) ?? graduations[0]
    );
  }, [graduations, store.profile.email, store.profile.traderId]);

  const [selectedSlot, setSelectedSlot] = useState(
    myGrad?.interviewSlot ?? INTERVIEW_SLOTS[0],
  );
  const [ackSlippage, setAckSlippage] = useState(true);
  const [ackRiskLimits, setAckRiskLimits] = useState(true);
  const [ackLpMandate, setAckLpMandate] = useState(true);

  const isLiveActive = myGrad.status === "live_active" || myGrad.status === "accepted";

  const handleConfirmInterview = () => {
    upsertLiveGraduation({
      ...myGrad,
      interviewSlot: selectedSlot,
      status: myGrad.status === "live_active" ? "live_active" : "interview_scheduled",
    });
    emitLifecycle({
      entity: { kind: "graduation", id: myGrad.id },
      name: "graduation.interview-scheduled",
      actor: "trader",
      payload: {
        interviewSlot: selectedSlot,
        simAccountId: myGrad.simAccountId,
        actorName: store.profile.fullName,
      },
      key: `interview:${myGrad.id}:${selectedSlot}`,
    });
    toast({
      title: "Risk Desk Interview Confirmed",
      description: `Scheduled for ${selectedSlot}. Calendar invite dispatched to ${store.profile.email}.`,
    });
  };

  const handleAcceptGraduation = () => {
    if (!ackSlippage || !ackRiskLimits || !ackLpMandate) {
      toast({
        title: "Acknowledgment required",
        description: "Confirm all three institutional live execution acknowledgments to activate A-Book capital.",
        variant: "destructive",
      });
      return;
    }
    upsertLiveGraduation({
      ...myGrad,
      interviewSlot: selectedSlot,
      status: "live_active",
    });
    emitLifecycle({
      entity: { kind: "graduation", id: myGrad.id },
      name: "graduation.activated",
      actor: "trader",
      payload: {
        allocatedLiveCapitalUsd: myGrad.allocatedLiveCapitalUsd,
        lpVenue: myGrad.lpVenue,
        profitBufferCarryoverUsd: myGrad.profitBufferCarryoverUsd,
        actorName: store.profile.fullName,
      },
      key: `activated:${myGrad.id}`,
    });
    publishCrossAppEvent({
      type: "graduation.invited",
      source: "trader",
      tenantId: "tenant-alpha",
      actor: store.profile.fullName,
      severity: "info",
      title: `Live A-Book Activated · ${store.profile.fullName}`,
      detail: `${myGrad.liveSubAccountLogin} live on ${myGrad.lpVenue} (${formatUsd(myGrad.allocatedLiveCapitalUsd)}).`,
      targetView: "sim-to-live-desk",
    });
    toast({
      title: "Live Institutional Account Activated",
      description: `${myGrad.liveSubAccountLogin} is now provisioned on ${myGrad.lpVenue} with ${formatUsd(myGrad.profitBufferCarryoverUsd)} carried-over buffer.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Capital Graduation (Sim → Real A-Book)"
        description="Transition from Simulated Funded evaluation profits to direct Institutional A-Book liquidity with carried-over profit buffer and daily payout access."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/trading-credentials">View Credentials</Link>
          </Button>
        }
      />

      {/* Invitation Status Banner */}
      <Card
        className={
          isLiveActive
            ? "border-emerald-500/40 bg-emerald-500/[0.06]"
            : "border-primary/35 bg-primary/[0.04]"
        }
      >
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {isLiveActive ? <ShieldCheck className="h-5 w-5 text-emerald-600" /> : <Award className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  {isLiveActive
                    ? "Institutional A-Book Account Active"
                    : "You Are Invited to Live Institutional Capital"}
                </h2>
                <Badge variant={isLiveActive ? "default" : "secondary"} className="font-mono text-[10px]">
                  {myGrad.id} · {myGrad.status.replace("_", " ").toUpperCase()}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Qualified via <strong>{myGrad.completedPayouts} verified payouts</strong> and{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">+{myGrad.netProfitPct}%</strong>{" "}
                consistent net return on simulated funded account{" "}
                <span className="font-mono">{myGrad.simAccountId}</span>.
              </p>
            </div>
          </div>
          <div className="shrink-0 text-start sm:text-end">
            <div className="text-[11px] text-muted-foreground">Live LP Sub-Account</div>
            <div className="font-mono text-sm font-bold text-foreground">
              {myGrad.liveSubAccountLogin}
            </div>
            <div className="text-[11px] text-muted-foreground">{myGrad.lpVenue}</div>
          </div>
        </CardContent>
      </Card>

      {/* Allocation & Carryover Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border/80">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Live Capital Allocation</span>
              <Landmark className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {formatUsd(myGrad.allocatedLiveCapitalUsd)}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Real broker-backed equity</p>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Profit Buffer Carryover</span>
              <Sparkles className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              +{formatUsd(myGrad.profitBufferCarryoverUsd)}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Credited from {myGrad.simAccountId}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Qualifying Track Record</span>
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {myGrad.completedPayouts} Payouts
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              +{myGrad.netProfitPct}% net return (≥15% rule)
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Execution Venue</span>
              <Building2 className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-1 text-sm font-bold text-foreground">{myGrad.lpVenue}</div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Direct STP · Real Depth of Market
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Two-Column Comparison + Onboarding Acceptance */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Sim-Funded vs. Live Institutional Rules</CardTitle>
            <CardDescription>
              Review how execution, payouts, and drawdown behavior evolve once you transition onto A-Book capital.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Rule Dimension</th>
                    <th className="px-4 py-2.5">Simulated Funded</th>
                    <th className="px-4 py-2.5 text-primary">Real Live A-Book</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-medium text-foreground">{row.feature}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.sim}</td>
                      <td className="px-4 py-3 font-medium text-foreground">{row.live}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4 text-primary" />
              Risk Desk Interview &amp; Activation
            </CardTitle>
            <CardDescription>
              Confirm your 15-minute Risk Desk briefing slot and accept the Live Capital Mandate.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Risk Desk Briefing Slot</Label>
              <div className="flex gap-2">
                <Select value={selectedSlot} onValueChange={setSelectedSlot}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INTERVIEW_SLOTS.map((slot) => (
                      <SelectItem key={slot} value={slot}>
                        {slot}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={handleConfirmInterview}
                >
                  Confirm Slot
                </Button>
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-border/80 bg-muted/20 p-3 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <Checkbox
                  checked={ackSlippage}
                  onCheckedChange={(v) => setAckSlippage(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  I understand live A-Book orders route to external LPs and experience real market depth, spreads, and news-event slippage.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <Checkbox
                  checked={ackRiskLimits}
                  onCheckedChange={(v) => setAckRiskLimits(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  I accept the real-time 4% daily hard-loss kill-switch and carried-over buffer balance of{" "}
                  <strong className="font-mono">{formatUsd(myGrad.profitBufferCarryoverUsd)}</strong>.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <Checkbox
                  checked={ackLpMandate}
                  onCheckedChange={(v) => setAckLpMandate(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  I authorize retiring simulated login <span className="font-mono">{myGrad.simAccountId}</span> upon activation of{" "}
                  <span className="font-mono">{myGrad.liveSubAccountLogin}</span>.
                </span>
              </label>
            </div>

            {isLiveActive ? (
              <div className="space-y-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Live Capital Mandate Executed
                </div>
                <p className="text-muted-foreground">
                  Your live A-Book login <strong className="font-mono text-foreground">{myGrad.liveSubAccountLogin}</strong> is active on {myGrad.lpVenue}.
                </p>
                <Button size="sm" className="w-full" asChild>
                  <Link href="/web-terminal">
                    Launch Institutional Terminal <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <Button type="button" className="w-full" onClick={handleAcceptGraduation}>
                Accept Live Capital Graduation &amp; Activate A-Book
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
