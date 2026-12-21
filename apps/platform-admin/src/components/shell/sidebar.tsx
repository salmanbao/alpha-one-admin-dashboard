"use client";

/**
 * PFaaS Platform — Role-Aware 6-Pillar Sidebar
 *
 * Consolidates all platform manifest routes into 6 lean top-level pillars,
 * adapts to the signed-in role (Super Admin + 5 specialized sub-roles),
 * supports Essential vs All scope switching, and provides inline search.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  ChevronRight,
  CircleDot,
  Compass,
  CreditCard,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Server,
  ShieldAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { makeTermResolver, resolveTermsInString } from "@/lib/platform/terminology";
import {
  collapseToSixPillars,
  filterNavGroupsForRole,
  getRoleWorkspaceProfile,
  mapGroupToPillar,
  resolvePlatformRoleId,
  type PlatformPillarLabel,
  type SidebarScopeMode,
} from "@/lib/platform/role-workspace";
import type { NavigationItem } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { openRoleGuideSheet } from "./role-guide-sheet";

const FALLBACK_GROUP = "Platform & Analytics";
const OPEN_GROUPS_KEY_PREFIX = "pfaas:navOpenPillars:v4:";
const SCOPE_MODE_KEY_PREFIX = "pfaas:navScopeMode:v2:";

const PILLAR_ICONS: Record<PlatformPillarLabel, LucideIcon> = {
  "Command Center": Activity,
  "Tenants & Channels": Building2,
  "Risk & Compliance": ShieldAlert,
  "Treasury & Billing": CreditCard,
  "Trading Infrastructure": Server,
  "Platform & Analytics": BarChart3,
};

export function parseHref(href: string): { view: string; params?: Record<string, string> } {
  const qIdx = href.indexOf("?");
  if (qIdx === -1) return { view: href };
  const params: Record<string, string> = {};
  new URLSearchParams(href.slice(qIdx + 1)).forEach((v, k) => {
    params[k] = v;
  });
  return { view: href.slice(0, qIdx), params: Object.keys(params).length ? params : undefined };
}

export const baseView = (href?: string) => (href ?? "").split("?")[0];

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavigationItem[];
}

/**
 * Bucket a section's children into the 6 ordered Platform Admin pillars.
 */
export function groupChildren(children: NavigationItem[]): NavGroup[] {
  const rawOrder: string[] = [];
  const byLabel = new Map<string, NavigationItem[]>();
  for (const child of children) {
    const label = child.group?.trim() || FALLBACK_GROUP;
    if (!byLabel.has(label)) {
      byLabel.set(label, []);
      rawOrder.push(label);
    }
    byLabel.get(label)!.push(child);
  }
  const collapsed = collapseToSixPillars(
    rawOrder.map((label) => ({ label, items: byLabel.get(label)! })),
  );
  return collapsed.map((pillar) => ({
    label: pillar.label,
    icon: PILLAR_ICONS[pillar.label] ?? CircleDot,
    items: pillar.items,
  }));
}

function readOpenGroupsForRole(roleId: string, fallback: string[]): Set<string> {
  const normalizedFallback = fallback.map(mapGroupToPillar);
  if (typeof window === "undefined") return new Set(normalizedFallback);
  try {
    const raw = window.localStorage.getItem(`${OPEN_GROUPS_KEY_PREFIX}${roleId}`);
    if (!raw) return new Set(normalizedFallback);
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.map((v) => mapGroupToPillar(String(v))))
      : new Set(normalizedFallback);
  } catch {
    return new Set(normalizedFallback);
  }
}

function readScopeModeForRole(roleId: string): SidebarScopeMode {
  if (typeof window === "undefined") return "focused";
  try {
    const raw = window.localStorage.getItem(`${SCOPE_MODE_KEY_PREFIX}${roleId}`);
    return raw === "all" || raw === "focused" ? raw : "focused";
  } catch {
    return "focused";
  }
}

export function Sidebar() {
  const { runtime, router, navigate, sidebarCollapsed, setSidebarCollapsed, tenant, user } =
    usePlatform();
  const t = makeTermResolver(tenant);
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);
  const roleId = resolvePlatformRoleId(user);
  const roleProfile = getRoleWorkspaceProfile(user);

  const directItems = useMemo(() => items.filter((i) => !i.isSection), [items]);
  const pillarGroups = useMemo(
    () => groupChildren(items.flatMap((i) => i.children ?? [])),
    [items],
  );

  const [scopeMode, setScopeMode] = useState<SidebarScopeMode>(() => readScopeModeForRole(roleId));
  const [navFilter, setNavFilter] = useState("");
  const [openGroups, setOpenGroups] = useState<Set<string>>(() =>
    readOpenGroupsForRole(roleId, roleProfile.defaultOpenGroups),
  );

  useEffect(() => {
    setScopeMode(readScopeModeForRole(roleId));
    setOpenGroups(readOpenGroupsForRole(roleId, roleProfile.defaultOpenGroups));
    setNavFilter("");
  }, [roleId, roleProfile.defaultOpenGroups]);

  const { groups, totalPermittedCount, visibleCount, hiddenByFocusCount } = useMemo(
    () => filterNavGroupsForRole(pillarGroups, roleId, scopeMode, navFilter, baseView(router.view)),
    [pillarGroups, roleId, scopeMode, navFilter, router.view],
  );

  const isActive = (href?: string) => !!href && baseView(router.view) === baseView(href);

  useEffect(() => {
    const owner = groups.find((g) => g.items.some((c) => isActive(c.href)));
    if (!owner) return;
    setOpenGroups((prev) => (prev.has(owner.label) ? prev : new Set([...prev, owner.label])));
  }, [router.view, groups]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`${OPEN_GROUPS_KEY_PREFIX}${roleId}`, JSON.stringify([...openGroups]));
      window.localStorage.setItem(`${SCOPE_MODE_KEY_PREFIX}${roleId}`, scopeMode);
    } catch {
      /* ignore storage errors */
    }
  }, [openGroups, scopeMode, roleId]);

  const toggleGroup = (label: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  const go = (href?: string) => {
    if (!href) return;
    const { view, params } = parseHref(href);
    navigate(view, params);
  };

  const isFiltering = navFilter.trim().length > 0;

  if (sidebarCollapsed) {
    return (
      <aside className="fixed start-0 top-0 z-40 hidden h-dvh w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-e bg-sidebar py-3 md:flex">
        <Button variant="ghost" size="icon" onClick={() => setSidebarCollapsed(false)} aria-label="Expand sidebar">
          <PanelLeftOpen className="h-4 w-4" />
        </Button>
        {groups.map((group) => {
          const Icon = group.icon;
          const active = group.items.some((c) => isActive(c.href));
          return (
            <Button
              key={group.label}
              variant={active ? "secondary" : "ghost"}
              size="icon"
              className="h-9 w-9"
              onClick={() => go(group.items[0]?.href)}
              title={`${group.label} (${group.items.length})`}
              aria-label={group.label}
            >
              <Icon className="h-4 w-4" />
            </Button>
          );
        })}
        {directItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <Button
              key={`${item.id}-${idx}`}
              variant={isActive(item.effectiveHref) ? "secondary" : "ghost"}
              size="icon"
              className="h-9 w-9"
              onClick={() => go(item.effectiveHref)}
              title={item.label}
              aria-label={item.label}
            >
              {Icon ? <Icon className="h-4 w-4" /> : <span className="text-xs">{item.label.slice(0, 1)}</span>}
            </Button>
          );
        })}
        <div className="mt-auto pt-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-muted-foreground hover:text-foreground"
            onClick={openRoleGuideSheet}
            title="Role & Access Guide"
            aria-label="Open role and access guide"
          >
            <Compass className="h-4 w-4" />
          </Button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="fixed start-0 top-0 z-40 hidden h-dvh w-64 shrink-0 flex-col border-e bg-sidebar md:flex">
      {/* Role Header */}
      <div className="flex h-14 items-center justify-between gap-2 border-b border-border/70 px-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{roleProfile.title}</p>
          <p className="truncate text-[11px] text-muted-foreground">{roleProfile.accessLevel}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={openRoleGuideSheet}
          className="h-7 shrink-0 gap-1 whitespace-nowrap px-2 text-[11px] text-muted-foreground hover:text-foreground"
          title="Open Role & Access Guide"
        >
          <Compass className="h-3.5 w-3.5" />
          Guide
        </Button>
      </div>

      {/* Brand */}
      <button
        type="button"
        onClick={() => navigate("super-overview")}
        className="flex w-full items-center gap-2.5 border-b border-border/60 px-3 py-2.5 text-start transition-colors hover:bg-sidebar-accent/40"
      >
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
          style={{ background: tenant.branding.primaryColor }}
        >
          {tenant.branding.initials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-sidebar-foreground">{tenant.branding.name}</p>
          {tenant.branding.tagline ? (
            <p className="truncate text-[11px] text-muted-foreground">{tenant.branding.tagline}</p>
          ) : null}
        </div>
      </button>

      {/* Filter & Density Switch */}
      <div className="space-y-2 border-b border-border/60 px-2.5 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
            placeholder="Filter menu…"
            aria-label="Filter navigation menu"
            className="h-8 w-full rounded-md border border-border/70 bg-background/80 ps-8 pe-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {isFiltering ? (
            <button
              type="button"
              onClick={() => setNavFilter("")}
              aria-label="Clear menu filter"
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted/80 p-0.5 text-[11px]" role="group" aria-label="Sidebar view density">
          <button
            type="button"
            onClick={() => setScopeMode("focused")}
            className={cn(
              "rounded px-2 py-1 font-medium whitespace-nowrap transition-colors",
              scopeMode === "focused" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {roleId === "super-admin" ? "Essential" : "My Role"}
          </button>
          <button
            type="button"
            onClick={() => setScopeMode("all")}
            className={cn(
              "rounded px-2 py-1 font-medium whitespace-nowrap tabular-nums transition-colors",
              scopeMode === "all" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            All ({totalPermittedCount})
          </button>
        </div>
      </div>

      {/* 6-Pillar Navigation */}
      <nav aria-label="Main" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
        {groups.length === 0 && directItems.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs font-medium text-foreground">No matching views</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Try another keyword or clear the filter.</p>
            {isFiltering ? (
              <Button size="sm" variant="outline" className="mt-3 h-7 text-xs" onClick={() => setNavFilter("")}>
                Clear filter
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-0.5">
            {directItems.map((item, idx) => {
              const Icon = item.icon;
              const active = isActive(item.effectiveHref);
              return (
                <li key={`${item.id}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => go(item.effectiveHref)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                    )}
                  >
                    {Icon ? <Icon className="h-4 w-4 shrink-0" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />}
                    <span className="flex-1 truncate text-start">{item.termKey ? t(item.termKey) : item.label}</span>
                    {item.badge ? <Badge variant={active ? "secondary" : "outline"} className="h-4 px-1 text-[9px]">{item.badge}</Badge> : null}
                  </button>
                </li>
              );
            })}
            {groups.map((group) => {
              const Icon = group.icon;
              const active = group.items.some((c) => isActive(c.href));
              const open = isFiltering ? true : openGroups.has(group.label);
              return (
                <li key={group.label}>
                  <Collapsible open={open} onOpenChange={() => toggleGroup(group.label)}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        aria-expanded={open}
                        className={cn(
                          "group flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                          active
                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
                        )}
                      >
                        <Icon className={cn("h-4 w-4 shrink-0", active ? "opacity-100" : "opacity-70 group-hover:opacity-100")} />
                        <span className="flex-1 truncate text-start">{group.label}</span>
                        <span className="text-[11px] tabular-nums text-muted-foreground/75">{group.items.length}</span>
                        <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 opacity-50 transition-transform rtl:rotate-180", open && "rotate-90 rtl:rotate-90", active && "opacity-100")} />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ul className="ms-3.5 mt-0.5 space-y-0.5 border-s border-border/60 ps-2">
                        {group.items.map((c, idx) => {
                          const CIcon = c.icon;
                          const cActive = isActive(c.href);
                          return (
                            <li key={`${c.id}-${idx}`}>
                              <button
                                type="button"
                                onClick={() => go(c.href)}
                                aria-current={cActive ? "page" : undefined}
                                className={cn(
                                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors",
                                  cActive
                                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
                                )}
                              >
                                {CIcon ? <CIcon className="h-3.5 w-3.5 shrink-0" /> : <span className="h-1 w-1 rounded-full bg-current opacity-60" />}
                                <span className="flex-1 truncate text-start">{resolveTermsInString(c.label, tenant)}</span>
                                {c.badge ? <Badge variant="secondary" className="h-4 px-1 text-[9px]">{c.badge}</Badge> : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </CollapsibleContent>
                  </Collapsible>
                </li>
              );
            })}
          </ul>
        )}

        {!isFiltering && scopeMode === "focused" && hiddenByFocusCount > 0 ? (
          <div className="mt-3 border-t border-border/50 px-2 pt-2.5">
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-foreground"
            >
              <span>Show {hiddenByFocusCount} more tools</span>
              <span className="font-mono text-[10px] tabular-nums">{visibleCount}/{totalPermittedCount}</span>
            </button>
          </div>
        ) : null}
      </nav>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 px-2.5 py-2.5">
        <button
          type="button"
          onClick={openRoleGuideSheet}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-start transition-colors hover:bg-sidebar-accent/40"
          title={`${user.name} (${user.email}) — View Role Guide`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
            {user.initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-sidebar-foreground">{user.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{roleProfile.shortTitle}</p>
          </div>
        </button>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => setSidebarCollapsed(true)} aria-label="Collapse sidebar">
          <PanelLeftClose className="h-3.5 w-3.5" />
        </Button>
      </div>
    </aside>
  );
}
