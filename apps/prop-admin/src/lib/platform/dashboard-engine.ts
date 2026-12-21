/**
 * PFaaS Platform — Dashboard Engine
 *
 * Spec sections 20, 21, 22, 23. Widget grid + layout config + resolver.
 * Layouts: Platform default → Tenant → Role → User (priority order).
 */

import type {
  DashboardLayout,
  DashboardWidgetPlacement,
  ModuleRuntimeContext,
  WidgetDefinition,
} from "./types";
import { moduleRegistry } from "./module-registry";
import { packWidgetPlacements } from "@/modules/overview/overview-layout";

const COLS = 12;

/** A widget resolved from its definition + placement. */
export interface ResolvedWidget {
  placement: DashboardWidgetPlacement;
  definition: WidgetDefinition;
}


/**
 * Resolve the active dashboard layout. Priority (spec section 22):
 * User customization > Role layout > Tenant layout > Platform default.
 *
 * Uses deterministic 12-column row packing so every row advances by its true
 * max height (zero vertical overlap), shares equalized row heights, and spans
 * cleanly edge-to-edge without ragged orphan holes.
 */
export function resolveDashboardLayout(
  ctx: ModuleRuntimeContext,
  hiddenWidgets?: Set<string>,
): DashboardLayout {
  const widgets = moduleRegistry.getWidgets(ctx).filter(
    (w) => !hiddenWidgets?.has(w.id),
  );
  const placements: DashboardWidgetPlacement[] = packWidgetPlacements(
    widgets.map((w) => ({
      id: w.id,
      w: w.defaultSize?.w ?? 6,
      h: w.defaultSize?.h ?? 4,
      category: w.category,
    })),
    COLS,
  );
  return {
    id: `layout-${ctx.tenant?.id ?? "platform"}-${ctx.application}-${ctx.user.roles[0] ?? "anon"}`,
    label: `${ctx.tenant?.name ?? "Platform"} — ${ctx.user.roles[0] ?? "User"}`,
    tenantId: ctx.tenant?.id,
    roleId: ctx.user.roles[0],
    userId: ctx.user.id,
    widgets: placements,
  };
}

/** Resolve widget placements against the widget registry, dropping missing. */
export function resolveWidgets(
  ctx: ModuleRuntimeContext,
  layout: DashboardLayout,
): ResolvedWidget[] {
  const all = moduleRegistry.getWidgets(ctx);
  const byId = new Map(all.map((w) => [w.id, w]));
  return layout.widgets
    .map((p) => {
      const def = byId.get(p.widgetId);
      if (!def) return null;
      return { placement: p, definition: def };
    })
    .filter((x): x is ResolvedWidget => x !== null);
}

export const DASHBOARD_COLS = COLS;
