"use client";

/**
 * PFaaS Platform — Dashboard View Router Component
 *
 * Resolves the current view from router state, looks up the page
 * component, and renders it with module/permission/feature/archetype guards.
 */

import { useSyncExternalStore } from "react";
import {
  ARCHETYPE_LABELS,
  ARCHETYPE_SHORT_LABELS,
  getTenantArchetypeVersion,
  inferPropFirmType,
  isPropAdminViewEnabledForTenant,
  mapPropFirmTypeToArchetype,
  readTenantArchetypeConfig,
  resolvePropAdminViewArchetype,
  subscribeTenantArchetypeConfig,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveView, type ViewComponent } from "@/lib/platform/view-router";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import { isModuleEnabledSafe, isFeatureEnabledSafe } from "@/components/platform/guard-utils";
import { ForbiddenState, ModuleErrorBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Lock, PackageX } from "lucide-react";

export function DashboardRouter() {
  const { router, runtime, tenant, navigate } = usePlatform();
  const view = router.view;
  const params = router.params;

  const archetypeVersion = useSyncExternalStore(
    subscribeTenantArchetypeConfig,
    getTenantArchetypeVersion,
    () => 0,
  );
  void archetypeVersion;

  const Component = resolveView(view);

  if (!Component) {
    return (
      <Page>
        <PageContent>
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
            <PackageX className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium text-foreground">View &ldquo;{view}&rdquo; not found</p>
            <p className="text-sm text-muted-foreground">
              The module that owns this view may be disabled for this tenant.
            </p>
          </div>
        </PageContent>
      </Page>
    );
  }

  // Archetype entitlement guard (Platform Super Admin -> Prop Firm Admin)
  const archetypeConfig = readTenantArchetypeConfig(
    tenant.id,
    mapPropFirmTypeToArchetype(tenant.firmType ?? inferPropFirmType(tenant)),
  );
  if (!isPropAdminViewEnabledForTenant(view, archetypeConfig)) {
    const requiredArch = resolvePropAdminViewArchetype(view);
    const requiredLabel = requiredArch ? ARCHETYPE_LABELS[requiredArch] : "this market pack";
    return (
      <Page>
        <PageContent>
          <div className="mx-auto my-8 flex max-w-lg flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-8 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-foreground">
              Market archetype not enabled
            </h2>
            <p className="text-sm text-muted-foreground">
              This operational desk belongs to <strong className="text-foreground">{requiredLabel}</strong>, which is not currently licensed for <strong className="text-foreground">{tenant.name}</strong>. Ask Platform Super Admin to enable this market pack to unlock access.
            </p>
            <p className="text-xs text-muted-foreground">
              Active firm markets:{" "}
              <span className="font-medium text-foreground">
                {archetypeConfig.enabledArchetypes
                  .map((a) => ARCHETYPE_SHORT_LABELS[a])
                  .join(", ")}
              </span>
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2 gap-1.5"
              onClick={() => navigate("overview")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to Overview
            </Button>
          </div>
        </PageContent>
      </Page>
    );
  }

  // Resolve the route definition (if any) to check guards
  const routeDef = moduleRegistry.getAll().flatMap((m) => m.routes ?? []).find((r) => r.viewId === view);

  // Module guard
  if (routeDef?.module && !isModuleEnabledSafe(runtime, routeDef.module)) {
    return (
      <Page>
        <PageContent>
          <ForbiddenState message={`The "${routeDef.module}" module is not enabled for this tenant.`} />
        </PageContent>
      </Page>
    );
  }
  // Feature guard
  if (routeDef?.feature && !isFeatureEnabledSafe(runtime, routeDef.feature)) {
    return (
      <Page>
        <PageContent>
          <ForbiddenState message={`This view requires the "${routeDef.feature}" feature flag.`} />
        </PageContent>
      </Page>
    );
  }
  // Permission guard
  if (routeDef?.permission && !hasPermission(runtime.user, routeDef.permission)) {
    return (
      <Page>
        <PageContent>
          <ForbiddenState message="You don't have permission to access this view." />
        </PageContent>
      </Page>
    );
  }

  return (
    <ModuleErrorBoundary name={routeDef?.label ?? view}>
      <ViewRenderer component={Component} params={params} />
    </ModuleErrorBoundary>
  );
}

function ViewRenderer({
  component: Component,
  params,
}: {
  component: ViewComponent;
  params: Record<string, string>;
}) {
  return <Component params={params} />;
}
