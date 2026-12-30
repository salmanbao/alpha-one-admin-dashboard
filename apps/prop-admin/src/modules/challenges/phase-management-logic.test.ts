import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Challenge } from "@/lib/platform/mock-data";
import {
  SEED_PHASES,
  auditPhaseLadders,
  buildPhasesCsvRows,
  computePhaseManagementKpis,
  computeProgramFunnel,
  enrichPhasesWithLiveChallenges,
  filterAndOrderPhases,
  getEligibleMigrationTargets,
  validateMigrationDelete,
  validatePhaseForm,
} from "./phase-management-logic";

const SAMPLE_CHALLENGES: Challenge[] = [
  {
    id: "c-1",
    tenantId: "tenant-alpha",
    traderId: "t-1",
    traderName: "Trader One",
    name: "2-Step Standard",
    phase: "phase-1",
    accountSize: 100000,
    profitTarget: 8000,
    maxDrawdown: 10000,
    dailyDrawdown: 5000,
    progressPct: 35,
    daysLeft: 18,
    currentProfit: 2800,
    status: "in-progress",
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "c-2",
    tenantId: "tenant-alpha",
    traderId: "t-2",
    traderName: "Trader Two",
    name: "2-Step Standard",
    phase: "funded",
    accountSize: 50000,
    profitTarget: 0,
    maxDrawdown: 5000,
    dailyDrawdown: 2500,
    progressPct: 100,
    daysLeft: 0,
    currentProfit: 1800,
    status: "funded",
    createdAt: "2026-12-02T00:00:00.000Z",
  },
];

describe("phase-management-logic", () => {
  it("SEED_PHASES pass auditPhaseLadders with zero errors", () => {
    const issues = auditPhaseLadders(SEED_PHASES);
    assert.equal(issues.filter((i) => i.severity === "error").length, 0);
  });

  it("auditPhaseLadders catches missing funded stage, daily >= max, and harder verification", () => {
    const broken = SEED_PHASES.filter((p) => p.id !== "ph-2s-3").map((p) =>
      p.id === "ph-2s-2"
        ? { ...p, profitTargetPct: 12, dailyDrawdownPct: 10, maxDrawdownPct: 10 }
        : p,
    );
    const issues = auditPhaseLadders(broken);
    assert.ok(issues.some((i) => i.id === "missing-funded-prog-2step" && i.severity === "error"));
    assert.ok(issues.some((i) => i.id === "dd-invalid-ph-2s-2" && i.severity === "error"));
    assert.ok(issues.some((i) => i.id === "verif-harder-ph-2s-2" && i.severity === "warning"));
  });

  it("enriches live tenant challenges and computes funnel & KPIs accurately", () => {
    const enriched = enrichPhasesWithLiveChallenges(SEED_PHASES, SAMPLE_CHALLENGES);
    const p1 = enriched.find((p) => p.id === "ph-2s-1")!;
    assert.equal(p1.liveActiveCount, 1);
    assert.equal(p1.totalActiveTraders, 1241);

    const funnel = computeProgramFunnel(enriched, "prog-2step");
    assert.equal(funnel.stages.length, 3);
    assert.equal(funnel.endToEndPassRatePct, 8.1); // 18.4% * 44.2% = 8.13%

    const kpis = computePhaseManagementKpis(enriched, auditPhaseLadders(SEED_PHASES));
    assert.equal(kpis.totalPhases, SEED_PHASES.length);
    assert.equal(kpis.totalPrograms, 4);
    assert.equal(kpis.fundedStageCount, 4);
    assert.ok(kpis.totalActiveTraders > 3000);
  });

  it("blocks deleting sole funded stage and validates migration & phase forms", () => {
    const enriched = enrichPhasesWithLiveChallenges(SEED_PHASES, []);
    const funded2s = enriched.find((p) => p.id === "ph-2s-3")!;
    const blocked = getEligibleMigrationTargets(enriched, funded2s);
    assert.equal(blocked.canDelete, false);

    const eval2s = enriched.find((p) => p.id === "ph-2s-1")!;
    const allowed = getEligibleMigrationTargets(enriched, eval2s);
    assert.equal(allowed.canDelete, true);
    assert.ok(allowed.targets.length >= 2);

    assert.ok(validateMigrationDelete("", "short", 100).length === 2);
    assert.equal(validateMigrationDelete("ph-2s-2", "Consolidate into verification", 100).length, 0);

    const formErrs = validatePhaseForm({
      programId: "prog-2step",
      programName: "2-Step Standard",
      name: "",
      stageType: "evaluation",
      profitTargetPct: 0,
      dailyDrawdownPct: 10,
      maxDrawdownPct: 10,
      drawdownModel: "static",
      minTradingDays: 5,
      maxCalendarDays: 3,
      leverage: "1:100",
      profitSplitPct: 0,
      brokerGroup: "",
      platform: "MT5",
      transitionMode: "auto_on_target",
      requireFlatPositions: true,
      kycRequiredOnEntry: false,
      consistencyCapPct: 0,
    });
    assert.ok(formErrs.length >= 4);

    const filtered = filterAndOrderPhases(enriched, {
      programId: "prog-3step",
      stageType: "all",
      drawdownModel: "all",
      search: "Stage",
    });
    assert.equal(filtered.length, 3);
    assert.equal(buildPhasesCsvRows(filtered).length, 3);
  });
});
