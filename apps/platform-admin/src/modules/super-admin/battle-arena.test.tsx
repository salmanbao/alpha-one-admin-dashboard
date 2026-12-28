import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  getBattleArenaSnapshot,
  getBattlesSuiteSnapshot,
  resetBattleArenaStore,
  resetBattlesSuiteStoreForTests,
} from "@pfaas/platform-core";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();
const mockToast = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

vi.mock("@/hooks/use-toast", () => ({
  toast: (...args: unknown[]) => mockToast(...args),
  useToast: () => ({ toast: (...args: unknown[]) => mockToast(...args), toasts: [] }),
}));

const { BattleArenaModulePage } = await import("./battle-arena-page");

function switchToTab(pattern: RegExp) {
  const tab = screen.getByRole("tab", { name: pattern });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
}

describe("BattleArenaModulePage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetBattlesSuiteStoreForTests();
    resetBattleArenaStore();
    mockNavigate.mockReset();
    mockToast.mockReset();
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      router: { view: "battle-arena", params: {} },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders editorial header, excludes PFaaS Platform pseudo-tenant, and shows all 5 tabs and KPIs", () => {
    render(<BattleArenaModulePage />);

    expect(screen.getByText("Bynix Battles Governance")).toBeTruthy();
    expect(screen.getByText("Engine Live")).toBeTruthy();
    expect(screen.queryByText("PFaaS Platform")).toBeNull();

    for (const label of [
      "Firms Provisioned",
      "Pending Requests",
      "Live Competitions",
      "Prize Pool & Escrow",
      "Integrity & Disputes",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    expect(screen.getByRole("tab", { name: /Prop Firm Matrix/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Access Requests/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Global & Anti-Abuse/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Fleet Oversight & Escrow/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Audit History/i })).toBeTruthy();
  });

  it("enforces read-only guard when impersonating", () => {
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      router: { view: "battle-arena", params: {} },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<BattleArenaModulePage />);

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    const globalSwitch = screen.getByRole("switch", {
      name: /Global Bynix Battles engine switch/i,
    });
    expect(
      globalSwitch.hasAttribute("disabled") || globalSwitch.getAttribute("data-disabled") !== null,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Launch Tournament/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("filters firms, switches to Fleet Matrix Table, toggles Cross-Challenge clearance, and validates ceilings", () => {
    render(<BattleArenaModulePage />);

    const searchInput = screen.getByPlaceholderText("Search prop firms...");
    fireEvent.change(searchInput, { target: { value: "Beta" } });
    expect(screen.getByText("Beta Trading")).toBeTruthy();
    fireEvent.change(searchInput, { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /Fleet Matrix Table/i }));
    expect(screen.getByText("Cross-Firm 7-Sub-Module Entitlement Matrix")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Firm Configurator/i }));

    // Toggle Cross-Challenge clearance
    const crossSwitch = screen.getByRole("switch", { name: /Cross-Challenge clearance for/i });
    const beforeCross = getBattleArenaSnapshot().tenantConfigs["tenant-alpha"]?.allowCrossChallengeByPlatform;
    fireEvent.click(crossSwitch);
    const afterCross = getBattleArenaSnapshot().tenantConfigs["tenant-alpha"]?.allowCrossChallengeByPlatform;
    expect(afterCross).toBe(!beforeCross);

    // Inline ceiling validation error
    const rakeInput = screen.getByLabelText("Max Rake Cap (%)");
    fireEvent.change(rakeInput, { target: { value: "99" } });
    expect(screen.getByText("Enter 0%–50%.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Save Ceilings/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("displays unified Access Requests from both stores and approves a request", () => {
    render(<BattleArenaModulePage />);
    switchToTab(/Access Requests/i);

    expect(screen.getByText(/breq-101/i)).toBeTruthy();
    expect(screen.getByText(/AREQ-201/i)).toBeTruthy();

    const approveButtons = screen.getAllByRole("button", { name: /Approve & Unlock/i });
    fireEvent.click(approveButtons[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Approve & Provision Battles Request/i)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/Super Admin Audit Note/i), {
      target: { value: "Approved in test suite" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirm Approval/i }));

    const pendingTotal =
      getBattlesSuiteSnapshot().requests.filter((r) => r.status === "pending").length +
      getBattleArenaSnapshot().accessRequests.filter((r) => r.status === "pending").length;
    expect(pendingTotal).toBe(3); // started with 3 suite + 1 arena = 4
  });

  it("exposes editable global concurrency, cooldown, min hold, min trades, and live normalization preview", () => {
    render(<BattleArenaModulePage />);
    switchToTab(/Global & Anti-Abuse/i);

    expect(screen.getByLabelText("Max Concurrent Battles")).toBeTruthy();
    expect(screen.getByLabelText("Rematch Cooldown (h)")).toBeTruthy();
    expect(screen.getByLabelText("Min Hold (sec)")).toBeTruthy();
    expect(screen.getByLabelText("Min Trades")).toBeTruthy();
    expect(screen.getByText("Live Formula Preview")).toBeTruthy();

    const returnWeightInput = screen.getByLabelText("Return Weight (×)");
    fireEvent.change(returnWeightInput, { target: { value: "20" } });
    // 4.2*20 - 1.5*3 + 68*0.15 = 84 - 4.5 + 10.2 = 89.7
    expect(screen.getByText("89.7 pts")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Min Hold (sec)"), { target: { value: "500" } });
    expect(screen.getByText("1–300s.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Save Global Baselines/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("opens Tournament & Flagged Duel Inspector drawers, adjudicates a dispute & flag, and launches a tournament", () => {
    render(<BattleArenaModulePage />);
    switchToTab(/Fleet Oversight & Escrow/i);

    // Tournament Inspector Drawer
    fireEvent.click(screen.getByText("Daily Rookie Cup — Free Onboarding"));
    expect(screen.getByText("Competition Rules")).toBeTruthy();
    expect(screen.getByText("Prize Breakdown")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /^Close$/i })[0]);

    // Flagged PvP Duel Inspector Drawer -> Void & Refund Escrow
    const adjudicateBtn = screen.getByRole("button", { name: /Adjudicate/i });
    fireEvent.click(adjudicateBtn);
    expect(screen.getByText("Head-to-Head Normalized Telemetry")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Void & Refund Escrow/i }));
    expect(getBattleArenaSnapshot().matches.find((m) => m.id === "BTL-4812")?.status).toBe("voided");
    fireEvent.click(screen.getAllByRole("button", { name: /^Close$/i })[0]);

    // Integrity Flag resolution
    const clearButtons = screen.getAllByRole("button", { name: /^Clear$/i });
    fireEvent.click(clearButtons[0]);
    expect(getBattlesSuiteSnapshot().integrityFlags.some((f) => f.status === "cleared")).toBe(true);

    // Launch Fleet Tournament Drawer
    fireEvent.click(screen.getByRole("button", { name: /Launch Tournament/i }));
    const drawer = screen.getByRole("dialog");
    fireEvent.change(within(drawer).getByLabelText("Tournament Title"), {
      target: { value: "Platform Open Championship" },
    });
    fireEvent.change(within(drawer).getByLabelText("Entry Fee (USD)"), {
      target: { value: "25" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: /Launch Tournament/i }));
    expect(
      getBattlesSuiteSnapshot().tournaments.some((t) => t.title === "Platform Open Championship"),
    ).toBe(true);
  });

  it("records and displays battles.* audit entries in the Audit History tab", () => {
    render(<BattleArenaModulePage />);

    // Perform an audited action
    const crossSwitch = screen.getByRole("switch", { name: /Cross-Challenge clearance for/i });
    fireEvent.click(crossSwitch);

    switchToTab(/Audit History/i);
    expect(screen.getByText(/Battle Arena Audit & Governance History/i)).toBeTruthy();
    expect(screen.getAllByText(/arena\.cross_challenge_/i).length).toBeGreaterThan(0);
    expect(screen.getByText("battles.global_updated")).toBeTruthy();
  });
});
