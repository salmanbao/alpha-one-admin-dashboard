"use client";

/**
 * Onboarding Tour — Stitch conversion (view-id: `overview-onboarding-tour`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";

type StepStatus = "completed" | "in_progress" | "not_started" | "skipped";

interface OnboardingStep {
  id: number;
  shortLabel: string;
  title: string;
  description: string;
  status: StepStatus;
  videoIndex: number;
}

interface WalkthroughVideo {
  id: string;
  tag: string;
  title: string;
  speaker: string;
  initials: string;
  role: string;
  durationSec: number;
  durationLabel: string;
  level: string;
  accent: "primary" | "tertiary" | "secondary";
}

interface CheckpointItem {
  timeSec: number;
  timeLabel: string;
  title: string;
}

const INITIAL_STEPS: OnboardingStep[] = [
  {
    id: 1,
    shortLabel: "Account Setup",
    title: "1. Complete 2FA & Secure Your Operator Account",
    description:
      "Enroll in hardware-backed TOTP authentication, verify emergency recovery codes, and register active IP subnet.",
    status: "completed",
    videoIndex: 0,
  },
  {
    id: 2,
    shortLabel: "Tenant & Broker",
    title: "2. Provision Your First Prop Tenant & Broker Bridge",
    description:
      "Deploy a tenant sandbox enclave, map MT5 / DXTrade bridge adapters, and verify millisecond heartbeat ping.",
    status: "completed",
    videoIndex: 1,
  },
  {
    id: 3,
    shortLabel: "Risk Rules",
    title: "3. Configure Challenge Matrix & Risk Safeguards",
    description:
      "Establish 2-phase evaluation rules, max daily drawdown triggers, weekend position close policies, and copy-trading surveillance gates.",
    status: "completed",
    videoIndex: 0,
  },
  {
    id: 4,
    shortLabel: "Payouts Rail",
    title: "4. Test Payout Clearance & Dual-Custody Approval",
    description:
      "Simulate a mock challenge pass, review payout batch queue, and verify HSM cryptographic two-person authorization.",
    status: "in_progress",
    videoIndex: 2,
  },
  {
    id: 5,
    shortLabel: "Go-Live Audit",
    title: "5. Run Platform Health Diagnostics & Audit Log Test",
    description:
      "Validate real-time telemetry, test emergency kill-switch simulation in sandbox, and inspect SEC Rule 17a-4 WORM audit hash chain.",
    status: "not_started",
    videoIndex: 2,
  },
];

const WALKTHROUGHS: WalkthroughVideo[] = [
  {
    id: "vid-risk",
    tag: "Challenges · Risk Gates",
    title: "Architecting Prop-Firm Challenges & Dynamic Drawdown",
    speaker: "Marcus Vance",
    initials: "MV",
    role: "Principal Bridge Eng",
    durationSec: 402,
    durationLabel: "06:42",
    level: "Intermediate Architecture",
    accent: "primary",
  },
  {
    id: "vid-bridge",
    tag: "Broker Bridge · LD4 Equinix",
    title: "Connecting MT5 & DXTrade Gateway Bridges with Zero Drop",
    speaker: "Sarah Jenkins",
    initials: "SJ",
    role: "L3 Edge Architect",
    durationSec: 555,
    durationLabel: "09:15",
    level: "Infrastructure Setup",
    accent: "tertiary",
  },
  {
    id: "vid-payout",
    tag: "Payouts · SEC 17a-4",
    title: "Automated Payout Batches & WORM Audit Trail Sign-off",
    speaker: "Alex Thorne",
    initials: "AT",
    role: "HFT Risk Lead",
    durationSec: 330,
    durationLabel: "05:30",
    level: "Compliance & Treasury",
    accent: "secondary",
  },
];

const CHECKPOINTS: CheckpointItem[] = [
  { timeSec: 0, timeLabel: "00:00", title: "Challenge Rule Topology" },
  { timeSec: 84, timeLabel: "01:24", title: "HWM vs Balance Trailing Drawdown" },
  { timeSec: 165, timeLabel: "02:45", title: "Peak Equity Slippage Prevention" },
  { timeSec: 258, timeLabel: "04:18", title: "Phase 1 to Phase 2 Transition" },
  { timeSec: 350, timeLabel: "05:50", title: "WORM Audit Ledger Sign-Off" },
];

const TRANSCRIPT_LINES = [
  {
    timeSec: 150,
    timeLabel: "02:30",
    speaker: "Marcus Vance",
    text: "...when an automated bridge handles multiple MT5 sub-accounts, the core vulnerability is the latency window during peak volatility surges. If you rely solely on static balance checks at end-of-day, accounts can breach intraday without triggering margin stops.",
  },
  {
    timeSec: 165,
    timeLabel: "02:45",
    speaker: "Marcus Vance",
    text: "By enabling the dynamic Peak Equity Slippage Prevention filter, the broker feed calculates trailing drawdown per millisecond tick relative to the high-water baseline. Notice how the rule engine enforces a graceful freeze rather than an unhedged market order dump.",
  },
  {
    timeSec: 192,
    timeLabel: "03:12",
    speaker: "Marcus Vance",
    text: "...this state change is immediately written to the append-only ledger, rendering the evaluation fully compliant under SEC Rule 17a-4 and institutional audit guidelines.",
  },
];

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60)
    .toString()
    .padStart(2, "0");
  const s = (clamped % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function downloadTextBlob(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function OverviewOnboardingTourStitchPage() {
  const { navigate } = usePlatform();

  const [steps, setSteps] = React.useState<OnboardingStep[]>(INITIAL_STEPS);

  // Restart modal (`so0`)
  const [so0, setSo0] = React.useState(false);
  const [resetReason, setResetReason] = React.useState("retraining");
  const [ackChecked, setAckChecked] = React.useState(true);

  // Video walkthrough modal (`so1`)
  const [so1, setSo1] = React.useState(false);
  const [activeVideoIdx, setActiveVideoIdx] = React.useState(0);
  const [activeStepId, setActiveStepId] = React.useState(4);
  const [playing, setPlaying] = React.useState(true);
  const [currentSec, setCurrentSec] = React.useState(165);
  const [playbackSpeed, setPlaybackSpeed] = React.useState<"1.0x" | "1.25x" | "1.5x">("1.0x");
  const [captionsOn, setCaptionsOn] = React.useState(true);
  const [muted, setMuted] = React.useState(false);
  const [modalTab, setModalTab] = React.useState<"transcript" | "resources">("transcript");
  const [transcriptQuery, setTranscriptQuery] = React.useState("");

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const completedCount = React.useMemo(
    () => steps.filter((s) => s.status === "completed").length,
    [steps]
  );
  const progressPct = Math.round((completedCount / steps.length) * 100);
  const dashOffset = (125.6 * (1 - progressPct / 100)).toFixed(2);
  const currentActiveStep =
    steps.find((s) => s.status === "in_progress") ??
    steps.find((s) => s.status === "not_started") ??
    steps[steps.length - 1];

  const activeVideo = WALKTHROUGHS[activeVideoIdx] ?? WALKTHROUGHS[0];

  const filteredTranscript = React.useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return TRANSCRIPT_LINES;
    return TRANSCRIPT_LINES.filter(
      (l) => l.text.toLowerCase().includes(q) || l.speaker.toLowerCase().includes(q)
    );
  }, [transcriptQuery]);

  const openWalkthroughForStep = (step: OnboardingStep) => {
    setActiveStepId(step.id);
    setActiveVideoIdx(step.videoIndex);
    setCurrentSec(165);
    setPlaying(true);
    setSo1(true);
  };

  const openWalkthroughVideo = (idx: number) => {
    setActiveVideoIdx(idx);
    setActiveStepId(currentActiveStep.id);
    setCurrentSec(0);
    setPlaying(true);
    setSo1(true);
  };

  const handleCompleteStep = (stepId: number) => {
    setSteps((prev) => {
      const updated = prev.map((s) =>
        s.id === stepId ? { ...s, status: "completed" as const } : s
      );
      const hasActive = updated.some((s) => s.status === "in_progress");
      if (!hasActive) {
        const nextPending = updated.find((s) => s.status === "not_started");
        if (nextPending) {
          return updated.map((s) =>
            s.id === nextPending.id ? { ...s, status: "in_progress" as const } : s
          );
        }
      }
      return updated;
    });
    recordAudit({
      action: "onboarding.step_complete",
      entity: "OnboardingTrack",
      entityId: `step-${stepId}`,
      summary: `Completed onboarding milestone step ${stepId}`,
      module: "overview",
      severity: "info",
    });
    toast({
      title: `Step ${stepId} completed`,
      description: "Operator readiness progress updated in SEC 17a-4 ledger.",
    });
  };

  const handleSkipStep = (stepId: number) => {
    setSteps((prev) => {
      const updated = prev.map((s) =>
        s.id === stepId ? { ...s, status: "skipped" as const } : s
      );
      const nextPending = updated.find((s) => s.status === "not_started");
      if (nextPending) {
        return updated.map((s) =>
          s.id === nextPending.id ? { ...s, status: "in_progress" as const } : s
        );
      }
      return updated;
    });
    recordAudit({
      action: "onboarding.step_skip",
      entity: "OnboardingTrack",
      entityId: `step-${stepId}`,
      summary: `Skipped optional walkthrough step ${stepId}`,
      module: "overview",
      severity: "info",
    });
    toast({
      title: `Step ${stepId} skipped`,
      description: "You can return to this checklist milestone anytime.",
    });
  };

  const handleConfirmReset = () => {
    if (!ackChecked) return;
    setSteps((prev) =>
      prev.map((s, idx) => ({
        ...s,
        status: idx === 0 ? ("in_progress" as const) : ("not_started" as const),
      }))
    );
    recordAudit({
      action: "onboarding.track_reset",
      entity: "OnboardingTrack",
      entityId: "TRK-OB-94182",
      summary: `Reset operator onboarding progress (reason: ${resetReason})`,
      module: "overview",
      severity: "warning",
    });
    toast({
      title: "Onboarding track reset to 0%",
      description: "Sandbox checklist milestones reset cleanly; production enclaves untouched.",
    });
    setSo0(false);
  };

  const handlePayoutSimulation = () => {
    handleCompleteStep(4);
    navigate("payouts-pending");
  };

  const seekBy = (delta: number) => {
    setCurrentSec((prev) =>
      Math.max(0, Math.min(activeVideo.durationSec, prev + delta))
    );
  };

  const cycleSpeed = () => {
    setPlaybackSpeed((prev) =>
      prev === "1.0x" ? "1.25x" : prev === "1.25x" ? "1.5x" : "1.0x"
    );
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-on-surface-variant flex-wrap">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-primary transition-colors"
              >
                Platform Governance
              </button>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <button
                type="button"
                onClick={() => navigate("support")}
                className="hover:text-primary transition-colors"
              >
                Support &amp; Helpdesk
              </button>
              <PortalIcon name="chevron_right" className="text-[14px]" />
              <span className="text-on-surface">Getting Started</span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold tracking-wide self-start sm:self-auto shadow-sm">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span>OPERATOR ONBOARDING · Self-Paced Cohort · Level 1 Certified Track</span>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-2">
            <div className="space-y-2 max-w-3xl">
              <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-on-surface">
                Getting Started
              </h1>
              <p className="text-sm md:text-base text-on-surface-variant leading-relaxed">
                Step-by-step institutional enablement for new prop-admin operators. Master tenant provisioning, risk rule enforcement, trading bridge integration, and payout clearance.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-all shadow-sm"
                id="restart-btn"
                type="button"
                onClick={() => setSo0(true)}
              >
                <PortalIcon name="refresh" className="text-[18px]" />
                <span>Restart Onboarding</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-95 text-xs font-bold transition-all shadow-md"
                id="resume-tour-btn"
                type="button"
                onClick={() => openWalkthroughForStep(currentActiveStep)}
              >
                <span className="w-2 h-2 rounded-full bg-on-primary animate-ping"></span>
                <span>Resume Tour →</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-bold tracking-wider text-on-surface-variant uppercase">
                  Completion Progress
                </div>
                <div className="font-headline text-3xl font-bold text-on-surface">
                  {progressPct}%
                </div>
                <p className="text-xs text-muted-foreground font-medium">
                  {completedCount} of {steps.length} core modules certified
                </p>
              </div>
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 48 48">
                  <circle
                    className="text-surface-container-highest"
                    cx={24}
                    cy={24}
                    fill="none"
                    r={20}
                    stroke="currentColor"
                    strokeWidth={4}
                  ></circle>
                  <circle
                    className="text-primary transition-all duration-500"
                    cx={24}
                    cy={24}
                    fill="none"
                    r={20}
                    stroke="currentColor"
                    strokeDasharray="125.6"
                    strokeDashoffset={dashOffset}
                    strokeLinecap="round"
                    strokeWidth={4}
                  ></circle>
                </svg>
                <PortalIcon name="verified" className="absolute text-[20px] text-primary" />
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-bold tracking-wider text-on-surface-variant uppercase">
                  Steps Completed
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-headline text-3xl font-bold text-on-surface">
                    {completedCount} / {steps.length}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/15 text-primary">
                    {completedCount === steps.length ? "Certified" : "On Track"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground font-medium">
                  Est. {Math.max(0, (steps.length - completedCount) * 12)} min remaining
                </p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-primary shrink-0">
                <PortalIcon name="task_alt" className="text-[24px]" />
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-bold tracking-wider text-on-surface-variant uppercase">
                  Cohort Velocity
                </div>
                <div className="font-headline text-3xl font-bold text-on-surface">2 Days</div>
                <p className="text-xs text-muted-foreground font-medium">Started May 16, 2025 · Target: 5 days</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-tertiary-container/30 flex items-center justify-center text-tertiary shrink-0">
                <PortalIcon name="calendar_today" className="text-[24px]" />
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 rounded-2xl bg-surface-container-low shadow-sm space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-primary tracking-widest uppercase">
                    Operator Enablement Progress
                  </span>
                  <span className="text-on-surface-variant text-xs">•</span>
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Platform Operator Track
                  </span>
                </div>
                <div className="font-headline text-xl font-bold text-on-surface mt-1">
                  Foundation to Production Readiness
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-primary text-primary-foreground self-start md:self-auto">
                Phase 1: Foundations ({progressPct}%)
              </span>
            </div>
            <div className="relative w-full h-3 rounded-full bg-surface-container-highest overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-700 ease-out"
                style={{ width: `${progressPct}%` }}
              ></div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-2">
              {steps.map((s) => (
                <div key={s.id} className="flex items-start gap-3">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold shadow-sm ${
                      s.status === "completed"
                        ? "bg-primary text-primary-foreground"
                        : s.status === "in_progress"
                          ? "bg-tertiary text-on-tertiary"
                          : "bg-surface-container-highest text-muted-foreground"
                    }`}
                  >
                    {s.status === "completed" ? "✓" : s.id}
                  </div>
                  <div className="flex flex-col">
                    <span
                      className={`text-xs font-bold ${
                        s.status === "not_started" ? "text-muted-foreground" : "text-on-surface"
                      }`}
                    >
                      {s.shortLabel}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        s.status === "completed"
                          ? "text-primary"
                          : s.status === "in_progress"
                            ? "text-tertiary font-bold"
                            : "text-muted-foreground"
                      }`}
                    >
                      {s.status === "completed"
                        ? "Completed"
                        : s.status === "in_progress"
                          ? "In Progress"
                          : s.status === "skipped"
                            ? "Skipped"
                            : "Locked"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center justify-between pb-1">
                <h2 className="font-headline text-xl font-bold text-on-surface">
                  Onboarding Checklist
                </h2>
                <span className="text-xs font-semibold text-on-surface-variant">
                  Step {currentActiveStep.id} of {steps.length} active
                </span>
              </div>

              {steps.map((step) => {
                const isDone = step.status === "completed";
                const isActive = step.status === "in_progress";
                return (
                  <div
                    key={step.id}
                    className={`p-5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition ${
                      isActive
                        ? "bg-surface-container-high shadow-md"
                        : "bg-surface-container-low shadow-sm hover:bg-surface-container"
                    }`}
                  >
                    <div className="space-y-1 max-w-xl">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                            isDone
                              ? "bg-primary/20 text-primary"
                              : isActive
                                ? "bg-tertiary text-on-tertiary shadow-sm"
                                : "bg-surface-container-highest text-muted-foreground"
                          }`}
                        >
                          {isDone ? "✓" : step.id}
                        </span>
                        <h3 className="text-sm font-bold text-on-surface">{step.title}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isDone
                              ? "bg-primary/10 text-primary"
                              : isActive
                                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                : "bg-surface-container-highest text-muted-foreground"
                          }`}
                        >
                          {isDone
                            ? "Completed ✓"
                            : isActive
                              ? "In Progress"
                              : step.status === "skipped"
                                ? "Skipped"
                                : "Not Started"}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant ps-8 leading-relaxed">
                        {step.description}
                      </p>
                    </div>

                    {isDone ? (
                      <button
                        type="button"
                        onClick={() => openWalkthroughForStep(step)}
                        className="sm:self-center px-4 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold shrink-0 transition"
                      >
                        Completed ✓ · Rewatch
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 sm:self-center shrink-0 ps-8 sm:ps-0">
                        <button
                          type="button"
                          onClick={() => openWalkthroughForStep(step)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                            isActive
                              ? "bg-primary text-primary-foreground hover:opacity-90 shadow-sm"
                              : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface"
                          }`}
                        >
                          {isActive ? "Resume Step →" : "Start Step →"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSkipStep(step.id)}
                          className="px-3 py-2 rounded-xl hover:bg-surface-container text-muted-foreground text-xs font-semibold transition"
                        >
                          Skip
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div className="p-6 rounded-2xl bg-surface-container-high shadow-lg space-y-5 relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wider bg-tertiary text-on-tertiary uppercase shadow-sm">
                    Recommended Next Step
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <PortalIcon name="account_balance_wallet" className="text-[20px]" />
                  </div>
                </div>
                <div className="space-y-2">
                  <h3 className="font-headline text-lg font-bold text-on-surface leading-snug">
                    Verify Payout Approval &amp; Dual-Custody Rail
                  </h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Step {currentActiveStep.id} of {steps.length} is active. 1 mock payout batch (
                    <strong className="text-on-surface">$12,450.00 USD</strong>) is waiting in your sandbox queue to practice the dual-custody approval flow.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-container flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <PortalIcon name="schedule" className="text-[16px] text-primary" />
                    <span>Estimated: 8 mins</span>
                  </div>
                  <span>Module: Payouts &amp; Rails</span>
                </div>
                <div className="space-y-2.5 pt-1">
                  <button
                    className="w-full py-3 px-4 rounded-xl bg-primary text-primary-foreground hover:opacity-95 font-bold text-xs flex items-center justify-center gap-2 transition shadow-md"
                    type="button"
                    onClick={handlePayoutSimulation}
                  >
                    <span>Launch Payout Approval Simulation</span>
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                  <button
                    className="w-full py-2 text-center text-xs font-semibold text-muted-foreground hover:text-on-surface flex items-center justify-center gap-1 transition"
                    type="button"
                    onClick={() => {
                      downloadTextBlob(
                        "payout_compliance_sop.txt",
                        "TerraDesk Payout Compliance SOP (SEC Rule 17a-4 / FINRA 4511)\n1. Verify KYC AML clearance.\n2. Confirm daily drawdown and equity consistency thresholds.\n3. Execute dual-custody HSM signature prior to Wise/USDC release."
                      );
                      toast({
                        title: "Compliance SOP downloaded",
                        description: "Saved payout_compliance_sop.txt to your device.",
                      });
                    }}
                  >
                    <span>Read Payout Compliance SOP (.txt)</span>
                    <PortalIcon name="open_in_new" className="text-[14px]" />
                  </button>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-surface-container-highest flex items-center justify-center text-primary shrink-0">
                    <PortalIcon name="support_agent" className="text-[20px]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-on-surface">Need Live Desk Assistance?</h4>
                    <p className="text-[11px] text-muted-foreground">Institutional desk is online 24/5</p>
                  </div>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Stuck on an onboarding step? Marcus Vance (Onboarding Desk Lead) is available to co-pilot broker setup or clearance rules.
                </p>
                <div className="flex items-center gap-2 text-[11px] font-semibold text-primary">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span>Marcus Vance · Avg reply &lt;2 min</span>
                </div>
                <button
                  className="w-full py-2.5 px-4 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition"
                  type="button"
                  onClick={() => navigate("support-contact")}
                >
                  Open Onboarding Live Chat
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 rounded-2xl bg-surface-container-low shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface">
                  Video Walkthroughs &amp; Technical Deep-Dives
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Watch our senior platform architects guide you through key configuration workflows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("support-knowledge")}
                className="text-xs font-bold text-primary hover:underline flex items-center gap-1 self-start sm:self-auto"
              >
                <span>Browse Knowledge Base</span>
                <PortalIcon name="chevron_right" className="text-[16px]" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {WALKTHROUGHS.map((vid, idx) => (
                <div
                  key={vid.id}
                  className="rounded-xl bg-surface-container overflow-hidden shadow-sm flex flex-col group transition hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => openWalkthroughVideo(idx)}
                    className="relative h-44 w-full bg-[#1b201d] overflow-hidden text-start"
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-[#233227] via-[#1b201d] to-[#151816] p-4 flex flex-col justify-between">
                      <div className="flex items-center justify-between text-[10px] font-mono text-white/70">
                        <span>{vid.tag}</span>
                        <span className="text-[#8fc89f]">HD STREAM</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 opacity-60">
                        <div className="h-10 rounded bg-white/10" />
                        <div className="h-14 rounded bg-primary/40" />
                        <div className="h-8 rounded bg-white/10" />
                        <div className="h-12 rounded bg-tertiary/40" />
                      </div>
                    </div>
                    <div className="absolute inset-0 bg-inverse-surface/35 flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-surface-container-lowest/90 text-primary flex items-center justify-center shadow-lg group-hover:scale-110 transition">
                        <PortalIcon name="play_arrow" className="text-[24px]" fill />
                      </div>
                    </div>
                    <span className="absolute bottom-2 end-2 px-2 py-0.5 rounded bg-inverse-surface/80 text-inverse-on-surface text-[10px] font-bold">
                      {vid.durationLabel}
                    </span>
                  </button>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold tracking-wider text-primary uppercase">
                        {vid.tag}
                      </span>
                      <h3 className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors leading-snug">
                        {vid.title}
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        {vid.speaker} · {vid.role}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openWalkthroughVideo(idx)}
                      className="text-xs font-bold text-primary flex items-center gap-1 pt-1 hover:underline self-start"
                    >
                      <span>Watch Walkthrough</span>
                      <PortalIcon name="arrow_forward" className="text-[14px]" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 pb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between text-[11px] text-muted-foreground gap-3">
            <div className="flex items-center gap-2">
              <PortalIcon name="verified_user" className="text-[16px] text-primary" />
              <span>TerraDesk Operator Onboarding v4.2 · Track ID #TRK-OB-94182</span>
            </div>
            <div>SEC 17a-4 / FINRA 4511 Operator Readiness Ledger Verified · Node: LD4-ONBOARD-01</div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 bg-[#1e1a13]/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 transition-all duration-300"
          id="alert-modal-scrim"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo0(false);
          }}
        >
          <div className="relative w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.25)] p-6 sm:p-7 text-start overflow-hidden">
            <div className="absolute top-0 start-0 end-0 h-1.5 bg-gradient-to-r from-error via-tertiary to-error"></div>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-error-container/60 text-error flex items-center justify-center shrink-0 shadow-sm">
                <PortalIcon name="restart_alt" className="text-[26px]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-error">
                    Destructive Action
                  </span>
                  <span className="text-muted-foreground/60 text-xs">•</span>
                  <span className="text-xs text-on-surface-variant font-medium">
                    Checkpoint Rollback
                  </span>
                </div>
                <h3 className="font-headline font-bold text-xl text-on-surface leading-tight mt-0.5">
                  Restart Operator Onboarding?
                </h3>
                <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
                  Resetting your onboarding track will clear your current operator progress (
                  <strong className="text-on-surface font-semibold">
                    {progressPct}% completed across {completedCount} modules
                  </strong>
                  ). All completed checklist milestones will revert to incomplete.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-4 my-5 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <PortalIcon name="report_problem" className="text-[16px] text-error" />
                <span>System &amp; Telemetry Impacts</span>
              </div>
              <ul className="space-y-2.5 text-xs text-on-surface leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <PortalIcon name="remove_circle_outline" className="text-error text-[18px] shrink-0 mt-0.5" />
                  <span>
                    Completed checklist steps will be marked as{" "}
                    <span className="text-error font-semibold">Not Started</span>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <PortalIcon name="cancel" className="text-error text-[18px] shrink-0 mt-0.5" />
                  <span>
                    In-progress payout clearance simulation session{" "}
                    <span className="font-mono text-[11px] bg-surface-container px-1 py-0.5 rounded text-on-surface">
                      #SBX-8841-B
                    </span>{" "}
                    in sandbox will be immediately terminated.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 bg-primary/10 rounded-lg p-2.5 text-on-surface">
                  <PortalIcon name="shield" className="text-primary text-[18px] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[11px] text-on-surface font-semibold block mb-0.5">
                      Protected Boundaries:
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      Existing production configurations, live tenant enclaves, and SEC Rule 17a-4 audit logs will{" "}
                      <strong className="text-primary font-bold">NOT</strong> be affected.
                    </span>
                  </div>
                </li>
              </ul>
            </div>

            <div className="space-y-3.5 mb-6">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1" htmlFor="reset-reason">
                  Reason for Reset{" "}
                  <span className="text-on-surface-variant font-normal">(Audited Protocol Field)</span>
                </label>
                <select
                  className="w-full bg-surface-container px-3.5 py-2.5 rounded-xl text-xs text-on-surface font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                  id="reset-reason"
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                >
                  <option value="retraining">Re-training / New Desk Operator Orientation</option>
                  <option value="curriculum-update">Curriculum Version Re-sync (v4.2 Update)</option>
                  <option value="test-sandbox">Sandbox Re-initialization &amp; Clean Slate Testing</option>
                  <option value="audit-scrub">Institutional Compliance Re-audit</option>
                </select>
              </div>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container/60 hover:bg-surface-container transition-colors cursor-pointer select-none">
                <input
                  checked={ackChecked}
                  onChange={(e) => setAckChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-error accent-error cursor-pointer shrink-0"
                  type="checkbox"
                />
                <span className="text-xs text-on-surface-variant leading-snug">
                  I understand that my operator certification progress will be reset to{" "}
                  <strong className="text-on-surface font-semibold">0%</strong> and my cohort velocity tracker will restart immediately.
                </span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
              <button
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors text-xs font-semibold flex items-center justify-center gap-1.5"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[16px]" />
                <span>Cancel &amp; Keep Progress</span>
              </button>
              <button
                disabled={!ackChecked}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-error text-destructive-foreground hover:bg-[#a12b29] disabled:opacity-50 disabled:cursor-not-allowed transition-all text-xs font-semibold shadow-sm flex items-center justify-center gap-2"
                type="button"
                onClick={handleConfirmReset}
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                <span>Restart Onboarding &amp; Clear Progress</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 top-16 start-72 z-50 bg-[#1e2320]/65 backdrop-blur-md flex items-center justify-center p-4 lg:p-8 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo1(false);
          }}
        >
          <div className="relative w-full max-w-5xl bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(30,35,32,0.35)] overflow-hidden flex flex-col my-auto">
            <div className="px-8 pt-7 pb-5 bg-surface-container-lowest">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container text-tertiary text-[11px] font-bold tracking-wider uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                    Video Walkthrough · {activeVideo.tag}
                  </div>
                  <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                    {activeVideo.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-on-surface-variant">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center text-[11px] text-primary-foreground font-bold">
                        {activeVideo.initials}
                      </div>
                      <span className="font-semibold text-on-surface">{activeVideo.speaker}</span>
                      <span className="text-[11px] text-on-surface-variant/80">
                        ({activeVideo.role})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <PortalIcon name="schedule" className="text-[16px] text-primary" />
                      <span className="font-medium">{activeVideo.durationLabel} Duration</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <PortalIcon name="bar_chart" className="text-[16px] text-tertiary" />
                      <span className="font-medium">{activeVideo.level}</span>
                    </div>
                  </div>
                </div>
                <button
                  className="w-10 h-10 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>

            <div className="p-8 pt-2 space-y-6 overflow-y-auto max-h-[calc(85vh-14rem)]">
              <div className="relative w-full aspect-video rounded-xl bg-[#1b201d] overflow-hidden shadow-inner select-none">
                <div className="absolute inset-0 bg-gradient-to-br from-[#1f2c23] via-[#171c19] to-[#111412]" />
                <div className="absolute top-6 start-6 max-w-sm p-4 rounded-xl bg-surface-container-lowest/90 backdrop-blur-md shadow-lg space-y-2 pointer-events-none">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                      Live Buffer Stream
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-tertiary font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse"></span>
                      MT5 SINK ACTIVE
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-on-surface">
                    Peak Equity Slippage Interceptor
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-mono bg-surface-container-low px-2 py-1.5 rounded-lg">
                    <span>Trailing Delta: -$1,420.00</span>
                    <span className="text-primary font-bold">Lock: 4.85%</span>
                  </div>
                </div>

                {captionsOn && (
                  <div className="absolute bottom-16 start-1/2 -translate-x-1/2 max-w-xl px-4 py-2 rounded-lg bg-black/75 text-white text-xs text-center backdrop-blur-sm">
                    {playing
                      ? "CC: Rule engine enforces millisecond high-water mark trailing lock on equity surges."
                      : "CC: Playback paused — step-by-step risk verification ready."}
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#0e1210] via-[#0e1210]/85 to-transparent flex flex-col gap-2.5">
                  <input
                    aria-label="Seek video timeline"
                    type="range"
                    min={0}
                    max={activeVideo.durationSec}
                    value={currentSec}
                    onChange={(e) => setCurrentSec(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-white text-xs pt-1">
                    <div className="flex items-center gap-4">
                      <button
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors"
                        type="button"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        <PortalIcon name={playing ? "pause" : "play_arrow"} className="text-[20px]" fill />
                      </button>
                      <button
                        className="text-white/80 hover:text-white transition-colors"
                        type="button"
                        onClick={() => seekBy(-10)}
                      >
                        <PortalIcon name="replay_10" className="text-[18px]" />
                      </button>
                      <button
                        className="text-white/80 hover:text-white transition-colors"
                        type="button"
                        onClick={() => seekBy(10)}
                      >
                        <PortalIcon name="forward_10" className="text-[18px]" />
                      </button>
                      <div className="flex items-center gap-2 text-white/90 font-mono text-[11px] ms-1">
                        <span className="text-primary-fixed-dim font-bold">
                          {formatSeconds(currentSec)}
                        </span>
                        <span className="text-white/40">/</span>
                        <span className="text-white/70">{activeVideo.durationLabel}</span>
                      </div>
                      <button
                        className="text-white/80 hover:text-white"
                        type="button"
                        onClick={() => setMuted((m) => !m)}
                      >
                        <PortalIcon
                          name={muted ? "volume_off" : "volume_up"}
                          className="text-[18px]"
                        />
                      </button>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/15 text-white tracking-wider">
                        1080p HD
                      </span>
                      <button
                        className="text-xs font-semibold px-2 py-1 rounded hover:bg-white/10 transition-colors text-white/90"
                        type="button"
                        onClick={cycleSpeed}
                      >
                        {playbackSpeed}
                      </button>
                      <button
                        className={`transition-colors ${
                          captionsOn ? "text-primary-fixed-dim" : "text-white/60"
                        }`}
                        type="button"
                        onClick={() => setCaptionsOn((c) => !c)}
                      >
                        <PortalIcon name="closed_caption" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-wider text-on-surface-variant uppercase">
                    Key Topic Checkpoints
                  </span>
                  <span className="text-xs text-primary font-semibold">
                    {CHECKPOINTS.length} Index Nodes
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {CHECKPOINTS.map((cp) => {
                    const isCurrent = Math.abs(currentSec - cp.timeSec) < 35;
                    return (
                      <button
                        key={cp.timeLabel}
                        type="button"
                        onClick={() => setCurrentSec(cp.timeSec)}
                        className={`text-left p-2.5 rounded-xl transition-all flex flex-col justify-between h-20 ${
                          isCurrent
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "bg-surface-container hover:bg-surface-container-high"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              isCurrent ? "text-primary-foreground-container" : "text-on-surface-variant"
                            }`}
                          >
                            {cp.timeLabel}
                          </span>
                          {isCurrent && (
                            <span className="w-1.5 h-1.5 rounded-full bg-on-primary animate-pulse"></span>
                          )}
                        </div>
                        <span
                          className={`text-xs font-semibold line-clamp-2 leading-snug ${
                            isCurrent ? "text-primary-foreground font-bold" : "text-on-surface"
                          }`}
                        >
                          {cp.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 space-y-4">
                <div className="flex items-center gap-2">
                  <button
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                      modalTab === "transcript"
                        ? "bg-surface-container-high text-on-surface"
                        : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => setModalTab("transcript")}
                  >
                    <PortalIcon name="notes" className="text-[16px] text-primary" />
                    Transcript &amp; Notes
                  </button>
                  <button
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                      modalTab === "resources"
                        ? "bg-surface-container-high text-on-surface"
                        : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => setModalTab("resources")}
                  >
                    <PortalIcon name="folder_open" className="text-[16px]" />
                    Related Resources &amp; SOPs (3)
                  </button>
                </div>

                {modalTab === "transcript" ? (
                  <div className="p-5 rounded-xl bg-surface-container-low space-y-4">
                    <div className="relative flex items-center">
                      <PortalIcon name="search" className="absolute start-3 text-on-surface-variant text-[16px]" />
                      <input
                        className="w-full bg-surface-container-lowest ps-9 pe-4 py-2 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        placeholder="Search transcript terms (e.g., 'slippage', 'hard breach', 'liquidation')..."
                        type="text"
                        value={transcriptQuery}
                        onChange={(e) => setTranscriptQuery(e.target.value)}
                      />
                    </div>
                    <div className="space-y-3 font-body text-xs text-on-surface leading-relaxed max-h-48 overflow-y-auto pe-2">
                      {filteredTranscript.map((line) => (
                        <button
                          key={line.timeLabel}
                          type="button"
                          onClick={() => setCurrentSec(line.timeSec)}
                          className="w-full text-start p-3 rounded-lg bg-surface-container-lowest hover:bg-surface-container-highest/60 transition-colors flex gap-3"
                        >
                          <span className="font-mono text-[11px] font-bold text-primary shrink-0">
                            {line.timeLabel}
                          </span>
                          <p>
                            <strong className="font-semibold text-on-surface">{line.speaker}:</strong>{" "}
                            "{line.text}"
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-surface-container-low space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          downloadTextBlob(
                            "challenge_rules_v4.2.json",
                            JSON.stringify({ version: "4.2", maxDailyLossPct: 5, maxOverallLossPct: 10, profitTargetPct: 8 }, null, 2),
                            "application/json"
                          );
                          toast({ title: "Downloaded challenge_rules_v4.2.json" });
                        }}
                        className="p-3.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container-highest transition-colors flex items-center justify-between text-start group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-container">
                            <PortalIcon name="data_object" className="text-[18px]" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-on-surface group-hover:text-primary">
                              Challenge Matrix Template
                            </h4>
                            <span className="text-[10px] text-on-surface-variant font-mono">
                              challenge_rules_v4.2.json · 42 KB
                            </span>
                          </div>
                        </div>
                        <PortalIcon name="download" className="text-[18px] text-on-surface-variant group-hover:text-primary" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          downloadTextBlob(
                            "sop_audit_safeguards.txt",
                            "SEC 17a-4 WORM Audit Safeguard SOP\nAll breach, balance, and payout events require immutable actor+reason logging."
                          );
                          toast({ title: "Downloaded sop_audit_safeguards.txt" });
                        }}
                        className="p-3.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container-highest transition-colors flex items-center justify-between text-start group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                            <PortalIcon name="description" className="text-[18px]" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-on-surface group-hover:text-primary">
                              SEC 17a-4 Risk Sign-off SOP
                            </h4>
                            <span className="text-[10px] text-on-surface-variant font-mono">
                              sop_audit_safeguards.txt · 18 KB
                            </span>
                          </div>
                        </div>
                        <PortalIcon name="download" className="text-[18px] text-on-surface-variant group-hover:text-primary" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          downloadTextBlob(
                            "terradesk-verify-hwm.sh",
                            "#!/usr/bin/env bash\necho 'Verifying High-Water Mark drawdown lock on LD4 bridge... OK'\n"
                          );
                          toast({ title: "Downloaded terradesk-verify-hwm.sh" });
                        }}
                        className="p-3.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container-highest transition-colors flex items-center justify-between text-start group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container">
                            <PortalIcon name="terminal" className="text-[18px]" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-on-surface group-hover:text-primary">
                              CLI Verification Harness
                            </h4>
                            <span className="text-[10px] text-on-surface-variant font-mono">
                              terradesk-verify-hwm.sh · 12 KB
                            </span>
                          </div>
                        </div>
                        <PortalIcon name="download" className="text-[18px] text-on-surface-variant group-hover:text-primary" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-8 py-5 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                  <PortalIcon name="check_circle" className="text-[16px]" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Active Checklist Item
                  </div>
                  <div className="text-xs font-bold text-on-surface">
                    Step {activeStepId}: {steps.find((s) => s.id === activeStepId)?.shortLabel}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface transition-colors flex items-center gap-1.5 shadow-sm"
                  type="button"
                  onClick={() => {
                    downloadTextBlob(
                      `${activeVideo.id}-transcript.txt`,
                      TRANSCRIPT_LINES.map((l) => `[${l.timeLabel}] ${l.speaker}: ${l.text}`).join("\n\n")
                    );
                    toast({ title: "Transcript downloaded" });
                  }}
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  Download Transcript (.txt)
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-[#3d6749] text-primary-foreground text-xs font-bold transition-all shadow-md flex items-center gap-2 active:scale-95"
                  type="button"
                  onClick={() => {
                    handleCompleteStep(activeStepId);
                    setSo1(false);
                  }}
                >
                  <span>Mark Step Complete &amp; Advance</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
