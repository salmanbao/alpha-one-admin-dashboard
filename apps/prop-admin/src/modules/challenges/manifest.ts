/**
 * Challenges Module — manifest, navigation, routes, widgets, settings.
 */

import { Target, Settings2, Layers, GitBranch, Edit3, Medal, CreditCard, PackageCheck, Rocket, Activity, CheckCircle2, XCircle, Plus, TrendingUp, Percent, FileText, Trophy, Store, BarChart3, Clock, History, Server } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition, WidgetDefinition } from "@/lib/platform/types";
import { ChallengeOverviewWidget, ChallengeProgressWidget, ChallengePhasesWidget } from "./widgets/challenge-widgets";

const navigation: NavigationItem[] = [
  {
    id: "challenges",
    label: "Challenges",
    termKey: "challenge",
    icon: Target,
    order: 20,
    href: "challenges",
    // R11 F3 — any-of union of child permissions (read/self/create/update).
    permission: ["challenge.read", "challenge.self", "challenge.create", "challenge.update"],
    children: [
      // ───────── Status ─────────
      { id: "challenges.overview", label: "Overview", href: "challenges", icon: Target, permission: ["challenge.read", "challenge.self"], group: "Status" },
      { id: "challenges.active", label: "Active Challenges", href: "challenges-active", icon: Activity, permission: ["challenge.read", "challenge.self"], group: "Status" },
      { id: "challenges.passed", label: "Passed Challenges", href: "challenges-passed", icon: CheckCircle2, permission: ["challenge.read", "challenge.self"], group: "Status" },
      { id: "challenges.failed", label: "Failed Challenges", href: "challenges-failed", icon: XCircle, permission: ["challenge.read", "challenge.self"], group: "Status" },

      // ───────── Management ─────────
      { id: "challenges.wizard", label: "Create Challenge", href: "challenge-wizard", icon: Plus, permission: "challenge.create", group: "Management" },
      { id: "challenges.types", label: "Challenge Types", href: "challenge-types", icon: Layers, permission: "challenge.read", group: "Management" },
      { id: "challenges.config", label: "Configuration", href: "challenge-config", icon: Settings2, permission: "challenge.update", group: "Management" },
      { id: "challenges.phases", label: "Phase Management", href: "phase-management", icon: GitBranch, permission: "challenge.read", group: "Management" },
      { id: "challenges.edit", label: "Edit Challenge", href: "challenge-edit", icon: Edit3, permission: "challenge.update", group: "Management" },
      { id: "challenges.program-models", label: "Program Models Builder", href: "program-models-builder", icon: Rocket, permission: "challenge.update", group: "Management" },
      { id: "challenges.scaling-plan", label: "Scaling Plan", href: "scaling-plan", icon: TrendingUp, permission: "challenge.read", group: "Management" },
      { id: "challenges.profit-split-tiers", label: "Profit-Split Tiers", href: "profit-split-tiers", icon: Percent, permission: "challenge.read", group: "Management" },
      { id: "challenges.commercial-policy", label: "Commercial Policy", href: "challenge-commercial-policy", icon: FileText, permission: "challenge.read", group: "Management" },
      { id: "challenges.leaderboard", label: "Leaderboard", href: "leaderboard-management", icon: Medal, permission: "challenge.update", group: "Management" },
      { id: "challenges.competitions", label: "Competitions", href: "competitions", icon: Trophy, permission: ["challenge.read", "challenge.self"], group: "Management" },
      { id: "challenges.marketplace", label: "Challenge Marketplace", href: "challenge-marketplace", icon: Store, permission: ["challenge.read", "challenge.self"], group: "Management" },
      { id: "challenges.competitive-analysis", label: "Competitive Analysis", href: "competitive-analysis", icon: BarChart3, permission: ["challenge.read", "challenge.self"], group: "Management" },

      // ───────── Checkout & Orders ─────────
      { id: "challenges.payment-methods", label: "Payment Methods", href: "checkout-providers", icon: CreditCard, permission: "challenge.update", group: "Checkout & Orders" },
      { id: "challenges.purchase-queue", label: "Purchase Queue", href: "purchase-queue", icon: Clock, permission: "challenge.read", group: "Checkout & Orders" },
      { id: "challenges.purchase-history", label: "Purchase History", href: "purchase-history", icon: History, permission: "challenge.read", group: "Checkout & Orders" },
      { id: "challenges.provisioning-queue", label: "Provisioning Queue", href: "provisioning-queue", icon: Server, permission: "challenge.read", group: "Checkout & Orders" },
      { id: "challenges.commercial-fulfillment", label: "Reset & Add-On Fulfillment", href: "commercial-fulfillment", icon: PackageCheck, permission: "challenge.read", group: "Checkout & Orders" },

      // ───────── Market Archetype Desks ─────────
      { id: "challenges.futures-billing", label: "Futures Billing & CME", href: "futures-billing", icon: CreditCard, permission: "challenge.update", group: "Market Archetype Desks" },
      { id: "challenges.futures-economics", label: "Futures Scaling Ladder", href: "futures-economics", icon: Layers, permission: "challenge.update", group: "Market Archetype Desks" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "challenges", viewId: "challenges", label: "Challenges Overview", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "challenges-active", viewId: "challenges-active", label: "Active Challenges", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "challenges-passed", viewId: "challenges-passed", label: "Passed Challenges", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "challenges-failed", viewId: "challenges-failed", label: "Failed Challenges", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "challenge-wizard", viewId: "challenge-wizard", label: "Create Challenge", permission: "challenge.create", module: "challenges" },
  { path: "challenge-marketplace", viewId: "challenge-marketplace", label: "Challenge Marketplace", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "competitive-analysis", viewId: "competitive-analysis", label: "Competitive Analysis", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "competitions", viewId: "competitions", label: "Competitions", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "challenge-types", viewId: "challenge-types", label: "Challenge Types", permission: "challenge.read", module: "challenges" },
  { path: "challenge-config", viewId: "challenge-config", label: "Challenge Configuration", permission: "challenge.update", module: "challenges" },
  { path: "phase-management", viewId: "phase-management", label: "Phase Management", permission: "challenge.read", module: "challenges" },
  { path: "challenge-edit", viewId: "challenge-edit", label: "Edit Challenge", permission: "challenge.update", module: "challenges" },
  { path: "leaderboard-management", viewId: "leaderboard-management", label: "Leaderboard Management", permission: "challenge.update", module: "challenges" },
  { path: "phase-detail", viewId: "phase-detail", label: "Phase Detail", permission: "challenge.read", module: "challenges" },
  { path: "checkout", viewId: "checkout", label: "Checkout", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "checkout-payment-methods", viewId: "checkout-payment-methods", label: "Checkout Payment Methods", permission: "challenge.update", module: "challenges" },
  { path: "purchase-completed", viewId: "purchase-completed", label: "Purchase Completed", permission: ["challenge.read", "challenge.self"], module: "challenges" },
  { path: "purchase-queue", viewId: "purchase-queue", label: "Purchase Queue", permission: "challenge.read", module: "challenges" },
  { path: "purchase-history", viewId: "purchase-history", label: "Purchase History", permission: "challenge.read", module: "challenges" },
  { path: "provisioning-queue", viewId: "provisioning-queue", label: "Provisioning Queue", permission: "challenge.read", module: "challenges" },
  // R10 W1 — gap-closure operator pages (route-only; nav cap is 150/150)
  { path: "scaling-plan", viewId: "scaling-plan", label: "Scaling Plan", permission: "challenge.read", module: "challenges" },
  { path: "profit-split-tiers", viewId: "profit-split-tiers", label: "Profit-Split Tiers", permission: "challenge.read", module: "challenges" },
  { path: "challenge-commercial-policy", viewId: "challenge-commercial-policy", label: "Challenge Commercial Policy", permission: "challenge.read", module: "challenges" },
  { path: "futures-billing", viewId: "futures-billing", label: "Futures Subscriptions & CME Seats", permission: "challenge.update", module: "challenges" },
  { path: "futures-economics", viewId: "futures-economics", label: "Futures Contract Scaling Ladder & Economics", permission: "challenge.update", module: "challenges" },
  { path: "program-models-builder", viewId: "program-models-builder", label: "Instant, Pay-After-Pass & Trial Models", permission: "challenge.update", module: "challenges" },
  { path: "commercial-fulfillment", viewId: "commercial-fulfillment", label: "Reset & Add-On Fulfillment Queue", permission: "challenge.read", module: "challenges" },
];

const widgets: WidgetDefinition[] = [
  { id: "challenge-overview", title: "Challenge Overview", module: "challenges", category: "metric", component: ChallengeOverviewWidget, permission: "challenge.read", defaultSize: { w: 12, h: 1 } },
  { id: "challenge-progress", title: "Challenge Progress", module: "challenges", category: "progress", component: ChallengeProgressWidget, permission: "challenge.read", defaultSize: { w: 6, h: 2 } },
  { id: "challenge-phases", title: "Phase Distribution", module: "challenges", category: "chart", component: ChallengePhasesWidget, permission: "challenge.read", defaultSize: { w: 6, h: 2 } },
];

export const challengesModule: FrontendModule = {
  manifest: {
    id: "challenges",
    name: "Challenges",
    version: "1.0.0",
    description: "Trader evaluation challenges and phases.",
    capabilities: ["challenges.phases", "challenges.tracking"],
    category: "core",
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "challenge.read", label: "View challenges" },
      { id: "challenge.create", label: "Create challenges" },
      { id: "challenge.update", label: "Update challenges" },
      { id: "challenge.delete", label: "Delete challenges" },
    ],
    icon: Target,
    accentColor: "#15803d",
  },
  navigation,
  routes,
  widgets,
  settings: [
    { id: "challenges-settings", label: "Challenges", module: "challenges", viewId: "settings-challenges", icon: Target, order: 40 },
  ],
};
