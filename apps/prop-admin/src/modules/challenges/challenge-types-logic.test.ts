import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Challenge } from "@/lib/platform/mock-data";
import type { ChallengeTemplateRecord } from "@/modules/challenges/challenge-templates-store";
import {
  SEED_CHALLENGE_TYPES,
  buildChallengeTypesCsvRows,
  buildCustomTypeRecord,
  buildUnifiedChallengeTypes,
  computeChallengeTypesKpis,
  computeLifecycleBlastRadius,
  filterAndSortChallengeTypes,
  validateLifecycleReason,
  validateQuickCreateType,
} from "./challenge-types-logic";

const SAMPLE_LIVE_CHALLENGES: Challenge[] = [
  {
    id: "ch-1",
    tenantId: "tenant-alpha",
    traderId: "t-1",
    traderName: "Alice",
    name: "2-Phase Standard 100K",
    phase: "phase-1",
    accountSize: 100000,
    profitTarget: 8000,
    maxDrawdown: 10000,
    dailyDrawdown: 5000,
    progressPct: 42,
    daysLeft: 20,
    currentProfit: 3360,
    status: "in-progress",
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "ch-2",
    tenantId: "tenant-alpha",
    traderId: "t-2",
    traderName: "Bob",
    name: "Instant Funded Pro 50K",
    phase: "funded",
    accountSize: 50000,
    profitTarget: 0,
    maxDrawdown: 3000,
    dailyDrawdown: 1500,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 2200,
    status: "funded",
    createdAt: "2026-12-05T00:00:00.000Z",
  },
];

const SAMPLE_WIZARD_TEMPLATE: ChallengeTemplateRecord = {
  id: "tpl-holiday-1",
  name: "Holiday Promo 2-Step",
  description: "Seasonal evaluation launched from wizard.",
  type: "2-step",
  drawdownModel: "static",
  sizes: [
    { id: "s1", size: 25000, price: 149, split: 85 },
    { id: "s2", size: 100000, price: 399, split: 85 },
  ],
  phases: [
    { id: "p1", label: "Phase 1", target: 8, daily: 5, overall: 10, minDays: 3, timeLimited: false },
    { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 3, timeLimited: false },
  ],
  fundedStage: {
    profitSplitPct: 85,
    payoutFrequency: "Bi-Weekly",
    firstWithdrawalDelay: "14 days",
    minPayoutUsd: 100,
    leverage: "1:100",
    maxLotSize: 50,
    allowWeekendHolding: true,
    allowNewsTrading: false,
    allowEaCopy: true,
    consistencyRule: false,
  },
  scalingPlan: {
    enabled: true,
    increaseSplitOnScale: true,
    triggerPayouts: 4,
    scalePctPerStep: 25,
    maxScaleAmount: 400000,
    maxProfitSplitPct: 90,
  },
  addOns: [],
  publishedAt: "2026-12-28T00:00:00.000Z",
  publishedBy: "Admin QA",
};

describe("challenge-types-logic", () => {
  it("merges seeded types, wizard templates, custom types, overrides, and live challenges", () => {
    const custom = buildCustomTypeRecord(
      {
        name: "Swing Pro 2-Step",
        tagline: "Low-leverage swing challenge",
        category: "2-step",
        drawdownModel: "static",
        phasesCount: 2,
        minSize: 25000,
        maxSize: 100000,
        entryFeeUsd: 249,
        fundedSplitPct: 80,
        targetPct: 8,
        dailyLossPct: 5,
        maxDrawdownPct: 10,
        feeRefundable: true,
        scalingEnabled: true,
        platforms: ["MT5"],
        initialStatus: "draft",
      },
      "QA",
      50,
    );

    const unified = buildUnifiedChallengeTypes(
      SEED_CHALLENGE_TYPES,
      [SAMPLE_WIZARD_TEMPLATE],
      [custom],
      { "ct-2step-std": { featured: false, status: "archived" } },
      SAMPLE_LIVE_CHALLENGES,
    );

    assert.equal(unified.length, SEED_CHALLENGE_TYPES.length + 2);
    assert.ok(unified.some((r) => r.source === "wizard" && r.name === "Holiday Promo 2-Step"));
    assert.ok(unified.some((r) => r.source === "custom" && r.name === "Swing Pro 2-Step"));

    const std = unified.find((r) => r.id === "ct-2step-std")!;
    assert.equal(std.status, "archived");
    assert.equal(std.featured, false);
    assert.equal(std.liveActiveCount, 1);

    const inst = unified.find((r) => r.id === "ct-instant-pro")!;
    assert.equal(inst.liveFundedCount, 1);
  });

  it("filters out archived by default and surfaces them on archived status tab", () => {
    const unified = buildUnifiedChallengeTypes(
      SEED_CHALLENGE_TYPES,
      [],
      [],
      { "ct-3step-bootcamp": { status: "archived" } },
      [],
    );

    const activeAll = filterAndSortChallengeTypes(unified, {
      search: "",
      status: "all",
      category: "all",
      drawdownModel: "all",
      sortBy: "order",
    });
    assert.ok(!activeAll.some((r) => r.id === "ct-3step-bootcamp"));

    const archivedOnly = filterAndSortChallengeTypes(unified, {
      search: "",
      status: "archived",
      category: "all",
      drawdownModel: "all",
      sortBy: "order",
    });
    assert.equal(archivedOnly.length, 1);
    assert.equal(archivedOnly[0].id, "ct-3step-bootcamp");

    const byRev = filterAndSortChallengeTypes(unified, {
      search: "",
      status: "all",
      category: "all",
      drawdownModel: "all",
      sortBy: "revenue",
    });
    assert.equal(byRev[0].id, "ct-2step-std");

    const eodOnly = filterAndSortChallengeTypes(unified, {
      search: "",
      status: "all",
      category: "all",
      drawdownModel: "eod_trailing",
      sortBy: "order",
    });
    assert.ok(eodOnly.every((r) => r.drawdownModel === "eod_trailing"));
  });

  it("computes KPIs and blast radius accurately", () => {
    const unified = buildUnifiedChallengeTypes(SEED_CHALLENGE_TYPES, [], [], {}, []);
    const kpis = computeChallengeTypesKpis(unified);

    assert.equal(kpis.totalCount, 6);
    assert.equal(kpis.publishedCount, 4);
    assert.equal(kpis.pausedCount, 1);
    assert.equal(kpis.unlistedCount, 1);
    assert.equal(kpis.revenue30dUsd, 164800 + 86980 + 54400 + 31620);
    assert.ok(kpis.blendedPassRatePct > 0 && kpis.blendedPassRatePct < 20);
    assert.ok(kpis.avgTicketUsd > 0);

    const std = unified.find((r) => r.id === "ct-2step-std")!;
    const blast = computeLifecycleBlastRadius(std, "pause");
    assert.equal(blast.severity, "high");
    assert.equal(blast.sold30dImpacted, 412);
    assert.equal(blast.revenue30dAtRiskUsd, 164800);
    assert.equal(blast.activeEvalsGrandfathered, 1240);
    assert.equal(blast.summaryLines.length, 3);
  });

  it("validates quick-create form, audit reasons, and builds CSV rows", () => {
    assert.ok(validateLifecycleReason("short") !== null);
    assert.equal(validateLifecycleReason("Q4 risk review pause"), null);

    const dupErrors = validateQuickCreateType(
      {
        name: "2-Step Standard",
        tagline: "",
        category: "2-step",
        drawdownModel: "static",
        phasesCount: 2,
        minSize: 50000,
        maxSize: 10000,
        entryFeeUsd: 100,
        fundedSplitPct: 80,
        targetPct: 8,
        dailyLossPct: 10,
        maxDrawdownPct: 10,
        feeRefundable: true,
        scalingEnabled: true,
        platforms: [],
        initialStatus: "draft",
      },
      ["2-Step Standard"],
    );
    assert.ok(dupErrors.some((e) => e.includes("already exists")));
    assert.ok(dupErrors.some((e) => e.includes("range")));
    assert.ok(dupErrors.some((e) => e.includes("strictly less")));
    assert.ok(dupErrors.some((e) => e.includes("platform")));

    const unified = buildUnifiedChallengeTypes(SEED_CHALLENGE_TYPES, [], [], {}, []);
    const csvRows = buildChallengeTypesCsvRows(unified);
    assert.equal(csvRows.length, 6);
    assert.equal(csvRows[0].Name, "2-Step Standard");
  });
});
