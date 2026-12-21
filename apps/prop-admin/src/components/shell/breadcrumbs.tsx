"use client";

/**
 * PFaaS Platform — Breadcrumbs + Mobile Sidebar Sheet
 *
 * Spec section 9. Breadcrumbs derived from current view via nav engine.
 * Mobile sheet navigation mirrors the desktop sidebar.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  getTenantArchetypeVersion,
  inferPropFirmType,
  isPropAdminViewEnabledForTenant,
  mapPropFirmTypeToArchetype,
  readTenantArchetypeConfig,
  subscribeTenantArchetypeConfig,
} from "@pfaas/platform-core";
import { ChevronRight, Compass, Home } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { resolveNavigation, findNavForView, type ResolvedNavigation } from "@/lib/platform/navigation-engine";
import { useNavBadges } from "@/lib/platform/nav-badges";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  filterDomainModules,
  getPropRoleWorkspaceProfile,
} from "@/lib/platform/prop-role-workspace";
import { openPropRoleGuide } from "./role-guide-sheet";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";

export function useBreadcrumbTrail(): { label: string; href?: string }[] {
  const { router, runtime, tenant, user } = usePlatform();
  const items = useMemo(() => resolveNavigation(runtime), [runtime]);
  const isTraderUser = user.roles.includes("trader");

  return useMemo(() => {
    const preferredItems = isTraderUser
      ? items
      : items.filter((i) => i.id !== "self-service");
    const fallbackItems = isTraderUser ? items : items.filter((i) => i.id === "self-service");

    const matchIn = (pool: typeof items) => {
      const parent = pool.find(
        (i) => i.effectiveHref === router.view || i.children?.some((c) => c.href === router.view),
      );
      const found = findNavForView(pool, router.view);
      return { parent, found };
    };

    const primaryMatch = matchIn(preferredItems);
    const out: { label: string; href?: string }[] = [];

    if (primaryMatch.parent) {
      out.push({ label: resolveTermsInString(primaryMatch.parent.label, tenant), href: primaryMatch.parent.effectiveHref });
      if (primaryMatch.parent.children?.some((c) => c.href === router.view) && primaryMatch.found) {
        out.push({ label: resolveTermsInString(primaryMatch.found.label, tenant) });
      }
      return out;
    }

    if (!isTraderUser) {
      for (const mod of filterDomainModules(moduleRegistry.getEnabledModules(runtime))) {
        if (mod.manifest.id === "self-service") continue;
        const routeDef = mod.routes?.find((r) => r.viewId === router.view || r.path === router.view);
        if (routeDef) {
          const parentNav = preferredItems.find((i) => i.id === mod.manifest.id);
          if (parentNav && parentNav.effectiveHref !== router.view) {
            out.push({
              label: resolveTermsInString(parentNav.label, tenant),
              href: parentNav.effectiveHref,
            });
          }
          out.push({ label: resolveTermsInString(routeDef.label, tenant) });
          return out;
        }
      }
    }

    const fallbackMatch = matchIn(fallbackItems);
    if (fallbackMatch.parent) {
      out.push({ label: resolveTermsInString(fallbackMatch.parent.label, tenant), href: fallbackMatch.parent.effectiveHref });
      if (fallbackMatch.parent.children?.some((c) => c.href === router.view) && fallbackMatch.found) {
        out.push({ label: resolveTermsInString(fallbackMatch.found.label, tenant) });
      }
    } else if (primaryMatch.found || fallbackMatch.found) {
      const found = primaryMatch.found ?? fallbackMatch.found!;
      out.push({ label: resolveTermsInString(found.label, tenant) });
    } else {
      out.push({ label: resolveTermsInString(router.view.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), tenant) });
    }
    return out;
  }, [items, router.view, tenant, isTraderUser, runtime]);
}

export function Breadcrumbs({ className }: { className?: string }) {
  const { navigate } = usePlatform();
  const trail = useBreadcrumbTrail();

  return (
    <Breadcrumb className={cn("mb-3", className)}>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink onClick={() => navigate("overview")} className="cursor-pointer">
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
  const navBadges = useNavBadges();
  const archetypeVersion = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );
  const rawItems = useMemo(() => resolveNavigation(runtime), [runtime]);
  const items = useMemo(() => {
    void archetypeVersion;
    const primaryArch = mapPropFirmTypeToArchetype(
      tenant.firmType ?? inferPropFirmType(tenant),
    );
    const archConfig = readTenantArchetypeConfig(tenant.id, primaryArch);
    return rawItems
      .map((item) => {
        if (!item.children || item.children.length === 0) {
          const href = item.effectiveHref ?? item.href;
          if (href && !isPropAdminViewEnabledForTenant(href, archConfig)) return null;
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
  }, [rawItems, tenant, archetypeVersion]);
  const roleProfile = getPropRoleWorkspaceProfile(user.roles[0]);
  const roleDisplay = roleProfile.label;
  const dynBadge = (href?: string): string | undefined => {
    const n = href ? navBadges.get(href.split("?")[0]) : undefined;
    return n !== undefined && n > 0 ? String(n) : undefined;
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 md:hidden" aria-label="Open menu">
          <Menu className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 p-0">
        <SheetHeader className="border-b p-4">
          <SheetTitle className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold text-white"
              style={{ background: tenant.branding.primaryColor }}
            >
              {tenant.branding.initials}
            </span>
            <div className="min-w-0 text-start">
              <p className="truncate text-sm font-semibold">{tenant.branding.name}</p>
              <p className="truncate text-[11px] font-normal text-muted-foreground">{roleDisplay}</p>
            </div>
          </SheetTitle>
        </SheetHeader>
        <nav className="flex h-[calc(100vh-100px)] flex-col overflow-y-auto p-2">
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => {
                  navigate("overview");
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium",
                  router.view === "overview" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Home className="h-3.5 w-3.5" />
                Overview
              </button>
            </li>
            {items.map((item) => (
              <li key={item.id}>
                {item.isSection ? (
                  <div className="mt-2.5">
                    <p className="flex items-center justify-between px-2 pb-1 text-xs font-medium text-muted-foreground">
                      <span>{resolveTermsInString(item.label, tenant)}</span>
                      <span className="text-[11px] tabular-nums text-muted-foreground/75">
                        {item.children?.length ?? 0}
                      </span>
                    </p>
                    <ul className="ms-2 space-y-0.5 border-s ps-2">
                      {item.children?.map((c) => {
                        const isCurrent = router.view === c.href?.split("?")[0];
                        const cBadge = dynBadge(c.href) ?? c.badge;
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (c.href) navigate(c.href);
                                setOpen(false);
                              }}
                              className={cn(
                                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                                isCurrent ? "bg-muted font-medium text-foreground" : "hover:bg-muted/60",
                              )}
                            >
                              <span className="flex-1 truncate text-start">
                                {resolveTermsInString(c.label, tenant)}
                              </span>
                              {cBadge ? (
                                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                                  {cBadge}
                                </span>
                              ) : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (item.effectiveHref) navigate(item.effectiveHref);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      router.view === item.effectiveHref?.split("?")[0]
                        ? "bg-muted font-medium text-foreground"
                        : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex-1 truncate text-start">
                      {resolveTermsInString(item.label, tenant)}
                    </span>
                    {dynBadge(item.effectiveHref) ?? item.badge ? (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/15 px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                        {dynBadge(item.effectiveHref) ?? item.badge}
                      </span>
                    ) : null}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-auto border-t p-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openPropRoleGuide();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Compass className="h-3.5 w-3.5 text-primary" />
              Role Workspace Guide
            </button>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
