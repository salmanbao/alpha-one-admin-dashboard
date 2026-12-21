"use client";

/**
 * Trader Risk Score Detail — Stitch conversion (view-id: `trader-risk-score-detail`)
 */

import * as React from "react";
import { PortalIcon, StitchButton, StitchSheet } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";

interface RiskFactor {
  id: string;
  title: string;
  weight: string;
  subscore: number;
  severity: string;
  targetView: string;
  targetLabel: string;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
}

const RISK_FACTORS: RiskFactor[] = [
  {
    id: "breach-history",
    title: "Breach History",
    weight: "30%",
    subscore: 82,
    severity: "Severe",
    targetView: "breaches",
    targetLabel: "Open Breaches Queue",
    summary: "Critical compliance & threshold adherence telemetry across evaluation and funded lifecycles.",
    metrics: [
      { label: "Open Breaches", value: "1 (Critical — BR-84920)" },
      { label: "Resolved (Last 30d)", value: "2 Incidents" },
      { label: "Lifetime Breaches", value: "4 Total" },
      { label: "Severity Multiplier", value: "1.85x" },
    ],
  },
  {
    id: "drawdown-behavior",
    title: "Drawdown Behavior",
    weight: "25%",
    subscore: 88,
    severity: "Critical",
    targetView: "drawdown-model",
    targetLabel: "Open Drawdown Model",
    summary: "Peak-to-trough intraday velocity and trailing margin drift relative to evaluation bounds.",
    metrics: [
      { label: "Avg Max Drawdown", value: "8.64% (Limit 10%)" },
      { label: "Avg Daily Drawdown", value: "4.82% (Limit 5%)" },
      { label: "Equity Velocity", value: "-$5,150 in 33m" },
      { label: "Trailing Margin Buffer", value: "0.85% Remaining" },
    ],
  },
  {
    id: "account-health",
    title: "Account Health",
    weight: "20%",
    subscore: 64,
    severity: "Moderate",
    targetView: "trading-accounts",
    targetLabel: "Inspect Linked Accounts",
    summary: "Capital stability, margin proximity, and intra-day equity/balance variance.",
    metrics: [
      { label: "Equity / Balance Ratio", value: "96.37%" },
      { label: "Funded Accounts", value: "1 Account" },
      { label: "Evaluation Accounts", value: "2 Accounts" },
      { label: "Margin Call Proximity", value: "91.2% Utilized" },
    ],
  },
  {
    id: "copy-trading",
    title: "Copy Trading Signals",
    weight: "15%",
    subscore: 72,
    severity: "Elevated",
    targetView: "copy-trading-analysis",
    targetLabel: "Open Copy-Trading Analysis",
    summary: "Execution timestamp overlap, directional syndicate detection, and correlated symbol exposure.",
    metrics: [
      { label: "Detected Overlap Events", value: "4 Concurrent Pairs" },
      { label: "Confirmed Copy Instance", value: "CT-9821 vs TR-2041" },
      { label: "Correlated Volume Ratio", value: "84.2% Symbol Match" },
      { label: "Execution Time Delta", value: "Avg 380ms" },
    ],
  },
  {
    id: "ip-geo-risk",
    title: "IP & Geo Risk",
    weight: "10%",
    subscore: 45,
    severity: "Nominal",
    targetView: "account-ip-addresses",
    targetLabel: "Open IP Surveillance",
    summary: "Network provenance, residential ISP fingerprint validation, and ASN rotation audits.",
    metrics: [
      { label: "Distinct IPs (30d)", value: "3 IPs Registered" },
      { label: "Hosting / Data Center IPs", value: "0 (None detected)" },
      { label: "Proxy / Tor Logins", value: "0 Flagged" },
      { label: "ASN / Provider", value: "AS3320 DTAG (Germany)" },
    ],
  },
  {
    id: "pattern-anomalies",
    title: "Trading Pattern Anomalies",
    weight: "5%",
    subscore: 66,
    severity: "Moderate",
    targetView: "weekend-trades",
    targetLabel: "Review Weekend & News Trades",
    summary: "Off-hours execution cadence, weekend position holds, and restricted macro news event orders.",
    metrics: [
      { label: "Off-Hours Trades", value: "18.4% Volume" },
      { label: "Weekend Trade Holds", value: "1 (BR-79102 Warning)" },
      { label: "News Window Violations", value: "2 (NFP Payrolls)" },
      { label: "Avg Holding Duration", value: "4h 12m" },
    ],
  },
];

export function TraderRiskScoreDetailStitchPage() {
  const { navigate } = usePlatform();
  const [overallScore, setOverallScore] = React.useState(78);
  const [syncNumber, setSyncNumber] = React.useState(4019);
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const [scheduleCadence, setScheduleCadence] = React.useState("Every Monday 08:00 UTC");
  const [scheduleRecipient, setScheduleRecipient] = React.useState("cro-committee@alphacapital.de");
  const [scheduleSaved, setScheduleSaved] = React.useState(false);
  const [drillFactor, setDrillFactor] = React.useState<RiskFactor | null>(null);

  const handleRecalculate = () => {
    const nextScore = overallScore === 78 ? 76 : 78;
    setOverallScore(nextScore);
    setSyncNumber((n) => n + 1);
    recordAudit({
      action: "Recalculated trader risk score",
      entity: "risk_score",
      entityId: "TR-1049",
      summary: `Recomputed actuarial composite risk score for Elena Althaus: ${nextScore}/100 (Sync #${syncNumber + 1})`,
    });
    toast({
      title: "Risk score recalculated",
      description: `Elena Althaus (TR-1049) composite score synced: ${nextScore} / 100.`,
    });
  };

  const handleExportReport = () => {
    exportToCsv(
      RISK_FACTORS,
      [
        { key: "title", header: "Risk Component", value: (r) => r.title },
        { key: "weight", header: "Model Weight", value: (r) => r.weight },
        { key: "subscore", header: "Component Subscore", value: (r) => r.subscore },
        { key: "severity", header: "Severity Tier", value: (r) => r.severity },
        { key: "summary", header: "Observation", value: (r) => r.summary },
      ],
      "elena-althaus-TR-1049-risk-score.csv",
    );
  };

  const handleSaveSchedule = () => {
    if (!scheduleRecipient.trim()) return;
    setScheduleSaved(true);
    setScheduleOpen(false);
    recordAudit({
      action: "Scheduled weekly risk score report",
      entity: "risk_score",
      entityId: "TR-1049",
      summary: `Automated digest (${scheduleCadence}) configured for ${scheduleRecipient.trim()}`,
    });
    toast({
      title: "Weekly risk report scheduled",
      description: `${scheduleCadence} dispatch queued for ${scheduleRecipient.trim()}.`,
    });
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-8">
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("trader-detail", { id: "TR-1049" })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-container-highest transition-colors"
            >
              <PortalIcon name="arrow_back" className="text-[16px]" />
              Back to Elena Althaus (TR-1049)
            </button>
            <span className="text-muted-foreground/60 font-light">/</span>
            <nav className="flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-outline">
              <button type="button" onClick={() => navigate("overview")} className="hover:text-on-surface transition-colors uppercase">Operations Core</button>
              <span>/</span>
              <button type="button" onClick={() => navigate("risk")} className="hover:text-on-surface transition-colors uppercase">Risk Surveillance</button>
              <span>/</span>
              <button type="button" onClick={() => navigate("trader-risk-scoring")} className="hover:text-on-surface transition-colors uppercase">Trader Risk Score</button>
              <span>/</span>
              <span className="text-primary font-bold">Elena Althaus</span>
            </nav>
          </div>
          <div className="flex items-center gap-2 self-start lg:self-auto px-3 py-1.5 rounded-lg bg-surface-container text-xs text-on-surface-variant font-mono">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            <span className="tracking-tight text-[11px]">{"ALGORITHMIC ACTUARIAL MODEL // RISK SCORE COMPOSITE ENGINE v4.2 · REAL-TIME SYNC"}</span>
          </div>
        </section>
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pb-2">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0 shadow-sm"><PortalIcon name="speed" className="text-[32px]" /></div>
            <div>
              <h1 className="font-headline font-bold text-2xl lg:text-3xl text-on-surface tracking-tight leading-tight">Trader Risk Score — Elena Althaus</h1>
              <p className="text-sm text-on-surface-variant font-body mt-1 flex flex-wrap items-center gap-2">
                <span>elena.althaus@berlin-capital.de</span>
                <span className="inline-block w-1 h-1 rounded-full bg-border"></span>
                <span>Germany (DE)</span>
                <span className="inline-block w-1 h-1 rounded-full bg-border"></span>
                <span className="font-mono text-xs bg-surface-container px-1.5 py-0.5 rounded text-on-surface">UID #TR-1049</span>
                <span className="inline-block w-1 h-1 rounded-full bg-border"></span>
                <span className="font-mono text-xs bg-surface-container px-1.5 py-0.5 rounded text-on-surface">MT5-882049</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setScheduleOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold transition-all"
            >
              <PortalIcon name="calendar_clock" className="text-[18px]" />
              {scheduleSaved ? "Weekly Report Active" : "Schedule Weekly Score Report"}
            </button>
            <button
              type="button"
              onClick={handleRecalculate}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all"
            >
              <PortalIcon name="refresh" className="text-[18px]" />
              Recalculate
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold transition-all shadow-sm"
            >
              <PortalIcon name="file_download" className="text-[18px]" />
              Export Report
            </button>
          </div>
        </header>
        <section className="rounded-xl bg-surface-container-low p-6 lg:p-7 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-primary/20 text-primary font-headline font-bold text-xl flex items-center justify-center shrink-0">EA</div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-headline font-semibold text-lg text-on-surface">Elena Althaus</h2>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-error-container text-destructive-foreground-container">
                    <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                    Suspended (Rule Breached)
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary-container text-on-secondary-container">Phase 1: Evaluation Alpha</span>
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-surface-container-highest text-on-surface-variant">CFH-LDN-FIX (1:100 MT5)</span>
                </div>
                <p className="text-xs text-on-surface-variant">Composite Platform Risk Score Breakdown &amp; Quantitative Exposure Analysis</p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-surface-container p-4 rounded-xl">
              <div className="flex items-center gap-3">
                <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <path className="text-surface-container-highest" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth={3.5}></path>
                    <path className="text-error" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeDasharray={`${overallScore}, 100`} strokeLinecap="round" strokeWidth={3.5}></path>
                  </svg>
                  <span className="absolute font-headline font-bold text-lg text-error">{overallScore}</span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-headline font-bold text-base text-on-surface">Overall Risk: {overallScore} / 100</span>
                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-error-container text-destructive-foreground-container">Tier 3 Surveillance</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Actuarial percentile: <strong className="text-error font-semibold">Top 12% riskiest active fleet</strong> · 90d Loss Velocity: <strong className="text-error font-semibold">High</strong>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="rounded-xl bg-surface-container-low p-5 flex flex-col justify-between hover:bg-surface-container transition-all">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>Overall Score</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container">High Risk</span>
            </div>
            <div className="my-3"><div className="font-headline font-bold text-2xl text-error">{overallScore} <span className="text-sm font-normal text-on-surface-variant font-body">/ 100</span></div></div>
            <p className="text-[11px] text-on-surface-variant leading-snug">Threshold ≥75 triggers immediate desk sign-off requirement.</p>
          </div>
          <div className="rounded-xl bg-surface-container-low p-5 flex flex-col justify-between hover:bg-surface-container transition-all">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>7-Day Trend</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container">+14 pts ↑</span>
            </div>
            <div className="my-3"><div className="font-headline font-bold text-2xl text-error">+14 <span className="text-sm font-normal text-on-surface-variant font-body">pts</span></div></div>
            <p className="text-[11px] text-on-surface-variant leading-snug">Deteriorated from 64/100 following breach incident BR-84920.</p>
          </div>
          <div className="rounded-xl bg-surface-container-low p-5 flex flex-col justify-between hover:bg-surface-container transition-all">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>Peer Percentile</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Top 12%</span>
            </div>
            <div className="my-3"><div className="font-headline font-bold text-2xl text-on-surface">88th <span className="text-sm font-normal text-on-surface-variant font-body">Percentile</span></div></div>
            <p className="text-[11px] text-on-surface-variant leading-snug">Benchmark calculated across 17,920 fleet evaluation accounts.</p>
          </div>
          <div className="rounded-xl bg-surface-container-low p-5 flex flex-col justify-between hover:bg-surface-container transition-all">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>Open Breaches</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container">1 Active</span>
            </div>
            <div className="my-3"><div className="font-headline font-bold text-2xl text-error">1 <span className="text-sm font-normal text-on-surface-variant font-body">Critical</span></div></div>
            <p className="text-[11px] text-on-surface-variant leading-snug">BR-84920: Daily Loss Exceeded (3 historical resolved).</p>
          </div>
          <div className="rounded-xl bg-surface-container-low p-5 flex flex-col justify-between hover:bg-surface-container transition-all">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>Account Health Avg</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Under Watch</span>
            </div>
            <div className="my-3"><div className="font-headline font-bold text-2xl text-tertiary">62.4%</div></div>
            <p className="text-[11px] text-on-surface-variant leading-snug">Avg equity buffer 4.85% below watermark (2 active / 1 suspended).</p>
          </div>
        </section>
        <section className="rounded-xl bg-surface-container-low p-6 lg:p-7 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-headline font-semibold text-lg text-on-surface">Weighted Risk Contribution Breakdown</h3>
                <PortalIcon name="info" className="text-[18px] text-outline cursor-help" />
              </div>
              <p className="text-xs text-on-surface-variant mt-0.5">Normalized actuarial sub-scores aggregating to the composite {overallScore}/100 profile risk index.</p>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface-variant self-start sm:self-auto">
              Formula:
              <span className="font-mono text-primary font-bold ms-1">Sum(Weight × SubScore) = {overallScore}.0 Pts</span>
            </div>
          </div>
          <div className="w-full space-y-2">
            <div className="h-5 w-full rounded-full overflow-hidden flex bg-surface-container">
              <div className="h-full bg-error transition-all hover:brightness-110" style={{ width: '24.6%' }} title="Breach History: 24.6 pts (30% weight)"></div>
              <div className="h-full bg-tertiary transition-all hover:brightness-110" style={{ width: '22.0%' }} title="Drawdown Behavior: 22.0 pts (25% weight)"></div>
              <div className="h-full bg-tertiary-container transition-all hover:brightness-110" style={{ width: '12.8%' }} title="Account Health: 12.8 pts (20% weight)"></div>
              <div className="h-full bg-muted-foreground transition-all hover:brightness-110" style={{ width: '10.8%' }} title="Copy Trading Signals: 10.8 pts (15% weight)"></div>
              <div className="h-full bg-primary transition-all hover:brightness-110" style={{ width: '4.5%' }} title="IP & Geo Risk: 4.5 pts (10% weight)"></div>
              <div className="h-full bg-outline transition-all hover:brightness-110" style={{ width: '3.3%' }} title="Trading Anomalies: 3.3 pts (5% weight)"></div>
              <div className="h-full bg-surface-container-highest" style={{ width: '22.0%' }} title="Unallocated Safe Margin: 22.0 pts"></div>
            </div>
            <div className="flex justify-between text-[11px] font-mono text-outline">
              <span>0 PTS</span>
              <span>25 PTS</span>
              <span>50 PTS</span>
              <span>75 PTS (WATCHLIST LIMIT)</span>
              <span>100 PTS</span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-error shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">Breach History</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 30%</span>
                <span className="font-mono font-bold text-on-surface">24.6 pts</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-tertiary shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">Drawdown Behavior</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 25%</span>
                <span className="font-mono font-bold text-on-surface">22.0 pts</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-tertiary-container shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">Account Health</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 20%</span>
                <span className="font-mono font-bold text-on-surface">12.8 pts</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">Copy Trading</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 15%</span>
                <span className="font-mono font-bold text-on-surface">10.8 pts</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">IP &amp; Geo Risk</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 10%</span>
                <span className="font-mono font-bold text-on-surface">4.5 pts</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-surface-container flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-outline shrink-0"></span>
                <span className="text-xs font-semibold text-on-surface truncate">Pattern Anomalies</span>
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant flex justify-between">
                <span>Wt: 5%</span>
                <span className="font-mono font-bold text-on-surface">3.3 pts</span>
              </div>
            </div>
          </div>
        </section>
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">Breach History</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 30%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Critical compliance &amp; threshold adherence</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[0])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-error">82 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container">Severe</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b-0">
                  <span className="text-on-surface-variant">Open Breaches</span>
                  <span className="font-semibold text-error">1 (Critical)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Resolved (Last 30d)</span>
                  <span className="font-semibold text-on-surface">2 Incidents</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Lifetime Breaches</span>
                  <span className="font-semibold text-on-surface">4 Total</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Last Breach Time</span>
                  <span className="font-mono text-on-surface text-[11px]">Today, 10:48 UTC</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Severity Multiplier</span>
                  <span className="font-mono font-bold text-tertiary">1.85x</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Spike (+38 pts)</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 38 L 40 36 L 80 37 L 120 34 L 160 35 L 180 8 L 200 6" fill="none" stroke="#b83230" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={6} fill="#b83230" r={3.5}></circle>
              </svg>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">Drawdown Behavior</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 25%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Peak-to-trough velocity and margin drift</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[1])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-error">88 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container">Critical</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Avg Max Drawdown</span>
                  <span className="font-semibold text-error">8.64% <span className="text-outline text-[11px] font-normal">(Limit 10%)</span></span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Avg Daily Drawdown</span>
                  <span className="font-semibold text-error">4.82% <span className="text-outline text-[11px] font-normal">(Limit 5%)</span></span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Drawdown Breaches</span>
                  <span className="font-semibold text-on-surface">2 Breaches</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Equity Velocity</span>
                  <span className="font-mono text-error text-[11px]">-$5,150 in 33m</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Trailing Margin Buffer</span>
                  <span className="font-mono font-bold text-error">0.85% Remaining</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Steep Fall (-42%)</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 10 L 40 12 L 80 18 L 120 22 L 150 25 L 180 42 L 200 45" fill="none" stroke="#705c30" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={45} fill="#705c30" r={3.5}></circle>
              </svg>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">Account Health</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 20%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Capital stability and collateral buffer</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[2])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-tertiary">64 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Moderate</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Equity / Balance Ratio</span>
                  <span className="font-mono font-semibold text-on-surface">96.37%</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Funded Accounts</span>
                  <span className="font-semibold text-on-surface">1 Account</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Evaluation Accounts</span>
                  <span className="font-semibold text-on-surface">2 Accounts</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Margin Call Proximity</span>
                  <span className="font-mono text-tertiary font-bold">91.2% Utilized</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Balance Variance</span>
                  <span className="font-mono text-error">-$1,580 intra-day</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Downward Drift</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 14 L 40 18 L 75 16 L 110 24 L 150 28 L 180 32 L 200 35" fill="none" stroke="#c4a66a" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={35} fill="#c4a66a" r={3.5}></circle>
              </svg>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">Copy Trading Signals</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 15%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Algorithmic synchronization &amp; syndicates</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[3])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-tertiary">72 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Elevated</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Detected Overlap Events</span>
                  <span className="font-semibold text-on-surface">4 Concurrent Pairs</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Confirmed Copy Instance</span>
                  <span className="font-mono text-error font-semibold">CT-9821 vs TR-2041</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Correlated Volume Ratio</span>
                  <span className="font-mono text-on-surface">84.2% Symbol Match</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Execution Time Delta</span>
                  <span className="font-mono text-tertiary font-bold">Avg 380ms</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Identified Cluster</span>
                  <span className="font-mono text-on-surface text-[11px]">CL-LDN-09</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Cluster Step-Up</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 38 L 60 38 L 100 36 L 115 15 L 160 16 L 200 14" fill="none" stroke="#6b6358" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={14} fill="#6b6358" r={3.5}></circle>
              </svg>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">IP &amp; Geo Risk</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 10%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Infrastructure &amp; network provenance</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[4])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-primary">45 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-container/40 text-primary-foreground-fixed-variant">Nominal</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Distinct IPs (30d)</span>
                  <span className="font-semibold text-on-surface">3 IPs Registered</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Hosting / Data Center IPs</span>
                  <span className="font-semibold text-primary">0 (None detected)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Proxy / Tor Logins</span>
                  <span className="font-semibold text-primary">0 Flagged</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">VPN Assessment</span>
                  <span className="font-semibold text-on-surface">Negative (Residential)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">ASN / Provider</span>
                  <span className="font-mono text-on-surface-variant text-[11px]">AS3320 DTAG</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Stable Baseline</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 32 L 40 31 L 80 33 L 120 31 L 160 32 L 200 31" fill="none" stroke="#4a7c59" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={31} fill="#4a7c59" r={3.5}></circle>
              </svg>
            </div>
          </div>
          <div className="rounded-xl bg-surface-container-low p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-headline font-semibold text-base text-on-surface">Trading Pattern Anomalies</h4>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-bold">Weight: 5%</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Execution cadence &amp; event restrictions</p>
                </div>
                <button type="button" onClick={() => setDrillFactor(RISK_FACTORS[5])} className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors" title="Drill Down"><PortalIcon name="north_east" className="text-[18px]" /></button>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container">
                <span className="text-xs text-on-surface-variant">Component Subscore</span>
                <div className="flex items-center gap-2">
                  <span className="font-headline font-bold text-lg text-tertiary">66 / 100</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Moderate</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Off-Hours Trades</span>
                  <span className="font-mono font-semibold text-on-surface">18.4% Volume</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Weekend Trade Holds</span>
                  <span className="font-mono text-tertiary">1 (BR-79102 Warning)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">News Window Violations</span>
                  <span className="font-semibold text-error">2 (NFP Payrolls)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">HFT Tick Burst Flags</span>
                  <span className="font-semibold text-primary">0 (None detected)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-on-surface-variant">Avg Holding Duration</span>
                  <span className="font-mono text-on-surface">4h 12m</span>
                </div>
              </div>
            </div>
            <div className="mt-6 pt-3">
              <div className="flex items-center justify-between text-[11px] text-outline mb-1 font-mono">
                <span>30D Trajectory</span>
                <span>Event Spikes</span>
              </div>
              <svg className="w-full h-12 overflow-visible" preserveAspectRatio="none" viewBox="0 0 200 48">
                <path d="M 0 26 L 30 24 L 60 14 L 90 28 L 130 18 L 160 25 L 200 22" fill="none" stroke="#74796e" strokeLinecap="round" strokeWidth={2.5}></path>
                <circle cx={200} cy={22} fill="#74796e" r={3.5}></circle>
              </svg>
            </div>
          </div>
        </section>
        <section className="rounded-xl bg-surface-container p-4 lg:p-5 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant shadow-sm">
          <div className="flex items-center gap-3">
            <PortalIcon name="verified_user" className="text-[20px] text-primary" />
            <p className="leading-relaxed">
              SEC Rule 17a-4 / MiFID II RTS 25 Algorithmic Actuarial Risk Engine · Model Hash: <span className="font-mono text-on-surface font-semibold">0x8e2b91f4</span> · Valuation Gateway: <span className="font-mono text-on-surface font-semibold">LDN-01A (Primary)</span>
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high text-on-surface">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              FIX Latency: 0.38ms
            </span>
            <span className="text-outline">Engine Sync #{syncNumber}</span>
          </div>
        </section>
      </div>

      <StitchSheet
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        icon="calendar_clock"
        title="Schedule Weekly Score Report"
        description="Automated actuarial summary for Elena Althaus (TR-1049)"
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setScheduleOpen(false)}>Cancel</StitchButton>
            <StitchButton variant="primary" disabled={!scheduleRecipient.trim()} onClick={handleSaveSchedule}>Save Schedule</StitchButton>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-bold text-on-surface uppercase tracking-wider block" htmlFor="schedule-cadence">Cadence</label>
            <select
              id="schedule-cadence"
              value={scheduleCadence}
              onChange={(e) => setScheduleCadence(e.target.value)}
              className="w-full rounded-xl bg-muted/60 border border-border/40 px-3 py-2 text-foreground"
            >
              <option>Every Monday 08:00 UTC</option>
              <option>Every Friday Close (22:00 UTC)</option>
              <option>Daily Summary (00:00 UTC)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="font-bold text-on-surface uppercase tracking-wider block" htmlFor="schedule-recipient">Recipient Distribution</label>
            <input
              id="schedule-recipient"
              value={scheduleRecipient}
              onChange={(e) => setScheduleRecipient(e.target.value)}
              className="w-full rounded-xl bg-muted/60 border border-border/40 px-3 py-2 text-foreground font-mono"
            />
          </div>
        </div>
      </StitchSheet>

      <StitchSheet
        open={drillFactor !== null}
        onOpenChange={(o) => { if (!o) setDrillFactor(null); }}
        icon="analytics"
        title={drillFactor ? `${drillFactor.title} — Actuarial Drill-Down` : "Component Drill-Down"}
        description={drillFactor ? `Weight ${drillFactor.weight} · Subscore ${drillFactor.subscore}/100 (${drillFactor.severity})` : undefined}
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setDrillFactor(null)}>Close</StitchButton>
            {drillFactor && (
              <StitchButton
                variant="primary"
                icon="open_in_new"
                onClick={() => {
                  const target = drillFactor.targetView;
                  setDrillFactor(null);
                  navigate(target);
                }}
              >
                {drillFactor.targetLabel}
              </StitchButton>
            )}
          </>
        }
      >
        {drillFactor && (
          <div className="space-y-4 text-xs">
            <p className="text-on-surface-variant leading-relaxed">{drillFactor.summary}</p>
            <div className="space-y-2">
              {drillFactor.metrics.map((m) => (
                <div key={m.label} className="flex items-center justify-between rounded-xl bg-muted/60 p-3">
                  <span className="text-muted-foreground font-medium">{m.label}</span>
                  <span className="font-mono font-bold text-foreground">{m.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </StitchSheet>
    </>
  );
}
