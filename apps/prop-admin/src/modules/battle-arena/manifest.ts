/**
 * Battle Arena Module — Prop Firm Admin
 *
 * Enables prop firm operators to configure head-to-head PvP trader battles
 * (Same-Challenge Mirror Duels & Cross-Challenge Open Duels), launch firm-sponsored
 * showdown bounties, track escrow & rake splits, and moderate integrity flags.
 */

import { Swords } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "battle-arena",
    label: "Battle Arena",
    icon: Swords,
    order: 45,
    href: "battle-arena",
    permission: ["battle_arena.read", "battle_arena.manage"],
  },
];

const routes: RouteDefinition[] = [
  {
    path: "battle-arena",
    viewId: "battle-arena",
    label: "Battle Arena",
    permission: ["battle_arena.read", "battle_arena.manage"],
    module: "battle-arena",
  },
];

export const battleArenaModule: FrontendModule = {
  manifest: {
    id: "battle-arena",
    name: "Battle Arena",
    version: "1.0.0",
    description:
      "Head-to-head PvP trader battles supporting Same-Challenge Mirror Duels and Cross-Challenge Open Duels.",
    dependencies: ["trading", "challenges"],
    category: "growth",
    optional: true,
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "battle_arena.read", label: "View Battle Arena" },
      { id: "battle_arena.manage", label: "Configure Battle Arena & Sponsored Duels" },
      { id: "battle_arena.moderate", label: "Moderate Battle Arena Integrity Flags" },
    ],
    icon: Swords,
    accentColor: "#4a7c59",
  },
  navigation,
  routes,
};
