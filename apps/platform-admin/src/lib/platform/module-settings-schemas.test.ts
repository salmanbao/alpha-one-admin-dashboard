import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODULE_SCHEMAS,
  getModuleDependents,
  getModuleParamSchema,
  isPlatformKernelModule,
  resolveModuleParams,
  validateModuleParamValue,
} from "./module-settings-schemas";
import { MODULE_GOVERNANCE_VIEWS, tenantModuleCatalog } from "./module-catalog";
import {
  clearModuleSettingsOverride,
  readConfigEcosystem,
  saveModuleSettingsOverride,
} from "./config-ecosystem-store";
import type { FrontendModule } from "./types";

const EXPECTED_MODULE_IDS = [
  "super-admin",
  ...tenantModuleCatalog.map((mod) => mod.manifest.id),
];

describe("module-settings-schemas", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("identifies super-admin as the platform kernel module", () => {
    expect(isPlatformKernelModule("super-admin")).toBe(true);
    expect(isPlatformKernelModule("trading")).toBe(false);
    expect(isPlatformKernelModule("payouts")).toBe(false);
  });

  it("defines dedicated non-fallback schemas for all 37 modules", () => {
    expect(EXPECTED_MODULE_IDS).toHaveLength(37);
    for (const moduleId of EXPECTED_MODULE_IDS) {
      expect(MODULE_SCHEMAS[moduleId], `missing MODULE_SCHEMAS["${moduleId}"]`).toBeDefined();
      const schema = getModuleParamSchema(moduleId, moduleId);
      expect(schema.length).toBeGreaterThanOrEqual(2);
      expect(schema.some((param) => param.key === `${moduleId}_enabled`)).toBe(false);
      expect(schema.some((param) => param.key === `${moduleId}_sync_interval_sec`)).toBe(false);
      expect(schema.some((param) => param.key === `${moduleId}_audit_level`)).toBe(false);
    }

    const kernelKeys = MODULE_SCHEMAS["super-admin"].map((p) => p.key);
    expect(kernelKeys).toContain("session_idle_timeout_min");
    expect(kernelKeys).toContain("maker_checker_quorum");
    expect(kernelKeys).toContain("impersonation_readonly_enforced");
    expect(kernelKeys).toContain("kill_switch_cooldown_sec");
    expect(MODULE_SCHEMAS["super-admin"].every((p) => p.scope === "global")).toBe(true);
  });

  it("maps every module governance link to a real viewRegistry key", () => {
    const routerPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "./view-router.tsx",
    );
    const routerSrc = fs.readFileSync(routerPath, "utf8");
    const block = routerSrc.match(/export const viewRegistry[^=]*=\s*\{([\s\S]*?)\n\};/);
    expect(block).toBeTruthy();

    const registryKeys = new Set<string>();
    for (const line of block![1].split("\n")) {
      const m = line.match(/^\s*(?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*dynamic\(/i);
      if (m) registryKeys.add(m[1] ?? m[2]);
    }

    for (const moduleId of EXPECTED_MODULE_IDS) {
      const links = MODULE_GOVERNANCE_VIEWS[moduleId];
      expect(links, `missing MODULE_GOVERNANCE_VIEWS["${moduleId}"]`).toBeDefined();
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(
          registryKeys.has(link.viewId),
          `MODULE_GOVERNANCE_VIEWS["${moduleId}"] references unknown viewId "${link.viewId}"`,
        ).toBe(true);
      }
    }
  });

  it("resolves 3-tier inheritance across factory, global override, and tenant override", () => {
    const baseStore = {};
    const factory = resolveModuleParams("trading", "Trading", "tenant-alpha", baseStore);
    const levFactory = factory.params.find((p) => p.key === "default_leverage");
    expect(levFactory?.value).toBe("100");
    expect(levFactory?.inheritedValue).toBe("100");
    expect(levFactory?.source).toBe("factory");
    expect(factory.hasScopeOverride).toBe(false);

    const storeWithGlobal = {
      "trading:global": {
        moduleId: "trading",
        tenantId: "global",
        values: { default_leverage: "50", max_open_lots: 25 },
        updatedAt: "2026-12-20T10:00:00Z",
        updatedBy: "Super Admin",
      },
    };

    const globalView = resolveModuleParams("trading", "Trading", "global", storeWithGlobal);
    const levGlobal = globalView.params.find((p) => p.key === "default_leverage");
    expect(levGlobal?.value).toBe("50");
    expect(levGlobal?.inheritedValue).toBe("100");
    expect(levGlobal?.source).toBe("global_override");
    expect(globalView.hasScopeOverride).toBe(true);

    const inheritedView = resolveModuleParams("trading", "Trading", "tenant-alpha", storeWithGlobal);
    const levInherited = inheritedView.params.find((p) => p.key === "default_leverage");
    expect(levInherited?.value).toBe("50");
    expect(levInherited?.inheritedValue).toBe("50");
    expect(levInherited?.source).toBe("inherited_global");
    expect(inheritedView.hasScopeOverride).toBe(false);

    const storeWithTenant = {
      ...storeWithGlobal,
      "trading:tenant-alpha": {
        moduleId: "trading",
        tenantId: "tenant-alpha",
        values: { default_leverage: "25" },
        updatedAt: "2026-12-21T10:00:00Z",
        updatedBy: "Ops Admin",
      },
    };

    const tenantView = resolveModuleParams("trading", "Trading", "tenant-alpha", storeWithTenant);
    const levTenant = tenantView.params.find((p) => p.key === "default_leverage");
    const lotsTenant = tenantView.params.find((p) => p.key === "max_open_lots");
    expect(levTenant?.value).toBe("25");
    expect(levTenant?.inheritedValue).toBe("50");
    expect(levTenant?.source).toBe("tenant_override");
    expect(lotsTenant?.value).toBe("25");
    expect(lotsTenant?.source).toBe("inherited_global");
    expect(tenantView.hasScopeOverride).toBe(true);
  });

  it("ignores tenant-scoped overrides for super-admin and stays global", () => {
    const store = {
      "super-admin:global": {
        moduleId: "super-admin",
        tenantId: "global",
        values: { session_idle_timeout_min: 30 },
        updatedAt: "2026-12-20T10:00:00Z",
        updatedBy: "Super Admin",
      },
      "super-admin:tenant-alpha": {
        moduleId: "super-admin",
        tenantId: "tenant-alpha",
        values: { session_idle_timeout_min: 99 },
        updatedAt: "2026-12-21T10:00:00Z",
        updatedBy: "Rogue Actor",
      },
    };

    const resolved = resolveModuleParams("super-admin", "Super Admin", "tenant-alpha", store);
    const timeout = resolved.params.find((p) => p.key === "session_idle_timeout_min");
    expect(timeout?.value).toBe("30");
    expect(timeout?.source).toBe("global_override");
    expect(resolved.savedBy).toBe("Super Admin");
  });

  it("validates number bounds, select options, toggles, and text parameters", () => {
    const numSpec = MODULE_SCHEMAS["super-admin"].find((p) => p.key === "session_idle_timeout_min")!;
    expect(validateModuleParamValue(numSpec, "15")).toBeNull();
    expect(validateModuleParamValue(numSpec, "")).toMatch(/numeric/i);
    expect(validateModuleParamValue(numSpec, "abc")).toMatch(/valid number/i);
    expect(validateModuleParamValue(numSpec, "2")).toMatch(/at least 5 min/i);
    expect(validateModuleParamValue(numSpec, "200")).toMatch(/at most 120 min/i);

    const selectSpec = MODULE_SCHEMAS["super-admin"].find((p) => p.key === "maker_checker_quorum")!;
    expect(validateModuleParamValue(selectSpec, "2")).toBeNull();
    expect(validateModuleParamValue(selectSpec, "5")).toMatch(/Choose one of/i);

    const toggleSpec = MODULE_SCHEMAS["super-admin"].find((p) => p.key === "block_self_approval")!;
    expect(validateModuleParamValue(toggleSpec, "true")).toBeNull();
    expect(validateModuleParamValue(toggleSpec, "false")).toBeNull();
    expect(validateModuleParamValue(toggleSpec, "yes")).toMatch(/true or false/i);

    expect(
      validateModuleParamValue(
        {
          key: "label",
          label: "Label",
          type: "text",
          defaultValue: "alpha",
          description: "desc",
          scope: "global",
          group: "General",
        },
        "   ",
      ),
    ).toMatch(/cannot be empty/i);
  });

  it("computes downstream dependents accurately", () => {
    const mockModules = [
      { manifest: { id: "settings", name: "Settings", version: "1.0.0", dependencies: [] } },
      { manifest: { id: "trading", name: "Trading", version: "1.0.0", dependencies: ["settings"] } },
      { manifest: { id: "risk", name: "Risk", version: "1.0.0", dependencies: ["trading"] } },
      { manifest: { id: "payouts", name: "Payouts", version: "1.0.0", dependencies: ["trading", "kyc"] } },
    ] as unknown as FrontendModule[];

    const dependents = getModuleDependents("trading", mockModules);
    expect(dependents.map((m) => m.manifest.id)).toEqual(["risk", "payouts"]);
    expect(getModuleDependents("payouts", mockModules)).toEqual([]);
  });

  it("clearModuleSettingsOverride deletes persisted override and returns false when absent", () => {
    expect(clearModuleSettingsOverride("trading", "tenant-alpha", "Tester")).toBe(false);

    saveModuleSettingsOverride(
      "trading",
      "tenant-alpha",
      { default_leverage: "50" },
      "Tester",
      "test setup",
    );
    expect(readConfigEcosystem().moduleSettings["trading:tenant-alpha"]).toBeDefined();

    const cleared = clearModuleSettingsOverride(
      "trading",
      "tenant-alpha",
      "Tester",
      "reset back to inherited defaults",
    );
    expect(cleared).toBe(true);
    expect(readConfigEcosystem().moduleSettings["trading:tenant-alpha"]).toBeUndefined();
    expect(clearModuleSettingsOverride("trading", "tenant-alpha", "Tester")).toBe(false);
  });
});
