import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  analyzeSmsMetrics,
  CHANNEL_FORMAT_MAP,
  derivePlainTextFromHtml,
  listTemplates,
  resetNotificationTemplatesForTests,
  restoreTemplateRevision,
  saveTemplate,
  validateTemplateContent,
} from "@/lib/platform/notification-templates-store";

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

const { NotificationTemplatesPage } = await import("./notification-templates-page");

function switchToTab(pattern: RegExp) {
  const tab = screen.getByRole("tab", { name: pattern });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
}

describe("notification-templates-store (channel formats, validation, revisions)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetNotificationTemplatesForTests();
  });

  it("seeds all email templates as responsive HTML and non-email templates in their native formats", () => {
    const all = listTemplates();
    expect(all.length).toBeGreaterThanOrEqual(12);

    const emails = all.filter((t) => t.channel === "email");
    expect(emails.length).toBeGreaterThanOrEqual(5);
    for (const e of emails) {
      expect(e.format).toBe("html");
      expect(e.body).toMatch(/<!DOCTYPE html>/i);
      expect(e.channelConfig.plainTextFallback?.length).toBeGreaterThan(0);
    }

    for (const tpl of all) {
      expect(tpl.format).toBe(CHANNEL_FORMAT_MAP[tpl.channel]);
    }
  });

  it("computes GSM-7 vs UCS-2 SMS segment metrics accurately", () => {
    const shortGsm = analyzeSmsMetrics("Your code is 123456.");
    expect(shortGsm.encoding).toBe("GSM-7");
    expect(shortGsm.segments).toBe(1);
    expect(shortGsm.segmentLimit).toBe(160);

    const longGsm = analyzeSmsMetrics("A".repeat(200));
    expect(longGsm.encoding).toBe("GSM-7");
    expect(longGsm.segments).toBe(2);

    const unicode = analyzeSmsMetrics("Alert 🚀 margin call");
    expect(unicode.encoding).toBe("UCS-2");
    expect(unicode.segmentLimit).toBe(70);
  });

  it("validates channel-specific constraints (blocks <script> in email and HTML tags in SMS)", () => {
    const emailScriptIssues = validateTemplateContent({
      channel: "email",
      subject: "Test",
      body: "<div>Hi</div><script>void 0</script>",
      channelConfig: { preheader: "Preview" },
    });
    expect(emailScriptIssues.some((i) => i.level === "error" && /<script>/i.test(i.message))).toBe(true);

    const smsHtmlIssues = validateTemplateContent({
      channel: "sms",
      subject: "",
      body: "<b>Risk alert</b>",
      channelConfig: {},
    });
    expect(smsHtmlIssues.some((i) => i.level === "error" && /plain text/i.test(i.message))).toBe(true);

    const tgIssues = validateTemplateContent({
      channel: "telegram",
      subject: "",
      body: "<div>Not supported</div>",
      channelConfig: { parseMode: "HTML" },
    });
    expect(tgIssues.some((i) => i.level === "warning" && /inline tags/i.test(i.message))).toBe(true);
  });

  it("strips style/script/tags cleanly when deriving plain text from HTML email", () => {
    const text = derivePlainTextFromHtml(
      `<!DOCTYPE html><html><head><style>body{color:red}</style></head><body><h1>Hello</h1><p>Click <a href="https://example.com">here</a>.</p></body></html>`,
    );
    expect(text).toContain("Hello");
    expect(text).toContain("here (https://example.com)");
    expect(text).not.toContain("color:red");
    expect(text).not.toContain("<h1>");
  });

  it("increments version on save and restores prior revision", () => {
    const orig = listTemplates().find((t) => t.id === "tpl-001")!;
    const saved = saveTemplate("tpl-001", { subject: "Updated Subject v2" }, "Tester");
    expect(saved?.version).toBe(orig.version + 1);
    expect(saved?.subject).toBe("Updated Subject v2");

    const restored = restoreTemplateRevision("tpl-001", orig.version, "Tester");
    expect(restored?.version).toBe(orig.version + 2);
    expect(restored?.subject).toBe(orig.subject);
  });
});

describe("NotificationTemplatesPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetNotificationTemplatesForTests();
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
      router: { view: "notification-templates", params: {} },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders editorial header, 5 KPI cards, all 7 channel filters, and sandboxed HTML email preview", () => {
    render(<NotificationTemplatesPage />);

    expect(screen.getByText("Notification Templates")).toBeTruthy();
    expect(screen.getByText("HTML Email Templates")).toBeTruthy();
    expect(screen.getByText("Non-Email Templates")).toBeTruthy();

    for (const label of ["Email \\(HTML\\)", "Push", "SMS", "In-App", "Discord", "Telegram", "WhatsApp"]) {
      expect(screen.getAllByRole("button", { name: new RegExp(label, "i") }).length).toBeGreaterThan(0);
    }

    // Default selected template is Welcome Email (HTML Email)
    expect(screen.getByLabelText("HTML Email Source (Inline-CSS Responsive)")).toBeTruthy();
    expect(screen.getByLabelText("Preheader Text")).toBeTruthy();
    expect(screen.getByLabelText("Plain-Text Fallback (MIME text/plain)")).toBeTruthy();

    // Switch to Live Preview tab -> sandboxed iframe
    switchToTab(/Live Preview/i);
    const iframe = screen.getByTitle("HTML email preview") as HTMLIFrameElement;
    expect(iframe).toBeTruthy();
    expect(iframe.getAttribute("sandbox")).toBe("");
    expect(iframe.getAttribute("srcdoc")).toContain("Alpha Capital");

    // Toggle Mobile viewport and Plain-Text Fallback
    fireEvent.click(screen.getByRole("button", { name: /Mobile/i }));
    expect(iframe.className).toContain("max-w-[375px]");
    fireEvent.click(screen.getByRole("button", { name: /Plain-Text Fallback/i }));
    expect(screen.queryByTitle("HTML email preview")).toBeNull();
  });

  it("shows SMS-native editor & blocks HTML markup inside SMS templates", () => {
    render(<NotificationTemplatesPage />);
    fireEvent.click(screen.getByRole("button", { name: /Risk Breach Alert/i }));

    expect(screen.getByLabelText("SMS Sender ID")).toBeTruthy();
    expect(screen.getByLabelText("Plain-Text SMS Message Body")).toBeTruthy();
    expect(screen.queryByLabelText("HTML Email Source (Inline-CSS Responsive)")).toBeNull();
    expect(screen.getByText("GSM-7")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Plain-Text SMS Message Body"), {
      target: { value: "<b>Forbidden HTML</b>" },
    });
    expect(screen.getByText(/SMS templates must be plain text without HTML tags/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /^Save$/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows native fields for Push, In-App, Discord, Telegram, and WhatsApp", () => {
    render(<NotificationTemplatesPage />);

    fireEvent.click(screen.getByRole("button", { name: /Payout Processed/i }));
    expect(screen.getByLabelText("Deep Link Route")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /KYC Approved/i }));
    expect(screen.getByLabelText("Card Title")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Discord Ops Alert/i }));
    expect(screen.getByLabelText("Embed Accent Color (Hex)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Telegram Risk & Payout Bot/i }));
    expect(screen.getByLabelText("Parse Mode")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /WhatsApp Payout Confirmation/i }));
    expect(screen.getByLabelText("Meta Template Category")).toBeTruthy();
  });

  it("creates new HTML Email and WhatsApp templates via the standardized Create drawer", () => {
    render(<NotificationTemplatesPage />);

    fireEvent.click(screen.getByRole("button", { name: /New Template/i }));
    const drawer = screen.getByRole("dialog");
    fireEvent.change(within(drawer).getByLabelText("Template Name"), {
      target: { value: "Quarterly Digest HTML" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: /Create HTML Email/i }));

    const createdEmail = listTemplates().find((t) => t.name === "Quarterly Digest HTML");
    expect(createdEmail?.channel).toBe("email");
    expect(createdEmail?.format).toBe("html");
    expect(createdEmail?.body).toMatch(/<!DOCTYPE html>/i);

    fireEvent.click(screen.getByRole("button", { name: /New Template/i }));
    const drawer2 = screen.getByRole("dialog");
    fireEvent.click(within(drawer2).getByRole("button", { name: /WhatsApp/i }));
    fireEvent.change(within(drawer2).getByLabelText("Template Name"), {
      target: { value: "Margin Alert WA" },
    });
    fireEvent.click(within(drawer2).getByRole("button", { name: /Create WhatsApp Template/i }));

    const createdWa = listTemplates().find((t) => t.name === "Margin Alert WA");
    expect(createdWa?.channel).toBe("whatsapp");
    expect(createdWa?.format).toBe("whatsapp-template");
  });

  it("dispatches Test Send via drawer and records audit history", () => {
    render(<NotificationTemplatesPage />);

    fireEvent.click(screen.getByRole("button", { name: /Test Send/i }));
    const drawer = screen.getByRole("dialog");
    fireEvent.change(within(drawer).getByLabelText("Recipient Email"), {
      target: { value: "verify@alphacapital.example" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: /Dispatch Test Send/i }));

    switchToTab(/Audit History/i);
    expect(screen.getByText(/template\.test_send/i)).toBeTruthy();
    expect(screen.getByText(/verify@alphacapital\.example/i)).toBeTruthy();
  });

  it("renders Coverage Matrix and enforces read-only guard when impersonating", () => {
    render(<NotificationTemplatesPage />);
    switchToTab(/Coverage Matrix/i);
    expect(screen.getByText("Event Trigger × 7-Channel Coverage Matrix")).toBeTruthy();
    expect(screen.getByText("user.welcome")).toBeTruthy();
    cleanup();

    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      router: { view: "notification-templates", params: {} },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<NotificationTemplatesPage />);
    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /New Template/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /^Save$/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
