"use client";

/**
 * PFaaS Platform — Dashboard Manager (Super Admin, spec §23)
 *
 * Lets the platform admin configure widget layouts on a per-tenant +
 * per-role basis for all white-label prop firm admin/trader dashboards.
 *
 * Capabilities:
 *   • Tenant + Role selector (prop-admin / trader scoped roles)
 *   • GridStack drag-and-drop editor with widget library sidebar
 *   • Add/remove widgets, lock/unlock tenant layout, preview as tenant
 *   • Layouts persisted to localStorage keyed by `{tenantId}:{roleId}`
 *
 * Storage:
 *   `pfaas:dashboardLayout:{tenantId}:{roleId}` — GridStack node array
 *   `pfaas:dashboardLock:{tenantId}:{roleId}`   — boolean lock flag
 *
 * This tool does NOT interfere with the regular tenant dashboard
 * (`pfaas:gridLayout:{tenantId}`) — different namespace, different scope.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

import { usePlatform, PlatformContext, type PlatformContextValue } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { saveDashboardLayoutMirrored } from "@/lib/platform/config-ecosystem-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { makeTermResolver } from "@/lib/platform/terminology";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  resolveDashboardLayout,
  resolveWidgets,
} from "@/lib/platform/dashboard-engine";
import { roles as allRoles } from "@/lib/platform/mock-data";
import type {
  AuthUser,
  DashboardWidgetPlacement,
  ModuleRuntimeContext,
  RoleDefinition,
  TenantContext,
  WidgetCategory,
  WidgetDefinition,
} from "@/lib/platform/types";

import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { EmptyState, ModuleErrorBoundary } from "@/components/platform/guards";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@pfaas/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Building2,
  Users,
  Eye,
  Save,
  RotateCcw,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Search,
  Pencil,
  ShieldCheck,
  PackageOpen,
  CheckCircle2,
  Download,
  Sparkles,
  RefreshCw,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* GridStack local types (we use the JS API directly via dynamic import) */
/* ------------------------------------------------------------------ */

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

interface GridStackInstance {
  on(event: string, cb: (event: Event, items: GridStackNode[]) => void): void;
  off(event: string): void;
  save(saveContent: boolean, saveGridOpt: boolean): GridStackNode[];
  destroy(detach: boolean): void;
  setStatic(value: boolean): void;
  addWidget(el: HTMLElement, options?: Record<string, unknown>): HTMLElement;
  removeWidget(el: HTMLElement, removeDOM: boolean): void;
}

/* ------------------------------------------------------------------ */
/* Storage helpers                                                     */
/* ------------------------------------------------------------------ */

const layoutKey = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLayout:${tenantId}:${roleId}`;
const v2LayoutKey = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLayout:v2:${tenantId}:${roleId}`;
const lockKey = (tenantId: string, roleId: string) =>
  `pfaas:dashboardLock:${tenantId}:${roleId}`;

function loadSavedLayout(tenantId: string, roleId: string): GridStackNode[] | null {
  if (typeof window === "undefined") return null;
  try {
    const stored =
      window.localStorage.getItem(v2LayoutKey(tenantId, roleId)) ??
      window.localStorage.getItem(layoutKey(tenantId, roleId));
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return null;
    return parsed as GridStackNode[];
  } catch {
    return null;
  }
}

function saveLayoutToStorage(tenantId: string, roleId: string, layout: GridStackNode[]) {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(layout);
    window.localStorage.setItem(layoutKey(tenantId, roleId), serialized);
    window.localStorage.setItem(v2LayoutKey(tenantId, roleId), serialized);
  } catch { /* ignore quota */ }
}

function clearLayoutFromStorage(tenantId: string, roleId: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(layoutKey(tenantId, roleId));
    window.localStorage.removeItem(v2LayoutKey(tenantId, roleId));
  } catch { /* ignore */ }
}

function loadLock(tenantId: string, roleId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(lockKey(tenantId, roleId)) === "true";
  } catch {
    return false;
  }
}

function saveLock(tenantId: string, roleId: string, value: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(lockKey(tenantId, roleId), value ? "true" : "false");
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* Runtime context builder                                             */
/* ------------------------------------------------------------------ */

/**
 * Build a ModuleRuntimeContext that *simulates* the selected tenant+role
 * combination. Used by the dashboard engine to resolve the widget set the
 * tenant+role would see, so the platform admin can preview/edit it.
 */
function buildContext(
  tenant: TenantContext,
  role: RoleDefinition,
  baseUser: AuthUser,
): ModuleRuntimeContext {
  const previewUser: AuthUser = {
    ...baseUser,
    id: `preview-${tenant.id}-${role.id}`,
    name: `${role.name} (Preview)`,
    email: "",
    initials: role.name.slice(0, 2).toUpperCase(),
    roles: [role.id],
    permissions: role.permissions,
    application: role.application,
    tenantId: tenant.id,
    lastActiveAt: new Date().toISOString(),
  };
  return {
    application: role.application,
    tenant,
    user: previewUser,
    permissions: role.permissions,
    enabledModules: tenant.enabledModules,
    enabledFeatures: tenant.enabledFeatures,
  };
}

/* ------------------------------------------------------------------ */
/* Widget renderer — mounts a React widget into a grid item's content */
/* ------------------------------------------------------------------ */

function renderWidgetInto(
  container: HTMLElement,
  widget: WidgetDefinition,
  ctx: ModuleRuntimeContext,
  rootMap: Map<string, Root>,
  platformValue: PlatformContextValue,
) {
  // Unmount any previous root for this widget id (avoid leaks on re-render).
  // Deferred to a microtask: calling root.unmount() synchronously while React
  // is mid-render of another root triggers "synchronously unmount a root
  // while React was already rendering" race warnings.
  const previous = rootMap.get(widget.id);
  if (previous) {
    queueMicrotask(() => {
      try { previous.unmount(); } catch { /* ignore */ }
    });
    rootMap.delete(widget.id);
  }

  const root = createRoot(container);
  rootMap.set(widget.id, root);

  const moduleInfo = moduleRegistry.get(widget.module);
  const accentColor = moduleInfo?.manifest.accentColor ?? "var(--brand-primary)";
  const moduleName = moduleInfo?.manifest.name ?? widget.module;
  const Comp = widget.component;

  // Widgets defined in the tenant module catalog have metadata only
  // (components live in the prop-admin bundle). Mount a rich styled preview
  // card inside `root.render(...)` so the grid item populates cleanly.
  if (!Comp) {
    root.render(
      <PlatformContext.Provider value={{ ...platformValue, runtime: ctx }}>
        <div className="flex h-full flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-terra-soft bg-terra-surface/30 px-4 py-2.5">
            <h3 className="text-[13px] font-medium text-foreground">{widget.title}</h3>
            <div className="flex items-center gap-1.5">
              <span
                className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                style={{ background: `${accentColor}14`, color: accentColor }}
              >
                {moduleName}
              </span>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                {widget.category}
              </span>
            </div>
          </div>
          <div className="flex flex-1 flex-col justify-between gap-2 p-4">
            <p className="text-xs text-muted-foreground">
              {widget.description ?? `${widget.title} telemetry slot for ${ctx.tenant?.name ?? "tenant"}.`}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md border bg-muted/30 p-2">
                <p className="text-[10px] text-muted-foreground">Grid Size</p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {widget.defaultSize.w}×{widget.defaultSize.h}
                </p>
              </div>
              <div className="rounded-md border bg-muted/30 p-2">
                <p className="text-[10px] text-muted-foreground">Permission</p>
                <p className="truncate font-mono text-[11px] font-medium">{widget.permission}</p>
              </div>
              <div className="rounded-md border bg-muted/30 p-2">
                <p className="text-[10px] text-muted-foreground">Target</p>
                <p className="truncate text-[11px] font-medium">{ctx.user.roles[0]}</p>
              </div>
            </div>
          </div>
        </div>
      </PlatformContext.Provider>,
    );
    return;
  }

  // Synthesize a placement for the widget instance id (grid coords read at runtime)
  const placement: DashboardWidgetPlacement = {
    widgetId: widget.id,
    x: Number(container.parentElement?.getAttribute("gs-x") ?? 0),
    y: Number(container.parentElement?.getAttribute("gs-y") ?? 0),
    w: Number(container.parentElement?.getAttribute("gs-w") ?? widget.defaultSize.w),
    h: Number(container.parentElement?.getAttribute("gs-h") ?? widget.defaultSize.h),
  };

  root.render(
    // Widgets are mounted into an imperative DOM container, which makes a
    // separate React root that inherits NO context. Re-provide the platform
    // context here with `runtime` overridden so the widget previews the
    // SELECTED tenant + role instead of the operator's own context.
    <PlatformContext.Provider value={{ ...platformValue, runtime: ctx }}>
    <ModuleErrorBoundary name={widget.title}>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-terra-soft bg-terra-surface/30 px-4 py-2.5">
          <h3 className="text-[13px] font-medium text-foreground">{widget.title}</h3>
          <div className="flex items-center gap-1.5">
            <span
              className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
              style={{ background: `${accentColor}14`, color: accentColor }}
              title={moduleName}
            >
              {moduleName}
            </span>
            <span
              className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground"
              style={{ background: "var(--muted)" }}
            >
              {widget.category}
            </span>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <Comp
            instanceId={`${widget.id}-${ctx.tenant?.id ?? "platform"}-${ctx.user.roles[0] ?? "anon"}-${placement.x}-${placement.y}`}
            widgetId={widget.id}
          />
        </div>
      </div>
    </ModuleErrorBoundary>
    </PlatformContext.Provider>,
  );
}

function unmountWidget(widgetId: string, rootMap: Map<string, Root>) {
  const root = rootMap.get(widgetId);
  if (root) {
    // Defer unmount past any in-flight render (see note in renderWidgetInto)
    queueMicrotask(() => {
      try { root.unmount(); } catch { /* ignore */ }
    });
    rootMap.delete(widgetId);
  }
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const WIDGET_CATEGORIES: WidgetCategory[] = [
  "metric",
  "chart",
  "table",
  "feed",
  "progress",
  "status",
  "heatmap",
  "leaderboard",
  "ai",
  "alert",
  "action",
];

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function DashboardManagerPage() {
  const platformValue = usePlatform();
  const allTenants = useTenants();
  const tenants = useMemo(() => {
    const firms = allTenants.filter((t) => t.id !== "platform");
    return firms.length > 0 ? firms : allTenants;
  }, [allTenants]);
  const { user, tenant, navigate } = platformValue;
  const actor = user?.name ?? "Platform Operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const term = makeTermResolver(tenant);

  // Non-super-admin roles (prop-admin + trader scopes only)
  const roles = useMemo(
    () => allRoles.filter((r) => r.application !== "super-admin"),
    [],
  );

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    tenants[0]?.id ?? "",
  );
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    roles[0]?.id ?? "",
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingSaveLayout, setPendingSaveLayout] = useState<GridStackNode[] | null>(null);

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.id === selectedTenantId),
    [tenants, selectedTenantId],
  );
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId),
    [roles, selectedRoleId],
  );

  const ctx = useMemo(() => {
    if (!selectedTenant || !selectedRole) return null;
    return buildContext(selectedTenant, selectedRole, user);
  }, [selectedTenant, selectedRole, user]);

  // Available widgets for the selected tenant+role (resolved from registry)
  const availableWidgets = useMemo<WidgetDefinition[]>(() => {
    if (!ctx) return [];
    return moduleRegistry.getWidgets(ctx);
  }, [ctx]);

  // Full widget library — across ALL modules, for the sidebar browser
  const widgetLibrary = useMemo<WidgetDefinition[]>(() => {
    return moduleRegistry.getAll().flatMap((m) => m.widgets ?? []);
  }, []);

  const moduleOptions = useMemo(() => {
    return moduleRegistry
      .getAll()
      .filter((m) => (m.widgets ?? []).length > 0)
      .map((m) => ({ id: m.manifest.id, name: m.manifest.name }));
  }, []);

  /* ----------------- UI / interaction state ----------------------- */

  const [previewMode, setPreviewMode] = useState(isReadOnly);
  const effectivePreview = isReadOnly || previewMode;
  const [isLocked, setIsLocked] = useState(false);

  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [placedIds, setPlacedIds] = useState<Set<string>>(new Set());
  const [layoutNonce, setLayoutNonce] = useState(0); // force re-init

  /* ----------------- GridStack refs -------------------------------- */

  const gridRef = useRef<HTMLDivElement>(null);
  const gridInstanceRef = useRef<GridStackInstance | null>(null);
  const rootMapRef = useRef<Map<string, Root>>(new Map());
  const [isGridReady, setIsGridReady] = useState(false);

  /* ----------------- Lock state sync ------------------------------ */

  useEffect(() => {
    if (!selectedTenantId || !selectedRoleId) return;
    setIsLocked(loadLock(selectedTenantId, selectedRoleId));
  }, [selectedTenantId, selectedRoleId, layoutNonce]);

  /* ----------------- Refresh placed-widget-id set ----------------- */

  const refreshPlacedIds = useCallback(() => {
    if (!gridInstanceRef.current) {
      setPlacedIds(new Set());
      return;
    }
    try {
      const current = gridInstanceRef.current.save(false, false) as GridStackNode[];
      setPlacedIds(new Set(current.map((n) => n.id)));
    } catch {
      setPlacedIds(new Set());
    }
  }, []);

  /* ----------------- Initialize / re-init GridStack --------------- */

  useEffect(() => {
    if (!ctx || !gridRef.current) return;

    let grid: GridStackInstance | null = null;
    let cancelled = false;

    // Clean up previous React roots
    for (const root of rootMapRef.current.values()) {
      try { root.unmount(); } catch { /* ignore */ }
    }
    rootMapRef.current.clear();
    gridInstanceRef.current = null;
    setIsGridReady(false);

    import("gridstack").then((gsModule) => {
      const GridStack = (gsModule as unknown as { GridStack: GridStackStatic }).GridStack;
      if (cancelled || !gridRef.current || !ctx) return;

      // Clear DOM
      gridRef.current.innerHTML = "";

      // Resolve default auto-layout + widget set for this ctx
      const layout = resolveDashboardLayout(ctx);
      const resolved = resolveWidgets(ctx, layout);
      const defById = new Map(resolved.map((w) => [w.definition.id, w.definition]));

      // Read saved layout (per-tenant+role)
      const roleId = ctx.user.roles[0];
      const tenantId = ctx.tenant?.id;
      const saved = tenantId && roleId ? loadSavedLayout(tenantId, roleId) : null;

      // Build nodes: saved if present and references resolvable widgets,
      // else fall back to the auto-layout from the dashboard engine.
      let nodes: GridStackNode[];
      if (saved && saved.length > 0) {
        nodes = saved.filter((n) => defById.has(n.id));
      } else {
        nodes = layout.widgets.map((p) => ({
          id: p.widgetId,
          x: p.x,
          y: p.y,
          w: p.w,
          h: p.h,
        }));
      }

      // Pre-build DOM with gs-* attributes — GridStack will auto-detect children
      for (const node of nodes) {
        const def = defById.get(node.id);
        if (!def) continue;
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

      // GridStack v11+ signature: init(options, el) — options FIRST.
      // Reversed args crash with "el.classList is undefined" (same fix as
      // gridstack-dashboard.tsx).
      grid = GridStack.init(
        {
          column: 12,
          cellHeight: 80,
          margin: 12,
          staticGrid: effectivePreview,
          disableResize: effectivePreview,
          disableDrag: effectivePreview,
          animate: true,
          float: false,
        },
        gridRef.current,
      );
      gridInstanceRef.current = grid;

      // Auto-persist layout on any change (drag/resize/add/remove)
      const persist = () => {
        if (!ctx?.tenant) return;
        const rid = ctx.user.roles[0];
        if (!rid) return;
        try {
          const currentLayout = grid!.save(false, false) as GridStackNode[];
          saveLayoutToStorage(ctx.tenant.id, rid, currentLayout);
          // Refresh placed-id state for the sidebar
          setPlacedIds(new Set(currentLayout.map((n) => n.id)));
        } catch { /* ignore */ }
      };
      grid.on("change", persist);
      grid.on("dragstop", persist);
      grid.on("resizestop", persist);
      grid.on("added", persist);
      grid.on("removed", persist);

      // Render widgets into each grid item's content div
      const items = gridRef.current.querySelectorAll(".grid-stack-item");
      items.forEach((item) => {
        const widgetId = item.getAttribute("gs-id");
        if (!widgetId) return;
        const def = defById.get(widgetId) ?? availableWidgets.find((w) => w.id === widgetId);
        if (!def) return;
        const contentEl = item.querySelector(".grid-stack-item-content");
        if (contentEl) {
          renderWidgetInto(contentEl as HTMLElement, def, ctx, rootMapRef.current, platformValue);
        }
      });

      setIsGridReady(true);
      // Initial sync of placed-ids for the sidebar
      try {
        const initial = grid.save(false, false) as GridStackNode[];
        setPlacedIds(new Set(initial.map((n) => n.id)));
      } catch { /* ignore */ }
    });

    return () => {
      cancelled = true;
      // Unmount React roots on cleanup
      for (const root of rootMapRef.current.values()) {
        try { root.unmount(); } catch { /* ignore */ }
      }
      rootMapRef.current.clear();
      if (grid) {
        try { grid.destroy(true); } catch { /* ignore */ }
      }
      gridInstanceRef.current = null;
      setIsGridReady(false);
    };
  }, [ctx, effectivePreview, layoutNonce]);

  /* ----------------- Filtered widget library ---------------------- */

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return widgetLibrary.filter((w) => {
      if (moduleFilter !== "all" && w.module !== moduleFilter) return false;
      if (categoryFilter !== "all" && w.category !== categoryFilter) return false;
      if (q && !w.title.toLowerCase().includes(q) && !w.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [widgetLibrary, moduleFilter, categoryFilter, searchQuery]);

  /* ----------------- Handlers ------------------------------------- */

  const handleAddWidget = useCallback(
    (widget: WidgetDefinition) => {
      if (!gridInstanceRef.current || !gridRef.current || !ctx || isReadOnly) return;
      if (effectivePreview) {
        toast({
          title: "Preview mode is on",
          description: "Exit preview mode to add widgets.",
        });
        return;
      }
      const grid = gridInstanceRef.current;

      // Determine next Y — append at the bottom of the existing grid
      let maxY = 0;
      try {
        const current = grid.save(false, false) as GridStackNode[];
        maxY = current.reduce((m, n) => Math.max(m, n.y + n.h), 0);
      } catch { /* ignore */ }

      const w = Math.min(widget.defaultSize.w, 12);
      const h = widget.defaultSize.h;

      // Build the element with gs-* attrs and a content div
      const el = document.createElement("div");
      el.className = "grid-stack-item";
      el.setAttribute("gs-id", widget.id);
      el.setAttribute("gs-w", String(w));
      el.setAttribute("gs-h", String(h));
      el.innerHTML = '<div class="grid-stack-item-content"></div>';

      try {
        grid.addWidget(el, {
          id: widget.id,
          x: 0,
          y: maxY,
          w,
          h,
          autoPosition: false,
        });
      } catch {
        // Fallback: append directly to DOM (GridStack may still pick it up)
        gridRef.current.appendChild(el);
      }

      // Render React widget into the freshly added content div
      const contentEl = el.querySelector(".grid-stack-item-content");
      if (contentEl) {
        renderWidgetInto(contentEl as HTMLElement, widget, ctx, rootMapRef.current, platformValue);
      }

      refreshPlacedIds();
      toast({
        title: "Widget added",
        description: `${widget.title} added to the layout.`,
      });
    },
    [ctx, effectivePreview, isReadOnly, refreshPlacedIds],
  );

  const handleRemoveWidget = useCallback(
    (widgetId: string) => {
      if (!gridInstanceRef.current || !gridRef.current || isReadOnly) return;
      if (effectivePreview) {
        toast({
          title: "Preview mode is on",
          description: "Exit preview mode to remove widgets.",
        });
        return;
      }
      const widget = widgetLibrary.find((w) => w.id === widgetId);
      const items = gridRef.current.querySelectorAll(".grid-stack-item");
      let removed = false;
      for (const item of Array.from(items)) {
        if (item.getAttribute("gs-id") === widgetId) {
          // Unmount the React root first to avoid React warnings
          unmountWidget(widgetId, rootMapRef.current);
          try {
            gridInstanceRef.current.removeWidget(item as HTMLElement, true);
          } catch { /* ignore */ }
          removed = true;
          break;
        }
      }
      if (removed) {
        refreshPlacedIds();
        toast({
          title: "Widget removed",
          description: `${widget?.title ?? widgetId} removed from the layout.`,
        });
      }
    },
    [widgetLibrary, effectivePreview, isReadOnly, refreshPlacedIds],
  );

  const handleRequestSave = useCallback(() => {
    if (!ctx?.tenant || !gridInstanceRef.current || !selectedRole || isReadOnly) return;
    try {
      const currentLayout = gridInstanceRef.current.save(false, false) as GridStackNode[];
      setPendingSaveLayout(currentLayout);
    } catch {
      toast({
        title: "Save failed",
        description: "Could not read the current layout grid.",
        variant: "destructive",
      });
    }
  }, [ctx, selectedRole, isReadOnly]);

  const handleConfirmMirroredSave = useCallback(
    (reason: string) => {
      if (!ctx?.tenant || !selectedRole || !pendingSaveLayout) return;
      const roleId = ctx.user.roles[0];
      if (!roleId) return;
      saveDashboardLayoutMirrored(ctx.tenant.id, roleId, pendingSaveLayout, actor, reason);
      setLastSyncedAt(new Date().toISOString());
      toast({
        title: "Layout published & mirrored",
        description: `Synced legacy and :v2: keys for ${ctx.tenant.name} — ${selectedRole.name}.`,
      });
      setPendingSaveLayout(null);
    },
    [ctx, selectedRole, pendingSaveLayout, actor],
  );

  const handleReset = useCallback(() => {
    if (!ctx?.tenant || !selectedRole || isReadOnly) return;
    const roleId = ctx.user.roles[0];
    if (!roleId) return;
    clearLayoutFromStorage(ctx.tenant.id, roleId);
    setLastSyncedAt(null);
    toast({
      title: "Layout reset to defaults",
      description: `Restored platform default layout and cleared :v2: override for ${ctx.tenant.name} — ${selectedRole.name}.`,
    });
    // Bump the nonce to force a clean GridStack re-init from auto-layout
    setLayoutNonce((n) => n + 1);
  }, [ctx, selectedRole, isReadOnly]);

  const handleToggleLock = useCallback(
    (value: boolean) => {
      if (!ctx?.tenant || !selectedRole || isReadOnly) return;
      const roleId = ctx.user.roles[0];
      if (!roleId) return;
      saveLock(ctx.tenant.id, roleId, value);
      setIsLocked(value);
      toast({
        title: value ? "Layout locked for tenant" : "Layout unlocked for tenant",
        description: value
          ? `${ctx.tenant.name} — ${selectedRole.name} can no longer customize their dashboard.`
          : `${ctx.tenant.name} — ${selectedRole.name} may customize their dashboard again.`,
      });
    },
    [ctx, selectedRole, isReadOnly],
  );

  const handleExport = useCallback(() => {
    if (!selectedTenant || !selectedRole) return;
    const rows = Array.from(placedIds).map((id) => {
      const def = widgetLibrary.find((w) => w.id === id);
      return {
        tenantId: selectedTenant.id,
        roleId: selectedRole.id,
        widgetId: id,
        title: def?.title ?? id,
        module: def?.module ?? "unknown",
        category: def?.category ?? "unknown",
      };
    });
    exportToCsv(
      rows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "roleId", header: "Role ID", value: (r) => r.roleId },
        { key: "widgetId", header: "Widget ID", value: (r) => r.widgetId },
        { key: "title", header: "Widget Title", value: (r) => r.title },
        { key: "module", header: "Module", value: (r) => r.module },
        { key: "category", header: "Category", value: (r) => r.category },
      ],
      `dashboard-layout-${selectedTenant.id}-${selectedRole.id}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }, [placedIds, selectedTenant, selectedRole, widgetLibrary]);

  const handleTogglePreview = useCallback(() => {
    if (isReadOnly) return;
    const next = !previewMode;
    setPreviewMode(next);
    if (gridInstanceRef.current) {
      try {
        gridInstanceRef.current.setStatic(next);
      } catch { /* ignore */ }
    }
    toast({
      title: next ? "Preview mode" : "Edit mode",
      description: next
        ? "Rendering exactly as the tenant will see it (read-only)."
        : "Drag, resize, add, and remove widgets. Publish to mirror to :v2:.",
    });
  }, [previewMode, isReadOnly]);

  /* ----------------- Render --------------------------------------- */

  // Guard against missing tenant/role (no tenants configured)
  if (!selectedTenant || !selectedRole || !ctx) {
    return (
      <Page>
        <PageHeader
          title="Dashboard Manager"
          description="Configure widget layouts per tenant and role."
          icon={LayoutDashboard}
        />
        <EmptyState
          title="No tenants available"
          description="Provision at least one non-platform tenant before configuring dashboard layouts."
          icon={Building2}
        />
      </Page>
    );
  }

  const mirroredKeyName = `pfaas:dashboardLayout:v2:${selectedTenant.id}:${selectedRole.id}`;

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Mirrored to Prop Firm Admin (:v2:)
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              {isLocked ? (
                <Badge variant="outline" className="gap-1 border-amber-600/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300">
                  <Lock className="h-3 w-3" /> Tenant Locked
                </Badge>
              ) : null}
              {lastSyncedAt ? (
                <span className="text-[11px] text-muted-foreground">
                  Last published: {new Date(lastSyncedAt).toLocaleTimeString()}
                </span>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Dashboard Manager
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure widget layouts for each tenant&apos;s admin and {term("trader").toLowerCase()} roles. Saves mirror directly to <code className="font-mono text-xs">{mirroredKeyName}</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              disabled={isReadOnly}
              onClick={handleTogglePreview}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              {effectivePreview ? (
                <>
                  <Pencil className="h-3.5 w-3.5" /> Exit Preview
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" /> Preview
                </>
              )}
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={isReadOnly}
              onClick={handleRequestSave}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" /> Save &amp; Mirror (:v2:)
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Dashboard manager metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Placed Widgets</span>
              <LayoutDashboard className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {placedIds.size}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Active on {selectedTenant.name}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Eligible Widgets</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {availableWidgets.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Permitted for {selectedRole.name}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Widget Library</span>
              <PackageOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {widgetLibrary.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {moduleOptions.length} modules
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Prop Admin Sync</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              v2 Mirror
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isLocked ? "Tenant edits locked" : "Tenant customization open"}
            </p>
          </div>
        </section>

        <div className="flex flex-col gap-4 lg:flex-row">
        {/* ============ Sidebar ============ */}
        <aside className="flex w-[280px] shrink-0 flex-col gap-3">
          {/* Tenant selector */}
          <Card className="shadow-none">
            <CardContent className="space-y-3 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" /> Tenant
              </div>
              <Select value={selectedTenantId} onValueChange={setSelectedTenantId}>
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue placeholder="Select a tenant" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-sm"
                          style={{ background: t.branding.primaryColor }}
                        />
                        <span>{t.name}</span>
                        <Badge variant="outline" className="ms-1 text-[9px]">
                          {t.plan}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTenant && (
                <div className="text-[11px] text-muted-foreground">
                  {selectedTenant.enabledModules.length} modules ·{" "}
                  {selectedTenant.enabledFeatures.length} features
                </div>
              )}
            </CardContent>
          </Card>

          {/* Role selector */}
          <Card className="shadow-none">
            <CardContent className="space-y-3 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Users className="h-3.5 w-3.5" /> Role
              </div>
              <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      <div className="flex items-center gap-2">
                        <span>{r.name}</span>
                        <Badge
                          variant="outline"
                          className="ms-1 text-[9px] capitalize"
                        >
                          {r.application === "prop-admin" ? "Admin" : term("trader")}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedRole && (
                <div className="text-[11px] text-muted-foreground">
                  {selectedRole.permissions.length} permissions ·{" "}
                  {availableWidgets.length} widgets available
                </div>
              )}
            </CardContent>
          </Card>

          {/* Widget Library */}
          <Card className="flex min-h-[300px] flex-1 flex-col shadow-none">
            <CardContent className="flex h-full flex-col gap-3 p-3.5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <LayoutDashboard className="h-3.5 w-3.5" /> Widget Library
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Add widgets to the layout or remove ones already placed.
                </p>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search widgets…"
                  className="h-8 ps-7 text-xs"
                />
              </div>

              {/* Filters */}
              <div className="grid grid-cols-2 gap-1.5">
                <Select value={moduleFilter} onValueChange={setModuleFilter}>
                  <SelectTrigger className="w-full" size="sm">
                    <SelectValue placeholder="Module" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All modules</SelectItem>
                    {moduleOptions.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-full" size="sm">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {WIDGET_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c} className="capitalize">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Separator />

              {/* Widget list */}
              <ScrollArea className="-mx-1 flex-1 px-1">
                <div className="space-y-1.5 pe-1">
                  {filteredLibrary.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                      <PackageOpen className="h-6 w-6 text-muted-foreground/60" />
                      <p className="text-[11px] text-muted-foreground">
                        No widgets match these filters.
                      </p>
                    </div>
                  ) : (
                    filteredLibrary.map((w) => {
                      const isPlaced = placedIds.has(w.id);
                      const moduleInfo = moduleRegistry.get(w.module);
                      const moduleName = moduleInfo?.manifest.name ?? w.module;
                      const accentColor = moduleInfo?.manifest.accentColor ?? "var(--brand-primary)";
                      return (
                        <div
                          key={w.id}
                          className={cn(
                            "group relative flex flex-col gap-1.5 rounded-lg border bg-card p-2.5 transition-all hover:border-terra hover:shadow-soft",
                            isPlaced && "border-terra-soft bg-terra-surface/40",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[12px] font-medium text-foreground">
                                {w.title}
                              </p>
                              <p className="truncate text-[10px] text-muted-foreground">
                                {w.description ?? w.id}
                              </p>
                            </div>
                            {isPlaced ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                              style={{
                                background: `${accentColor}14`,
                                color: accentColor,
                              }}
                            >
                              {moduleName}
                            </span>
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                              {w.category}
                            </span>
                            <span className="ms-auto rounded border border-terra-soft px-1 py-0.5 text-[9px] font-mono text-muted-foreground">
                              {w.defaultSize.w}×{w.defaultSize.h}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-end gap-1">
                            {isPlaced ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 gap-1 px-2 text-[11px]"
                                onClick={() => handleRemoveWidget(w.id)}
                                disabled={effectivePreview || isReadOnly}
                              >
                                <Trash2 className="h-3 w-3" /> Remove
                              </Button>
                            ) : (
                              <Button
                                variant="default"
                                size="sm"
                                className="h-6 gap-1 px-2 text-[11px]"
                                onClick={() => handleAddWidget(w)}
                                disabled={effectivePreview || isReadOnly}
                              >
                                <Plus className="h-3 w-3" /> Add
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>

          {/* Layout actions */}
          <Card className="shadow-none">
            <CardContent className="space-y-3 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5" /> Layout Actions
              </div>

              {/* Lock toggle */}
              <div className="flex items-center justify-between gap-2 rounded-md border border-terra-soft bg-terra-surface/30 px-3 py-2">
                <div className="flex items-center gap-2">
                  {isLocked ? (
                    <Lock className="h-4 w-4 text-tertiary" />
                  ) : (
                    <Unlock className="h-4 w-4 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-foreground">
                      {isLocked ? "Tenant locked" : "Tenant can customize"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {isLocked
                        ? "Tenant cannot edit their own dashboard."
                        : "Tenant may re-arrange their dashboard."}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={isLocked}
                  disabled={isReadOnly}
                  onCheckedChange={handleToggleLock}
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={handleReset}
                className="w-full gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
              </Button>
            </CardContent>
          </Card>
        </aside>

        {/* ============ Main editor ============ */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Mode indicator */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-terra bg-terra-surface/40 px-4 py-2.5">
            {effectivePreview ? (
              <Eye className="h-4 w-4 text-tertiary" />
            ) : (
              <Pencil className="h-4 w-4 text-primary" />
            )}
            <span className="text-sm font-medium text-foreground">
              {effectivePreview
                ? "Preview mode — read-only view of the tenant dashboard"
                : "Edit mode — drag, resize, add & remove widgets"}
            </span>
            <span className="text-xs text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground">
              {selectedTenant.name} · {selectedRole.name}
            </span>
            <span className="text-xs text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {placedIds.size} widget{placedIds.size !== 1 ? "s" : ""} placed
            </span>
            {isLocked && (
              <Badge
                variant="outline"
                className="ms-auto gap-1 border-amber-600/40 bg-amber-500/10 text-amber-700"
              >
                <Lock className="h-3 w-3" /> Locked for tenant
              </Badge>
            )}
          </div>

          {/* GridStack container */}
          {availableWidgets.length === 0 ? (
            <EmptyState
              title="No widgets available for this tenant + role"
              description="The selected tenant does not have any modules enabled that provide widgets for this role's application scope."
              icon={PackageOpen}
              hint="Enable modules for this tenant via the Tenant Detail screen."
            />
          ) : (
            <div
              ref={gridRef}
              className={cn(
                "grid-stack",
                !effectivePreview && "grid-stack-edit-mode",
              )}
              style={{ minHeight: 280 }}
            />
          )}

          {/* Inline CSS for GridStack widget styling (Terra theme) */}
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
              border-radius: var(--radius);
              overflow: hidden;
              box-shadow: var(--shadow-soft);
              background-color: var(--card);
              transition: box-shadow 200ms ease, transform 200ms ease;
            }
            .grid-stack-item-content:hover {
              box-shadow: 0 8px 30px rgba(46, 50, 48, 0.08);
            }
            .grid-stack-edit-mode .grid-stack-item-content {
              border: 2px dashed var(--primary);
              border-radius: var(--radius);
              cursor: move;
            }
            .grid-stack-edit-mode .grid-stack-item:hover .grid-stack-item-content {
              transform: scale(1.01);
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

          {/* Helper footer */}
          <p className="text-[11px] text-muted-foreground">
            {effectivePreview
              ? "Preview mode is read-only. Exit preview to modify the layout."
              : `Drag/resize edits mirror automatically to both legacy and Prop Firm Admin :v2: keys (${mirroredKeyName}). Click Save & Mirror (:v2:) to record a reason and audit event.`}
          </p>
        </div>
        </div>
      </PageContent>

      <SensitiveActionDialog
        open={pendingSaveLayout !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSaveLayout(null);
        }}
        actionKey="dashboard_layout.save"
        title={`Publish & mirror layout — ${selectedTenant.name}`}
        consequence={`Saves the GridStack layout for ${selectedRole.name} to both the legacy key and Prop Firm Admin's :v2: key.`}
        blastRadius={[
          `Tenant: ${selectedTenant.name} (${selectedTenant.id})`,
          `Target role: ${selectedRole.name} (${selectedRole.id})`,
          `Mirror key: ${mirroredKeyName}`,
          `${pendingSaveLayout?.length ?? 0} widget(s) placed in published grid`,
        ]}
        tenantId={selectedTenant.id}
        approvalPayload={{
          tenantId: selectedTenant.id,
          roleId: selectedRole.id,
          layout: pendingSaveLayout ?? [],
        }}
        beforeState={{
          tenant: selectedTenant.id,
          role: selectedRole.id,
          placedCount: placedIds.size,
        }}
        afterState={{
          tenant: selectedTenant.id,
          role: selectedRole.id,
          placedCount: pendingSaveLayout?.length ?? 0,
          mirroredToV2: true,
        }}
        requireReason
        onExecute={handleConfirmMirroredSave}
      />
    </Page>
  );
}
