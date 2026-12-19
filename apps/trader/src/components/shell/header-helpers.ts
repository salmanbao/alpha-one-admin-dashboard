import type {
  DemoScenarioSpec,
  GlobalBannerCategory,
  GlobalIncidentBanner,
} from "@pfaas/platform-core";

export interface NavRouteGroup {
  label: string;
  items: ReadonlyArray<{
    href: string;
    label: string;
  }>;
}

export interface HeaderBreadcrumb {
  section: string;
  page: string;
}

export function resolveHeaderBreadcrumb(
  pathname: string,
  groups: ReadonlyArray<NavRouteGroup>,
): HeaderBreadcrumb {
  const normalized = pathname === "/" ? "/dashboard" : pathname.replace(/\/+$/, "");

  for (const group of groups) {
    for (const item of group.items) {
      if (
        normalized === item.href ||
        (item.href !== "/dashboard" && normalized.startsWith(`${item.href}/`))
      ) {
        return { section: group.label, page: item.label };
      }
    }
  }

  const slug = normalized.split("/").filter(Boolean).pop();
  if (!slug) {
    return { section: "Overview & Accounts", page: "Dashboard" };
  }

  const fallbackPage = slug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");

  return { section: "Workspace", page: fallbackPage };
}

export function formatAccountTriggerMeta(account: {
  id: string;
  label: string;
}): { primary: string; secondary: string } {
  return {
    primary: account.label.trim(),
    secondary: account.id.trim(),
  };
}

const INCIDENT_CATEGORY_LABELS: Record<GlobalBannerCategory, string> = {
  "lp-latency": "LP Latency",
  maintenance: "Maintenance",
  "bridge-degradation": "Bridge Degradation",
  "payout-advisory": "Payout Advisory",
  security: "Security",
};

export function formatIncidentCategoryLabel(category: GlobalBannerCategory): string {
  return INCIDENT_CATEGORY_LABELS[category];
}

export function filterVisibleIncidentBanners(
  banners: ReadonlyArray<GlobalIncidentBanner>,
  dismissedInfoIds: ReadonlyArray<string>,
): GlobalIncidentBanner[] {
  const dismissed = new Set(dismissedInfoIds);
  return banners.filter((banner) => {
    if (!banner.active) return false;
    if (banner.severity === "info" && dismissed.has(banner.id)) return false;
    return true;
  });
}

export type TraderScenarioPersona = "phase1" | "funded" | "breached" | "affiliate";

export function resolveTraderScenarioPersona(
  spec: Pick<DemoScenarioSpec, "surface" | "personaHint"> | null | undefined,
): TraderScenarioPersona | null {
  if (!spec || spec.surface !== "trader") return null;
  if (
    spec.personaHint === "phase1" ||
    spec.personaHint === "funded" ||
    spec.personaHint === "breached" ||
    spec.personaHint === "affiliate"
  ) {
    return spec.personaHint;
  }
  return null;
}

export interface TraderCommandItem {
  kind: "Page" | "Tool" | "Instrument" | "Account";
  title: string;
  subtitle: string;
  href: string;
  accountId?: string;
  keywords?: string[];
}

export function filterTraderCommandItems(
  items: ReadonlyArray<TraderCommandItem>,
  query: string,
  limit = 16,
): TraderCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, Math.min(14, limit));
  const tokens = q.split(/\s+/).filter(Boolean);
  return items
    .filter((item) => {
      const haystack = [
        item.title,
        item.subtitle,
        item.kind,
        item.href,
        item.href.replace(/[/-]+/g, " "),
        ...(item.keywords ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    })
    .slice(0, limit);
}

export const DEFAULT_EXPANDED_NAV_GROUPS: ReadonlyArray<string> = [
  "Overview & Accounts",
  "Trading & Analytics",
  "Payouts & Finance",
];

export function filterTraderNavGroups<
  TItem extends { href: string; label: string; keywords?: string[] },
  TGroup extends { label: string; items: TItem[] },
>(groups: ReadonlyArray<TGroup>, query: string): TGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [...groups];
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const filtered: TGroup[] = [];

  for (const group of groups) {
    const groupText = group.label.toLowerCase();
    const matchesGroup = tokens.every((token) => groupText.includes(token));
    if (matchesGroup) {
      filtered.push(group);
      continue;
    }
    const items = group.items.filter((item) => {
      const haystack = [
        group.label,
        item.label,
        item.href,
        item.href.replace(/[/-]+/g, " "),
        ...(item.keywords ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
    if (items.length > 0) {
      filtered.push({ ...group, items });
    }
  }

  return filtered;
}

export function resolveActiveNavGroupLabel(
  pathname: string,
  groups: ReadonlyArray<NavRouteGroup>,
): string | null {
  const normalized = pathname === "/" ? "/dashboard" : pathname.replace(/\/+$/, "");
  for (const group of groups) {
    for (const item of group.items) {
      if (
        normalized === item.href ||
        (item.href !== "/dashboard" && normalized.startsWith(`${item.href}/`))
      ) {
        return group.label;
      }
    }
  }
  return null;
}

export function formatCountLabel(count: number, singular: string, plural?: string): string {
  const label = Math.abs(count) === 1 ? singular : (plural ?? `${singular}s`);
  return `${count} ${label}`;
}
