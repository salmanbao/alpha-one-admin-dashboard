import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { ExecutionBookRoutingPage } = await import("./execution-book-routing-page");
const { PayoutSolvencyReservesPage } = await import("./payout-solvency-reserves-page");
const { MarketingRuleCompliancePage } = await import("./marketing-rule-compliance-page");
const { MidRepresentmentConsolePage } = await import("./mid-representment-console-page");
const { AffiliateIbGovernancePage } = await import("./affiliate-ib-governance-page");

describe("Prop-Firm Institutional Governance Control Planes", () => {
  beforeAll(() => {
    if (typeof window !== "undefined" && !("ResizeObserver" in window)) {
      class MockResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      (window as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver =
        MockResizeObserver;
    }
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
      operator: { id: "u-super", name: "Platform Root" },
    });
  });

  afterEach(cleanup);

  it("renders A-Book / B-Book Execution Routing & LP Hedging Console", () => {
    render(<ExecutionBookRoutingPage />);
    expect(screen.getByText(/A-Book \/ B-Book Execution Routing & LP Hedging/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Beta Trading/i).length).toBeGreaterThan(0);
  });

  it("renders Payout Solvency & Reserve Coverage Monitor", () => {
    render(<PayoutSolvencyReservesPage />);
    expect(screen.getByText(/Payout Solvency & Reserve Coverage Monitor/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Beta Trading/i).length).toBeGreaterThan(0);
  });

  it("renders Marketing Claims & Rule-Version Compliance Ledger", () => {
    render(<MarketingRuleCompliancePage />);
    expect(screen.getByText(/Marketing Claims & Immutable Rule-Version Ledger/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);
  });

  it("renders MID Cascading, Verifi RDR / Ethoca & Representment Console", () => {
    render(<MidRepresentmentConsolePage />);
    expect(screen.getByText(/MID Cascading, Verifi RDR \/ Ethoca & Representment/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);
  });

  it("renders Affiliate / IB Fraud & Commission Clawback Governance Console", () => {
    render(<AffiliateIbGovernancePage />);
    expect(screen.getByText(/Affiliate \/ IB Fraud & Commission Clawback/i)).toBeTruthy();
    expect(screen.getAllByText(/FXSNIPER_VIP/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/TIKTOK_FUNDED99/i).length).toBeGreaterThan(0);
  });
});
