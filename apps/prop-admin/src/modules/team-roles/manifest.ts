/**
 * Team & Roles Module — manifest, navigation, routes, settings.
 * Allows Prop Firm Admins to manage staff members, create sub-admin/super-admin roles,
 * and define granular read/write module resource access.
 */

import { Users, Shield, UserCog, Table2 } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "team-roles",
    label: "Team & Access",
    icon: Users,
    order: 85,
    href: "team-roles",
    permission: "users.manage",
    children: [
      { id: "team.staff", label: "Staff & Sub-Admins", href: "team-roles", icon: Users, permission: "users.manage" },
      { id: "team.roles", label: "Roles & Resource Access", href: "team-roles?tab=roles", icon: Shield, permission: "users.manage" },
      { id: "team.matrix", label: "Permission Matrix", href: "team-roles?tab=matrix", icon: Table2, permission: "users.manage" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "team-roles", viewId: "team-roles", label: "Team & Access Management", permission: "users.manage", module: "team-roles" },
];

export const teamRolesModule: FrontendModule = {
  manifest: {
    id: "team-roles",
    name: "Team & Access",
    version: "1.0.0",
    description: "Manage team members, sub-admin roles, and granular resource read/write permissions.",
    dependencies: ["settings"],
    capabilities: ["team.staff", "team.roles", "rbac.granular"],
    category: "core",
    optional: false,
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "users.manage", label: "Manage team members and roles" },
      { id: "users.read", label: "View staff and roles" },
    ],
    icon: Users,
    accentColor: "#0f766e",
  },
  navigation,
  routes,
  widgets: [],
  settings: [
    { id: "team-settings", label: "Team & Access", module: "team-roles", viewId: "settings-team", icon: UserCog, order: 82 },
  ],
};
