import { Sparkles } from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition } from "@/lib/platform/types";

const navigation: NavigationItem[] = [
  {
    id: "ai-copilot",
    label: "AI Task Copilot",
    icon: Sparkles,
    order: 2,
    href: "ai-copilot",
  },
];

const routes: RouteDefinition[] = [
  {
    path: "ai-copilot",
    viewId: "ai-copilot",
    label: "AI Task Copilot",
    module: "ai-copilot",
  },
];

export const aiCopilotModule: FrontendModule = {
  manifest: {
    id: "ai-copilot",
    name: "AI Task Copilot",
    version: "1.0.0",
    description:
      "Plain-language command palette & automated multi-step operator flows across Battle Arena, Payouts, Risk, and Checkout.",
    category: "core",
    optional: false,
    supportedApplications: ["prop-admin"],
    permissions: [],
    icon: Sparkles,
    accentColor: "#4a7c59",
  },
  navigation,
  routes,
};
