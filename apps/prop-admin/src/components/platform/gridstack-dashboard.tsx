"use client";

/**
 * PFaaS Platform — GridStack Dashboard (UX Constitution §23)
 *
 * Drag-and-drop, resizable dashboard widgets powered by GridStack.
 *
 * Permission model:
 * Super Admin CAN edit layout (drag, resize, add/remove)
 * - Prop Admin, Trader, and all other users CANNOT edit layout — read-only grid
 * - Layouts are persisted per-tenant to localStorage
 *
 * The grid is always rendered as GridStack, but `staticGrid` flag controls
 * whether drag/resize is enabled based on the current user's application.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { resolveDashboardLayout, resolveWidgets, type ResolvedWidget } from "@/lib/platform/dashboard-engine";
import { packWidgetPlacements } from "@/modules/overview/overview-layout";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { ModuleErrorBoundary, WidgetSkeleton, EmptyState } from "@/components/platform/guards";
import { Button } from "@pfaas/ui/button";
import {
  LayoutGrid,
  Settings2,
  RotateCcw,
  Lock,
  Unlock,
} from "lucide-react";
import { cn } from "@pfaas/ui/cn";
import { toast } from "@pfaas/ui/use-toast";

// GridStack types (simplified — we use the JS API directly)
interface GridStackNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GridStackStatic {
  // GridStack v11+ signature: options first, element (or selector) second
  init(opts?: Record<string, unknown>, elOrString?: HTMLElement | string): GridStackInstance;
}
type GridStackInstance = {
  on(event: string, cb: (event: Event, items: GridStackNode[]) => void): void;
  save(saveContent: boolean, saveGridOpt: boolean): GridStackNode[];
  load(layout: GridStackNode[], addRemove: boolean): void;
  destroy(detach: boolean): void;
  staticGrid(value?: boolean): boolean;
  setStatic(value: boolean): void;
  batchUpdate(): void;
  commitBatch(): void;
  addWidget(el: HTMLElement, options: Record<string, unknown>): void;
  removeWidget(el: HTMLElement, removeDOM: boolean): void;
  update(el: HTMLElement, options: Record<string, unknown>): void;
};

// Layout storage key per tenant (repo-wide `pfaas:demo:` convention)
const LAYOUT_KEY = (tenantId: string) => `pfaas:demo:grid-layout:${tenantId}`;
// Dashboard-Manager layout key per tenant+role (takes priority when present)
const DM_LAYOUT_KEY = (tenantId: string, roleId: string) => `pfaas:dashboardLayout:${tenantId}:${roleId}`;

function loadLayout(tenantId: string): GridStackNode[] | null {
  if (typeof window === "undefined") return null;
  try {
    const stored =
      window.localStorage.getItem(LAYOUT_KEY(tenantId)) ??
      window.localStorage.getItem(`pfaas:gridLayout:${tenantId}`);
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return null;
}

function loadDmLayout(tenantId: string, roleId: string): GridStackNode[] | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(DM_LAYOUT_KEY(tenantId, roleId));
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return null;
}

function saveLayoutTo(key: string, layout: GridStackNode[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(layout));
  } catch { /* ignore */ }
}

export function DashboardGrid() {
  const { runtime, hiddenWidgets } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const roleId = runtime.user.roles[0] ?? "anon";

  // Check if this tenant+role's layout is locked by platform admin
  const isLayoutLocked = (() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(`pfaas:dashboardLock:${tenantId}:${roleId}`) === "true";
    } catch { return false; }
  })();

  // Firm Owners / admins with `settings.manage` can toggle Edit Layout
  // (drag/resize/reset), persisted to `pfaas:demo:grid-layout:${tid}` unless
  // locked by Platform Admin.
  const canEdit = !isLayoutLocked && hasPermission(runtime.user, "settings.manage");

  // Compute resolved widgets (with hidden filter)
  const layout = resolveDashboardLayout(runtime, hiddenWidgets);
  const widgets = resolveWidgets(runtime, layout);

  // GridStack state
  const gridRef = useRef<HTMLDivElement>(null);
  const gridInstanceRef = useRef<GridStackInstance | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false,
  );

  // Track `< 768px` viewport width so mobile renders a clean single-column
  // vertical flex stack instead of squishing a 12-column GridStack layout.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const byModule = new Map<string, ResolvedWidget[]>();
  for (const w of widgets) {
    const arr = byModule.get(w.definition.module) ?? [];
    arr.push(w);
    byModule.set(w.definition.module, arr);
  }
  const orderedSections = enabledModules
    .filter((m) => byModule.has(m.manifest.id))
    .map((m) => ({ module: m, items: byModule.get(m.manifest.id)! }));

  // Reset filter gracefully if the selected module is no longer present (e.g. after role switch)
  const effectiveFilter =
    moduleFilter === "all" || byModule.has(moduleFilter) ? moduleFilter : "all";
  const visibleWidgets =
    effectiveFilter === "all"
      ? widgets
      : widgets.filter((w) => w.definition.module === effectiveFilter);

  const [widgetMounts, setWidgetMounts] = useState<
    Array<{ widgetId: string; container: HTMLElement }>
  >([]);

  const activeLayoutKeyRef = useRef<string>(LAYOUT_KEY(tenantId));
  const buildNodes = useCallback((): GridStackNode[] => {
    const visibleIds = new Set(visibleWidgets.map((w) => w.definition.id));

    // When filtering to a single module, pack cleanly from the top with equalized rows
    if (effectiveFilter !== "all") {
      return packWidgetPlacements(
        visibleWidgets.map((w) => ({
          id: w.definition.id,
          w: Math.min(12, Math.max(w.placement.w, 6)),
          h: Math.max(w.placement.h, 3),
        })),
        12,
      ).map((p) => ({
        id: p.widgetId,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
      }));
    }

    const dmSaved = loadDmLayout(tenantId, roleId);
    if (dmSaved && dmSaved.length > 0) {
      activeLayoutKeyRef.current = DM_LAYOUT_KEY(tenantId, roleId);
      return dmSaved.filter((n: GridStackNode) => visibleIds.has(n.id));
    }
    activeLayoutKeyRef.current = LAYOUT_KEY(tenantId);
    const saved = loadLayout(tenantId);
    if (saved && saved.length > 0) {
      return saved.filter((n) => visibleIds.has(n.id));
    }
    return layout.widgets
      .filter((p) => visibleIds.has(p.widgetId))
      .map((p) => ({
        id: p.widgetId,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
      }));
  }, [layout, visibleWidgets, tenantId, roleId, effectiveFilter]);

  // Initialize GridStack on mount + when visible widgets or filter change (desktop >= 768px only)
  useEffect(() => {
    if (isMobileViewport) {
      setWidgetMounts([]);
      return;
    }
    if (!gridRef.current) return;

    let grid: GridStackInstance | null = null;
    const allowMutate = canEdit && effectiveFilter === "all";

    import("gridstack").then((gsModule) => {
      const GridStack = (gsModule as unknown as { GridStack: GridStackStatic }).GridStack;
      if (!gridRef.current) return;

      gridRef.current.innerHTML = "";

      const nodes = buildNodes();

      for (const node of nodes) {
        const widgetDef = visibleWidgets.find((w) => w.definition.id === node.id);
        if (!widgetDef) continue;

        const el = document.createElement("div");
        el.className = "grid-stack-item";
        el.setAttribute("gs-id", node.id);
        el.setAttribute("gs-x", String(node.x));
        el.setAttribute("gs-y", String(node.y));
        el.setAttribute("gs-w", String(node.w));
        el.setAttribute("gs-h", String(node.h));
        el.innerHTML = '<div class="grid-stack-item-content"></div>';
        gridRef.current.appendChild(el);
      }

      grid = GridStack.init(
        {
          column: 12,
          cellHeight: 80,
          margin: 12,
          staticGrid: !(allowMutate && editMode),
          disableResize: !(allowMutate && editMode),
          disableDrag: !(allowMutate && editMode),
          animate: true,
          float: false,
        },
        gridRef.current,
      );

      gridInstanceRef.current = grid;

      const persistCurrent = () => {
        if (grid && allowMutate) {
          try {
            const currentLayout = grid.save(false, false) as GridStackNode[];
            saveLayoutTo(activeLayoutKeyRef.current, currentLayout);
          } catch {}
        }
      };

      grid.on("change", persistCurrent);
      grid.on("dragstop", persistCurrent);
      grid.on("resizestop", persistCurrent);

      const mounts: Array<{ widgetId: string; container: HTMLElement }> = [];
      const items = gridRef.current.querySelectorAll(".grid-stack-item");
      items.forEach((item) => {
        const widgetId = item.getAttribute("gs-id");
        if (!widgetId) return;
        const contentEl = item.querySelector(
          ".grid-stack-item-content",
        ) as HTMLElement | null;
        if (contentEl) {
          mounts.push({ widgetId, container: contentEl });
        }
      });
      setWidgetMounts(mounts);
    });

    return () => {
      if (grid) {
        try {
          grid.destroy(true);
        } catch {
          // Safe to ignore when React already unmounted parent container
        }
      }
      gridInstanceRef.current = null;
      setWidgetMounts([]);
    };
  }, [tenantId, canEdit, visibleWidgets.length, isMobileViewport, effectiveFilter, editMode]);

  const toggleEditMode = () => {
    if (!canEdit) return;
    if (effectiveFilter !== "all") {
      setModuleFilter("all");
    }
    const next = !editMode;
    setEditMode(next);
    if (gridInstanceRef.current) {
      gridInstanceRef.current.setStatic(!next);
    }
    toast({
      title: next ? "Layout editing enabled" : "Layout locked",
      description: next
        ? "Drag, resize, and rearrange widgets. Changes save automatically."
        : "Dashboard layout is now locked.",
    });
  };

  const resetLayout = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(activeLayoutKeyRef.current);
      window.localStorage.removeItem(LAYOUT_KEY(tenantId));
      window.localStorage.removeItem(DM_LAYOUT_KEY(tenantId, roleId));
    }
    toast({
      title: "Layout reset",
      description: "Dashboard restored to default layout. Reloading…",
    });
    setTimeout(() => window.location.reload(), 500);
  };

  if (widgets.length === 0) {
    return (
      <EmptyState
        title="No widgets available"
        description="Enable modules in Settings → Modules or restore hidden widgets in Customize."
        icon={LayoutGrid}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact toolbar: module filter + Firm Admin layout controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card px-4 py-3 shadow-xs">
        {orderedSections.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter widgets by module">
            <button
              type="button"
              onClick={() => setModuleFilter("all")}
              aria-pressed={effectiveFilter === "all"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                effectiveFilter === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-transparent bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span>All</span>
              <span className="tabular-nums opacity-80">{widgets.length}</span>
            </button>
            {orderedSections.map(({ module, items }) => (
              <button
                key={module.manifest.id}
                type="button"
                onClick={() => setModuleFilter(module.manifest.id)}
                aria-pressed={effectiveFilter === module.manifest.id}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  effectiveFilter === module.manifest.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-transparent bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span>{module.manifest.name}</span>
                <span className="tabular-nums opacity-80">{items.length}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <LayoutGrid className="h-3.5 w-3.5 text-primary" />
            <span className="font-medium text-foreground">
              {orderedSections[0]?.module.manifest.name ?? "Dashboard Widgets"}
            </span>
            <span className="tabular-nums">· {visibleWidgets.length} widgets</span>
          </div>
        )}

        {canEdit ? (
          <div className="flex items-center gap-1.5">
            {editMode ? (
              <span className="hidden items-center gap-1 text-xs text-primary sm:inline-flex">
                <Unlock className="h-3.5 w-3.5" />
                Drag &amp; resize active
              </span>
            ) : null}
            <Button
              size="sm"
              variant={editMode ? "default" : "outline"}
              onClick={toggleEditMode}
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              {editMode ? <Lock className="h-3 w-3" /> : <Settings2 className="h-3 w-3" />}
              {editMode ? "Lock Layout" : "Edit Layout"}
            </Button>
            {editMode ? (
              <Button size="sm" variant="ghost" onClick={resetLayout} className="h-7 gap-1 px-2 text-xs">
                <RotateCcw className="h-3 w-3" /> Reset
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Mobile (<768px) single-column vertical flex stack vs Desktop GridStack */}
      {isMobileViewport ? (
        <div className="flex flex-col gap-4">
          {visibleWidgets.map((widgetDef) => {
            const Comp = widgetDef.definition.component;
            const modMeta = moduleRegistry.get(widgetDef.definition.module)?.manifest;
            return (
              <div
                key={`mobile-widget-${widgetDef.definition.id}`}
                className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs"
              >
                <ModuleErrorBoundary name={widgetDef.definition.title}>
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2.5">
                      <h3 className="truncate text-[13px] font-semibold text-foreground">
                        {widgetDef.definition.title}
                      </h3>
                      <span className="shrink-0 text-[11px] capitalize text-muted-foreground">
                        {modMeta?.name ?? widgetDef.definition.module} · {widgetDef.definition.category}
                      </span>
                    </div>
                    <div className="overflow-x-auto p-4">
                      <Comp
                        instanceId={`${widgetDef.definition.id}-mobile`}
                        widgetId={widgetDef.definition.id}
                      />
                    </div>
                  </div>
                </ModuleErrorBoundary>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {/* Compensate for GridStack's 12px outer margin so widget edges align flush with the toolbar */}
          <div className="-mx-3 -mt-3">
            <div
              ref={gridRef}
              className={cn(
                "grid-stack",
                editMode && "grid-stack-edit-mode",
              )}
              style={{ minHeight: 200 }}
            />
          </div>

          {widgetMounts.map(({ widgetId, container }) => {
            const widgetDef = visibleWidgets.find((w) => w.definition.id === widgetId);
            if (!widgetDef) return null;
            const Comp = widgetDef.definition.component;
            const modMeta = moduleRegistry.get(widgetDef.definition.module)?.manifest;
            return createPortal(
              <ModuleErrorBoundary name={widgetDef.definition.title}>
                <div className="flex h-full flex-col overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b bg-muted/20 px-4 py-2.5">
                    <h3 className="truncate text-[13px] font-medium text-foreground">
                      {widgetDef.definition.title}
                    </h3>
                    <span className="shrink-0 text-[11px] capitalize text-muted-foreground">
                      {modMeta?.name ?? widgetDef.definition.module} · {widgetDef.definition.category}
                    </span>
                  </div>
                  <div className="flex-1 overflow-auto p-4">
                    <Comp
                      instanceId={`${widgetDef.definition.id}-${widgetDef.placement.x}-${widgetDef.placement.y}`}
                      widgetId={widgetDef.definition.id}
                    />
                  </div>
                </div>
              </ModuleErrorBoundary>,
              container,
              `widget-${widgetId}`,
            );
          })}
        </>
      )}

      {/* Scoped GridStack widget framing */}
      <style jsx global>{`
        .grid-stack {
          --grid-stack-columns: 12;
          background: transparent;
        }
        .grid-stack-item {
          background: transparent;
          border: none;
        }
        .grid-stack-item-content {
          border-radius: 0.75rem;
          border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
          overflow: hidden;
          background-color: var(--card);
          box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.04);
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }
        .grid-stack-item-content:hover {
          border-color: color-mix(in srgb, var(--primary) 30%, var(--border));
        }
        .grid-stack-edit-mode .grid-stack-item-content {
          border: 2px dashed var(--primary);
          border-radius: 0.75rem;
          cursor: move;
        }
        .grid-stack-edit-mode .grid-stack-item:hover .grid-stack-item-content {
          border-style: solid;
        }
        .grid-stack-placeholder > .placeholder-content {
          background-color: var(--primary) !important;
          opacity: 0.1 !important;
          border-radius: var(--radius) !important;
        }
        .ui-resizable-handle {
          opacity: 0;
          transition: opacity 200ms;
        }
        .grid-stack-edit-mode .ui-resizable-handle {
          opacity: 0.5;
        }
      `}</style>
    </div>
  );
}

/**
 * Re-export the real Customize Dashboard dialog (presets, per-widget toggles,
 * export/import) so the Overview page's "Customize" button opens it.
 * The dialog itself lives in dashboard-grid.tsx and operates on the
 * hiddenWidgets set from PlatformContext, which the GridStack grid also honors.
 */
export { CustomizeDashboardDialog } from "@/components/platform/dashboard-grid";
