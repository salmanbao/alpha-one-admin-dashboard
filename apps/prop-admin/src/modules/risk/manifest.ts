/**
 * Risk Module — manifest, navigation, routes, widgets, settings.
 * Includes Breaches (spec section 7 — Breaches is a sub-area of Risk).
 */

import { ShieldAlert, ShieldCheck, Activity, TrendingDown, BarChart3, Radar, TrendingUp, Tag, Globe2, DollarSign, Copy, ArrowLeftRight, MapPin, CalendarClock, Gauge, Landmark, FileText, ScanSearch, Scale, Microscope, AlertOctagon, Clock, LayoutGrid } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition, WidgetDefinition } from "@/lib/platform/types";
import { RiskOverviewWidget, RiskDistributionWidget, BreachTrendWidget, OpenBreachesWidget } from "./widgets/risk-widgets";

const navigation: NavigationItem[] = [
  {
    id: "risk",
    label: "Risk",
    icon: ShieldCheck,
    order: 30,
    href: "risk-hub",
    // R11 F3 — any-of union of child permissions (incl. the AML/STR/
    // screening compliance gates) so partially filtered sections survive
    // the registry's dead-leaf drop.
    permission: [
      "risk.read",
      "risk.self",
      "breach.read",
      "breach.self",
      "compliance.aml.read",
      "compliance.str.manage",
      "compliance.screening.manage",
    ],
    children: [
      // ───────── Dealing Desk & Forensics ─────────
      { id: "risk.hub", label: "Risk Hub (5 Tabs)", href: "risk-hub", icon: LayoutGrid, permission: ["risk.read", "risk.self", "breach.self"], group: "Dealing Desk & Forensics" },
      { id: "risk.pre-payout-audit", label: "Pre-Payout Audit Desk", href: "pre-payout-audit", icon: Scale, permission: "risk.read", group: "Dealing Desk & Forensics" },
      { id: "risk.execution-forensics", label: "Execution Forensics", href: "execution-forensics", icon: Microscope, permission: "risk.read", group: "Dealing Desk & Forensics" },
      { id: "risk.near-breach-radar", label: "Near-Breach Radar", href: "near-breach-radar", icon: Activity, permission: "risk.read", group: "Dealing Desk & Forensics" },
      { id: "risk.news-embargo-control", label: "News Embargo Control", href: "news-embargo-control", icon: CalendarClock, permission: "risk.read", group: "Dealing Desk & Forensics" },

      // ───────── Overview & Breaches ─────────
      { id: "risk.overview", label: "Overview", href: "risk", icon: ShieldCheck, permission: ["risk.read", "risk.self", "breach.self"], group: "Overview & Breaches" },
      { id: "risk.trader-scoring", label: "Trader Risk Scoring", href: "trader-risk-scoring", icon: Gauge, permission: "risk.read", group: "Overview & Breaches" },
      // "My Breaches" moved to the self-service module (§6.6).
      { id: "risk.cases", label: "Risk Cases", href: "risk-cases", icon: ShieldAlert, permission: ["risk.read", "breach.self"], group: "Overview & Breaches" },
      { id: "risk.breaches", label: "Breaches", href: "breaches", icon: AlertOctagon, permission: ["breach.read", "breach.self"], group: "Overview & Breaches" },
      { id: "risk.statistics", label: "Statistics", href: "risk-statistics", icon: BarChart3, permission: "risk.read", group: "Overview & Breaches" },
      { id: "risk.revenue-loss", label: "Revenue Loss", href: "risk-revenue-loss", icon: TrendingDown, permission: "risk.read", group: "Overview & Breaches" },

      // ───────── Payout Analytics ─────────
      { id: "risk.label-payouts", label: "Label vs Payouts", href: "risk-label-vs-payouts", icon: Tag, permission: "risk.read", group: "Payout Analytics" },
      { id: "risk.highest-earners", label: "Highest Earners", href: "risk-highest-earners", icon: TrendingUp, permission: "risk.read", group: "Payout Analytics" },
      { id: "risk.group-payouts", label: "Group vs Payouts", href: "risk-group-vs-payouts", icon: BarChart3, permission: "risk.read", group: "Payout Analytics" },
      { id: "risk.coupon-payouts", label: "Coupon vs Payouts", href: "risk-coupon-vs-payouts", icon: Tag, permission: "risk.read", group: "Payout Analytics" },
      { id: "risk.label-analysis", label: "Label Analysis", href: "risk-account-label-analysis", icon: Activity, permission: "risk.read", group: "Payout Analytics" },
      { id: "risk.addon-revenue", label: "Addon Revenue", href: "risk-addon-revenue", icon: DollarSign, permission: "risk.read", group: "Payout Analytics" },

      // ───────── Trading Patterns ─────────
      { id: "risk.events", label: "Trading Events", href: "trading-events", icon: Radar, permission: "risk.read", group: "Trading Patterns" },
      { id: "risk.copy-events", label: "Copy Trading Events", href: "copy-trading-events", icon: Copy, permission: "risk.read", group: "Trading Patterns" },
      { id: "risk.copy-analysis", label: "Copy Trading Analysis", href: "copy-trading-analysis", icon: BarChart3, permission: "risk.read", group: "Trading Patterns" },
      { id: "risk.inverse-events", label: "Inverse Trading Events", href: "inverse-trading-events", icon: ArrowLeftRight, permission: "risk.read", group: "Trading Patterns" },
      { id: "risk.weekend-trades", label: "Weekend Trades", href: "weekend-trades", icon: CalendarClock, permission: "risk.read", group: "Trading Patterns" },

      // ───────── Geographic & IP Risk ─────────
      { id: "risk.unprofitable", label: "Unprofitable Countries", href: "risk-unprofitable-countries", icon: Globe2, permission: "risk.read", group: "Geographic & IP Risk" },
      { id: "risk.ip-addresses", label: "Account IP Addresses", href: "account-ip-addresses", icon: MapPin, permission: "risk.read", group: "Geographic & IP Risk" },

      // ───────── Risk Engine, Appeals & Sim-to-Live ─────────
      { id: "risk.rule-engine", label: "Risk Rule Engine", href: "risk-rule-engine", icon: ShieldCheck, permission: "risk.read", group: "Risk Engine & Governance" },
      { id: "risk.drawdown-model", label: "Drawdown Model", href: "drawdown-model", icon: TrendingDown, permission: "risk.read", group: "Risk Engine & Governance" },
      { id: "risk.pre-trade", label: "Pre-Trade Restrictions", href: "pre-trade-restrictions", icon: ShieldAlert, permission: "risk.read", group: "Risk Engine & Governance" },
      { id: "risk.appeals-queue", label: "Breach Appeals Queue", href: "appeals-queue", icon: FileText, permission: ["risk.read", "breach.self"], group: "Risk Engine & Governance" },
      { id: "risk.correlation-clusters", label: "Correlation Clusters", href: "correlation-clusters", icon: Radar, permission: "risk.read", group: "Risk Engine & Governance" },
      { id: "risk.sim-to-live", label: "Sim-to-Live A-Book Desk", href: "sim-to-live-desk", icon: Landmark, permission: "risk.read", group: "Risk Engine & Governance" },

      // ───────── Market Archetype Risk Desks ─────────
      { id: "risk.futures-risk-flatten", label: "Futures DD & Flatten Desk", href: "futures-risk-flatten", icon: Clock, permission: "risk.read", group: "Market Archetype Desks" },
      { id: "risk.equity-margin-rules", label: "Equities Margin & Buying Power", href: "equity-margin-rules", icon: Scale, permission: "risk.read", group: "Market Archetype Desks" },
      { id: "risk.options-risk-guard", label: "Options Greeks & 0DTE Guard", href: "options-risk-guard", icon: ShieldAlert, permission: "risk.read", group: "Market Archetype Desks" },
      { id: "risk.crypto-funding-wash-audit", label: "Crypto Funding & Wash Audit", href: "crypto-funding-wash-audit", icon: Radar, permission: "risk.read", group: "Market Archetype Desks" },
      { id: "risk.crypto-risk-breaker", label: "Crypto 24/7 Circuit Breakers", href: "crypto-risk-breaker", icon: Activity, permission: "risk.read", group: "Market Archetype Desks" },

      // ───────── AML & Compliance (R2-07 / R3-01 / R3-02) ─────────
      { id: "risk.aml-alerts", label: "AML Monitoring", href: "aml-alerts", icon: Landmark, permission: ["compliance.aml.read", "risk.read"], group: "AML & Compliance" },
      { id: "risk.str-filings", label: "STR / SAR Filings", href: "str-filings", icon: FileText, permission: ["compliance.str.manage", "compliance.aml.read"], group: "AML & Compliance" },
      { id: "risk.screening", label: "Screening Lists", href: "screening-manager", icon: ScanSearch, permission: ["compliance.screening.manage", "compliance.aml.read"], group: "AML & Compliance" },
    ],
  },
];

const routes: RouteDefinition[] = [
  // Round 7: trader-facing routes allow `*.self` in addition to `*.read`
  // so Tom Allen (trader role with risk.self-equivalent permissions) can
  // access his own risk overview + breaches. Analytics-style pages stay
  // admin-only (risk.read).
  { path: "risk-hub", viewId: "risk-hub", label: "Risk & Dealing Hub", permission: ["risk.read", "breach.self"], module: "risk" },
  { path: "risk", viewId: "risk", label: "Risk Overview", permission: ["risk.read", "breach.self"], module: "risk" },
  { path: "trader-risk-scoring", viewId: "trader-risk-scoring", label: "Trader Risk Scoring", permission: "risk.read", module: "risk" },
  { path: "risk-cases", viewId: "risk-cases", label: "Risk Cases", permission: ["risk.read", "breach.self"], module: "risk" },
  { path: "breaches", viewId: "breaches", label: "Breaches", permission: ["breach.read", "breach.self"], module: "risk" },
  { path: "risk-statistics", viewId: "risk-statistics", label: "Risk Statistics", permission: "risk.read", module: "risk" },
  { path: "trading-events", viewId: "trading-events", label: "Trading Events", permission: "risk.read", module: "risk" },
  { path: "risk-unprofitable-countries", viewId: "risk-unprofitable-countries", label: "Unprofitable Countries", permission: "risk.read", module: "risk" },
  { path: "risk-revenue-loss", viewId: "risk-revenue-loss", label: "Revenue Loss", permission: "risk.read", module: "risk" },
  { path: "risk-label-vs-payouts", viewId: "risk-label-vs-payouts", label: "Label vs Payouts", permission: "risk.read", module: "risk" },
  { path: "risk-highest-earners", viewId: "risk-highest-earners", label: "Highest Earners", permission: "risk.read", module: "risk" },
  { path: "risk-group-vs-payouts", viewId: "risk-group-vs-payouts", label: "Group vs Payouts", permission: "risk.read", module: "risk" },
  { path: "risk-coupon-vs-payouts", viewId: "risk-coupon-vs-payouts", label: "Coupon vs Payouts", permission: "risk.read", module: "risk" },
  { path: "risk-account-label-analysis", viewId: "risk-account-label-analysis", label: "Account Label Analysis", permission: "risk.read", module: "risk" },
  { path: "risk-addon-revenue", viewId: "risk-addon-revenue", label: "Addon Revenue", permission: "risk.read", module: "risk" },
  // R7 I5 — risk rule engine (store-backed; route + in-page links only,
  // no nav child — NAV_CHILDREN_MAX 150/150).
  { path: "risk-rule-engine", viewId: "risk-rule-engine", label: "Risk Rule Engine", permission: "risk.read", module: "risk" },
  // R9 W1 — appeals queue (UC-O1 verdicts / UC-O9 escalations). No nav
  // child (NAV_CHILDREN_MAX is at cap) — reached from Support Tickets,
  // the Rule versions panel and in-page links.
  { path: "appeals-queue", viewId: "appeals-queue", label: "Appeals Queue", permission: ["risk.read", "breach.self"], module: "risk" },
  // R9 W4 — correlation clusters (collusion workbench). Route-only, no
  // nav child (NAV_CHILDREN_MAX is at cap) — reached from Risk Cases,
  // Account IP Addresses and in-page links.
  { path: "correlation-clusters", viewId: "correlation-clusters", label: "Correlation Clusters", permission: "risk.read", module: "risk" },
  { path: "copy-trading-events", viewId: "copy-trading-events", label: "Copy Trading Events", permission: "risk.read", module: "risk" },
  { path: "copy-trading-analysis", viewId: "copy-trading-analysis", label: "Copy Trading Analysis", permission: "risk.read", module: "risk" },
  { path: "inverse-trading-events", viewId: "inverse-trading-events", label: "Inverse Trading Events", permission: "risk.read", module: "risk" },
  { path: "account-ip-addresses", viewId: "account-ip-addresses", label: "Account IP Addresses", permission: "risk.read", module: "risk" },
  { path: "weekend-trades", viewId: "weekend-trades", label: "Weekend Trades", permission: "risk.read", module: "risk" },
  // AML & Compliance (R2-07)
  { path: "aml-alerts", viewId: "aml-alerts", label: "AML Monitoring", permission: ["compliance.aml.read", "risk.read"], module: "risk" },
  { path: "aml-case", viewId: "aml-case", label: "AML Case Detail", permission: ["compliance.aml.read", "risk.read"], module: "risk" },
  // STR / SAR Filing Register (R3-01) — read via compliance.aml.read
  { path: "str-filings", viewId: "str-filings", label: "STR / SAR Filing Register", permission: ["compliance.str.manage", "compliance.aml.read"], module: "risk" },
  // Screening Manager (R3-02) — read via compliance.aml.read
  { path: "screening-manager", viewId: "screening-manager", label: "Screening Manager", permission: ["compliance.screening.manage", "compliance.aml.read"], module: "risk" },
  // R10 W1 — gap-closure operator pages (route-only; nav cap is 150/150)
  { path: "drawdown-model", viewId: "drawdown-model", label: "Drawdown Model", permission: "risk.read", module: "risk" },
  { path: "pre-trade-restrictions", viewId: "pre-trade-restrictions", label: "Pre-Trade Restrictions", permission: "risk.read", module: "risk" },
  { path: "sim-to-live-desk", viewId: "sim-to-live-desk", label: "Sim-to-Live Graduation Desk", permission: "risk.read", module: "risk" },
  { path: "pre-payout-audit", viewId: "pre-payout-audit", label: "Pre-Payout Behavior Audit & Deductions", permission: "risk.read", module: "risk" },
  { path: "execution-forensics", viewId: "execution-forensics", label: "Tick-Level Execution & Slippage Forensics", permission: "risk.read", module: "risk" },
  { path: "near-breach-radar", viewId: "near-breach-radar", label: "Live Near-Breach Watchlist & Radar", permission: "risk.read", module: "risk" },
  { path: "news-embargo-control", viewId: "news-embargo-control", label: "News Embargo & Volatility Leverage Control", permission: "risk.read", module: "risk" },
  { path: "futures-risk-flatten", viewId: "futures-risk-flatten", label: "Futures EOD/Intraday DD & Flatten Desk", permission: "risk.read", module: "risk" },
  { path: "equity-margin-rules", viewId: "equity-margin-rules", label: "Equities Buying-Power & Overnight Margin", permission: "risk.read", module: "risk" },
  { path: "options-risk-guard", viewId: "options-risk-guard", label: "Options Greeks & 0DTE Auto-Close Guard", permission: "risk.read", module: "risk" },
  { path: "crypto-funding-wash-audit", viewId: "crypto-funding-wash-audit", label: "Crypto Funding Rate & Wash-Trade Audit", permission: "risk.read", module: "risk" },
  { path: "crypto-risk-breaker", viewId: "crypto-risk-breaker", label: "Crypto 24/7 Reset & Spread Circuit Breakers", permission: "risk.read", module: "risk" },
];

const widgets: WidgetDefinition[] = [
  { id: "risk-overview", title: "Risk Overview", module: "risk", category: "metric", component: RiskOverviewWidget, permission: "risk.read", defaultSize: { w: 12, h: 1 } },
  { id: "risk-distribution", title: "Risk Distribution", module: "risk", category: "chart", component: RiskDistributionWidget, permission: "risk.read", defaultSize: { w: 6, h: 2 } },
  { id: "breach-trend", title: "Breach Trend (30d)", module: "risk", category: "chart", component: BreachTrendWidget, permission: "breach.read", defaultSize: { w: 6, h: 2 } },
  { id: "open-breaches", title: "Open Breaches", module: "risk", category: "alert", component: OpenBreachesWidget, permission: "breach.read", defaultSize: { w: 12, h: 2 } },
];

export const riskModule: FrontendModule = {
  manifest: {
    id: "risk",
    name: "Risk Management",
    version: "1.0.0",
    description: "Drawdown monitoring, risk scoring, and breach tracking.",
    capabilities: ["risk.scoring", "risk.breaches", "risk.config"],
    category: "core",
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "risk.read", label: "View risk" },
      { id: "risk.configure", label: "Configure risk rules" },
      { id: "breach.read", label: "View breaches" },
      { id: "compliance.aml.read", label: "View AML alerts/cases" },
      { id: "compliance.aml.manage", label: "Manage AML investigations" },
      { id: "compliance.aml.approve", label: "Approve AML dispositions / release holds" },
      { id: "compliance.str.manage", label: "Draft / edit STR-SAR filings (submit is four-eyes)" },
      { id: "compliance.screening.manage", label: "Manage screening lists, thresholds & dispositions" },
    ],
    icon: ShieldCheck,
    accentColor: "#b91c1c",
  },
  navigation,
  routes,
  widgets,
  settings: [
    { id: "risk-settings", label: "Risk", module: "risk", viewId: "settings-risk", icon: ShieldCheck, order: 50 },
  ],
};
