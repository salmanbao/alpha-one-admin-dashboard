import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { bootstrapModules } from "@/lib/platform/module-bootstrap";

const mockUsePlatform = vi.fn();
const mockUseTenants = vi.fn();
const mockUseKillSwitches = vi.fn();
const mockUseConfigEcosystem = vi.fn();
const mockUseConsoleStore = vi.fn();
const mockUseRoles = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

vi.mock("@/lib/platform/tenant-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/tenant-store")>();
  return {
    ...actual,
    useTenants: () => mockUseTenants(),
  };
});

vi.mock("@/lib/platform/module-kill-switch-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/module-kill-switch-store")>();
  return {
    ...actual,
    useKillSwitches: () => mockUseKillSwitches(),
  };
});

vi.mock("@/lib/platform/config-ecosystem-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/config-ecosystem-store")>();
  return {
    ...actual,
    useConfigEcosystem: () => mockUseConfigEcosystem(),
  };
});

vi.mock("@/lib/platform/console-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/console-store")>();
  return {
    ...actual,
    useConsoleStore: () => mockUseConsoleStore(),
  };
});

vi.mock("@/lib/platform/role-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/role-store")>();
  return {
    ...actual,
    useRoles: () => mockUseRoles(),
  };
});

const { ModuleCatalogPage } = await import("./module-catalog-page");
const { ModuleDetailPage } = await import("./module-detail-page");
const { ModuleSettingsPage } = await import("./module-settings-page");

const MOCK_TENANTS = [
  {
    id: "platform",
    name: "Platform",
    domain: "platform.local",
    plan: "enterprise",
    enabledModules: ["super-admin"],
    moduleRollout: {},
  },
  {
    id: "t-alpha",
    name: "Alpha Prop",
    domain: "alpha.prop",
    plan: "enterprise",
    enabledModules: ["settings", "trading", "payouts", "risk"],
    moduleRollout: { trading: 100 },
  },
  {
    id: "t-beta",
    name: "Beta Funded",
    domain: "beta.prop",
    plan: "growth",
    enabledModules: ["settings", "trading"],
    moduleRollout: { trading: 50 },
  },
];

describe("Platform Admin module governance views", () => {
  beforeAll(() => {
    bootstrapModules();
  });

  beforeEach(() => {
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
    mockUseTenants.mockReturnValue(MOCK_TENANTS);
    mockUseKillSwitches.mockReturnValue([
      {
        moduleId: "battle-arena",
        moduleName: "Bynix Battles",
        disabled: true,
        disabledBy: "Platform Root",
        disabledAt: "2026-12-20T10:00:00Z",
      },
    ]);
    mockUseConfigEcosystem.mockReturnValue({
      moduleSettings: {
        "super-admin:global": {
          moduleId: "super-admin",
          tenantId: "global",
          values: { session_idle_timeout_min: 30 },
          updatedAt: "2026-12-20T12:00:00Z",
          updatedBy: "Platform Root",
        },
      },
      fxRates: [],
      challengeOverrides: {},
      battleCaps: {
        globalMaxConcurrent: 250,
        globalEntryCapUsd: 1000,
        globalCooldownHours: 24,
        paused: false,
        firmCaps: {},
        updatedAt: "2026-12-20T00:00:00Z",
        updatedBy: "Platform Ops",
      },
    });
    mockUseConsoleStore.mockReturnValue({
      audit: [
        {
          id: "aud-1",
          at: "2026-12-20T12:00:00Z",
          actor: "Platform Root",
          action: "module_settings.updated",
          target: "super-admin:global",
          severity: "info",
          detail: "Updated session_idle_timeout_min to 30",
        },
      ],
    });
    mockUseRoles.mockReturnValue([
      { id: "super-admin", name: "Super Admin", permissions: ["*"] },
      { id: "audit-reviewer", name: "Audit Reviewer", permissions: ["audit.read"] },
    ]);
  });

  afterEach(cleanup);

  it("ModuleCatalogPage marks super-admin as Platform Kernel, includes all 37 modules, flags kill-switched modules, and filters", () => {
    render(<ModuleCatalogPage />);

    expect(screen.getByText("Service Catalog")).toBeTruthy();
    expect(screen.getByText("37 modules registered")).toBeTruthy();
    expect(screen.getAllByText(/Platform Kernel/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Team & Access")).toBeTruthy();
    expect(screen.getByText("Web Trading Terminal")).toBeTruthy();
    expect(screen.getByText("White-Label Mobile App")).toBeTruthy();
    expect(screen.getByText("Fraud Consortium & Abuse Shield")).toBeTruthy();
    expect(screen.getByText(/1 module is currently kill-switched fleet-wide/i)).toBeTruthy();
    expect(screen.getAllByText("Kill-Switched").length).toBeGreaterThan(0);

    const searchInput = screen.getByPlaceholderText(/Search modules, IDs, permissions/i);
    fireEvent.change(searchInput, { target: { value: "battle-arena" } });
    expect(screen.getAllByText(/Bynix Battles/i).length).toBeGreaterThan(0);
    expect(screen.queryByText("Trading")).toBeNull();
  });

  it("ModuleCatalogPage filters by Application Surface (Trader Portal) and exposes Control-Plane Domains and Tenant Entitlement Matrix", () => {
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

    render(<ModuleCatalogPage />);

    // Filter by Application Surface -> Trader Portal
    const appTrigger = screen.getByRole("combobox", { name: /Filter by application surface/i });
    fireEvent.click(appTrigger);
    const traderOption = screen.getByRole("option", { name: /Trader Portal/i });
    fireEvent.click(traderOption);
    expect(screen.getByText("Web Trading Terminal")).toBeTruthy();
    expect(screen.getByText("Trader Self-Service Portal")).toBeTruthy();
    expect(screen.queryByText("Fraud Consortium & Abuse Shield")).toBeNull();

    // Switch to Control-Plane Domains tab
    const domainsTab = screen.getByRole("tab", { name: /Control-Plane Domains \(7\)/i });
    fireEvent.mouseDown(domainsTab);
    fireEvent.click(domainsTab);
    for (const domainName of [
      "Command Center",
      "Tenants & Channels",
      "Fleet Risk & Compliance",
      "Treasury, Billing & Payouts",
      "Trading Infra & Releases",
      "Platform Config & Ecosystem",
      "Analytics, Content & Docs",
    ]) {
      expect(screen.getByText(domainName)).toBeTruthy();
    }

    // Switch to Tenant Entitlement Matrix tab and confirm read-only disables switches
    const matrixTab = screen.getByRole("tab", { name: /Tenant Entitlement Matrix/i });
    fireEvent.mouseDown(matrixTab);
    fireEvent.click(matrixTab);
    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    const tradingAlphaSwitch = screen.getByRole("switch", {
      name: /Toggle Trading for Alpha Prop/i,
    });
    expect(
      tradingAlphaSwitch.hasAttribute("disabled") ||
        tradingAlphaSwitch.getAttribute("data-disabled") !== null,
    ).toBe(true);
  });

  it("ModuleDetailPage protects super-admin kernel and exposes Routes & Nav and RBAC Matrix tabs", () => {
    render(<ModuleDetailPage params={{ module: "super-admin" }} />);

    expect(screen.getAllByText("Protected Platform Kernel").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Protected Kernel").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Engage Kill Switch/i })).toBeNull();

    expect(screen.getByRole("tab", { name: /Routes & Nav/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /RBAC Matrix/i })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /^Tenants/i })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("ModuleDetailPage renders tenant entitlement switches for trading and respects read-only mode", () => {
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

    render(<ModuleDetailPage params={{ module: "trading" }} />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    const killBtn = screen.getByRole("button", { name: /Engage Kill Switch/i }) as HTMLButtonElement;
    expect(killBtn.disabled).toBe(true);

    const tenantsTab = screen.getByRole("tab", { name: /Tenants \(2\/2\)/i });
    fireEvent.mouseDown(tenantsTab);
    fireEvent.click(tenantsTab);

    const alphaSwitch = screen.getByRole("switch", { name: /Toggle Trading for Alpha Prop/i });
    expect(alphaSwitch.hasAttribute("disabled") || alphaSwitch.getAttribute("data-disabled") !== null).toBe(true);
  });

  it("ModuleSettingsPage renders dedicated super-admin parameters, locks global scope, and disables in read-only mode", () => {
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

    render(<ModuleSettingsPage params={{ module: "super-admin" }} />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect(screen.getAllByText(/Global Platform Console/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Platform Kernel — global scope only (cannot be overridden per tenant).")).toBeTruthy();

    expect(screen.getByText("Operator Session Idle Timeout")).toBeTruthy();
    expect(screen.getByText("Maker-Checker Approval Quorum")).toBeTruthy();
    expect(screen.queryByText(/super-admin_enabled/i)).toBeNull();

    const saveBtn = screen.getByRole("button", { name: /^Save Changes$/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    const resetBtn = screen.getByRole("button", { name: /Reset Scope to Defaults/i }) as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(true);

    const mfaSwitch = screen.getByRole("switch", {
      name: /Enforce Hardware MFA on Critical Actions/i,
    });
    expect(mfaSwitch.hasAttribute("disabled") || mfaSwitch.getAttribute("data-disabled") !== null).toBe(true);

    // Ensure scope card does not expose a tenant override dropdown for super-admin
    const targetScopeLabel = screen.getByText("Target Scope");
    expect(within(targetScopeLabel.parentElement!).queryByRole("combobox")).toBeNull();
  });
});
