/**
 * Payouts Module — manifest, navigation, routes, widgets, settings.
 */

import { Wallet, Banknote, Clock, ListChecks, Activity, CreditCard, SlidersHorizontal, ShieldAlert, History, AlertTriangle, Settings2, ShieldCheck } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition, WidgetDefinition } from "@/lib/platform/types";
import { PayoutOverviewWidget, PayoutQueueWidget, PayoutTrendWidget, PayoutMethodWidget } from "./widgets/payout-widgets";

const navigation: NavigationItem[] = [
  {
    id: "payouts",
    label: "Payouts",
    termKey: "payout",
    href: "payouts",
    icon: Wallet,
    permission: ["payout.read", "payout.self"],
    order: 40,
    children: [
      // ───────── Requests & Approvals ─────────
      { id: "payouts.overview", label: "Overview", href: "payouts", icon: Banknote, permission: ["payout.read", "payout.self"], group: "Requests & Approvals" },
      { id: "payouts.pending", label: "Pending Approval", href: "payouts-pending", icon: Clock, permission: "payout.approve", group: "Requests & Approvals" },
      { id: "payouts.history", label: "Payout History", href: "payouts-history", icon: History, permission: ["payout.read", "payout.self"], group: "Requests & Approvals" },
      // "My Withdrawals" moved to the self-service module (§6.6).
      { id: "payouts.withdrawals", label: "Withdrawals", href: "payouts-enhanced-withdrawals", icon: ListChecks, permission: ["payout.read", "payout.self"], group: "Requests & Approvals" },

      // ───────── Operations ─────────
      { id: "payouts.provider-status", label: "Provider Status", href: "payout-provider-status", icon: Activity, permission: "payout.read", group: "Operations" },
      { id: "payouts.methods-review", label: "Methods Review", href: "payout-methods-review", icon: CreditCard, permission: "payout.approve", group: "Operations" },
      { id: "payouts.rules", label: "Automation Rules", href: "payout-rules", icon: SlidersHorizontal, permission: "payout.approve", group: "Operations" },
      { id: "payouts.fraud-queue", label: "Fraud Queue", href: "payout-fraud-queue", icon: ShieldAlert, permission: "payout.approve", group: "Operations" },
      { id: "payouts.failed-queue", label: "Failed Payouts Queue", href: "failed-payouts-queue", icon: AlertTriangle, permission: "payout.approve", group: "Operations" },
      { id: "payouts.chargeback-defense", label: "Chargeback & MID Defense", href: "chargeback-defense", icon: ShieldAlert, permission: "payout.approve", group: "Operations" },
      { id: "payouts.policy-settings", label: "Payout Policy Settings", href: "settings-payouts", icon: Settings2, permission: "payout.approve", group: "Operations" },

      // ───────── Market Archetype Desks ─────────
      { id: "payouts.crypto-kyt-desk", label: "Crypto KYT Payout Desk", href: "crypto-kyt-payout-desk", icon: ShieldCheck, permission: "payout.approve", group: "Market Archetype Desks" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "payouts", viewId: "payouts", label: "Payouts Overview", permission: ["payout.read", "payout.self"], module: "payouts" },
  { path: "payouts-pending", viewId: "payouts-pending", label: "Pending Payouts", permission: "payout.approve", module: "payouts" },
  { path: "payouts-history", viewId: "payouts-history", label: "Payout History", permission: ["payout.read", "payout.self"], module: "payouts" },
  { path: "payouts-enhanced-withdrawals", viewId: "payouts-enhanced-withdrawals", label: "Enhanced Withdrawals", permission: ["payout.read", "payout.self"], module: "payouts" },
  { path: "payout-eligibility", viewId: "payout-eligibility", label: "Payout Eligibility", permission: ["payout.read", "payout.self"], module: "payouts" },
  { path: "payout-methods-review", viewId: "payout-methods-review", label: "Payout Methods Review", permission: "payout.approve", module: "payouts" },
  { path: "payout-request", viewId: "payout-request", label: "Payout Request", permission: ["payout.read", "payout.self"], module: "payouts" },
  { path: "payout-provider-status", viewId: "payout-provider-status", label: "Provider Status", permission: "payout.read", module: "payouts" },
  // Row drill-down target from Pending Payouts and the overview page's
  // payout widget (PRD §4.9 detail view) — a product surface since
  // R2-W3-03 moved it out of modules/stitch/pages.
  { path: "payout-detail", viewId: "payout-detail", label: "Payout Detail", permission: ["payout.read", "payout.self"], module: "payouts" },
  // R7 I4 — payout automation rules engine (CRUD + last 20 evaluator
  // runs). Linked from Pending Payouts → "Manage rules".
  { path: "payout-rules", viewId: "payout-rules", label: "Payout Automation Rules", permission: "payout.approve", module: "payouts" },
  // R9 W2 UC-O5 — payout fraud & abuse queue (flags + evidence +
  // verdicts; blocking removes Approve from every payout surface).
  { path: "payout-fraud-queue", viewId: "payout-fraud-queue", label: "Payout Fraud Queue", permission: "payout.approve", module: "payouts" },
  { path: "payout-policy-settings", viewId: "settings-payouts", label: "Payout Policy Settings", permission: "payout.approve", module: "payouts" },
  { path: "payouts-failed-queue", viewId: "failed-payouts-queue", label: "Failed Payouts Queue", permission: "payout.approve", module: "payouts" },
  { path: "chargeback-defense", viewId: "chargeback-defense", label: "Chargeback Defense & MID Cascading", permission: "payout.approve", module: "payouts" },
  { path: "crypto-kyt-payout-desk", viewId: "crypto-kyt-payout-desk", label: "Crypto KYT & Multi-Chain Stablecoin Payout Desk", permission: "payout.approve", module: "payouts" },
];

const widgets: WidgetDefinition[] = [
  { id: "payout-overview", title: "Payout Overview", module: "payouts", category: "metric", component: PayoutOverviewWidget, permission: "payout.read", defaultSize: { w: 12, h: 1 } },
  { id: "payout-queue", title: "Pending Approvals", module: "payouts", category: "table", component: PayoutQueueWidget, permission: "payout.approve", defaultSize: { w: 6, h: 3 } },
  { id: "payout-trend", title: "Payout Trend (30d)", module: "payouts", category: "chart", component: PayoutTrendWidget, permission: "payout.read", defaultSize: { w: 6, h: 2 } },
  { id: "payout-method", title: "By Method", module: "payouts", category: "chart", component: PayoutMethodWidget, permission: "payout.read", defaultSize: { w: 6, h: 2 } },
];

export const payoutsModule: FrontendModule = {
  manifest: {
    id: "payouts",
    name: "Payouts",
    version: "1.0.0",
    description: "Trader withdrawal requests, approvals, and history.",
    capabilities: ["payouts.requests", "payouts.approvals", "payouts.history"],
    category: "core",
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "payout.read", label: "View payouts" },
      { id: "payout.approve", label: "Approve payouts" },
      // R11 F7 — payout.self is the trader-app self-service persona's
      // permission. No seeded prop-admin role holds it: every prop-admin
      // gate pairs it any-of with payout.read, so staff visibility never
      // depends on it. Kept in the catalogue so the gates read honestly.
      { id: "payout.self", label: "View own payouts (trader self-service)" },
    ],
    icon: Wallet,
    accentColor: "#15803d",
  },
  navigation,
  routes,
  widgets,
  settings: [
    { id: "payouts-settings", label: "Payouts", module: "payouts", viewId: "settings-payouts", icon: Wallet, order: 60 },
  ],
};
