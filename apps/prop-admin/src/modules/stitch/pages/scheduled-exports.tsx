"use client";

import * as React from "react";
import { MsIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type CadenceFrequency = "Hourly" | "Daily" | "Weekly" | "Monthly";
type ScheduleStatus = "Active" | "Paused" | "Delivery Error";

interface ExportSchedule {
  id: string;
  code: string;
  name: string;
  sourceModule: string;
  sourceIcon: string;
  frequency: CadenceFrequency;
  cadenceLabel: string;
  dispatchTime: string;
  nextRun: string;
  nextRunEta: string;
  recipientsCount: number;
  recipientEmails: string[];
  formats: string[];
  formatLabel: string;
  status: ScheduleStatus;
  enabled: boolean;
  lastDeliveryTime: string;
  lastDeliveryStatus: string;
  lastDeliveryFailed: boolean;
  dateRange: string;
  currency: string;
  segments: string[];
  aes256: boolean;
  sha256: boolean;
  additionalGroups: string;
  emailSubject: string;
  emailBody: string;
  privateOnly?: boolean;
}

interface DeliveryLog {
  id: string;
  timestampUtc: string;
  scheduleId: string;
  scheduleName: string;
  formatSize: string;
  formatExt: "CSV" | "PDF" | "XLSX" | "JSON";
  recipientsSummary: string;
  statusText: string;
  failed: boolean;
  transport: string;
  errorDetail?: string;
  logLines: string[];
}

const INITIAL_SCHEDULES: ExportSchedule[] = [
  {
    id: "exp-1049",
    code: "#EXP-1049",
    name: "Executive Daily P&L & Exposure Brief",
    sourceModule: "Analytics Overview",
    sourceIcon: "insights",
    frequency: "Daily",
    cadenceLabel: "Daily (06:00 UTC)",
    dispatchTime: "06:00 UTC (London Market Open)",
    nextRun: "Today 06:00 UTC",
    nextRunEta: "in 4h 18m",
    recipientsCount: 8,
    recipientEmails: [
      "marcus.vance@terra.internal",
      "elena.althaus@terra.internal",
      "david.sterling@terra.internal",
      "sophie.dubois@terra.internal",
    ],
    formats: ["PDF", "CSV"],
    formatLabel: "PDF + CSV",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "Yesterday 06:00 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Last 24 Hours (Rolling UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)"],
    aes256: true,
    sha256: true,
    additionalGroups: "auditors@terra-capital.internal, risk-desk@terra-capital.internal",
    emailSubject: "[AUTOMATED] Terra Desk — Executive Daily P&L & Exposure Brief ({{DATE}})",
    emailBody:
      "Attached is the daily automated executive brief covering realized desk P&L, VaR thresholds, and prime broker connector utilization for the previous UTC cycle.",
  },
  {
    id: "exp-1052",
    code: "#EXP-1052",
    name: "High-Risk Trader Leverage & Breach Watch",
    sourceModule: "Trader Analytics",
    sourceIcon: "shield",
    frequency: "Hourly",
    cadenceLabel: "Hourly (:00 mins)",
    dispatchTime: ":00 Hourly UTC",
    nextRun: "15:00 UTC",
    nextRunEta: "in 18m",
    recipientsCount: 14,
    recipientEmails: ["risk-engine@terra.internal", "compliance-desk@terra.internal"],
    formats: ["CSV"],
    formatLabel: "CSV",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "14:00 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Last 24 Hours (Rolling UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)", "Challenge Phase 2"],
    aes256: true,
    sha256: true,
    additionalGroups: "risk-desk@terra-capital.internal",
    emailSubject: "[SURVEILLANCE] High-Risk Leverage Watch ({{DATE}})",
    emailBody: "Hourly sweep of accounts exceeding 1:85 effective leverage and >4.2% DD.",
  },
  {
    id: "exp-1055",
    code: "#EXP-1055",
    name: "Weekly Payout Settlement & Gateway Rail Audit",
    sourceModule: "Payouts Dashboard",
    sourceIcon: "payments",
    frequency: "Weekly",
    cadenceLabel: "Weekly (Mon 08:00 UTC)",
    dispatchTime: "Mon 08:00 UTC",
    nextRun: "Mon May 19, 08:00 UTC",
    nextRunEta: "in 5 days",
    recipientsCount: 5,
    recipientEmails: ["elena.althaus@terra.internal", "treasury@terra.internal"],
    formats: ["XLSX"],
    formatLabel: "XLSX",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "May 12, 08:00 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Last 7 Days (Trailing)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)"],
    aes256: true,
    sha256: true,
    additionalGroups: "finance@terra-capital.internal",
    emailSubject: "[TREASURY] Weekly Payout Rail Settlement Audit",
    emailBody: "Reconciled USDT, SEPA, and Rise settlement disbursements.",
  },
  {
    id: "exp-1061",
    code: "#EXP-1061",
    name: "Institutional Challenge Conversion & Churn Cohort",
    sourceModule: "Performance Analytics",
    sourceIcon: "analytics",
    frequency: "Monthly",
    cadenceLabel: "Monthly (1st, 00:00 UTC)",
    dispatchTime: "1st of Month 00:00 UTC",
    nextRun: "Jun 1, 00:00 UTC",
    nextRunEta: "in 18 days",
    recipientsCount: 9,
    recipientEmails: ["david.sterling@terra.internal", "growth@terra.internal"],
    formats: ["PDF", "XLSX"],
    formatLabel: "PDF + XLSX",
    status: "Delivery Error",
    enabled: true,
    lastDeliveryTime: "May 1, 00:02 UTC",
    lastDeliveryStatus: "Failed (SMTP 550)",
    lastDeliveryFailed: true,
    dateRange: "Last Closed Month",
    currency: "USD ($) — United States Dollar",
    segments: ["Challenge Phase 2", "Institutional Sub-accounts"],
    aes256: true,
    sha256: true,
    additionalGroups: "exec@terra-capital.internal",
    emailSubject: "[COHORT] Institutional Challenge Conversion Monthly Report",
    emailBody: "Monthly cohort progression and re-purchase churn scorecard.",
  },
  {
    id: "exp-1070",
    code: "#EXP-1070",
    name: "Weekend Crypto & Off-Hours Position Blotter",
    sourceModule: "Positions Blotter",
    sourceIcon: "receipt_long",
    frequency: "Weekly",
    cadenceLabel: "Weekly (Fri 21:00 UTC)",
    dispatchTime: "Fri 21:00 UTC",
    nextRun: "Fri May 23, 21:00 UTC",
    nextRunEta: "in 9 days",
    recipientsCount: 1,
    recipientEmails: ["marcus.vance@terra.internal"],
    formats: ["CSV"],
    formatLabel: "CSV",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "May 16, 21:00 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Last 24 Hours (Rolling UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)"],
    aes256: true,
    sha256: true,
    additionalGroups: "",
    emailSubject: "[PRIVATE] Weekend Crypto Netting Snapshot",
    emailBody: "Synthetic crypto carry exposure before Friday bridge close.",
    privateOnly: true,
  },
  {
    id: "exp-1077",
    code: "#EXP-1077",
    name: "Tier-1 Liquidity & Bridge Slippage Log",
    sourceModule: "Bridge Sync Log",
    sourceIcon: "hub",
    frequency: "Daily",
    cadenceLabel: "Daily (23:59 UTC)",
    dispatchTime: "23:59 UTC",
    nextRun: "Suspended",
    nextRunEta: "Awaiting queue drain",
    recipientsCount: 4,
    recipientEmails: ["sarah.jenkins@terra.internal", "lp-ops@terra.internal"],
    formats: ["CSV", "JSON"],
    formatLabel: "CSV + JSON",
    status: "Paused",
    enabled: false,
    lastDeliveryTime: "May 14, 23:59 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Previous Calendar Day (00:00 - 23:59 UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Institutional Sub-accounts"],
    aes256: true,
    sha256: true,
    additionalGroups: "ny4-ops@terra-capital.internal",
    emailSubject: "[LP BRIDGE] Equinix NY4/LD4 Execution Slippage Log",
    emailBody: "Daily tick latency and quote rejection diagnostics.",
  },
  {
    id: "exp-1084",
    code: "#EXP-1084",
    name: "Unprofitable Region & Sanction Geo-Surveillance",
    sourceModule: "Risk Analytics",
    sourceIcon: "gavel",
    frequency: "Weekly",
    cadenceLabel: "Weekly (Sun 12:00 UTC)",
    dispatchTime: "Sun 12:00 UTC",
    nextRun: "Sun May 25, 12:00 UTC",
    nextRunEta: "in 11 days",
    recipientsCount: 11,
    recipientEmails: ["compliance-desk@terra.internal", "marcus.vance@terra.internal"],
    formats: ["PDF"],
    formatLabel: "PDF",
    status: "Delivery Error",
    enabled: true,
    lastDeliveryTime: "May 18, 12:15 UTC",
    lastDeliveryStatus: "Failed (Timeout)",
    lastDeliveryFailed: true,
    dateRange: "Last 7 Days (Trailing)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)", "Challenge Phase 2"],
    aes256: true,
    sha256: true,
    additionalGroups: "sanctions@terra-capital.internal",
    emailSubject: "[COMPLIANCE] Weekly OFAC & Proxy IP Geo-Surveillance",
    emailBody: "Weekly sanction perimeter audit and proxy subnet alerts.",
  },
  {
    id: "exp-1091",
    code: "#EXP-1091",
    name: "Top 50 Earners Bonus & Retention Scorecard",
    sourceModule: "Trader Analytics",
    sourceIcon: "insights",
    frequency: "Monthly",
    cadenceLabel: "Monthly (15th, 09:00 UTC)",
    dispatchTime: "15th 09:00 UTC",
    nextRun: "Jun 15, 09:00 UTC",
    nextRunEta: "in 32 days",
    recipientsCount: 3,
    recipientEmails: ["sophie.dubois@terra.internal"],
    formats: ["XLSX"],
    formatLabel: "XLSX",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "May 15, 09:30 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Current Month to Date (MTD)",
    currency: "USD ($) — United States Dollar",
    segments: ["Funded & Scaling Accounts (Tier 1 & 2)"],
    aes256: true,
    sha256: true,
    additionalGroups: "",
    emailSubject: "[RETENTION] Top 50 Earners Sharpe & Consistency Leaderboard",
    emailBody: "Monthly high-consistency funded trader ranking.",
  },
  {
    id: "exp-1098",
    code: "#EXP-1098",
    name: "SEC 17a-4 Immutable Compliance Ledger Mirror",
    sourceModule: "Compliance Audit Logs",
    sourceIcon: "gavel",
    frequency: "Daily",
    cadenceLabel: "Daily (00:05 UTC)",
    dispatchTime: "00:05 UTC",
    nextRun: "Tomorrow 00:05 UTC",
    nextRunEta: "in 9h 42m",
    recipientsCount: 6,
    recipientEmails: ["compliance-desk@terra.internal", "worm-archive@terra.internal"],
    formats: ["CSV", "JSON"],
    formatLabel: "CSV + JSON",
    status: "Active",
    enabled: true,
    lastDeliveryTime: "Today 00:05 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Previous Calendar Day (00:00 - 23:59 UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Institutional Sub-accounts"],
    aes256: true,
    sha256: true,
    additionalGroups: "sec-worm@terra-capital.internal",
    emailSubject: "[WORM VAULT] Daily FINRA 4511 Audit Mirror",
    emailBody: "Signed immutable audit log digest for LDN-01A S3 vault.",
  },
  {
    id: "exp-1103",
    code: "#EXP-1103",
    name: "Daily Affiliate & IB Commission Accrual",
    sourceModule: "Payouts Dashboard",
    sourceIcon: "payments",
    frequency: "Daily",
    cadenceLabel: "Daily (04:00 UTC)",
    dispatchTime: "04:00 UTC",
    nextRun: "Suspended",
    nextRunEta: "Manual hold",
    recipientsCount: 4,
    recipientEmails: ["partners@terra.internal"],
    formats: ["CSV"],
    formatLabel: "CSV",
    status: "Paused",
    enabled: false,
    lastDeliveryTime: "May 10, 04:00 UTC",
    lastDeliveryStatus: "Delivered",
    lastDeliveryFailed: false,
    dateRange: "Previous Calendar Day (00:00 - 23:59 UTC)",
    currency: "USD ($) — United States Dollar",
    segments: ["Challenge Phase 2"],
    aes256: true,
    sha256: false,
    additionalGroups: "",
    emailSubject: "[IB DESK] Affiliate Commission Accrual Ledger",
    emailBody: "Daily affiliate attribution & CPA reconciliation export.",
  },
];

const INITIAL_DELIVERIES: DeliveryLog[] = [
  {
    id: "del-501",
    timestampUtc: "14:00:12 UTC",
    scheduleId: "exp-1052",
    scheduleName: "High-Risk Trader Leverage & Breach Watch",
    formatSize: "CSV (142 KB)",
    formatExt: "CSV",
    recipientsSummary: "14 recipients",
    statusText: "Delivered 200 OK",
    failed: false,
    transport: "AWS SES (us-east-1) · 280ms",
    logLines: [
      "[14:00:01 UTC] Cron job #exp-1052 triggered on schedule",
      "[14:00:09 UTC] Compiled 142 KB AES-256 encrypted CSV payload",
      "[14:00:12 UTC] AWS SES relay accepted 14 recipients (200 OK in 280ms)",
    ],
  },
  {
    id: "del-502",
    timestampUtc: "13:00:08 UTC",
    scheduleId: "exp-1052",
    scheduleName: "High-Risk Trader Leverage & Breach Watch",
    formatSize: "CSV (138 KB)",
    formatExt: "CSV",
    recipientsSummary: "14 recipients",
    statusText: "Delivered 200 OK",
    failed: false,
    transport: "AWS SES (us-east-1) · 265ms",
    logLines: [
      "[13:00:01 UTC] Cron job #exp-1052 triggered on schedule",
      "[13:00:08 UTC] Delivered 138 KB payload via AWS SES (200 OK)",
    ],
  },
  {
    id: "del-503",
    timestampUtc: "06:00:15 UTC",
    scheduleId: "exp-1049",
    scheduleName: "Executive Daily P&L & Exposure Brief",
    formatSize: "PDF (2.4 MB)",
    formatExt: "PDF",
    recipientsSummary: "8 recipients",
    statusText: "Delivered 200 OK",
    failed: false,
    transport: "SendGrid Relay · 1.1s",
    logLines: [
      "[06:00:02 UTC] Rendered branded PDF executive report (842 ledger rows)",
      "[06:00:14 UTC] Attached detached SHA-256 integrity signature",
      "[06:00:15 UTC] SendGrid relay completed batch dispatch (8/8 verified)",
    ],
  },
  {
    id: "del-504",
    timestampUtc: "Yesterday 18:45 UTC",
    scheduleId: "exp-1070",
    scheduleName: "Weekend Crypto & Off-Hours Position Blotter",
    formatSize: "CSV (840 KB)",
    formatExt: "CSV",
    recipientsSummary: "1 recipient (Private)",
    statusText: "Delivered 200 OK",
    failed: false,
    transport: "SendGrid Relay · 410ms",
    logLines: [
      "[18:45:00 UTC] Compiled private CSV blotter for Marcus Vance",
      "[18:45:01 UTC] Delivered 200 OK (410ms)",
    ],
  },
  {
    id: "del-505",
    timestampUtc: "Yesterday 12:15 UTC",
    scheduleId: "exp-1084",
    scheduleName: "Unprofitable Region & Sanction Geo-Surveillance",
    formatSize: "PDF (4.8 MB)",
    formatExt: "PDF",
    recipientsSummary: "11 recipients",
    statusText: "S3 Storage Timeout",
    failed: true,
    transport: "S3 / SES Relay · Failed (504)",
    errorDetail:
      "Upstream S3 multipart upload timed out after 30,000ms on eu-west-2 WORM bucket while sealing 4.8 MB PDF.",
    logLines: [
      "[12:15:00 UTC] Cron job #exp-1084 started PDF rendering",
      "[12:15:18 UTC] Render finished (4.8 MB), initiating WORM archival write",
      "[12:15:48 UTC] ERROR 504: S3 PutObject timeout to s3://terra-export-audit-ldn01a/",
    ],
  },
  {
    id: "del-506",
    timestampUtc: "May 1, 00:02 UTC",
    scheduleId: "exp-1061",
    scheduleName: "Institutional Challenge Conversion & Churn Cohort",
    formatSize: "PDF + XLSX (3.2 MB)",
    formatExt: "XLSX",
    recipientsSummary: "9 recipients",
    statusText: "SMTP 550 Mailbox Unavailable",
    failed: true,
    transport: "SendGrid Relay · Failed (550)",
    errorDetail:
      "SMTP 550 5.1.1 Permanent Failure for legacy alias churn-digest@terra.internal; batch halted before partial send.",
    logLines: [
      "[00:00:04 UTC] Compiled PDF + XLSX cohort summary",
      "[00:02:11 UTC] ERROR SMTP 550: Mailbox unavailable (churn-digest@terra.internal)",
    ],
  },
  {
    id: "del-507",
    timestampUtc: "Yesterday 09:30 UTC",
    scheduleId: "exp-1091",
    scheduleName: "Top 50 Earners Bonus & Retention Scorecard",
    formatSize: "XLSX (620 KB)",
    formatExt: "XLSX",
    recipientsSummary: "3 recipients",
    statusText: "Delivered 200 OK",
    failed: false,
    transport: "AWS SES · 520ms",
    logLines: [
      "[09:30:02 UTC] Generated multi-tab XLSX leaderboard",
      "[09:30:03 UTC] Delivered via AWS SES in 520ms",
    ],
  },
];

const SEGMENT_CHOICES = [
  "Funded & Scaling Accounts (Tier 1 & 2)",
  "Challenge Phase 2",
  "Institutional Sub-accounts",
];

function triggerArtifactDownload(filename: string, content: string, mimeType = "text/plain") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ScheduledExportsStitchPage() {
  const { navigate } = usePlatform();

  const [schedules, setSchedules] = React.useState<ExportSchedule[]>(INITIAL_SCHEDULES);
  const [deliveries, setDeliveries] = React.useState<DeliveryLog[]>(INITIAL_DELIVERIES);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = React.useState("");
  const [freqFilter, setFreqFilter] = React.useState("All Frequencies");
  const [formatFilter, setFormatFilter] = React.useState("All Formats");
  const [statusFilter, setStatusFilter] = React.useState("All Statuses");
  const [bulkMenuOpen, setBulkMenuOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const pageSize = 5;

  // Delivery history filter
  const [historyFilter, setHistoryFilter] = React.useState<"25" | "failed" | "all">("25");

  // Overlays: so0 = Configure/New Schedule Drawer; so1 = Manual Dispatch AlertDialog
  const [so0, setSo0] = React.useState(false);
  const [editingScheduleId, setEditingScheduleId] = React.useState<string | null>(null);

  const [so1, setSo1] = React.useState(false);
  const [dispatchScheduleId, setDispatchScheduleId] = React.useState<string>("exp-1049");
  const [sendCopyToSelf, setSendCopyToSelf] = React.useState(true);
  const [suppressTeamDownload, setSuppressTeamDownload] = React.useState(false);

  // Auxiliary modals
  const [diagnosticsOpen, setDiagnosticsOpen] = React.useState(false);
  const [logModalDelivery, setLogModalDelivery] = React.useState<DeliveryLog | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ExportSchedule | null>(null);

  // Schedule drawer controlled state (so0)
  const [draftName, setDraftName] = React.useState("Executive Daily P&L & Exposure Brief");
  const [draftSource, setDraftSource] = React.useState("Analytics Overview");
  const [draftDateRange, setDraftDateRange] = React.useState("Last 24 Hours (Rolling UTC)");
  const [draftCurrency, setDraftCurrency] = React.useState("USD ($) — United States Dollar");
  const [draftSegments, setDraftSegments] = React.useState<string[]>([
    "Funded & Scaling Accounts (Tier 1 & 2)",
  ]);
  const [draftFormats, setDraftFormats] = React.useState<string[]>(["PDF", "CSV"]);
  const [draftAes256, setDraftAes256] = React.useState(true);
  const [draftSha256, setDraftSha256] = React.useState(true);
  const [draftFrequency, setDraftFrequency] = React.useState<CadenceFrequency>("Daily");
  const [draftDispatchTime, setDraftDispatchTime] = React.useState(
    "06:00 UTC (London Market Open)"
  );
  const [draftRecipients, setDraftRecipients] = React.useState<string[]>([
    "marcus.vance@terra.internal",
    "elena.althaus@terra.internal",
    "david.sterling@terra.internal",
    "sophie.dubois@terra.internal",
  ]);
  const [addingRecipient, setAddingRecipient] = React.useState(false);
  const [newRecipientEmail, setNewRecipientEmail] = React.useState("");
  const [draftAdditionalGroups, setDraftAdditionalGroups] = React.useState(
    "auditors@terra-capital.internal, risk-desk@terra-capital.internal"
  );
  const [draftSubject, setDraftSubject] = React.useState(
    "[AUTOMATED] Terra Desk — Executive Daily P&L & Exposure Brief ({{DATE}})"
  );
  const [draftBody, setDraftBody] = React.useState(
    "Attached is the daily automated executive brief covering realized desk P&L, VaR thresholds, and prime broker connector utilization for the previous UTC cycle."
  );
  const [draftEnabled, setDraftEnabled] = React.useState(true);

  useEscapeKey(
    so0 || so1 || diagnosticsOpen || Boolean(logModalDelivery) || Boolean(deleteTarget),
    () => {
      if (so0) setSo0(false);
      else if (so1) setSo1(false);
      else if (diagnosticsOpen) setDiagnosticsOpen(false);
      else if (logModalDelivery) setLogModalDelivery(null);
      else if (deleteTarget) setDeleteTarget(null);
    }
  );

  // Derived metrics
  const activeCount = React.useMemo(
    () => schedules.filter((s) => s.enabled && s.status !== "Paused").length,
    [schedules]
  );
  const pausedCount = React.useMemo(
    () => schedules.filter((s) => !s.enabled || s.status === "Paused").length,
    [schedules]
  );
  const failedDeliveries = React.useMemo(
    () => deliveries.filter((d) => d.failed),
    [deliveries]
  );

  const filteredSchedules = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedules.filter((s) => {
      if (freqFilter !== "All Frequencies" && s.frequency !== freqFilter) return false;
      if (formatFilter !== "All Formats" && !s.formats.includes(formatFilter)) return false;
      if (statusFilter !== "All Statuses") {
        if (statusFilter === "Active" && s.status !== "Active") return false;
        if (statusFilter === "Paused" && s.status !== "Paused") return false;
        if (statusFilter === "Failed" && s.status !== "Delivery Error") return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.sourceModule.toLowerCase().includes(q) ||
        s.recipientEmails.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [schedules, searchQuery, freqFilter, formatFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSchedules.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedSchedules = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredSchedules.slice(start, start + pageSize);
  }, [filteredSchedules, safePage]);

  React.useEffect(() => {
    setPage(1);
  }, [searchQuery, freqFilter, formatFilter, statusFilter]);

  const visibleDeliveries = React.useMemo(() => {
    if (historyFilter === "failed") return deliveries.filter((d) => d.failed);
    return deliveries;
  }, [deliveries, historyFilter]);

  const dispatchSchedule = React.useMemo(
    () => schedules.find((s) => s.id === dispatchScheduleId) ?? schedules[0],
    [schedules, dispatchScheduleId]
  );

  const openNewScheduleDrawer = () => {
    setEditingScheduleId(null);
    setDraftName("Daily APAC Risk Summary & Drawdowns");
    setDraftSource("Analytics Overview");
    setDraftDateRange("Last 24 Hours (Rolling UTC)");
    setDraftCurrency("USD ($) — United States Dollar");
    setDraftSegments(["Funded & Scaling Accounts (Tier 1 & 2)"]);
    setDraftFormats(["PDF", "CSV"]);
    setDraftAes256(true);
    setDraftSha256(true);
    setDraftFrequency("Daily");
    setDraftDispatchTime("06:00 UTC (London Market Open)");
    setDraftRecipients(["marcus.vance@terra.internal", "risk-engine@terra.internal"]);
    setDraftAdditionalGroups("risk-desk@terra-capital.internal");
    setDraftSubject("[AUTOMATED] Terra Desk — Daily APAC Risk Summary ({{DATE}})");
    setDraftBody(
      "Automated institutionally encrypted snapshot covering APAC desk drawdown utilization and LP margin alerts."
    );
    setDraftEnabled(true);
    setAddingRecipient(false);
    setSo0(true);
  };

  const openEditScheduleDrawer = (sched: ExportSchedule) => {
    setEditingScheduleId(sched.id);
    setDraftName(sched.name);
    setDraftSource(sched.sourceModule);
    setDraftDateRange(sched.dateRange);
    setDraftCurrency(sched.currency);
    setDraftSegments(sched.segments);
    setDraftFormats(sched.formats);
    setDraftAes256(sched.aes256);
    setDraftSha256(sched.sha256);
    setDraftFrequency(sched.frequency);
    setDraftDispatchTime(sched.dispatchTime);
    setDraftRecipients(sched.recipientEmails);
    setDraftAdditionalGroups(sched.additionalGroups);
    setDraftSubject(sched.emailSubject);
    setDraftBody(sched.emailBody);
    setDraftEnabled(sched.enabled);
    setAddingRecipient(false);
    setSo0(true);
  };

  const openManualDispatch = (schedId?: string) => {
    if (schedId) setDispatchScheduleId(schedId);
    else if (schedules[0]) setDispatchScheduleId(schedules[0].id);
    setSendCopyToSelf(true);
    setSuppressTeamDownload(false);
    setSo1(true);
  };

  const toggleScheduleActive = (sched: ExportSchedule) => {
    const nextEnabled = !sched.enabled;
    setSchedules((prev) =>
      prev.map((item) =>
        item.id === sched.id
          ? {
              ...item,
              enabled: nextEnabled,
              status: nextEnabled ? "Active" : "Paused",
              nextRun: nextEnabled ? "Today 06:00 UTC" : "Suspended",
              nextRunEta: nextEnabled ? "scheduled" : "Manual hold",
            }
          : item
      )
    );
    recordAudit({
      action: nextEnabled ? "resume_export_schedule" : "pause_export_schedule",
      entity: "ExportSchedule",
      entityId: sched.id,
      summary: `${nextEnabled ? "Resumed" : "Paused"} schedule ${sched.code} (${sched.name})`,
      module: "analytics",
    });
    toast({
      title: nextEnabled ? "Schedule Activated" : "Schedule Paused",
      description: `${sched.code} (${sched.name}) is now ${nextEnabled ? "active" : "paused"}.`,
      variant: "default",
    });
  };

  const executeDispatch = (
    sched: ExportSchedule,
    opts?: { directDownloadOnly?: boolean; notifySelf?: boolean; testMode?: boolean }
  ) => {
    const now = new Date();
    const utcTime = `${String(now.getUTCHours()).padStart(2, "0")}:${String(
      now.getUTCMinutes()
    ).padStart(2, "0")}:${String(now.getUTCSeconds()).padStart(2, "0")} UTC`;
    const primaryFormat = (sched.formats[0] ?? "CSV") as DeliveryLog["formatExt"];

    if (opts?.directDownloadOnly) {
      triggerArtifactDownload(
        `${sched.code.replace("#", "").toLowerCase()}-snapshot.csv`,
        `schedule_code,name,source,generated_utc\n${sched.code},"${sched.name}","${sched.sourceModule}","${utcTime}"\n`,
        "text/csv"
      );
    }

    const newLog: DeliveryLog = {
      id: `del-${Date.now()}`,
      timestampUtc: utcTime,
      scheduleId: sched.id,
      scheduleName: sched.name,
      formatSize: `${primaryFormat} (418 KB)`,
      formatExt: primaryFormat,
      recipientsSummary: opts?.directDownloadOnly
        ? "Direct browser download (suppressed)"
        : `${sched.recipientsCount} recipients${opts?.notifySelf ? " + self" : ""}`,
      statusText: opts?.testMode ? "Test Delivered 200 OK" : "Delivered 200 OK",
      failed: false,
      transport: opts?.directDownloadOnly
        ? "Local Browser Blob · 18ms"
        : "AWS SES (us-east-1) · 240ms",
      logLines: [
        `[${utcTime}] Manual dispatch executed for ${sched.code}`,
        `[${utcTime}] Payload encoded (${sched.formats.join(" + ")}, AES-256: ${sched.aes256})`,
        `[${utcTime}] ${
          opts?.directDownloadOnly
            ? "Team broadcast suppressed; downloaded locally"
            : `Delivered 200 OK to ${sched.recipientsCount} recipients`
        }`,
      ],
    };

    setDeliveries((prev) => [newLog, ...prev]);
    setSchedules((prev) =>
      prev.map((item) =>
        item.id === sched.id
          ? {
              ...item,
              status: item.enabled ? "Active" : "Paused",
              lastDeliveryTime: `Today ${utcTime}`,
              lastDeliveryStatus: "Delivered",
              lastDeliveryFailed: false,
            }
          : item
      )
    );

    recordAudit({
      action: opts?.testMode ? "test_export_dispatch" : "manual_export_dispatch",
      entity: "ExportSchedule",
      entityId: sched.id,
      summary: `Executed immediate dispatch for ${sched.code} (${sched.name})`,
      module: "analytics",
    });

    toast({
      title: opts?.directDownloadOnly ? "Direct Snapshot Downloaded" : "Export Dispatched",
      description: `${sched.code} (${sched.name}) completed (${newLog.statusText}).`,
      variant: "success",
    });
  };

  const handleSaveSchedule = (mode: "activate" | "draft" | "test") => {
    const cleanName = draftName.trim() || "Custom Scheduled Export";
    const enabled = mode === "draft" ? false : draftEnabled;
    const formats = draftFormats.length > 0 ? draftFormats : ["CSV"];
    const targetId = editingScheduleId ?? `exp-${Date.now()}`;
    const existing = schedules.find((s) => s.id === editingScheduleId);
    const code = existing?.code ?? `#EXP-${Math.floor(1100 + Math.random() * 800)}`;

    const saved: ExportSchedule = {
      id: targetId,
      code,
      name: cleanName,
      sourceModule: draftSource,
      sourceIcon: existing?.sourceIcon ?? "insights",
      frequency: draftFrequency,
      cadenceLabel: `${draftFrequency} (${draftDispatchTime.split(" ")[0]})`,
      dispatchTime: draftDispatchTime,
      nextRun: enabled ? `Next ${draftFrequency} (${draftDispatchTime.split(" ")[0]})` : "Suspended",
      nextRunEta: enabled ? "scheduled" : "Draft / Paused",
      recipientsCount: Math.max(1, draftRecipients.length),
      recipientEmails: draftRecipients,
      formats,
      formatLabel: formats.join(" + "),
      status: enabled ? "Active" : "Paused",
      enabled,
      lastDeliveryTime: existing?.lastDeliveryTime ?? "Pending first run",
      lastDeliveryStatus: existing?.lastDeliveryStatus ?? "Ready",
      lastDeliveryFailed: false,
      dateRange: draftDateRange,
      currency: draftCurrency,
      segments: draftSegments,
      aes256: draftAes256,
      sha256: draftSha256,
      additionalGroups: draftAdditionalGroups,
      emailSubject: draftSubject,
      emailBody: draftBody,
    };

    if (editingScheduleId) {
      setSchedules((prev) => prev.map((s) => (s.id === editingScheduleId ? saved : s)));
    } else {
      setSchedules((prev) => [saved, ...prev]);
    }

    if (mode === "test") {
      executeDispatch(saved, { testMode: true, notifySelf: true });
    } else {
      recordAudit({
        action: editingScheduleId ? "update_export_schedule" : "create_export_schedule",
        entity: "ExportSchedule",
        entityId: targetId,
        summary: `${mode === "draft" ? "Saved draft" : "Saved & activated"} schedule ${code} (${cleanName})`,
        module: "analytics",
      });
      toast({
        title: mode === "draft" ? "Schedule Saved as Draft" : "Schedule Saved & Activated",
        description: `${code} configured (${formats.join(" + ")} • ${draftFrequency}).`,
        variant: "success",
      });
    }
    setSo0(false);
    setEditingScheduleId(null);
  };

  const handleRetryAllFailed = () => {
    const failedIds = new Set(failedDeliveries.map((d) => d.scheduleId));
    const now = new Date();
    const utcTime = `${String(now.getUTCHours()).padStart(2, "0")}:${String(
      now.getUTCMinutes()
    ).padStart(2, "0")}:${String(now.getUTCSeconds()).padStart(2, "0")} UTC`;

    setDeliveries((prev) =>
      prev.map((d) =>
        d.failed
          ? {
              ...d,
              failed: false,
              statusText: "Delivered 200 OK (Retry)",
              transport: "AWS SES Fallback · 310ms",
              timestampUtc: utcTime,
              logLines: [...d.logLines, `[${utcTime}] Retry succeeded via SES fallback`],
            }
          : d
      )
    );
    setSchedules((prev) =>
      prev.map((s) =>
        failedIds.has(s.id) || s.status === "Delivery Error"
          ? {
              ...s,
              status: s.enabled ? "Active" : "Paused",
              lastDeliveryTime: `Today ${utcTime}`,
              lastDeliveryStatus: "Delivered",
              lastDeliveryFailed: false,
            }
          : s
      )
    );

    recordAudit({
      action: "retry_failed_export_deliveries",
      entity: "DeliveryLog",
      summary: `Retried ${failedDeliveries.length} failed export deliveries via fallback relay`,
      module: "analytics",
    });

    toast({
      title: "Failed Deliveries Resolved",
      description: `Re-dispatched ${failedDeliveries.length} exports via standby relay (200 OK).`,
      variant: "success",
    });
  };

  const handleRetrySingleDelivery = (del: DeliveryLog) => {
    const now = new Date();
    const utcTime = `${String(now.getUTCHours()).padStart(2, "0")}:${String(
      now.getUTCMinutes()
    ).padStart(2, "0")}:${String(now.getUTCSeconds()).padStart(2, "0")} UTC`;

    setDeliveries((prev) =>
      prev.map((item) =>
        item.id === del.id
          ? {
              ...item,
              failed: false,
              statusText: "Delivered 200 OK (Retry)",
              transport: "AWS SES Fallback · 295ms",
              timestampUtc: utcTime,
              logLines: [...item.logLines, `[${utcTime}] Manual single retry succeeded`],
            }
          : item
      )
    );
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === del.scheduleId
          ? {
              ...s,
              status: s.enabled ? "Active" : "Paused",
              lastDeliveryTime: `Today ${utcTime}`,
              lastDeliveryStatus: "Delivered",
              lastDeliveryFailed: false,
            }
          : s
      )
    );
    recordAudit({
      action: "retry_single_delivery",
      entity: "DeliveryLog",
      entityId: del.id,
      summary: `Retried delivery for ${del.scheduleName}`,
      module: "analytics",
    });
    toast({
      title: "Delivery Succeeded",
      description: `${del.scheduleName} transmitted cleanly (200 OK).`,
      variant: "success",
    });
  };

  const handleDownloadDeliveryResult = (del: DeliveryLog) => {
    const ext = del.formatExt.toLowerCase();
    const content =
      ext === "json"
        ? JSON.stringify(
            {
              scheduleId: del.scheduleId,
              scheduleName: del.scheduleName,
              timestampUtc: del.timestampUtc,
              status: del.statusText,
              wormSha256: "verified",
            },
            null,
            2
          )
        : `timestamp_utc,schedule_name,format_size,recipients,status,transport\n"${del.timestampUtc}","${del.scheduleName}","${del.formatSize}","${del.recipientsSummary}","${del.statusText}","${del.transport}"\n`;

    triggerArtifactDownload(
      `${del.scheduleId}-${del.id}.${ext === "pdf" || ext === "xlsx" ? "csv" : ext}`,
      content,
      ext === "json" ? "application/json" : "text/csv"
    );
    recordAudit({
      action: "download_delivery_artifact",
      entity: "DeliveryLog",
      entityId: del.id,
      summary: `Downloaded delivery artifact for ${del.scheduleName} (${del.formatSize})`,
      module: "analytics",
    });
    toast({
      title: "Artifact Downloaded",
      description: `${del.scheduleName} (${del.formatSize}) saved locally.`,
      variant: "success",
    });
  };

  const handleExportAuditLog = () => {
    exportToCsv(
      visibleDeliveries,
      [
        { header: "Delivery ID", accessor: (d) => d.id },
        { header: "Timestamp (UTC)", accessor: (d) => d.timestampUtc },
        { header: "Schedule Name", accessor: (d) => d.scheduleName },
        { header: "Format & Size", accessor: (d) => d.formatSize },
        { header: "Recipients", accessor: (d) => d.recipientsSummary },
        { header: "Delivery Status", accessor: (d) => d.statusText },
        { header: "Transport", accessor: (d) => d.transport },
      ],
      "scheduled-exports-delivery-audit"
    );
    recordAudit({
      action: "export_delivery_audit_csv",
      entity: "DeliveryLog",
      summary: `Exported ${visibleDeliveries.length} delivery audit rows to CSV`,
      module: "analytics",
    });
    toast({
      title: "Audit Log Exported",
      description: `Downloaded ${visibleDeliveries.length} WORM delivery records.`,
      variant: "success",
    });
  };

  const handleBulkAction = (action: "enable" | "pause" | "export") => {
    setBulkMenuOpen(false);
    const matchingIds = new Set(filteredSchedules.map((s) => s.id));
    if (action === "export") {
      exportToCsv(
        filteredSchedules,
        [
          { header: "Code", accessor: (s) => s.code },
          { header: "Name", accessor: (s) => s.name },
          { header: "Source", accessor: (s) => s.sourceModule },
          { header: "Cadence", accessor: (s) => s.cadenceLabel },
          { header: "Formats", accessor: (s) => s.formatLabel },
          { header: "Status", accessor: (s) => s.status },
          { header: "Last Delivery", accessor: (s) => s.lastDeliveryTime },
        ],
        "export-schedules-catalog"
      );
      recordAudit({
        action: "export_schedules_csv",
        entity: "ExportSchedule",
        summary: `Exported ${filteredSchedules.length} configured export schedules`,
        module: "analytics",
      });
      toast({
        title: "Schedules Exported",
        description: `Downloaded ${filteredSchedules.length} matching schedules as CSV.`,
        variant: "success",
      });
      return;
    }

    const enable = action === "enable";
    setSchedules((prev) =>
      prev.map((s) =>
        matchingIds.has(s.id)
          ? {
              ...s,
              enabled: enable,
              status: enable ? "Active" : "Paused",
              nextRun: enable ? "Today 06:00 UTC" : "Suspended",
              nextRunEta: enable ? "scheduled" : "Manual hold",
            }
          : s
      )
    );
    recordAudit({
      action: enable ? "bulk_enable_schedules" : "bulk_pause_schedules",
      entity: "ExportSchedule",
      summary: `${enable ? "Enabled" : "Paused"} ${filteredSchedules.length} filtered export schedules`,
      module: "analytics",
    });
    toast({
      title: enable ? "Bulk Schedules Activated" : "Bulk Schedules Paused",
      description: `Updated ${filteredSchedules.length} matching schedules.`,
      variant: "default",
    });
  };

  const toggleDraftFormat = (fmt: string) => {
    setDraftFormats((prev) =>
      prev.includes(fmt) ? prev.filter((item) => item !== fmt) : [...prev, fmt]
    );
  };

  const toggleDraftSegment = (seg: string) => {
    setDraftSegments((prev) =>
      prev.includes(seg) ? prev.filter((item) => item !== seg) : [...prev, seg]
    );
  };

  const addDraftRecipient = () => {
    const email = newRecipientEmail.trim();
    if (!email.includes("@")) return;
    if (!draftRecipients.includes(email)) {
      setDraftRecipients((prev) => [...prev, email]);
    }
    setNewRecipientEmail("");
    setAddingRecipient(false);
  };

  const rangeStart = filteredSchedules.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(filteredSchedules.length, safePage * pageSize);

  return (
    <>
      <div className="flex flex-col w-full space-y-6">
        {/* Top Breadcrumbs + Daemon Telemetry */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 px-1 py-1">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-tsc uppercase font-label">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors cursor-pointer uppercase"
            >
              Operations Core
            </button>
            <span className="text-tsc/40">/</span>
            <button
              type="button"
              onClick={() => navigate("reports")}
              className="hover:text-primary transition-colors cursor-pointer uppercase"
            >
              Surveillance &amp; Intelligence
            </button>
            <span className="text-tsc/40">/</span>
            <span className="text-on-surface font-bold tracking-widest text-[11px] bg-surface-container-high px-2 py-0.5 rounded">
              Scheduled Exports &amp; Automation
            </span>
          </div>
          <div className="flex items-center flex-wrap gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed font-semibold shadow-sm">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span>Cron Daemon: RUNNING</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-medium shadow-sm">
              <MsIcon name="database" className="text-[15px] text-tertiary" />
              <span>
                Redis Queue: <strong className="font-mono text-on-surface font-semibold">0.8ms</strong>
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-medium shadow-sm">
              <MsIcon name="update" className="text-[15px] text-tsc" />
              <span>
                Next Batch: <span className="font-mono font-semibold text-primary">06:00 UTC</span>
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-semibold shadow-sm">
              <MsIcon name="lock_clock" className="text-[15px] text-primary" />
              <span>SMTP Transport: TLS OK (SendGrid/AWS SES)</span>
            </div>
          </div>
        </div>

        {/* Header Card */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container-low p-6 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)]">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-on-primary shadow-sm flex-shrink-0">
              <MsIcon name="schedule_send" className="text-[26px]" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">
                  Scheduled Exports
                </h1>
                <span className="text-[11px] font-semibold tracking-wide uppercase px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed">
                  Production Daemon v3.4
                </span>
              </div>
              <p className="text-sm text-tsc font-body max-w-2xl leading-relaxed">
                Configure and automate periodic institutional data exports, recurring email digests, and compliance snapshots across your trading infrastructure.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <button
              type="button"
              onClick={() => openManualDispatch()}
              className="px-3.5 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold tracking-wide transition-all inline-flex items-center gap-2 shadow-sm"
            >
              <MsIcon name="bolt" className="text-[17px]" />
              <span>Instant Trigger</span>
            </button>
            <button
              type="button"
              onClick={openNewScheduleDrawer}
              className="px-4 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary hover:text-on-primary-container font-semibold text-sm transition-all inline-flex items-center gap-2 shadow-sm hover:shadow"
            >
              <MsIcon name="add" className="text-[20px]" />
              <span>New Schedule</span>
            </button>
          </div>
        </div>

        {/* 4 Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface-container-low p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-tsc">
                Active Schedules
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-fixed text-on-primary-fixed">
                +2 this month
              </span>
            </div>
            <div>
              <div className="font-headline font-bold text-3xl text-on-surface tracking-tight">
                {activeCount} Active
              </div>
              <p className="text-xs text-tsc mt-1">
                {activeCount} recurring export crons enabled across desks
              </p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-primary h-full rounded-full transition-all"
                style={{
                  width: `${schedules.length ? Math.round((activeCount / schedules.length) * 100) : 0}%`,
                }}
              ></div>
            </div>
          </div>

          <div className="bg-surface-container-low p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-tsc">
                Paused Schedules
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-secondary-fixed text-on-secondary-fixed">
                Manual hold
              </span>
            </div>
            <div>
              <div className="font-headline font-bold text-3xl text-on-surface tracking-tight">
                {pausedCount} Paused
              </div>
              <p className="text-xs text-tsc mt-1">
                Scheduled runs currently suppressed by CRO
              </p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-tsc h-full rounded-full transition-all"
                style={{
                  width: `${schedules.length ? Math.round((pausedCount / schedules.length) * 100) : 0}%`,
                }}
              ></div>
            </div>
          </div>

          <div className="bg-surface-container-low p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-error">
                Failed Deliveries
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-error-container text-on-error-container">
                Last 7 days
              </span>
            </div>
            <div>
              <div
                className={`font-headline font-bold text-3xl tracking-tight ${
                  failedDeliveries.length > 0 ? "text-error" : "text-primary"
                }`}
              >
                {failedDeliveries.length}{" "}
                {failedDeliveries.length === 1 ? "Failure" : "Failures"}
              </div>
              <p className="text-xs text-tsc mt-1">
                {failedDeliveries.length > 0
                  ? "SMTP bounce & timeout alerts requiring attention"
                  : "All scheduled dispatches delivered cleanly"}
              </p>
            </div>
            <div className="w-full bg-error-container h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-error h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, failedDeliveries.length * 10)}%` }}
              ></div>
            </div>
          </div>

          <div className="bg-surface-container-low p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-tsc">
                Next Scheduled Run
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed">
                Upcoming
              </span>
            </div>
            <div>
              <div className="font-headline font-bold text-xl text-on-surface tracking-tight leading-snug">
                06:00 UTC{" "}
                <span className="text-xs font-body text-primary font-semibold">(in 4h 18m)</span>
              </div>
              <p className="text-xs text-tsc mt-1 truncate">
                Executive Daily P&amp;L &amp; Exposure Brief
              </p>
            </div>
            <div className="flex items-center justify-between text-[11px] text-tsc pt-1">
              <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                <MsIcon name="attach_file" className="text-[13px] text-primary" />
                PDF + CSV
              </span>
              <span className="font-mono">8 recipients</span>
            </div>
          </div>
        </div>

        {/* Critical Delivery Failure Banner */}
        {failedDeliveries.length > 0 && (
          <div className="bg-error-container/40 p-4 rounded-xl shadow-[0_4px_20px_rgba(184,50,48,0.08)] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-error flex items-center justify-center text-on-error flex-shrink-0 shadow-sm mt-0.5">
                <MsIcon name="warning" className="text-[20px]" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-on-error-container tracking-tight">
                    {failedDeliveries.length} Export{" "}
                    {failedDeliveries.length === 1 ? "Delivery" : "Deliveries"} Failed in the Last
                    24 Hours — Action Required
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-error text-on-error">
                    Critical Alert
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Failed dispatches:{" "}
                  {failedDeliveries.map((f, idx) => (
                    <React.Fragment key={f.id}>
                      {idx > 0 && " & "}
                      <strong className="text-on-surface">{f.scheduleName}</strong> ({f.statusText})
                    </React.Fragment>
                  ))}
                  .
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 flex-shrink-0 self-end md:self-auto">
              <button
                type="button"
                onClick={() => setDiagnosticsOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface hover:bg-surface-container text-xs font-semibold shadow-sm transition-all inline-flex items-center gap-1.5"
              >
                <MsIcon name="bug_report" className="text-[16px] text-tsc" />
                <span>View Error Diagnostics</span>
              </button>
              <button
                type="button"
                onClick={handleRetryAllFailed}
                className="px-3.5 py-1.5 rounded-lg bg-error hover:opacity-95 text-on-error text-xs font-bold shadow-sm transition-all inline-flex items-center gap-1.5"
              >
                <MsIcon name="bolt" className="text-[16px]" />
                <span>Retry All Failed ({failedDeliveries.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Filter & Bulk Action Toolbar */}
        <div className="bg-surface-container-low p-4 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <MsIcon
                name="search"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-tsc"
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container text-xs text-on-surface placeholder:text-tsc focus:outline-none focus:bg-surface-container-lowest transition-all"
                id="scheduleSearch"
                placeholder="Search schedules by name, recipient, or report..."
                type="text"
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              <select
                value={freqFilter}
                onChange={(e) => setFreqFilter(e.target.value)}
                aria-label="Filter schedules by frequency"
                className="px-3 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="All Frequencies">All Frequencies</option>
                <option value="Hourly">Hourly</option>
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
              </select>
              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value)}
                aria-label="Filter schedules by format"
                className="px-3 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="All Formats">All Formats</option>
                <option value="CSV">CSV</option>
                <option value="PDF">PDF</option>
                <option value="XLSX">XLSX</option>
                <option value="JSON">JSON</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter schedules by status"
                className="px-3 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="All Statuses">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Paused">Paused</option>
                <option value="Failed">Failed</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0 relative">
            <span className="text-xs text-tsc font-medium">
              Showing{" "}
              <strong className="text-on-surface font-bold">{filteredSchedules.length}</strong>{" "}
              configured schedules
            </span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setBulkMenuOpen((prev) => !prev)}
                className="px-3 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 shadow-sm transition-all"
              >
                <MsIcon name="tune" className="text-[16px]" />
                <span>Bulk Actions</span>
                <MsIcon name="expand_more" className="text-[14px]" />
              </button>
              {bulkMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-surface-container-lowest shadow-xl border border-surface-container p-1.5 z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => handleBulkAction("enable")}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-container font-semibold text-on-surface flex items-center gap-2"
                  >
                    <MsIcon name="play_arrow" className="text-[16px] text-primary" />
                    Enable All Matching
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction("pause")}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-container font-semibold text-on-surface flex items-center gap-2"
                  >
                    <MsIcon name="pause" className="text-[16px] text-tsc" />
                    Pause All Matching
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAction("export")}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-container font-semibold text-primary flex items-center gap-2"
                  >
                    <MsIcon name="download" className="text-[16px]" />
                    Export Schedules CSV
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Schedules Table */}
        <div className="bg-surface-container-low rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-high text-[11px] font-bold uppercase tracking-wider text-tsc">
                  <th className="py-3 px-4 font-label">Name &amp; Source</th>
                  <th className="py-3 px-4 font-label">Cadence</th>
                  <th className="py-3 px-4 font-label">Next Scheduled Run</th>
                  <th className="py-3 px-4 font-label">Recipients</th>
                  <th className="py-3 px-4 font-label">Format</th>
                  <th className="py-3 px-4 font-label">Status</th>
                  <th className="py-3 px-4 font-label">Last Delivery</th>
                  <th className="py-3 px-4 text-right font-label">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-xs">
                {paginatedSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-tsc">
                      No export schedules match your current filter selection.
                    </td>
                  </tr>
                ) : (
                  paginatedSchedules.map((sched) => {
                    const isError = sched.status === "Delivery Error";
                    const isPaused = !sched.enabled || sched.status === "Paused";
                    const initials = sched.recipientEmails
                      .slice(0, 3)
                      .map((email) => email.slice(0, 2).toUpperCase());

                    return (
                      <tr
                        key={sched.id}
                        className={`transition-colors group ${
                          isError
                            ? "bg-error-container/10 hover:bg-error-container/20"
                            : isPaused
                            ? "opacity-80 hover:opacity-100 hover:bg-surface-container/60"
                            : "hover:bg-surface-container/60"
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div
                              className={`font-headline font-bold text-sm transition-colors ${
                                isError
                                  ? "text-error group-hover:underline"
                                  : isPaused
                                  ? "text-tsc line-through"
                                  : "text-on-surface group-hover:text-primary"
                              }`}
                            >
                              {sched.name}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-on-surface-variant">
                                <MsIcon
                                  name={sched.sourceIcon}
                                  className="text-[12px] text-primary"
                                />
                                {sched.sourceModule}
                              </span>
                              <span
                                className={`text-[10px] font-mono ${
                                  isError ? "text-error" : "text-tsc"
                                }`}
                              >
                                ID: {sched.code}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-body">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              isPaused
                                ? "bg-surface-container text-tsc"
                                : "bg-secondary-fixed text-on-secondary-fixed"
                            }`}
                          >
                            <MsIcon
                              name={isPaused ? "pause" : "today"}
                              className={`text-[13px] ${isPaused ? "" : "text-tertiary"}`}
                            />
                            {sched.cadenceLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-body">
                          <div
                            className={`font-semibold ${
                              isPaused ? "text-tsc" : "text-on-surface"
                            }`}
                          >
                            {sched.nextRun}
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              sched.nextRunEta.includes("m") && !sched.nextRunEta.includes("days")
                                ? "text-primary"
                                : "text-tsc"
                            }`}
                          >
                            {sched.nextRunEta}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {sched.privateOnly ? (
                            <div className="flex items-center gap-1.5">
                              <div className="w-6 h-6 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center ring-2 ring-surface">
                                MV
                              </div>
                              <span className="text-[11px] font-medium text-tsc italic">
                                Private
                              </span>
                            </div>
                          ) : (
                            <div
                              className={`flex items-center -space-x-1.5 ${
                                isPaused ? "opacity-60" : ""
                              }`}
                              title={sched.recipientEmails.join(", ")}
                            >
                              {initials.map((ini, i) => (
                                <div
                                  key={`${sched.id}-ini-${i}`}
                                  className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ring-2 ring-surface ${
                                    i === 0
                                      ? isError
                                        ? "bg-error text-on-error"
                                        : "bg-primary text-on-primary"
                                      : i === 1
                                      ? "bg-tertiary text-on-tertiary"
                                      : "bg-tsc text-on-secondary"
                                  }`}
                                >
                                  {ini}
                                </div>
                              ))}
                              {sched.recipientsCount > initials.length && (
                                <div className="w-6 h-6 rounded-full bg-surface-container-high text-on-surface text-[10px] font-bold flex items-center justify-center ring-2 ring-surface">
                                  +{sched.recipientsCount - initials.length}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded bg-surface-container font-semibold text-[11px] text-on-surface">
                            {sched.formatLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          {isError ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-error text-on-error shadow-sm">
                              <span className="w-1.5 h-1.5 rounded-full bg-on-error animate-ping"></span>
                              Delivery Error
                            </span>
                          ) : isPaused ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-surface-variant text-on-surface-variant">
                              <span className="w-1.5 h-1.5 rounded-full bg-tsc"></span>
                              Paused
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary-fixed text-on-primary-fixed">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-body">
                          <div
                            className={`font-medium ${
                              sched.lastDeliveryFailed ? "text-error font-semibold" : "text-on-surface"
                            }`}
                          >
                            {sched.lastDeliveryTime}
                          </div>
                          <div
                            className={`text-[11px] flex items-center gap-0.5 ${
                              sched.lastDeliveryFailed ? "text-error" : "text-primary"
                            }`}
                          >
                            <MsIcon
                              name={sched.lastDeliveryFailed ? "cancel" : "check_circle"}
                              className="text-[13px]"
                            />
                            {sched.lastDeliveryStatus}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isError ? (
                              <button
                                type="button"
                                onClick={() => openManualDispatch(sched.id)}
                                className="p-1.5 rounded-md bg-error text-on-error hover:opacity-90 shadow-sm transition-all"
                                title="Retry Now"
                              >
                                <MsIcon name="refresh" className="text-[17px]" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openManualDispatch(sched.id)}
                                className="p-1.5 rounded-md hover:bg-surface-container text-tsc hover:text-primary transition-all"
                                title="Run Now"
                              >
                                <MsIcon name="flash_on" className="text-[17px]" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditScheduleDrawer(sched)}
                              className="p-1.5 rounded-md hover:bg-surface-container text-tsc hover:text-on-surface transition-all"
                              title="Edit Schedule"
                            >
                              <MsIcon name="edit" className="text-[17px]" />
                            </button>
                            <label
                              className="relative inline-flex items-center cursor-pointer ml-1"
                              title={sched.enabled ? "Pause Schedule" : "Enable Schedule"}
                            >
                              <input
                                checked={sched.enabled}
                                onChange={() => toggleScheduleActive(sched)}
                                className="sr-only peer"
                                type="checkbox"
                              />
                              <div className="w-8 h-4 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3.5 after:transition-all peer-checked:bg-primary"></div>
                            </label>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(sched)}
                              className="p-1.5 rounded-md hover:bg-error-container text-tsc hover:text-error transition-all"
                              title="Delete"
                            >
                              <MsIcon name="delete" className="text-[17px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="p-4 bg-surface-container flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="text-tsc font-medium">
              Showing <span className="text-on-surface font-semibold">{rangeStart}</span> to{" "}
              <span className="text-on-surface font-semibold">{rangeEnd}</span> of{" "}
              <span className="text-on-surface font-semibold">{filteredSchedules.length}</span>{" "}
              schedules
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 rounded-lg bg-surface-container-high text-tsc hover:text-on-surface disabled:opacity-40 transition-all font-semibold"
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => setPage(pNum)}
                  className={`w-8 h-8 rounded-lg font-bold transition-all ${
                    pNum === safePage
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-medium"
                  }`}
                >
                  {pNum}
                </button>
              ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1.5 rounded-lg bg-surface-container-high text-on-surface hover:bg-surface-container-highest disabled:opacity-40 transition-all font-semibold"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Delivery History & Audit Trail */}
        <div className="bg-surface-container-low rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-headline font-bold text-lg text-on-surface">
                  Delivery History &amp; Audit Trail
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-surface-container text-tsc">
                  IMMUTABLE LOG
                </span>
              </div>
              <p className="text-xs text-tsc mt-0.5">
                Real-time delivery confirmation, recipient receipt telemetry, and transmission logs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value as "25" | "failed" | "all")}
                aria-label="Filter delivery history"
                className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="25">Last 25 Deliveries</option>
                <option value="failed">Failures Only ({failedDeliveries.length})</option>
                <option value="all">Full WORM Archive</option>
              </select>
              <button
                type="button"
                onClick={handleExportAuditLog}
                className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-all inline-flex items-center gap-1 shadow-sm"
              >
                <MsIcon name="file_download" className="text-[16px]" />
                <span>Export Audit Log (CSV)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-high text-[10px] font-bold uppercase tracking-wider text-tsc">
                  <th className="py-2.5 px-3 font-label">Timestamp (UTC)</th>
                  <th className="py-2.5 px-3 font-label">Schedule Name</th>
                  <th className="py-2.5 px-3 font-label">Format &amp; Size</th>
                  <th className="py-2.5 px-3 font-label">Recipients</th>
                  <th className="py-2.5 px-3 font-label">Delivery Status</th>
                  <th className="py-2.5 px-3 font-label">Gateway / Transport</th>
                  <th className="py-2.5 px-3 text-right font-label">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-xs">
                {visibleDeliveries.map((del) => (
                  <tr
                    key={del.id}
                    className={`transition-colors ${
                      del.failed
                        ? "bg-error-container/15 hover:bg-error-container/25"
                        : "hover:bg-surface-container/50"
                    }`}
                  >
                    <td
                      className={`py-3 px-3 font-mono font-semibold text-[11px] ${
                        del.failed ? "text-error" : "text-on-surface"
                      }`}
                    >
                      {del.timestampUtc}
                    </td>
                    <td
                      className={`py-3 px-3 font-headline font-semibold ${
                        del.failed ? "text-error" : "text-on-surface"
                      }`}
                    >
                      {del.scheduleName}
                    </td>
                    <td className="py-3 px-3 font-body">
                      <span
                        className={`font-mono font-semibold ${
                          del.failed ? "text-error" : "text-tsc"
                        }`}
                      >
                        {del.formatSize}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-tsc">{del.recipientsSummary}</td>
                    <td className="py-3 px-3">
                      {del.failed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-error text-on-error">
                          <span className="w-1.5 h-1.5 rounded-full bg-on-error"></span>
                          {del.statusText}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed text-on-primary-fixed">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                          {del.statusText}
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-3 text-[11px] font-mono ${
                        del.failed ? "text-error" : "text-tsc"
                      }`}
                    >
                      {del.transport}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-2 text-xs">
                        {del.failed ? (
                          <button
                            type="button"
                            onClick={() => handleRetrySingleDelivery(del)}
                            className="text-error hover:underline font-bold inline-flex items-center gap-0.5"
                          >
                            <MsIcon name="bolt" className="text-[14px]" />
                            Retry Delivery
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownloadDeliveryResult(del)}
                            className="text-primary hover:underline font-semibold inline-flex items-center gap-0.5"
                          >
                            <MsIcon name="download" className="text-[14px]" />
                            Result
                          </button>
                        )}
                        <span className="text-tsc/30">|</span>
                        <button
                          type="button"
                          onClick={() => setLogModalDelivery(del)}
                          className="text-tsc hover:text-on-surface font-medium"
                        >
                          Logs
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-surface-container text-xs text-tsc">
            <div className="flex items-center gap-2">
              <MsIcon name="verified_user" className="text-[16px] text-primary" />
              <span>
                All outbound export payloads encrypted with{" "}
                <strong className="text-on-surface">AES-256-GCM</strong>. SEC Rule 17a-4 compliant delivery receipts stored in LDN-01A WORM vault.
              </span>
            </div>
            <div className="hidden sm:block font-mono text-[11px] text-tsc">
              Sync Rate: {failedDeliveries.length > 0 ? "99.84%" : "100.00%"} OK
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="pt-4 pb-2 text-center text-[11px] text-tsc font-mono space-y-1">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>SEC Rule 17a-4 / FINRA 4511 Automated Delivery Daemon</span>
            <span>•</span>
            <span>WORM Delivery Archive Cluster: LDN-01A</span>
            <span>•</span>
            <span className="text-primary font-semibold">SHA-256 Digest Signature Verified</span>
            <span>•</span>
            <span>Next Cron Execution: 15:00:00 UTC</span>
          </div>
        </footer>
      </div>

      {/* so0: Configure / New Scheduled Export Sheet */}
      {so0 && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#2e3230]/40 backdrop-blur-[2px]">
          <aside className="h-full w-[780px] max-w-full bg-surface flex flex-col shadow-[0_10px_40px_rgba(46,50,48,0.18)] overflow-hidden">
            <div className="h-20 px-8 flex items-center justify-between bg-surface-container-low shrink-0">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold tracking-widest text-tsc uppercase font-mono">
                    Export Automation &amp; Dispatch // Cron Configuration
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-on-primary-fixed">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    {editingScheduleId ? "EDIT SCHEDULE" : "NEW SCHEDULE"}
                  </span>
                </div>
                <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight">
                  {editingScheduleId ? "Configure Scheduled Export" : "Create Scheduled Export"}
                </h2>
              </div>
              <button
                type="button"
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:bg-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                title="Close Panel"
                onClick={() => setSo0(false)}
              >
                <MsIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="px-8 py-2.5 bg-surface-container text-xs text-tsc shrink-0 font-medium">
              Set recurring delivery triggers, recipient distribution lists, file encoding parameters, and custom segment filters.
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-8 scroll-smooth">
              {/* Step 1 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    1
                  </span>
                  <span>Source &amp; Dataset Scope</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Source Module / View
                      </label>
                      <select
                        value={draftSource}
                        onChange={(e) => setDraftSource(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm text-on-surface font-semibold focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option>Analytics Overview</option>
                        <option>Trader Analytics</option>
                        <option>Performance Analytics</option>
                        <option>Payouts Dashboard</option>
                        <option>Positions Blotter</option>
                        <option>Bridge Sync Log</option>
                        <option>Risk Analytics</option>
                        <option>Compliance Audit Logs</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Schedule Title / Saved View
                      </label>
                      <input
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        type="text"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low text-xs">
                    <div className="flex items-center gap-2.5">
                      <MsIcon name="dataset" className="text-primary text-[18px]" />
                      <span className="font-medium text-on-surface">
                        Data Snapshot Sample Profile
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-surface text-[11px] font-mono font-semibold text-tsc">
                        842 rows
                      </span>
                      <span className="text-outline-variant">•</span>
                      <span className="px-2 py-0.5 rounded-full bg-surface text-[11px] font-mono font-semibold text-tsc">
                        1.2 MB estimated payload
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Step 2 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    2
                  </span>
                  <span>Filter &amp; Dimension Scope</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Date Range Window
                      </label>
                      <select
                        value={draftDateRange}
                        onChange={(e) => setDraftDateRange(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm text-on-surface font-semibold focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option>Last 24 Hours (Rolling UTC)</option>
                        <option>Previous Calendar Day (00:00 - 23:59 UTC)</option>
                        <option>Last 7 Days (Trailing)</option>
                        <option>Current Month to Date (MTD)</option>
                        <option>Last Closed Month</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Settlement Base Currency
                      </label>
                      <select
                        value={draftCurrency}
                        onChange={(e) => setDraftCurrency(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm text-on-surface font-semibold focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option>USD ($) — United States Dollar</option>
                        <option>EUR (€) — Euro Base</option>
                        <option>GBP (£) — British Pound</option>
                        <option>JPY (¥) — Japanese Yen</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Trader Segment &amp; Risk Tiers
                    </label>
                    <div className="p-2.5 rounded-lg bg-surface flex flex-wrap items-center gap-2 shadow-sm min-h-[44px]">
                      {SEGMENT_CHOICES.map((seg) => {
                        const active = draftSegments.includes(seg);
                        return (
                          <button
                            key={seg}
                            type="button"
                            onClick={() => toggleDraftSegment(seg)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                              active
                                ? "bg-secondary-container text-on-secondary-container"
                                : "bg-surface-container text-tsc hover:bg-surface-container-high"
                            }`}
                          >
                            <MsIcon name={active ? "check" : "add"} className="text-[14px]" />
                            <span>{seg}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Step 3 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    3
                  </span>
                  <span>Export Format &amp; Security Encoding</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-2">
                      Delivery File Formats
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { code: "PDF", title: "PDF DOCUMENT", desc: "Executive summary KPIs" },
                        { code: "CSV", title: "CSV BLOTTER", desc: "Raw algorithmic blotter" },
                        { code: "XLSX", title: "XLSX WORKBOOK", desc: "Multi-tab pivot ledger" },
                        { code: "JSON", title: "JSON STREAM", desc: "Structured webhook bundle" },
                      ].map((fmt) => {
                        const checked = draftFormats.includes(fmt.code);
                        return (
                          <label
                            key={fmt.code}
                            className={`flex flex-col p-3 rounded-lg cursor-pointer transition-all ${
                              checked
                                ? "bg-surface-container-highest ring-1 ring-primary/30"
                                : "bg-surface hover:bg-surface-container-high"
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="font-bold text-xs text-on-surface font-mono">
                                {fmt.title}
                              </span>
                              <input
                                checked={checked}
                                onChange={() => toggleDraftFormat(fmt.code)}
                                className="w-4 h-4 accent-primary rounded cursor-pointer"
                                type="checkbox"
                              />
                            </div>
                            <div className="text-[11px] text-tsc leading-snug">{fmt.desc}</div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pt-2 space-y-2.5">
                    <label className="flex items-center gap-3 p-3 rounded-lg bg-surface cursor-pointer select-none">
                      <input
                        checked={draftAes256}
                        onChange={(e) => setDraftAes256(e.target.checked)}
                        className="w-4 h-4 accent-primary rounded"
                        type="checkbox"
                      />
                      <div className="flex-1">
                        <span className="text-xs font-bold text-on-surface block">
                          AES-256 Encrypted Payload
                        </span>
                        <span className="text-[11px] text-tsc">
                          Secures distribution attachments using desk key vault tokens
                        </span>
                      </div>
                      <MsIcon name="lock" className="text-primary text-[19px]" />
                    </label>
                    <label className="flex items-center gap-3 p-3 rounded-lg bg-surface cursor-pointer select-none">
                      <input
                        checked={draftSha256}
                        onChange={(e) => setDraftSha256(e.target.checked)}
                        className="w-4 h-4 accent-primary rounded"
                        type="checkbox"
                      />
                      <div className="flex-1">
                        <span className="text-xs font-bold text-on-surface block">
                          Include SHA-256 Integrity Checksum
                        </span>
                        <span className="text-[11px] text-tsc">
                          Generates detached .sha256 signature hash for compliance audit logs
                        </span>
                      </div>
                      <MsIcon name="verified_user" className="text-primary text-[19px]" />
                    </label>
                  </div>
                </div>
              </section>

              {/* Step 4 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    4
                  </span>
                  <span>Cadence &amp; Recurrence Triggers</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-2">
                      Execution Cadence
                    </label>
                    <div className="grid grid-cols-4 p-1 rounded-lg bg-surface text-center text-xs font-bold text-tsc">
                      {(["Hourly", "Daily", "Weekly", "Monthly"] as CadenceFrequency[]).map(
                        (freq) => (
                          <button
                            key={freq}
                            type="button"
                            onClick={() => setDraftFrequency(freq)}
                            className={`py-2 rounded-md transition-colors ${
                              draftFrequency === freq
                                ? "bg-primary-container text-on-primary-container font-bold shadow-sm"
                                : "hover:text-on-surface"
                            }`}
                          >
                            {freq}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Dispatch Time (UTC)
                      </label>
                      <input
                        value={draftDispatchTime}
                        onChange={(e) => setDraftDispatchTime(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        type="text"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Reference Timezone
                      </label>
                      <input
                        className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm font-semibold text-on-surface shadow-sm focus:outline-none cursor-default"
                        readOnly
                        type="text"
                        value="UTC (Universal Coordinated Time)"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Step 5 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    5
                  </span>
                  <span>Distribution &amp; Delivery Matrix</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Internal Risk &amp; Desk Recipients
                    </label>
                    <div className="p-3 rounded-lg bg-surface flex flex-wrap items-center gap-2 shadow-sm">
                      {draftRecipients.map((email) => (
                        <div
                          key={email}
                          className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface-container text-xs font-semibold text-on-surface"
                        >
                          <div className="w-5 h-5 rounded-full bg-primary text-on-primary flex items-center justify-center text-[10px] font-bold">
                            {email.slice(0, 2).toUpperCase()}
                          </div>
                          <span>{email}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${email}`}
                            onClick={() =>
                              setDraftRecipients((prev) => prev.filter((item) => item !== email))
                            }
                            className="text-tsc hover:text-error"
                          >
                            <MsIcon name="close" className="text-[14px]" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setAddingRecipient((prev) => !prev)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-container-high text-xs font-bold text-primary hover:bg-primary-fixed hover:text-on-primary-fixed transition-colors"
                      >
                        <MsIcon name="add" className="text-[14px]" />
                        <span>Add Recipient</span>
                      </button>
                    </div>
                    {addingRecipient && (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="email"
                          value={newRecipientEmail}
                          onChange={(e) => setNewRecipientEmail(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addDraftRecipient();
                            }
                          }}
                          placeholder="analyst@terra.internal"
                          className="h-9 px-3 rounded-lg bg-surface text-xs text-on-surface flex-1 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={addDraftRecipient}
                          className="h-9 px-3 rounded-lg bg-primary text-on-primary text-xs font-bold"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Additional Internal / Audit Mailing Groups
                    </label>
                    <input
                      value={draftAdditionalGroups}
                      onChange={(e) => setDraftAdditionalGroups(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-xs font-mono text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Email Subject Line Template
                    </label>
                    <input
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface text-sm font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Dispatch Accompanying Message
                    </label>
                    <textarea
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      className="w-full p-3.5 rounded-lg bg-surface text-xs text-on-surface leading-relaxed shadow-sm focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                      rows={3}
                    />
                  </div>
                </div>
              </section>

              {/* Step 6 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-tsc uppercase">
                  <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-mono">
                    6
                  </span>
                  <span>Schedule Status &amp; Operational Controls</span>
                </div>
                <div className="bg-surface-container rounded-xl p-5">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary animate-ping"></span>
                        <span className="text-sm font-bold text-on-surface">
                          Enable Automated Execution
                        </span>
                      </div>
                      <p className="text-xs text-tsc leading-normal">
                        When enabled, the cron scheduler dispatches this export without operator intervention.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={draftEnabled}
                        onChange={(e) => setDraftEnabled(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-12 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-inner"></div>
                    </label>
                  </div>
                </div>
              </section>
            </div>

            <div className="px-8 py-4 bg-surface-container-low shrink-0 flex flex-wrap items-center justify-between gap-3 shadow-[0_-4px_20px_rgba(46,50,48,0.04)]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSo0(false)}
                  className="px-4 py-2.5 rounded-lg bg-surface-container text-xs font-bold text-tsc hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSchedule("draft")}
                  className="px-4 py-2.5 rounded-lg bg-surface-container text-xs font-bold text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  Save as Draft
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSaveSchedule("test")}
                  className="px-4 py-2.5 rounded-lg bg-surface-container-high text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <MsIcon name="bolt" className="text-[17px] text-tertiary" />
                  <span>Send Test Export Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSchedule("activate")}
                  className="px-5 py-2.5 rounded-lg bg-primary text-xs font-bold text-on-primary hover:bg-primary-container hover:text-on-primary-container transition-all flex items-center gap-2 shadow-sm"
                >
                  <MsIcon name="check_circle" className="text-[17px]" />
                  <span>Save &amp; Activate Schedule</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* so1: Instant Manual Dispatch AlertDialog */}
      {so1 && dispatchSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/65 backdrop-blur-[3px] transition-all duration-200">
          <div
            aria-describedby="dialog-desc"
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="relative w-full max-w-[560px] bg-surface-container-lowest rounded-xl shadow-[0_20px_50px_rgba(46,50,48,0.22)] overflow-hidden flex flex-col"
            role="alertdialog"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-tertiary-container to-primary"></div>
            <div className="p-7 space-y-5">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-13 h-13 rounded-2xl bg-secondary-container flex items-center justify-center shadow-sm p-3">
                  <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-tertiary-fixed shadow-inner">
                    <MsIcon name="bolt" className="text-[24px]" />
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-tertiary-fixed text-on-tertiary-fixed shadow-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                  MANUAL DISPATCH TRIGGER // OVERRIDE
                </div>
                <div className="space-y-1">
                  <h2
                    className="font-headline font-bold text-xl md:text-2xl text-on-surface leading-tight"
                    id="dialog-title"
                  >
                    Execute Scheduled Export Immediately?
                  </h2>
                  <p
                    className="text-xs md:text-sm text-tsc font-body max-w-md mx-auto"
                    id="dialog-desc"
                  >
                    Select a pipeline to trigger an immediate out-of-cycle execution without altering the regular cron cadence.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-tsc mb-1.5">
                  Target Schedule Pipeline
                </label>
                <select
                  value={dispatchSchedule.id}
                  onChange={(e) => setDispatchScheduleId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface focus:outline-none"
                >
                  {schedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} ({s.formatLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl bg-surface-container-low p-4 space-y-3 shadow-[0_2px_8px_rgba(46,50,48,0.02)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-headline font-bold text-sm text-on-surface">
                        {dispatchSchedule.name}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-container-high text-tsc font-semibold">
                        {dispatchSchedule.code}
                      </span>
                    </div>
                    <div className="text-[11px] text-tsc mt-0.5">
                      Automated Risk &amp; Ledger Snapshot
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-surface-container-high text-on-surface-variant shrink-0">
                    <MsIcon name={dispatchSchedule.sourceIcon} className="text-[13px] text-primary" />
                    {dispatchSchedule.sourceModule}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest">
                    <span className="block text-[10px] uppercase font-bold text-tsc tracking-wider">
                      Standard Schedule
                    </span>
                    <span className="font-semibold text-on-surface mt-0.5 block">
                      {dispatchSchedule.cadenceLabel}
                    </span>
                    <span className="text-[10px] text-tertiary font-medium">
                      {dispatchSchedule.nextRunEta}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest">
                    <span className="block text-[10px] uppercase font-bold text-tsc tracking-wider">
                      Estimated Payload
                    </span>
                    <span className="font-semibold text-on-surface mt-0.5 block font-mono text-[11px]">
                      {dispatchSchedule.formatLabel} (~418 KB)
                    </span>
                    <span className="text-[10px] text-tsc font-mono">
                      {dispatchSchedule.recipientsCount} recipients
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-3 cursor-pointer group">
                  <input
                    checked={sendCopyToSelf}
                    onChange={(e) => setSendCopyToSelf(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface leading-tight font-medium group-hover:text-primary transition-colors">
                    Send copy to my email (
                    <span className="font-mono text-[11px] text-tsc">
                      marcus.vance@terra.internal
                    </span>
                    )
                  </span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer group">
                  <input
                    checked={suppressTeamDownload}
                    onChange={(e) => setSuppressTeamDownload(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                    id="suppressCheckbox"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface leading-tight font-medium group-hover:text-primary transition-colors">
                    Suppress delivery to team and download payload directly to browser
                  </span>
                </label>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
                <button
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <MsIcon name="close" className="text-[16px]" />
                  Cancel &amp; Return
                </button>
                <button
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 group"
                  type="button"
                  onClick={() => {
                    executeDispatch(dispatchSchedule, {
                      directDownloadOnly: suppressTeamDownload,
                      notifySelf: sendCopyToSelf,
                    });
                    setSo1(false);
                  }}
                >
                  <MsIcon name="bolt" className="text-[17px] group-hover:rotate-12 transition-transform" />
                  Confirm &amp; Run Export Now ⚡
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error Diagnostics Modal */}
      {diagnosticsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-error">
                <MsIcon name="bug_report" className="text-[22px]" />
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  Failed Dispatch Error Diagnostics
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDiagnosticsOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <MsIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {failedDeliveries.map((f) => (
                <div key={f.id} className="p-4 rounded-xl bg-error-container/20 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-error">
                    <span>{f.scheduleName}</span>
                    <span>{f.statusText}</span>
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    {f.errorDetail ?? f.transport}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiagnosticsOpen(false)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRetryAllFailed();
                  setDiagnosticsOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-bold"
              >
                Retry All Failed ({failedDeliveries.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Log Modal */}
      {logModalDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  Transmission Log Inspector
                </h3>
                <p className="text-xs text-tsc">
                  {logModalDelivery.scheduleName} • {logModalDelivery.timestampUtc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogModalDelivery(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-outline"
              >
                <MsIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-surface-container font-mono text-[11px] text-on-surface space-y-1.5 max-h-64 overflow-y-auto">
              {logModalDelivery.logLines.map((line, i) => (
                <div
                  key={i}
                  className={line.includes("ERROR") ? "text-error font-bold" : ""}
                >
                  {line}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogModalDelivery(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-bold text-on-surface"
              >
                Close
              </button>
              {logModalDelivery.failed && (
                <button
                  type="button"
                  onClick={() => {
                    handleRetrySingleDelivery(logModalDelivery);
                    setLogModalDelivery(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold"
                >
                  Retry Delivery ⚡
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Schedule Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-error">
              <MsIcon name="delete_forever" className="text-[24px]" />
              <h3 className="font-headline font-bold text-lg text-on-surface">
                Delete Export Schedule {deleteTarget.code}?
              </h3>
            </div>
            <p className="text-xs text-tsc leading-relaxed">
              This removes <strong className="text-on-surface">{deleteTarget.name}</strong> and cancels its recurring{" "}
              <strong className="text-on-surface">{deleteTarget.cadenceLabel}</strong> cron dispatch. WORM delivery receipts remain archived.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSchedules((prev) => prev.filter((s) => s.id !== deleteTarget.id));
                  recordAudit({
                    action: "delete_export_schedule",
                    entity: "ExportSchedule",
                    entityId: deleteTarget.id,
                    summary: `Deleted export schedule ${deleteTarget.code} (${deleteTarget.name})`,
                    severity: "warning",
                    module: "analytics",
                  });
                  toast({
                    title: "Schedule Deleted",
                    description: `${deleteTarget.code} removed from active cron scheduler.`,
                    variant: "default",
                  });
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-bold"
              >
                Delete Schedule
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
