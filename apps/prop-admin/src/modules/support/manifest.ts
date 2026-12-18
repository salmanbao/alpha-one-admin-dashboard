/**
 * Support Module — manifest, navigation, routes, widgets, settings.
 *
 * Spec: Support is an optional core module providing ticket management,
 * a knowledge base, and SLA metrics. Depends on Trading (trader context).
 */

import { LifeBuoy, MessageSquare, BookOpen, Clock, ServerCrash, Eye } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition, WidgetDefinition } from "@/lib/platform/types";
import { SupportOverviewWidget, RecentTicketsWidget, TicketPriorityWidget } from "./widgets/support-widgets";

const navigation: NavigationItem[] = [
  {
    id: "support",
    label: "Support",
    icon: LifeBuoy,
    order: 80,
    href: "support",
    // R11 F3 — any-of union of child permissions (read OR self-service).
    permission: ["support.read", "support.self"],
    children: [
      { id: "support.overview", label: "Overview", href: "support", icon: LifeBuoy, permission: ["support.read", "support.self"] },
      { id: "support.tickets", label: "Tickets", href: "support-tickets", icon: MessageSquare, permission: ["support.read", "support.self"] },
      { id: "support.sla", label: "SLA Management", href: "support-sla", icon: Clock, permission: "support.read", order: 84 },
      { id: "support.outage-compensation", label: "Outage Compensation", href: "outage-compensation", icon: ServerCrash, permission: "support.read" },
      { id: "support.trader-shadow-view", label: "View As Trader (Shadow)", href: "trader-shadow-view", icon: Eye, permission: "support.read" },
      { id: "support.knowledge", label: "Knowledge", href: "support-knowledge", icon: BookOpen, permission: ["support.read", "support.self"] },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "support", viewId: "support", label: "Support Overview", permission: ["support.read", "support.self"], module: "support" },
  { path: "support-tickets", viewId: "support-tickets", label: "Support Tickets", permission: ["support.read", "support.self"], module: "support" },
  { path: "support-knowledge", viewId: "support-knowledge", label: "Knowledge Base", permission: ["support.read", "support.self"], module: "support" },
  { path: "support-sla", viewId: "support-sla", label: "SLA Management", permission: "support.read", module: "support" },
  { path: "outage-compensation", viewId: "outage-compensation", label: "Outage Incident & Bulk Compensation", permission: "support.read", module: "support" },
  { path: "trader-shadow-view", viewId: "trader-shadow-view", label: "Read-Only Trader Portal Shadowing", permission: "support.read", module: "support" },
];

const widgets: WidgetDefinition[] = [
  { id: "support-overview", title: "Support Overview", module: "support", category: "metric", component: SupportOverviewWidget, permission: "support.read", defaultSize: { w: 12, h: 1 } },
  { id: "support-recent-tickets", title: "Recent Tickets", module: "support", category: "table", component: RecentTicketsWidget, permission: "support.read", defaultSize: { w: 12, h: 2 } },
  { id: "support-priority", title: "Ticket Priority", module: "support", category: "chart", component: TicketPriorityWidget, permission: "support.read", defaultSize: { w: 6, h: 2 } },
];

export const supportModule: FrontendModule = {
  manifest: {
    id: "support",
    name: "Support",
    version: "1.0.0",
    description: "Ticketing, knowledge base, and SLA metrics for trader support.",
    dependencies: ["trading"],
    capabilities: ["support.tickets", "support.knowledge", "support.sla"],
    category: "core",
    optional: true,
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "support.read", label: "View support" },
      { id: "support.configure", label: "Configure support" },
    ],
    icon: LifeBuoy,
    accentColor: "#c2410c",
  },
  navigation,
  routes,
  widgets,
  settings: [
    { id: "support-settings", label: "Support", module: "support", viewId: "settings-support", icon: MessageSquare, order: 80 },
  ],
};
