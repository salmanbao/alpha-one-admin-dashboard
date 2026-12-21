"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type ReportCategory = "standard" | "custom" | "compliance" | "management";
type ReportFormat = "PDF" | "CSV" | "XLSX";
type ReportArchetype =
  | "Balance Sheet"
  | "Cash Flows"
  | "Trial Balance"
  | "AR Aging"
  | "AP Aging"
  | "Tax / VAT Summary"
  | "Custom BI Multi-Dimension";

interface Recipient {
  id: string;
  initials: string;
  name: string;
  role: string;
  tone: "primary" | "tertiary" | "tsc";
}

interface ReportDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  category: ReportCategory;
  badgeLabel: string;
  badgeTone: "primary" | "tertiary" | "secondary" | "compliance";
  archetype: ReportArchetype;
  formats: ReportFormat[];
  scheduleMode: "scheduled" | "ondemand";
  nextRun: string;
  lastRun: string;
  lastRunStatus: "Success" | "Draft";
  lastRunOrder: number;
  entityRollup: string;
  accountingPeriod: string;
  comparePrior: boolean;
  comparisonMode: string;
  highlightVariance: boolean;
  automatedRecurrence: boolean;
  frequency: string;
  makeDefaultView: boolean;
  recipients: Recipient[];
  historicalRuns: number;
  status: "Active" | "Inactive Draft";
}

interface GenerationLogRow {
  id: string;
  reportId: string;
  timestamp: string;
  reportName: string;
  category: "Standard" | "Management" | "Compliance" | "Custom";
  format: ReportFormat;
  generatedBy: string;
  generatedInitials: string;
  isCron: boolean;
  status: "Success" | "Queued";
  duration: string;
  merkleHash: string;
}

const ARCHETYPES: { label: ReportArchetype; icon: string; span?: number }[] = [
  { label: "Balance Sheet", icon: "account_balance" },
  { label: "Cash Flows", icon: "payments" },
  { label: "Trial Balance", icon: "balance" },
  { label: "AR Aging", icon: "receipt_long" },
  { label: "AP Aging", icon: "account_balance_wallet" },
  { label: "Tax / VAT Summary", icon: "gavel" },
  { label: "Custom BI Multi-Dimension", icon: "analytics", span: 2 },
];

const INITIAL_RECIPIENTS: Recipient[] = [
  { id: "rec-1", initials: "MV", name: "Marcus Vance", role: "CRO / Ops Principal", tone: "primary" },
  { id: "rec-2", initials: "SL", name: "Sarah Lin", role: "Finance Director", tone: "tertiary" },
  { id: "rec-3", initials: "KP", name: "Audit Committee", role: "External KPMG Portal", tone: "tsc" },
];

const INITIAL_REPORTS: ReportDefinition[] = [
  {
    id: "rpt-1",
    code: "RPT-GL-BS-101",
    title: "Balance Sheet (Statement of Financial Position)",
    description:
      "Assets, liabilities, and firm equity breakdown structured in accordance with US GAAP ASC 210 and IFRS IAS 1.",
    category: "standard",
    badgeLabel: "Standard / Statutory",
    badgeTone: "primary",
    archetype: "Balance Sheet",
    formats: ["PDF", "XLSX"],
    scheduleMode: "scheduled",
    nextRun: "End of Month (May 31, 23:59 UTC)",
    lastRun: "May 01, 2025 · Success",
    lastRunStatus: "Success",
    lastRunOrder: 5,
    entityRollup: "TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)",
    accountingPeriod: "Quarter-to-Date (Q2 2025: Apr 01 – Jun 30)",
    comparePrior: true,
    comparisonMode: "Preceding Quarter (Q1 2025)",
    highlightVariance: true,
    automatedRecurrence: true,
    frequency: "Month-End Close (Calendar T+1)",
    makeDefaultView: true,
    recipients: INITIAL_RECIPIENTS,
    historicalRuns: 46,
    status: "Active",
  },
  {
    id: "rpt-2",
    code: "RPT-GL-CF-102",
    title: "Statement of Cash Flows",
    description:
      "Operating, investing, and financing cash flow reconciliations based on indirect double-entry ledger postings.",
    category: "standard",
    badgeLabel: "Standard / Statutory",
    badgeTone: "primary",
    archetype: "Cash Flows",
    formats: ["PDF", "CSV", "XLSX"],
    scheduleMode: "scheduled",
    nextRun: "Weekly (Sunday 00:00 UTC)",
    lastRun: "May 11, 2025 · Success",
    lastRunStatus: "Success",
    lastRunOrder: 4,
    entityRollup: "TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)",
    accountingPeriod: "Weekly Rolling Window (May 04 – May 11)",
    comparePrior: true,
    comparisonMode: "Preceding Quarter (Q1 2025)",
    highlightVariance: true,
    automatedRecurrence: true,
    frequency: "Weekly Saturday Early Audit (04:00 UTC)",
    makeDefaultView: false,
    recipients: INITIAL_RECIPIENTS.slice(0, 2),
    historicalRuns: 62,
    status: "Active",
  },
  {
    id: "rpt-3",
    code: "RPT-GL-TB-103",
    title: "General Ledger Trial Balance",
    description:
      "Unadjusted and adjusted debit/credit totals across all 68 active GL accounts to verify ledger equation balance.",
    category: "standard",
    badgeLabel: "Standard / Audit",
    badgeTone: "tertiary",
    archetype: "Trial Balance",
    formats: ["CSV", "XLSX"],
    scheduleMode: "ondemand",
    nextRun: "On-demand / Manual",
    lastRun: "Yesterday, 18:30 UTC · Success",
    lastRunStatus: "Success",
    lastRunOrder: 2,
    entityRollup: "TerraDesk UK Institutional Ltd (LD4)",
    accountingPeriod: "Mid-Month Close (May 01 – May 18)",
    comparePrior: false,
    comparisonMode: "Custom Baseline Snapshot",
    highlightVariance: true,
    automatedRecurrence: false,
    frequency: "Daily EOD Snapshot (21:00 UTC)",
    makeDefaultView: false,
    recipients: INITIAL_RECIPIENTS,
    historicalRuns: 118,
    status: "Active",
  },
  {
    id: "rpt-4",
    code: "RPT-MG-AR-201",
    title: "Accounts Receivable (AR) Aging Analysis",
    description:
      "Current, 30, 60, 90+ day aging buckets for institutional evaluation fees, API access fees, and broker clearing receivables.",
    category: "management",
    badgeLabel: "Management",
    badgeTone: "secondary",
    archetype: "AR Aging",
    formats: ["PDF", "CSV"],
    scheduleMode: "scheduled",
    nextRun: "Daily (06:00 UTC)",
    lastRun: "Today, 06:00 UTC · Success",
    lastRunStatus: "Success",
    lastRunOrder: 1,
    entityRollup: "TerraDesk Prime Execution LLC (NY4)",
    accountingPeriod: "Month-to-Date (May 01 – May 18)",
    comparePrior: true,
    comparisonMode: "Trailing 12 Months (TTM)",
    highlightVariance: true,
    automatedRecurrence: true,
    frequency: "Daily EOD Snapshot (21:00 UTC)",
    makeDefaultView: false,
    recipients: INITIAL_RECIPIENTS.slice(0, 2),
    historicalRuns: 94,
    status: "Active",
  },
  {
    id: "rpt-5",
    code: "RPT-GL-AP-904",
    title: "Accounts Payable (AP) & Trader Payout Obligations",
    description:
      "Accrued trader payout allocations, high-water mark reserve balances, broker liquidity fees, and vendor payables.",
    category: "management",
    badgeLabel: "Management / Risk",
    badgeTone: "secondary",
    archetype: "AP Aging",
    formats: ["PDF", "XLSX"],
    scheduleMode: "scheduled",
    nextRun: "Semi-Monthly (May 31)",
    lastRun: "May 15, 2025 · Success",
    lastRunStatus: "Success",
    lastRunOrder: 3,
    entityRollup: "TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)",
    accountingPeriod: "Semi-Monthly Cycle (May 01 – May 15)",
    comparePrior: true,
    comparisonMode: "Preceding Quarter (Q1 2025)",
    highlightVariance: true,
    automatedRecurrence: true,
    frequency: "15th & Last @ 23:59 UTC",
    makeDefaultView: false,
    recipients: [
      ...INITIAL_RECIPIENTS,
      { id: "rec-4", initials: "TO", name: "Treasury Ops", role: "Disbursement Desk", tone: "tsc" },
    ],
    historicalRuns: 38,
    status: "Active",
  },
  {
    id: "rpt-6",
    code: "RPT-CM-TX-301",
    title: "Global Statutory Tax & VAT Summary",
    description:
      "HMRC, EU OSS, Swiss MWST, and ATO GST tax collection summaries with cross-border reverse charge attestations.",
    category: "compliance",
    badgeLabel: "Compliance",
    badgeTone: "compliance",
    archetype: "Tax / VAT Summary",
    formats: ["PDF", "CSV"],
    scheduleMode: "scheduled",
    nextRun: "Quarterly (June 30)",
    lastRun: "Apr 28, 2025 · Success",
    lastRunStatus: "Success",
    lastRunOrder: 6,
    entityRollup: "TerraDesk APAC Clearing Pte Ltd (SG1)",
    accountingPeriod: "Quarter-to-Date (Q2 2025: Apr 01 – Jun 30)",
    comparePrior: true,
    comparisonMode: "Same Quarter Prior Year (Q2 2024)",
    highlightVariance: true,
    automatedRecurrence: true,
    frequency: "Quarter-End Automated Cron (Last Day @ 23:59 UTC)",
    makeDefaultView: false,
    recipients: INITIAL_RECIPIENTS,
    historicalRuns: 24,
    status: "Active",
  },
];

const INITIAL_GENERATIONS: GenerationLogRow[] = [
  {
    id: "gen-1",
    reportId: "rpt-1",
    timestamp: "May 18, 2025 14:12",
    reportName: "Quarterly Balance Sheet Q1 2025",
    category: "Standard",
    format: "PDF",
    generatedBy: "Marcus Vance",
    generatedInitials: "MV",
    isCron: false,
    status: "Success",
    duration: "1.8s",
    merkleHash: "0x8f2d91a4c019d8820f41ab910c84192bfe8812c7",
  },
  {
    id: "gen-2",
    reportId: "rpt-3",
    timestamp: "May 18, 2025 12:00",
    reportName: "Trial Balance (Mid-Month Close)",
    category: "Standard",
    format: "CSV",
    generatedBy: "Marcus Vance",
    generatedInitials: "MV",
    isCron: false,
    status: "Success",
    duration: "820ms",
    merkleHash: "0x4b12e88a30fc91841d29ef4402b771a8cc0291aa",
  },
  {
    id: "gen-3",
    reportId: "rpt-4",
    timestamp: "May 18, 2025 06:00",
    reportName: "AR Aging Schedule Daily",
    category: "Management",
    format: "PDF",
    generatedBy: "System Cron (Automated)",
    generatedInitials: "SC",
    isCron: true,
    status: "Success",
    duration: "2.1s",
    merkleHash: "0x91fe302a49c112ab83009c41f7730129ba90211d",
  },
  {
    id: "gen-4",
    reportId: "rpt-2",
    timestamp: "May 17, 2025 23:59",
    reportName: "Weekly Cash Flow Reconciliation",
    category: "Standard",
    format: "XLSX",
    generatedBy: "System Cron (Automated)",
    generatedInitials: "SC",
    isCron: true,
    status: "Success",
    duration: "3.4s",
    merkleHash: "0x66ac910b8291fa004e182d991c7402a8d112bc09",
  },
  {
    id: "gen-5",
    reportId: "rpt-5",
    timestamp: "May 17, 2025 16:40",
    reportName: "Trader Payout Accruals & AP Summary",
    category: "Management",
    format: "PDF",
    generatedBy: "Sarah Lin (Finance Dir)",
    generatedInitials: "SL",
    isCron: false,
    status: "Success",
    duration: "1.4s",
    merkleHash: "0x3c90fa1108e294b10083c24d91fa3801ee42a77b",
  },
  {
    id: "gen-6",
    reportId: "rpt-6",
    timestamp: "May 16, 2025 09:15",
    reportName: "Statutory VAT Return Q1 Filing Packet",
    category: "Compliance",
    format: "PDF",
    generatedBy: "Marcus Vance",
    generatedInitials: "MV",
    isCron: false,
    status: "Success",
    duration: "4.1s",
    merkleHash: "0x7d1904bb82e104fa201c908b314209fe8812d44c",
  },
  {
    id: "gen-7",
    reportId: "rpt-1",
    timestamp: "May 15, 2025 23:59",
    reportName: "Consolidated Balance Sheet Mid-May Snapshot",
    category: "Standard",
    format: "XLSX",
    generatedBy: "System Cron (Automated)",
    generatedInitials: "SC",
    isCron: true,
    status: "Success",
    duration: "2.3s",
    merkleHash: "0x1e88c204ab9201fe39412d8401bc9201aa3902fe",
  },
  {
    id: "gen-8",
    reportId: "rpt-5",
    timestamp: "May 15, 2025 15:20",
    reportName: "High-Water Mark Reserve Audit",
    category: "Management",
    format: "CSV",
    generatedBy: "Sarah Lin (Finance Dir)",
    generatedInitials: "SL",
    isCron: false,
    status: "Success",
    duration: "960ms",
    merkleHash: "0x5a0411bc839201fa209c8412be9012fe4412ca80",
  },
];

const AUDIT_PAGE_SIZE = 6;

function downloadStructuredArtifact(
  filenameBase: string,
  format: ReportFormat,
  payload: { title: string; category: string; generatedBy: string; timestamp: string; merkleHash: string },
) {
  if (format === "CSV") {
    exportToCsv(
      [
        {
          title: payload.title,
          category: payload.category,
          generatedBy: payload.generatedBy,
          timestamp: payload.timestamp,
          merkleHash: payload.merkleHash,
          assets: "$123,868,650.00",
          liabilitiesEquity: "$123,868,650.00",
        },
      ],
      [
        { header: "Report Title", accessor: (r) => r.title },
        { header: "Category", accessor: (r) => r.category },
        { header: "Generated By", accessor: (r) => r.generatedBy },
        { header: "Timestamp UTC", accessor: (r) => r.timestamp },
        { header: "Merkle Root", accessor: (r) => r.merkleHash },
        { header: "Total Current Assets", accessor: (r) => r.assets },
        { header: "Total Liabilities & Equity", accessor: (r) => r.liabilitiesEquity },
      ],
      `${filenameBase}.csv`,
    );
    return;
  }

  const content =
    format === "XLSX"
      ? [
          "Section,Line Item,Q2 2025 (USD),Q1 2025 (USD)",
          `"Assets","Cash and Cash Equivalents","$42,918,450.00","$38,204,100.00"`,
          `"Assets","Prime Clearing Deposits","$68,500,000.00","$62,100,000.00"`,
          `"Assets","Broker Receivables","$12,450,200.00","$11,890,000.00"`,
          `"Liabilities","Trader Payout Obligations","$24,180,500.00","$21,450,000.00"`,
          `"Liabilities","Accrued Affiliate Commissions","$3,210,400.00","$2,980,500.00"`,
          `"Equity","Retained Earnings & Member Capital","$96,477,750.00","$87,763,600.00"`,
        ].join("\n")
      : JSON.stringify(
          {
            document: payload.title,
            category: payload.category,
            attestation: "SEC Rule 17a-4 WORM Sealed",
            generatedBy: payload.generatedBy,
            timestampUtc: payload.timestamp,
            merkleHash: payload.merkleHash,
            summaryUsd: {
              totalCurrentAssets: 123868650,
              totalCurrentLiabilities: 27390900,
              retainedEarningsAndEquity: 96477750,
            },
          },
          null,
          2,
        );

  const blob = new Blob([content], { type: format === "XLSX" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenameBase}.${format === "XLSX" ? "csv" : "json"}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function FinancialReportsLibraryStitchPage() {
  const [reports, setReports] = React.useState<ReportDefinition[]>(INITIAL_REPORTS);
  const [generations, setGenerations] = React.useState<GenerationLogRow[]>(INITIAL_GENERATIONS);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [scheduleFilter, setScheduleFilter] = React.useState<"all" | "scheduled" | "ondemand">("all");
  const [formatFilter, setFormatFilter] = React.useState<"all" | ReportFormat>("all");
  const [sortBy, setSortBy] = React.useState<"recent" | "name" | "freq">("recent");
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | ReportCategory>("all");

  const [auditPage, setAuditPage] = React.useState(1);
  const [selectedGenerationId, setSelectedGenerationId] = React.useState<string | null>(null);

  // Delete / Archive modal state
  const [deleteTargetId, setDeleteTargetId] = React.useState<string | null>(null);
  const [auditJustification, setAuditJustification] = React.useState(
    "Consolidating AP reporting into new Q3 Unified Liquidity and Trader Payout Ledger (RPT-GL-LIQ-101). Approved by Investment & Risk Committee.",
  );
  const [confirmPurge, setConfirmPurge] = React.useState(true);

  // Composer Wizard sheet state
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [editingReportId, setEditingReportId] = React.useState<string | null>(null);
  const [activeStep, setActiveStep] = React.useState<1 | 2 | 3 | 4>(2);
  const [formArchetype, setFormArchetype] = React.useState<ReportArchetype>("Balance Sheet");
  const [formTitle, setFormTitle] = React.useState("Consolidated Statement of Financial Position (Q2 2025)");
  const [formTier, setFormTier] = React.useState<string>("Standard / Statutory");
  const [formDescription, setFormDescription] = React.useState(
    "Quarterly consolidated GAAP ASC 210 financial position report incorporating all institutional prime brokerage custody and client escrow accounts.",
  );
  const [formPeriod, setFormPeriod] = React.useState("Quarter-to-Date (Q2 2025: Apr 01 – Jun 30)");
  const [formEntityRollup, setFormEntityRollup] = React.useState(
    "TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)",
  );
  const [formComparePrior, setFormComparePrior] = React.useState(true);
  const [formComparisonMode, setFormComparisonMode] = React.useState("Preceding Quarter (Q1 2025)");
  const [formHighlightVariance, setFormHighlightVariance] = React.useState(true);
  const [formAutomatedRecurrence, setFormAutomatedRecurrence] = React.useState(true);
  const [formFrequency, setFormFrequency] = React.useState("Quarter-End Automated Cron (Last Day @ 23:59 UTC)");
  const [formFormats, setFormFormats] = React.useState<ReportFormat[]>(["PDF", "XLSX"]);
  const [formMakeDefaultView, setFormMakeDefaultView] = React.useState(true);
  const [formRecipients, setFormRecipients] = React.useState<Recipient[]>(INITIAL_RECIPIENTS);
  const [addingRecipient, setAddingRecipient] = React.useState(false);
  const [newRecipientName, setNewRecipientName] = React.useState("");
  const [newRecipientRole, setNewRecipientRole] = React.useState("");
  const [previewZoom, setPreviewZoom] = React.useState(1);
  const [previewRefreshedAt, setPreviewRefreshedAt] = React.useState("As of May 18, 2025");

  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  useEscapeKey(Boolean(deleteTargetId) || wizardOpen || Boolean(selectedGenerationId), () => {
    if (deleteTargetId) setDeleteTargetId(null);
    else if (selectedGenerationId) setSelectedGenerationId(null);
    else if (wizardOpen) setWizardOpen(false);
  });

  const openWizardForNew = () => {
    setEditingReportId(null);
    setActiveStep(1);
    setFormArchetype("Balance Sheet");
    setFormTitle("Consolidated Statement of Financial Position (Q2 2025)");
    setFormTier("Standard / Statutory");
    setFormDescription(
      "Quarterly consolidated GAAP ASC 210 financial position report incorporating all institutional prime brokerage custody and client escrow accounts.",
    );
    setFormPeriod("Quarter-to-Date (Q2 2025: Apr 01 – Jun 30)");
    setFormEntityRollup("TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)");
    setFormComparePrior(true);
    setFormComparisonMode("Preceding Quarter (Q1 2025)");
    setFormHighlightVariance(true);
    setFormAutomatedRecurrence(true);
    setFormFrequency("Quarter-End Automated Cron (Last Day @ 23:59 UTC)");
    setFormFormats(["PDF", "XLSX"]);
    setFormMakeDefaultView(true);
    setFormRecipients(INITIAL_RECIPIENTS);
    setAddingRecipient(false);
    setPreviewZoom(1);
    setWizardOpen(true);
  };

  const openWizardForEdit = (report: ReportDefinition) => {
    setEditingReportId(report.id);
    setActiveStep(2);
    setFormArchetype(report.archetype);
    setFormTitle(report.title);
    setFormTier(
      report.category === "standard"
        ? "Standard / Statutory"
        : report.category === "custom"
          ? "Custom Analytical"
          : report.category === "compliance"
            ? "Compliance & Vault"
            : "Management Internal",
    );
    setFormDescription(report.description);
    setFormPeriod(report.accountingPeriod);
    setFormEntityRollup(report.entityRollup);
    setFormComparePrior(report.comparePrior);
    setFormComparisonMode(report.comparisonMode);
    setFormHighlightVariance(report.highlightVariance);
    setFormAutomatedRecurrence(report.automatedRecurrence);
    setFormFrequency(report.frequency);
    setFormFormats(report.formats.length > 0 ? report.formats : ["PDF"]);
    setFormMakeDefaultView(report.makeDefaultView);
    setFormRecipients(report.recipients);
    setAddingRecipient(false);
    setPreviewZoom(1);
    setWizardOpen(true);
  };

  const categoryCounts = React.useMemo(() => {
    return {
      all: reports.length,
      standard: reports.filter((r) => r.category === "standard").length,
      custom: reports.filter((r) => r.category === "custom").length,
      compliance: reports.filter((r) => r.category === "compliance").length,
      management: reports.filter((r) => r.category === "management").length,
      scheduled: reports.filter((r) => r.scheduleMode === "scheduled" && r.status === "Active").length,
    };
  }, [reports]);

  const filteredReports = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((r) => {
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (scheduleFilter !== "all" && r.scheduleMode !== scheduleFilter) return false;
      if (formatFilter !== "all" && !r.formats.includes(formatFilter)) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.badgeLabel.toLowerCase().includes(q) ||
        r.archetype.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.title.localeCompare(b.title);
      if (sortBy === "freq") return a.scheduleMode.localeCompare(b.scheduleMode);
      return a.lastRunOrder - b.lastRunOrder;
    });
  }, [reports, categoryFilter, scheduleFilter, formatFilter, searchQuery, sortBy]);

  const totalAuditPages = Math.max(1, Math.ceil(generations.length / AUDIT_PAGE_SIZE));
  const clampedAuditPage = Math.min(auditPage, totalAuditPages);
  const pagedGenerations = generations.slice(
    (clampedAuditPage - 1) * AUDIT_PAGE_SIZE,
    clampedAuditPage * AUDIT_PAGE_SIZE,
  );

  const deleteTarget = reports.find((r) => r.id === deleteTargetId) ?? null;
  const inspectedGeneration = generations.find((g) => g.id === selectedGenerationId) ?? null;

  const handleGenerateReport = (report: ReportDefinition) => {
    const primaryFormat: ReportFormat = report.formats[0] ?? "PDF";
    const newGen: GenerationLogRow = {
      id: `gen-${Date.now()}`,
      reportId: report.id,
      timestamp: "May 18, 2025 14:48",
      reportName: report.title,
      category:
        report.category === "standard"
          ? "Standard"
          : report.category === "compliance"
            ? "Compliance"
            : report.category === "custom"
              ? "Custom"
              : "Management",
      format: primaryFormat,
      generatedBy: "Marcus Vance",
      generatedInitials: "MV",
      isCron: false,
      status: "Success",
      duration: "1.2s",
      merkleHash: `0x${Math.random().toString(16).slice(2, 10)}c019d8820f41ab910c84192bfe8812c7`,
    };
    setGenerations((prev) => [newGen, ...prev]);
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? {
              ...r,
              lastRun: "Just now · Success",
              lastRunStatus: "Success",
              lastRunOrder: 0,
              historicalRuns: r.historicalRuns + 1,
            }
          : r,
      ),
    );
    recordAudit("financial.report.generate", { reportCode: report.code, title: report.title, format: primaryFormat });
    toast({
      title: `Generated ${report.code}`,
      description: `${report.title} compiled (${primaryFormat}) and sealed to WORM audit log.`,
    });
  };

  const handleDuplicateReport = (report: ReportDefinition) => {
    const copyCode = `${report.code}-COPY`;
    const duplicated: ReportDefinition = {
      ...report,
      id: `rpt-${Date.now()}`,
      code: copyCode,
      title: `${report.title} (Copy)`,
      lastRun: "Not run yet",
      lastRunStatus: "Draft",
      lastRunOrder: 0,
      historicalRuns: 0,
      status: "Inactive Draft",
    };
    setReports((prev) => [duplicated, ...prev]);
    recordAudit("financial.report.duplicate", { sourceCode: report.code, newCode: copyCode });
    toast({
      title: "Report Template Duplicated",
      description: `Created editable copy "${duplicated.title}".`,
    });
  };

  const handleShareWithLps = async (report: ReportDefinition) => {
    const shareUrl = `https://vault.terradesk.io/reports/${report.code.toLowerCase()}?attestation=worm-17a4`;
    try {
      await navigator.clipboard?.writeText(shareUrl);
    } catch {
      // Clipboard API fallback ignored inside headless sandbox
    }
    recordAudit("financial.report.share_lp", { reportCode: report.code, recipients: report.recipients.length });
    toast({
      title: "LP Portal Link Copied",
      description: `Encrypted distribution link for ${report.code} copied (${report.recipients.length} authorized recipients).`,
    });
  };

  const handleConfirmDelete = (mode: "archive" | "delete") => {
    if (!deleteTarget) return;
    if (mode === "delete" && !confirmPurge) {
      toast({
        title: "Confirmation Required",
        description: "Check the WORM purge acknowledgment box before permanent deletion.",
        variant: "destructive",
      });
      return;
    }
    if (!auditJustification.trim()) {
      toast({
        title: "Audit Reason Required",
        description: "Provide an executive justification for the SEC Rule 17a-4 audit register.",
        variant: "destructive",
      });
      return;
    }

    if (mode === "archive") {
      setReports((prev) =>
        prev.map((r) =>
          r.id === deleteTarget.id
            ? {
                ...r,
                status: "Inactive Draft",
                scheduleMode: "ondemand",
                nextRun: "Archived (Cron Suspended)",
              }
            : r,
        ),
      );
      recordAudit("financial.report.archive", { reportCode: deleteTarget.code, reason: auditJustification });
      toast({
        title: `Archived ${deleteTarget.code}`,
        description: "Scheduled dispatches suspended; definition preserved as inactive draft.",
      });
    } else {
      setReports((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      recordAudit("financial.report.delete", { reportCode: deleteTarget.code, reason: auditJustification });
      toast({
        title: `Deleted ${deleteTarget.code}`,
        description: "Report configuration purged. Historical WORM artifacts remain immutable.",
      });
    }
    setDeleteTargetId(null);
  };

  const handleToggleFormat = (fmt: ReportFormat) => {
    setFormFormats((prev) => {
      if (prev.includes(fmt)) {
        return prev.length > 1 ? prev.filter((f) => f !== fmt) : prev;
      }
      return [...prev, fmt];
    });
  };

  const handleAddRecipient = () => {
    const name = newRecipientName.trim();
    if (!name) return;
    const role = newRecipientRole.trim() || "Finance Reviewer";
    const parts = name.split(/\s+/);
    const initials = (parts[0]?.[0] ?? "F") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "R");
    setFormRecipients((prev) => [
      ...prev,
      {
        id: `rec-${Date.now()}`,
        initials: initials.toUpperCase(),
        name,
        role,
        tone: "primary",
      },
    ]);
    setNewRecipientName("");
    setNewRecipientRole("");
    setAddingRecipient(false);
    toast({ title: "Recipient Added", description: `${name} (${role}) added to dispatch list.` });
  };

  const handleSaveWizard = (mode: "draft" | "generate") => {
    if (!formTitle.trim()) {
      toast({ title: "Title Required", description: "Enter a report title definition.", variant: "destructive" });
      return;
    }
    const mappedCategory: ReportCategory =
      formTier.startsWith("Standard")
        ? "standard"
        : formTier.startsWith("Custom")
          ? "custom"
          : formTier.startsWith("Compliance")
            ? "compliance"
            : "management";

    const badgeTone: ReportDefinition["badgeTone"] =
      mappedCategory === "standard"
        ? "primary"
        : mappedCategory === "compliance"
          ? "compliance"
          : mappedCategory === "custom"
            ? "tertiary"
            : "secondary";

    const nextReport: ReportDefinition = {
      id: editingReportId ?? `rpt-${Date.now()}`,
      code: editingReportId
        ? reports.find((r) => r.id === editingReportId)?.code ?? "RPT-CUSTOM-100"
        : `RPT-${mappedCategory.slice(0, 2).toUpperCase()}-${Math.floor(400 + Math.random() * 500)}`,
      title: formTitle.trim(),
      description: formDescription.trim() || "Configured GAAP/IFRS institutional reporting specification.",
      category: mappedCategory,
      badgeLabel: formTier,
      badgeTone,
      archetype: formArchetype,
      formats: formFormats,
      scheduleMode: formAutomatedRecurrence ? "scheduled" : "ondemand",
      nextRun: formAutomatedRecurrence ? formFrequency.split("(")[0].trim() : "On-demand / Manual",
      lastRun: mode === "generate" ? "Just now · Success" : "Inactive Draft",
      lastRunStatus: mode === "generate" ? "Success" : "Draft",
      lastRunOrder: 0,
      entityRollup: formEntityRollup,
      accountingPeriod: formPeriod,
      comparePrior: formComparePrior,
      comparisonMode: formComparisonMode,
      highlightVariance: formHighlightVariance,
      automatedRecurrence: formAutomatedRecurrence,
      frequency: formFrequency,
      makeDefaultView: formMakeDefaultView,
      recipients: formRecipients,
      historicalRuns: editingReportId
        ? (reports.find((r) => r.id === editingReportId)?.historicalRuns ?? 0) + (mode === "generate" ? 1 : 0)
        : mode === "generate"
          ? 1
          : 0,
      status: mode === "generate" ? "Active" : "Inactive Draft",
    };

    setReports((prev) => {
      if (editingReportId) {
        return prev.map((r) => (r.id === editingReportId ? nextReport : r));
      }
      return [nextReport, ...prev];
    });

    if (mode === "generate") {
      const fmt = formFormats[0] ?? "PDF";
      const logRow: GenerationLogRow = {
        id: `gen-${Date.now()}`,
        reportId: nextReport.id,
        timestamp: "May 18, 2025 14:50",
        reportName: nextReport.title,
        category:
          mappedCategory === "standard"
            ? "Standard"
            : mappedCategory === "compliance"
              ? "Compliance"
              : mappedCategory === "custom"
                ? "Custom"
                : "Management",
        format: fmt,
        generatedBy: "Marcus Vance",
        generatedInitials: "MV",
        isCron: false,
        status: "Success",
        duration: "1.5s",
        merkleHash: `0x${Math.random().toString(16).slice(2, 10)}e8b9f31a9c019d8820f41ab`,
      };
      setGenerations((prev) => [logRow, ...prev]);
    }

    recordAudit(mode === "generate" ? "financial.report.save_and_generate" : "financial.report.save_draft", {
      code: nextReport.code,
      title: nextReport.title,
      formats: nextReport.formats,
    });

    toast({
      title: mode === "generate" ? "Report Saved & Generated" : "Saved as Inactive Draft",
      description:
        mode === "generate"
          ? `${nextReport.title} generated and sealed under SEC Rule 17a-4.`
          : `${nextReport.title} saved without activating cron schedule.`,
    });
    setWizardOpen(false);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let importedTitle = file.name.replace(/\.(json|csv)$/i, "");
      if (file.name.endsWith(".json")) {
        const parsed = JSON.parse(text) as { title?: string; name?: string };
        importedTitle = parsed.title || parsed.name || importedTitle;
      }
      const imported: ReportDefinition = {
        ...INITIAL_REPORTS[0],
        id: `rpt-imp-${Date.now()}`,
        code: `RPT-IMP-${Math.floor(100 + Math.random() * 899)}`,
        title: importedTitle,
        description: `Imported report specification from ${file.name}. Verified schema compliance.`,
        category: "custom",
        badgeLabel: "Custom / Imported",
        badgeTone: "tertiary",
        scheduleMode: "ondemand",
        nextRun: "On-demand / Manual",
        lastRun: "Imported · Ready",
        lastRunOrder: 0,
        historicalRuns: 0,
        status: "Active",
      };
      setReports((prev) => [imported, ...prev]);
      recordAudit("financial.report.import", { filename: file.name, code: imported.code });
      toast({ title: "Report Definition Imported", description: `Loaded "${importedTitle}" into library.` });
    } catch {
      toast({
        title: "Import Failed",
        description: "Provide a valid JSON or CSV report specification file.",
        variant: "destructive",
      });
    } finally {
      e.target.value = "";
    }
  };

  return (
    <>
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.csv"
        className="sr-only"
        onChange={handleImportFile}
      />
      <div className="pt-4 pb-2 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase font-mono">
          <span>FINANCIAL LEDGER</span>
          <span className="text-muted-foreground/60">/</span>
          <span>STATUTORY &amp; REGULATORY REPORTING</span>
          <span className="text-muted-foreground/60">/</span>
          <span className="text-primary">FINANCIAL REPORTS LIBRARY</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide bg-surface-container text-on-surface-variant font-mono">
            <PortalIcon name="verified" className="text-[13px] text-primary" />
            US GAAP &amp; IFRS COMPLIANT
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide bg-surface-container text-on-surface-variant font-mono">
            <PortalIcon name="history_edu" className="text-[13px] text-tertiary" />
            SEC RULE 17A-4 WORM LEDGER
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wide bg-primary-fixed text-primary-foreground-fixed-variant font-mono">
            <PortalIcon name="gavel" className="text-[13px]" />
            AUDIT TRAIL CERTIFIED
          </span>
        </div>
      </div>

      <div className="flex flex-col w-full">
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 pt-2">
          <div className="flex flex-col gap-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-tight bg-primary-fixed text-primary-foreground-fixed-variant">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                SEC Rule 17a-4 Attested
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-tight bg-surface-container-high text-on-surface-variant">
                <PortalIcon name="balance" className="text-[13px] text-tertiary" />
                GAAP ASC 205 / IFRS 1 Ready
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-tight bg-secondary-container text-on-secondary-container">
                <PortalIcon name="lock_clock" className="text-[13px] text-primary" />
                Audit Immutability: Active
              </span>
            </div>
            <h1 className="font-headline text-3xl sm:text-4xl text-on-surface font-semibold tracking-tight leading-tight">
              Financial Reports Library
            </h1>
            <p className="text-sm sm:text-base text-on-surface-variant font-body leading-relaxed">
              Generate, schedule, and audit financial reports across multi-entity general ledgers and regulatory frameworks.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-lowest text-on-surface font-semibold text-xs transition-all duration-200 shadow-sm hover:bg-surface-container hover:shadow"
              id="btnImport"
              type="button"
              onClick={() => importInputRef.current?.click()}
            >
              <PortalIcon name="cloud_upload" className="text-[18px] text-muted-foreground" />
              <span>Import</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-xs tracking-wide transition-all duration-200 shadow-sm hover:bg-[#3d664a] hover:shadow-md active:scale-[0.98]"
              id="btnNewReport"
              type="button"
              onClick={openWizardForNew}
            >
              <PortalIcon name="add_circle" className="text-[18px]" />
              <span>+ New Report</span>
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Standard Reports</span>
              <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="gavel" className="text-[18px]" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-on-surface">{categoryCounts.standard} Configured</div>
              <p className="text-xs text-on-surface-variant mt-1">Core GAAP/IFRS statutory packets</p>
            </div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Custom Reports</span>
              <div className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
                <PortalIcon name="tune" className="text-[18px]" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-on-surface">{categoryCounts.custom} Saved</div>
              <p className="text-xs text-on-surface-variant mt-1">Proprietary desk &amp; LP analytics</p>
            </div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Scheduled Reports</span>
              <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="event_repeat" className="text-[18px]" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-on-surface">{categoryCounts.scheduled} Active</div>
              <p className="text-xs text-on-surface-variant mt-1">Daily, weekly, month-end cron</p>
            </div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last Generated</span>
              <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-on-surface-variant">
                <PortalIcon name="history" className="text-[18px]" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {generations[0]?.timestamp === "May 18, 2025 14:12" ? "12m" : "Just now"}
                </span>
                {generations[0]?.timestamp === "May 18, 2025 14:12" && (
                  <span className="text-xs font-semibold text-primary">ago</span>
                )}
              </div>
              <p className="text-xs text-on-surface-variant mt-1 truncate" title={generations[0]?.reportName}>
                <span className="font-semibold text-on-surface">{generations[0]?.reportName}</span>
                {" · "}
                {generations[0]?.generatedBy}
              </p>
            </div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pending Queue</span>
              <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                <PortalIcon name="bolt" className="text-[18px]" />
              </div>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-on-surface">
                {generations.filter((g) => g.status === "Queued").length} Queue
              </div>
              <p className="text-xs text-on-surface-variant mt-1">All batch jobs completed · Sync OK</p>
            </div>
          </div>
        </section>

        <section className="p-4 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] mb-8 flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-2xl">
              <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[20px]" />
              <input
                className="w-full ps-11 pe-14 py-2.5 rounded-xl bg-surface-container-low text-on-surface placeholder:text-on-surface-variant/70 text-xs focus:outline-none focus:bg-surface-container transition-all"
                id="reportSearch"
                placeholder="Search reports by name, code, standard, or archetype..."
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute end-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] font-mono text-muted-foreground font-semibold hover:text-on-surface"
                >
                  Clear
                </button>
              ) : (
                <span className="absolute end-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] font-mono text-muted-foreground font-semibold">
                  ⌘K
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <select
                  className="appearance-none ps-3 pe-8 py-2 text-xs font-semibold rounded-xl bg-surface-container-low text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus:outline-none"
                  id="scheduleFilter"
                  value={scheduleFilter}
                  onChange={(e) => setScheduleFilter(e.target.value as "all" | "scheduled" | "ondemand")}
                >
                  <option value="all">Schedule: All</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="ondemand">On-demand</option>
                </select>
                <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground text-[16px]" />
              </div>
              <div className="relative">
                <select
                  className="appearance-none ps-3 pe-8 py-2 text-xs font-semibold rounded-xl bg-surface-container-low text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus:outline-none"
                  id="formatFilter"
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value as "all" | ReportFormat)}
                >
                  <option value="all">Format: All</option>
                  <option value="PDF">PDF</option>
                  <option value="CSV">CSV</option>
                  <option value="XLSX">XLSX</option>
                </select>
                <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground text-[16px]" />
              </div>
              <div className="relative">
                <select
                  className="appearance-none ps-3 pe-8 py-2 text-xs font-semibold rounded-xl bg-surface-container-low text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus:outline-none"
                  id="sortFilter"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as "recent" | "name" | "freq")}
                >
                  <option value="recent">Sort by: Last Run (Recent)</option>
                  <option value="name">Sort by: Name (A-Z)</option>
                  <option value="freq">Sort by: Frequency</option>
                </select>
                <PortalIcon name="sort" className="absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground text-[16px]" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 text-xs">
            {(
              [
                { id: "all", label: `All (${categoryCounts.all})` },
                { id: "standard", label: `Standard (${categoryCounts.standard})` },
                { id: "custom", label: `Custom (${categoryCounts.custom})` },
                { id: "compliance", label: `Compliance (${categoryCounts.compliance})` },
                { id: "management", label: `Management (${categoryCounts.management})` },
              ] as const
            ).map((pill) => {
              const active = categoryFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  className={`cat-pill px-3.5 py-1.5 rounded-full font-semibold transition-all whitespace-nowrap ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                  }`}
                  type="button"
                  onClick={() => setCategoryFilter(pill.id)}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12" id="reportsGrid">
          {filteredReports.length === 0 ? (
            <div className="col-span-full p-10 rounded-2xl bg-surface-container-lowest text-center space-y-3">
              <PortalIcon name="find_in_page" className="text-[36px] text-muted-foreground" />
              <h3 className="font-headline text-base font-bold text-on-surface">No Financial Reports Match Filters</h3>
              <p className="text-xs text-on-surface-variant">
                Adjust category, schedule, or format filters or create a new GAAP/IFRS definition.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("all");
                  setScheduleFilter("all");
                  setFormatFilter("all");
                }}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            filteredReports.map((report) => {
              const badgeCls =
                report.badgeTone === "tertiary"
                  ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                  : report.badgeTone === "secondary"
                    ? "bg-secondary-container text-on-secondary-container"
                    : report.badgeTone === "compliance"
                      ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                      : "bg-surface-container text-on-surface-variant";
              const dotCls =
                report.badgeTone === "tertiary"
                  ? "bg-tertiary"
                  : report.badgeTone === "secondary"
                    ? "bg-muted-foreground"
                    : "bg-primary";

              return (
                <div
                  key={report.id}
                  className="group relative rounded-2xl bg-surface-container-lowest p-6 flex flex-col justify-between shadow-[0_4px_20px_rgba(46,50,48,0.04)] hover:shadow-md transition-all duration-300"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold ${badgeCls}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                        {report.badgeLabel}
                      </span>
                      <div className="flex items-center gap-1">
                        {report.formats.map((fmt) => (
                          <span
                            key={fmt}
                            className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-surface-container-high text-on-surface-variant"
                          >
                            {fmt}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[10px] text-muted-foreground font-semibold">{report.code}</span>
                        {report.status === "Inactive Draft" && (
                          <span className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-bold text-muted-foreground">
                            Inactive Draft
                          </span>
                        )}
                      </div>
                      <h2 className="font-headline text-lg font-bold text-on-surface leading-snug group-hover:text-primary transition-colors">
                        {report.title}
                      </h2>
                      <p className="text-xs text-on-surface-variant mt-2 leading-relaxed line-clamp-3">
                        {report.description}
                      </p>
                    </div>
                    <div className="mt-2 space-y-1.5 pt-3 bg-surface-container-low/40 rounded-xl p-3">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="text-muted-foreground flex items-center gap-1.5 shrink-0">
                          <PortalIcon name={report.scheduleMode === "ondemand" ? "touch_app" : "schedule"} className="text-[14px]" />
                          {report.scheduleMode === "ondemand" ? "Schedule Mode" : "Next Run"}
                        </span>
                        <span className="font-semibold text-on-surface text-end truncate">{report.nextRun}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="text-muted-foreground flex items-center gap-1.5 shrink-0">
                          <PortalIcon
                            name={report.lastRunStatus === "Success" ? "check_circle" : "pending"}
                            className={`text-[14px] ${report.lastRunStatus === "Success" ? "text-primary" : "text-muted-foreground"}`}
                          />
                          Last Run
                        </span>
                        <span
                          className={`font-semibold text-right truncate ${
                            report.lastRunStatus === "Success" ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {report.lastRun}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 pt-4 flex items-center justify-between">
                    <button
                      className="btn-quick-run inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-[#3d664a] transition-colors"
                      type="button"
                      onClick={() => handleGenerateReport(report)}
                    >
                      <PortalIcon name="play_arrow" className="text-[15px]" />
                      Generate
                    </button>
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <button
                        className="p-1.5 rounded-lg hover:bg-surface-container hover:text-on-surface transition-colors"
                        title="Edit template"
                        type="button"
                        onClick={() => openWizardForEdit(report)}
                      >
                        <PortalIcon name="edit" className="text-[17px]" />
                      </button>
                      <button
                        className="p-1.5 rounded-lg hover:bg-surface-container hover:text-on-surface transition-colors"
                        title="Duplicate report"
                        type="button"
                        onClick={() => handleDuplicateReport(report)}
                      >
                        <PortalIcon name="content_copy" className="text-[17px]" />
                      </button>
                      <button
                        className="p-1.5 rounded-lg hover:bg-surface-container hover:text-on-surface transition-colors"
                        title="Share with LPs"
                        type="button"
                        onClick={() => handleShareWithLps(report)}
                      >
                        <PortalIcon name="share" className="text-[17px]" />
                      </button>
                      <button
                        className="p-1.5 rounded-lg hover:bg-error-container hover:text-error transition-colors"
                        title="Archive / Delete"
                        type="button"
                        onClick={() => setDeleteTargetId(report.id)}
                      >
                        <PortalIcon name="delete" className="text-[17px]" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </section>

        <section className="rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] mb-8 overflow-hidden">
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container-low/20">
            <div>
              <h3 className="font-headline text-lg font-bold text-on-surface tracking-tight">
                Recent Report Generations &amp; Audit Log
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Historical log of executed report builds with WORM cryptographic ledger signatures and download links.
              </p>
            </div>
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors shrink-0"
              id="btnExportAudit"
              type="button"
              onClick={() => {
                exportToCsv(
                  generations,
                  [
                    { key: "timestamp", header: "Timestamp UTC" },
                    { key: "reportName", header: "Report Name" },
                    { key: "category", header: "Category" },
                    { key: "format", header: "Format" },
                    { key: "generatedBy", header: "Generated By" },
                    { key: "status", header: "Status" },
                    { key: "duration", header: "Duration" },
                    { key: "merkleHash", header: "Merkle Hash" },
                  ],
                  "financial-reports-audit-log.csv",
                );
                recordAudit("financial.reports.audit_export", { rows: generations.length });
                toast({ title: "Audit Log Exported", description: `Downloaded ${generations.length} WORM audit rows as CSV.` });
              }}
            >
              <PortalIcon name="download" className="text-[17px] text-muted-foreground" />
              <span>Export Audit Log (CSV)</span>
            </button>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-start text-xs text-on-surface">
              <thead className="bg-surface-container-low text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-6">Timestamp (UTC)</th>
                  <th className="py-3 px-4">Report Name</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-3">Format</th>
                  <th className="py-3 px-4">Generated By</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Duration</th>
                  <th className="py-3 px-4">Result</th>
                  <th className="py-3 px-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-0">
                {pagedGenerations.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-surface-container-low/40 transition-colors ${
                      idx % 2 === 1 ? "bg-surface-container-low/10" : ""
                    }`}
                  >
                    <td className="py-3.5 px-6 font-mono text-[11px] text-muted-foreground whitespace-nowrap">{row.timestamp}</td>
                    <td className="py-3.5 px-4 font-semibold text-on-surface whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedGenerationId(row.id)}
                        className="hover:text-primary transition-colors text-start"
                      >
                        {row.reportName}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          row.category === "Compliance"
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : row.category === "Management"
                              ? "bg-secondary-container text-on-secondary-container"
                              : "bg-surface-container text-on-surface-variant"
                        }`}
                      >
                        {row.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-surface-container-high text-on-surface-variant">
                        {row.format}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {row.isCron ? (
                          <div className="w-6 h-6 rounded-full bg-surface-container-high flex items-center justify-center text-[10px] text-on-surface-variant">
                            <PortalIcon name="smart_toy" className="text-[13px]" />
                          </div>
                        ) : (
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              row.generatedInitials === "SL"
                                ? "bg-tertiary text-on-tertiary"
                                : "bg-primary text-primary-foreground"
                            }`}
                          >
                            {row.generatedInitials}
                          </div>
                        )}
                        <span className={`font-medium ${row.isCron ? "text-muted-foreground" : "text-on-surface"}`}>
                          {row.generatedBy}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-muted-foreground whitespace-nowrap">{row.duration}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          downloadStructuredArtifact(
                            row.reportName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                            row.format,
                            {
                              title: row.reportName,
                              category: row.category,
                              generatedBy: row.generatedBy,
                              timestamp: row.timestamp,
                              merkleHash: row.merkleHash,
                            },
                          );
                          toast({
                            title: `Downloaded ${row.format}`,
                            description: `${row.reportName} (${row.merkleHash.slice(0, 12)}...) exported.`,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-primary hover:text-[#3d664a] font-semibold transition-colors"
                      >
                        <PortalIcon
                          name={
                            row.format === "CSV"
                              ? "table_view"
                              : row.format === "XLSX"
                                ? "table_chart"
                                : "picture_as_pdf"
                          }
                          className="text-[15px]"
                        />
                        Download {row.format}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedGenerationId(row.id)}
                        className="p-1 rounded text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                        title="Inspect WORM Signature"
                      >
                        <PortalIcon name="more_horiz" className="text-[18px]" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 px-6 bg-surface-container-low/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-on-surface-variant">
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span>
                Showing {(clampedAuditPage - 1) * AUDIT_PAGE_SIZE + 1} to{" "}
                {Math.min(clampedAuditPage * AUDIT_PAGE_SIZE, generations.length)} of {generations.length} generations
              </span>
              <span className="text-muted-foreground/60">·</span>
              <span className="text-primary font-semibold flex items-center gap-1">
                <PortalIcon name="verified" className="text-[14px]" />
                Immutable SEC Rule 17a-4 WORM Record
              </span>
            </div>
            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                type="button"
                disabled={clampedAuditPage <= 1}
                onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-semibold transition-colors disabled:opacity-50"
              >
                Previous
              </button>
              {Array.from({ length: totalAuditPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => setAuditPage(page)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    page === clampedAuditPage
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                  }`}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                disabled={clampedAuditPage >= totalAuditPages}
                onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                className="px-2.5 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface text-[11px] font-semibold transition-colors disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <section className="p-4 px-6 rounded-2xl bg-surface-container text-xs flex flex-col md:flex-row md:items-center justify-between gap-4 font-mono shadow-[0_2px_12px_rgba(46,50,48,0.03)]">
          <div className="flex items-center gap-2 text-on-surface">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="font-bold tracking-tight text-[11px]">FINANCIAL REPORTING ENGINE VALIDATED</span>
            <span className="text-muted-foreground/60">·</span>
            <span className="text-primary font-semibold text-[11px]">ZERO LEDGER VARIANCE</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <span className="text-on-surface-variant font-medium">Merkle Root:</span>
              <code className="px-2 py-0.5 rounded bg-surface-container-highest text-on-surface font-semibold tracking-tighter">
                0x8f2d91a4c019d8820f41ab910c84192bfe8812c7d9a103
              </code>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-on-surface-variant font-medium">Node:</span>
              <span className="text-on-surface font-semibold">LDN-01A (Institutional Core)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-on-surface-variant font-medium">Ingestion Latency:</span>
              <span className="text-primary font-bold">0.42 ms</span>
            </div>
          </div>
        </section>
      </div>

      {inspectedGeneration && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1a2e22]/55 backdrop-blur-sm"
          onClick={() => setSelectedGenerationId(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-primary">
                  SEC RULE 17A-4 GENERATION PROOF
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface mt-0.5">
                  {inspectedGeneration.reportName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGenerationId(null)}
                className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-muted-foreground hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Timestamp (UTC):</span>
                <span className="text-on-surface font-semibold">{inspectedGeneration.timestamp}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Generated By:</span>
                <span className="text-on-surface font-semibold">{inspectedGeneration.generatedBy}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Format / Runtime:</span>
                <span className="text-on-surface font-semibold">
                  {inspectedGeneration.format} · {inspectedGeneration.duration}
                </span>
              </div>
              <div className="pt-2 border-t border-border/20">
                <div className="text-[10px] text-muted-foreground uppercase mb-1">WORM SHA-256 Merkle Signature</div>
                <div className="p-2 rounded bg-surface-container text-[11px] break-all text-primary font-semibold">
                  {inspectedGeneration.merkleHash}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(inspectedGeneration.merkleHash);
                  } catch {
                    // ignore clipboard fallback
                  }
                  toast({ title: "Hash Copied", description: "WORM cryptographic signature copied to clipboard." });
                }}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface inline-flex items-center gap-1.5"
              >
                <PortalIcon name="content_copy" className="text-[15px]" />
                Copy Signature
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadStructuredArtifact(
                    inspectedGeneration.reportName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                    inspectedGeneration.format,
                    {
                      title: inspectedGeneration.reportName,
                      category: inspectedGeneration.category,
                      generatedBy: inspectedGeneration.generatedBy,
                      timestamp: inspectedGeneration.timestamp,
                      merkleHash: inspectedGeneration.merkleHash,
                    },
                  );
                  setSelectedGenerationId(null);
                }}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5"
              >
                <PortalIcon name="download" className="text-[15px]" />
                Download {inspectedGeneration.format}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1a2e22]/60 backdrop-blur-sm transition-all duration-300"
          id="alert-modal-backdrop"
          onClick={() => setDeleteTargetId(null)}
        >
          <div
            aria-describedby="dialog-desc"
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="w-full max-w-[560px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(26,46,34,0.35)] overflow-hidden transform transition-all duration-200"
            id="alert-dialog"
            role="alertdialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-error via-error-container to-error" />
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-error-container/80 flex items-center justify-center shrink-0">
                  <PortalIcon name="delete_forever" className="text-error text-2xl font-bold" fill />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-error-container text-error text-[10px] font-label font-bold uppercase tracking-wider">
                      Irreversible Action
                    </span>
                    <span className="text-[11px] font-mono text-on-surface-variant">Node Auth: CRO-LEVEL</span>
                  </div>
                  <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight mt-1" id="dialog-title">
                    Delete Financial Report Definition?
                  </h2>
                  <p className="text-xs text-on-surface-variant font-body leading-relaxed mt-1" id="dialog-desc">
                    This action will permanently delete the report configuration and deactivate all automated schedule routines across institutional nodes.
                  </p>
                </div>
              </div>
              <div className="bg-surface-container-low rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-semibold">
                      Report Specification
                    </div>
                    <div className="text-sm font-headline font-bold text-on-surface mt-0.5">{deleteTarget.title}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-secondary-container text-on-secondary-container text-[11px] font-semibold tracking-wide shrink-0">
                    {deleteTarget.badgeLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="bg-surface-container-lowest/80 p-2.5 rounded-lg">
                    <div className="text-[10px] font-label uppercase text-on-surface-variant font-semibold">
                      Report Identifier
                    </div>
                    <div className="text-xs font-mono font-bold text-on-surface mt-0.5 flex items-center gap-1.5">
                      <PortalIcon name="fingerprint" className="text-sm text-primary" />
                      {deleteTarget.code}
                    </div>
                  </div>
                  <div className="bg-surface-container-lowest/80 p-2.5 rounded-lg">
                    <div className="text-[10px] font-label uppercase text-on-surface-variant font-semibold">
                      Active Cadence
                    </div>
                    <div className="text-xs font-mono font-bold text-on-surface mt-0.5 flex items-center gap-1.5">
                      <PortalIcon name="event_repeat" className="text-sm text-tertiary" />
                      {deleteTarget.nextRun}
                    </div>
                  </div>
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="font-label font-semibold text-on-surface-variant">
                      Active Automated Recipients ({deleteTarget.recipients.length})
                    </span>
                    <span className="font-mono text-[10px] text-tertiary font-bold">
                      Dispatches Suspended Immediately
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {deleteTarget.recipients.map((rec) => (
                      <span
                        key={rec.id}
                        className="px-2 py-1 rounded-md bg-surface-container text-xs text-on-surface flex items-center gap-1"
                      >
                        <PortalIcon name="person" className="text-xs text-primary" />
                        {rec.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 text-[11px] text-on-surface-variant">
                  <span className="flex items-center gap-1.5 font-medium">
                    <PortalIcon name="history_edu" className="text-sm text-primary" />
                    Historical Runs Logged
                  </span>
                  <span className="font-mono font-bold text-on-surface">
                    {deleteTarget.historicalRuns} Executed Runs in Immutable Vault
                  </span>
                </div>
              </div>
              <div className="bg-tertiary-fixed/30 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-on-tertiary-fixed font-bold text-xs">
                  <PortalIcon name="gavel" className="text-base text-tertiary" />
                  <span>Regulatory Compliance Notice (SEC Rule 17a-4)</span>
                </div>
                <p className="text-[11px] text-on-tertiary-container leading-relaxed">
                  Deleting this definition will immediately cancel upcoming automated cron jobs. In compliance with SEC Rule 17a-4 and FINRA audit regulations, all{" "}
                  <strong>{deleteTarget.historicalRuns} historical generated PDF/XLSX artifacts</strong> and cryptographic WORM signatures remain permanently archived.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-label font-bold text-on-surface flex items-center gap-1" htmlFor="audit-justification">
                    Audit Reason for Deletion
                    <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-on-surface-variant font-semibold">
                    Required for WORM Ledger
                  </span>
                </div>
                <textarea
                  className="w-full bg-surface-container-low rounded-xl p-3 text-xs text-on-surface font-body leading-relaxed focus:outline-none focus:ring-2 focus:ring-error transition-all shadow-inner"
                  id="audit-justification"
                  placeholder="Document executive reason, regulatory ticket, or board approval..."
                  rows={2}
                  value={auditJustification}
                  onChange={(e) => setAuditJustification(e.target.value)}
                />
              </div>
              <div className="bg-surface-container-low/60 rounded-xl p-3 flex items-start gap-3">
                <input
                  checked={confirmPurge}
                  onChange={(e) => setConfirmPurge(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-error accent-error cursor-pointer focus:ring-error"
                  id="confirm-purge-checkbox"
                  type="checkbox"
                />
                <label className="text-xs text-on-surface font-medium leading-snug cursor-pointer select-none" htmlFor="confirm-purge-checkbox">
                  I understand that this report configuration will be permanently purged and all scheduled automatic distributions will cease immediately.
                </label>
              </div>
            </div>
            <div className="bg-surface-container-low px-6 py-4 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                  id="btn-cancel"
                  type="button"
                  onClick={() => setDeleteTargetId(null)}
                >
                  Cancel
                </button>
                <button
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container text-muted-foreground text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                  id="btn-archive"
                  title="Move definition to inactive archive state instead of permanent purge"
                  type="button"
                  onClick={() => handleConfirmDelete("archive")}
                >
                  <PortalIcon name="archive" className="text-sm" />
                  Archive Instead
                </button>
              </div>
              <button
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-error hover:opacity-90 active:scale-[0.99] text-destructive-foreground text-xs font-bold transition-all shadow-[0_4px_14px_rgba(184,50,48,0.35)] flex items-center justify-center gap-2"
                id="btn-delete-report"
                type="button"
                onClick={() => handleConfirmDelete("delete")}
              >
                <PortalIcon name="delete" className="text-base" />
                <span>Permanently Delete Report ({deleteTarget.code})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {wizardOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-[#1a2e22]/35 backdrop-blur-sm" onClick={() => setWizardOpen(false)} />
          <aside className="fixed top-16 end-0 bottom-0 w-full lg:w-[74vw] max-w-[1400px] bg-surface-container-lowest z-50 shadow-2xl flex flex-col justify-between overflow-hidden">
            <div className="bg-surface-container-low px-8 py-5 flex flex-col gap-4 shadow-sm relative">
              <div className="flex items-start justify-between">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-tertiary bg-tertiary-fixed/60 px-2.5 py-1 rounded-full">
                      FINANCIAL REPORT COMPOSER // GAAP ASC 205 &amp; IFRS COMPLIANT
                    </span>
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-mono font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                      SEC RULE 17A-4 VERIFIED
                    </div>
                  </div>
                  <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight">
                    {editingReportId ? "Edit Financial Report Definition" : "Create Financial Report Definition"}
                  </h2>
                  <p className="text-xs text-on-surface-variant font-body">
                    Configure multi-entity parameters, automated recurring schedules, and export delivery channels.
                  </p>
                </div>
                <button
                  className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-all duration-200"
                  title="Close Panel"
                  type="button"
                  onClick={() => setWizardOpen(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="pt-2">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      { num: 1, title: "Report Type & Meta" },
                      { num: 2, title: "Ledger Scope & Filters" },
                      { num: 3, title: "Cadence & Schedule" },
                      { num: 4, title: "Delivery & Recipients" },
                    ] as const
                  ).map((step) => {
                    const isCurrent = activeStep === step.num;
                    const isDone = step.num < activeStep;
                    return (
                      <button
                        key={step.num}
                        type="button"
                        onClick={() => setActiveStep(step.num)}
                        className={`flex items-center gap-2.5 p-2 rounded-lg text-left transition-all ${
                          isCurrent
                            ? "bg-primary-container/25 shadow-sm"
                            : isDone
                              ? "bg-surface-container-lowest shadow-sm"
                              : "bg-surface-container/60 opacity-85 hover:opacity-100"
                        }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            isCurrent || isDone
                              ? "bg-primary text-primary-foreground"
                              : "bg-surface-container-highest text-on-surface-variant"
                          }`}
                        >
                          {isDone ? <PortalIcon name="check" className="text-[15px]" /> : step.num}
                        </div>
                        <div className="flex flex-col leading-tight min-w-0">
                          <span
                            className={`text-[10px] font-mono uppercase font-bold ${
                              isCurrent ? "text-primary" : "text-on-surface-variant"
                            }`}
                          >
                            {isCurrent ? "Active Configuration" : `Step 0${step.num}`}
                          </span>
                          <span className="text-xs font-semibold text-on-surface truncate">{step.title}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
              <div className="w-full lg:w-[60%] overflow-y-auto px-8 py-6 space-y-7 bg-surface">
                <section className={`space-y-4 rounded-xl ${activeStep === 1 ? "ring-1 ring-primary/30 p-3 -m-3" : ""}`}>
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-secondary-container text-on-secondary-container font-mono text-[11px] font-bold flex items-center justify-center">
                        1
                      </span>
                      <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                        Report Classification &amp; Identity
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-on-surface-variant">Statutory Standard Taxonomy</span>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-on-surface block">Report Type Archetype</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {ARCHETYPES.map((arch) => {
                        const selected = formArchetype === arch.label;
                        return (
                          <button
                            key={arch.label}
                            type="button"
                            onClick={() => setFormArchetype(arch.label)}
                            className={`py-2.5 px-3 rounded-xl text-xs text-center flex items-center justify-center gap-1.5 transition ${
                              arch.span === 2 ? "col-span-2" : ""
                            } ${
                              selected
                                ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                                : "bg-surface-container hover:bg-surface-container-high text-on-surface font-medium"
                            }`}
                          >
                            <PortalIcon name={arch.icon} className="text-[16px]" />
                            <span>{arch.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 sm:col-span-8 space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface block">Report Title Definition</label>
                      <input
                        className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary shadow-sm"
                        type="text"
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                      />
                    </div>
                    <div className="col-span-12 sm:col-span-4 space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface block">Category Tier</label>
                      <select
                        className="w-full bg-surface-container-low px-3 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                        value={formTier}
                        onChange={(e) => setFormTier(e.target.value)}
                      >
                        <option>Standard / Statutory</option>
                        <option>Custom Analytical</option>
                        <option>Compliance &amp; Vault</option>
                        <option>Management Internal</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-on-surface">Business Description &amp; Audit Memo</label>
                      <span className="text-[11px] text-on-surface-variant font-mono">SEC Attestation Notes</span>
                    </div>
                    <textarea
                      className="w-full bg-surface-container-low p-3 rounded-xl text-xs text-on-surface leading-relaxed focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary shadow-sm resize-none"
                      rows={2}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                    />
                  </div>
                </section>

                <div className="h-px bg-border/30 my-2" />

                <section className={`space-y-4 rounded-xl ${activeStep === 2 ? "ring-1 ring-primary/30 p-3 -m-3" : ""}`}>
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-secondary-container text-on-secondary-container font-mono text-[11px] font-bold flex items-center justify-center">
                        2
                      </span>
                      <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                        Parameters &amp; Comparison Controls
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-primary font-semibold">Ledger Isolation: Strict</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface flex items-center gap-1.5">
                        <PortalIcon name="calendar_month" className="text-[15px] text-on-surface-variant" />
                        Accounting Period
                      </label>
                      <select
                        className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-medium text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        value={formPeriod}
                        onChange={(e) => setFormPeriod(e.target.value)}
                      >
                        <option>Quarter-to-Date (Q2 2025: Apr 01 – Jun 30)</option>
                        <option>Month-to-Date (May 01 – May 18)</option>
                        <option>Trailing 12 Months (Jun 2024 – May 2025)</option>
                        <option>Fiscal Year 2025 YTD</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface flex items-center gap-1.5">
                        <PortalIcon name="corporate_fare" className="text-[15px] text-on-surface-variant" />
                        Legal Entity / Ledger Rollup
                      </label>
                      <div className="relative">
                        <select
                          className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm appearance-none"
                          value={formEntityRollup}
                          onChange={(e) => setFormEntityRollup(e.target.value)}
                        >
                          <option>TerraDesk Global Holdings Ltd (Consolidated 6 Sub-Ledgers)</option>
                          <option>TerraDesk Prime Execution LLC (NY4)</option>
                          <option>TerraDesk UK Institutional Ltd (LD4)</option>
                          <option>TerraDesk APAC Clearing Pte Ltd (SG1)</option>
                        </select>
                        <PortalIcon name="expand_more" className="text-[18px] text-on-surface-variant absolute end-3 top-2.5 pointer-events-none" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container-low space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          checked={formComparePrior}
                          onChange={(e) => setFormComparePrior(e.target.checked)}
                          className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                          id="compareToggle"
                          type="checkbox"
                        />
                        <label className="text-xs font-bold text-on-surface cursor-pointer select-none" htmlFor="compareToggle">
                          Compare with Prior Period
                        </label>
                      </div>
                      <span className="text-[11px] font-mono text-tertiary font-semibold">
                        {formComparePrior ? "Variance Delta Active" : "Single Period Only"}
                      </span>
                    </div>
                    {formComparePrior && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 ps-7">
                        <div className="space-y-1">
                          <span className="text-[11px] text-on-surface-variant font-medium">Comparison Mode</span>
                          <select
                            className="w-full bg-surface-container px-3 py-2 rounded-lg text-xs text-on-surface focus:outline-none shadow-sm"
                            value={formComparisonMode}
                            onChange={(e) => setFormComparisonMode(e.target.value)}
                          >
                            <option>Preceding Quarter (Q1 2025)</option>
                            <option>Same Quarter Prior Year (Q2 2024)</option>
                            <option>Trailing 12 Months (TTM)</option>
                            <option>Custom Baseline Snapshot</option>
                          </select>
                        </div>
                        <label className="flex items-center justify-between p-2 rounded-lg bg-surface-container self-end cursor-pointer">
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-on-surface">Highlight Variance</span>
                            <span className="text-[10px] text-on-surface-variant font-mono">Flag threshold &gt; 5.0%</span>
                          </div>
                          <div className="relative inline-flex items-center">
                            <input
                              checked={formHighlightVariance}
                              onChange={(e) => setFormHighlightVariance(e.target.checked)}
                              className="sr-only peer"
                              type="checkbox"
                            />
                            <div className="w-8 h-4 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-on-primary after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-primary" />
                          </div>
                        </label>
                      </div>
                    )}
                  </div>
                </section>

                <div className="h-px bg-border/30 my-2" />

                <section className={`space-y-4 rounded-xl ${activeStep === 3 ? "ring-1 ring-primary/30 p-3 -m-3" : ""}`}>
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-secondary-container text-on-secondary-container font-mono text-[11px] font-bold flex items-center justify-center">
                        3
                      </span>
                      <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                        Schedule &amp; Dispatch Cadence
                      </h3>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-on-surface">Automated Recurrence</span>
                      <div className="relative inline-flex items-center">
                        <input
                          checked={formAutomatedRecurrence}
                          onChange={(e) => setFormAutomatedRecurrence(e.target.checked)}
                          className="sr-only peer"
                          type="checkbox"
                        />
                        <div className="w-8 h-4 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-on-primary after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-primary" />
                      </div>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface">Execution Frequency</label>
                      <div className="relative">
                        <select
                          disabled={!formAutomatedRecurrence}
                          className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm appearance-none disabled:opacity-50"
                          value={formFrequency}
                          onChange={(e) => setFormFrequency(e.target.value)}
                        >
                          <option>Quarter-End Automated Cron (Last Day @ 23:59 UTC)</option>
                          <option>Month-End Close (Calendar T+1)</option>
                          <option>Weekly Saturday Early Audit (04:00 UTC)</option>
                          <option>Daily EOD Snapshot (21:00 UTC)</option>
                        </select>
                        <PortalIcon name="schedule" className="text-[18px] text-on-surface-variant absolute end-3 top-2.5 pointer-events-none" />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-on-surface">Output Formats Generated</label>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {(
                          [
                            { id: "PDF", label: "PDF Statutory Packet" },
                            { id: "XLSX", label: "Excel XLSX" },
                            { id: "CSV", label: "CSV Raw Ingest" },
                          ] as const
                        ).map((fmt) => (
                          <label
                            key={fmt.id}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface cursor-pointer hover:bg-surface-container"
                          >
                            <input
                              checked={formFormats.includes(fmt.id)}
                              onChange={() => handleToggleFormat(fmt.id)}
                              className="accent-primary rounded"
                              type="checkbox"
                            />
                            <span>{fmt.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <div className="h-px bg-border/30 my-2" />

                <section className={`space-y-4 rounded-xl ${activeStep === 4 ? "ring-1 ring-primary/30 p-3 -m-3" : ""}`}>
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-secondary-container text-on-secondary-container font-mono text-[11px] font-bold flex items-center justify-center">
                        4
                      </span>
                      <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                        Access, Visibility &amp; Recipients
                      </h3>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <span className="text-xs font-semibold text-on-surface">Make Default Entity View</span>
                      <div className="relative inline-flex items-center">
                        <input
                          checked={formMakeDefaultView}
                          onChange={(e) => setFormMakeDefaultView(e.target.checked)}
                          className="sr-only peer"
                          id="defaultViewToggle"
                          type="checkbox"
                        />
                        <div className="w-8 h-4 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-on-primary after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-primary" />
                      </div>
                    </label>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-on-surface block">Authorized Dispatch Stakeholders</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {formRecipients.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center gap-2 ps-2 pe-2.5 py-1.5 rounded-full bg-surface-container-low shadow-sm"
                        >
                          <div
                            className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ${
                              rec.tone === "tertiary"
                                ? "bg-tertiary text-on-tertiary"
                                : rec.tone === "tsc"
                                  ? "bg-muted-foreground text-on-secondary"
                                  : "bg-primary text-primary-foreground"
                            }`}
                          >
                            {rec.initials}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-on-surface">{rec.name}</span>
                            <span className="text-[9px] text-on-surface-variant font-mono">{rec.role}</span>
                          </div>
                          <button
                            type="button"
                            title={`Remove ${rec.name}`}
                            onClick={() => setFormRecipients((prev) => prev.filter((item) => item.id !== rec.id))}
                            className="p-0.5 rounded-full text-on-surface-variant hover:text-error"
                          >
                            <PortalIcon name="close" className="text-[14px]" />
                          </button>
                        </div>
                      ))}
                      <button
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary transition"
                        type="button"
                        onClick={() => setAddingRecipient((v) => !v)}
                      >
                        <PortalIcon name="person_add" className="text-[15px]" />
                        <span>Add Recipient</span>
                      </button>
                    </div>
                    {addingRecipient && (
                      <div className="mt-2 p-3 rounded-xl bg-surface-container-low flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Full name (e.g. Elena Rostova)"
                          value={newRecipientName}
                          onChange={(e) => setNewRecipientName(e.target.value)}
                          className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-surface text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <input
                          type="text"
                          placeholder="Role / Desk (e.g. External Auditor)"
                          value={newRecipientRole}
                          onChange={(e) => setNewRecipientRole(e.target.value)}
                          className="flex-1 min-w-[150px] px-3 py-1.5 rounded-lg bg-surface text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <button
                          type="button"
                          onClick={handleAddRecipient}
                          className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                        >
                          Confirm
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              <div className="w-full lg:w-[40%] bg-surface-container-high/40 p-6 flex flex-col justify-between overflow-y-auto">
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-surface-container-lowest px-4 py-2.5 rounded-xl shadow-sm">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                      <span className="text-[11px] font-mono font-bold text-on-surface uppercase tracking-wider">
                        LIVE OUTPUT PREVIEW
                      </span>
                      <span className="text-[10px] font-mono text-on-surface-variant bg-surface-container px-2 py-0.5 rounded">
                        {Math.round(previewZoom * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        className="p-1 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                        title="Zoom In"
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.min(1.15, Number((z + 0.08).toFixed(2))))}
                      >
                        <PortalIcon name="zoom_in" className="text-[17px]" />
                      </button>
                      <button
                        className="p-1 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                        title="Zoom Out"
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.max(0.84, Number((z - 0.08).toFixed(2))))}
                      >
                        <PortalIcon name="zoom_out" className="text-[17px]" />
                      </button>
                      <button
                        className="p-1.5 rounded text-primary hover:bg-primary/10 flex items-center gap-1 text-[11px] font-semibold"
                        title="Refresh Live Preview"
                        type="button"
                        onClick={() => {
                          setPreviewRefreshedAt(`Synced ${new Date().toISOString().slice(11, 16)} UTC`);
                          toast({ title: "Preview Refreshed", description: `Sub-ledger values re-synced for ${formArchetype}.` });
                        }}
                      >
                        <PortalIcon name="sync" className="text-[16px]" />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>
                  <div
                    className="relative bg-surface-container-lowest rounded-xl p-7 shadow-lg min-h-[540px] flex flex-col justify-between overflow-hidden select-none origin-top transition-transform"
                    style={{ transform: `scale(${previewZoom})` }}
                  >
                    <div className="space-y-6 relative z-0">
                      <div className="flex items-start justify-between pb-4 border-b border-border/30">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded bg-primary flex items-center justify-center text-primary-foreground">
                              <PortalIcon name="account_balance" className="text-[14px]" />
                            </div>
                            <span className="font-headline font-bold text-sm tracking-tight text-on-surface">
                              {formEntityRollup.split("(")[0].trim()}
                            </span>
                          </div>
                          <p className="text-[9px] font-mono text-on-surface-variant">
                            SEC CIK: #0001928472 // LEI: 549300TERRADESK94
                          </p>
                          <p className="text-[9px] font-mono text-on-surface-variant">{formArchetype}</p>
                        </div>
                        <div className="text-end space-y-0.5">
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-tertiary bg-tertiary-fixed/40 px-2 py-0.5 rounded">
                            {formTier}
                          </span>
                          <div className="text-[10px] font-semibold text-on-surface">{previewRefreshedAt}</div>
                          <div className="text-[9px] font-mono text-on-surface-variant">
                            Formats: {formFormats.join(" + ")}
                          </div>
                        </div>
                      </div>
                      <div className="text-center py-1">
                        <h4 className="font-headline font-bold text-sm text-on-surface tracking-wide uppercase">
                          {formTitle || formArchetype}
                        </h4>
                        <span className="text-[10px] font-mono text-on-surface-variant">
                          {formPeriod}
                          {formComparePrior ? ` · vs ${formComparisonMode}` : ""}
                        </span>
                      </div>
                      <div className="space-y-4 text-xs font-mono">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-primary border-b border-primary/20 pb-1">
                            <span className="tracking-wider uppercase">ASSETS (CURRENT &amp; CUSTODY)</span>
                            <div className="flex gap-8">
                              <span className="w-24 text-end">Current</span>
                              {formComparePrior && <span className="w-24 text-end text-on-surface-variant">Prior</span>}
                            </div>
                          </div>
                          <div className="flex items-center justify-between py-0.5 text-on-surface text-[11px]">
                            <span className="font-body text-xs">Cash and Cash Equivalents</span>
                            <div className="flex gap-8 font-mono">
                              <span className="w-24 text-end font-semibold">$42,918,450.00</span>
                              {formComparePrior && (
                                <span className="w-24 text-end text-on-surface-variant">$38,204,100.00</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between py-0.5 text-on-surface text-[11px]">
                            <span className="font-body text-xs">Prime Clearing Deposits</span>
                            <div className="flex gap-8 font-mono">
                              <span className="w-24 text-end font-semibold">$68,500,000.00</span>
                              {formComparePrior && (
                                <span className="w-24 text-end text-on-surface-variant">$62,100,000.00</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-border/50 text-[11px] font-bold text-on-surface">
                            <span className="font-body uppercase">Total Current Assets</span>
                            <div className="flex gap-8 font-mono text-primary">
                              <span className="w-24 text-end font-bold">$123,868,650.00</span>
                              {formComparePrior && (
                                <span className="w-24 text-end text-on-surface-variant font-medium">$112,194,100.00</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="space-y-1.5 pt-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-primary border-b border-primary/20 pb-1">
                            <span className="tracking-wider uppercase">LIABILITIES &amp; OWNER&apos;S EQUITY</span>
                            <div className="flex gap-8">
                              <span className="w-24 text-end">Current</span>
                              {formComparePrior && <span className="w-24 text-end text-on-surface-variant">Prior</span>}
                            </div>
                          </div>
                          <div className="flex items-center justify-between py-0.5 text-on-surface text-[11px]">
                            <span className="font-body text-xs">Trader Payout Obligations</span>
                            <div className="flex gap-8 font-mono">
                              <span className="w-24 text-end font-semibold">$24,180,500.00</span>
                              {formComparePrior && (
                                <span className="w-24 text-end text-on-surface-variant">$21,450,000.00</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t-2 border-b-2 border-primary/40 text-[11px] font-bold text-on-surface">
                            <span className="font-body uppercase">Total Liabilities &amp; Equity</span>
                            <div className="flex gap-8 font-mono text-primary">
                              <span className="w-24 text-end font-bold">$123,868,650.00</span>
                              {formComparePrior && (
                                <span className="w-24 text-end text-on-surface-variant font-medium">$112,194,100.00</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="pt-6 border-t border-border/30 flex items-center justify-between text-[9px] font-mono text-on-surface-variant mt-4">
                      <span>TerraDesk Core v4.18 // GAAP Engine</span>
                      <span>Recipients: {formRecipients.length}</span>
                      <span>Page 1 of 3</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-surface-container-low text-xs text-on-surface-variant">
                    <PortalIcon name="info" className="text-[16px] text-tertiary" />
                    <span>Real-time values computed dynamically using live sub-ledger sync.</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-low px-8 py-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_-2px_10px_rgba(46,50,48,0.04)] z-20">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                <div className="flex items-center gap-1.5 text-xs text-on-surface font-medium">
                  <PortalIcon name="lock" className="text-[16px] text-primary" />
                  <span>SEC Rule 17a-4 Compliance: Output cryptographically sealed upon generation.</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="px-5 py-2.5 rounded-xl bg-transparent hover:bg-surface-container text-on-surface-variant hover:text-on-surface text-xs font-semibold transition-colors duration-150"
                  type="button"
                  onClick={() => setWizardOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-tertiary font-bold text-xs transition-colors duration-150 shadow-sm flex items-center gap-1.5"
                  type="button"
                  onClick={() => handleSaveWizard("draft")}
                >
                  <PortalIcon name="bookmark_border" className="text-[16px]" />
                  <span>Save as Inactive Draft</span>
                </button>
                <button
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-[#3d694a] text-primary-foreground font-bold text-xs shadow-md hover:shadow-lg transition-all duration-200 flex items-center gap-2"
                  type="button"
                  onClick={() => handleSaveWizard("generate")}
                >
                  <span>Save &amp; Generate Now</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
