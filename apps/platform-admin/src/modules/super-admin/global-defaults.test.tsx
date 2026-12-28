import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  GLOBAL_DEFAULT_SPECS,
  INITIAL_GLOBAL_DEFAULTS,
  applyPolicyPreset,
  computeFleetDriftAgainstDefaults,
  mergeStoredGlobalDefaults,
  validateAllGlobalDefaults,
} from "@/lib/platform/global-defaults-catalog";
import type { TenantContext } from "@/lib/platform/types";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();
const mockPushNotification = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { GlobalDefaultsPage } = await import("./global-defaults-page");

describe("global-defaults-catalog", () => {
  it("defines 32 defaults preserving original d1-d14 IDs and baseline values", () => {
    expect(GLOBAL_DEFAULT_SPECS).toHaveLength(32);
    expect(INITIAL_GLOBAL_DEFAULTS.d1.value).toBe("scale");
    expect(INITIAL_GLOBAL_DEFAULTS.d2.value).toBe("USD");
    expect(INITIAL_GLOBAL_DEFAULTS.d3.value).toBe("UTC");
    expect(INITIAL_GLOBAL_DEFAULTS.d4.value).toBe("1:100");
    expect(INITIAL_GLOBAL_DEFAULTS.d5.value).toBe("MT5");
    expect(INITIAL_GLOBAL_DEFAULTS.d6.value).toBe("5");
    expect(INITIAL_GLOBAL_DEFAULTS.d7.value).toBe("10");
    expect(INITIAL_GLOBAL_DEFAULTS.d8.value).toBe("50");
    expect(INITIAL_GLOBAL_DEFAULTS.d9.value).toBe("1000");
    expect(INITIAL_GLOBAL_DEFAULTS.d10.value).toBe("24");
    expect(INITIAL_GLOBAL_DEFAULTS.d11.toggle).toBe(true);
    expect(INITIAL_GLOBAL_DEFAULTS.d11.locked).toBe(true);
    expect(INITIAL_GLOBAL_DEFAULTS.d12.toggle).toBe(false);
    expect(INITIAL_GLOBAL_DEFAULTS.d13.value).toBe("noreply@pfaas.io");
    expect(INITIAL_GLOBAL_DEFAULTS.d14.value).toBe("22:00-07:00");
  });

  it("merges partial stored payloads without dropping new defaults", () => {
    const merged = mergeStoredGlobalDefaults({
      d1: { value: "enterprise" },
      d6: { value: "4", locked: true },
    });
    expect(merged.d1.value).toBe("enterprise");
    expect(merged.d6.value).toBe("4");
    expect(merged.d6.locked).toBe(true);
    expect(merged.d32.value).toBe("stable");
  });

  it("validates bounds, email, quiet-hours, and cross-field rules", () => {
    expect(Object.keys(validateAllGlobalDefaults(INITIAL_GLOBAL_DEFAULTS))).toHaveLength(0);

    const invalid = {
      ...INITIAL_GLOBAL_DEFAULTS,
      d6: { ...INITIAL_GLOBAL_DEFAULTS.d6, value: "12" },
      d7: { ...INITIAL_GLOBAL_DEFAULTS.d7, value: "10" },
      d8: { ...INITIAL_GLOBAL_DEFAULTS.d8, value: "1500" },
      d9: { ...INITIAL_GLOBAL_DEFAULTS.d9, value: "1000" },
      d13: { ...INITIAL_GLOBAL_DEFAULTS.d13, value: "not-an-email" },
      d14: { ...INITIAL_GLOBAL_DEFAULTS.d14, value: "25:00-99:00" },
      d17: { ...INITIAL_GLOBAL_DEFAULTS.d17, value: "-5" },
    };

    const errs = validateAllGlobalDefaults(invalid);
    expect(errs.d6).toMatch(/cannot exceed Max drawdown/i);
    expect(errs.d7).toMatch(/must be at least Daily drawdown/i);
    expect(errs.d8).toMatch(/cannot exceed Auto-approval/i);
    expect(errs.d9).toMatch(/must be >= Min payout/i);
    expect(errs.d13).toMatch(/valid sender email/i);
    expect(errs.d14).toMatch(/HH:MM-HH:MM/i);
    expect(errs.d17).toMatch(/negative/i);
  });

  it("applies policy presets cleanly", () => {
    const strict = applyPolicyPreset(INITIAL_GLOBAL_DEFAULTS, "institutional-strict");
    expect(strict.d1.value).toBe("enterprise");
    expect(strict.d6.value).toBe("4");
    expect(strict.d6.locked).toBe(true);
    expect(strict.d12.toggle).toBe(true);
    expect(strict.d32.value).toBe("pinned");

    const growth = applyPolicyPreset(INITIAL_GLOBAL_DEFAULTS, "growth-flexible");
    expect(growth.d1.value).toBe("growth");
    expect(growth.d9.value).toBe("1500");

    const compliance = applyPolicyPreset(INITIAL_GLOBAL_DEFAULTS, "high-compliance");
    expect(compliance.d30.value).toBe("2555");
    expect(compliance.d30.locked).toBe(true);
  });

  it("computes fleet drift and locked violations accurately", () => {
    const values = {
      ...INITIAL_GLOBAL_DEFAULTS,
      d1: { value: "enterprise", toggle: false, locked: true },
      d2: { value: "USD", toggle: false, locked: false },
    };
    const tenants = [
      {
        id: "platform",
        name: "Platform",
        plan: "enterprise",
        currency: "USD",
        timezone: "UTC",
      },
      {
        id: "t-1",
        name: "Alpha Prop",
        plan: "growth",
        currency: "EUR",
        timezone: "UTC",
      },
    ] as unknown as TenantContext[];

    const report = computeFleetDriftAgainstDefaults(tenants, values);
    expect(report).toHaveLength(1);
    expect(report[0].alignedCount).toBe(1);
    expect(report[0].totalChecks).toBe(3);
    expect(report[0].lockedViolations).toHaveLength(1);
    expect(report[0].lockedViolations[0]).toMatch(/Plan/);
  });
});

describe("GlobalDefaultsPage", () => {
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
      pushNotification: mockPushNotification,
      isImpersonating: false,
    });
  });

  afterEach(cleanup);

  it("renders all 32 defaults, catches cross-field drawdown error, and blocks save", () => {
    render(<GlobalDefaultsPage />);

    expect(screen.getByText("Global Defaults")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Policy Defaults \(32\)/i })).toBeTruthy();

    const dailyInput = screen.getByLabelText("Daily drawdown limit") as HTMLInputElement;
    fireEvent.change(dailyInput, { target: { value: "12" } });

    expect(screen.getByText(/Daily drawdown limit \(d6\) cannot exceed Max drawdown limit \(d7\)/i)).toBeTruthy();
    const saveBtn = screen.getByRole("button", { name: /Save defaults/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });

  it("opens Policy Inspector drawer showing Factory vs Saved vs Draft", () => {
    render(<GlobalDefaultsPage />);

    const search = screen.getByPlaceholderText(/Search default keys, names/i);
    fireEvent.change(search, { target: { value: "d11" } });

    // Click the eye Inspect button inside the filtered row
    const buttons = screen.getAllByRole("button");
    const inspectBtn = buttons[buttons.length - 1];
    fireEvent.click(inspectBtn);

    expect(screen.getByText("Factory vs Saved vs Draft")).toBeTruthy();
    expect(screen.getByText("Constraints & Governance")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Revert to Factory/i })).toBeTruthy();
  });

  it("renders Live Fleet & Challenge Drift and Onboarding Preview tabs", () => {
    render(<GlobalDefaultsPage />);

    const driftTab = screen.getByRole("tab", { name: /Live Fleet & Challenge Drift/i });
    fireEvent.mouseDown(driftTab);
    fireEvent.click(driftTab);
    expect(screen.getByText("Tenant Baseline Alignment")).toBeTruthy();
    expect(screen.getByText("Challenge Phase Risk Alignment")).toBeTruthy();

    const previewTab = screen.getByRole("tab", { name: /Onboarding Preview & Consumers/i });
    fireEvent.mouseDown(previewTab);
    fireEvent.click(previewTab);
    expect(screen.getByText("Live Onboarding Payload Preview")).toBeTruthy();
    expect(screen.getByText("Downstream Consumers")).toBeTruthy();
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
      navigate: mockNavigate,
      pushNotification: mockPushNotification,
      isImpersonating: true,
    });

    render(<GlobalDefaultsPage />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByLabelText("Daily drawdown limit") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Save defaults/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Lock Security & Risk/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
