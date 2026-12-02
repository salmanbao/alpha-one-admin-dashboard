/**
 * Self-Service Module — manifest, navigation, routes.
 *
 * Collects trader-facing self-service views (Trader Hub, Challenges,
 * Risk Calculator, Trading Journal, Economic Calendar, Certificates,
 * Payout Eligibility, Challenge Marketplace, Verification, Support)
 * under a single top-level "Self-Service" sidebar section.
 */

import {
  UserRound,
  Compass,
  Flame,
  Trophy,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  TrendingUp,
  Inbox,
  Calculator,
  BookOpen,
  CalendarClock,
  Award,
  Wallet,
  ShoppingBag,
  ShieldCheck,
} from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "self-service",
    label: "Self-Service",
    icon: UserRound,
    order: 95,
    href: "trader-hub",
    permission: [
      "challenge.read",
      "challenge.self",
      "breach.read",
      "breach.self",
      "payout.read",
      "payout.self",
      "analytics.read",
      "support.read",
      "support.self",
      "kyc.read",
    ],
    children: [
      { id: "self.hub", label: "Trader Hub", href: "trader-hub", icon: Compass, permission: ["challenge.read", "challenge.self", "analytics.read"], module: "self-service" },
      { id: "challenges.active", label: "My Active", href: "challenges-active", icon: Flame, permission: ["challenge.read", "challenge.self"], module: "challenges" },
      { id: "challenges.passed", label: "My Passed", href: "challenges-passed", icon: Trophy, permission: ["challenge.read", "challenge.self"], module: "challenges" },
      { id: "challenges.failed", label: "My Failed", href: "challenges-failed", icon: AlertCircle, permission: ["challenge.read", "challenge.self"], module: "challenges" },
      { id: "self.risk-calculator", label: "Risk Calculator", href: "trader-risk-calculator", icon: Calculator, permission: ["challenge.read", "challenge.self"], module: "self-service" },
      { id: "self.journal", label: "Trading Journal", href: "trader-journal", icon: BookOpen, permission: ["challenge.read", "challenge.self"], module: "self-service" },
      { id: "self.economic-calendar", label: "Economic Calendar", href: "trader-economic-calendar", icon: CalendarClock, permission: ["challenge.read", "challenge.self"], module: "self-service" },
      { id: "self.certificates", label: "Certificates", href: "trader-certificates", icon: Award, permission: ["challenge.read", "challenge.self"], module: "self-service" },
      { id: "risk.breaches", label: "My Breaches", href: "breaches", icon: ShieldAlert, permission: ["breach.read", "breach.self"], module: "risk" },
      { id: "self.payout-eligibility", label: "Payout Eligibility", href: "payout-eligibility", icon: Wallet, permission: ["payout.read", "payout.self"], module: "payouts" },
      { id: "payouts.history", label: "My Withdrawals", href: "payouts-history", icon: CheckCircle2, permission: ["payout.read", "payout.self"], module: "payouts" },
      { id: "analytics.trader-performance", label: "My Performance", href: "trader-performance", icon: TrendingUp, permission: "analytics.read", module: "analytics" },
      { id: "self.marketplace", label: "Buy Challenge", href: "challenge-marketplace", icon: ShoppingBag, permission: ["challenge.read", "challenge.self"], module: "challenges" },
      { id: "self.kyc", label: "My Verification", href: "kyc-onboarding", icon: ShieldCheck, permission: "kyc.read", module: "kyc" },
      { id: "support.tickets", label: "My Tickets", href: "support-tickets", icon: Inbox, permission: ["support.read", "support.self"], module: "support" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "trader-hub", viewId: "trader-hub", label: "Trader Hub", permission: ["challenge.read", "challenge.self", "analytics.read"], module: "self-service" },
  { path: "trader-risk-calculator", viewId: "trader-risk-calculator", label: "Risk Calculator", permission: ["challenge.read", "challenge.self"], module: "self-service" },
  { path: "trader-journal", viewId: "trader-journal", label: "Trading Journal", permission: ["challenge.read", "challenge.self"], module: "self-service" },
  { path: "trader-economic-calendar", viewId: "trader-economic-calendar", label: "Economic Calendar", permission: ["challenge.read", "challenge.self"], module: "self-service" },
  { path: "trader-certificates", viewId: "trader-certificates", label: "Certificates & Statements", permission: ["challenge.read", "challenge.self"], module: "self-service" },
];

export const selfServiceModule: FrontendModule = {
  manifest: {
    id: "self-service",
    name: "Self-Service",
    version: "1.1.0",
    description:
      "Trader-facing self-service command center, risk calculator, trading journal, economic calendar, certificates, challenges, breaches, withdrawals, performance, and tickets.",
    category: "core",
    supportedApplications: ["prop-admin"],
    icon: UserRound,
    accentColor: "#4a7c59",
  },
  navigation,
  routes,
};
