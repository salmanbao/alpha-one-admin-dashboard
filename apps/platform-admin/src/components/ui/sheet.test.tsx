import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "./sheet";

const mockUsePayouts = vi.fn();
const mockUseInvoices = vi.fn();
const mockUseDunningRecords = vi.fn();
const mockUseSlaCreditRows = vi.fn();
const mockUsePlatform = vi.fn();

vi.mock("@/lib/platform/payout-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/payout-store")>();
  return {
    ...actual,
    usePayouts: () => mockUsePayouts(),
  };
});

vi.mock("@/lib/platform/invoice-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/invoice-store")>();
  return {
    ...actual,
    useInvoices: () => mockUseInvoices(),
  };
});

vi.mock("@/lib/platform/dunning-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/dunning-store")>();
  return {
    ...actual,
    useDunningRecords: () => mockUseDunningRecords(),
  };
});

vi.mock("@/lib/platform/sla-credits-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/sla-credits-store")>();
  return {
    ...actual,
    useSlaCreditRows: () => mockUseSlaCreditRows(),
  };
});

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { ComplianceHoldCaseDrawer } = await import(
  "@/components/platform/compliance-hold-case-drawer"
);
const { DunningDisputeDrawer } = await import(
  "@/components/platform/dunning-dispute-drawer"
);

describe("Sheet primitives", () => {
  afterEach(cleanup);

  it.each([
    ["sm", "sm:max-w-sm"],
    ["md", "sm:max-w-md"],
    ["lg", "sm:max-w-lg"],
    ["xl", "sm:max-w-xl"],
    ["2xl", "sm:max-w-2xl"],
  ] as const)("renders size='%s' with %s", (size, expectedClass) => {
    render(
      <Sheet open>
        <SheetContent size={size}>
          <SheetHeader>
            <SheetTitle>Drawer Title</SheetTitle>
            <SheetDescription>Drawer Description</SheetDescription>
          </SheetHeader>
          <SheetBody>Body content</SheetBody>
          <SheetFooter>Footer actions</SheetFooter>
        </SheetContent>
      </Sheet>,
    );

    const content = document.querySelector('[data-slot="sheet-content"]');
    expect(content).toBeTruthy();
    expect(content?.getAttribute("data-size")).toBe(size);
    expect(content?.className).toContain(expectedClass);
    expect(content?.className).toContain("overflow-hidden");
  });

  it("renders SheetBody scroll slot and marks Close button data-readonly-allow", () => {
    render(
      <Sheet open>
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle>Header</SheetTitle>
            <SheetDescription>Desc</SheetDescription>
          </SheetHeader>
          <SheetBody>Scrollable area</SheetBody>
        </SheetContent>
      </Sheet>,
    );

    const body = document.querySelector('[data-slot="sheet-body"]');
    expect(body).toBeTruthy();
    expect(body?.className).toContain("overflow-y-auto");
    expect(body?.className).toContain("px-5");

    const closeBtn = screen.getByRole("button", { name: "Close" });
    expect(closeBtn.hasAttribute("data-readonly-allow")).toBe(true);
  });
});

describe("Domain drawer readOnly enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePlatform.mockReturnValue({
      user: { name: "Platform Operator" },
    });
    mockUsePayouts.mockReturnValue([
      {
        id: "pay-1",
        reference: "PAY-2026-001",
        tenantId: "t-1",
        tenantName: "Alpha Capital",
        traderName: "Alex Rivera",
        amount: 5000,
        currency: "USD",
        method: "wire",
        status: "on-hold",
        holdReason: "Enhanced KYC review required",
        docRequests: [],
        evidenceAttachments: [
          {
            id: "att-1",
            docType: "bank-proof",
            filename: "bank-statement.pdf",
            fileSize: "240 KB",
            uploadedBy: "Alex Rivera",
            uploadedAt: "2026-12-20T10:00:00Z",
            checksum: "sha256:abc123def456",
            summary: "Verified beneficiary IBAN.",
          },
        ],
        resolutionTimeline: [],
      },
    ]);
    mockUseInvoices.mockReturnValue([
      {
        id: "inv-1",
        invoiceNumber: "INV-2026-12-001",
        tenantId: "t-1",
        tenantName: "Alpha Capital",
        status: "past due",
        subtotal: 2000,
        total: 2000,
        currency: "USD",
        discount: 0,
      },
    ]);
    mockUseDunningRecords.mockReturnValue([]);
    mockUseSlaCreditRows.mockReturnValue([
      { id: "cred-1", amount: 250 },
    ]);
  });

  afterEach(cleanup);

  it("ComplianceHoldCaseDrawer disables mutations in readOnly mode but keeps Preview enabled", () => {
    render(
      <ComplianceHoldCaseDrawer
        payoutId="pay-1"
        open
        onOpenChange={() => {}}
        actorName="Viewer"
        readOnly
      />,
    );

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();

    expect(
      (screen.getByRole("button", { name: /Send Document Request/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Record Proof Upload/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Release to Payout Queue/i }) as HTMLButtonElement).disabled,
    ).toBe(true);

    const previewBtn = screen.getByRole("button", { name: /^Preview$/i }) as HTMLButtonElement;
    expect(previewBtn.disabled).toBe(false);
    expect(previewBtn.hasAttribute("data-readonly-allow")).toBe(true);
  });

  it("DunningDisputeDrawer disables mutations and hides settle button in readOnly mode", () => {
    render(
      <DunningDisputeDrawer
        invoiceId="inv-1"
        open
        onOpenChange={() => {}}
        readOnly
      />,
    );

    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();

    expect(
      (screen.getByRole("button", { name: /Log Dispute on Invoice/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Pause Auto-Suspension During Dispute/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Apply Partial SLA Credit/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      screen.queryByRole("button", { name: /Mark Invoice Settled/i }),
    ).toBeNull();
  });
});
