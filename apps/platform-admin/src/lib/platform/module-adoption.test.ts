import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeModuleAdoption } from "./module-adoption";

test("computeModuleAdoption returns empty array when no tenants exist", () => {
  const res = computeModuleAdoption([], [{ manifest: { id: "trading", name: "Trading" } }]);
  assert.deepEqual(res, []);
});

test("computeModuleAdoption computes sorted percentages and kill-switch flags", () => {
  const tenants = [
    { id: "t1", enabledModules: ["trading", "payouts", "risk"] },
    { id: "t2", enabledModules: ["trading", "risk"] },
    { id: "t3", enabledModules: ["trading"] },
  ];
  const catalog = [
    { manifest: { id: "payouts", name: "Payouts" } },
    { manifest: { id: "trading", name: "Trading" } },
    { manifest: { id: "risk", name: "Risk Management" } },
    { manifest: { id: "ai", name: "AI / LLM" } },
  ];
  const killSwitches = [{ moduleId: "risk", disabled: true }];

  const result = computeModuleAdoption(tenants, catalog, killSwitches, 10);
  assert.equal(result[0]?.moduleId, "trading");
  assert.equal(result[0]?.adoptionPercent, 100);
  assert.equal(result[0]?.killSwitched, false);

  const riskEntry = result.find((r) => r.moduleId === "risk");
  assert.equal(riskEntry?.adoptionPercent, 67);
  assert.equal(riskEntry?.enabledCount, 2);
  assert.equal(riskEntry?.killSwitched, true);

  const aiEntry = result.find((r) => r.moduleId === "ai");
  assert.equal(aiEntry?.adoptionPercent, 0);
});

test("platform-admin module-catalog covers all prop-admin core & optional modules", () => {
  const catalogSrc = fs.readFileSync(
    path.resolve(process.cwd(), "apps/platform-admin/src/lib/platform/module-catalog.ts"),
    "utf8",
  );
  const requiredModules = [
    "settings",
    "trading",
    "challenges",
    "risk",
    "payouts",
    "pendings",
    "analytics",
    "affiliates",
    "accounting",
    "marketing",
    "crm",
    "kyc",
    "audit",
    "ai",
    "support",
    "economics",
    "integrations",
    "compliance",
    "notifications",
    "stitch",
  ];
  for (const modId of requiredModules) {
    assert.ok(
      catalogSrc.includes(`id: "${modId}"`),
      `Expected module-catalog.ts to include "${modId}"`,
    );
  }
});
