"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileSignature,
  Flame,
  Lock,
  Rocket,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wallet,
} from "lucide-react";
import {
  computeDrawdownHeadroom,
  evaluatePhasePromotion,
  resolveScalingMilestone,
} from "@pfaas/platform-core/trader-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import {
  applyTraderDemoPersona,
  getActiveAccount,
  promoteEvaluationAccount,
  resetBreachedAccount,
  setActiveAccountId,
  useTraderStore,
  type AccountPhase,
  type TraderDemoPersona,
} from "@/lib/trader-store";
import { AccountPhaseBadge, PageHeader, formatUsd } from "@/components/trader/shared";

type PreviewStageOverride = "live" | "provisioning" | "locked";

const LIFECYCLE_STAGES = [
  { key: "provisioning", label: "Provisioning", sub: "Bridge & Login" },
  { key: "phase_1", label: "Phase 1", sub: "8% Target" },
  { key: "phase_2", label: "Phase 2", sub: "5% Verification" },
  { key: "kyc", label: "KYC & Contract", sub: "ID + Agreement" },
  { key: "funded", label: "Funded Live", sub: "Profit Split" },
  { key: "scaled", label: "Scaled Elite", sub: "Up to $400K" },
] as const;

function resolveStageIndex(phase: AccountPhase, scalingLevel: number, kycVerified: boolean): number {
  if (phase === "provisioning") return 0;
  if (phase === "phase_1" || phase === "competition") return 1;
  if (phase === "phase_2") return 2;
  if (phase === "funded") {
    if (!kycVerified) return 3;
    return scalingLevel > 0 ? 5 : 4;
  }
  return -1;
}

export function StateAdaptiveDashboardPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [previewOverride, setPreviewOverride] = useState<PreviewStageOverride>("live");

  const effectivePhase: AccountPhase =
    previewOverride === "provisioning"
      ? "provisioning"
      : previewOverride === "locked"
        ? "locked"
        : active.phase;
  const effectiveStatus =
    previewOverride === "provisioning"
      ? "provisioning"
      : previewOverride === "locked"
        ? "locked"
        : active.status;

  const openPositions = store.positions.filter((p) => p.accountId === active.id);
  const headroom = computeDrawdownHeadroom({
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    dailyStartEquity: active.dailyStartEquity,
    maxDailyLossPct: active.maxDailyLossPct,
    maxDrawdownPct: active.maxDrawdownPct,
    profitTargetPct: active.profitTargetPct,
    trailingDrawdown: active.trailingDrawdown,
    highWaterMarkEquity: active.highWaterMarkEquity,
  });

  const promotion = evaluatePhasePromotion({
    phase: effectivePhase,
    status: effectiveStatus,
    startingBalance: active.startingBalance,
    balance: active.balance,
    equity: active.equity,
    profitTargetPct: active.profitTargetPct,
    tradingDaysCompleted: active.tradingDaysCompleted,
    minTradingDays: active.minTradingDays,
    openPositionsCount: openPositions.length,
  });

  const baseCapitalUsd = active.baseCapitalUsd ?? active.startingBalance;
  const cumulativeReturnPct = Number(
    (
      ((active.equity - active.startingBalance + active.totalWithdrawnUsd) /
        baseCapitalUsd) *
      100
    ).toFixed(2),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd,
    cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
    completedPayouts: active.completedPayouts,
  });

  const linkedComp =
    store.competitions.find((c) => c.competitionAccountId === active.id) ??
    store.competitions.find((c) => c.joined && c.status === "live") ??
    store.competitions[0];

  const isKycVerified = store.kyc.status === "verified";
  const stageIdx = resolveStageIndex(effectivePhase, active.scalingLevel ?? 0, isKycVerified);
  const isExceptionBranch = effectiveStatus === "breached" || effectiveStatus === "locked";

  const handlePersona = (persona: TraderDemoPersona, label: string) => {
    setPreviewOverride("live");
    applyTraderDemoPersona(persona);
    toast({
      title: `Switched lifecycle persona → ${label}`,
      description: "Active account and workspace state updated.",
    });
  };

  const stateBanner =
    effectiveStatus === "breached"
      ? {
          icon: AlertTriangle,
          toneClass: "border-destructive/40 bg-destructive/5",
          iconClass: "text-destructive",
          title: "Breached Account Recovery Mode",
          desc: active.breachReason ?? "Drawdown limit exceeded. Review forensics, appeal, or reset.",
          ctaHref: "/account-breach",
          ctaLabel: "Open Breach Forensics",
        }
      : effectiveStatus === "locked"
        ? {
            icon: Lock,
            toneClass: "border-amber-500/40 bg-amber-500/[0.06]",
            iconClass: "text-amber-600 dark:text-amber-400",
            title: "Compliance Hold Active — Trading Paused",
            desc: "Complete KYC liveness verification, sign your funded agreement, or resolve risk review.",
            ctaHref: "/verification",
            ctaLabel: "Resolve Hold",
          }
        : effectivePhase === "provisioning"
          ? {
              icon: Clock3,
              toneClass: "border-sky-500/40 bg-sky-500/[0.06]",
              iconClass: "text-sky-600 dark:text-sky-400",
              title: "Broker Bridge Provisioning Pipeline",
              desc: `Allocating ${active.platform} credentials on ${active.server} and syncing risk limits.`,
              ctaHref: "/trading-credentials",
              ctaLabel: "Inspect Credentials",
            }
          : effectivePhase === "competition"
            ? {
                icon: Trophy,
                toneClass: "border-indigo-500/40 bg-indigo-500/[0.06]",
                iconClass: "text-indigo-600 dark:text-indigo-400",
                title: "Tournament Competition Mode",
                desc: `Currently ranked #${linkedComp?.myRank ?? "—"} in ${linkedComp?.title ?? "Monthly Championship"} (${linkedComp?.daysRemainingLabel ?? "Live"}).`,
                ctaHref: "/competitions",
                ctaLabel: "View Standings",
              }
            : effectivePhase === "funded"
              ? {
                  icon: CheckCircle2,
                  toneClass: "border-emerald-500/40 bg-emerald-500/[0.06]",
                  iconClass: "text-emerald-600 dark:text-emerald-400",
                  title: "Funded Capital Mode — Payouts & Scaling Active",
                  desc: `Earn ${active.profitSplitPct}% profit split and scale up to $400,000 firm allocation.`,
                  ctaHref: `/payout-request?account=${active.id}`,
                  ctaLabel: "Request Profit Split",
                }
              : {
                  icon: Rocket,
                  toneClass: "border-primary/30 bg-primary/5",
                  iconClass: "text-primary",
                  title: `Evaluation Progression Mode (${effectivePhase === "phase_2" ? "Phase 2" : "Phase 1"})`,
                  desc: `Target ${active.profitTargetPct}% return with strict ${active.maxDailyLossPct}% daily drawdown discipline.`,
                  ctaHref: "/objectives",
                  ctaLabel: "Inspect Objectives",
                };

  const Icon = stateBanner.icon;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lifecycle Hub & Stage Simulator"
        description="End-to-end prop account lifecycle tracker with stage-adaptive controls and interactive persona previews."
        badge={<AccountPhaseBadge phase={effectivePhase} />}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">Back to Account Overview</Link>
          </Button>
        }
      />

      {/* Demo Lifecycle State Simulator Bar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary" />
                Demo Lifecycle State Simulator
              </CardTitle>
              <CardDescription className="text-xs">
                Switch live trader personas or preview operational states without leaving this hub.
              </CardDescription>
            </div>
            {previewOverride !== "live" ? (
              <Badge variant="outline" className="text-xs">
                Previewing: {previewOverride.toUpperCase()}
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={previewOverride === "live" && active.phase === "phase_1" ? "default" : "outline"}
            onClick={() => handlePersona("phase1", "Phase 1 Evaluation")}
          >
            Phase 1 Eval
          </Button>
          <Button
            size="sm"
            variant={previewOverride === "live" && active.phase === "funded" ? "default" : "outline"}
            onClick={() => handlePersona("funded", "Funded Live")}
          >
            Funded Live
          </Button>
          <Button
            size="sm"
            variant={previewOverride === "live" && active.status === "breached" ? "default" : "outline"}
            onClick={() => handlePersona("breached", "Breached Recovery")}
          >
            Breached Account
          </Button>
          <Button
            size="sm"
            variant={previewOverride === "provisioning" ? "default" : "secondary"}
            onClick={() =>
              setPreviewOverride((prev) => (prev === "provisioning" ? "live" : "provisioning"))
            }
          >
            <Server className="mr-1.5 h-3.5 w-3.5" />
            Preview Provisioning
          </Button>
          <Button
            size="sm"
            variant={previewOverride === "locked" ? "default" : "secondary"}
            onClick={() =>
              setPreviewOverride((prev) => (prev === "locked" ? "live" : "locked"))
            }
          >
            <Lock className="mr-1.5 h-3.5 w-3.5" />
            Preview Locked Hold
          </Button>
          {previewOverride !== "live" ? (
            <Button size="sm" variant="ghost" onClick={() => setPreviewOverride("live")}>
              Exit Preview
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {/* Horizontal 6-Stage Stepper + Exception Branch */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Prop Firm Account Lifecycle Roadmap</CardTitle>
          <CardDescription className="text-xs">
            Progression from initial bridge provisioning to $400K Scaled Elite capital
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            {LIFECYCLE_STAGES.map((step, idx) => {
              const isCompleted = !isExceptionBranch && stageIdx > idx;
              const isCurrent = !isExceptionBranch && stageIdx === idx;
              return (
                <div
                  key={step.key}
                  className={`rounded-lg border p-3 transition-colors ${
                    isCurrent
                      ? "border-primary bg-primary/10"
                      : isCompleted
                        ? "border-emerald-500/40 bg-emerald-500/[0.05]"
                        : "border-border/70 bg-muted/20"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      0{idx + 1}
                    </span>
                    {isCompleted ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : isCurrent ? (
                      <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                        Current
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-foreground">{step.label}</div>
                  <div className="text-[11px] text-muted-foreground">{step.sub}</div>
                </div>
              );
            })}
          </div>

          {isExceptionBranch ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/[0.06] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-medium text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Exception Branch Active:{" "}
                {effectiveStatus === "breached"
                  ? "Breached (Drawdown / Rule Termination)"
                  : "Locked (Compliance / Verification Hold)"}
              </div>
              <span className="text-muted-foreground">
                Resolve exception to re-enter standard progression track.
              </span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Primary Stage Banner */}
      <Card className={stateBanner.toneClass}>
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Icon className={`mt-0.5 h-6 w-6 shrink-0 ${stateBanner.iconClass}`} />
            <div>
              <h2 className="text-base font-semibold text-foreground">{stateBanner.title}</h2>
              <p className="text-sm text-muted-foreground">{stateBanner.desc}</p>
            </div>
          </div>
          <Button asChild className="shrink-0">
            <Link href={stateBanner.ctaHref}>
              {stateBanner.ctaLabel}
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Stage-Adaptive Operational Panel */}
      {effectiveStatus === "breached" ? (
        <Card className="border-destructive/35">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-destructive">
              <Flame className="h-4 w-4" />
              Inline Breach Forensics &amp; Recovery Controls
            </CardTitle>
            <CardDescription>
              Immediate audit of the triggering violation and recovery actions for {active.id}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">Rule Violated</div>
                <div className="mt-0.5 font-semibold text-destructive">
                  {active.breachForensics?.ruleName ?? "Max Daily Loss Limit"}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">Threshold vs Actual</div>
                <div className="mt-0.5 font-mono font-semibold">
                  {active.breachForensics
                    ? `${active.breachForensics.thresholdLabel} → ${active.breachForensics.actualValueLabel}`
                    : `${active.maxDailyLossPct}% limit exceeded`}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">Triggering Ticket</div>
                <div className="mt-0.5 font-mono font-semibold">
                  {active.breachForensics?.causingTrade
                    ? `${active.breachForensics.causingTrade.ticketId} (${active.breachForensics.causingTrade.symbol})`
                    : "Automated Equity Guard"}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-muted-foreground">Breach Equity</div>
                <div className="mt-0.5 font-mono font-semibold text-destructive">
                  {formatUsd(active.breachForensics?.equityAtBreachUsd ?? active.equity)}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const reset = resetBreachedAccount(active.id);
                  if (reset) {
                    toast({
                      title: `Account ${reset.id} reset to Phase 1`,
                      description: `Fresh ${formatUsd(reset.startingBalance)} balance ready for trading.`,
                    });
                  }
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Account to Phase 1
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/outage-claim?accountId=${active.id}`}>
                  File Outage / Slippage Dispute
                </Link>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/account-breach">Full Incident Report →</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : effectiveStatus === "locked" ? (
        <Card className="border-amber-500/35">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-600" />
              Compliance Hold Resolution Checklist
            </CardTitle>
            <CardDescription>Complete all three items to restore live order routing</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3 text-xs">
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>1. KYC Identity &amp; Liveness</span>
                <Badge variant={isKycVerified ? "secondary" : "destructive"}>
                  {isKycVerified ? "Verified" : store.kyc.status}
                </Badge>
              </div>
              <p className="text-muted-foreground">
                Sumsub / Veriff government ID and proof of address review.
              </p>
              <Button variant="outline" size="sm" asChild className="w-full">
                <Link href="/verification">Open KYC Center</Link>
              </Button>
            </div>
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>2. Funded Trader Agreement</span>
                <Badge variant="outline">
                  {store.signedAgreementIds.length > 0 ? "Signed" : "Pending"}
                </Badge>
              </div>
              <p className="text-muted-foreground">
                Counter-signed independent contractor &amp; risk disclosure agreement.
              </p>
              <Button variant="outline" size="sm" asChild className="w-full">
                <Link href="/documents">Review &amp; Sign</Link>
              </Button>
            </div>
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>3. Risk Desk Clearance</span>
                <Badge variant="secondary">Review Queue</Badge>
              </div>
              <p className="text-muted-foreground">
                Book a quick 1-on-1 risk desk check or open a compliance support ticket.
              </p>
              <Button variant="outline" size="sm" asChild className="w-full">
                <Link href="/support">Contact Risk Desk</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : effectivePhase === "provisioning" ? (
        <Card className="border-sky-500/35">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Server className="h-4 w-4 text-sky-600" />
              Live Broker Bridge Provisioning Pipeline
            </CardTitle>
            <CardDescription>
              Automated provisioning on {active.platform} ({active.server})
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-4 text-xs">
            {[
              { step: "Order Confirmed", detail: `Plan ${active.programName}`, done: true },
              { step: "Bridge Liquidity Link", detail: `${active.server} LD4/NY4`, done: true },
              { step: "Risk Guardrails Armed", detail: `${active.maxDailyLossPct}% / ${active.maxDrawdownPct}%`, done: true },
              { step: "Credential Dispatch", detail: `Login #${active.loginId}`, done: false },
            ].map((item) => (
              <div key={item.step} className="rounded-lg border p-3 space-y-1">
                <div className="flex items-center justify-between font-semibold">
                  <span>{item.step}</span>
                  {item.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Clock3 className="h-3.5 w-3.5 text-sky-600" />
                  )}
                </div>
                <div className="text-muted-foreground">{item.detail}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : effectivePhase === "competition" ? (
        <Card className="border-indigo-500/35">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Trophy className="h-4 w-4 text-indigo-600" />
              Competition Standing &amp; Prize Cutoff
            </CardTitle>
            <CardDescription>{linkedComp?.title ?? "Monthly Prop Championship"}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Current Rank</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-indigo-700 dark:text-indigo-400">
                #{linkedComp?.myRank ?? "—"} / {linkedComp?.entrants ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Tournament Return</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                +{linkedComp?.myReturnPct ?? cumulativeReturnPct}%
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Prize Cutoff</div>
              <div className="mt-0.5 font-semibold">
                Top {linkedComp?.prizeSpotsPaid ?? 25} · {formatUsd(linkedComp?.prizePoolUsd ?? 0)} Pool
              </div>
            </div>
            <div className="flex items-center justify-end">
              <Button asChild size="sm" className="w-full sm:w-auto">
                <Link href="/competitions">Open Leaderboard</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : effectivePhase === "funded" ? (
        <Card className="border-emerald-500/35">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600" />
              Funded Payout Checklist &amp; Scaling Status
            </CardTitle>
            <CardDescription>
              Next eligible payout: {active.nextPayoutEligibleDate} · Current Split: {active.profitSplitPct}%
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-lg border p-3.5">
              <div className="font-semibold text-foreground">Payout Eligibility Gates</div>
              <div className="space-y-1.5">
                {[
                  {
                    label: "Positive withdrawable profit",
                    ok: active.balance > active.startingBalance,
                    detail: formatUsd(Math.max(0, active.balance - active.startingBalance)),
                  },
                  {
                    label: "Flat open positions",
                    ok: openPositions.length === 0,
                    detail: `${openPositions.length} open`,
                  },
                  {
                    label: "Minimum trading days",
                    ok: active.tradingDaysCompleted >= active.minTradingDays,
                    detail: `${active.tradingDaysCompleted}/${active.minTradingDays}d`,
                  },
                  {
                    label: "KYC verified",
                    ok: isKycVerified,
                    detail: store.kyc.status,
                  },
                ].map((gate) => (
                  <div key={gate.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      {gate.ok ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      {gate.label}
                    </span>
                    <span className="font-mono text-muted-foreground">{gate.detail}</span>
                  </div>
                ))}
              </div>
              <Button size="sm" asChild className="mt-2 w-full">
                <Link href={`/payout-request?account=${active.id}`}>Go to Payout Request</Link>
              </Button>
            </div>

            <div className="space-y-2 rounded-lg border p-3.5">
              <div className="flex items-center justify-between font-semibold text-foreground">
                <span>Scaling Milestone</span>
                <Badge variant="secondary">{scaling.currentTier.name}</Badge>
              </div>
              <p className="text-muted-foreground">
                {scaling.nextTier
                  ? `Next tier ${scaling.nextTier.name} unlocks ${formatUsd(scaling.nextCapitalUsd ?? 0)} at ${scaling.nextTier.profitSplitPct}% split (${scaling.returnGapPct}% profit & ${scaling.payoutsGap} payouts remaining).`
                  : "Maximum Prime Elite scaling tier reached."}
              </p>
              <Progress
                value={Math.min(100, Math.max(0, Math.round((cumulativeReturnPct / 10) * 100)))}
                className="h-2"
              />
              <Button variant="outline" size="sm" asChild className="mt-2 w-full">
                <Link href="/scaling-tracker">Open Scaling Tracker</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileSignature className="h-4 w-4 text-primary" />
              Evaluation Progress &amp; Promotion Engine
            </CardTitle>
            <CardDescription>{promotion.reason}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Profit Target ({active.profitTargetPct}%)</span>
                  <span className="font-mono font-semibold">{headroom.profitProgressPct}%</span>
                </div>
                <Progress value={headroom.profitProgressPct} className="h-2" />
              </div>
              <div className="rounded-lg border p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Trading Days</span>
                  <span className="font-mono font-semibold">
                    {active.tradingDaysCompleted}/{active.minTradingDays}
                  </span>
                </div>
                <Progress
                  value={Math.min(
                    100,
                    Math.round((active.tradingDaysCompleted / Math.max(1, active.minTradingDays)) * 100),
                  )}
                  className="h-2"
                />
              </div>
              <div className="rounded-lg border p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Daily Loss Used</span>
                  <span className="font-mono font-semibold">{headroom.dailyUsedPct}%</span>
                </div>
                <Progress value={headroom.dailyUsedPct} className="h-2" />
              </div>
            </div>
            {promotion.eligible ? (
              <Button
                size="sm"
                onClick={() => {
                  const res = promoteEvaluationAccount(active.id);
                  if (res.ok) {
                    toast({ title: `Promoted ${active.id} → ${res.nextPhase}!` });
                    router.push("/evaluation-passed");
                  }
                }}
              >
                Promote Account Now
              </Button>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Account Portfolio Switcher */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">All Trader Accounts</h3>
        <div className="grid gap-4 md:grid-cols-2">
          {store.accounts.map((acc) => (
            <Card key={acc.id} className={acc.id === active.id ? "ring-2 ring-primary" : ""}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base">{acc.label}</CardTitle>
                  <CardDescription className="font-mono text-xs">
                    {acc.id} · {acc.platform} · Login #{acc.loginId}
                  </CardDescription>
                </div>
                <AccountPhaseBadge phase={acc.phase} />
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-muted-foreground">Current Equity</div>
                  <div className="font-serif text-xl font-semibold tabular-nums">
                    {formatUsd(acc.equity)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPreviewOverride("live");
                      setActiveAccountId(acc.id);
                    }}
                  >
                    {acc.id === active.id ? "Selected" : "Switch"}
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/account-detail?id=${acc.id}`}>Details</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
