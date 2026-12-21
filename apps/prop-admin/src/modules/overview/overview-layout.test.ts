import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRIMARY_KPI_LIMIT,
  computeWidgetSpanMap,
  getActionGridClasses,
  getAttentionGridClasses,
  getKpiGridClasses,
  getRecommendedGridHeight,
  isFullWidthWidget,
  packWidgetPlacements,
  shouldAttentionGroupSpanFull,
} from "./overview-layout.ts";

describe("Prop Firm Admin Overview layout invariants", () => {
  it("gives full width to metrics, tables, alerts, AI panels, and promotes solo charts to full width", () => {
    assert.equal(isFullWidthWidget("metric", 6), true);
    assert.equal(isFullWidthWidget("table", 6), true);
    assert.equal(isFullWidthWidget("alert", 6), true);
    assert.equal(isFullWidthWidget("ai", 6), true);
    assert.equal(isFullWidthWidget("chart", 6), false);
    assert.equal(isFullWidthWidget("chart", 12), true);

    const spans = computeWidgetSpanMap([
      { id: "overview", category: "metric", defaultW: 12 },
      { id: "chart-1", category: "chart", defaultW: 6 },
      { id: "chart-2", category: "chart", defaultW: 6 },
      { id: "chart-solo", category: "chart", defaultW: 6 },
      { id: "queue", category: "table", defaultW: 6 },
    ]);

    assert.deepEqual(spans, {
      overview: "full",
      "chart-1": "half",
      "chart-2": "half",
      "chart-solo": "full",
      queue: "full",
    });

    const forcedFull = computeWidgetSpanMap(
      [
        { id: "chart-1", category: "chart", defaultW: 6 },
        { id: "chart-2", category: "chart", defaultW: 6 },
      ],
      true,
    );
    assert.deepEqual(forcedFull, { "chart-1": "full", "chart-2": "full" });
  });

  it("enforces generous non-clipped GridStack heights by widget category", () => {
    assert.equal(getRecommendedGridHeight("metric", 1), 3);
    assert.equal(getRecommendedGridHeight("chart", 2), 4);
    assert.equal(getRecommendedGridHeight("table", 2), 5);
    assert.equal(getRecommendedGridHeight("alert", 2), 5);
    assert.equal(getRecommendedGridHeight("chart", 6), 6);
  });

  it("packs 12-column widgets with zero vertical overlap, equalized row baselines, and full-width tables", () => {
    const packed = packWidgetPlacements([
      { id: "w1", w: 6, h: 2, category: "chart" },
      { id: "w2", w: 6, h: 5, category: "chart" },
      { id: "w3", w: 6, h: 2, category: "table" },
      { id: "w4", w: 6, h: 2, category: "chart" },
    ]);

    assert.equal(packed.length, 4);

    // Row 1: w1 + w2 share y=0 and equalized height h=5
    assert.deepEqual(packed[0], { widgetId: "w1", x: 0, y: 0, w: 6, h: 5 });
    assert.deepEqual(packed[1], { widgetId: "w2", x: 6, y: 0, w: 6, h: 5 });

    // Row 2: table expands to full 12 columns and height 5 at y=5
    assert.deepEqual(packed[2], { widgetId: "w3", x: 0, y: 5, w: 12, h: 5 });

    // Row 3: solo trailing chart expands cleanly to full 12 columns at y=10
    assert.deepEqual(packed[3], { widgetId: "w4", x: 0, y: 10, w: 12, h: 4 });
  });

  it("never produces overlapping rectangles for mixed widget sizes", () => {
    const packed = packWidgetPlacements([
      { id: "k1", w: 12, h: 1, category: "metric" },
      { id: "k2", w: 4, h: 2, category: "chart" },
      { id: "k3", w: 4, h: 3, category: "chart" },
      { id: "k4", w: 4, h: 4, category: "chart" },
      { id: "k5", w: 6, h: 2, category: "table" },
    ]);

    for (let i = 0; i < packed.length; i++) {
      for (let j = i + 1; j < packed.length; j++) {
        const a = packed[i];
        const b = packed[j];
        const overlapsX = a.x < b.x + b.w && a.x + a.w > b.x;
        const overlapsY = a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlapsX && overlapsY, false, `Widgets ${a.widgetId} and ${b.widgetId} overlap`);
      }
    }
  });

  it("uses 4-column balanced primary KPI grid and adapts cleanly for 1-3 items", () => {
    assert.equal(PRIMARY_KPI_LIMIT, 4);
    assert.match(getKpiGridClasses(1), /grid-cols-1/);
    assert.match(getKpiGridClasses(2), /sm:grid-cols-2/);
    assert.match(getKpiGridClasses(3), /lg:grid-cols-3/);
    assert.match(getKpiGridClasses(4), /xl:grid-cols-4/);
    assert.match(getKpiGridClasses(8), /xl:grid-cols-4/);
  });

  it("adapts action tile grids and attention center spanning cleanly", () => {
    assert.match(getActionGridClasses(2), /sm:grid-cols-2/);
    assert.match(getActionGridClasses(3), /lg:grid-cols-3/);
    assert.match(getActionGridClasses(4), /xl:grid-cols-4/);

    assert.match(getAttentionGridClasses(1), /grid-cols-1/);
    assert.match(getAttentionGridClasses(2), /lg:grid-cols-2/);
    assert.equal(shouldAttentionGroupSpanFull(0, 2), false);
    assert.equal(shouldAttentionGroupSpanFull(1, 2), false);
    assert.equal(shouldAttentionGroupSpanFull(2, 3), true);
    assert.equal(shouldAttentionGroupSpanFull(0, 3), false);
  });
});
