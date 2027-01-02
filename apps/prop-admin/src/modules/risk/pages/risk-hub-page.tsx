"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  Download,
  FileText,
  Gauge,
  Globe2,
  Landmark,
  Lock,
  MapPin,
  Microscope,
  Radar,
  Scale,
  ScanSearch,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Tag,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantBreaches, getTenantPayouts } from "@/lib/platform/mock-data";
import { createFirmExposureStore } from "@/lib/exposure-store";
import { useAppeals } from "@/lib/appeals-store";
import { useClusterCases } from "@/lib/clusters-store";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  effectiveBreachStatus,
  resolveBreach,
  useBreachVersion,
} from "../breach-store";
import { getRiskCases, useRiskCaseVersion } from "../risk-case-store";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import {
  DEALING_MODE_META,
  buildRiskHubBriefCsvRows,
  computeRiskHubPosture,
  getRecommendedArchetypeViewIds,
  validateEmergencyRationale,
  type DealingDeskMode,
} from "../risk-hub-logic";
import {
  togglePinnedRiskDesk,
  updateRiskHubEmergencyControls,
  useRiskHubOpsState,
} from "../risk-hub-ops-store";

type RiskHubTab =
  | "dealing"
  | "breaches"
  | "payout-analytics"
  | "rules-appeals"
  | "archetypes-aml";

interface RiskDestination {
  viewId: string;
  title: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
}

const RISK_TABS: Array<{
  id: RiskHubTab;
  label: string;
  summary: string;
  items: RiskDestination[];
}> = [
  {
    id: "dealing",
    label: "Dealing Desk & Forensics",
    summary:
      "Real-time pre-payout audits, tick-level execution forensics, near-breach radar, and news embargoes.",
    items: [
      { viewId: "pre-payout-audit", title: "Pre-Payout Audit Desk", description: "Inspect consistency scores, lot spikes, and deduction reviews before release.", icon: Scale, badge: "Live" },
      { viewId: "execution-forensics", title: "Execution Forensics", description: "Tick-level fill latency, slippage replay, and latency-arb detection.", icon: Microscope },
      { viewId: "near-breach-radar", title: "Near-Breach Radar", description: "Accounts within 1.5% of daily or max drawdown floors.", icon: Activity, badge: "Alert" },
      { viewId: "news-embargo-control", title: "News Embargo Control", description: "Red-folder economic calendar windows and volatility leverage caps.", icon: CalendarClock },
      { viewId: "trading-events", title: "Trading Events Stream", description: "High-frequency order & execution anomaly telemetry.", icon: Radar },
      { viewId: "copy-trading-events", title: "Copy Trading Events", description: "Synchronized cross-account entries within millisecond tolerances.", icon: Copy },
      { viewId: "copy-trading-analysis", title: "Copy Trading Analysis", description: "Cluster similarity scoring and master/slave network graphs.", icon: BarChart3 },
      { viewId: "inverse-trading-events", title: "Inverse Trading Events", description: "Opposite-side hedging across evaluation accounts.", icon: ArrowLeftRight },
      { viewId: "weekend-trades", title: "Weekend Trades", description: "Violations of Friday close or weekend holding policies.", icon: CalendarClock },
    ],
  },
  {
    id: "breaches",
    label: "Breaches & Scoring",
    summary:
      "Monitor firm-wide risk posture, trader scoring, active breach cases, and IP/geo concentration.",
    items: [
      { viewId: "risk", title: "Risk Overview", description: "Firm-wide exposure, breach velocity, and active watchlist KPIs.", icon: ShieldCheck, badge: "Core" },
      { viewId: "trader-risk-scoring", title: "Trader Risk Scoring", description: "Composite behavioral scores across toxic flow and martingale patterns.", icon: Gauge },
      { viewId: "risk-cases", title: "Risk Cases", description: "Open operator investigations linked to accounts and payouts.", icon: ShieldAlert },
      { viewId: "breaches", title: "Breaches Register", description: "Hard & soft rule violations with timestamped equity snapshots.", icon: AlertOctagon },
      { viewId: "risk-statistics", title: "Risk Statistics", description: "Pass/fail ratios, drawdown distributions, and breach causes.", icon: BarChart3 },
      { viewId: "risk-revenue-loss", title: "Revenue Loss Analysis", description: "Net exposure impact from toxic cohorts and funded losses.", icon: TrendingDown },
      { viewId: "risk-unprofitable-countries", title: "Unprofitable Countries", description: "Geographic payout-to-fee ratio outliers and regional guardrails.", icon: Globe2 },
      { viewId: "account-ip-addresses", title: "Account IP Addresses", description: "Shared device, residential proxy, and multi-account IP trails.", icon: MapPin },
      { viewId: "vpn-proxy-detection-dashboard", title: "VPN & Proxy Detection", description: "Automated ASN, datacenter IP, and location-hop alerts.", icon: ShieldAlert },
    ],
  },
  {
    id: "payout-analytics",
    label: "Payout Analytics",
    summary:
      "Compare payout velocity against account labels, challenge groups, coupons, and add-ons.",
    items: [
      { viewId: "risk-label-vs-payouts", title: "Label vs Payouts", description: "Payout distribution segmented by custom operator account tags.", icon: Tag },
      { viewId: "risk-highest-earners", title: "Highest Earners", description: "Top funded earners and cumulative split exposure leaderboard.", icon: TrendingUp, badge: "Top" },
      { viewId: "risk-group-vs-payouts", title: "Group vs Payouts", description: "Broker server group profitability and funded payout share.", icon: BarChart3 },
      { viewId: "risk-coupon-vs-payouts", title: "Coupon vs Payouts", description: "Cohort performance of discounted challenges vs full-price sales.", icon: Tag },
      { viewId: "risk-account-label-analysis", title: "Account Label Analysis", description: "Behavioral risk breakdown across VIP, scalper, and EA tags.", icon: Activity },
      { viewId: "risk-addon-revenue", title: "Add-on Revenue & Risk", description: "Economics of 90% split, no-SL, and weekend-hold add-ons.", icon: DollarSign },
    ],
  },
  {
    id: "rules-appeals",
    label: "Rules & Appeals",
    summary:
      "Author versioned drawdown models, pre-trade blocks, breach appeals, and A-Book graduation.",
    items: [
      { viewId: "risk-rule-engine", title: "Risk Rule Engine", description: "Versioned evaluation & funded rule sets with dry-run previews.", icon: ShieldCheck, badge: "Engine" },
      { viewId: "drawdown-model", title: "Drawdown Model", description: "Configure static, EOD trailing, and intraday trailing drawdown.", icon: TrendingDown },
      { viewId: "pre-trade-restrictions", title: "Pre-Trade Restrictions", description: "Symbol blocks, max lot caps, and margin-call thresholds.", icon: ShieldAlert },
      { viewId: "appeals-queue", title: "Breach Appeals Queue", description: "Side-by-side trader dispute adjudication and breach reversal.", icon: FileText, badge: "Queue" },
      { viewId: "correlation-clusters", title: "Correlation Clusters", description: "Detect coordinated trade timing and multi-user collusion rings.", icon: Radar },
      { viewId: "sim-to-live-desk", title: "Sim-to-Live A-Book Desk", description: "Graduate profitable simulated traders to live STP liquidity.", icon: Landmark },
    ],
  },
  {
    id: "archetypes-aml",
    label: "Archetype Risk & AML",
    summary:
      "Specialized desks for Futures, Equities, Options, and 24/7 Crypto alongside AML/STR compliance.",
    items: [
      { viewId: "futures-risk-flatten", title: "Futures DD & Flatten Desk", description: "CME RTH auto-flatten schedules and intraday trailing monitors.", icon: Clock, badge: "Futures" },
      { viewId: "equity-margin-rules", title: "Equities Margin & Buying Power", description: "4:1 intraday / 2:1 overnight Reg-T buying power enforcement.", icon: Scale, badge: "Equities" },
      { viewId: "options-risk-guard", title: "Options Greeks & 0DTE Guard", description: "Delta/gamma limits and automated 0DTE expiration closeouts.", icon: ShieldAlert, badge: "Options" },
      { viewId: "crypto-funding-wash-audit", title: "Crypto Funding & Wash Audit", description: "Perpetual funding-rate arb and self-trade wash monitoring.", icon: Radar, badge: "Crypto" },
      { viewId: "crypto-risk-breaker", title: "Crypto 24/7 Circuit Breakers", description: "UTC daily reset schedules and wide-spread circuit breakers.", icon: Activity, badge: "Crypto" },
      { viewId: "aml-alerts", title: "AML Monitoring", description: "Suspicious deposit/payout velocity and chain-analysis alerts.", icon: Landmark, badge: "AML" },
      { viewId: "str-filings", title: "STR / SAR Filings", description: "Four-eyes regulatory filing register and narrative templates.", icon: FileText },
      { viewId: "screening-manager", title: "Screening Lists", description: "Sanctions, PEP, and internal blacklist threshold governance.", icon: ScanSearch },
    ],
  },
];

const ALL_DESTINATIONS: RiskDestination[] = RISK_TABS.flatMap((t) => t.items);
const DESTINATION_BY_ID = new Map(ALL_DESTINATIONS.map((d) => [d.viewId, d]));

const FIRM_TYPE_LABEL: Record<string, string> = {
  fx_cfd: "FX / CFD",
  futures: "Futures",
  equities_options: "Equities & Options",
  crypto: "Crypto 24/7",
};

function formatCompactNotional(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
}

export function RiskHubPage() {
  const { tenant, user } = usePlatform();
  const { navigate } = useRouter();
  const { toast } = useToast();

  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  // Reactive live risk store subscriptions
  const breachVersion = useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();
  const amlVersion = useAmlVersion();
  const appeals = useAppeals();
  const clusters = useClusterCases(tenant.id);
  const opsState = useRiskHubOpsState();

  const [activeTab, setActiveTab] = useState<RiskHubTab>("dealing");
  const [search, setSearch] = useState("");
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  // Draft state for Emergency Controls dialog
  const [draftMode, setDraftMode] = useState<DealingDeskMode>(opsState.emergency.dealingMode);
  const [draftNewsLock, setDraftNewsLock] = useState(opsState.emergency.newsEmbargoLock);
  const [draftPayoutHold, setDraftPayoutHold] = useState(opsState.emergency.payoutAutoHold);
  const [draftReason, setDraftReason] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const openBreaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tenant.id).filter(
      (b) => effectiveBreachStatus(b) === "open",
    );
  }, [tenant.id, breachVersion]);

  const riskCases = useMemo(() => {
    void riskCaseVersion;
    return getRiskCases(tenant.id);
  }, [tenant.id, riskCaseVersion]);

  const openAmlAlerts = useMemo(() => {
    void amlVersion;
    return listAmlAlerts().filter(
      (a) => a.status === "open" || a.status === "investigating" || a.status === "escalated",
    );
  }, [amlVersion]);

  const pendingAppealsCount = useMemo(
    () =>
      appeals.filter((ap) => ap.status === "open" || ap.status === "under-review").length,
    [appeals],
  );

  const openClustersCount = useMemo(
    () => clusters.filter((cl) => cl.status !== "dismissed").length,
    [clusters],
  );

  const pendingPayouts = useMemo(
    () => getTenantPayouts(tenant.id).filter((p) => p.status === "pending"),
    [tenant.id],
  );

  const exposure = useMemo(
    () => createFirmExposureStore({ includeSimulatedAccounts: true }),
    [tenant.id],
  );

  const posture = useMemo(
    () =>
      computeRiskHubPosture({
        openBreaches,
        riskCases,
        pendingAppealsCount,
        appeals,
        openAmlAlerts,
        openClustersCount,
        clusters,
        pendingPayoutsCount: pendingPayouts.length,
        pendingPayouts,
        exposure,
        emergency: opsState.emergency,
      }),
    [
      openBreaches,
      riskCases,
      pendingAppealsCount,
      appeals,
      openAmlAlerts,
      openClustersCount,
      clusters,
      pendingPayouts,
      exposure,
      opsState.emergency,
    ],
  );

  const recommendedIds = useMemo(
    () => new Set(getRecommendedArchetypeViewIds(tenant.firmType)),
    [tenant.firmType],
  );

  const tabAlertCounts = useMemo(() => {
    const counts: Record<RiskHubTab, number> = {
      dealing: 0,
      breaches: 0,
      "payout-analytics": 0,
      "rules-appeals": 0,
      "archetypes-aml": 0,
    };
    for (const tab of RISK_TABS) {
      counts[tab.id] = tab.items.reduce(
        (sum, item) => sum + (posture.deskBadges[item.viewId]?.count ?? 0),
        0,
      );
    }
    return counts;
  }, [posture.deskBadges]);

  const pinnedDestinations = useMemo(
    () =>
      opsState.pinnedViewIds
        .map((id) => DESTINATION_BY_ID.get(id))
        .filter((d): d is RiskDestination => Boolean(d)),
    [opsState.pinnedViewIds],
  );

  const topSymbols = useMemo(
    () =>
      [...exposure.symbolExposures]
        .sort((a, b) => b.grossNotional - a.grossNotional)
        .slice(0, 4),
    [exposure.symbolExposures],
  );

  const normalizedQuery = search.trim().toLowerCase();
  const currentTab = RISK_TABS.find((t) => t.id === activeTab) ?? RISK_TABS[0];

  const visibleItems = useMemo(() => {
    if (!normalizedQuery) return currentTab.items;
    return RISK_TABS.flatMap((tab) =>
      tab.items.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          item.viewId.toLowerCase().includes(normalizedQuery),
      ),
    );
  }, [currentTab, normalizedQuery]);

  const openEmergencyDialog = () => {
    setDraftMode(opsState.emergency.dealingMode);
    setDraftNewsLock(opsState.emergency.newsEmbargoLock);
    setDraftPayoutHold(opsState.emergency.payoutAutoHold);
    setDraftReason("");
    setDraftError(null);
    setEmergencyOpen(true);
  };

  const handleSaveEmergency = () => {
    const err = validateEmergencyRationale(draftReason);
    if (err) {
      setDraftError(err);
      return;
    }
    updateRiskHubEmergencyControls(
      {
        dealingMode: draftMode,
        newsEmbargoLock: draftNewsLock,
        payoutAutoHold: draftPayoutHold,
      },
      draftReason,
      actorLabel,
    );
    setEmergencyOpen(false);
    toast({
      title: "Emergency controls updated",
      description: `Dealing mode set to ${DEALING_MODE_META[draftMode].shortLabel}. Audit entry recorded.`,
    });
  };

  const handleInlineResolveBreach = (breachId: string, title: string) => {
    if (!canConfigure) return;
    resolveBreach(breachId);
    toast({
      title: "Breach marked resolved",
      description: title,
    });
  };

  const handleExportBrief = () => {
    const rows = buildRiskHubBriefCsvRows(posture, exposure, opsState.emergency);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`risk-hub-brief-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Risk brief exported",
      description: `Downloaded ${rows.length} rows for ${tenant.branding.name}.`,
    });
  };

  const postureTone =
    posture.level === "critical"
      ? "negative"
      : posture.level === "elevated"
        ? "warning"
        : "positive";

  const postureBadgeTone =
    posture.level === "critical"
      ? "danger"
      : posture.level === "elevated"
        ? "warning"
        : "success";

  return (
    <Page>
      <PageHeader
        title="Risk & Dealing Command Hub"
        description={`Live cross-desk risk command center for ${tenant.branding.name} — posture scoring, urgent triage, exposure radar, and ${ALL_DESTINATIONS.length} specialist desks.`}
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportBrief}>
              <Download className="me-1.5 h-3.5 w-3.5" />
              Export Brief CSV
            </Button>
            <Button
              size="sm"
              variant={posture.hasActiveEmergency ? "destructive" : "outline"}
              onClick={openEmergencyDialog}
              disabled={!canConfigure}
            >
              {canConfigure ? (
                <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
              ) : (
                <Lock className="me-1.5 h-3.5 w-3.5" />
              )}
              Emergency Controls
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("appeals-queue")}>
              <Scale className="me-1.5 h-3.5 w-3.5" />
              Appeals Queue
              {pendingAppealsCount > 0 ? (
                <span className="ms-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {pendingAppealsCount}
                </span>
              ) : null}
            </Button>
            <Button size="sm" onClick={() => navigate("near-breach-radar")}>
              <Activity className="me-1.5 h-3.5 w-3.5" />
              Near-Breach Radar
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to modify emergency dealing-desk circuit breakers or resolve breaches inline.
            </span>
          </div>
        ) : null}

        {posture.hasActiveEmergency ? (
          <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    Emergency Dealing-Desk Override Active
                  </p>
                  <StatusBadge
                    tone={
                      opsState.emergency.dealingMode === "close_only"
                        ? "danger"
                        : opsState.emergency.dealingMode === "a_book_hedge"
                          ? "warning"
                          : "info"
                    }
                  >
                    {DEALING_MODE_META[opsState.emergency.dealingMode].shortLabel}
                  </StatusBadge>
                  {opsState.emergency.newsEmbargoLock ? (
                    <StatusBadge tone="danger">News Lock ON</StatusBadge>
                  ) : null}
                  {opsState.emergency.payoutAutoHold ? (
                    <StatusBadge tone="warning">Payout Auto-Hold ON</StatusBadge>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {opsState.emergency.lastReason || "Manual operator override engaged."} · Set by{" "}
                  <span className="font-medium text-foreground">{opsState.emergency.updatedBy}</span>
                  {opsState.emergency.updatedAtIso
                    ? ` at ${new Date(opsState.emergency.updatedAtIso).toLocaleString()}`
                    : ""}
                </p>
              </div>
            </div>
            {canConfigure ? (
              <Button size="sm" variant="outline" onClick={openEmergencyDialog}>
                Adjust Controls
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* 4-Card Live Risk KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Firm Risk Posture"
            value={`${posture.score}/100`}
            deltaLabel={
              posture.drivers.length > 0
                ? `${posture.level.toUpperCase()} · ${posture.drivers[0]}`
                : "NORMAL · No elevated risk drivers"
            }
            icon={ShieldCheck}
            tone={postureTone}
            action={<StatusBadge tone={postureBadgeTone}>{posture.level}</StatusBadge>}
          />
          <MetricCard
            label="Open Breaches & Cases"
            value={`${openBreaches.length} / ${posture.activeRiskCasesCount}`}
            deltaLabel={`${posture.criticalBreachesCount} critical breach${posture.criticalBreachesCount === 1 ? "" : "es"} open`}
            icon={AlertOctagon}
            tone={posture.criticalBreachesCount > 0 ? "negative" : openBreaches.length > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Book Exposure & Hedges"
            value={formatCompactNotional(posture.totalGrossNotional)}
            deltaLabel={`Net ${formatCompactNotional(posture.totalNetNotional)} · ${posture.hedgedPairsCount} hedged pair${posture.hedgedPairsCount === 1 ? "" : "s"}`}
            icon={ArrowLeftRight}
            tone={posture.hedgedPairsCount > 0 ? "warning" : "info"}
          />
          <MetricCard
            label="Appeals, AML & Collusion"
            value={`${pendingAppealsCount} / ${openAmlAlerts.length} / ${openClustersCount}`}
            deltaLabel={`${formatCurrency(posture.payoutHoldExposureUsd)} held across risk & AML`}
            icon={Landmark}
            tone={posture.amlCriticalOrHighCount > 0 ? "negative" : pendingAppealsCount > 0 ? "warning" : "default"}
          />
        </div>

        {/* 2-Column Live Command Strip */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Urgent Risk Triage Feed */}
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Urgent Risk Triage Feed
                </h2>
                <p className="text-xs text-muted-foreground">
                  Highest-priority open breaches, AML alerts, risk cases, clusters, and appeals.
                </p>
              </div>
              <StatusBadge tone={posture.urgentAlerts.length > 0 ? "warning" : "success"}>
                {posture.urgentAlerts.length} item{posture.urgentAlerts.length === 1 ? "" : "s"}
              </StatusBadge>
            </CardHeader>
            <CardContent className="pt-0">
              {posture.urgentAlerts.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-dashed p-6 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>All monitored risk queues are clear for {tenant.branding.name}.</span>
                </div>
              ) : (
                <div className="divide-y rounded-lg border">
                  {posture.urgentAlerts.map((alert) => {
                    const tone =
                      alert.severity === "critical"
                        ? "danger"
                        : alert.severity === "high"
                          ? "warning"
                          : "info";
                    return (
                      <div
                        key={alert.id}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge tone={tone}>{alert.severity}</StatusBadge>
                            <span className="truncate text-xs font-semibold text-foreground">
                              {alert.title}
                            </span>
                            {alert.exposureUsd && alert.exposureUsd > 0 ? (
                              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                {formatCurrency(alert.exposureUsd)}
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {alert.subtitle}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {alert.kind === "breach" && alert.breachId ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              disabled={!canConfigure}
                              onClick={() =>
                                handleInlineResolveBreach(alert.breachId!, alert.title)
                              }
                            >
                              Resolve
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => navigate(alert.viewId)}
                          >
                            Open Desk
                            <ArrowUpRight className="ms-1 h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Live Book Exposure & Hedged-Pair Radar */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Symbol Exposure & Hedged-Pair Radar
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live book concentration and opposite-side hedging checks.
                </p>
              </div>
              {posture.hedgedPairsCount > 0 ? (
                <StatusBadge tone="danger">
                  {posture.hedgedPairsCount} hedged pair{posture.hedgedPairsCount === 1 ? "" : "s"}
                </StatusBadge>
              ) : (
                <StatusBadge tone="success">No hedges</StatusBadge>
              )}
            </CardHeader>
            <CardContent className="space-y-3 pt-0">
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
                <div>
                  <p className="text-[11px] text-muted-foreground">Gross Notional</p>
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {formatCompactNotional(posture.totalGrossNotional)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Top Concentration</p>
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {posture.topSymbol ?? "—"} ({posture.topSymbolConcentrationPct.toFixed(1)}%)
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {topSymbols.map((sym) => {
                  const pct =
                    posture.totalGrossNotional > 0
                      ? Math.min(100, Math.round((sym.grossNotional / posture.totalGrossNotional) * 100))
                      : 0;
                  const longPct =
                    sym.positionCount > 0
                      ? Math.round((sym.longCount / sym.positionCount) * 100)
                      : 50;
                  return (
                    <div key={sym.symbol} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-foreground">
                            {sym.symbol}
                          </span>
                          <Badge variant="outline" className="px-1.5 py-0 text-[10px] capitalize">
                            {sym.direction}
                          </Badge>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {formatCompactNotional(sym.grossNotional)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{ width: `${Math.max(4, longPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => navigate("inverse-trading-events")}
                >
                  <ArrowLeftRight className="me-1.5 h-3.5 w-3.5" />
                  Inspect Hedges ({posture.hedgedPairsCount})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => navigate("firm-exposure")}
                >
                  <BarChart3 className="me-1.5 h-3.5 w-3.5" />
                  Firm Exposure Desk
                </Button>
              </div>

              {exposure.includesSimulatedAccounts ? (
                <p className="text-[11px] text-muted-foreground">
                  Snapshot includes simulated fixture accounts (Demo telemetry).
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* Pinned Desks Strip */}
        {pinnedDestinations.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-xs font-semibold text-foreground">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                Pinned Desks:
              </span>
              {pinnedDestinations.map((desk) => {
                const liveBadge = posture.deskBadges[desk.viewId];
                return (
                  <div
                    key={desk.viewId}
                    className="flex items-center overflow-hidden rounded-lg border bg-background text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(desk.viewId)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 font-medium transition-colors hover:bg-muted"
                    >
                      <span>{desk.title}</span>
                      {liveBadge ? (
                        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          ({liveBadge.count})
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePinnedRiskDesk(desk.viewId, actorLabel)}
                      aria-label={`Unpin ${desk.title}`}
                      className="border-s px-1.5 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            <span className="text-[11px] text-muted-foreground">
              {ALL_DESTINATIONS.length} total desks · {FIRM_TYPE_LABEL[tenant.firmType ?? "fx_cfd"] ?? "FX / CFD"} profile
            </span>
          </div>
        ) : null}

        {/* 5-Domain Desk Directory */}
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Risk Hub Domains">
              {RISK_TABS.map((tab) => {
                const selected = !normalizedQuery && activeTab === tab.id;
                const alertCount = tabAlertCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setSearch("");
                      setActiveTab(tab.id);
                    }}
                    className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                    <span className="ms-1.5 font-mono text-[10px] opacity-80 tabular-nums">
                      ({tab.items.length})
                    </span>
                    {alertCount > 0 ? (
                      <span
                        className={`ms-1.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          selected
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {alertCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="relative w-full lg:w-64">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search all risk desks…"
                className="h-9 ps-8 text-xs"
                aria-label="Search risk tools"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {normalizedQuery
              ? `Showing ${visibleItems.length} matching workspace(s) across all risk domains.`
              : currentTab.summary}
          </p>

          {visibleItems.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
              No risk tools match &ldquo;{search}&rdquo;. Clear the filter to browse tabs.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const liveBadge = posture.deskBadges[item.viewId];
                const isPinned = opsState.pinnedViewIds.includes(item.viewId);
                const isRecommended = recommendedIds.has(item.viewId);
                return (
                  <div
                    key={item.viewId}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-background p-4 text-start transition-all hover:border-primary/50 hover:bg-muted/30"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {liveBadge ? (
                            <StatusBadge tone={liveBadge.tone}>{liveBadge.label}</StatusBadge>
                          ) : null}
                          {isRecommended ? (
                            <Badge variant="outline" className="text-[10px]">
                              Recommended
                            </Badge>
                          ) : item.badge ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {item.badge}
                            </Badge>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => togglePinnedRiskDesk(item.viewId, actorLabel)}
                            aria-label={isPinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                isPinned ? "fill-amber-500 text-amber-500" : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(item.viewId)}
                        className="block w-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground group-hover:text-primary">
                            {item.title}
                          </p>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {item.description}
                        </p>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </PageContent>

      {/* Emergency Dealing-Desk Circuit Breakers Dialog */}
      <Dialog open={emergencyOpen} onOpenChange={setEmergencyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Emergency Dealing-Desk Circuit Breakers</DialogTitle>
            <DialogDescription>
              Global overrides apply across active risk surfaces and require a documented audit
              rationale (minimum 8 characters).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Dealing Execution Mode</Label>
              <div className="grid gap-2">
                {(["standard", "a_book_hedge", "close_only"] as DealingDeskMode[]).map((mode) => {
                  const meta = DEALING_MODE_META[mode];
                  const selected = draftMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setDraftMode(mode)}
                      className={`rounded-lg border p-3 text-start transition-colors ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {meta.label}
                        </span>
                        <StatusBadge tone={meta.tone}>{meta.shortLabel}</StatusBadge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label htmlFor="risk-news-lock" className="text-xs font-medium">
                    Global News Embargo Lock
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Enforce red-folder blackout windows across all evaluation and funded accounts.
                  </p>
                </div>
                <Switch
                  id="risk-news-lock"
                  checked={draftNewsLock}
                  onCheckedChange={setDraftNewsLock}
                />
              </div>
              <div className="flex items-center justify-between gap-3 border-t pt-3">
                <div>
                  <Label htmlFor="risk-payout-hold" className="text-xs font-medium">
                    Payout Auto-Hold
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Pause automated payout releases and route every request to manual audit.
                  </p>
                </div>
                <Switch
                  id="risk-payout-hold"
                  checked={draftPayoutHold}
                  onCheckedChange={setDraftPayoutHold}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="risk-emergency-reason" className="text-xs font-semibold">
                Mandatory Audit Rationale
              </Label>
              <Textarea
                id="risk-emergency-reason"
                value={draftReason}
                onChange={(e) => {
                  setDraftReason(e.target.value);
                  if (draftError) setDraftError(null);
                }}
                placeholder="Document the market event, anomaly, or compliance trigger…"
                rows={3}
                className="text-xs"
              />
              {draftError ? (
                <p className="text-xs text-destructive">{draftError}</p>
              ) : null}
            </div>

            {opsState.auditHistory.length > 0 ? (
              <div className="space-y-1.5 rounded-lg border bg-muted/20 p-2.5">
                <p className="text-[11px] font-semibold text-foreground">
                  Recent Override History
                </p>
                <div className="max-h-28 space-y-1.5 overflow-y-auto text-[11px]">
                  {opsState.auditHistory.slice(0, 5).map((entry) => (
                    <div key={entry.id} className="border-b pb-1 last:border-b-0 last:pb-0">
                      <p className="text-foreground">{entry.detail}</p>
                      <p className="text-muted-foreground">
                        {entry.actor} · {new Date(entry.atIso).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEmergencyOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={draftMode === "close_only" ? "destructive" : "default"}
              onClick={handleSaveEmergency}
            >
              Apply Controls & Record Audit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
