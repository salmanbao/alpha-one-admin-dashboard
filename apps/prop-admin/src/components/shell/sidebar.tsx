"use client";

/**
 * PFaaS Platform — Dynamic Sidebar (Prop Firm Admin)
 *
 * Role-aware sidebar with:
 * - Instant search filter across all permitted modules & sub-pages
 * - Focused vs. All Tools mode for Prop Firm Admins to cut visual clutter
 * - Smart collapsible expansion (only active + primary role sections open by default)
 * - Direct Overview home item and Role Workspace Guide launcher
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  getTenantArchetypeVersion,
  inferPropFirmType,
  isPropAdminViewEnabledForTenant,
  mapPropFirmTypeToArchetype,
  readTenantArchetypeConfig,
  subscribeTenantArchetypeConfig,
} from "@pfaas/platform-core";
import {
  ChevronRight,
  Compass,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from "lucide-react";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { resolveNavigation, type ResolvedNavigation } from "@/lib/platform/navigation-engine";
import { useNavBadges } from "@/lib/platform/nav-badges";
import { users as allDemoUsers } from "@/lib/platform/mock-data";
import {
  countSidebarItems,
  filterSidebarNavForRole,
  getPropRoleWorkspaceProfile,
  getSwitchablePropAdminUsers,
  groupSidebarNavItems,
  resolvePropRoleId,
} from "@/lib/platform/prop-role-workspace";
import { makeTermResolver, plural, resolveTermsInString, type TermKey } from "@/lib/platform/terminology";
import type { TenantContext } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { toast } from "@/hooks/use-toast";
import { formatRoleLabel } from "./topbar-helpers";
import { openPropRoleGuide } from "./role-guide-sheet";

type TermFn = (k: TermKey) => string;

function parseHref(href: string): { view: string; params?: Record<string, string> } {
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

export function Sidebar() {
  const { runtime, router, navigate, sidebarCollapsed, setSidebarCollapsed, tenant, user } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const t = makeTermResolver(tenant);
  const roleId = resolvePropRoleId(user.roles[0]);
  const roleProfile = getPropRoleWorkspaceProfile(roleId);

  const [query, setQuery] = useState("");
  const [focusedMode, setFocusedMode] = useState(true);

  const personaUsers = useMemo(() => {
    const { currentFirmUsers, otherFirmUsers } = getSwitchablePropAdminUsers(allDemoUsers, tenant.id);
    const combined = [...currentFirmUsers, ...otherFirmUsers];
    const byRole = new Map<string, (typeof combined)[number]>();
    for (const u of combined) {
      const r = resolvePropRoleId(u.roles[0]);
      if (!byRole.has(r)) byRole.set(r, u);
    }
    return Array.from(byRole.entries()).slice(0, 5);
  }, [tenant.id]);

  const archetypeVersion = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );

  const rawNavItems = useMemo(() => resolveNavigation(runtime), [runtime]);
  const allItems = useMemo(() => {
    void archetypeVersion;
    const primaryArch = mapPropFirmTypeToArchetype(
      tenant.firmType ?? inferPropFirmType(tenant),
    );
    const archConfig = readTenantArchetypeConfig(tenant.id, primaryArch);

    return rawNavItems
      .map((item) => {
        if (!item.children || item.children.length === 0) {
          const href = item.effectiveHref ?? item.href;
          if (href && !isPropAdminViewEnabledForTenant(href, archConfig)) {
            return null;
          }
          return item;
        }
        const filteredChildren = item.children.filter(
          (child) => !child.href || isPropAdminViewEnabledForTenant(child.href, archConfig),
        );
        if (filteredChildren.length === 0) return null;
        return {
          ...item,
          children: filteredChildren,
          effectiveHref: item.href ?? filteredChildren[0]?.href,
        };
      })
      .filter((item): item is ResolvedNavigation => item !== null);
  }, [rawNavItems, tenant, archetypeVersion]);

  const filteredRaw = useMemo(
    () =>
      filterSidebarNavForRole({
        items: allItems,
        roleSlug: roleId,
        activeView: router.view,
        query,
        focusedMode,
        resolveLabel: (raw) => resolveTermsInString(raw, tenant),
      }),
    [allItems, roleId, router.view, query, focusedMode, tenant],
  );

  const items: ResolvedNavigation[] = useMemo(
    () =>
      filteredRaw.map((item) => ({
        ...item,
        isSection: (item.children?.length ?? 0) > 0,
        effectiveHref: item.href ?? item.children?.[0]?.href,
      })),
    [filteredRaw],
  );

  const groupedItems = useMemo(() => groupSidebarNavItems(items), [items]);
  const showOperationalGroups = !query.trim() && groupedItems.length > 1;

  const allCounts = useMemo(
    () => countSidebarItems(allItems, { includeOverview: true }),
    [allItems],
  );
  const focusedPreviewItems = useMemo(
    () =>
      roleId === "prop-admin"
        ? filterSidebarNavForRole({
            items: allItems,
            roleSlug: roleId,
            activeView: router.view,
            query: "",
            focusedMode: true,
            resolveLabel: (raw) => resolveTermsInString(raw, tenant),
          })
        : allItems,
    [allItems, roleId, router.view, tenant],
  );
  const focusedCounts = useMemo(
    () => countSidebarItems(focusedPreviewItems, { includeOverview: true }),
    [focusedPreviewItems],
  );
  const visibleCounts = useMemo(
    () => countSidebarItems(items, { includeOverview: !query.trim() }),
    [items, query],
  );

  const hiddenByFocusCount =
    roleId === "prop-admin" && focusedMode && !query.trim()
      ? Math.max(0, allItems.length - items.length)
      : 0;

  const go = (href: string | undefined) => {
    if (!href) return;
    const { view, params } = parseHref(href);
    navigate(view, params);
  };

  if (sidebarCollapsed) {
    return (
      <aside className="fixed start-0 top-0 z-40 hidden h-dvh w-14 shrink-0 flex-col items-center gap-1.5 overflow-y-auto border-e bg-sidebar py-3 md:flex">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSidebarCollapsed(false)}
          aria-label="Expand sidebar"
          title="Expand sidebar (B)"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </Button>
        <Button
          variant={router.view === "overview" ? "secondary" : "ghost"}
          size="icon"
          className="h-9 w-9"
          onClick={() => navigate("overview")}
          aria-label="Overview"
          title="Overview"
        >
          <LayoutDashboard className="h-4 w-4" />
        </Button>
        {items.map((item, idx) => {
          const Icon = item.icon;
          const active =
            router.view === item.effectiveHref?.split("?")[0] ||
            (item.children?.some((c) => router.view === c.href?.split("?")[0]) ?? false);
          return (
            <Button
              key={`${item.id}-${idx}`}
              variant={active ? "secondary" : "ghost"}
              size="icon"
              className="h-9 w-9"
              onClick={() => go(item.effectiveHref)}
              aria-label={resolveTermsInString(item.label, tenant)}
              title={resolveTermsInString(item.label, tenant)}
            >
              {Icon ? <Icon className="h-4 w-4" /> : <span className="text-xs">{item.label.slice(0, 1)}</span>}
            </Button>
          );
        })}
        <div className="mt-auto pt-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={openPropRoleGuide}
            aria-label="Open role workspace guide"
            title="Role Workspace Guide"
          >
            <Compass className="h-4 w-4" />
          </Button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="fixed start-0 top-0 z-40 hidden h-dvh w-60 shrink-0 flex-col border-e bg-sidebar md:flex">
      <SidebarBrand
        tenantName={tenant.branding.name}
        roleLabel={roleProfile.label}
        initials={tenant.branding.initials}
        primaryColor={tenant.branding.primaryColor}
        onHome={() => navigate("overview")}
      />

      {/* 5-Persona Role Desk Quick-Switcher + Filter + Focused / All toggle */}
      <div className="space-y-2 border-b px-2.5 py-2.5">
        {personaUsers.length > 1 ? (
          <div
            data-testid="prop-persona-switcher"
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Operator desk persona"
          >
            {personaUsers.map(([personaRole, personaUser]) => {
              const activePersona = roleId === personaRole;
              const shortLabel =
                personaRole === "prop-admin"
                  ? "Admin"
                  : personaRole === "risk-manager"
                    ? "Risk"
                    : personaRole === "finance-payouts"
                      ? "Payouts"
                      : personaRole === "kyc-compliance"
                        ? "KYC"
                        : "Support";
              return (
                <button
                  key={personaRole}
                  type="button"
                  onClick={() => {
                    switchUser(personaUser);
                    const profile = getPropRoleWorkspaceProfile(personaUser.roles[0]);
                    toast({
                      title: `Switched to ${profile.label} Desk`,
                      description: `Operating as ${personaUser.name} · navigation & queues scoped automatically.`,
                    });
                  }}
                  aria-pressed={activePersona}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors",
                    activePersona
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/70 bg-background/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter menu…"
            aria-label="Filter navigation menu"
            className="h-8 bg-background/80 ps-8 pe-7 text-xs"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear navigation filter"
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {roleId === "prop-admin" ? (
          <div
            className="grid grid-cols-2 gap-1 rounded-md border bg-muted/40 p-0.5"
            role="group"
            aria-label="Navigation density"
          >
            <button
              type="button"
              onClick={() => setFocusedMode(true)}
              aria-pressed={focusedMode}
              className={cn(
                "rounded px-1.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors tabular-nums",
                focusedMode
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Focused ({focusedCounts.viewCount})
            </button>
            <button
              type="button"
              onClick={() => setFocusedMode(false)}
              aria-pressed={!focusedMode}
              className={cn(
                "rounded px-1.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors tabular-nums",
                !focusedMode
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({allCounts.viewCount})
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
            <span className="truncate">{roleProfile.accessScope}</span>
            <button
              type="button"
              onClick={openPropRoleGuide}
              className="shrink-0 font-medium text-primary hover:underline"
            >
              Role guide
            </button>
          </div>
        )}
      </div>

      <nav aria-label="Main" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
        <ul className="space-y-0.5">
          {!query.trim() ? (
            <li>
              <button
                type="button"
                onClick={() => navigate("overview")}
                className={cn(
                  "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
                  router.view === "overview"
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                )}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate text-start">Overview</span>
              </button>
            </li>
          ) : null}

          {items.length === 0 ? (
            <li className="px-2.5 py-6 text-center text-xs text-muted-foreground">
              No menu items match &ldquo;{query}&rdquo;.
            </li>
          ) : showOperationalGroups ? (
            groupedItems.map((group) => (
              <li key={group.id} className="pt-2.5 first:pt-1.5">
                <p className="mb-1 select-none px-2.5 text-[11px] font-medium text-muted-foreground/75">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item, idx) => (
                    <SidebarItem
                      key={`${roleId}-${item.id}-${idx}`}
                      item={item}
                      t={t}
                      tenant={tenant}
                      forceOpen={false}
                      defaultOpen={roleProfile.defaultExpandedNavIds.includes(item.id)}
                    />
                  ))}
                </ul>
              </li>
            ))
          ) : (
            items.map((item, idx) => (
              <SidebarItem
                key={`${roleId}-${item.id}-${idx}`}
                item={item}
                t={t}
                tenant={tenant}
                forceOpen={query.trim().length > 0}
                defaultOpen={roleProfile.defaultExpandedNavIds.includes(item.id)}
              />
            ))
          )}
        </ul>

        {hiddenByFocusCount > 0 ? (
          <div className="mt-3 border-t border-border/50 px-2 pt-2.5">
            <button
              type="button"
              onClick={() => setFocusedMode(false)}
              className="flex w-full items-center justify-between rounded-md border border-dashed border-border/80 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <span>
                Show {hiddenByFocusCount} more module{hiddenByFocusCount === 1 ? "" : "s"}
              </span>
              <span className="font-mono text-[10px] tabular-nums">
                {visibleCounts.viewCount}/{allCounts.viewCount}
              </span>
            </button>
          </div>
        ) : null}
      </nav>

      <SidebarFooter
        userName={user.name}
        userEmail={user.email}
        userInitials={user.initials}
        roleName={user.roles[0]}
        onCollapse={() => setSidebarCollapsed(true)}
      />
    </aside>
  );
}

function SidebarBrand({
  tenantName,
  roleLabel,
  initials,
  primaryColor,
  onHome,
}: {
  tenantName: string;
  roleLabel: string;
  initials: string;
  primaryColor: string;
  onHome: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onHome}
      className="flex h-14 w-full items-center gap-2.5 border-b border-border/70 px-3 text-start transition-colors hover:bg-sidebar-accent/30"
    >
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
        style={{ background: primaryColor }}
      >
        {initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-tight text-sidebar-foreground">
          {tenantName}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">{roleLabel}</p>
      </div>
    </button>
  );
}

function SidebarItem({
  item,
  t,
  tenant,
  forceOpen,
  defaultOpen,
}: {
  item: ResolvedNavigation;
  t: TermFn;
  tenant: Pick<TenantContext, "terminology"> | undefined;
  forceOpen: boolean;
  defaultOpen: boolean;
}) {
  const { router, navigate } = usePlatform();
  const navBadges = useNavBadges();
  const dynBadge = (href?: string): string | undefined => {
    const n = href ? navBadges.get(href.split("?")[0]) : undefined;
    return n !== undefined && n > 0 ? String(n) : undefined;
  };
  const go = (href: string | undefined) => {
    if (!href) return;
    const { view, params } = parseHref(href);
    navigate(view, params);
  };

  const active =
    router.view === item.effectiveHref?.split("?")[0] ||
    (item.children?.some((c) => router.view === c.href?.split("?")[0]) ?? false);

  const [open, setOpen] = useState(defaultOpen || active);

  // Automatically reveal the section containing the currently active route
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  const Icon = item.icon;
  const isExpanded = forceOpen || open;

  if (item.isSection) {
    // Roll up total pending badge count for collapsed parent visibility
    const childBadgeTotal = (item.children ?? []).reduce((sum, c) => {
      const n = c.href ? navBadges.get(c.href.split("?")[0]) : undefined;
      return sum + (n && n > 0 ? n : 0);
    }, 0);

    return (
      <li>
        <Collapsible open={isExpanded} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className={cn(
                "group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/75 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
              )}
            >
              {Icon ? (
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    active ? "opacity-100" : "opacity-70 group-hover:opacity-100",
                  )}
                />
              ) : null}
              <span className="flex-1 truncate text-start">
                {item.termKey
                  ? item.children?.length
                    ? plural(t(item.termKey))
                    : t(item.termKey)
                  : item.label}
              </span>
              {!isExpanded && childBadgeTotal > 0 ? (
                <span
                  title={`${childBadgeTotal} pending`}
                  aria-label={`${childBadgeTotal} pending`}
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300"
                >
                  {childBadgeTotal}
                </span>
              ) : item.badge ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                  {item.badge}
                </span>
              ) : null}
              <span
                title={`${item.children?.length ?? 0} ${item.children?.length === 1 ? "view" : "views"}`}
                className="text-[11px] tabular-nums text-muted-foreground/75"
              >
                {item.children?.length ?? 0}
              </span>
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 opacity-50 transition-transform rtl:rotate-180",
                  isExpanded && "rotate-90 rtl:rotate-90",
                  active && "opacity-100",
                )}
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="ms-4 mt-0.5 space-y-0.5 border-s ps-2">
              {(item.children ?? []).map((c, idx) => {
                const CIcon = c.icon;
                const cActive = router.view === c.href?.split("?")[0];
                const cBadge = dynBadge(c.href) ?? c.badge;
                const prev = idx > 0 ? item.children?.[idx - 1] : undefined;
                const showGroupHeader =
                  idx > 0 &&
                  typeof c.group === "string" &&
                  c.group.length > 0 &&
                  c.group !== prev?.group;
                return (
                  <li key={`${c.id}-${idx}`}>
                    {showGroupHeader ? (
                      <div
                        role="separator"
                        aria-label={c.group}
                        className="mb-1 mt-2.5 select-none px-2 text-start text-[11px] font-medium text-muted-foreground/80"
                      >
                        {c.group}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => go(c.href)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors",
                        cActive
                          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
                      )}
                    >
                      {CIcon ? (
                        <CIcon className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <span className="h-1 w-1 shrink-0 rounded-full bg-current opacity-60" />
                      )}
                      <span className="flex-1 truncate text-start">
                        {resolveTermsInString(c.label, tenant)}
                      </span>
                      {cBadge ? (
                        <span
                          title={`${cBadge} pending`}
                          aria-label={`${cBadge} pending`}
                          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300"
                        >
                          {cBadge}
                        </span>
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

  return (
    <li>
      <button
        type="button"
        onClick={() => go(item.effectiveHref)}
        className={cn(
          "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-all",
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
        )}
      >
        {active ? (
          <span className="absolute inset-y-1 start-0 w-0.5 rounded-e-full bg-sidebar-primary-foreground" />
        ) : null}
        {Icon ? (
          <Icon
            className={cn(
              "h-4 w-4 shrink-0 transition-colors",
              active ? "opacity-100" : "opacity-70 group-hover:opacity-100",
            )}
          />
        ) : (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-50" />
        )}
        <span className="flex-1 truncate text-start">
          {item.termKey ? t(item.termKey) : item.label}
        </span>
        {dynBadge(item.effectiveHref) ?? item.badge ? (
          <span
            className={cn(
              "font-mono text-[11px] font-medium tabular-nums",
              active ? "text-sidebar-primary-foreground/85" : "text-muted-foreground",
            )}
          >
            {dynBadge(item.effectiveHref) ?? item.badge}
          </span>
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
    <div className="flex items-center justify-between gap-1.5 border-t px-2 py-2">
      <button
        type="button"
        onClick={openPropRoleGuide}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-start transition-colors hover:bg-sidebar-accent/50"
        title="Open Role Workspace Guide"
      >
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
          {userInitials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-sidebar-foreground">{userName}</p>
          <p className="truncate text-[10px] text-muted-foreground">
            {roleName ? formatRoleLabel(roleName) : userEmail}
          </p>
        </div>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0"
        onClick={onCollapse}
        aria-label="Collapse sidebar"
        title="Collapse sidebar (B)"
      >
        <PanelLeftClose className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
