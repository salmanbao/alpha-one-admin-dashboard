"use client";

/**
 * PFaaS Platform — Analytics & Module Widgets Dashboard Grid
 *
 * Default viewing mode renders a spacious, full-natural-height adaptive CSS Grid
 * organized by module section so every KPI strip, table, approval queue, and
 * chart renders at its full width and full natural height with zero vertical
 * clipping or cramped inner scrollbars.
 *
 * Operators can switch between:
 * - Balanced 2-Column Grid (KPI strips, tables, alerts & solo charts span 100%
 *   width; paired charts sit side-by-side at full breathing room)
 * - Full-Width Stack (every widget spans 100% edge-to-edge)
 * - Interactive GridStack Edit Mode (for Firm Admins with `settings.manage`
 *   to drag/resize custom layouts, persisted under a v2 storage key with
 *   generous unclipped row heights).
 */

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { resolveDashboardLayout, resolveWidgets, type ResolvedWidget } from "@/lib/platform/dashboard-engine";
import {
  computeWidgetSpanMap,
  packWidgetPlacements,
} from "@/modules/overview/overview-layout";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { ModuleErrorBoundary, EmptyState } from "@/components/platform/guards";
import { Button } from "@pfaas/ui/button";
import {
  Columns2,
  LayoutGrid,
  Lock,
  RotateCcw,
  Rows3,
  Settings2,
  Unlock,
} from "lucide-react";
import { cn } from "@pfaas/ui/cn";
import { toast } from "@pfaas/ui/use-toast";

interface GridStackNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GridStackStatic {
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

// Versioned v2 layout storage key so older cramped h=1/h=2 cached layouts do not clip widgets
const LAYOUT_KEY = (tenantId: string) => `pfaas:demo:grid-layout:v2:${tenantId}`;
const DM_LAYOUT_KEY = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLayout:v2:${tenantId}:${roleId}`;

function loadLayout(tenantId: string): GridStackNode[] | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(LAYOUT_KEY(tenantId));
    if (stored) return JSON.parse(stored);
  } catch {
    /* ignore */
  }
  return null;
}

function loadDmLayout(tenantId: string, roleId: string): GridStackNode[] | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(DM_LAYOUT_KEY(tenantId, roleId));
    if (stored) return JSON.parse(stored);
  } catch {
    /* ignore */
  }
  return null;
}

function saveLayoutTo(key: string, layout: GridStackNode[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(layout));
  } catch {
    /* ignore */
  }
}

export function DashboardGrid() {
  const { runtime, hiddenWidgets } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const roleId = runtime.user.roles[0] ?? "anon";

  const isLayoutLocked = (() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(`pfaas:dashboardLock:${tenantId}:${roleId}`) === "true";
    } catch {
      return false;
    }
  })();

  const canEdit = !isLayoutLocked && hasPermission(runtime.user, "settings.manage");

  const layout = resolveDashboardLayout(runtime, hiddenWidgets);
  const widgets = resolveWidgets(runtime, layout);

  const gridRef = useRef<HTMLDivElement>(null);
  const gridInstanceRef = useRef<GridStackInstance | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [layoutDensity, setLayoutDensity] = useState<"balanced" | "full">("balanced");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const { byModule, orderedSections } = useMemo(() => {
    const map = new Map<string, ResolvedWidget[]>();
    for (const w of widgets) {
      const arr = map.get(w.definition.module) ?? [];
      arr.push(w);
      map.set(w.definition.module, arr);
    }
    const sections = enabledModules
      .filter((m) => map.has(m.manifest.id))
      .map((m) => ({ module: m, items: map.get(m.manifest.id)! }));
    return { byModule: map, orderedSections: sections };
  }, [widgets, enabledModules]);

  const effectiveFilter =
    moduleFilter === "all" || byModule.has(moduleFilter) ? moduleFilter : "all";
  const visibleSections =
    effectiveFilter === "all"
      ? orderedSections
      : orderedSections.filter((s) => s.module.manifest.id === effectiveFilter);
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

    if (effectiveFilter !== "all") {
      return packWidgetPlacements(
        visibleWidgets.map((w) => ({
          id: w.definition.id,
          w: w.placement.w,
          h: w.placement.h,
          category: w.definition.category,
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

  // Mount GridStack ONLY when interactive Edit Layout mode is active on desktop.
  // Normal viewing mode uses the spacious natural-height CSS Grid so widgets render
  // at their full width and full natural length without clipping or scrollbars.
  const useGridStackEdit = editMode && canEdit && !isMobileViewport;

  useEffect(() => {
    if (!useGridStackEdit) {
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
          cellHeight: 96,
          margin: 12,
          staticGrid: false,
          disableResize: false,
          disableDrag: false,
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
          } catch {
            /* ignore */
          }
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
          /* safe to ignore */
        }
      }
      gridInstanceRef.current = null;
      setWidgetMounts([]);
    };
  }, [useGridStackEdit, tenantId, canEdit, visibleWidgets.length, effectiveFilter, buildNodes]);

  const toggleEditMode = () => {
    if (!canEdit) return;
    if (effectiveFilter !== "all") {
      setModuleFilter("all");
    }
    const next = !editMode;
    setEditMode(next);
    toast({
      title: next ? "Layout editing enabled" : "Layout locked",
      description: next
        ? "Drag and resize widgets freely. Changes save automatically."
        : "Returned to full-height spacious widget view.",
    });
  };

  const resetLayout = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(activeLayoutKeyRef.current);
      window.localStorage.removeItem(LAYOUT_KEY(tenantId));
      window.localStorage.removeItem(DM_LAYOUT_KEY(tenantId, roleId));
    }
    setLayoutDensity("balanced");
    setEditMode(false);
    toast({
      title: "Layout reset",
      description: "Analytics widgets restored to default full-width arrangement.",
    });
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
    <div className="space-y-6">
      {/* Unified Analytics Toolbar: Module Filters + Width Mode + Edit Layout */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-card px-4 py-3 shadow-xs">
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
              <span>All Modules</span>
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
            <span className="font-semibold text-foreground">
              {orderedSections[0]?.module.manifest.name ?? "Analytics Widgets"}
            </span>
            <span className="tabular-nums">· {visibleWidgets.length} widgets</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/* Density toggle: Balanced 2-col vs Full-Width stack */}
          {!editMode ? (
            <div
              className="hidden items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5 sm:inline-flex"
              role="group"
              aria-label="Widget width layout"
            >
              <button
                type="button"
                onClick={() => setLayoutDensity("balanced")}
                aria-pressed={layoutDensity === "balanced"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  layoutDensity === "balanced"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Balanced</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutDensity("full")}
                aria-pressed={layoutDensity === "full"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  layoutDensity === "full"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Rows3 className="h-3.5 w-3.5" />
                <span>Full Width</span>
              </button>
            </div>
          ) : null}

          {canEdit && !isMobileViewport ? (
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
                {editMode ? "Done Editing" : "Edit Layout"}
              </Button>
              {editMode ? (
                <Button size="sm" variant="ghost" onClick={resetLayout} className="h-7 gap-1 px-2 text-xs">
                  <RotateCcw className="h-3 w-3" /> Reset
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Interactive GridStack Edit Mode OR Spacious Full-Width / Full-Natural-Height Module Sections */}
      {useGridStackEdit ? (
        <>
          <div className="-mx-3 -mt-3">
            <div
              ref={gridRef}
              className="grid-stack grid-stack-edit-mode"
              style={{ minHeight: 240 }}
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
                  <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-5 py-3">
                    <h3 className="truncate text-sm font-semibold text-foreground">
                      {widgetDef.definition.title}
                    </h3>
                    <span className="shrink-0 text-xs capitalize text-muted-foreground">
                      {modMeta?.name ?? widgetDef.definition.module} · {widgetDef.definition.category}
                    </span>
                  </div>
                  <div className="flex-1 overflow-auto p-5">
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
      ) : (
        <div className="space-y-8">
          {visibleSections.map(({ module, items }) => {
            const ModIcon = module.manifest.icon;
            const spanMap = computeWidgetSpanMap(
              items.map((w) => ({
                id: w.definition.id,
                category: w.definition.category,
                defaultW: w.definition.defaultSize?.w,
              })),
              layoutDensity === "full",
            );

            return (
              <section
                key={module.manifest.id}
                aria-label={`${module.manifest.name} analytics widgets`}
                className="space-y-4"
              >
                {/* Clean section divider header so modules never bleed into a congested soup */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    {ModIcon ? (
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                        style={{
                          background: `${module.manifest.accentColor}1a`,
                          color: module.manifest.accentColor,
                        }}
                      >
                        <ModIcon className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                    <h3 className="text-sm font-semibold text-foreground">
                      {module.manifest.name}
                    </h3>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      · {items.length} widget{items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {effectiveFilter === "all" && orderedSections.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setModuleFilter(module.manifest.id)}
                      className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Focus module
                    </button>
                  ) : null}
                </div>

                {/* Spacious adaptive grid: 100% full width for metrics/tables/alerts/queues/solo charts,
                    generous 50/50 split for paired charts, full natural height with zero clipping */}
                <div
                  className={cn(
                    "grid grid-cols-1 items-stretch gap-5",
                    layoutDensity === "balanced" && "lg:grid-cols-2",
                  )}
                >
                  {items.map((widgetDef) => {
                    const Comp = widgetDef.definition.component;
                    const isFull = spanMap[widgetDef.definition.id] === "full";
                    return (
                      <article
                        key={widgetDef.definition.id}
                        className={cn(
                          "flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs transition-colors hover:border-primary/25",
                          isFull && layoutDensity === "balanced" && "lg:col-span-2",
                        )}
                      >
                        <ModuleErrorBoundary name={widgetDef.definition.title}>
                          <div className="flex h-full flex-col">
                            <header className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-5 py-3">
                              <h4 className="truncate text-sm font-semibold text-foreground">
                                {widgetDef.definition.title}
                              </h4>
                              <span className="shrink-0 text-xs capitalize text-muted-foreground">
                                {widgetDef.definition.category}
                              </span>
                            </header>
                            <div className="flex-1 overflow-x-auto p-5">
                              <Comp
                                instanceId={`${widgetDef.definition.id}-${layoutDensity}`}
                                widgetId={widgetDef.definition.id}
                              />
                            </div>
                          </div>
                        </ModuleErrorBoundary>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Scoped GridStack edit-mode framing */}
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
          border-radius: 0.75rem !important;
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

export { CustomizeDashboardDialog } from "@/components/platform/dashboard-grid";
