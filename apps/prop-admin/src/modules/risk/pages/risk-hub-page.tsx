"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  FileText,
  Gauge,
  Globe2,
  Landmark,
  LayoutGrid,
  MapPin,
  Microscope,
  Radar,
  Scale,
  ScanSearch,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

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
    summary: "Real-time pre-payout audits, tick-level execution forensics, near-breach radar, and news embargoes.",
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
    summary: "Monitor firm-wide risk posture, trader scoring, active breach cases, and IP/geo concentration.",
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
    summary: "Compare payout velocity against account labels, challenge groups, coupons, and add-ons.",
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
    summary: "Author versioned drawdown models, pre-trade blocks, breach appeals, and A-Book graduation.",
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
    summary: "Specialized desks for Futures, Equities, Options, and 24/7 Crypto alongside AML/STR compliance.",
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

export function RiskHubPage() {
  const { tenant } = usePlatform();
  const { navigate } = useRouter();
  const [activeTab, setActiveTab] = useState<RiskHubTab>("dealing");
  const [search, setSearch] = useState("");

  const totalDesks = useMemo(
    () => RISK_TABS.reduce((sum, tab) => sum + tab.items.length, 0),
    [],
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

  return (
    <Page>
      <PageHeader
        title="Risk & Dealing Command Hub"
        description={`Unified 5-domain risk console for ${tenant.branding.name} — ${totalDesks} risk, forensics, archetype, and AML workspaces in clean tabs.`}
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("appeals-queue")}>
              <Scale className="me-1.5 h-3.5 w-3.5" />
              Appeals Queue
            </Button>
            <Button size="sm" onClick={() => navigate("near-breach-radar")}>
              <Activity className="me-1.5 h-3.5 w-3.5" />
              Near-Breach Radar
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Risk Domains" value="5" icon={LayoutGrid} />
          <MetricCard label="Risk Workspaces" value={String(totalDesks)} icon={ShieldCheck} />
          <MetricCard label="Active Tab Tools" value={String(currentTab.items.length)} icon={Radar} />
          <MetricCard label="Deep Routes Preserved" value="100%" icon={CheckCircle2} tone="positive" />
        </div>

        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Risk Hub Domains">
              {RISK_TABS.map((tab) => {
                const selected = !normalizedQuery && activeTab === tab.id;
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
                return (
                  <button
                    key={item.viewId}
                    type="button"
                    onClick={() => navigate(item.viewId)}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-background p-4 text-start transition-all hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {item.badge ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {item.badge}
                            </Badge>
                          ) : null}
                          <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-foreground">{item.title}</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PageContent>
    </Page>
  );
}
