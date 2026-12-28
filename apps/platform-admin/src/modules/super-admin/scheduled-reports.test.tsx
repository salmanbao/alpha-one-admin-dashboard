import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  ALL_SCHEDULE_CATEGORIES,
  buildScheduleDownloadPayload,
  listAllRunHistory,
  listSchedules,
  REPORT_BLUEPRINTS,
  resetReportSchedulesForTests,
  retryFailedSchedules,
  runSchedule,
  validateScheduleInput,
} from "@/lib/platform/report-schedules-store";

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

const { ScheduledReportsPage } = await import("./scheduled-reports-page");

function switchToTab(pattern: RegExp) {
  const tab = screen.getByRole("tab", { name: pattern });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
}

describe("report-schedules-store (blueprints, validation, runs, downloads)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetReportSchedulesForTests();
  });

  it("includes 25 institutional blueprints covering all 7 PFaaS domains with schema & sample rows", () => {
    expect(REPORT_BLUEPRINTS.length).toBe(25);
    const categories = new Set(REPORT_BLUEPRINTS.map((b) => b.category));
    for (const cat of ALL_SCHEDULE_CATEGORIES) {
      expect(categories.has(cat)).toBe(true);
    }
    for (const bp of REPORT_BLUEPRINTS) {
      expect(bp.columns.length).toBeGreaterThanOrEqual(4);
      expect(bp.sampleRows.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("validates channels, S3 URI, HTTPS webhook, custom cron, and tenant scope", () => {
    const errs = validateScheduleInput({
      name: "",
      frequency: "Custom Cron",
      cronExpression: "bad cron",
      recipients: ["invalid-email"],
      delivery: {
        channels: ["email", "s3", "webhook", "slack"],
        s3Uri: "http://not-s3",
        webhookUrl: "http://insecure.example",
        slackChannel: "missing-hash",
      },
      scope: { mode: "specific", tenantIds: [] },
    });
    expect(errs.name).toBeTruthy();
    expect(errs.recipients).toBeTruthy();
    expect(errs.s3Uri).toBeTruthy();
    expect(errs.webhookUrl).toBeTruthy();
    expect(errs.slackChannel).toBeTruthy();
    expect(errs.cronExpression).toBeTruthy();
    expect(errs.scope).toBeTruthy();

    const ok = validateScheduleInput({
      name: "Clean Report",
      frequency: "Custom Cron",
      cronExpression: "0 */6 * * *",
      recipients: ["ops@pfaas.com"],
      delivery: {
        channels: ["email", "s3", "webhook", "slack"],
        s3Uri: "s3://pfaas-reports/ok/",
        webhookUrl: "https://hooks.pfaas.internal/ok",
        slackChannel: "#ops",
      },
      scope: { mode: "all" },
    });
    expect(Object.keys(ok)).toHaveLength(0);
  });

  it("records run history on manual run, retries all failed schedules, and builds real blueprint CSV", () => {
    const beforeFailed = listSchedules().filter((s) => s.lastDelivery === "failed").length;
    expect(beforeFailed).toBe(2);

    const beforeRuns = listAllRunHistory().length;
    const ran = runSchedule("sch-004", "Tester", "retry");
    expect(ran?.lastDelivery).toBe("delivered");
    expect(ran?.lastError).toBeUndefined();
    expect(listAllRunHistory().length).toBe(beforeRuns + 1);

    const retried = retryFailedSchedules("Tester");
    expect(retried).toBe(1);
    expect(listSchedules().filter((s) => s.lastDelivery === "failed").length).toBe(0);

    const payload = buildScheduleDownloadPayload(listSchedules().find((s) => s.id === "sch-001")!);
    expect(payload.content).toContain("Tenant,Plan Tier,MRR ($)");
    expect(payload.content).toContain("Alpha Capital");
  });
});

describe("ScheduledReportsPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetReportSchedulesForTests();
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
      router: { view: "scheduled-reports", params: {} },
      navigate: mockNavigate,
      isImpersonating: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders editorial header, 5 KPI cards, 4 tabs, 7 domain filters, and failed deliveries alert", () => {
    render(<ScheduledReportsPage />);

    expect(screen.getByText("Scheduled Reports")).toBeTruthy();
    expect(screen.getByText("25 Blueprints · 7 Domains")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Retry Failed \(2\)/i })).toBeTruthy();

    for (const tabLabel of [/Active Schedules \(14\)/i, /Report Catalog \(25\)/i, /Delivery History/i, /Audit History/i]) {
      expect(screen.getByRole("tab", { name: tabLabel })).toBeTruthy();
    }
    for (const domain of ["Treasury", "Payouts", "Risk", "Compliance", "Infra & SLA", "Growth", "API & Usage"]) {
      expect(screen.getAllByRole("button", { name: new RegExp(domain, "i") }).length).toBeGreaterThan(0);
    }
  });

  it("opens Inspector drawer for a failed Payouts schedule and retries delivery", () => {
    render(<ScheduledReportsPage />);

    fireEvent.click(screen.getByRole("button", { name: /^Payouts \(/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /Inspect Payout Reconciliation/i })[0]);

    expect(screen.getByText("Last Delivery Failed")).toBeTruthy();
    expect(screen.getByText("Schema & Sample Output Preview")).toBeTruthy();
    expect(screen.getByText("Run & Delivery History")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Retry Delivery/i }));
    expect(listSchedules().find((s) => s.id === "sch-004")?.lastDelivery).toBe("delivered");
  });

  it("schedules a Compliance blueprint from the Report Catalog drawer with S3 URI validation", () => {
    render(<ScheduledReportsPage />);
    switchToTab(/Report Catalog \(25\)/i);

    fireEvent.click(screen.getByRole("button", { name: /^Compliance \(/i }));
    expect(screen.getByText("KYC Verification Funnel, AML Sanctions & Crypto KYT Audit")).toBeTruthy();

    const scheduleBtns = screen.getAllByRole("button", { name: /Schedule Report/i });
    fireEvent.click(scheduleBtns[0]);

    const drawer = screen.getByRole("dialog");
    const s3Input = within(drawer).getByLabelText("S3 / GCS Bucket URI");
    fireEvent.change(s3Input, { target: { value: "invalid-uri" } });
    expect(within(drawer).getByText("Enter a valid s3:// or gs:// bucket URI.")).toBeTruthy();
    expect((within(drawer).getByRole("button", { name: /Create Schedule/i }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(s3Input, { target: { value: "s3://pfaas-audit/kyc-monthly/" } });
    fireEvent.click(within(drawer).getByRole("button", { name: /Create Schedule/i }));

    expect(listSchedules().some((s) => s.blueprintId === "compliance.kyc_aml_kyt")).toBe(true);
  });

  it("renders Delivery History and Audit History tabs and enforces read-only impersonation guard", () => {
    render(<ScheduledReportsPage />);

    switchToTab(/Delivery History/i);
    expect(screen.getByText(/Fleet Delivery & Run History/i)).toBeTruthy();
    expect(screen.getByText("sha256:81af04ce912b")).toBeTruthy();

    switchToTab(/Audit History/i);
    expect(screen.getByText(/Scheduled Reports Audit History/i)).toBeTruthy();
    expect(screen.getAllByText("report.failed").length).toBeGreaterThan(0);
    cleanup();

    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        permissions: ["*"],
      },
      router: { view: "scheduled-reports", params: {} },
      navigate: mockNavigate,
      isImpersonating: true,
    });

    render(<ScheduledReportsPage />);
    expect(screen.getByText(/Read-only mode active/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /New Schedule/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Retry Failed/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
