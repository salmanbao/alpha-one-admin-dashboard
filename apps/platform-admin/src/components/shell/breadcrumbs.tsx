"use client";

/**
 * PFaaS Platform — Breadcrumbs + Mobile Sidebar Sheet
 *
 * Spec section 9. Breadcrumbs derived from current view via nav engine.
 * Mobile sheet navigation mirrors the desktop sidebar.
 */

import {
  getLocaleDirection,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeUiPreferences,
} from "@pfaas/platform-core";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronRight, Compass, Home, Menu, Search, X } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { resolveNavigation, findNavForView } from "@/lib/platform/navigation-engine";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  filterNavGroupsForRole,
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
  type SidebarScopeMode,
} from "@/lib/platform/role-workspace";
import type { TenantContext } from "@/lib/platform/types";
import { openRoleGuideSheet } from "./role-guide-sheet";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { baseView, groupChildren, parseHref } from "./sidebar";

/**
 * Detail screens that aren't sidebar destinations (audit #1: breadcrumb
 * consistency). Maps view → the nav list it belongs under, plus the
 * screen's own label — entity name from route params where available —
 * so the trail reads e.g. "Platform › Tenants › Apex Capital" with every
 * segment except the last clickable.
 */
function resolveDetail(
  view: string,
  params: Record<string, string>,
  tenants: TenantContext[],
): { parent: string; label: string } | null {
  const moduleName = (id?: string) =>
    id
      ? moduleRegistry.getAll().find((m) => m.manifest.id === id)?.manifest.name
      : undefined;
  switch (view) {
    case "tenant-detail": {
      const tenant = tenants.find((t) => t.id === params.id);
      return { parent: "tenants", label: tenant?.name ?? "Tenant Detail" };
    }
    case "provisioning-saga": {
      const tenant = params.tenant
        ? tenants.find((t) => t.id === params.tenant)
        : undefined;
      return { parent: "tenants", label: tenant ? `Provisioning: ${tenant.name}` : "Provisioning" };
    }
    case "module-detail":
      return { parent: "module-catalog", label: moduleName(params.module) ?? "Module Detail" };
    case "module-settings":
      return {
        parent: "module-catalog",
        label: moduleName(params.module) ? `${moduleName(params.module)} Settings` : "Module Settings",
      };
    case "audit-log":
      return { parent: "platform-audit", label: "Audit Log" };
    case "model-audit-log":
      return { parent: "platform-audit", label: "Model Audit Log" };
    case "impersonation-audit":
      return { parent: "tenant-view-as", label: "Impersonation Audit" };
    case "operator-directory":
      return { parent: "platform-staff", label: "Operator Directory" };
    case "role-management":
      return { parent: "platform-roles", label: "Role Management" };
    case "create-role":
      return { parent: "role-management", label: "Create Role" };
    case "manage-permissions":
      return { parent: "role-management", label: "Manage Permissions" };
    case "platform-overview":
      return { parent: "super-overview", label: "Platform Overview" };
    case "ai-usage-quota":
      return { parent: "platform-analytics", label: "AI Usage Quota" };
    case "tenant-benchmarking":
      return { parent: "platform-analytics", label: "Tenant Benchmarking" };
    case "sla-monitoring":
      return { parent: "tenant-health", label: "SLA Monitoring" };
    case "bridge-sync-log":
      return { parent: "platform-operations", label: "Bridge Sync Log" };
    case "challenge-programs":
      return { parent: "global-defaults", label: "Challenge Programs" };
    default:
      return null;
  }
}

export function useBreadcrumbTrail(): { label: string; href?: string }[] {
  const { router, runtime, tenant } = usePlatform();
  const tenants = useTenants();
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);

  return useMemo(() => {
    const found = findNavForView(items, router.view);
    const out: { label: string; href?: string }[] = [];
    const parent = items.find((i) =>
      i.effectiveHref === router.view || i.children?.some((c) => c.href === router.view),
    );
    if (parent) {
      out.push({ label: resolveTermsInString(parent.label, tenant), href: parent.effectiveHref });
      if (parent.children?.some((c) => c.href === router.view) && found) {
        out.push({ label: resolveTermsInString(found.label, tenant) });
      }
    } else if (found) {
      out.push({ label: resolveTermsInString(found.label, tenant) });
    } else {
      const detail = resolveDetail(router.view, router.params, tenants);
      if (detail) {
        const parentNav = findNavForView(items, detail.parent);
        const section = items.find((i) => i.children?.some((c) => c.href === detail.parent));
        if (section) {
          out.push({
            label: resolveTermsInString(section.label, tenant),
            href: section.effectiveHref,
          });
        }
        out.push({
          label: parentNav
            ? resolveTermsInString(parentNav.label, tenant)
            : detail.parent.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          href: detail.parent,
        });
        out.push({ label: detail.label });
      } else {
        out.push({ label: resolveTermsInString(router.view.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), tenant) });
      }
    }
    return out;
  }, [items, router.view, router.params, tenant, tenants]);
}

export function Breadcrumbs({ className }: { className?: string }) {
  const { navigate } = usePlatform();
  const trail = useBreadcrumbTrail();

  return (
    <Breadcrumb className={cn("mb-3", className)}>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink onClick={() => navigate("super-overview")} className="cursor-pointer">
            <Home className="h-3.5 w-3.5" />
          </BreadcrumbLink>
        </BreadcrumbItem>
        {trail.map((t, i) => (
          <div key={i} className="flex items-center gap-2">
            <BreadcrumbSeparator>
              <ChevronRight className="h-3.5 w-3.5" />
            </BreadcrumbSeparator>
            <BreadcrumbItem>
              {t.href && i < trail.length - 1 ? (
                <BreadcrumbLink className="cursor-pointer" onClick={() => navigate(t.href!)}>
                  {t.label}
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{t.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </div>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function MobileNav() {
  const { runtime, router, navigate, tenant, user } = usePlatform();
  const [open, setOpen] = useState(false);
  const [scopeMode, setScopeMode] = useState<SidebarScopeMode>("focused");
  const [navFilter, setNavFilter] = useState("");
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);
  const roleId = resolvePlatformRoleId(user);
  const roleProfile = getRoleWorkspaceProfile(user);
  const directItems = useMemo(() => items.filter((i) => !i.isSection), [items]);
  const rawGroups = useMemo(
    () => groupChildren(items.flatMap((i) => i.children ?? [])),
    [items],
  );
  const { groups, totalPermittedCount } = useMemo(
    () => filterNavGroupsForRole(rawGroups, roleId, scopeMode, navFilter, baseView(router.view)),
    [rawGroups, roleId, scopeMode, navFilter, router.view],
  );

  const isActive = (href?: string) => !!href && baseView(router.view) === baseView(href);

  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    const owner = groups.find((g) => g.items.some((c) => isActive(c.href)));
    return new Set(owner ? [owner.label] : roleProfile.defaultOpenGroups);
  });

  useEffect(() => {
    setOpenGroups(new Set(roleProfile.defaultOpenGroups));
    setNavFilter("");
  }, [roleId, roleProfile.defaultOpenGroups]);

  useEffect(() => {
    const owner = groups.find((g) => g.items.some((c) => isActive(c.href)));
    if (!owner) return;
    setOpenGroups((prev) => (prev.has(owner.label) ? prev : new Set([...prev, owner.label])));
  }, [router.view, groups]);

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
    setOpen(false);
  };

  const isFiltering = navFilter.trim().length > 0;
  const uiPrefsVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const uiDir = useMemo(() => {
    void uiPrefsVersion;
    return getLocaleDirection(readUiPreferences().locale);
  }, [uiPrefsVersion]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-readonly-allow
          className="h-8 w-8 shrink-0 md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side={uiDir === "rtl" ? "right" : "left"}
        size="sm"
        className="w-72 sm:max-w-xs"
        data-readonly-allow
      >
        <SheetHeader className="px-4 py-3.5 pe-12">
          <SheetTitle className="flex items-center gap-2.5 text-start font-sans">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
              style={{ background: tenant.branding.primaryColor }}
            >
              {tenant.branding.initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{tenant.branding.name}</p>
              <p className="truncate text-[11px] font-normal text-muted-foreground">
                {user.name} · {roleProfile.title}
              </p>
            </div>
          </SheetTitle>
          <SheetDescription className="sr-only">
            Platform Admin mobile navigation menu
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-2 border-b px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={navFilter}
              onChange={(e) => setNavFilter(e.target.value)}
              placeholder="Filter menu…"
              aria-label="Filter mobile navigation menu"
              className="h-8 w-full rounded-md border border-border/70 bg-background ps-8 pe-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {isFiltering ? (
              <button
                type="button"
                onClick={() => setNavFilter("")}
                aria-label="Clear mobile menu filter"
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="grid flex-1 grid-cols-2 gap-1 rounded-md bg-muted/80 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setScopeMode("focused")}
                className={cn(
                  "rounded px-2 py-1 font-medium transition-colors",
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
                  "rounded px-2 py-1 font-medium tabular-nums transition-colors",
                  scopeMode === "all"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All ({totalPermittedCount})
              </button>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => {
                setOpen(false);
                openRoleGuideSheet();
              }}
            >
              <Compass className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <nav aria-label="Mobile navigation" className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2.5">
          <ul className="space-y-1">
            {directItems.map((item) => {
              const active = isActive(item.effectiveHref);
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => go(item.effectiveHref)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-foreground/80 hover:bg-muted",
                    )}
                  >
                    {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
                    <span className="flex-1 truncate text-start">
                      {resolveTermsInString(item.label, tenant)}
                    </span>
                    {item.badge ? (
                      <Badge variant="secondary" className="ms-auto text-[9px]">
                        {item.badge}
                      </Badge>
                    ) : null}
                  </button>
                </li>
              );
            })}

            {groups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = isFiltering ? true : openGroups.has(group.label);
              const hasActiveChild = group.items.some((c) => isActive(c.href));

              return (
                <li key={group.label}>
                  <Collapsible open={isOpen} onOpenChange={() => toggleGroup(group.label)}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                          hasActiveChild
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground/75 hover:bg-muted/70 hover:text-foreground",
                        )}
                      >
                        <GroupIcon className="h-4 w-4 shrink-0 opacity-80" />
                        <span className="flex-1 truncate text-start">{group.label}</span>
                        <span className="text-[10px] tabular-nums text-muted-foreground">
                          {group.items.length}
                        </span>
                        <ChevronRight
                          className={cn(
                            "h-3.5 w-3.5 shrink-0 opacity-60 transition-transform",
                            isOpen && "rotate-90",
                          )}
                        />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ul className="ms-4 mt-0.5 space-y-0.5 border-s ps-2">
                        {group.items.map((c, idx) => {
                          const ChildIcon = c.icon;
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
                                    ? "bg-primary/10 font-medium text-primary"
                                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                                )}
                              >
                                {ChildIcon ? (
                                  <ChildIcon className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <span className="h-1 w-1 rounded-full bg-current opacity-60" />
                                )}
                                <span className="flex-1 truncate text-start">
                                  {resolveTermsInString(c.label, tenant)}
                                </span>
                                {c.badge ? (
                                  <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                                    {c.badge}
                                  </Badge>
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
            })}
          </ul>
        </nav>
        <SheetFooter className="flex-row items-center justify-between px-3 py-2.5 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setOpen(false);
              openRoleGuideSheet();
            }}
          >
            <Compass className="h-3.5 w-3.5" />
            Role Guide
          </Button>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {totalPermittedCount} views
          </span>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
