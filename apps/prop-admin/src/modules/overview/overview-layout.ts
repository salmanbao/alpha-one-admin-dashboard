/**
 * Pure layout & alignment helpers for the Prop Firm Admin Overview home page.
 *
 * Encapsulates deterministic grid column sizing and 12-column GridStack row
 * packing so widget rows stay balanced, equal-height, and free of overlap or
 * orphan gaps across desktop and mobile viewports.
 */

export const PRIMARY_KPI_LIMIT = 4;

export interface PackableWidgetInput {
  id: string;
  w?: number;
  h?: number;
}

export interface PackedWidgetPlacement {
  widgetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pack widgets into a `cols`-column grid (default 12) with three strict invariants:
 * 1. Zero vertical overlap: each new row advances `y` by the previous row's max `h`.
 * 2. Equalized row baselines: widgets sharing a row adopt that row's max `h`.
 * 3. No ragged solo trailing row: if a row contains a single widget narrower than
 *    `cols`, expand it to `cols` so the row spans cleanly edge-to-edge.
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
    const rawW = Number.isFinite(item.w) && (item.w ?? 0) > 0 ? Math.round(item.w!) : 6;
    const rawH = Number.isFinite(item.h) && (item.h ?? 0) > 0 ? Math.round(item.h!) : 3;
    const clampedW = Math.min(Math.max(rawW, 1), cols);
    const clampedH = Math.max(rawH, 2);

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
    const rowMaxH = row.reduce((max, item) => Math.max(max, item.h), 2);
    const totalW = row.reduce((sum, item) => sum + item.w, 0);

    // If a row has a single widget narrower than `cols`, stretch it full-width.
    if (row.length === 1 && totalW < cols) {
      placements.push({
        widgetId: row[0].id,
        x: 0,
        y: cursorY,
        w: cols,
        h: rowMaxH,
      });
    } else {
      // Distribute any unused trailing columns on multi-item rows cleanly to the last item
      // so every row aligns flush with the right edge of the 12-column canvas.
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
 * the third group spans cleanly across the bottom row via `shouldSpanFullWidth`.
 */
export function getAttentionGridClasses(activeGroupCount: number): string {
  if (activeGroupCount <= 1) return "grid grid-cols-1 gap-4 items-stretch";
  return "grid grid-cols-1 gap-4 lg:grid-cols-2 items-stretch";
}

export function shouldAttentionGroupSpanFull(index: number, totalActiveGroups: number): boolean {
  return totalActiveGroups > 1 && totalActiveGroups % 2 === 1 && index === totalActiveGroups - 1;
}
