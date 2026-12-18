"use client";

/**
 * PFaaS Platform — Dynamic Sidebar
 *
 * Spec sections 9, 17, 18, 48. Sidebar is generated dynamically from the
 * module registry navigation engine. Supports collapse, mobile sheet,
 * section grouping, active highlighting.
 *
 * IA (platform-admin): the super-admin manifest declares ONE navigation
 * section ("Platform") whose ~83 children each carry a `group` label
 * (Tenant Management, Operations, Observability, …). Rendering that as a
 * single accordion produced an 83-row list whose only structure was
 * non-interactive `role="separator"` divs, plus a collapsed rail that
 * rendered `items.slice(0, 10)` — with a single top-level item that is one
 * icon, i.e. the rail was effectively empty.
 *
 * This component buckets the section's children by `group` and renders each
 * bucket as its own collapsible, so:
 *   • every group opens/closes independently, and its state persists
 *   • the group holding the active route auto-opens
 *   • the collapsed rail exposes one icon per group, with a tooltip
 *
 * `resolveNavigation()` is deliberately untouched, so breadcrumbs, the
 * command menu and global search keep their existing contract.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  CircleDot,
  CreditCard,
  Database,
  Key,
  Lock,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Server,
  Settings2,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { makeTermResolver, resolveTermsInString } from "@/lib/platform/terminology";
import type { NavigationItem, TenantContext } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";

/** Used for children that declare no `group` (legacy / single-group lists). */
const FALLBACK_GROUP = "General";
/** Per-operator open/closed state, so the rail survives F5. */
const OPEN_GROUPS_KEY = "pfaas:navOpenGroups:v2";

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
 * `navigate(view, params)`. Lets sidebar items deep-link to a specific
 * tab/section without requiring a separate `params` field on
 * NavigationItem. Hrefs without `?` are passed through unchanged.
 */
export function parseHref(href: string): { view: string; params?: Record<string, string> } {
  const qIdx = href.indexOf("?");
  if (qIdx === -1) return { view: href };
  const view = href.slice(0, qIdx);
  const params: Record<string, string> = {};
  const search = new URLSearchParams(href.slice(qIdx + 1));
  search.forEach((v, k) => { params[k] = v; });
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
 * manifest's first-appearance order (which is the intended reading order:
 * Tenant Management → Operations → Observability → …).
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

function readOpenGroups(): Set<string> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OPEN_GROUPS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : null;
  } catch {
    return null;
  }
}

export function Sidebar() {
  const { runtime, router, navigate, sidebarCollapsed, setSidebarCollapsed, tenant, user } = usePlatform();
  const t = makeTermResolver(tenant);
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);

  // Sections become groups; direct links (no children) stay top-level.
  const directItems = useMemo(() => items.filter((i) => !i.isSection), [items]);
  const groups = useMemo(
    () => groupChildren(items.flatMap((i) => i.children ?? [])),
    [items],
  );

  // Open state: persisted if the operator has already toggled something,
  // otherwise everything starts open (a 13-group rail with all groups shut
  // would look empty on first run).
  const [openGroups, setOpenGroups] = useState<Set<string>>(
    () => readOpenGroups() ?? new Set(groups.map((g) => g.label)),
  );

  const isActive = (href?: string) =>
    !!href && baseView(router.view) === baseView(href);

  // The group holding the active route must never be the one that is shut —
  // otherwise a deep link (or a notification jump) lands on a blank page.
  // Deliberate sync from external state; only fires when the view changes.
  useEffect(() => {
    const owner = groups.find((g) => g.items.some((c) => isActive(c.href)));
    if (!owner) return;
    setOpenGroups((prev) => (prev.has(owner.label) ? prev : new Set([...prev, owner.label])));
  }, [router.view, groups]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify([...openGroups]));
    } catch {
      /* storage full / private mode — nav state is best-effort */
    }
  }, [openGroups]);

  const toggleGroup = (label: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  // Wrapper that accepts hrefs with optional `?key=value` query strings
  // (e.g. "settings?tab=branding") and forwards the parsed params to
  // navigate(view, params).
  const go = (href: string | undefined) => {
    if (!href) return;
    const { view, params } = parseHref(href);
    navigate(view, params);
  };

  if (sidebarCollapsed) {
    return (
      <aside className="hidden md:flex h-dvh w-14 shrink-0 flex-col items-center gap-1 border-r bg-sidebar py-3 fixed top-0 left-0 z-40 overflow-y-auto">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSidebarCollapsed(false)}
          aria-label="Expand sidebar"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </Button>
        {/* One icon per group (was `items.slice(0, 10)` — one icon total). */}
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
              title={group.label}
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
      </aside>
    );
  }

  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-sidebar fixed top-0 left-0 z-40 h-dvh overflow-y-auto">
      <SidebarHeader />
      <SidebarBrand tenantName={tenant.branding.name} tagline={tenant.branding.tagline} initials={tenant.branding.initials} primaryColor={tenant.branding.primaryColor} />
      <nav aria-label="Main" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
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
              open={openGroups.has(group.label)}
              onToggle={() => toggleGroup(group.label)}
              tenant={tenant}
              isActive={isActive}
              go={go}
            />
          ))}
        </ul>
      </nav>
      <SidebarFooter userName={user.name} userEmail={user.email} userInitials={user.initials} roleName={user.roles[0]} onCollapse={() => setSidebarCollapsed(true)} />
    </aside>
  );
}

function SidebarHeader() {
  return (
    <div className="flex h-14 items-center justify-between border-b border-border/70 px-3">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Super Admin
      </span>
    </div>
  );
}

function SidebarBrand({
  tenantName,
  tagline,
  initials,
  primaryColor,
}: {
  tenantName: string;
  tagline?: string;
  initials: string;
  primaryColor: string;
}) {
  return (
    <div className="flex items-center gap-3 border-b px-3 py-3">
      <div
        className="flex h-9 w-9 items-center justify-center rounded-md text-sm font-bold text-white"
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
    </div>
  );
}

/**
 * One manifest `group` rendered as a collapsible section. Replaces the old
 * `role="separator"` div, which labelled a run of rows but could neither be
 * focused nor collapsed.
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
            aria-expanded={open}
            className={cn(
              "group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "opacity-100" : "opacity-70 group-hover:opacity-100")} />
            <span className="flex-1 text-left">{group.label}</span>
            <span className="text-[10px] tabular-nums text-muted-foreground/70">
              {group.items.length}
            </span>
            <ChevronRight className={cn("h-3.5 w-3.5 opacity-50 transition-transform", open && "rotate-90", active && "opacity-100")} />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="ml-4 mt-0.5 space-y-0.5 border-l pl-2">
            {group.items.map((c, idx) => {
              const CIcon = c.icon;
              const cActive = isActive(c.href);
              return (
                <li key={`${c.id}-${idx}`}>
                  <button
                    onClick={() => go(c.href)}
                    aria-current={cActive ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors",
                      cActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
                    )}
                  >
                    {CIcon ? <CIcon className="h-3.5 w-3.5" /> : <span className="h-1 w-1 rounded-full bg-current opacity-60" />}
                    <span className="flex-1 text-left">{resolveTermsInString(c.label, tenant)}</span>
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

/** Top-level link with no children (none in the platform manifest today). */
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
        onClick={() => onClick(href)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
        )}
      >
        {active ? (
          <span className="absolute inset-y-1 left-0 w-0.5 rounded-r-full bg-sidebar-primary-foreground" />
        ) : null}
        {Icon ? (
          <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "opacity-100" : "opacity-70 group-hover:opacity-100")} />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
        )}
        <span className="flex-1 truncate text-left">{label}</span>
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
  roleName,
  onCollapse,
}: {
  userName: string;
  userEmail: string;
  userInitials: string;
  roleName?: string;
  onCollapse: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-t px-2 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
          {userInitials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-sidebar-foreground">{userName}</p>
          <p className="truncate text-[10px] text-muted-foreground">{roleName ? roleName.replace("-", " ") : userEmail}</p>
        </div>
      </div>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onCollapse} aria-label="Collapse sidebar">
        <PanelLeftClose className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
