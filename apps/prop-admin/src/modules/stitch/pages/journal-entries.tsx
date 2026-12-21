"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type EntryStatus = "Pending Approval" | "Posted" | "Reversed" | "Draft";
type EntryType = "Manual Adjustment" | "Accrual" | "Deferral" | "Correction" | "Reclassification";

interface LedgerLine {
  id: string;
  accountCode: string;
  accountName: string;
  memo: string;
  debit: number;
  credit: number;
}

interface JournalAttachment {
  id: string;
  name: string;
  size: string;
  kind: "csv" | "pdf";
}

interface JournalEntry {
  id: string;
  reference: string;
  contraRef?: string;
  dateLabel: string;
  timeLabel: string;
  title: string;
  subtitle: string;
  debitCode: string;
  debitName: string;
  creditCode: string;
  creditName: string;
  amount: number;
  type: EntryType;
  status: EntryStatus;
  makerName: string;
  makerInitials: string;
  makerRole: string;
  approverLabel: string;
  approvedByPerson?: string;
  reversalSchedule: string;
  regulatoryCategory: string;
  wormHash: string;
  notes: string;
  lines: LedgerLine[];
  attachments: JournalAttachment[];
}

const GL_ACCOUNT_OPTIONS = [
  { code: "GL #1130", name: "LMAX Margin Clearing" },
  { code: "GL #4200", name: "FX Hedging Variance" },
  { code: "GL #5300", name: "Trading Licenses" },
  { code: "GL #2110", name: "Accrued Liabilities" },
  { code: "GL #5400", name: "Payment Processing" },
  { code: "GL #1120", name: "Stripe USD Clearing" },
  { code: "GL #2140", name: "Deferred Challenge Rev." },
  { code: "GL #4100", name: "Evaluation Revenue" },
  { code: "GL #6200", name: "Server Infrastructure" },
  { code: "GL #2010", name: "Accounts Payable" },
  { code: "GL #6100", name: "Affiliate Commissions" },
  { code: "GL #1110", name: "Custodial Operating Cash" },
];

const INITIAL_ENTRIES: JournalEntry[] = [
  {
    id: "je-1",
    reference: "JE-2025-0584",
    dateLabel: "May 18, 2025",
    timeLabel: "13:45:22 UTC",
    title: "LMAX Prime Clearing Hedging Ingress Reconciliation",
    subtitle: "Variance true-up against Fix DropCopy blotter snapshot",
    debitCode: "GL #1130",
    debitName: "LMAX Margin Clearing",
    creditCode: "GL #4200",
    creditName: "FX Hedging Variance",
    amount: 45000,
    type: "Manual Adjustment",
    status: "Pending Approval",
    makerName: "Sarah Jenkins",
    makerInitials: "SJ",
    makerRole: "Lead Treasury",
    approverLabel: "— Awaiting 2nd Desk",
    reversalSchedule: "Do not reverse (Permanent)",
    regulatoryCategory: "Prop Trading Margin Adjustment (FINRA 4210)",
    wormHash: "0x9f2a4b88e1c6b5413348f075da3141f6bc1899147d31f242aa886e30bca23c82",
    notes:
      "Variance originated during high-volatility US CPI print at 12:30:15 UTC. FIX DropCopy blotter auto-reconciliation engine flagged an unallocated $45,000.00 margin variation deposit deposited by LMAX Prime to buffer rapid EUR/USD inventory shifts.",
    lines: [
      { id: "l-1a", accountCode: "GL #1130", accountName: "LMAX Margin Clearing", memo: "NY4-LMAX-98421 // Fix Margin Pool 02", debit: 45000, credit: 0 },
      { id: "l-1b", accountCode: "GL #4200", accountName: "FX Hedging Variance", memo: "DROP-CPY-20250518-842 // Delta Offset", debit: 0, credit: 45000 },
    ],
    attachments: [
      { id: "att-1", name: "LMAX_DropCopy_Recon.csv", size: "2.4 MB · Ingress Hash Valid", kind: "csv" },
      { id: "att-2", name: "Desk_Auth_Memo_941.pdf", size: "640 KB · Signed by Treasury", kind: "pdf" },
    ],
  },
  {
    id: "je-2",
    reference: "JE-2025-0582",
    dateLabel: "May 18, 2025",
    timeLabel: "11:20:05 UTC",
    title: "Q2 cTrader Platform Licensing Amortized Accrual",
    subtitle: "Monthly ratable amortisation of enterprise WhiteLabel feed",
    debitCode: "GL #5300",
    debitName: "Trading Licenses",
    creditCode: "GL #2110",
    creditName: "Accrued Liabilities",
    amount: 18500,
    type: "Accrual",
    status: "Pending Approval",
    makerName: "David Sterling",
    makerInitials: "DS",
    makerRole: "FinOps Lead",
    approverLabel: "— Awaiting 2nd Desk",
    reversalSchedule: "Auto-reverse next month (Accrual)",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x4c19d0a1f73b44019e8211ab9980c241d88014bc7219fa013419c70182ef2190",
    notes: "Monthly ratable accrual of enterprise Spotware cTrader liquidity bridge and server licensing for Q2.",
    lines: [
      { id: "l-2a", accountCode: "GL #5300", accountName: "Trading Licenses", memo: "cTrader WhiteLabel May Allocation", debit: 18500, credit: 0 },
      { id: "l-2b", accountCode: "GL #2110", accountName: "Accrued Liabilities", memo: "Vendor Accrual Reserve", debit: 0, credit: 18500 },
    ],
    attachments: [{ id: "att-3", name: "Spotware_Q2_License_Schedule.pdf", size: "480 KB · Verified", kind: "pdf" }],
  },
  {
    id: "je-3",
    reference: "JE-2025-0579",
    dateLabel: "May 18, 2025",
    timeLabel: "09:14:48 UTC",
    title: "Stripe PSP Processing Batch Fee True-Up",
    subtitle: "Discrepancy resolution for Stripe EU 3DS card processor deductions",
    debitCode: "GL #5400",
    debitName: "Payment Processing",
    creditCode: "GL #1120",
    creditName: "Stripe USD Clearing",
    amount: 11300,
    type: "Correction",
    status: "Pending Approval",
    makerName: "Marcus Vance",
    makerInitials: "MV",
    makerRole: "Chief Risk Officer",
    approverLabel: "— Awaiting 2nd Desk",
    reversalSchedule: "Do not reverse (Permanent)",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x7e88c219a01b3329fa8011c48201bc440912fe8812c4b00192fa8812d019fe12",
    notes: "True-up for cross-border EU 3DS interchange surcharge variance detected during PSP settlement batch close.",
    lines: [
      { id: "l-3a", accountCode: "GL #5400", accountName: "Payment Processing", memo: "EU 3DS Card Fee True-Up", debit: 11300, credit: 0 },
      { id: "l-3b", accountCode: "GL #1120", accountName: "Stripe USD Clearing", memo: "Clearing Float Offset", debit: 0, credit: 11300 },
    ],
    attachments: [{ id: "att-4", name: "Stripe_EU_Interchange_Recon.csv", size: "1.1 MB · Audited", kind: "csv" }],
  },
  {
    id: "je-4",
    reference: "JE-2025-0575",
    dateLabel: "May 18, 2025",
    timeLabel: "08:30:19 UTC",
    title: "Trader Challenge Amortization ASC 606 Transfer",
    subtitle: "Ratable recognition of 30-day evaluation challenge cycle",
    debitCode: "GL #2140",
    debitName: "Deferred Challenge Rev.",
    creditCode: "GL #4100",
    creditName: "Evaluation Revenue",
    amount: 142800,
    type: "Deferral",
    status: "Posted",
    makerName: "Elena Rostova",
    makerInitials: "ER",
    makerRole: "Controller",
    approverLabel: "Marcus Vance (CRO)",
    approvedByPerson: "Marcus Vance (CRO)",
    reversalSchedule: "Do not reverse (Permanent)",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x1149f9b2019c8812ef3401ab9012fe8812c091a4f8812bc9012ea8812fa11209",
    notes: "ASC 606 daily revenue recognition release for active evaluation phase cohorts.",
    lines: [
      { id: "l-4a", accountCode: "GL #2140", accountName: "Deferred Challenge Rev.", memo: "ASC 606 Cohort Release", debit: 142800, credit: 0 },
      { id: "l-4b", accountCode: "GL #4100", accountName: "Evaluation Revenue", memo: "Recognized Challenge Fees", debit: 0, credit: 142800 },
    ],
    attachments: [],
  },
  {
    id: "je-5",
    reference: "JE-2025-0571",
    dateLabel: "May 17, 2025",
    timeLabel: "16:50:11 UTC",
    title: "Equinix LD4 Dedicated Cross-Connect Hosting Fee",
    subtitle: "Direct ultra-low-latency fiber patch connection billing Q2",
    debitCode: "GL #6200",
    debitName: "Server Infrastructure",
    creditCode: "GL #2010",
    creditName: "Accounts Payable",
    amount: 24600,
    type: "Manual Adjustment",
    status: "Posted",
    makerName: "David Sterling",
    makerInitials: "DS",
    makerRole: "FinOps Lead",
    approverLabel: "Marcus Vance (CRO)",
    approvedByPerson: "Marcus Vance (CRO)",
    reversalSchedule: "Do not reverse (Permanent)",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x8820fa1029bc8812fa0912ec8812fa0192bc8812fa0192fe8812ab0192cd1104",
    notes: "Equinix LD4 dark fiber cross-connect provisioning invoice Q2 2025.",
    lines: [
      { id: "l-5a", accountCode: "GL #6200", accountName: "Server Infrastructure", memo: "Equinix LD4 Fiber Patch", debit: 24600, credit: 0 },
      { id: "l-5b", accountCode: "GL #2010", accountName: "Accounts Payable", memo: "Equinix Vendor Payable", debit: 0, credit: 24600 },
    ],
    attachments: [],
  },
  {
    id: "je-6",
    reference: "JE-2025-0568",
    dateLabel: "May 17, 2025",
    timeLabel: "14:15:40 UTC",
    title: "Affiliate Partner Payout Batch Discrepancy Offset",
    subtitle: "Reclassification of referral bonus payout delta against treasury float",
    debitCode: "GL #6100",
    debitName: "Affiliate Commissions",
    creditCode: "GL #1110",
    creditName: "Custodial Operating Cash",
    amount: 8450,
    type: "Reclassification",
    status: "Posted",
    makerName: "Sarah Jenkins",
    makerInitials: "SJ",
    makerRole: "Lead Treasury",
    approverLabel: "Auto-Approved (< $10k)",
    reversalSchedule: "Do not reverse (Permanent)",
    regulatoryCategory: "FX Hedging Reclassification",
    wormHash: "0x3312cd8812fa0192bc8812fe0192ab8812cd0192ef8812ab0192cd8812fa0192",
    notes: "Partner commission batch tier FX delta adjustment below dual-control limit.",
    lines: [
      { id: "l-6a", accountCode: "GL #6100", accountName: "Affiliate Commissions", memo: "Partner Bonus Tier Delta", debit: 8450, credit: 0 },
      { id: "l-6b", accountCode: "GL #1110", accountName: "Custodial Operating Cash", memo: "Treasury Float Offset", debit: 0, credit: 8450 },
    ],
    attachments: [],
  },
  {
    id: "je-7",
    reference: "JE-2025-0560",
    contraRef: "CONTRA JE-2025-0561",
    dateLabel: "May 16, 2025",
    timeLabel: "17:30:00 UTC",
    title: "Duplicate Challenge Retry Ingress Correction",
    subtitle: "Reversed per dispute ticket #DSP-90812 customer settlement",
    debitCode: "GL #4120",
    debitName: "Account Reset Revenue",
    creditCode: "GL #2150",
    creditName: "Customer Refunds Payable",
    amount: 1850,
    type: "Correction",
    status: "Reversed",
    makerName: "Marcus Vance",
    makerInitials: "MV",
    makerRole: "CRO",
    approverLabel: "Marcus Vance (CRO)",
    approvedByPerson: "Marcus Vance (CRO)",
    reversalSchedule: "Reversed via CONTRA JE-2025-0561",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x6612ea8812ab0192cd8812ef0192ab8812cd0192ef8812ab0192cd8812ea0192",
    notes: "Reversed following dispute resolution ticket #DSP-90812.",
    lines: [
      { id: "l-7a", accountCode: "GL #4120", accountName: "Account Reset Revenue", memo: "Retry Charge Reversal", debit: 1850, credit: 0 },
      { id: "l-7b", accountCode: "GL #2150", accountName: "Customer Refunds Payable", memo: "Refund Offset", debit: 0, credit: 1850 },
    ],
    attachments: [],
  },
  {
    id: "je-8",
    reference: "JE-2025-0558",
    dateLabel: "May 16, 2025",
    timeLabel: "12:00:15 UTC",
    title: "End of Month Cloud Compute Provisioning Reserve",
    subtitle: "AWS High-Performance Core Cluster unbilled surge estimate",
    debitCode: "GL #6200",
    debitName: "Server Infrastructure",
    creditCode: "GL #2110",
    creditName: "Accrued Liabilities",
    amount: 9200,
    type: "Accrual",
    status: "Draft",
    makerName: "David Sterling",
    makerInitials: "DS",
    makerRole: "FinOps Lead",
    approverLabel: "— Unposted Draft",
    reversalSchedule: "Auto-reverse next month (Accrual)",
    regulatoryCategory: "Operating Expense Allocation (ASC 250)",
    wormHash: "0x0000draft0000pending0000seal",
    notes: "Draft estimate for May ClickHouse analytics cluster auto-scaling burst.",
    lines: [
      { id: "l-8a", accountCode: "GL #6200", accountName: "Server Infrastructure", memo: "AWS Cluster Surge Estimate", debit: 9200, credit: 0 },
      { id: "l-8b", accountCode: "GL #2110", accountName: "Accrued Liabilities", memo: "May Cloud Accrual", debit: 0, credit: 9200 },
    ],
    attachments: [],
  },
];

const PAGE_SIZE = 6;

const DATE_WINDOWS = ["May 1 – 18, 2025", "Last 24 Hours (May 18)", "All Periods"] as const;

export function JournalEntriesStitchPage() {
  const [entries, setEntries] = React.useState<JournalEntry[]>(INITIAL_ENTRIES);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | EntryStatus>("all");
  const [typeFilter, setTypeFilter] = React.useState<"all" | EntryType>("all");
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [dateWindowIdx, setDateWindowIdx] = React.useState(0);
  const [page, setPage] = React.useState(1);

  // Create / Edit Drawer state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingEntryId, setEditingEntryId] = React.useState<string | null>(null);
  const [formType, setFormType] = React.useState<EntryType>("Manual Adjustment");
  const [formDate, setFormDate] = React.useState("May 18, 2025");
  const [formReference, setFormReference] = React.useState("JE-2025-0585");
  const [formReversalSchedule, setFormReversalSchedule] = React.useState("Do not reverse (Permanent)");
  const [formTitle, setFormTitle] = React.useState("LMAX Liquidity NY4 Equinix LD4 EOM Connectivity Fee Allocation");
  const [formCategory, setFormCategory] = React.useState("Operating Expense Allocation (ASC 250)");
  const [formNotes, setFormNotes] = React.useState(
    "Reclassification of direct optical fiber cross-connect billings across NYC4 and LD4 facilities for period ending May 2025.",
  );
  const [formLines, setFormLines] = React.useState<LedgerLine[]>([
    { id: "fl-1", accountCode: "GL #6200", accountName: "Server Infrastructure", memo: "LD4 Cross-connect Q2", debit: 12450, credit: 0 },
    { id: "fl-2", accountCode: "GL #2110", accountName: "Accrued Liabilities", memo: "EOM Connectivity Reserve", debit: 0, credit: 12450 },
  ]);
  const [formAttachments, setFormAttachments] = React.useState<JournalAttachment[]>([
    { id: "fa-1", name: "Equinix_Inv_LD4_9018.pdf", size: "1.2 MB · Hash: 7b84...df21", kind: "pdf" },
  ]);

  // Voucher Inspection Drawer state
  const [inspectId, setInspectId] = React.useState<string | null>(null);

  const inspectFileRef = React.useRef<HTMLInputElement | null>(null);
  const createFileRef = React.useRef<HTMLInputElement | null>(null);

  useEscapeKey(createOpen || Boolean(inspectId), () => {
    if (inspectId) setInspectId(null);
    else if (createOpen) setCreateOpen(false);
  });

  const pendingQueue = React.useMemo(
    () => entries.filter((e) => e.status === "Pending Approval"),
    [entries],
  );

  const kpis = React.useMemo(() => {
    const pendingSum = pendingQueue.reduce((sum, e) => sum + e.amount, 0);
    const postedEntries = entries.filter((e) => e.status === "Posted");
    const postedSum = postedEntries.reduce((sum, e) => sum + e.amount, 0);
    const reversedEntries = entries.filter((e) => e.status === "Reversed");
    const reversedSum = reversedEntries.reduce((sum, e) => sum + e.amount, 0);
    const largestPending = [...pendingQueue].sort((a, b) => b.amount - a.amount)[0] ?? null;
    return {
      pendingCount: pendingQueue.length,
      pendingSum,
      dualControlCount: pendingQueue.filter((e) => e.amount > 10000).length,
      postedCount: postedEntries.length,
      postedSum,
      reversedCount: reversedEntries.length,
      reversedSum,
      largestPending,
    };
  }, [entries, pendingQueue]);

  const filteredEntries = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeWindow = DATE_WINDOWS[dateWindowIdx];
    return entries.filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (accountFilter !== "all" && e.debitCode !== accountFilter && e.creditCode !== accountFilter) return false;
      if (activeWindow === "Last 24 Hours (May 18)" && e.dateLabel !== "May 18, 2025") return false;
      if (!q) return true;
      return (
        e.reference.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.debitCode.toLowerCase().includes(q) ||
        e.creditCode.toLowerCase().includes(q) ||
        e.makerName.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, statusFilter, typeFilter, accountFilter, dateWindowIdx]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages);
  const pagedEntries = filteredEntries.slice((clampedPage - 1) * PAGE_SIZE, clampedPage * PAGE_SIZE);
  const filteredVolume = filteredEntries.reduce((sum, e) => sum + e.amount, 0);

  const inspectedEntry = entries.find((e) => e.id === inspectId) ?? null;

  const formTotals = React.useMemo(() => {
    const debitTotal = formLines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
    const creditTotal = formLines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
    const delta = Math.abs(debitTotal - creditTotal);
    const balanced = debitTotal > 0 && delta < 0.01;
    return { debitTotal, creditTotal, delta, balanced };
  }, [formLines]);

  const openCreateDrawer = () => {
    const nextNum = 585 + entries.length - INITIAL_ENTRIES.length;
    setEditingEntryId(null);
    setFormType("Manual Adjustment");
    setFormDate("May 18, 2025");
    setFormReference(`JE-2025-0${nextNum}`);
    setFormReversalSchedule("Do not reverse (Permanent)");
    setFormTitle("LMAX Liquidity NY4 Equinix LD4 EOM Connectivity Fee Allocation");
    setFormCategory("Operating Expense Allocation (ASC 250)");
    setFormNotes(
      "Reclassification of direct optical fiber cross-connect billings across NYC4 and LD4 facilities for period ending May 2025.",
    );
    setFormLines([
      { id: "fl-1", accountCode: "GL #6200", accountName: "Server Infrastructure", memo: "LD4 Cross-connect Q2", debit: 12450, credit: 0 },
      { id: "fl-2", accountCode: "GL #2110", accountName: "Accrued Liabilities", memo: "EOM Connectivity Reserve", debit: 0, credit: 12450 },
    ]);
    setFormAttachments([
      { id: "fa-1", name: "Equinix_Inv_LD4_9018.pdf", size: "1.2 MB · Hash: 7b84...df21", kind: "pdf" },
    ]);
    setCreateOpen(true);
  };

  const openEditDraft = (entry: JournalEntry) => {
    setEditingEntryId(entry.id);
    setFormType(entry.type);
    setFormDate(entry.dateLabel);
    setFormReference(entry.reference);
    setFormReversalSchedule(entry.reversalSchedule);
    setFormTitle(entry.title);
    setFormCategory(entry.regulatoryCategory);
    setFormNotes(entry.notes);
    setFormLines(entry.lines.map((l) => ({ ...l })));
    setFormAttachments([...entry.attachments]);
    setCreateOpen(true);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard fallback ignored inside sandbox
    }
    toast({ title: `${label} Copied`, description: text });
  };

  const handleApproveEntry = (entry: JournalEntry) => {
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entry.id
          ? {
              ...e,
              status: "Posted",
              approverLabel: "Marcus Vance (CRO)",
              approvedByPerson: "Marcus Vance (CRO)",
            }
          : e,
      ),
    );
    recordAudit("journal.entry.approve", { reference: entry.reference, amount: entry.amount });
    toast({
      title: `Approved & Posted ${entry.reference}`,
      description: `$${entry.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} posted to General Ledger.`,
    });
    if (inspectId === entry.id) setInspectId(null);
  };

  const handleRejectEntry = (entry: JournalEntry) => {
    const contraNum = Number(entry.reference.split("-").pop() ?? "590") + 1;
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entry.id
          ? {
              ...e,
              status: "Reversed",
              contraRef: `REJECTED-CONTRA-${contraNum}`,
              approverLabel: "Rejected by Desk Controller",
            }
          : e,
      ),
    );
    recordAudit("journal.entry.reject", { reference: entry.reference, amount: entry.amount });
    toast({
      title: `Rejected ${entry.reference}`,
      description: "Entry rejected from GL posting queue and logged to WORM audit trail.",
      variant: "destructive",
    });
    if (inspectId === entry.id) setInspectId(null);
  };

  const handleReversePosted = (entry: JournalEntry) => {
    const contraRef = `JE-2025-${Math.floor(590 + Math.random() * 400)}`;
    const contraEntry: JournalEntry = {
      ...entry,
      id: `je-contra-${Date.now()}`,
      reference: contraRef,
      dateLabel: "May 18, 2025",
      timeLabel: "14:52:00 UTC",
      title: `Contra Reversal: ${entry.title}`,
      subtitle: `Automated balancing contra offset for ${entry.reference}`,
      debitCode: entry.creditCode,
      debitName: entry.creditName,
      creditCode: entry.debitCode,
      creditName: entry.debitName,
      type: "Correction",
      status: "Posted",
      approverLabel: "Marcus Vance (CRO)",
      notes: `Contra reversal offsetting ${entry.reference}.`,
    };
    setEntries((prev) => [
      contraEntry,
      ...prev.map((e) => (e.id === entry.id ? { ...e, status: "Reversed" as const, contraRef: `CONTRA ${contraRef}` } : e)),
    ]);
    recordAudit("journal.entry.reverse", { sourceRef: entry.reference, contraRef, amount: entry.amount });
    toast({
      title: `Reversed ${entry.reference}`,
      description: `Balancing contra entry ${contraRef} posted to General Ledger.`,
    });
  };

  const handleSubmitDraft = (entry: JournalEntry) => {
    const nextStatus: EntryStatus = entry.amount > 10000 ? "Pending Approval" : "Posted";
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entry.id
          ? {
              ...e,
              status: nextStatus,
              approverLabel: nextStatus === "Posted" ? "Auto-Approved (< $10k)" : "— Awaiting 2nd Desk",
              wormHash: `0x${Math.random().toString(16).slice(2, 18)}886e30bca23c82`,
            }
          : e,
      ),
    );
    recordAudit("journal.entry.submit_draft", { reference: entry.reference, status: nextStatus });
    toast({
      title: nextStatus === "Posted" ? `Posted ${entry.reference}` : `Submitted ${entry.reference}`,
      description:
        nextStatus === "Posted"
          ? "Draft below $10k threshold auto-posted to GL."
          : "Staged in Dual-Control Desk Approval queue.",
    });
  };

  const handleDiscardDraft = (entry: JournalEntry) => {
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    recordAudit("journal.entry.discard_draft", { reference: entry.reference });
    toast({ title: `Discarded Draft ${entry.reference}`, description: "Unposted draft removed." });
  };

  const handleSaveCreateDrawer = (mode: "draft" | "submit") => {
    if (!formTitle.trim()) {
      toast({ title: "Description Required", description: "Provide an operational narrative.", variant: "destructive" });
      return;
    }
    if (mode === "submit" && !formTotals.balanced) {
      toast({
        title: "Entry Unbalanced",
        description: `Debits ($${formTotals.debitTotal.toFixed(2)}) must equal Credits ($${formTotals.creditTotal.toFixed(2)}).`,
        variant: "destructive",
      });
      return;
    }
    const firstDebit = formLines.find((l) => l.debit > 0) ?? formLines[0];
    const firstCredit = formLines.find((l) => l.credit > 0) ?? formLines[1] ?? formLines[0];
    const amount = formTotals.debitTotal;
    const nextStatus: EntryStatus =
      mode === "draft" ? "Draft" : amount > 10000 ? "Pending Approval" : "Posted";

    const nextEntry: JournalEntry = {
      id: editingEntryId ?? `je-${Date.now()}`,
      reference: formReference,
      dateLabel: formDate,
      timeLabel: "14:55:10 UTC",
      title: formTitle.trim(),
      subtitle: formNotes.trim().slice(0, 72) || "Manual double-entry ledger voucher",
      debitCode: firstDebit.accountCode,
      debitName: firstDebit.accountName,
      creditCode: firstCredit.accountCode,
      creditName: firstCredit.accountName,
      amount,
      type: formType,
      status: nextStatus,
      makerName: "Marcus Vance",
      makerInitials: "MV",
      makerRole: "Chief Risk Officer",
      approverLabel:
        nextStatus === "Draft"
          ? "— Unposted Draft"
          : nextStatus === "Posted"
            ? "Auto-Approved (< $10k)"
            : "— Awaiting 2nd Desk",
      reversalSchedule: formReversalSchedule,
      regulatoryCategory: formCategory,
      wormHash:
        nextStatus === "Draft"
          ? "0x0000draft0000pending0000seal"
          : `0x${Math.random().toString(16).slice(2, 18)}886e30bca23c82`,
      notes: formNotes.trim(),
      lines: formLines,
      attachments: formAttachments,
    };

    setEntries((prev) => {
      if (editingEntryId) return prev.map((e) => (e.id === editingEntryId ? nextEntry : e));
      return [nextEntry, ...prev];
    });
    recordAudit(mode === "draft" ? "journal.entry.save_draft" : "journal.entry.submit", {
      reference: nextEntry.reference,
      amount: nextEntry.amount,
      status: nextStatus,
    });
    toast({
      title:
        nextStatus === "Draft"
          ? `Saved Draft ${nextEntry.reference}`
          : nextStatus === "Posted"
            ? `Auto-Posted ${nextEntry.reference}`
            : `Staged for Dual-Control (${nextEntry.reference})`,
      description:
        nextStatus === "Pending Approval"
          ? "Amount > $10,000 staged in Dual-Control Approval Queue."
          : `Voucher recorded ($${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}).`,
    });
    setCreateOpen(false);
  };

  const handleAddLineItem = () => {
    setFormLines((prev) => [
      ...prev,
      {
        id: `fl-${Date.now()}`,
        accountCode: "GL #1110",
        accountName: "Custodial Operating Cash",
        memo: "Additional balancing line",
        debit: 0,
        credit: 0,
      },
    ]);
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>, target: "create" | "inspect") => {
    const file = e.target.files?.[0];
    if (!file) return;
    const attachment: JournalAttachment = {
      id: `att-${Date.now()}`,
      name: file.name,
      size: `${Math.max(12, Math.round(file.size / 1024))} KB · SEC 17a-4 Sealed`,
      kind: file.name.endsWith(".csv") ? "csv" : "pdf",
    };
    if (target === "create") {
      setFormAttachments((prev) => [...prev, attachment]);
    } else if (inspectedEntry) {
      setEntries((prev) =>
        prev.map((ent) =>
          ent.id === inspectedEntry.id ? { ...ent, attachments: [...ent.attachments, attachment] } : ent,
        ),
      );
      recordAudit("journal.entry.attach", { reference: inspectedEntry.reference, file: file.name });
    }
    toast({ title: "Attachment Added", description: `${file.name} attached and SHA-256 hashed.` });
    e.target.value = "";
  };

  const downloadVoucherDocument = (entry: JournalEntry) => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            voucher: entry.reference,
            status: entry.status,
            dateUtc: `${entry.dateLabel} ${entry.timeLabel}`,
            title: entry.title,
            category: entry.regulatoryCategory,
            amountUsd: entry.amount,
            maker: `${entry.makerName} (${entry.makerRole})`,
            approver: entry.approverLabel,
            wormHash: entry.wormHash,
            lines: entry.lines,
            notes: entry.notes,
          },
          null,
          2,
        ),
      ],
      { type: "application/json;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${entry.reference.toLowerCase()}-voucher.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <input
        ref={createFileRef}
        type="file"
        className="sr-only"
        onChange={(e) => handleAttachFile(e, "create")}
      />
      <input
        ref={inspectFileRef}
        type="file"
        className="sr-only"
        onChange={(e) => handleAttachFile(e, "inspect")}
      />

      <div className="flex flex-col w-full space-y-6 pb-12">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 font-mono tracking-wider uppercase text-muted-foreground">
              <span>Financial Ledger</span>
              <span className="text-muted-foreground/60 font-bold">/</span>
              <span>Accounting &amp; Reconciliation</span>
              <span className="text-muted-foreground/60 font-bold">/</span>
              <span className="font-bold text-primary">Journal Entries</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-high text-[11px] font-mono text-on-surface-variant font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                ClickHouse Real-time: 0.82ms
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high text-[11px] font-mono text-tertiary font-semibold">
                <PortalIcon name="verified_user" className="text-[13px]" />
                WORM Immutable
              </span>
            </div>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-headline text-2xl lg:text-3xl font-bold tracking-tight text-on-surface">
                Journal Entries &amp; Adjustments
              </h1>
              <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
                Manual adjustments, accruals, deferrals, and dual-control reconciliation entries to the general ledger. All postings are cryptographically sealed.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors shadow-sm"
                id="btn-export-csv"
                type="button"
                onClick={() => {
                  exportToCsv(
                    filteredEntries,
                    [
                      { key: "reference", header: "Reference" },
                      { key: "date", header: "Date", value: (e) => `${e.dateLabel} ${e.timeLabel}` },
                      { key: "title", header: "Description" },
                      { key: "debit", header: "Debit Account", value: (e) => `${e.debitCode} ${e.debitName}` },
                      { key: "credit", header: "Credit Account", value: (e) => `${e.creditCode} ${e.creditName}` },
                      { key: "amount", header: "Amount (USD)", value: (e) => e.amount.toFixed(2) },
                      { key: "type", header: "Type" },
                      { key: "status", header: "Status" },
                      { key: "makerName", header: "Maker" },
                      { key: "approverLabel", header: "Approver" },
                    ],
                    "journal-entries-ledger.csv",
                  );
                  recordAudit("journal.entries.export", { rows: filteredEntries.length });
                  toast({ title: "Journal CSV Exported", description: `Exported ${filteredEntries.length} general ledger entries.` });
                }}
              >
                <PortalIcon name="download" className="text-[18px] text-muted-foreground" />
                <span>Export CSV</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary-container transition-colors shadow-sm"
                id="btn-new-entry"
                type="button"
                onClick={openCreateDrawer}
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                <span>+ New Entry</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-mono uppercase tracking-wide">
            <span className="px-2.5 py-1 rounded-md bg-secondary-container text-on-secondary-container font-bold flex items-center gap-1">
              <PortalIcon name="gavel" className="text-[12px]" />
              GAAP ASC 250 // ASC 606
            </span>
            <span className="px-2.5 py-1 rounded-md bg-surface-container-high text-on-surface-variant font-bold flex items-center gap-1">
              <PortalIcon name="lock" className="text-[12px]" />
              SEC RULE 17A-4 WORM AUDIT
            </span>
            <span className="px-2.5 py-1 rounded-md bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold flex items-center gap-1">
              <PortalIcon name="security" className="text-[12px]" />
              DUAL-CONTROL POLICY ENFORCED (&gt; $10,000.00)
            </span>
            <span className="px-2.5 py-1 rounded-md bg-surface-container text-muted-foreground font-medium">
              LEDGER STATE: BALANCED (Δ = $0.00)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Pending Approval</span>
              <PortalIcon name="hourglass_top" className="text-tertiary text-[18px]" />
            </div>
            <div>
              <div className="text-xl font-bold font-headline text-on-surface tracking-tight">
                {kpis.pendingCount} {kpis.pendingCount === 1 ? "Entry" : "Entries"}
              </div>
              <div className="text-xs font-mono font-semibold text-muted-foreground">
                ${kpis.pendingSum.toLocaleString("en-US", { minimumFractionDigits: 2 })} Total
              </div>
            </div>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-on-tertiary-fixed-variant bg-tertiary-fixed px-2 py-0.5 rounded">
                <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse" />
                {kpis.dualControlCount} Dual-Control Sign-offs
              </span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Posted Today</span>
              <PortalIcon name="task_alt" className="text-primary text-[18px]" />
            </div>
            <div>
              <div className="text-xl font-bold font-headline text-on-surface tracking-tight">
                {kpis.postedCount} Entries
              </div>
              <div className="text-xs font-mono font-semibold text-muted-foreground">
                ${kpis.postedSum.toLocaleString("en-US", { minimumFractionDigits: 2 })} Total
              </div>
            </div>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary-foreground-fixed-variant bg-primary-fixed px-2 py-0.5 rounded">
                <PortalIcon name="balance" className="text-[11px]" />
                100% Balanced Δ = $0.00
              </span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Reversed (30d)</span>
              <PortalIcon name="replay" className="text-error text-[18px]" />
            </div>
            <div>
              <div className="text-xl font-bold font-headline text-on-surface tracking-tight">
                {kpis.reversedCount} {kpis.reversedCount === 1 ? "Entry" : "Entries"}
              </div>
              <div className="text-xs font-mono font-semibold text-muted-foreground">
                ${kpis.reversedSum.toLocaleString("en-US", { minimumFractionDigits: 2 })} Contra
              </div>
            </div>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-on-secondary-container bg-secondary-container px-2 py-0.5 rounded">
                <PortalIcon name="history_edu" className="text-[11px]" />
                All WORM memo bound
              </span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Avg Approval Time</span>
              <PortalIcon name="speed" className="text-primary text-[18px]" />
            </div>
            <div>
              <div className="text-xl font-bold font-headline text-on-surface tracking-tight">2.4 Hours</div>
              <div className="text-xs font-mono font-semibold text-muted-foreground">Median: 1.1h</div>
            </div>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary-foreground-fixed-variant bg-primary-fixed px-2 py-0.5 rounded">
                <PortalIcon name="check_circle" className="text-[11px]" />
                SLA: &lt; 4.0 Hours (Nominal)
              </span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Largest Pending</span>
              <PortalIcon name="warning" className="text-tertiary text-[18px]" />
            </div>
            <div>
              <div className="text-xl font-bold font-headline text-on-surface tracking-tight">
                {kpis.largestPending
                  ? `$${kpis.largestPending.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                  : "$0.00"}
              </div>
              <div className="text-xs font-mono font-semibold text-muted-foreground">
                {kpis.largestPending ? `Ref: ${kpis.largestPending.reference}` : "Queue Cleared"}
              </div>
            </div>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-tertiary-container bg-surface-container-highest px-2 py-0.5 rounded truncate max-w-full">
                {kpis.largestPending ? kpis.largestPending.title : "No Dual-Control Holds"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-surface-container-low p-5 space-y-4 shadow-sm" id="dual-control-banner">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start md:items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
                <PortalIcon name="shield" className="text-[20px]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-sm tracking-wide uppercase text-on-surface">
                    Dual-Control Desk Approval Required
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-tertiary text-on-tertiary">
                    {pendingQueue.length} PENDING SIGN-OFF
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Under SOX 404 &amp; FINRA Rule 4511, manual adjustments exceeding $10,000.00 USD require an independent second-tier financial officer authorization.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end md:self-auto">
              <span className="text-xs font-mono font-medium text-muted-foreground">
                Total pending:{" "}
                <strong className="text-on-surface font-bold">
                  ${kpis.pendingSum.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </strong>
              </span>
            </div>
          </div>

          {pendingQueue.length === 0 ? (
            <div className="p-4 rounded-lg bg-surface-container text-xs text-primary font-semibold flex items-center gap-2">
              <PortalIcon name="verified" className="text-[18px]" />
              <span>All dual-control journal entries have been reviewed and settled.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 pt-1">
              {pendingQueue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg bg-surface-container p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-surface-container-high transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary bg-primary-fixed/60 px-2 py-0.5 rounded">
                        {item.reference}
                      </span>
                      <span className="text-xs font-bold text-on-surface">{item.title}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                      <span className="bg-surface-container-highest px-2 py-0.5 rounded text-[11px]">
                        {item.debitCode} {item.debitName}
                      </span>
                      <PortalIcon name="arrow_forward" className="text-[13px]" />
                      <span className="bg-surface-container-highest px-2 py-0.5 rounded text-[11px]">
                        {item.creditCode} {item.creditName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0">
                    <div className="text-end">
                      <span className="font-mono text-sm font-bold text-on-surface">
                        ${item.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                      <div className="text-[10px] text-muted-foreground">
                        Maker: {item.makerName} ({item.makerRole})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectId(item.id)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-surface-container-highest text-on-surface hover:bg-surface-dim transition-colors"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectEntry(item)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-error-container text-destructive-foreground-container hover:opacity-80 transition-colors"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveEntry(item)}
                        className="px-3 py-1 text-xs font-bold rounded-lg bg-primary text-primary-foreground hover:bg-primary-container transition-colors shadow-sm"
                      >
                        Approve &amp; Post
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[240px] max-w-sm flex-1">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-outline text-[18px]" />
              <input
                className="w-full bg-surface-container ps-9 pe-3 py-2 text-xs rounded-lg text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
                id="table-search"
                placeholder="Search reference, description, account code or maker..."
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="relative">
              <select
                className="bg-surface-container text-xs text-on-surface py-2 ps-3 pe-8 rounded-lg appearance-none font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                id="filter-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "all" | EntryStatus);
                  setPage(1);
                }}
              >
                <option value="all">All Statuses ({entries.length})</option>
                <option value="Pending Approval">
                  Pending Approval ({entries.filter((e) => e.status === "Pending Approval").length})
                </option>
                <option value="Posted">Posted ({entries.filter((e) => e.status === "Posted").length})</option>
                <option value="Reversed">Reversed ({entries.filter((e) => e.status === "Reversed").length})</option>
                <option value="Draft">Draft ({entries.filter((e) => e.status === "Draft").length})</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-outline text-[16px] pointer-events-none" />
            </div>
            <div className="relative">
              <select
                className="bg-surface-container text-xs text-on-surface py-2 ps-3 pe-8 rounded-lg appearance-none font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                id="filter-type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as "all" | EntryType);
                  setPage(1);
                }}
              >
                <option value="all">All Types</option>
                <option value="Manual Adjustment">Manual Adjustment</option>
                <option value="Accrual">Accrual</option>
                <option value="Deferral">Deferral</option>
                <option value="Correction">Correction</option>
                <option value="Reclassification">Reclassification</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-outline text-[16px] pointer-events-none" />
            </div>
            <div className="relative">
              <select
                className="bg-surface-container text-xs text-on-surface py-2 ps-3 pe-8 rounded-lg appearance-none font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                id="filter-account"
                value={accountFilter}
                onChange={(e) => {
                  setAccountFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All GL Accounts</option>
                {GL_ACCOUNT_OPTIONS.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} ({acc.name})
                  </option>
                ))}
              </select>
              <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-outline text-[16px] pointer-events-none" />
            </div>
            <button
              type="button"
              onClick={() => {
                setDateWindowIdx((i) => (i + 1) % DATE_WINDOWS.length);
                setPage(1);
              }}
              className="inline-flex items-center gap-2 bg-surface-container px-3 py-2 rounded-lg text-xs font-medium text-on-surface cursor-pointer hover:bg-surface-container-high transition-colors"
            >
              <PortalIcon name="calendar_today" className="text-[16px] text-muted-foreground" />
              <span>{DATE_WINDOWS[dateWindowIdx]}</span>
              <PortalIcon name="arrow_drop_down" className="text-[14px] text-outline" />
            </button>
          </div>
          <div className="flex items-center justify-between lg:justify-end gap-3 text-xs text-muted-foreground shrink-0 pt-1 lg:pt-0">
            <span className="font-mono text-[11px] bg-surface-container px-2.5 py-1 rounded">Batch: GL-2025-05-BATCH</span>
            <span className="font-semibold text-on-surface" id="active-count">
              Showing {filteredEntries.length} of {entries.length} entries
            </span>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs text-on-surface" id="journal-entries-table">
              <thead className="bg-surface-container font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Date (UTC)</th>
                  <th className="px-4 py-3 font-semibold">Description &amp; Memo</th>
                  <th className="px-4 py-3 font-semibold">Debit Account</th>
                  <th className="px-4 py-3 font-semibold">Credit Account</th>
                  <th className="px-4 py-3 font-semibold text-end">Amount</th>
                  <th className="px-4 py-3 font-semibold text-center">Type</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                  <th className="px-4 py-3 font-semibold">Created By</th>
                  <th className="px-4 py-3 font-semibold">Approved By</th>
                  <th className="px-4 py-3 font-semibold text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {pagedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-xs text-muted-foreground">
                      No journal entries match the selected filters.
                    </td>
                  </tr>
                ) : (
                  pagedEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-surface-container/60 transition-colors group">
                      <td className="px-4 py-3 font-mono font-bold text-primary">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectId(entry.id)}
                            className={`hover:underline ${entry.status === "Reversed" ? "line-through text-muted-foreground" : ""}`}
                          >
                            {entry.reference}
                          </button>
                          {entry.status === "Draft" && (
                            <span className="text-[9px] font-mono bg-surface-container px-1 py-0.5 rounded text-muted-foreground font-bold">
                              DRAFT
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyText(entry.reference, "Reference")}
                            className="text-outline hover:text-primary transition-colors opacity-60 group-hover:opacity-100"
                            title="Copy Reference"
                          >
                            <PortalIcon name="content_copy" className="text-[13px]" />
                          </button>
                        </div>
                        {entry.contraRef && (
                          <span className="text-[9px] font-mono text-error font-bold block">{entry.contraRef}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                        <div>{entry.dateLabel}</div>
                        <div className="text-[10px] text-outline">{entry.timeLabel}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-bold text-on-surface truncate">{entry.title}</div>
                        <div className="text-[11px] text-muted-foreground truncate">{entry.subtitle}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[11px] font-semibold text-on-surface">{entry.debitCode}</div>
                        <div className="text-[10px] text-muted-foreground truncate">{entry.debitName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[11px] font-semibold text-on-surface">{entry.creditCode}</div>
                        <div className="text-[10px] text-muted-foreground truncate">{entry.creditName}</div>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold text-sm ${
                          entry.status === "Reversed" ? "text-muted-foreground line-through" : "text-on-surface"
                        }`}
                      >
                        ${entry.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container-high text-on-surface-variant">
                          {entry.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {entry.status === "Pending Approval" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed-variant">
                            <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse" />
                            Pending Approval
                          </span>
                        )}
                        {entry.status === "Posted" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                            <PortalIcon name="check" className="text-[12px]" />
                            Posted
                          </span>
                        )}
                        {entry.status === "Reversed" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-error-container text-destructive-foreground-container">
                            <PortalIcon name="replay" className="text-[12px]" />
                            Reversed
                          </span>
                        )}
                        {entry.status === "Draft" && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-surface-container-highest text-muted-foreground">
                            <span className="w-1.5 h-1.5 rounded-full bg-outline" />
                            Draft
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-surface-container-highest flex items-center justify-center text-[10px] font-bold text-on-surface">
                            {entry.makerInitials}
                          </div>
                          <div>
                            <div className="text-xs font-semibold leading-tight">{entry.makerName}</div>
                            <div className="text-[10px] text-muted-foreground">{entry.makerRole}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {entry.status === "Pending Approval" ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-tertiary bg-tertiary-fixed/60 px-2 py-0.5 rounded">
                            {entry.approverLabel}
                          </span>
                        ) : entry.status === "Draft" ? (
                          <span className="text-[10px] font-mono text-outline font-medium italic">
                            {entry.approverLabel}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs text-on-surface font-medium">
                            <PortalIcon
                              name={entry.status === "Reversed" ? "cancel" : "verified"}
                              className={`text-[14px] ${entry.status === "Reversed" ? "text-outline" : "text-primary"}`}
                            />
                            <span>{entry.approverLabel}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="flex items-center justify-end gap-1">
                          {entry.status === "Pending Approval" && (
                            <>
                              <button
                                type="button"
                                onClick={() => setInspectId(entry.id)}
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="View Sheet"
                              >
                                <PortalIcon name="visibility" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveEntry(entry)}
                                className="p-1 rounded hover:bg-primary-fixed text-primary"
                                title="Approve Entry"
                              >
                                <PortalIcon name="check_circle" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectEntry(entry)}
                                className="p-1 rounded hover:bg-error-container text-error"
                                title="Reject Entry"
                              >
                                <PortalIcon name="cancel" className="text-[16px]" />
                              </button>
                            </>
                          )}
                          {entry.status === "Posted" && (
                            <>
                              <button
                                type="button"
                                onClick={() => setInspectId(entry.id)}
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="View Voucher"
                              >
                                <PortalIcon name="visibility" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReversePosted(entry)}
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-error"
                                title="Reverse Entry (Contra)"
                              >
                                <PortalIcon name="undo" className="text-[16px]" />
                              </button>
                            </>
                          )}
                          {entry.status === "Reversed" && (
                            <button
                              type="button"
                              onClick={() => setInspectId(entry.id)}
                              className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                              title="View Audit Trail"
                            >
                              <PortalIcon name="visibility" className="text-[16px]" />
                            </button>
                          )}
                          {entry.status === "Draft" && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditDraft(entry)}
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="Edit Draft"
                              >
                                <PortalIcon name="edit" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSubmitDraft(entry)}
                                className="p-1 rounded hover:bg-primary-fixed text-primary"
                                title="Submit for Approval"
                              >
                                <PortalIcon name="send" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDiscardDraft(entry)}
                                className="p-1 rounded hover:bg-error-container text-error"
                                title="Discard Draft"
                              >
                                <PortalIcon name="delete" className="text-[16px]" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-surface-container flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span>
                Showing {(clampedPage - 1) * PAGE_SIZE + (filteredEntries.length ? 1 : 0)} to{" "}
                {Math.min(clampedPage * PAGE_SIZE, filteredEntries.length)} of {filteredEntries.length} records
              </span>
              <span className="text-outline font-bold">•</span>
              <span className="text-on-surface font-semibold">
                Total Filtered Volume: ${filteredVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                disabled={clampedPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-surface-container-high text-muted-foreground hover:bg-surface-container-highest transition-colors disabled:opacity-40"
              >
                <PortalIcon name="chevron_left" className="text-[14px]" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    p === clampedPage
                      ? "bg-primary text-primary-foreground font-bold"
                      : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-medium"
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                disabled={clampedPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded bg-surface-container-high text-muted-foreground hover:bg-surface-container-highest transition-colors disabled:opacity-40"
              >
                <PortalIcon name="chevron_right" className="text-[14px]" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground">
          <div className="flex items-center gap-2">
            <PortalIcon name="verified" className="text-primary text-[15px]" />
            <span>SEC Rule 17a-4 Electronic Records Attestation // SHA-256 Merkle root 0x4a7e91d8820c4e1a0b3f8...b820</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-primary font-bold">Zero Ledger Imbalance</span>
            <span className="text-outline">|</span>
            <span>Daily Checksum: PASS</span>
          </div>
        </div>
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-inverse-surface/40 backdrop-blur-sm transition-opacity duration-300"
          id="journal-entry-modal-backdrop"
          onClick={() => setCreateOpen(false)}
        >
          <div
            aria-labelledby="modal-headline"
            aria-modal="true"
            className="w-full max-w-[680px] h-full bg-surface-container-lowest shadow-2xl flex flex-col justify-between overflow-hidden rounded-s-2xl relative"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-7 pt-6 pb-4 bg-surface-container-lowest z-10 flex-shrink-0">
              <div className="flex items-center justify-between pb-3">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                  </span>
                  <span>General Ledger</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>Manual Posting &amp; Adjustment</span>
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors"
                  title="Close sheet (Esc)"
                  type="button"
                  onClick={() => setCreateOpen(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight" id="modal-headline">
                {editingEntryId ? "Edit Draft Journal Entry" : "Create Journal Entry"}
              </h2>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Post balancing debits and credits to general ledger chart of accounts with automated WORM audit trails.
              </p>
              <div className="flex items-center gap-2 mt-4 pt-1 overflow-x-auto pb-1">
                {(["Manual Adjustment", "Accrual", "Deferral", "Reclassification", "Correction"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormType(t)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      formType === t
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-7 py-4 overflow-y-auto space-y-6 flex-1 text-on-surface text-xs">
              <div className="bg-surface-container-low p-4 rounded-xl space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Entry Date (UTC)</label>
                    <input
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-lg text-xs text-on-surface font-semibold focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                      type="text"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Reference No.</label>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-secondary-container text-on-secondary-container">
                        Auto-generated
                      </span>
                    </div>
                    <input
                      className="w-full bg-surface-container-lowest px-3 py-2 font-mono font-bold text-xs text-on-surface rounded-lg shadow-sm focus:outline-none"
                      type="text"
                      value={formReference}
                      onChange={(e) => setFormReference(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Base Currency</label>
                    <div className="bg-surface-container-lowest px-3 py-2 rounded-lg text-xs font-semibold text-on-surface flex items-center justify-between shadow-sm">
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full bg-tertiary-fixed flex items-center justify-center text-[10px] font-bold text-on-tertiary-fixed">
                          $
                        </span>
                        <span>USD — US Dollar</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-bold">Fixed</span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Reversal Schedule</label>
                    <select
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-lg text-xs font-medium text-on-surface shadow-sm focus:outline-none"
                      value={formReversalSchedule}
                      onChange={(e) => setFormReversalSchedule(e.target.value)}
                    >
                      <option>Do not reverse (Permanent)</option>
                      <option>Auto-reverse next month (Accrual)</option>
                      <option>Quarter-end auto-reversal</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      Description / Narrative (Required)
                    </label>
                    <span className="text-[10px] text-outline">SEC Rule 17a-4 Binding</span>
                  </div>
                  <input
                    className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-lg text-xs font-semibold text-on-surface focus:outline-none focus:bg-surface-bright shadow-sm"
                    placeholder="Enter transaction purpose..."
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    Regulatory &amp; Accounting Category
                  </label>
                  <select
                    className="w-full bg-surface-container-low px-3.5 py-2 rounded-lg text-xs font-semibold text-on-surface focus:outline-none shadow-sm"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                  >
                    <option>Operating Expense Allocation (ASC 250)</option>
                    <option>Intercompany Transfer (Securities Sub-entity)</option>
                    <option>Prop Trading Margin Adjustment (FINRA 4210)</option>
                    <option>FX Hedging Reclassification</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold font-headline text-on-surface tracking-tight">Ledger Line Items</span>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] font-bold text-muted-foreground">
                      {formLines.length} Lines
                    </span>
                  </div>
                  <span className="text-[11px] text-primary font-bold flex items-center gap-1">
                    <PortalIcon name="lock" className="text-[14px]" />
                    Strict Double-Entry
                  </span>
                </div>
                <div className="rounded-xl overflow-hidden shadow-sm bg-surface-container-low">
                  <div className="grid grid-cols-12 bg-surface-container-high/70 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <div className="col-span-4">GL Account</div>
                    <div className="col-span-3">Line Memo</div>
                    <div className="col-span-2 text-end">Debit ($)</div>
                    <div className="col-span-2 text-end">Credit ($)</div>
                    <div className="col-span-1 text-end">Del</div>
                  </div>
                  {formLines.map((line, idx) => (
                    <div
                      key={line.id}
                      className={`grid grid-cols-12 gap-1.5 items-center px-3 py-2 text-xs ${
                        idx % 2 === 0 ? "bg-surface-container-lowest" : "bg-surface-container-low/40"
                      }`}
                    >
                      <div className="col-span-4">
                        <select
                          value={line.accountCode}
                          onChange={(e) => {
                            const acc = GL_ACCOUNT_OPTIONS.find((o) => o.code === e.target.value);
                            setFormLines((prev) =>
                              prev.map((l) =>
                                l.id === line.id
                                  ? { ...l, accountCode: e.target.value, accountName: acc?.name ?? l.accountName }
                                  : l,
                              ),
                            );
                          }}
                          className="w-full bg-surface-container-low px-2 py-1.5 rounded text-[11px] font-semibold text-on-surface"
                        >
                          {GL_ACCOUNT_OPTIONS.map((acc) => (
                            <option key={acc.code} value={acc.code}>
                              {acc.code} · {acc.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          value={line.memo}
                          onChange={(e) =>
                            setFormLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, memo: e.target.value } : l)),
                            )
                          }
                          className="w-full bg-surface-container-low px-2 py-1.5 rounded text-[11px] text-on-surface"
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          value={line.debit || ""}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setFormLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, debit: val, credit: val > 0 ? 0 : l.credit } : l)),
                            );
                          }}
                          placeholder="0.00"
                          className="w-full bg-surface-container-low px-2 py-1.5 rounded font-mono font-bold text-end text-[11px]"
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          value={line.credit || ""}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setFormLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, credit: val, debit: val > 0 ? 0 : l.debit } : l)),
                            );
                          }}
                          placeholder="0.00"
                          className="w-full bg-surface-container-low px-2 py-1.5 rounded font-mono font-bold text-end text-[11px]"
                        />
                      </div>
                      <div className="col-span-1 text-end">
                        <button
                          type="button"
                          disabled={formLines.length <= 2}
                          onClick={() => setFormLines((prev) => prev.filter((l) => l.id !== line.id))}
                          className="p-1 text-muted-foreground hover:text-error disabled:opacity-30"
                          title="Remove Line"
                        >
                          <PortalIcon name="delete" className="text-[14px]" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="p-2.5 bg-surface-container-lowest flex items-center justify-between">
                    <button
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-primary hover:bg-surface-container-low transition-colors"
                      type="button"
                      onClick={handleAddLineItem}
                    >
                      <PortalIcon name="add_circle" className="text-[16px]" />
                      <span>+ Add Line Item</span>
                    </button>
                    <span className="text-[10px] text-muted-foreground font-medium italic">Rule: Min. 2 accounts required</span>
                  </div>
                  <div className="p-3 bg-surface-container-high flex items-center justify-between">
                    <div className="flex items-center gap-4 text-xs font-mono">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block font-body">
                          Total Debits
                        </span>
                        <span className="font-bold text-on-surface">
                          ${formTotals.debitTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="h-6 w-[1px] bg-border/50" />
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block font-body">
                          Total Credits
                        </span>
                        <span className="font-bold text-on-surface">
                          ${formTotals.creditTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${
                        formTotals.balanced ? "bg-primary/10 text-primary" : "bg-error-container text-error"
                      }`}
                    >
                      <PortalIcon name={formTotals.balanced ? "verified" : "warning"} className="text-[18px]" />
                      <div className="text-end">
                        <span className="text-[11px] font-bold block leading-none">
                          {formTotals.balanced
                            ? "Balanced ($0.00 Delta)"
                            : `Imbalance ($${formTotals.delta.toFixed(2)})`}
                        </span>
                        <span className="text-[9px] text-muted-foreground font-medium leading-none">
                          {formTotals.balanced ? "Ready for verification" : "Debits must equal Credits"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-tertiary-fixed/40 p-4 rounded-xl flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-tertiary text-on-tertiary flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
                  <PortalIcon name="gavel" className="text-[18px]" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-headline font-bold text-xs text-on-surface">
                      {formTotals.debitTotal > 10000 ? "Dual-Control Sign-Off Enforced" : "Single-Control Auto-Approval"}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-tertiary-container text-on-tertiary-container uppercase">
                      {formTotals.debitTotal > 10000 ? "> $10,000.00 USD" : "<= $10,000.00 USD"}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant leading-relaxed">
                    {formTotals.debitTotal > 10000
                      ? "Because total debits exceed $10,000.00 USD, this entry stages under Pending Approval until second-tier controller authorization."
                      : "Debits are within $10,000.00 threshold and will auto-post cleanly upon submission."}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    Supporting Documentation (WORM SEC 17a-4)
                  </label>
                  <button
                    type="button"
                    onClick={() => createFileRef.current?.click()}
                    className="text-[11px] text-primary font-semibold flex items-center gap-1 hover:underline"
                  >
                    <PortalIcon name="upload_file" className="text-[14px]" />
                    Attach File
                  </button>
                </div>
                {formAttachments.map((att) => (
                  <div key={att.id} className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded bg-secondary-container text-on-secondary-container flex items-center justify-center flex-shrink-0">
                        <PortalIcon name={att.kind === "csv" ? "table_chart" : "picture_as_pdf"} className="text-[16px]" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-on-surface truncate">{att.name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{att.size}</div>
                      </div>
                    </div>
                    <button
                      className="text-muted-foreground hover:text-error transition-colors p-1"
                      title="Remove attachment"
                      type="button"
                      onClick={() => setFormAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                    >
                      <PortalIcon name="delete" className="text-[16px]" />
                    </button>
                  </div>
                ))}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                    Maker Notes / Auditor Memo
                  </label>
                  <textarea
                    className="w-full bg-surface-container-low p-3 rounded-lg text-xs text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-bright shadow-sm resize-none"
                    placeholder="Add regulatory justification..."
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-lowest shadow-[0_-4px_12px_rgba(46,50,48,0.04)] flex items-center justify-between gap-4 z-10 flex-shrink-0">
              <div className="flex items-center gap-2">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container-low transition-colors"
                  type="button"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-primary bg-primary/10 hover:bg-primary/15 transition-colors"
                  type="button"
                  onClick={() => handleSaveCreateDrawer("draft")}
                >
                  Save as Draft
                </button>
              </div>
              <button
                className="px-6 py-2.5 rounded-xl text-xs font-bold text-primary-foreground bg-primary hover:opacity-95 shadow-md flex items-center gap-2 transition-transform active:scale-98"
                type="button"
                onClick={() => handleSaveCreateDrawer("submit")}
              >
                <span>
                  Submit for Approval (${formTotals.debitTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })})
                </span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {inspectedEntry && (
        <div
          className="fixed inset-0 bg-inverse-surface/30 backdrop-blur-[3px] z-50 transition-opacity duration-300 flex justify-end"
          id="sheet-backdrop"
          onClick={() => setInspectId(null)}
        >
          <aside
            className="w-full max-w-[690px] h-screen bg-surface-container-lowest shadow-2xl flex flex-col justify-between overflow-hidden rounded-s-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-8 pt-6 pb-5 bg-surface-container-low shrink-0 shadow-sm relative">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary text-primary-foreground tracking-wider uppercase">
                    SEC Rule 17a-4
                  </span>
                  <span className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase font-label">
                    Voucher Inspection // Immutable WORM Ledger
                  </span>
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center justify-center transition-colors shadow-sm"
                  id="close-sheet-btn"
                  title="Close Panel"
                  type="button"
                  onClick={() => setInspectId(null)}
                >
                  <PortalIcon name="close" className="text-[19px]" />
                </button>
              </div>
              <div className="flex items-baseline justify-between gap-3 mb-2">
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                  Journal Entry {inspectedEntry.reference}
                </h2>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant text-xs font-bold shadow-sm shrink-0">
                  <PortalIcon
                    name={inspectedEntry.status === "Posted" ? "verified" : "hourglass_top"}
                    className="text-[15px]"
                  />
                  <span>{inspectedEntry.status}</span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
                Originated by <span className="font-semibold text-on-surface">{inspectedEntry.makerName}</span> (
                {inspectedEntry.makerRole}) on{" "}
                <span className="font-mono text-on-surface">
                  {inspectedEntry.dateLabel} · {inspectedEntry.timeLabel}
                </span>
              </p>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container text-xs font-mono">
                <div className="flex items-center gap-2 truncate">
                  <PortalIcon name="verified_user" className="text-[16px] text-primary" />
                  <span className="text-muted-foreground text-[11px]">HASH:</span>
                  <span className="font-bold text-on-surface truncate" id="voucher-hash">
                    {inspectedEntry.wormHash}
                  </span>
                </div>
                <button
                  type="button"
                  className="ms-3 px-2 py-1 bg-surface-container-lowest hover:bg-surface text-muted-foreground hover:text-on-surface rounded text-[10px] font-bold uppercase tracking-wider shrink-0 transition-all shadow-sm"
                  onClick={() => handleCopyText(inspectedEntry.wormHash, "WORM Hash")}
                >
                  Copy Hash
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-surface-container-low rounded-xl">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Voucher Amount</div>
                  <div className="font-headline font-bold text-lg text-on-surface leading-tight">
                    ${inspectedEntry.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                  <span className="text-[10px] text-muted-foreground font-medium">USD Settlement</span>
                </div>
                <div className="p-3.5 bg-primary-fixed/30 rounded-xl">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground-fixed-variant mb-1">
                    Ledger State
                  </div>
                  <div className="font-headline font-bold text-lg text-primary leading-tight">Balanced</div>
                  <span className="text-[10px] text-primary font-mono font-semibold">Δ = $0.00 (OK)</span>
                </div>
                <div className="p-3.5 bg-surface-container-low rounded-xl">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Entry Class</div>
                  <div className="font-headline font-bold text-sm text-on-surface leading-snug mt-0.5">
                    {inspectedEntry.type}
                  </div>
                  <span className="text-[10px] text-muted-foreground">{inspectedEntry.reversalSchedule.split("(")[0].trim()}</span>
                </div>
                <div className="p-3.5 bg-secondary-container/60 rounded-xl">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-on-secondary-container mb-1">
                    Policy Mandate
                  </div>
                  <div className="font-headline font-bold text-sm text-on-secondary-fixed leading-snug mt-0.5">
                    {inspectedEntry.amount > 10000 ? "Dual-Key SOX" : "Standard Control"}
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {inspectedEntry.amount > 10000 ? "Threshold > $10k" : "<= $10k Tier"}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-base text-on-surface">Subledger Double-Entry Posting</h3>
                  <div className="flex items-center gap-1.5 text-xs text-primary font-semibold">
                    <PortalIcon name="balance" className="text-[16px]" />
                    <span>Zero Imbalance Enforced</span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {inspectedEntry.lines.map((line) => (
                    <div
                      key={line.id}
                      className="p-4 bg-surface-container-low rounded-xl flex items-start justify-between gap-4 shadow-sm"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold font-mono uppercase ${
                              line.debit > 0 ? "bg-primary text-primary-foreground" : "bg-tertiary text-on-tertiary"
                            }`}
                          >
                            {line.debit > 0 ? "DEBIT" : "CREDIT"}
                          </span>
                          <span className="font-mono text-xs font-bold text-on-surface">{line.accountCode}</span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="text-xs font-bold text-on-surface">{line.accountName}</span>
                        </div>
                        <div className="text-[11px] font-mono text-muted-foreground">
                          Subledger Ref: <span className="text-on-surface font-semibold">{line.memo}</span>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div
                          className={`font-headline font-bold text-lg ${
                            line.debit > 0 ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {line.debit > 0
                            ? `+$${line.debit.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                            : `-$${line.credit.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="p-3.5 bg-surface-container rounded-xl text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-on-surface text-[11px] uppercase tracking-wide">
                    <PortalIcon name="info" className="text-[15px] text-tertiary" />
                    Operator Reconciliation Context
                  </div>
                  <p className="text-muted-foreground leading-relaxed ps-5">{inspectedEntry.notes}</p>
                </div>
              </div>

              <div className="space-y-2.5 pb-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-sm text-on-surface">
                    Supporting Audit Attachments ({inspectedEntry.attachments.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => inspectFileRef.current?.click()}
                    className="text-[11px] text-primary font-semibold hover:underline flex items-center gap-1"
                  >
                    <PortalIcon name="upload_file" className="text-[14px]" />
                    Add Attachment
                  </button>
                </div>
                {inspectedEntry.attachments.length === 0 ? (
                  <p className="text-xs text-muted-foreground bg-surface-container-low p-3 rounded-xl">
                    No files attached yet. Upload reconciliation proof for SEC 17a-4 retention.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {inspectedEntry.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => {
                          downloadVoucherDocument(inspectedEntry);
                          toast({ title: `Downloaded ${att.name}`, description: "WORM evidence bundle saved." });
                        }}
                        className="p-3 bg-surface-container rounded-xl flex items-center justify-between hover:bg-surface-container-high transition-colors text-start group"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center shrink-0 ${
                              att.kind === "csv" ? "text-primary" : "text-error"
                            }`}
                          >
                            <PortalIcon name={att.kind === "csv" ? "table_chart" : "picture_as_pdf"} className="text-[18px]" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-on-surface truncate group-hover:text-primary transition-colors">
                              {att.name}
                            </div>
                            <div className="text-[10px] text-muted-foreground">{att.size}</div>
                          </div>
                        </div>
                        <PortalIcon name="download" className="text-muted-foreground text-[17px] group-hover:text-on-surface" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 bg-surface-container-low shrink-0 shadow-lg flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                  id="close-sheet-footer"
                  type="button"
                  onClick={() => setInspectId(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadVoucherDocument(inspectedEntry);
                    toast({ title: "Voucher Exported", description: `${inspectedEntry.reference} printable packet downloaded.` });
                  }}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container flex items-center gap-1.5 transition-colors"
                >
                  <PortalIcon name="print" className="text-[16px]" />
                  <span>Print Voucher</span>
                </button>
              </div>
              {inspectedEntry.status === "Pending Approval" ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-error bg-error-container/40 hover:bg-error-container transition-all flex items-center gap-1.5"
                    onClick={() => handleRejectEntry(inspectedEntry)}
                  >
                    <PortalIcon name="cancel" className="text-[16px]" />
                    <span>Reject Voucher</span>
                  </button>
                  <button
                    type="button"
                    className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-95 shadow-md flex items-center gap-2 transition-all"
                    id="approve-post-btn"
                    onClick={() => handleApproveEntry(inspectedEntry)}
                  >
                    <PortalIcon name="verified" className="text-[17px]" />
                    <span>Approve &amp; Post to GL</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setInspectId(null)}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground"
                >
                  Done Inspecting
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
