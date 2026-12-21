import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRIMARY_KPI_LIMIT,
  getActionGridClasses,
  getAttentionGridClasses,
  getKpiGridClasses,
  packWidgetPlacements,
  shouldAttentionGroupSpanFull,
} from "./overview-layout.ts";

describe("Prop Firm Admin Overview layout invariants", () => {
  it("packs 12-column widgets with zero vertical overlap and equalized row baselines", () => {
    const packed = packWidgetPlacements([
      { id: "w1", w: 6, h: 3 },
      { id: "w2", w: 6, h: 4 },
      { id: "w3", w: 6, h: 3 },
      { id: "w4", w: 6, h: 3 },
      { id: "w5", w: 6, h: 2 },
    ]);

    assert.equal(packed.length, 5);

    // Row 1: w1 + w2 share y=0 and equalized height h=4
    assert.deepEqual(packed[0], { widgetId: "w1", x: 0, y: 0, w: 6, h: 4 });
    assert.deepEqual(packed[1], { widgetId: "w2", x: 6, y: 0, w: 6, h: 4 });

    // Row 2: starts at y=4 (previous row maxH), zero overlap with Row 1
    assert.deepEqual(packed[2], { widgetId: "w3", x: 0, y: 4, w: 6, h: 3 });
    assert.deepEqual(packed[3], { widgetId: "w4", x: 6, y: 4, w: 6, h: 3 });

    // Row 3: solo trailing widget expands cleanly to full 12 columns
    assert.deepEqual(packed[4], { widgetId: "w5", x: 0, y: 7, w: 12, h: 2 });
  });

  it("fills trailing unused columns on multi-item rows so every row is flush right", () => {
    const packed = packWidgetPlacements([
      { id: "a", w: 4, h: 3 },
      { id: "b", w: 4, h: 3 },
      { id: "c", w: 8, h: 3 },
    ]);

    // Row 1 has a (w=4) + b (w=4) -> b absorbs 4 remainder cols -> total 12
    assert.equal(packed[0].x, 0);
    assert.equal(packed[0].w, 4);
    assert.equal(packed[1].x, 4);
    assert.equal(packed[1].w, 8);
    assert.equal(packed[0].w + packed[1].w, 12);

    // Row 2 has solo c -> expands to 12 at y=3
    assert.deepEqual(packed[2], { widgetId: "c", x: 0, y: 3, w: 12, h: 3 });
  });

  it("never produces overlapping rectangles for mixed widget sizes", () => {
    const packed = packWidgetPlacements([
      { id: "k1", w: 12, h: 2 },
      { id: "k2", w: 4, h: 5 },
      { id: "k3", w: 4, h: 3 },
      { id: "k4", w: 4, h: 4 },
      { id: "k5", w: 6, h: 3 },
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
