/**
 * Bynix Battles Module — Prop Firm Admin
 *
 * Modular competitive trading suite with 7 platform-provisioned sub-modules:
 * 4-tier Scheduled Tournaments, PvP & Squad Arena, Integrated Battle Web Terminal,
 * ELO & Season Leagues, Host-a-Battle community creator, and Battle Wallet & Referrals.
 */

import { Swords } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "battle-arena",
    label: "Bynix Battles",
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
    label: "Bynix Battles",
    permission: ["battle_arena.read", "battle_arena.manage"],
    module: "battle-arena",
  },
];

export const battleArenaModule: FrontendModule = {
  manifest: {
    id: "battle-arena",
    name: "Bynix Battles",
    version: "2.0.0",
    description:
      "Modular browser-native competitive trading suite: 4-tier scheduled tournaments, PvP & Squad Arena duels, integrated Battle Web Terminal, ELO seasons, Host-a-Battle, and Battle Wallet.",
    dependencies: ["trading", "challenges"],
    category: "growth",
    optional: true,
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "battle_arena.read", label: "View Bynix Battles Studio" },
      { id: "battle_arena.manage", label: "Configure Bynix Battles Sub-Modules & Tournaments" },
      { id: "battle_arena.moderate", label: "Moderate Bynix Battles Fair-Play & Withdrawals" },
    ],
    icon: Swords,
    accentColor: "#4a7c59",
  },
  navigation,
  routes,
};
