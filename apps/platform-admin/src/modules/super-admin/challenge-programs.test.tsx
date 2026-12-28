import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  cloneChallengeTemplateToTenant,
  createCustomChallengePhase,
  deleteCustomChallengePhase,
  readClonedChallengeTemplates,
  readCustomChallengePhases,
  removeClonedChallengeTemplate,
  validatePhaseRules,
} from "@/lib/platform/challenge-templates-store";
import {
  clearChallengePhaseOverride,
  readConfigEcosystem,
  saveChallengePhaseOverride,
} from "@/lib/platform/config-ecosystem-store";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { ChallengeProgramsPage } = await import("./challenge-programs-page");

describe("challenge-templates-store & override helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("validates drawdown bounds, cross-field rules, maxDays, and profit split", () => {
    expect(
      Object.keys(
        validatePhaseRules({
          accountSize: 100000,
          dailyDrawdownPct: 5,
          maxDrawdownPct: 10,
          profitTargetPct: 8,
          minTradingDays: 5,
          maxDays: 30,
          profitSplit: 80,
        }),
      ),
    ).toHaveLength(0);

    const errs = validatePhaseRules({
      accountSize: -100,
      dailyDrawdownPct: 12,
      maxDrawdownPct: 10,
      profitTargetPct: 120,
      minTradingDays: 10,
      maxDays: 5,
      profitSplit: 150,
    });
    expect(errs.accountSize).toMatch(/greater than/i);
    expect(errs.dailyDrawdownPct).toMatch(/cannot exceed max drawdown/i);
    expect(errs.profitTargetPct).toMatch(/0% and 100%/i);
    expect(errs.maxDays).toMatch(/>= min trading days/i);
    expect(errs.profitSplit).toMatch(/0% and 100%/i);
  });

  it("creates and deletes custom phase templates", () => {
    const res = createCustomChallengePhase(
      {
        challengeTypeId: "ct-3",
        phaseName: "Swing Phase 1",
        phaseOrder: 1,
        accountSize: 200000,
        dailyDrawdownPct: 4,
        maxDrawdownPct: 8,
        profitTargetPct: 7,
        minTradingDays: 3,
        maxDays: 45,
        profitSplit: 80,
        isFunded: false,
      },
      "Tester",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(readCustomChallengePhases()).toHaveLength(1);
    expect(deleteCustomChallengePhase(res.phase.id, "Tester")).toBe(true);
    expect(readCustomChallengePhases()).toHaveLength(0);
  });

  it("clones and retracts tenant challenge templates", () => {
    const cloned = cloneChallengeTemplateToTenant(
      {
        sourceConfigId: "pc-1",
        templateName: "Alpha 2-Step $10K",
        targetTenantId: "tenant-alpha",
        targetTenantName: "Alpha Capital",
        accountSize: 10000,
        profitTargetPct: 8,
        maxDrawdownPct: 10,
        dailyDrawdownPct: 5,
      },
      "Tester",
    );
    expect(readClonedChallengeTemplates()).toHaveLength(1);
    expect(removeClonedChallengeTemplate(cloned.id, "Tester")).toBe(true);
    expect(readClonedChallengeTemplates()).toHaveLength(0);
  });

  it("saves and clears challenge phase overrides", () => {
    expect(clearChallengePhaseOverride("pc-1", "Tester")).toBe(false);
    saveChallengePhaseOverride("pc-1", { dailyDrawdownPct: 4, maxDays: 45 }, "Tester", "tighten");
    expect(readConfigEcosystem().challengeOverrides["pc-1"]?.dailyDrawdownPct).toBe(4);
    expect(readConfigEcosystem().challengeOverrides["pc-1"]?.maxDays).toBe(45);
    expect(clearChallengePhaseOverride("pc-1", "Tester", "revert")).toBe(true);
    expect(readConfigEcosystem().challengeOverrides["pc-1"]).toBeUndefined();
  });
});

describe("ChallengeProgramsPage", () => {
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
      router: { view: "challenge-programs", params: {} },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(cleanup);

  it("renders Phase Catalog with all 12 seed phases, Risk Sync badges, and type filters", () => {
    render(<ChallengeProgramsPage />);

    expect(screen.getByText("Challenge Programs & Template Library")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Phase Catalog \(12\)/i })).toBeTruthy();
    expect(screen.getAllByText("In Sync").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "2-Step Evaluation" })).toBeTruthy();
  });

  it("opens Create Phase drawer, validates daily > max error, and creates a custom phase", () => {
    render(<ChallengeProgramsPage />);

    fireEvent.click(screen.getByRole("button", { name: /Create Phase/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Phase Name"), {
      target: { value: "Institutional Phase X" },
    });
    fireEvent.change(screen.getByLabelText("Daily Drawdown (%)"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Phase Template/i }));
    expect(screen.getByText(/Daily drawdown cannot exceed max drawdown/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Daily Drawdown (%)"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Phase Template/i }));

    expect(screen.getByRole("tab", { name: /Phase Catalog \(13\)/i })).toBeTruthy();
  });

  it("renders Program Types & Coverage tab and Tenant Deployments & Gates tab", () => {
    render(<ChallengeProgramsPage />);

    const typesTab = screen.getByRole("tab", { name: /Program Types & Coverage \(6\)/i });
    fireEvent.mouseDown(typesTab);
    fireEvent.click(typesTab);
    for (const typeName of [
      "Instant Funded",
      "1-Step Evaluation",
      "2-Step Evaluation",
      "3-Step Evaluation",
      "Free Trial",
      "Competition",
    ]) {
      expect(screen.getByText(typeName)).toBeTruthy();
    }

    const deployTab = screen.getByRole("tab", { name: /Tenant Deployments & Gates/i });
    fireEvent.mouseDown(deployTab);
    fireEvent.click(deployTab);
    expect(screen.getByText("Tenant Challenge Entitlements & Gates")).toBeTruthy();
    expect(screen.getAllByRole("switch").length).toBeGreaterThan(0);
  });

  it("enforces read-only mode when impersonating", () => {
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      router: { view: "challenge-programs", params: {} },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<ChallengeProgramsPage />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /Create Phase/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Clone Template/i }) as HTMLButtonElement).disabled).toBe(true);

    const deployTab = screen.getByRole("tab", { name: /Tenant Deployments & Gates/i });
    fireEvent.mouseDown(deployTab);
    fireEvent.click(deployTab);
    for (const sw of screen.getAllByRole("switch")) {
      expect(sw.hasAttribute("disabled") || sw.getAttribute("data-disabled") !== null).toBe(true);
    }
  });
});
