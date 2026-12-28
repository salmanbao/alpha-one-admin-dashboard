import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { bootstrapModules } from "@/lib/platform/module-bootstrap";
import {
  createFeatureFlag,
  evaluateFlagForTenant,
  readFeatureFlags,
  setFlagArchived,
  setTenantFlagOverride,
  updateFeatureFlagMetadata,
  type FeatureFlag,
} from "@/lib/platform/feature-flags-store";
import { readTenants } from "@/lib/platform/tenant-store";
import type { TenantContext } from "@/lib/platform/types";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { FeatureFlagsPage } = await import("./feature-flags-page");

const SAMPLE_TENANT = {
  id: "tenant-alpha",
  slug: "alpha",
  name: "Alpha Capital",
  application: "prop-admin",
  plan: "growth",
  status: "active",
  enabledModules: ["trading", "challenges"],
  enabledFeatures: ["challenges.two-phase", "risk.daily-drawdown"],
  moduleRollout: {},
} as unknown as TenantContext;

describe("feature-flags-store", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("seeds all 27 flags including the 8 original flags and 7 real tenant gates", () => {
    const flags = readFeatureFlags();
    expect(flags).toHaveLength(27);

    const ids = new Set(flags.map((f) => f.id));
    for (const requiredId of [
      "evaluation-pause",
      "auto-approval",
      "payment-rail",
      "new-onboarding",
      "ai-insights-beta",
      "experimental-chart",
      "mobile-app",
      "developer-api",
      "challenges.two-phase",
      "risk.daily-drawdown",
      "analytics.advanced",
      "analytics.cohorts",
      "ai.insights",
      "kyc.automated",
      "evaluations.halted",
    ]) {
      expect(ids.has(requiredId), `expected flag "${requiredId}"`).toBe(true);
    }
  });

  it("validates format and duplicates when creating custom flags", () => {
    const badKey = createFeatureFlag(
      {
        id: "INVALID KEY!",
        name: "Bad",
        description: "desc",
        scope: "global",
        category: "platform-infra",
      },
      "Tester",
    );
    expect(badKey.ok).toBe(false);

    const created = createFeatureFlag(
      {
        id: "payouts.instant-sepa",
        name: "Instant SEPA Payouts",
        description: "Enable instant EUR payouts.",
        scope: "global",
        category: "payouts-billing",
        moduleId: "payouts",
        environment: "production",
        enabled: true,
        stage: 25,
        criterion: "Failure rate > 1%",
      },
      "Tester",
    );
    expect(created.ok).toBe(true);
    expect(readFeatureFlags().some((f) => f.id === "payouts.instant-sepa")).toBe(true);

    const duplicate = createFeatureFlag(
      {
        id: "payouts.instant-sepa",
        name: "Dup",
        description: "dup",
        scope: "global",
        category: "payouts-billing",
      },
      "Tester",
    );
    expect(duplicate.ok).toBe(false);
  });

  it("updates metadata and archives/restores flags cleanly", () => {
    const updated = updateFeatureFlagMetadata(
      "auto-approval",
      { owner: "Risk Treasury", environment: "staging", name: "Auto-Approval v2" },
      "Tester",
    );
    expect(updated?.owner).toBe("Risk Treasury");
    expect(updated?.environment).toBe("staging");
    expect(updated?.name).toBe("Auto-Approval v2");

    const archived = setFlagArchived("auto-approval", true, "Tester", "superseded");
    expect(archived?.archived).toBe(true);
    expect(archived?.enabled).toBe(false);

    const restored = setFlagArchived("auto-approval", false, "Tester", "rollback");
    expect(restored?.archived).toBe(false);
  });

  it("toggles per-tenant enabledFeatures overrides via setTenantFlagOverride", () => {
    const target = readTenants().find((t) => t.id !== "platform");
    expect(target).toBeTruthy();

    setTenantFlagOverride("mobile-app", target!.id, true, "Tester", "pilot");
    expect(
      readTenants().find((t) => t.id === target!.id)?.enabledFeatures.includes("mobile-app"),
    ).toBe(true);

    setTenantFlagOverride("mobile-app", target!.id, false, "Tester", "end pilot");
    expect(
      readTenants().find((t) => t.id === target!.id)?.enabledFeatures.includes("mobile-app"),
    ).toBe(false);
  });

  it("evaluates flags deterministically across emergency, archive, env, override, and rollout stages", () => {
    const base: FeatureFlag = {
      id: "test.flag",
      name: "Test Flag",
      description: "desc",
      scope: "global",
      enabled: true,
      environment: "production",
      updatedBy: "Tester",
      updatedAt: new Date().toISOString(),
    };

    expect(evaluateFlagForTenant(base, SAMPLE_TENANT, "production", "engaged")).toMatchObject({
      active: false,
      source: "emergency_control",
    });

    expect(evaluateFlagForTenant({ ...base, archived: true }, SAMPLE_TENANT, "production")).toMatchObject({
      active: false,
      source: "archived",
    });

    expect(evaluateFlagForTenant({ ...base, enabled: false }, SAMPLE_TENANT, "production")).toMatchObject({
      active: false,
      source: "disabled",
    });

    expect(evaluateFlagForTenant(base, SAMPLE_TENANT, "staging")).toMatchObject({
      active: false,
      source: "environment_mismatch",
    });

    const overrideFlag: FeatureFlag = {
      ...base,
      id: "challenges.two-phase",
      scope: "tenant-override",
      environment: "all",
    };
    expect(evaluateFlagForTenant(overrideFlag, SAMPLE_TENANT, "production")).toMatchObject({
      active: true,
      source: "tenant_override",
    });

    const rollout0: FeatureFlag = {
      ...base,
      rollout: { stage: 0, criterion: "c", history: [] },
    };
    expect(evaluateFlagForTenant(rollout0, SAMPLE_TENANT, "production")).toMatchObject({
      active: false,
      source: "rollout_excluded",
    });

    const rollout100: FeatureFlag = {
      ...base,
      rollout: { stage: 100, criterion: "c", history: [] },
    };
    expect(evaluateFlagForTenant(rollout100, SAMPLE_TENANT, "production")).toMatchObject({
      active: true,
      source: "rollout_included",
    });

    const rollout50: FeatureFlag = {
      ...base,
      rollout: { stage: 50, criterion: "c", history: [] },
    };
    const evalA = evaluateFlagForTenant(rollout50, SAMPLE_TENANT, "production");
    const evalB = evaluateFlagForTenant(rollout50, SAMPLE_TENANT, "production");
    expect(evalA.bucket).toBe(evalB.bucket);
    expect(evalA.active).toBe(evalB.active);
    expect(evalA.bucket).toBeGreaterThanOrEqual(0);
    expect(evalA.bucket).toBeLessThan(100);
  });
});

describe("FeatureFlagsPage", () => {
  beforeAll(() => {
    bootstrapModules();
  });

  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(cleanup);

  it("renders all 27 flags, searches, and filters by scope", () => {
    render(<FeatureFlagsPage />);

    expect(screen.getByText("Feature Flags")).toBeTruthy();
    expect(screen.getByText("27 active flags")).toBeTruthy();
    expect(screen.getByText("Freeze All Payout Disbursements")).toBeTruthy();
    expect(screen.getByText("Two-Phase Challenges")).toBeTruthy();

    const search = screen.getByPlaceholderText(/Search flag keys, names, modules/i);
    fireEvent.change(search, { target: { value: "payouts.instant-crypto" } });
    expect(screen.getByText("Instant Crypto Payouts")).toBeTruthy();
    expect(screen.queryByText("Mobile App Access")).toBeNull();
  });

  it("opens Create Flag drawer and registers a new custom flag", () => {
    render(<FeatureFlagsPage />);

    fireEvent.click(screen.getByRole("button", { name: /Create Flag/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Flag Key"), {
      target: { value: "payouts.instant-wire" },
    });
    fireEvent.change(screen.getByLabelText("Display Name"), {
      target: { value: "Instant Wire Rail" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Create Flag$/i }));

    expect(screen.getByText("Instant Wire Rail")).toBeTruthy();
    expect(screen.getByText("28 active flags")).toBeTruthy();
  });

  it("enforces read-only mode in Tenant Override Matrix and renders Flag Simulator", () => {
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<FeatureFlagsPage />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /Create Flag/i }) as HTMLButtonElement).disabled).toBe(true);

    // Tenant Override Matrix tab
    const matrixTab = screen.getByRole("tab", { name: /Tenant Override Matrix/i });
    fireEvent.mouseDown(matrixTab);
    fireEvent.click(matrixTab);
    const switches = screen.getAllByRole("switch");
    expect(switches.length).toBeGreaterThan(0);
    for (const sw of switches.slice(0, 4)) {
      expect(sw.hasAttribute("disabled") || sw.getAttribute("data-disabled") !== null).toBe(true);
    }

    // Flag Simulator tab
    const simTab = screen.getByRole("tab", { name: /Flag Simulator/i });
    fireEvent.mouseDown(simTab);
    fireEvent.click(simTab);
    expect(screen.getByText("Effective Flag Evaluation Simulator")).toBeTruthy();
    expect(screen.getByText("Instant Crypto Payouts")).toBeTruthy();
  });

  it("opens Flag Inspector drawer showing rollout history timeline and linked module", () => {
    render(<FeatureFlagsPage />);

    const search = screen.getByPlaceholderText(/Search flag keys, names, modules/i);
    fireEvent.change(search, { target: { value: "ai-insights-beta" } });

    fireEvent.click(screen.getByRole("button", { name: /Inspect/i }));
    expect(screen.getByText("Rollout History Timeline")).toBeTruthy();
    expect(screen.getAllByText("Linked Module").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Open AI \/ LLM/i })).toBeTruthy();
  });
});
