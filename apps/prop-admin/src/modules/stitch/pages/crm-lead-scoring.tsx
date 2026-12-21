"use client";

/**
 * Lead Scoring Configuration — Stitch conversion (view-id: `crm-lead-scoring`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type FactorCat = "profile" | "value" | "engagement" | "source";

interface ScoringFactor {
  id: string;
  name: string;
  desc: string;
  cat: FactorCat;
  badgeLabel: string;
  badgeClass: string;
  currentWeight: number;
  newWeight: number;
  isPenalty?: boolean;
  isDecay?: boolean;
}

interface SimContact {
  id: string;
  initials: string;
  name: string;
  subtitle: string;
  matchedFactorIds: string[];
  extraPts: number;
  extraLabel: string;
  targetAction: string;
}

const INITIAL_FACTORS: ScoringFactor[] = [
  {
    id: "f1",
    name: "Passed Phase 1 & 2 in <14 Days",
    desc: "Rapid evaluation clearance showing disciplined scalping",
    cat: "profile",
    badgeLabel: "Profile",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    currentWeight: 30,
    newWeight: 30,
  },
  {
    id: "f2",
    name: "Target Account Size ≥ $100k",
    desc: "High institutional capital allocation request",
    cat: "value",
    badgeLabel: "Value",
    badgeClass: "bg-primary-container/40 text-primary-foreground-fixed-variant",
    currentWeight: 20,
    newWeight: 20,
  },
  {
    id: "f3",
    name: "Completed KYC Tier 2 (Identity & PoA)",
    desc: "SumSub automated verification cleared without manual review",
    cat: "profile",
    badgeLabel: "Profile",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed-variant",
    currentWeight: 15,
    newWeight: 15,
  },
  {
    id: "f4",
    name: "Opened ≥3 Marketing Emails (Last 14d)",
    desc: "High marketing campaign engagement signal",
    cat: "engagement",
    badgeLabel: "Engagement",
    badgeClass: "bg-secondary-fixed text-on-secondary-container",
    currentWeight: 10,
    newWeight: 12,
  },
  {
    id: "f5",
    name: "Attribution: High-Intent Direct / Ref",
    desc: "Organic prop desk trader referral or search route",
    cat: "source",
    badgeLabel: "Source",
    badgeClass: "bg-tertiary-fixed text-on-tertiary-container",
    currentWeight: 10,
    newWeight: 10,
  },
  {
    id: "f6",
    name: "Logged into Trading Portal Today",
    desc: "Active daily trading desk telemetric ping",
    cat: "engagement",
    badgeLabel: "Engagement",
    badgeClass: "bg-secondary-fixed text-on-secondary-container",
    currentWeight: 5,
    newWeight: 5,
  },
  {
    id: "f7",
    name: "Prior Account Breach or Rule Violation",
    desc: "Drawdown violation or daily max loss hit in past 90 days",
    cat: "profile",
    badgeLabel: "Penalty",
    badgeClass: "bg-error-container text-destructive-foreground-container",
    currentWeight: -25,
    newWeight: -25,
    isPenalty: true,
  },
  {
    id: "f8",
    name: "Unresponsive Inbound Lead (>30 Days)",
    desc: "Stale contact with zero platform logins or terminal activity",
    cat: "engagement",
    badgeLabel: "Decay",
    badgeClass: "bg-surface-container-high text-muted-foreground",
    currentWeight: -15,
    newWeight: -15,
    isDecay: true,
  },
];

const SIM_CONTACTS: SimContact[] = [
  {
    id: "c1",
    initials: "EA",
    name: "Elena Althaus",
    subtitle: "elena.a@scalper.ch · $100k Scalper Surge",
    matchedFactorIds: ["f1", "f2", "f3", "f4", "f5", "f6"],
    extraPts: 2,
    extraLabel: "2 Active Desk Consultation Calls",
    targetAction: "Advance to Funded Customer (Immediate FIX API Allocation)",
  },
  {
    id: "c2",
    initials: "LW",
    name: "Lukas Weber",
    subtitle: "lukas@quantdesk.de · $200k Institutional Evaluation",
    matchedFactorIds: ["f2", "f3", "f4", "f5", "f6"],
    extraPts: 4,
    extraLabel: "API Bridge Latency Test Verified",
    targetAction: "Assign to Nurture Desk + Dispatch Phase 2 Challenge Voucher",
  },
  {
    id: "c3",
    initials: "MR",
    name: "Matteo Rossi",
    subtitle: "m.rossi@milantrade.it · $50k Rapid Verification",
    matchedFactorIds: ["f3", "f4", "f7"],
    extraPts: 15,
    extraLabel: "Base Profile Verification Signals",
    targetAction: "Route to Risk Watchlist / Re-engagement Drip Sequence",
  },
  {
    id: "c4",
    initials: "SL",
    name: "Sophia Lindqvist",
    subtitle: "sophia@nordicscalp.se · $200k Scaling Tier",
    matchedFactorIds: ["f1", "f2", "f3", "f5", "f6"],
    extraPts: 5,
    extraLabel: "Zero Breach Consistency Streak",
    targetAction: "Fast-Track to Institutional Scale Account Review",
  },
];

export function CrmLeadScoringStitchPage() {
  const { navigate } = usePlatform();
  const [so1, setSo1] = React.useState(false);
  const [so2, setSo2] = React.useState(false);

  const [factors, setFactors] = React.useState<ScoringFactor[]>(INITIAL_FACTORS);
  const [activeCat, setActiveCat] = React.useState<"all" | FactorCat>("all");
  const [hotThreshold, setHotThreshold] = React.useState(80);
  const [warmThreshold, setWarmThreshold] = React.useState(50);
  const [hotRouteTarget, setHotRouteTarget] = React.useState("Senior Desk Reps (David Kim, Marcus Vance)");
  const [coldAction, setColdAction] = React.useState("Watchlist / Stale Inactive");
  const [selectedContactId, setSelectedContactId] = React.useState("c1");
  const [recalculatedLabel, setRecalculatedLabel] = React.useState("Today 14:02 UTC");
  const [broadcastTelemetry, setBroadcastTelemetry] = React.useState(true);

  const [customName, setCustomName] = React.useState("");
  const [customDirection, setCustomDirection] = React.useState<"add" | "deduct">("add");
  const [customWeight, setCustomWeight] = React.useState("12");
  const [customAppliesTo, setCustomAppliesTo] = React.useState("All challenge types");
  const [customExpression, setCustomExpression] = React.useState("");

  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(so2, () => setSo2(false));

  const visibleFactors = React.useMemo(() => {
    if (activeCat === "all") return factors;
    return factors.filter((f) => f.cat === activeCat);
  }, [factors, activeCat]);

  const modifiedFactors = React.useMemo(
    () => factors.filter((f) => f.newWeight !== f.currentWeight),
    [factors]
  );

  const netShift = modifiedFactors.reduce((acc, f) => acc + (f.newWeight - f.currentWeight), 0);
  const avgLeadScore = Math.max(10, Math.min(99, 68.4 + netShift * 0.45)).toFixed(1);
  const hotPoolCount = Math.max(50, Math.round(342 + netShift * 7 - (hotThreshold - 80) * 6));
  const coldPoolCount = Math.max(40, Math.round(302 - netShift * 3 + (warmThreshold - 50) * 4));
  const warmPoolCount = Math.max(100, 1428 - hotPoolCount - coldPoolCount);

  const activeContact = SIM_CONTACTS.find((c) => c.id === selectedContactId) ?? SIM_CONTACTS[0];

  const { baseSimScore, newSimScore } = React.useMemo(() => {
    const matchedSet = new Set(activeContact.matchedFactorIds);
    let base = activeContact.extraPts;
    let next = activeContact.extraPts;
    for (const f of factors) {
      if (matchedSet.has(f.id) || (f.id.startsWith("custom-") && f.newWeight > 0)) {
        base += f.currentWeight;
        next += f.newWeight;
      }
    }
    return {
      baseSimScore: Math.max(0, Math.min(100, base)),
      newSimScore: Math.max(0, Math.min(100, next)),
    };
  }, [activeContact, factors]);

  const simDelta = newSimScore - baseSimScore;
  const simTier = newSimScore >= hotThreshold ? "HOT" : newSimScore >= warmThreshold ? "WARM" : "COLD";

  const catCounts = {
    all: factors.length,
    value: factors.filter((f) => f.cat === "value").length,
    engagement: factors.filter((f) => f.cat === "engagement").length,
    source: factors.filter((f) => f.cat === "source").length,
    profile: factors.filter((f) => f.cat === "profile").length,
  };

  const updateFactorWeight = (id: string, nextVal: number) => {
    const clamped = Math.max(-50, Math.min(50, Math.round(nextVal)));
    setFactors((prev) => prev.map((f) => (f.id === id ? { ...f, newWeight: clamped } : f)));
  };

  const handleResetDefaults = () => {
    setFactors(INITIAL_FACTORS);
    setHotThreshold(80);
    setWarmThreshold(50);
    setHotRouteTarget("Senior Desk Reps (David Kim, Marcus Vance)");
    setColdAction("Watchlist / Stale Inactive");
    setActiveCat("all");
    recordAudit({
      action: "crm.lead_scoring.reset",
      entity: "LeadScoringModel",
      summary: "Reset deterministic lead scoring factor weights and thresholds to defaults.",
    });
    toast({
      title: "Weights Restored to Baseline",
      description: "Reverted all scoring weights and qualification thresholds to v2.4 defaults.",
    });
  };

  const handleConfirmRecalculate = () => {
    setFactors((prev) => prev.map((f) => ({ ...f, currentWeight: f.newWeight })));
    setRecalculatedLabel("Just now (UTC)");
    recordAudit({
      action: "crm.lead_scoring.deploy",
      entity: "LeadScoringModel",
      entityId: "CFG-PROP-2025",
      summary: `Deployed ${modifiedFactors.length} weight adjustment(s) and recalculated 1,428 CRM contacts (telemetry=${broadcastTelemetry}).`,
    });
    toast({
      title: "Scoring Model Deployed",
      description: `Recalculated 1,428 CRM contacts across ${factors.length} active factors.`,
    });
    setSo1(false);
  };

  const handleCreateCustomFactor = (andRecalculate: boolean) => {
    const name = customName.trim();
    const num = Math.round(Number(customWeight));
    if (!name || Number.isNaN(num) || num <= 0) {
      toast({
        title: "Invalid Factor Specification",
        description: "Enter a non-empty factor name and positive weight value.",
        variant: "destructive",
      });
      return;
    }
    const signed = customDirection === "deduct" ? -Math.min(50, num) : Math.min(50, num);
    const created: ScoringFactor = {
      id: `custom-${Date.now()}`,
      name,
      desc: customExpression.trim() || `Applies to: ${customAppliesTo}`,
      cat: customDirection === "deduct" ? "profile" : "engagement",
      badgeLabel: customDirection === "deduct" ? "Penalty" : "Custom",
      badgeClass:
        customDirection === "deduct"
          ? "bg-error-container text-destructive-foreground-container"
          : "bg-primary-fixed text-primary-foreground-fixed-variant",
      currentWeight: 0,
      newWeight: signed,
      isPenalty: customDirection === "deduct",
    };
    setFactors((prev) => [...prev, created]);
    recordAudit({
      action: "crm.lead_scoring.add_factor",
      entity: "ScoringFactor",
      entityId: created.id,
      summary: `Added custom scoring factor "${name}" (${signed > 0 ? `+${signed}` : signed} pts).`,
    });
    setCustomName("");
    setCustomWeight("12");
    setCustomExpression("");
    setSo2(false);
    if (andRecalculate) {
      setSo1(true);
    } else {
      toast({
        title: "Custom Factor Staged",
        description: `"${name}" (${signed > 0 ? `+${signed}` : signed} pts) added as draft weight.`,
      });
    }
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-low px-8 py-3.5 shadow-sm">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-label">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="text-muted-foreground uppercase tracking-widest font-semibold hover:text-on-surface"
              >
                Operations &amp; Traders
              </button>
              <span className="text-muted-foreground/60 font-mono">/</span>
              <button
                type="button"
                onClick={() => navigate("crm")}
                className="text-muted-foreground uppercase tracking-widest font-semibold hover:text-on-surface"
              >
                CRM
              </button>
              <span className="text-muted-foreground/60 font-mono">/</span>
              <span className="text-primary font-bold uppercase tracking-widest">Lead Scoring</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-highest/70 text-on-surface text-[11px] font-label">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <span className="font-bold tracking-tight">SCORING ENGINE:</span>
                <span className="text-muted-foreground font-medium">Deterministic Model v2.4 (Active)</span>
              </div>
              <div className="hidden lg:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container text-muted-foreground text-[11px] font-mono">
                <PortalIcon name="sync" className="text-[14px] text-primary" />
                <span>ClickHouse Sync · 12ms · SEC 17a-4 Compliant</span>
              </div>
              <div className="text-[11px] text-muted-foreground font-label">
                Recalculated: <span className="font-semibold text-on-surface">{recalculatedLabel}</span> (by Marcus Vance)
              </div>
            </div>
          </div>
        </div>

        <div className="w-full px-8 py-8">
          <div className="max-w-7xl mx-auto flex flex-col gap-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shadow-sm flex-shrink-0">
                  <PortalIcon name="military_tech" className="text-[28px]" fill />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                      Lead Scoring Configuration
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-label font-bold tracking-widest uppercase bg-surface-container-high text-tertiary">
                      Deterministic Weights
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-primary-fixed/60 text-primary font-bold">
                      CFG-PROP-2025
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground font-body mt-1 max-w-2xl leading-relaxed">
                    Tune deterministic lead-scoring factors, adjust qualification thresholds, and simulate score recalculations against live prop trader profiles in real-time.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 self-start lg:self-center">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors text-xs font-label font-bold flex items-center gap-2 shadow-sm"
                  id="reset-btn"
                  type="button"
                  onClick={handleResetDefaults}
                >
                  <PortalIcon name="restart_alt" className="text-[16px]" />
                  <span>Reset to Defaults</span>
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-all text-xs font-label font-bold flex items-center gap-2.5 shadow-md hover:shadow-lg"
                  id="save-weights-btn"
                  type="button"
                  onClick={() => setSo1(true)}
                >
                  <PortalIcon name="check_circle" className="text-[16px]" />
                  <span>Save Weights</span>
                  <span className="px-1.5 py-0.5 rounded bg-on-primary/20 text-[10px] font-mono uppercase tracking-wider font-semibold">
                    crm.update
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-label font-semibold text-muted-foreground uppercase tracking-wider">Average Lead Score</span>
                  <PortalIcon name="analytics" className="text-primary text-[20px]" />
                </div>
                <div className="my-3 flex items-baseline gap-3">
                  <span className="text-3xl font-headline font-bold text-on-surface" id="kpi-avg-score">
                    {avgLeadScore}
                  </span>
                  <span className="text-xs font-mono font-semibold text-muted-foreground">/ 100</span>
                  <span className="inline-flex items-center text-xs font-semibold text-primary font-mono ms-auto">
                    <PortalIcon name="trending_up" className="text-[14px]" />
                    +4.2 MoM
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Across 1,428 active contacts</span>
                  <svg className="w-16 h-4 text-primary" fill="none" viewBox="0 0 64 16">
                    <path d="M0 12 L12 10 L24 13 L36 7 L48 9 L64 3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}></path>
                  </svg>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-label font-semibold text-muted-foreground uppercase tracking-wider">
                    Hot Contacts (≥{hotThreshold})
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-label font-bold uppercase tracking-wider bg-tertiary-fixed text-on-tertiary-container flex items-center gap-1">
                    <PortalIcon name="local_fire_department" className="text-[12px]" fill />
                    High Priority
                  </span>
                </div>
                <div className="my-3 flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">{hotPoolCount}</span>
                  <span className="text-xs text-muted-foreground font-mono">traders</span>
                  <span className="text-xs font-semibold text-tertiary ms-auto font-mono">
                    {((hotPoolCount / 1428) * 100).toFixed(1)}% of pool
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                  <span>Auto-routed to {hotRouteTarget.split(" (")[0]}</span>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-label font-semibold text-muted-foreground uppercase tracking-wider">
                    Warm Contacts ({warmThreshold}–{Math.max(warmThreshold, hotThreshold - 1)})
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-label font-bold uppercase tracking-wider bg-secondary-fixed text-on-secondary-fixed-variant">
                    Nurture Queue
                  </span>
                </div>
                <div className="my-3 flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">{warmPoolCount}</span>
                  <span className="text-xs text-muted-foreground font-mono">traders</span>
                  <span className="text-xs font-semibold text-muted-foreground ms-auto font-mono">
                    {((warmPoolCount / 1428) * 100).toFixed(1)}% of pool
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-container"></span>
                  <span>Educational drip sequence active</span>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-label font-semibold text-muted-foreground uppercase tracking-wider">
                    Cold Contacts (&lt;{warmThreshold})
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-label font-bold uppercase tracking-wider bg-surface-container-high text-muted-foreground">
                    Review
                  </span>
                </div>
                <div className="my-3 flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">{coldPoolCount}</span>
                  <span className="text-xs text-muted-foreground font-mono">traders</span>
                  <span className="text-xs font-semibold text-muted-foreground ms-auto font-mono">
                    {((coldPoolCount / 1428) * 100).toFixed(1)}% of pool
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-surface-dim"></span>
                  <span>Action: {coldAction}</span>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-headline font-bold text-on-surface">Score Distribution (1,428 CRM Contacts)</h2>
                  <p className="text-xs text-muted-foreground font-body mt-0.5">
                    Normalized distribution across 5 evaluation cohorts with desk conversion benchmarks
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-label">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-surface-container-highest"></span>
                    <span className="text-muted-foreground">Cold (&lt;30)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary-fixed"></span>
                    <span className="text-muted-foreground">Minimal (30–49)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-tertiary-fixed-dim"></span>
                    <span className="text-muted-foreground">Moderate (50–69)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary-container"></span>
                    <span className="text-muted-foreground">High (70–84)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary"></span>
                    <span className="text-muted-foreground font-bold">Elite (85–100)</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2">
                {[
                  { range: "0–29 pts", pct: "8.0%", barH: "23%", barCls: "bg-surface-container-highest", cnt: "114 contacts", conv: "1.2% Funded Conv", bold: false },
                  { range: "30–49 pts", pct: "13.2%", barH: "38%", barCls: "bg-primary-fixed", cnt: "188 contacts", conv: "4.8% Funded Conv", bold: false },
                  { range: "50–69 pts", pct: "32.4%", barH: "93%", barCls: "bg-tertiary-fixed-dim", cnt: "462 contacts", conv: "14.6% Funded Conv", bold: false },
                  { range: "70–84 pts", pct: "34.7%", barH: "100%", barCls: "bg-primary-container", cnt: "496 contacts", conv: "38.2% Funded Conv", bold: false },
                  { range: "85–100 pts", pct: "11.7%", barH: "34%", barCls: "bg-primary", cnt: "168 contacts", conv: "68.5% Funded Conv", bold: true },
                ].map((b) => (
                  <div key={b.range} className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-on-surface-variant">{b.range}</span>
                      <span className="text-[10px] font-mono text-muted-foreground">{b.pct}</span>
                    </div>
                    <div className="h-24 w-full bg-surface-container rounded-lg relative flex items-end p-1">
                      <div className={`w-full ${b.barCls} rounded transition-all duration-300`} style={{ height: b.barH }}></div>
                    </div>
                    <div className="flex flex-col text-[11px]">
                      <span className="font-semibold text-on-surface">{b.cnt}</span>
                      <span className={b.bold ? "text-primary font-bold text-[10px]" : "text-muted-foreground text-[10px]"}>{b.conv}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-xl bg-secondary-fixed/50 flex items-start gap-3 text-xs text-on-secondary-container">
                <PortalIcon name="tips_and_updates" className="text-[18px] text-tertiary flex-shrink-0 mt-0.5" />
                <span className="font-body leading-relaxed">
                  <strong className="font-bold">Prop Desk Insight:</strong> Increasing{" "}
                  <span className="font-mono font-semibold">&quot;Passed Phase 1 &amp; 2 in &lt;14 Days&quot;</span> factor weight by +5 pts shifts 48 institutional scalpers into the Hot cohort with a 64%+ fund clearance probability over a 30-day window.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 flex flex-col gap-6">
                <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-5">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-headline font-bold text-on-surface">Scoring Weights</h2>
                      <span className="text-xs font-mono text-muted-foreground">
                        {modifiedFactors.length > 0
                          ? `${modifiedFactors.length} Staged Adjustment${modifiedFactors.length === 1 ? "" : "s"}`
                          : "v2.4 Active Factor Set"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground font-body leading-relaxed">
                      Adjust deterministic weights assigned to trading achievements, platform telemetry, attribution paths, and KYC verification milestones. Negative values penalize drawdown breaches.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-label">
                    {(
                      [
                        { id: "all", label: `All Categories (${catCounts.all})` },
                        { id: "value", label: `Value & Size (${catCounts.value})` },
                        { id: "engagement", label: `Engagement (${catCounts.engagement})` },
                        { id: "source", label: `Source (${catCounts.source})` },
                        { id: "profile", label: `Profile & KYC (${catCounts.profile})` },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => setActiveCat(btn.id)}
                        className={`filter-btn px-3 py-1.5 rounded-lg transition-all ${
                          activeCat === btn.id
                            ? "bg-primary text-primary-foreground font-bold"
                            : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs font-body">
                      <thead>
                        <tr className="bg-surface-container-low text-muted-foreground font-label uppercase tracking-wider text-[11px]">
                          <th className="py-3 px-4 rounded-s-lg font-bold">Scoring Factor</th>
                          <th className="py-3 px-3 font-bold">Category</th>
                          <th className="py-3 px-3 text-center font-bold">Current</th>
                          <th className="py-3 px-4 rounded-e-lg text-end font-bold">New Weight</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-transparent" id="weights-table-body">
                        {visibleFactors.map((f) => {
                          const edited = f.newWeight !== f.currentWeight;
                          const isNeg = f.newWeight < 0;
                          return (
                            <tr
                              key={f.id}
                              className={`factor-row hover:bg-surface-container-low/60 transition-colors ${
                                edited ? "bg-secondary-fixed/30" : ""
                              }`}
                            >
                              <td className="py-3.5 px-4">
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`font-bold text-xs flex items-center gap-1.5 ${
                                        f.isPenalty ? "text-error" : "text-on-surface"
                                      }`}
                                    >
                                      {f.isPenalty && <PortalIcon name="gavel" className="text-[15px]" />}
                                      {f.name}
                                    </span>
                                    {edited && (
                                      <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-tertiary-fixed text-on-tertiary-fixed font-bold uppercase">
                                        Edited
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-muted-foreground">{f.desc}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-label font-bold uppercase tracking-wider ${f.badgeClass}`}
                                >
                                  {f.badgeLabel}
                                </span>
                              </td>
                              <td className="py-3.5 px-3 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-xs ${
                                    f.isPenalty
                                      ? "bg-error-container text-destructive-foreground-container"
                                      : f.currentWeight < 0
                                      ? "bg-surface-container text-error"
                                      : "bg-surface-container text-on-surface"
                                  }`}
                                >
                                  {f.currentWeight > 0 ? `+${f.currentWeight}` : f.currentWeight}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-end">
                                <div
                                  className={`inline-flex items-center gap-1 rounded-lg p-1 ${
                                    edited ? "bg-surface-container ring-1 ring-tertiary" : "bg-surface-container-low"
                                  }`}
                                >
                                  <button
                                    className="step-down w-6 h-6 rounded flex items-center justify-center bg-surface hover:bg-surface-container-high text-on-surface font-mono font-bold"
                                    type="button"
                                    onClick={() => updateFactorWeight(f.id, f.newWeight - 1)}
                                  >
                                    -
                                  </button>
                                  <input
                                    className={`weight-input w-14 text-center font-mono font-bold text-xs bg-transparent focus:outline-none ${
                                      isNeg ? "text-error" : edited ? "text-tertiary" : "text-primary"
                                    }`}
                                    step={1}
                                    type="number"
                                    value={f.newWeight}
                                    onChange={(e) => updateFactorWeight(f.id, Number(e.target.value) || 0)}
                                  />
                                  <button
                                    className="step-up w-6 h-6 rounded flex items-center justify-center bg-surface hover:bg-surface-container-high text-on-surface font-mono font-bold"
                                    type="button"
                                    onClick={() => updateFactorWeight(f.id, f.newWeight + 1)}
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-muted-foreground font-label">
                    <span className="flex items-center gap-2">
                      <span>
                        {factors.length} active scoring factors ({factors.filter((f) => f.newWeight >= 0).length} additive ·{" "}
                        {factors.filter((f) => f.newWeight < 0).length} deductive)
                      </span>
                      <button
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold shadow-sm hover:opacity-95 transition-all"
                        id="add-custom-factor-btn"
                        type="button"
                        onClick={() => setSo2(true)}
                      >
                        <PortalIcon name="add" className="text-[14px]" /> Add Custom Factor
                      </button>
                    </span>
                    <span className="font-mono">Max theoretical score: 100 · Min theoretical score: 0</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-6">
                <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-5">
                  <div>
                    <h2 className="text-base font-headline font-bold text-on-surface">
                      Qualification Thresholds &amp; Automation
                    </h2>
                    <p className="text-xs text-muted-foreground font-body mt-0.5 leading-relaxed">
                      Configure score cutoffs for automated desk routing, assignment triggers, and lifecycle tagging.
                    </p>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-label font-bold text-on-surface mb-1">
                        Hot Contact Threshold (Score ≥ N)
                      </label>
                      <div className="relative">
                        <input
                          value={hotThreshold}
                          min={55}
                          max={95}
                          onChange={(e) => setHotThreshold(Math.max(55, Math.min(95, Number(e.target.value) || 80)))}
                          className="w-full h-10 px-3 font-mono text-sm rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:shadow-sm"
                          type="number"
                        />
                        <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground">pts</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground font-body mt-1">
                        Contacts at or above {hotThreshold} are tagged HOT and routed immediately to senior trading reps.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-label font-bold text-on-surface mb-1">
                        Warm Contact Threshold (Score ≥ N)
                      </label>
                      <div className="relative">
                        <input
                          value={warmThreshold}
                          min={20}
                          max={75}
                          onChange={(e) => setWarmThreshold(Math.max(20, Math.min(75, Number(e.target.value) || 50)))}
                          className="w-full h-10 px-3 font-mono text-sm rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:shadow-sm"
                          type="number"
                        />
                        <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground">pts</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground font-body mt-1">
                        Contacts between {warmThreshold} and {Math.max(warmThreshold, hotThreshold - 1)} remain in standard automated nurturing sequences.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-label font-bold text-on-surface mb-1">
                        Auto-route Hot Contacts to
                      </label>
                      <div className="relative">
                        <select
                          value={hotRouteTarget}
                          onChange={(e) => setHotRouteTarget(e.target.value)}
                          className="w-full h-10 ps-3 pe-8 text-xs font-body rounded-xl bg-surface-container-low text-on-surface focus:outline-none appearance-none cursor-pointer"
                        >
                          <option>Senior Desk Reps (David Kim, Marcus Vance)</option>
                          <option>Round-Robin All Desk Reps</option>
                          <option>Institutional Capital Team</option>
                          <option>Executive Priority Queue</option>
                        </select>
                        <PortalIcon name="expand_more" className="absolute end-3 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-label font-bold text-on-surface mb-1">
                        Auto-mark Cold Contacts as
                      </label>
                      <div className="relative">
                        <select
                          value={coldAction}
                          onChange={(e) => setColdAction(e.target.value)}
                          className="w-full h-10 ps-3 pe-8 text-xs font-body rounded-xl bg-surface-container-low text-on-surface focus:outline-none appearance-none cursor-pointer"
                        >
                          <option>Watchlist / Stale Inactive</option>
                          <option>Archived Ledger</option>
                          <option>Re-engagement Drip</option>
                        </select>
                        <PortalIcon name="expand_more" className="absolute end-3 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground pointer-events-none" />
                      </div>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low flex items-center gap-2.5 text-[11px] text-muted-foreground font-label">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                    <span>Automation runs continuously via ClickHouse pipeline triggers every 60s.</span>
                  </div>
                </div>

                <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-headline font-bold text-on-surface">Live Score Simulation</h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-label font-bold uppercase tracking-wider bg-primary-fixed text-primary">
                        Interactive Preview
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground font-body mt-0.5">
                      Select an active CRM contact to preview how weight adjustments alter their live desk scoring.
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-full bg-primary-container text-primary-foreground-container font-headline font-bold text-xs flex items-center justify-center shrink-0">
                        {activeContact.initials}
                      </div>
                      <div className="flex flex-col min-w-0 flex-1">
                        <select
                          value={selectedContactId}
                          onChange={(e) => setSelectedContactId(e.target.value)}
                          className="bg-transparent text-xs font-bold text-on-surface focus:outline-none cursor-pointer"
                        >
                          {SIM_CONTACTS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] font-mono text-muted-foreground truncate">{activeContact.subtitle}</span>
                      </div>
                    </div>
                    <PortalIcon name="unfold_more" className="text-[20px] text-muted-foreground pointer-events-none shrink-0" />
                  </div>

                  <div className="p-5 rounded-xl bg-surface-container-low flex flex-col items-center justify-center text-center gap-3 relative overflow-hidden">
                    <div className="flex flex-col items-center">
                      <span className="text-[11px] font-label uppercase tracking-widest text-muted-foreground font-bold">Simulated Score</span>
                      <div className="flex items-baseline gap-2 my-1">
                        <span className="text-5xl font-headline font-bold text-primary" id="sim-score">
                          {newSimScore}
                        </span>
                        <span className="text-base font-mono text-muted-foreground font-semibold">/ 100</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-tertiary">
                        <PortalIcon name={simDelta >= 0 ? "arrow_upward" : "arrow_downward"} className="text-[14px]" />
                        <span>
                          {simDelta >= 0 ? `+${simDelta}` : simDelta} pts shift (Previously {baseSimScore})
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-label font-bold uppercase tracking-wider flex items-center gap-1 ${
                          simTier === "HOT"
                            ? "bg-primary text-primary-foreground"
                            : simTier === "WARM"
                            ? "bg-secondary-fixed text-on-secondary-fixed"
                            : "bg-surface-container-high text-muted-foreground"
                        }`}
                      >
                        <PortalIcon name="local_fire_department" className="text-[14px]" fill />
                        {simTier} / {simTier === "HOT" ? "HIGH PROPENSITY" : simTier === "WARM" ? "NURTURE POOL" : "WATCHLIST"}
                      </span>
                    </div>
                    <div className="w-full mt-2 pt-3 border-t-0 bg-surface-container-lowest/80 p-3 rounded-lg text-start">
                      <span className="text-[10px] font-label uppercase tracking-wider text-muted-foreground font-bold block mb-1">
                        Target Desk Action
                      </span>
                      <p className="text-xs font-semibold text-on-surface">{activeContact.targetAction}</p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-[11px] font-label uppercase tracking-wider text-muted-foreground font-bold">
                      Matched Attributes for {activeContact.name}
                    </span>
                    <div className="space-y-1.5 text-xs font-body">
                      {factors
                        .filter((f) => activeContact.matchedFactorIds.includes(f.id) || (f.id.startsWith("custom-") && f.newWeight > 0))
                        .map((f) => {
                          const edited = f.newWeight !== f.currentWeight;
                          return (
                            <div
                              key={f.id}
                              className={`flex items-center justify-between p-2 rounded-lg ${
                                edited ? "bg-surface-container-high/60" : "bg-surface-container-low"
                              }`}
                            >
                              <span className="flex items-center gap-2 text-on-surface font-medium">
                                <PortalIcon
                                  name={edited ? "published_with_changes" : f.newWeight < 0 ? "gavel" : "check_circle"}
                                  className={`text-[16px] ${
                                    f.newWeight < 0 ? "text-error" : edited ? "text-tertiary" : "text-primary"
                                  }`}
                                />
                                {f.name}
                              </span>
                              <span
                                className={`font-mono font-bold ${
                                  f.newWeight < 0 ? "text-error" : edited ? "text-tertiary" : "text-primary"
                                }`}
                              >
                                {f.newWeight > 0 ? `+${f.newWeight}` : f.newWeight} pts{edited ? " (updated)" : ""}
                              </span>
                            </div>
                          );
                        })}
                      <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low">
                        <span className="flex items-center gap-2 text-on-surface">
                          <PortalIcon name="check_circle" className="text-primary text-[16px]" />
                          {activeContact.extraLabel}
                        </span>
                        <span className="font-mono font-bold text-primary">+{activeContact.extraPts} pts</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground font-label italic">
                    * Simulation recalculates purely on client runtime and does not commit modifications to production until &quot;Save Weights&quot; is executed.
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-low shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 text-xs font-body text-muted-foreground">
              <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-start">
                <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface flex-shrink-0">
                  <PortalIcon name="verified" className="text-[18px]" />
                </div>
                <div>
                  <span className="font-bold text-on-surface block">Immutable Model Audit Trail &amp; SEC 17a-4 Enforced</span>
                  <span className="text-[11px]">
                    All deterministic scoring factor adjustments trigger ClickHouse CDC replication and immutable audit snapshots.
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-4 flex-shrink-0">
                <div className="flex flex-col text-end">
                  <span className="text-[10px] font-label uppercase tracking-widest text-muted-foreground">Active Model Digest</span>
                  <span className="text-[11px] font-mono text-on-surface font-semibold">SHA-256: 0x4a7c88...91e2b4</span>
                </div>
                <div className="px-2.5 py-1 rounded bg-surface-container-highest font-mono text-[10px] text-primary font-bold">
                  SOC2 TYPE II
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {so1 && (
        <div
          className="fixed inset-0 z-50 bg-[#2e3230]/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSo1(false)}
        >
          <div
            className="w-full max-w-2xl bg-surface-container-lowest rounded-xl shadow-2xl p-7 my-8 relative overflow-hidden text-on-surface animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 start-0 end-0 h-1 bg-gradient-to-r from-primary via-primary-container to-tertiary"></div>
            <div className="flex items-start gap-4 mb-6">
              <div className="w-12 h-12 rounded-xl bg-primary-fixed/40 flex-shrink-0 flex items-center justify-center text-primary shadow-sm">
                <PortalIcon name="published_with_changes" className="text-2xl" fill />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-tertiary-container/30 text-on-tertiary-container">
                    CDC Trigger Pending
                  </span>
                  <span className="text-xs font-mono text-on-surface-variant">Cluster: LND-PROD-01</span>
                </div>
                <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight mt-1">
                  Commit Weight Changes &amp; Recalculate Pipeline?
                </h2>
                <p className="text-sm font-body text-on-surface-variant mt-1.5 leading-relaxed">
                  ClickHouse CDC pipeline will immediately re-score <strong className="text-on-surface font-bold">1,428 CRM contacts</strong> and update automated desk routing queues across all institutional branches.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-surface-container p-5 mb-5 space-y-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant mb-2">
                  <PortalIcon name="tune" className="text-base text-primary" />
                  Staged Factor Adjustments ({modifiedFactors.length})
                </div>
                {modifiedFactors.length === 0 ? (
                  <div className="p-3 rounded-lg bg-surface-container-low text-xs text-muted-foreground">
                    No unapplied weight deltas staged — triggering full baseline verification pass across 1,428 contacts.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {modifiedFactors.map((mf) => {
                      const diff = mf.newWeight - mf.currentWeight;
                      return (
                        <div
                          key={mf.id}
                          className="p-3 rounded-lg bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <span className="text-sm font-bold text-on-surface">{mf.name}</span>
                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span className="px-2 py-0.5 rounded bg-surface-container-high text-muted-foreground line-through">
                              {mf.currentWeight > 0 ? `+${mf.currentWeight}` : mf.currentWeight} pts
                            </span>
                            <PortalIcon name="arrow_forward" className="text-xs text-primary" />
                            <span className="px-2 py-0.5 rounded bg-primary-fixed/50 font-bold text-primary-foreground-fixed-variant">
                              {mf.newWeight > 0 ? `+${mf.newWeight}` : mf.newWeight} pts ({diff >= 0 ? `+${diff}` : diff} pts net)
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant mb-2">
                  <PortalIcon name="analytics" className="text-base text-tertiary" />
                  Recomputed Cohort Shift Projection
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-body">
                  <div className="p-3 rounded-lg bg-surface-container-low flex items-start gap-2.5">
                    <PortalIcon name="upgrade" className="text-primary text-lg mt-0.5" />
                    <div>
                      <span className="font-bold text-on-surface block text-sm">
                        {netShift >= 0 ? `+${Math.max(4, netShift * 7)}` : `${netShift * 5}`} Contacts Shifted
                      </span>
                      <span className="text-on-surface-variant">
                        Updated between Warm ({warmThreshold}–{hotThreshold - 1}) and Hot (≥{hotThreshold}) priority queue.
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-low flex items-start gap-2.5">
                    <PortalIcon name="verified" className="text-primary text-lg mt-0.5" />
                    <div>
                      <span className="font-bold text-on-surface block text-sm">0 Compliance Violations</span>
                      <span className="text-on-surface-variant">All threshold boundaries verified against deterministic guardrails.</span>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant mb-2">
                  <PortalIcon name="share" className="text-base text-primary" />
                  Desk Routing &amp; Webhook Impact
                </div>
                <div className="p-3 rounded-lg bg-primary/10 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-primary flex-shrink-0 flex items-center justify-center text-primary-foreground text-xs font-bold">
                    {Math.max(4, Math.abs(netShift * 7))}
                  </div>
                  <div className="text-xs font-body text-on-surface leading-relaxed">
                    Qualified High-Intent scalpers will be auto-dispatched to{" "}
                    <span className="font-semibold text-primary">{hotRouteTarget}</span> via Webhook notifications &amp; institutional Slack stream.
                  </div>
                </div>
              </div>
            </div>

            <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg hover:bg-surface-container-low transition-colors mb-3">
              <input
                checked={broadcastTelemetry}
                onChange={(e) => setBroadcastTelemetry(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]"
                type="checkbox"
              />
              <span className="text-xs font-body text-on-surface leading-normal select-none">
                Broadcast recalculation telemetry to connected BI sinks and write cryptographic audit snapshot to{" "}
                <strong>ClickHouse WORM ledger</strong>.
              </span>
            </label>

            <div className="p-3.5 rounded-lg bg-secondary-fixed/50 flex items-center gap-3 mb-6">
              <PortalIcon name="lock" className="text-muted-foreground text-lg flex-shrink-0" />
              <p className="text-xs font-body text-muted-foreground leading-snug">
                <strong>Action cannot be undone in-flight.</strong> A baseline model snapshot (
                <code className="font-mono text-[11px] font-bold">#CFG-PROP-2025-V2.3</code>) will be preserved in Institutional Model Audit Log.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
              <button
                type="button"
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-label font-semibold transition-colors"
                id="cancel-modal-btn"
                onClick={() => setSo1(false)}
              >
                Cancel / Keep Editing
              </button>
              <button
                type="button"
                className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-primary hover:bg-[#3d6749] text-primary-foreground text-sm font-label font-bold shadow-sm flex items-center justify-center gap-2 transition-all"
                id="confirm-recalc-btn"
                onClick={handleConfirmRecalculate}
              >
                <PortalIcon name="bolt" className="text-lg" />
                <span>Authorize &amp; Deploy Recalculation (1,428 Contacts)</span>
              </button>
            </div>

            <div className="mt-6 pt-4 text-center">
              <p className="text-[11px] font-mono text-on-surface-variant/70 tracking-tight">
                SEC Rule 17a-4(f) Compliant · Audit Model Hash: SHA-256 0x4a7c88b419...91e2b4 · Initiated by Marcus Vance (CRO)
              </p>
            </div>
          </div>
        </div>
      )}

      {so2 && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-on-surface/40 backdrop-blur-sm"
          id="addCustomScoringFactorSheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo2(false);
          }}
        >
          <aside
            className="relative w-full max-w-lg bg-surface-container-lowest shadow-2xl h-full flex flex-col border-s border-border/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-surface-container-low px-6 py-5 border-b border-border/40 flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
                  <PortalIcon name="tune" className="text-[22px]" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Config Engine · New Deterministic Factor</div>
                  <h3 className="font-headline text-lg font-bold text-on-surface tracking-tight">Add Custom Scoring Factor</h3>
                  <div className="text-[11px] font-mono text-muted-foreground">Recalculation snapshot · CDC replicated</div>
                </div>
              </div>
              <button
                className="w-9 h-9 rounded-lg bg-surface-container hover:bg-surface-container-high text-muted-foreground flex items-center justify-center transition-colors shrink-0"
                type="button"
                onClick={() => setSo2(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Factor Name</label>
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full bg-surface-container rounded-xl px-3 py-2.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="e.g. Challenge Streak Momentum"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Direction</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomDirection("add")}
                      className={`px-3 py-2 rounded-lg text-xs font-bold ${
                        customDirection === "add"
                          ? "bg-primary text-primary-foreground"
                          : "bg-surface-container text-muted-foreground font-semibold hover:bg-surface-container-high"
                      }`}
                    >
                      Additive (+)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomDirection("deduct")}
                      className={`px-3 py-2 rounded-lg text-xs font-bold ${
                        customDirection === "deduct"
                          ? "bg-error text-destructive-foreground"
                          : "bg-surface-container text-muted-foreground font-semibold hover:bg-surface-container-high"
                      }`}
                    >
                      Deductive (−)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Weight (max 25 pts)</label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={customWeight}
                      onChange={(e) => setCustomWeight(e.target.value)}
                      className="w-full bg-surface-container rounded-xl px-3 py-2.5 pe-8 text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground">pts</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Applies To</label>
                  <select
                    value={customAppliesTo}
                    onChange={(e) => setCustomAppliesTo(e.target.value)}
                    className="w-full bg-surface-container rounded-xl px-3 py-2.5 text-xs text-on-surface focus:outline-none"
                  >
                    <option>All challenge types</option>
                    <option>Evaluation only</option>
                    <option>Funded only</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Signal Expression</label>
                <textarea
                  value={customExpression}
                  onChange={(e) => setCustomExpression(e.target.value)}
                  className="w-full bg-surface-container rounded-xl p-3 text-[11px] font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed"
                  rows={3}
                  placeholder="score += weight * clamp(events.streak_days / 30, 0, 1) IF events.last_breach > now()-90d"
                />
                <p className="text-[10px] text-muted-foreground">
                  Validated against the deterministic factor sandbox before the next recalculation cycle.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-primary/10 flex items-start gap-2.5">
                <PortalIcon name="history" className="text-[16px] text-primary shrink-0 mt-0.5" />
                <p className="text-[11px] text-on-surface-variant leading-relaxed">
                  Saving queues a full score recalculation for 3,142 live CRM contacts and writes an immutable audit snapshot.
                </p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border/40 flex items-center justify-between gap-3">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-muted-foreground text-xs font-semibold hover:bg-surface-container-high transition-colors"
                type="button"
                onClick={() => setSo2(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  className="px-4 py-2 rounded-xl bg-surface-container text-xs font-bold text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => handleCreateCustomFactor(false)}
                >
                  Save Draft
                </button>
                <button
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm hover:opacity-95 transition-all"
                  type="button"
                  onClick={() => handleCreateCustomFactor(true)}
                >
                  Apply &amp; Recalculate
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
