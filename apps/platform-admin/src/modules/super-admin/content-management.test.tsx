import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  ALL_CONTENT_TYPES,
  analyzeContentSeo,
  interpolateWhiteLabelTokens,
  listContent,
  publishContent,
  resetContentStoreForTests,
  restoreContentRevision,
  updateContent,
} from "@/lib/platform/content-store";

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

const { ContentManagementPage } = await import("./content-management-page");

function switchToTab(pattern: RegExp) {
  const tab = screen.getByRole("tab", { name: pattern });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
}

describe("content-store (v2 legal locks, SEO analyzer, white-label, revisions)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetContentStoreForTests();
  });

  it("seeds 14 PFaaS documents covering all 7 content types with real Markdown bodies", () => {
    const all = listContent();
    expect(all.length).toBe(14);
    const types = new Set(all.map((c) => c.type));
    for (const t of ALL_CONTENT_TYPES) {
      expect(types.has(t)).toBe(true);
    }
    for (const item of all) {
      expect(item.body.length).toBeGreaterThan(30);
      expect(item.revisions.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("enforces counsel review lock on publishContent", () => {
    expect(publishContent("cnt-004", "Tester")).toBeUndefined();
    expect(listContent().find((c) => c.id === "cnt-004")?.status).toBe("review");

    const approved = publishContent("cnt-004", "Counsel", {
      legalApproved: true,
      reason: "Reviewed EU cookie consent wording",
    });
    expect(approved?.status).toBe("published");
  });

  it("scores structured SEO content higher than sparse content", () => {
    const strong = analyzeContentSeo({
      title: "Simulated Trading Risk Disclosure",
      slug: "/legal/risk-disclosure",
      metaTitle: "Simulated Trading Risk Disclosure — Prop Firm Guide",
      metaDescription:
        "Understand simulated trading limitations, CFTC Rule 4.41 disclaimers, daily drawdown rules, and compliance expectations for funded traders.",
      body: "## Risk Overview\n\n" + "trading discipline risk management rules ".repeat(15),
      keywords: ["risk disclosure", "cftc 4.41"],
    });
    const weak = analyzeContentSeo({
      title: "Draft",
      slug: "bad slug",
      metaTitle: "",
      metaDescription: "",
      body: "Too short",
      keywords: [],
    });
    expect(strong.score).toBe(100);
    expect(weak.score).toBeLessThan(20);
    expect(weak.checks.some((c) => c.status === "fail")).toBe(true);
  });

  it("bumps version on update, restores prior revision, and interpolates white-label tokens", () => {
    const orig = listContent().find((c) => c.id === "cnt-001")!;
    const updated = updateContent("cnt-001", { title: "Terms of Service v2" }, "Editor");
    expect(updated?.version).toBe(orig.version + 1);
    expect(updated?.title).toBe("Terms of Service v2");

    const restored = restoreContentRevision("cnt-001", orig.version, "Editor");
    expect(restored?.version).toBe(orig.version + 2);
    expect(restored?.title).toBe(orig.title);

    const rendered = interpolateWhiteLabelTokens("Issued by {{tenant_name}} ({{support_email}})", {
      tenant_name: "Beta Trading",
      support_email: "help@beta.example",
    });
    expect(rendered).toBe("Issued by Beta Trading (help@beta.example)");
  });
});

describe("ContentManagementPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetContentStoreForTests();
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
      router: { view: "content-management", params: {} },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Editorial Header, 5 KPI cards, 5 tabs, 7 type pills, and legal lock badge", () => {
    render(<ContentManagementPage />);

    expect(screen.getByText("Content Management")).toBeTruthy();
    expect(screen.getByText("2 items legal-locked")).toBeTruthy();
    expect(screen.getByText("14 Docs · 7 Types")).toBeTruthy();

    for (const tab of [
      /Content Inventory \(14\)/i,
      /Legal Governance/i,
      /White-Label Syndication/i,
      /SEO Health/i,
      /Audit History/i,
    ]) {
      expect(screen.getByRole("tab", { name: tab })).toBeTruthy();
    }
    for (const typeName of ["Legal", "Disclosure", "FAQ", "Academy", "Page", "Landing", "Blog"]) {
      expect(screen.getAllByRole("button", { name: new RegExp(`^${typeName} \\(`, "i") }).length).toBeGreaterThan(0);
    }
  });

  it("opens Inspector drawer for a counsel-locked legal doc and shows white-label preview & approval trigger", () => {
    render(<ContentManagementPage />);

    fireEvent.click(screen.getAllByRole("button", { name: /Inspect Cookie & Telemetry Consent Policy/i })[0]);
    expect(screen.getByText("Counsel Review Lock Active")).toBeTruthy();
    expect(screen.getByText("White-Label Rendered Preview")).toBeTruthy();
    expect(screen.getByText("Automated SEO Checklist")).toBeTruthy();
    expect(screen.getByText("Revision History")).toBeTruthy();

    const drawer = screen.getByRole("dialog");
    fireEvent.click(within(drawer).getAllByRole("button", { name: /Approve Legal & Publish/i })[0]);
    expect(screen.getByText(/Two-operator approval required/i)).toBeTruthy();
  });

  it("creates a new Risk Disclosure draft through Content Studio drawer with SEO auto-optimize", () => {
    render(<ContentManagementPage />);

    fireEvent.click(screen.getByRole("button", { name: /New Content/i }));
    const drawer = screen.getByRole("dialog");

    fireEvent.change(within(drawer).getByLabelText("Document Title"), {
      target: { value: "Leverage & Slippage Risk Warning" },
    });
    fireEvent.change(within(drawer).getByLabelText("URL Slug"), {
      target: { value: "/legal/leverage-slippage" },
    });

    const seoTab = within(drawer).getByRole("tab", { name: /SEO & SERP/i });
    fireEvent.mouseDown(seoTab);
    fireEvent.click(seoTab);
    fireEvent.click(within(drawer).getByRole("button", { name: /Auto-Optimize Meta/i }));
    expect(within(drawer).getByText("Search Engine Snippet Preview")).toBeTruthy();

    fireEvent.click(within(drawer).getByRole("button", { name: /Create Draft/i }));
    expect(listContent().some((c) => c.title === "Leverage & Slippage Risk Warning")).toBe(true);
  });

  it("renders Legal Governance, White-Label Syndication, SEO Health, and Audit History tabs", () => {
    render(<ContentManagementPage />);

    switchToTab(/Legal Governance/i);
    expect(screen.getByRole("button", { name: /Route All for Counsel Review/i })).toBeTruthy();

    switchToTab(/White-Label Syndication/i);
    expect(screen.getByText(/Multi-Tenant White-Label Syndication/i)).toBeTruthy();
    expect(screen.getAllByText("Legal Drift").length).toBeGreaterThan(0);

    switchToTab(/SEO Health/i);
    expect(screen.getByText(/Actionable SEO Findings/i)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Fix in Studio/i }).length).toBeGreaterThan(0);

    switchToTab(/Audit History/i);
    expect(screen.getByText(/Content & Legal Audit History/i)).toBeTruthy();
    expect(screen.getAllByText("content.legal_review").length).toBeGreaterThan(0);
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
      router: { view: "content-management", params: {} },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<ContentManagementPage />);
    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /New Content/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
