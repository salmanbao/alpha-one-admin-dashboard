/**
 * Pure layout & alignment helpers for the Prop Firm Admin Overview home page.
 *
 * Encapsulates deterministic grid column sizing, natural-height full/half span
 * allocation for Analytics widgets, and 12-column GridStack row packing so
 * widgets render at full width and full natural height without clipping,
 * overlap, or awkward half-empty orphan rows.
 */

export const PRIMARY_KPI_LIMIT = 4;

export type WidgetSpanMode = "full" | "half";

export interface PackableWidgetInput {
  id: string;
  w?: number;
  h?: number;
  category?: string;
}

export interface PackedWidgetPlacement {
  widgetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL_WIDTH_CATEGORIES = new Set(["metric", "table", "alert", "ai"]);

/**
 * Determine whether a widget naturally requires 100% row width so multi-column
 * KPI strips, tables, approval queues, and AI insight panels never get squeezed.
 */
export function isFullWidthWidget(category?: string, declaredW?: number): boolean {
  if (typeof declaredW === "number" && Number.isFinite(declaredW) && declaredW >= 8) {
    return true;
  }
  return Boolean(category && FULL_WIDTH_CATEGORIES.has(category));
}

/**
 * Compute generous category-aware row heights for GridStack edit mode
 * (with `cellHeight: 96`) so charts, tables, and metric strips are never clipped.
 */
export function getRecommendedGridHeight(category?: string, declaredH?: number): number {
  const baseH =
    typeof declaredH === "number" && Number.isFinite(declaredH) && declaredH > 0
      ? Math.round(declaredH)
      : 0;

  if (category === "metric") return Math.max(baseH, 3);
  if (category === "table" || category === "alert" || category === "leaderboard" || category === "ai") {
    return Math.max(baseH, 5);
  }
  return Math.max(baseH, 4);
}

/**
 * Assign `"full"` (lg:col-span-2) or `"half"` (1 of 2 columns) to each widget
 * within a module section or flat list while guaranteeing ZERO empty half-row
 * holes:
 * - If `forceFullWidth` is true, every widget spans 100% width.
 * - Metrics, tables, alerts, AI widgets, and `defaultW >= 8` always span 100%.
 * - If a half-width widget ends up solo before a full-width widget or at the
 *   end of the list, it automatically promotes to `"full"`.
 */
export function computeWidgetSpanMap(
  widgets: ReadonlyArray<{ id: string; category?: string; defaultW?: number }>,
  forceFullWidth = false,
): Record<string, WidgetSpanMode> {
  const result: Record<string, WidgetSpanMode> = {};
  if (widgets.length === 0) return result;

  if (forceFullWidth) {
    for (const w of widgets) {
      result[w.id] = "full";
    }
    return result;
  }

  let pendingHalfId: string | null = null;

  for (const w of widgets) {
    if (isFullWidthWidget(w.category, w.defaultW)) {
      if (pendingHalfId) {
        result[pendingHalfId] = "full";
        pendingHalfId = null;
      }
      result[w.id] = "full";
    } else if (pendingHalfId) {
      result[pendingHalfId] = "half";
      result[w.id] = "half";
      pendingHalfId = null;
    } else {
      pendingHalfId = w.id;
    }
  }

  if (pendingHalfId) {
    result[pendingHalfId] = "full";
  }

  return result;
}

/**
 * Pack widgets into a `cols`-column grid (default 12) for GridStack edit mode
 * with four strict invariants:
 * 1. Zero vertical overlap: each new row advances `y` by the previous row's max `h`.
 * 2. Equalized row baselines: widgets sharing a row adopt that row's max `h`.
 * 3. Generous minimum heights so charts and tables are never vertically clipped.
 * 4. No ragged solo trailing row: any solo widget narrower than `cols` expands to `cols`.
 */
export function packWidgetPlacements(
  widgets: readonly PackableWidgetInput[],
  cols = 12,
): PackedWidgetPlacement[] {
  if (widgets.length === 0) return [];

  const rows: Array<Array<{ id: string; w: number; h: number }>> = [];
  let currentRow: Array<{ id: string; w: number; h: number }> = [];
  let currentWidth = 0;

  for (const item of widgets) {
    const rawW = isFullWidthWidget(item.category, item.w)
      ? cols
      : Number.isFinite(item.w) && (item.w ?? 0) > 0
        ? Math.round(item.w!)
        : 6;
    const clampedW = Math.min(Math.max(rawW, 1), cols);
    const clampedH = getRecommendedGridHeight(item.category, item.h);

    if (currentRow.length > 0 && currentWidth + clampedW > cols) {
      rows.push(currentRow);
      currentRow = [];
      currentWidth = 0;
    }

    currentRow.push({ id: item.id, w: clampedW, h: clampedH });
    currentWidth += clampedW;
  }

  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  const placements: PackedWidgetPlacement[] = [];
  let cursorY = 0;

  for (const row of rows) {
    const rowMaxH = row.reduce((max, item) => Math.max(max, item.h), 3);
    const totalW = row.reduce((sum, item) => sum + item.w, 0);

    if (row.length === 1 && totalW < cols) {
      placements.push({
        widgetId: row[0].id,
        x: 0,
        y: cursorY,
        w: cols,
        h: rowMaxH,
      });
    } else {
      const remainder = Math.max(0, cols - totalW);
      let cursorX = 0;
      row.forEach((item, idx) => {
        const finalW = idx === row.length - 1 ? item.w + remainder : item.w;
        placements.push({
          widgetId: item.id,
          x: cursorX,
          y: cursorY,
          w: finalW,
          h: rowMaxH,
        });
        cursorX += finalW;
      });
    }

    cursorY += rowMaxH;
  }

  return placements;
}

/**
 * Responsive grid class for the primary Overview KPI strip.
 * Keeps desktop rows cleanly balanced (no cramped 5-column squeeze or empty slots).
 */
export function getKpiGridClasses(count: number): string {
  if (count <= 1) return "grid grid-cols-1 gap-4 items-stretch";
  if (count === 2) return "grid grid-cols-1 gap-4 sm:grid-cols-2 items-stretch";
  if (count === 3) return "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 items-stretch";
  return "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 items-stretch";
}

/**
 * Responsive grid class for RoleDeskWorkbench quick-action tiles so 1–4 actions
 * always span edge-to-edge without leaving empty trailing tracks.
 */
export function getActionGridClasses(count: number): string {
  if (count <= 1) return "grid grid-cols-1 gap-3 items-stretch";
  if (count === 2) return "grid grid-cols-1 gap-3 sm:grid-cols-2 items-stretch";
  if (count === 3) return "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 items-stretch";
  return "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 items-stretch";
}

/**
 * Responsive grid class for Attention Center severity groups.
 * Pairs two groups side-by-side on large viewports; when three groups are active,
 * the third group spans cleanly across the bottom row via `shouldAttentionGroupSpanFull`.
 */
export function getAttentionGridClasses(activeGroupCount: number): string {
  if (activeGroupCount <= 1) return "grid grid-cols-1 gap-4 items-stretch";
  return "grid grid-cols-1 gap-4 lg:grid-cols-2 items-stretch";
}

export function shouldAttentionGroupSpanFull(index: number, totalActiveGroups: number): boolean {
  return totalActiveGroups > 1 && totalActiveGroups % 2 === 1 && index === totalActiveGroups - 1;
}
