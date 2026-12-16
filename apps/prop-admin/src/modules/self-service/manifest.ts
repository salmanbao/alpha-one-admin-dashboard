/**
 * Self-Service Module — manifest, navigation, routes.
 *
 * Collects trader-facing self-service views (Trader Hub, Challenges,
 * Risk Calculator, Trading Journal, Economic Calendar, Certificates,
 * Payout Eligibility, Challenge Marketplace, Verification, Support)
 * under a single top-level "Self-Service" sidebar section.
 */

import { UserRound } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

// Trader Portal lives in its own dedicated app (`apps/trader`); keep all
// routes registered for backward-compatible deep links & View-As previews,
// while omitting duplicate trader nav items from the operator sidebar.
const navigation: NavigationItem[] = [];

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
