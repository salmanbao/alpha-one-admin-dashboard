"use client";

/**
 * PFaaS Platform — Role-Aware Dynamic Sidebar
 *
 * Buckets manifest navigation by `group`, adapts automatically to the signed-in
 * role (Super Admin + 5 specialized sub-roles), provides Focus vs All scope
 * switching, and includes an inline quick-filter so operators never hunt
 * through 120+ links.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  CircleDot,
  Compass,
  CreditCard,
  Database,
  Key,
  Lock,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  Server,
  Settings2,
  ShieldAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { makeTermResolver, resolveTermsInString } from "@/lib/platform/terminology";
import {
  filterNavGroupsForRole,
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
  type SidebarScopeMode,
} from "@/lib/platform/role-workspace";
import type { NavigationItem, TenantContext } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { openRoleGuideSheet } from "./role-guide-sheet";

/** Used for children that declare no `group` (legacy / single-group lists). */
const FALLBACK_GROUP = "General";
/** Per-role open/closed state, so each role keeps a clean, uncluttered rail. */
const OPEN_GROUPS_KEY_PREFIX = "pfaas:navOpenGroups:v3:";
const SCOPE_MODE_KEY_PREFIX = "pfaas:navScopeMode:v2:";

/** One icon per manifest `group` label — 7 role-scoped Command Hubs. */
const GROUP_ICONS: Record<string, LucideIcon> = {
  "Command Center": Activity,
  "Tenants & Channels": Building2,
  "Fleet Risk & Compliance": ShieldAlert,
  "Treasury, Billing & Payouts": CreditCard,
  "Trading Infra & Releases": Server,
  "Platform Config & Ecosystem": Settings2,
  "Analytics, Content & Docs": BarChart3,
  // Legacy aliases kept for backwards-compatible callers
  "Tenant Management": Building2,
  Operations: Activity,
  Observability: Server,
  Infrastructure: Database,
  "Platform Config": Settings2,
  Security: Lock,
  Finance: CreditCard,
  Governance: Users,
  Developer: Key,
  Integrations: Plug,
  Analytics: BarChart3,
  "Content & Marketing": Megaphone,
  "Platform Docs": BookOpen,
};

/**
 * Parse a navigation href that may include a query string (e.g.
 * `"settings?tab=branding"`) into the view id + params object expected by
 * `navigate(view, params)`.
 */
export function parseHref(href: string): { view: string; params?: Record<string, string> } {
  const qIdx = href.indexOf("?");
  if (qIdx === -1) return { view: href };
  const view = href.slice(0, qIdx);
  const params: Record<string, string> = {};
  const search = new URLSearchParams(href.slice(qIdx + 1));
  search.forEach((v, k) => {
    params[k] = v;
  });
  return { view, params: Object.keys(params).length ? params : undefined };
}

/** Hrefs may carry `?query`; the router state never does. */
export const baseView = (href?: string) => (href ?? "").split("?")[0];

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavigationItem[];
}

/**
 * Bucket a section's children by their `group` label, preserving the
 * manifest's first-appearance order.
 */
export function groupChildren(children: NavigationItem[]): NavGroup[] {
  const order: string[] = [];
  const byLabel = new Map<string, NavigationItem[]>();
  for (const child of children) {
    const label = child.group?.trim() || FALLBACK_GROUP;
    if (!byLabel.has(label)) {
      byLabel.set(label, []);
      order.push(label);
    }
    byLabel.get(label)!.push(child);
  }
  return order.map((label) => ({
    label,
    icon: GROUP_ICONS[label] ?? CircleDot,
    items: byLabel.get(label)!,
  }));
}

function readOpenGroupsForRole(roleId: string, fallback: string[]): Set<string> {
  if (typeof window === "undefined") return new Set(fallback);
  try {
    const raw = window.localStorage.getItem(`${OPEN_GROUPS_KEY_PREFIX}${roleId}`);
    if (!raw) return new Set(fallback);
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set(fallback);
  } catch {
    return new Set(fallback);
  }
}

function readScopeModeForRole(roleId: string): SidebarScopeMode {
  const defaultMode: SidebarScopeMode = "focused";
  if (typeof window === "undefined") return defaultMode;
  try {
    const raw = window.localStorage.getItem(`${SCOPE_MODE_KEY_PREFIX}${roleId}`);
    if (raw === "all" || raw === "focused") return raw;
    return defaultMode;
  } catch {
    return defaultMode;
  }
}

export function Sidebar() {
  const { runtime, router, navigate, sidebarCollapsed, setSidebarCollapsed, tenant, user } = usePlatform();
  const t = makeTermResolver(tenant);
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);
  const roleId = resolvePlatformRoleId(user);
  const roleProfile = getRoleWorkspaceProfile(user);

  const directItems = useMemo(() => items.filter((i) => !i.isSection), [items]);
  const rawGroups = useMemo(
    () => groupChildren(items.flatMap((i) => i.children ?? [])),
    [items],
  );

  const [scopeMode, setScopeMode] = useState<SidebarScopeMode>(() => readScopeModeForRole(roleId));
  const [navFilter, setNavFilter] = useState("");
  const [openGroups, setOpenGroups] = useState<Set<string>>(() =>
    readOpenGroupsForRole(roleId, roleProfile.defaultOpenGroups),
  );

  // Sync sidebar open groups & scope mode cleanly whenever the active role changes
  useEffect(() => {
    setScopeMode(readScopeModeForRole(roleId));
    setOpenGroups(readOpenGroupsForRole(roleId, roleProfile.defaultOpenGroups));
    setNavFilter("");
  }, [roleId, roleProfile.defaultOpenGroups]);

  const { groups, totalPermittedCount, visibleCount, hiddenByFocusCount } = useMemo(
    () => filterNavGroupsForRole(rawGroups, roleId, scopeMode, navFilter, baseView(router.view)),
    [rawGroups, roleId, scopeMode, navFilter, router.view],
  );

  const isActive = (href?: string) => !!href && baseView(router.view) === baseView(href);

  // Ensure the group containing the active route is always expanded
  useEffect(() => {
    const owner = groups.find((g) => g.items.some((c) => isActive(c.href)));
    if (!owner) return;
    setOpenGroups((prev) => (prev.has(owner.label) ? prev : new Set([...prev, owner.label])));
  }, [router.view, groups]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`${OPEN_GROUPS_KEY_PREFIX}${roleId}`, JSON.stringify([...openGroups]));
    } catch {
      /* ignore storage errors */
    }
  }, [openGroups, roleId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`${SCOPE_MODE_KEY_PREFIX}${roleId}`, scopeMode);
    } catch {
      /* ignore storage errors */
    }
  }, [scopeMode, roleId]);

  const toggleGroup = (label: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  const go = (href: string | undefined) => {
    if (!href) return;
    const { view, params } = parseHref(href);
    navigate(view, params);
  };

  const isFiltering = navFilter.trim().length > 0;

  if (sidebarCollapsed) {
    return (
      <aside className="fixed start-0 top-0 z-40 hidden h-dvh w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-e bg-sidebar py-3 md:flex">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSidebarCollapsed(false)}
          aria-label="Expand sidebar"
        >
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
          const active = isActive(item.effectiveHref);
          return (
            <Button
              key={`${item.id}-${idx}`}
              variant={active ? "secondary" : "ghost"}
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
      <SidebarHeader
        roleTitle={roleProfile.title}
        accessLevel={roleProfile.accessLevel}
        onOpenGuide={openRoleGuideSheet}
      />

      <SidebarBrand
        tenantName={tenant.branding.name}
        tagline={tenant.branding.tagline}
        initials={tenant.branding.initials}
        primaryColor={tenant.branding.primaryColor}
        onHome={() => navigate("super-overview")}
      />

      {/* Navigation controls: inline quick-filter + Focus vs All segmented switch */}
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

        <div
          className="grid grid-cols-2 gap-1 rounded-md bg-muted/80 p-0.5 text-[11px]"
          role="group"
          aria-label="Sidebar view density"
        >
          <button
            type="button"
            onClick={() => setScopeMode("focused")}
            className={cn(
              "rounded px-2 py-1 font-medium whitespace-nowrap transition-colors",
              scopeMode === "focused"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {roleId === "super-admin" ? "Essential" : "My Role"}
          </button>
          <button
            type="button"
            onClick={() => setScopeMode("all")}
            className={cn(
              "rounded px-2 py-1 font-medium whitespace-nowrap transition-colors tabular-nums",
              scopeMode === "all"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            All ({totalPermittedCount})
          </button>
        </div>
      </div>

      <nav aria-label="Main" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
        {groups.length === 0 && directItems.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs font-medium text-foreground">No matching views</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Try a different keyword or clear the menu filter.
            </p>
            {isFiltering ? (
              <Button
                size="sm"
                variant="outline"
                className="mt-3 h-7 text-xs"
                onClick={() => setNavFilter("")}
              >
                Clear filter
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-0.5">
            {directItems.map((item, idx) => (
              <SidebarLeaf
                key={`${item.id}-${idx}`}
                href={item.effectiveHref}
                label={item.termKey ? t(item.termKey) : item.label}
                icon={item.icon}
                active={isActive(item.effectiveHref)}
                badge={item.badge}
                onClick={go}
              />
            ))}
            {groups.map((group) => (
              <SidebarGroup
                key={group.label}
                group={group}
                open={isFiltering ? true : openGroups.has(group.label)}
                onToggle={() => toggleGroup(group.label)}
                tenant={tenant}
                isActive={isActive}
                go={go}
              />
            ))}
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

      <SidebarFooter
        userName={user.name}
        userEmail={user.email}
        userInitials={user.initials}
        roleTitle={roleProfile.shortTitle}
        onOpenGuide={openRoleGuideSheet}
        onCollapse={() => setSidebarCollapsed(true)}
      />
    </aside>
  );
}

function SidebarHeader({
  roleTitle,
  accessLevel,
  onOpenGuide,
}: {
  roleTitle: string;
  accessLevel: string;
  onOpenGuide: () => void;
}) {
  return (
    <div className="flex h-14 items-center justify-between gap-2 border-b border-border/70 px-3">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-foreground">{roleTitle}</p>
        <p className="truncate text-[11px] text-muted-foreground">{accessLevel}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onOpenGuide}
        className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
        title="Open Role & Access Guide"
      >
        <Compass className="h-3.5 w-3.5" />
        Guide
      </Button>
    </div>
  );
}

function SidebarBrand({
  tenantName,
  tagline,
  initials,
  primaryColor,
  onHome,
}: {
  tenantName: string;
  tagline?: string;
  initials: string;
  primaryColor: string;
  onHome: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onHome}
      className="flex w-full items-center gap-2.5 border-b border-border/60 px-3 py-2.5 text-start transition-colors hover:bg-sidebar-accent/40"
    >
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
        style={{ background: primaryColor }}
      >
        {initials}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-sidebar-foreground">{tenantName}</p>
        {tagline ? (
          <p className="truncate text-[11px] text-muted-foreground">{tagline}</p>
        ) : null}
      </div>
    </button>
  );
}

/**
 * One manifest `group` rendered as a collapsible section.
 */
function SidebarGroup({
  group,
  open,
  onToggle,
  tenant,
  isActive,
  go,
}: {
  group: NavGroup;
  open: boolean;
  onToggle: () => void;
  tenant: Pick<TenantContext, "terminology"> | undefined;
  isActive: (href?: string) => boolean;
  go: (href: string | undefined) => void;
}) {
  const Icon = group.icon;
  const active = group.items.some((c) => isActive(c.href));

  return (
    <li>
      <Collapsible open={open} onOpenChange={onToggle}>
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
            <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "opacity-100" : "opacity-70 group-hover:opacity-100")} />
            <span className="flex-1 truncate text-start">{group.label}</span>
            <span className="text-[11px] tabular-nums text-muted-foreground/75">
              {group.items.length}
            </span>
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
                    {c.badge ? (
                      <Badge variant="secondary" className="h-4 px-1 text-[9px]">{c.badge}</Badge>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function SidebarLeaf({
  href,
  label,
  icon,
  active,
  badge,
  onClick,
}: {
  href?: string;
  label: string;
  icon?: NavigationItem["icon"];
  active: boolean;
  badge?: string;
  onClick: (href: string | undefined) => void;
}) {
  const Icon = icon;
  return (
    <li>
      <button
        type="button"
        onClick={() => onClick(href)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
        )}
      >
        {Icon ? (
          <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "opacity-100" : "opacity-70 group-hover:opacity-100")} />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
        )}
        <span className="flex-1 truncate text-start">{label}</span>
        {badge ? (
          <Badge variant={active ? "secondary" : "outline"} className="h-4 px-1 text-[9px]">{badge}</Badge>
        ) : null}
      </button>
    </li>
  );
}

function SidebarFooter({
  userName,
  userEmail,
  userInitials,
  roleTitle,
  onOpenGuide,
  onCollapse,
}: {
  userName: string;
  userEmail: string;
  userInitials: string;
  roleTitle: string;
  onOpenGuide: () => void;
  onCollapse: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border/70 px-2.5 py-2.5">
      <button
        type="button"
        onClick={onOpenGuide}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-start transition-colors hover:bg-sidebar-accent/40"
        title={`${userName} (${userEmail}) — View Role Guide`}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
          {userInitials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-sidebar-foreground">{userName}</p>
          <p className="truncate text-[11px] text-muted-foreground">{roleTitle}</p>
        </div>
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0"
        onClick={onCollapse}
        aria-label="Collapse sidebar"
      >
        <PanelLeftClose className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
