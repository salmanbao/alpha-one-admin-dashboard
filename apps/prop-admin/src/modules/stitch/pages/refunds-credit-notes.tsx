"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type ReversalType = "Full Refund" | "Partial Refund" | "Credit Note";
type ReversalStatus = "Pending Approval" | "Approved" | "Completed" | "Disputed" | "Rejected";

interface RefundRecord {
  id: string;
  invoiceId: string;
  traderName: string;
  traderEmail: string;
  traderInitials: string;
  avatarBg: string;
  originalAmount: number;
  amount: number;
  type: ReversalType;
  reasonCategory: string;
  reasonTag: string;
  reasonDetail: string;
  status: ReversalStatus;
  initiatedDate: string;
  initiatedTime: string;
  initiator: string;
  initiatorInitials: string;
  makerRole: string;
  settlementRail: string;
  accountLabel: string;
  merkleRoot: string;
  notes: string;
}

const INITIAL_RECORDS: RefundRecord[] = [
  {
    id: "RF-2025-0142",
    invoiceId: "INV-98204",
    traderName: "Elena Althaus",
    traderEmail: "e.althaus@firm.ch",
    traderInitials: "EA",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    originalAmount: 7500,
    amount: 7500,
    type: "Full Refund",
    reasonCategory: "Duplicate Charge",
    reasonTag: "Stripe Error 409-IDEM",
    reasonDetail: "Challenge Double-Charge Glitch (Stripe duplicate trace)",
    status: "Pending Approval",
    initiatedDate: "2025-05-18",
    initiatedTime: "14:22:10 UTC",
    initiator: "Sarah J.",
    initiatorInitials: "SJ",
    makerRole: "Sarah Jenkins (Treasury)",
    settlementRail: "USD Wire (JPMC Fedwire)",
    accountLabel: "Prop Eval Step 2 · MT5-882049",
    merkleRoot: "0x9f2a4b88e1c6b5413348f075da3141f6bc1899147d31f242aa886e30bca2",
    notes: "Reconciled against Chase EOD MT940 daily batch (#B-20250517-91). Two discrete credits of $7,500.00 registered 1.2s apart.",
  },
  {
    id: "CN-2025-0089",
    invoiceId: "INV-97412",
    traderName: "Lukas Weber",
    traderEmail: "weber.l@berlin-capital.de",
    traderInitials: "LW",
    avatarBg: "bg-surface-container-highest text-on-surface",
    originalAmount: 5200,
    amount: 5200,
    type: "Credit Note",
    reasonCategory: "Service Disruption",
    reasonTag: "SLA-EOD-FIX",
    reasonDetail: "Platform Maintenance Downtime SLA Offset (EOD Fix)",
    status: "Pending Approval",
    initiatedDate: "2025-05-18",
    initiatedTime: "11:08:44 UTC",
    initiator: "David S.",
    initiatorInitials: "DS",
    makerRole: "David Sterling (FinOps)",
    settlementRail: "Vault Balance Credit",
    accountLabel: "Master Tier 100k · MT5-774102",
    merkleRoot: "0x4e11f90c22d4a718b22e8091cc5a399812df0a1932bb45180192ae301f11",
    notes: "Pre-authorized SLA credit note offsetting scheduled market feed maintenance window on May 16.",
  },
  {
    id: "RF-2025-0138",
    invoiceId: "INV-98011",
    traderName: "Matteo Rossi",
    traderEmail: "m.rossi@milano.it",
    traderInitials: "MR",
    avatarBg: "bg-primary-fixed text-primary-foreground-fixed-variant",
    originalAmount: 3000,
    amount: 1500,
    type: "Partial Refund",
    reasonCategory: "Good Faith SLA",
    reasonTag: "OPS-ESC-41",
    reasonDetail: "Goodwill Challenge Reset Fee Adjustment (Ops Escalation)",
    status: "Pending Approval",
    initiatedDate: "2025-05-18",
    initiatedTime: "09:15:32 UTC",
    initiator: "Marcus V.",
    initiatorInitials: "MV",
    makerRole: "Marcus Vance (CRO Desk)",
    settlementRail: "Stripe Merchant Card",
    accountLabel: "Challenge Retake · MT5-609412",
    merkleRoot: "0x7c8b2910aa34ef9921c44d82a183f00219ab43c88e1029384756abcd1234",
    notes: "50% partial fee reversal approved by Operations Desk after platform latency slip during London open.",
  },
  {
    id: "RF-2025-0135",
    invoiceId: "INV-97882",
    traderName: "Chen Wei",
    traderEmail: "c.wei@hk-hedge.com",
    traderInitials: "CW",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    originalAmount: 3000,
    amount: 3000,
    type: "Full Refund",
    reasonCategory: "Trader Request",
    reasonTag: "UNCOMMENCED",
    reasonDetail: "Uncommenced account cancellation within 14-day cooling window",
    status: "Approved",
    initiatedDate: "2025-05-17",
    initiatedTime: "18:40:02 UTC",
    initiator: "Desk Auto",
    initiatorInitials: "DA",
    makerRole: "Automated Cooling Desk",
    settlementRail: "USD Wire (HSBC HK)",
    accountLabel: "Standard 200k · MT5-512890",
    merkleRoot: "0x1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c",
    notes: "Zero trades executed on MT5-512890. Ready for final treasury settlement release.",
  },
  {
    id: "CN-2025-0085",
    invoiceId: "INV-96420",
    traderName: "Amara Okafor",
    traderEmail: "okafor.a@lagostrade.ng",
    traderInitials: "AO",
    avatarBg: "bg-primary-container text-primary-foreground-container",
    originalAmount: 2400,
    amount: 2400,
    type: "Credit Note",
    reasonCategory: "Good Faith SLA",
    reasonTag: "SLA-CREDIT",
    reasonDetail: "Promotional tier upgrade voucher conversion",
    status: "Completed",
    initiatedDate: "2025-05-17",
    initiatedTime: "14:12:18 UTC",
    initiator: "Sarah J.",
    initiatorInitials: "SJ",
    makerRole: "Sarah Jenkins (Treasury)",
    settlementRail: "Vault Balance Credit",
    accountLabel: "Pro 50k · MT5-491022",
    merkleRoot: "0x8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f",
    notes: "Credit posted to trader wallet ledger and balanced against GL #4200.",
  },
  {
    id: "RF-2025-0130",
    invoiceId: "INV-97102",
    traderName: "Sofia Lindqvist",
    traderEmail: "s.lindqvist@nordtrader.se",
    traderInitials: "SL",
    avatarBg: "bg-secondary-fixed text-on-secondary-fixed",
    originalAmount: 9950,
    amount: 9950,
    type: "Full Refund",
    reasonCategory: "Bank Reject",
    reasonTag: "SEPA-RET-AC04",
    reasonDetail: "SEPA beneficiary account closed; automatic return settled",
    status: "Completed",
    initiatedDate: "2025-05-16",
    initiatedTime: "16:04:12 UTC",
    initiator: "David S.",
    initiatorInitials: "DS",
    makerRole: "David Sterling (FinOps)",
    settlementRail: "SEPA Instant Reversal",
    accountLabel: "Institutional 250k · MT5-384920",
    merkleRoot: "0x3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b",
    notes: "Dual-control authorization completed May 16 at 17:10 UTC.",
  },
  {
    id: "RF-2025-0128",
    invoiceId: "INV-96850",
    traderName: "Liam Gallagher",
    traderEmail: "lgallagher@uktraders.co.uk",
    traderInitials: "LG",
    avatarBg: "bg-error-container text-destructive-foreground-container",
    originalAmount: 4800,
    amount: 4800,
    type: "Full Refund",
    reasonCategory: "Chargeback Alert",
    reasonTag: "CB-ETHOCA-481",
    reasonDetail: "Ethoca pre-dispute chargeback alert opened by card issuer",
    status: "Disputed",
    initiatedDate: "2025-05-15",
    initiatedTime: "10:55:01 UTC",
    initiator: "Desk Auto",
    initiatorInitials: "DA",
    makerRole: "Risk Dispute Engine",
    settlementRail: "Stripe Representment Hold",
    accountLabel: "100k Swing · MT5-290184",
    merkleRoot: "0x6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a",
    notes: "Trader passed KYC Level 3 and executed 42 trades prior to dispute. Representment evidence packet staged.",
  },
  {
    id: "CN-2025-0082",
    invoiceId: "INV-95410",
    traderName: "Julian Vance",
    traderEmail: "julian.v@vanceasset.com",
    traderInitials: "JV",
    avatarBg: "bg-surface-container-highest text-on-surface",
    originalAmount: 1200,
    amount: 1200,
    type: "Credit Note",
    reasonCategory: "Trader Request",
    reasonTag: "BREACH-POLICY",
    reasonDetail: "Requested credit after hard daily drawdown breach",
    status: "Rejected",
    initiatedDate: "2025-05-14",
    initiatedTime: "08:21:40 UTC",
    initiator: "Marcus V.",
    initiatorInitials: "MV",
    makerRole: "Marcus Vance (CRO Desk)",
    settlementRail: "Rejected — Policy Exclusion",
    accountLabel: "50k Eval · MT5-119042",
    merkleRoot: "0x2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f",
    notes: "Rejected: Account breached max daily loss limit (-5.2%) during CPI release.",
  },
  {
    id: "RF-2025-0124",
    invoiceId: "INV-95120",
    traderName: "Hana Takahashi",
    traderEmail: "h.takahashi@tokyoprop.jp",
    traderInitials: "HT",
    avatarBg: "bg-primary-fixed text-primary-foreground-fixed-variant",
    originalAmount: 2500,
    amount: 2500,
    type: "Full Refund",
    reasonCategory: "Duplicate Charge",
    reasonTag: "JPY-FX-DUPE",
    reasonDetail: "Duplicate checkout click during 3DS challenge timeout",
    status: "Completed",
    initiatedDate: "2025-05-12",
    initiatedTime: "04:18:55 UTC",
    initiator: "Sarah J.",
    initiatorInitials: "SJ",
    makerRole: "Sarah Jenkins (Treasury)",
    settlementRail: "Stripe JPY Reversal",
    accountLabel: "100k Eval · MT5-102944",
    merkleRoot: "0x5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f",
    notes: "Settled back to issuing card; 3DS log archived.",
  },
  {
    id: "CN-2025-0079",
    invoiceId: "INV-94800",
    traderName: "Daniel Mercer",
    traderEmail: "d.mercer@nyquant.us",
    traderInitials: "DM",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    originalAmount: 1800,
    amount: 900,
    type: "Credit Note",
    reasonCategory: "Service Disruption",
    reasonTag: "CME-FEED-LAG",
    reasonDetail: "Half-fee credit for NY4 bridge reconnect delay",
    status: "Completed",
    initiatedDate: "2025-05-10",
    initiatedTime: "19:05:11 UTC",
    initiator: "David S.",
    initiatorInitials: "DS",
    makerRole: "David Sterling (FinOps)",
    settlementRail: "Vault Balance Credit",
    accountLabel: "150k Futures · MT5-099124",
    merkleRoot: "0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f",
    notes: "Applied cleanly to next billing cycle.",
  },
];

const INVOICE_OPTIONS = [
  {
    invoiceId: "INV-98204",
    traderName: "Elena Althaus",
    traderEmail: "e.althaus@firm.ch",
    initials: "EA",
    tier: "Tier: Pro Scalper 100k Account • London Ops Desk",
    date: "May 12, 2025 • 14:22:09 UTC",
    rail: "USD Wire (JPMC Operating #4091)",
    total: 7500,
    trace: "STR-DUP-99124-JPMC",
  },
  {
    invoiceId: "INV-97412",
    traderName: "Lukas Weber",
    traderEmail: "weber.l@berlin-capital.de",
    initials: "LW",
    tier: "Tier: Master 100k Account • Frankfurt Ops Desk",
    date: "May 14, 2025 • 09:40:12 UTC",
    rail: "SEPA Wire (Deutsche Bank #1104)",
    total: 5200,
    trace: "SEPA-SLA-77412-DB",
  },
  {
    invoiceId: "INV-98105",
    traderName: "Matteo Rossi",
    traderEmail: "m.rossi@milano.it",
    initials: "MR",
    tier: "Tier: Challenge Retake 50k • Milan Desk",
    date: "May 15, 2025 • 16:12:44 UTC",
    rail: "Stripe Merchant Card •••• 1920",
    total: 3000,
    trace: "STR-CHK-98105-EU",
  },
];

const DATE_RANGES = ["May 1 – 18, 2025", "Last 30 Days (Apr – May)", "Q2 2025 (MTD)"];

export function RefundsCreditNotesStitchPage() {
  const [records, setRecords] = React.useState<RefundRecord[]>(INITIAL_RECORDS);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"All" | ReversalStatus>("All");
  const [typeFilter, setTypeFilter] = React.useState<"All" | ReversalType>("All");
  const [reasonFilter, setReasonFilter] = React.useState("All");
  const [dateRangeIdx, setDateRangeIdx] = React.useState(0);
  const [currentPage, setCurrentPage] = React.useState(1);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [inspectId, setInspectId] = React.useState<string | null>(null);
  const [copiedHashId, setCopiedHashId] = React.useState<string | null>(null);

  // Create form state
  const [formType, setFormType] = React.useState<ReversalType>("Full Refund");
  const [formInvoiceId, setFormInvoiceId] = React.useState("INV-98204");
  const [formAmount, setFormAmount] = React.useState("7500.00");
  const [formReason, setFormReason] = React.useState("Duplicate Charge (Stripe gateway idempotency failure)");
  const [formMemo, setFormMemo] = React.useState(
    "Duplicate charge identified during automated bank statement reconciliation. Secondary charge trace #STR-DUP-99124 confirmed invalid. Processing full wire reversal to beneficiary account."
  );
  const [notifyTraderEmail, setNotifyTraderEmail] = React.useState(true);
  const [issueGlOffset, setIssueGlOffset] = React.useState(true);

  useEscapeKey(createOpen || Boolean(inspectId), () => {
    if (createOpen) setCreateOpen(false);
    else if (inspectId) setInspectId(null);
  });

  const selectedInvoice = React.useMemo(
    () => INVOICE_OPTIONS.find((inv) => inv.invoiceId === formInvoiceId) ?? INVOICE_OPTIONS[0],
    [formInvoiceId]
  );

  const inspectedRecord = React.useMemo(
    () => records.find((r) => r.id === inspectId) ?? null,
    [records, inspectId]
  );

  const handleCopyText = (text: string, label: string, markHashId?: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    if (markHashId) {
      setCopiedHashId(markHashId);
      setTimeout(() => setCopiedHashId(null), 1800);
    }
    toast({ title: `${label} copied`, description: text });
  };

  const handleTransitionRecord = (
    record: RefundRecord,
    nextStatus: ReversalStatus,
    actionLabel: string
  ) => {
    setRecords((prev) =>
      prev.map((r) => (r.id === record.id ? { ...r, status: nextStatus } : r))
    );
    recordAudit({
      actor: "Finance Controller",
      action: `reversal.${nextStatus.toLowerCase().replace(/\s+/g, "_")}`,
      resource: `reversal:${record.id}`,
      result: "success",
      detail: `${actionLabel}: ${record.id} ($${record.amount.toLocaleString()}) for ${record.traderName}`,
    });
    toast({
      title: actionLabel,
      description: `${record.id} (${record.traderName}) marked ${nextStatus}.`,
    });
    if (inspectId === record.id) setInspectId(null);
  };

  const handleSubmitCreate = (asDraft: boolean) => {
    const parsedAmt = Number(formAmount.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      toast({ title: "Invalid reversal amount", description: "Enter a positive numeric amount before submitting." });
      return;
    }
    if (!formMemo.trim()) {
      toast({ title: "Regulatory memo required", description: "SEC Rule 17a-4 requires an audit justification memo." });
      return;
    }
    const isCredit = formType === "Credit Note";
    const newId = isCredit
      ? `CN-2025-0${90 + records.length}`
      : `RF-2025-0${143 + records.length}`;
    const shortReason = formReason.includes("Duplicate")
      ? "Duplicate Charge"
      : formReason.includes("Disruption")
      ? "Service Disruption"
      : formReason.includes("Bank")
      ? "Bank Reject"
      : formReason.includes("Goodwill")
      ? "Good Faith SLA"
      : "Trader Request";

    const newRecord: RefundRecord = {
      id: newId,
      invoiceId: selectedInvoice.invoiceId,
      traderName: selectedInvoice.traderName,
      traderEmail: selectedInvoice.traderEmail,
      traderInitials: selectedInvoice.initials,
      avatarBg: isCredit ? "bg-primary-fixed text-primary-foreground-fixed-variant" : "bg-secondary-container text-on-secondary-container",
      originalAmount: selectedInvoice.total,
      amount: parsedAmt,
      type: formType,
      reasonCategory: shortReason,
      reasonTag: selectedInvoice.trace,
      reasonDetail: formMemo.trim(),
      status: asDraft ? "Pending Approval" : parsedAmt > 5000 ? "Pending Approval" : "Approved",
      initiatedDate: new Date().toISOString().slice(0, 10),
      initiatedTime: new Date().toISOString().slice(11, 19) + " UTC",
      initiator: "Treasury Ops",
      initiatorInitials: "TO",
      makerRole: "Treasury Controller",
      settlementRail: isCredit ? "Vault Balance Credit" : selectedInvoice.rail,
      accountLabel: selectedInvoice.tier,
      merkleRoot: `0x${Date.now().toString(16)}a4b88e1c6b5413348f075da3141f6`,
      notes: formMemo.trim(),
    };

    setRecords((prev) => [newRecord, ...prev]);
    setCreateOpen(false);
    setCurrentPage(1);
    recordAudit({
      actor: "Treasury Controller",
      action: asDraft ? "reversal.draft_saved" : "reversal.submitted",
      resource: `reversal:${newId}`,
      result: "success",
      detail: `${formType} ${newId} ($${parsedAmt.toLocaleString("en-US", { minimumFractionDigits: 2 })}) for ${selectedInvoice.traderName}`,
    });
    toast({
      title: asDraft ? "Draft reversal saved" : parsedAmt > 5000 ? "Staged for Dual-Sign Approval" : "Reversal approved & queued",
      description: `${newId} ($${parsedAmt.toLocaleString("en-US", { minimumFractionDigits: 2 })}) recorded in WORM ledger.`,
    });
  };

  const pendingApprovals = React.useMemo(
    () => records.filter((r) => r.status === "Pending Approval"),
    [records]
  );

  const filteredRecords = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== "All" && r.status !== statusFilter) return false;
      if (typeFilter !== "All" && r.type !== typeFilter) return false;
      if (reasonFilter !== "All" && r.reasonCategory !== reasonFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.invoiceId} ${r.traderName} ${r.traderEmail} ${r.reasonCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, searchQuery, statusFilter, typeFilter, reasonFilter]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRecords = filteredRecords.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pendingVolume = pendingApprovals.reduce((sum, r) => sum + r.amount, 0);
  const completedCount = records.filter((r) => r.status === "Completed").length;
  const completedVolume = records.filter((r) => r.status === "Completed").reduce((sum, r) => sum + r.amount, 0);
  const creditNotesCount = records.filter((r) => r.type === "Credit Note").length;
  const creditNotesVolume = records.filter((r) => r.type === "Credit Note").reduce((sum, r) => sum + r.amount, 0);
  const disputedRecords = records.filter((r) => r.status === "Disputed");
  const disputedVolume = disputedRecords.reduce((sum, r) => sum + r.amount, 0);
  const filteredVolume = filteredRecords.reduce((sum, r) => sum + r.amount, 0);

  return (
    <>
      <div className="flex flex-col w-full space-y-6 pb-12">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-surface-container-low p-5 rounded-xl shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase font-label">
              <span>Financial Ledger</span>
              <PortalIcon name="chevron_right" className="text-[13px] text-outline" />
              <span>Accounting &amp; Reconciliation</span>
              <PortalIcon name="chevron_right" className="text-[13px] text-outline" />
              <span className="text-primary font-bold">Refunds &amp; Credit Notes</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase bg-surface-container-highest text-on-surface-variant">
                <PortalIcon name="verified_user" className="text-[13px] text-tertiary" />
                SOX 404 / ASC 606 Revenue Contra
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase bg-surface-container-highest text-on-surface-variant">
                <PortalIcon name="data_object" className="text-[13px] text-primary" />
                SEC Rule 17a-4 WORM Ledger
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase bg-secondary-container text-on-secondary-container">
                <PortalIcon name="policy" className="text-[13px]" />
                Dual-Control Threshold ($5,000)
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-surface-bright text-on-surface-variant">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                PSP Settlement: Stripe / Wire / Vault Credit
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 self-end lg:self-center">
            <button
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors shadow-sm"
              type="button"
              onClick={() => {
                exportToCsv(
                  "refunds-and-credit-notes.csv",
                  filteredRecords.map((r) => ({
                    Reference: r.id,
                    OriginalInvoice: r.invoiceId,
                    Trader: r.traderName,
                    Type: r.type,
                    Reason: r.reasonCategory,
                    AmountUSD: r.amount,
                    Status: r.status,
                    InitiatedDate: r.initiatedDate,
                  }))
                );
                toast({ title: "Ledger CSV exported", description: `Exported ${filteredRecords.length} reversal records.` });
              }}
            >
              <PortalIcon name="download" className="text-[16px] text-muted-foreground" />
              Export CSV
            </button>
            <button
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-all hover:shadow"
              id="btn-new-refund"
              type="button"
              onClick={() => setCreateOpen(true)}
            >
              <PortalIcon name="add_circle" className="text-[16px]" />
              + New Refund
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Pending Refunds</span>
              <PortalIcon name="hourglass_top" className="p-1.5 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant text-[16px]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">{pendingApprovals.length}</span>
                <span className="text-xs text-muted-foreground font-semibold">Requests</span>
              </div>
              <div className="text-xs font-bold text-tertiary mt-0.5">
                ${pendingVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })} Total
              </div>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed">
                <PortalIcon name="security" className="text-[12px]" />
                {pendingApprovals.filter((r) => r.amount >= 5000).length} Above Dual-Sign Threshold
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Completed (30d)</span>
              <PortalIcon name="task_alt" className="p-1.5 rounded-lg bg-primary-fixed text-primary-foreground-fixed-variant text-[16px]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">{34 + completedCount}</span>
                <span className="text-xs text-muted-foreground font-semibold">Processed</span>
              </div>
              <div className="text-xs font-bold text-primary mt-0.5">
                ${(68450 + completedVolume).toLocaleString("en-US", { minimumFractionDigits: 2 })} Settled
              </div>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                <PortalIcon name="check_circle" className="text-[12px]" />
                100% Settled &amp; Reconciled
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Credit Notes (30d)</span>
              <PortalIcon name="receipt_long" className="p-1.5 rounded-lg bg-surface-container-highest text-on-surface-variant text-[16px]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">{10 + creditNotesCount}</span>
                <span className="text-xs text-muted-foreground font-semibold">Issued</span>
              </div>
              <div className="text-xs font-bold text-on-surface mt-0.5">
                ${(17100 + creditNotesVolume).toLocaleString("en-US", { minimumFractionDigits: 2 })} Stored
              </div>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-surface-container-high text-on-surface-variant">
                Zero-Cash Liability Offset
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Disputed Refunds</span>
              <PortalIcon name="gavel" className="p-1.5 rounded-lg bg-error-container text-destructive-foreground-container text-[16px]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-error">{disputedRecords.length}</span>
                <span className="text-xs text-muted-foreground font-semibold">Inquiries</span>
              </div>
              <div className="text-xs font-bold text-error mt-0.5">
                ${disputedVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })} Exposure
              </div>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-error-container text-destructive-foreground-container">
                <PortalIcon name="warning" className="text-[12px]" />
                Chargeback Defense Active
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Avg Processing SLA</span>
              <PortalIcon name="speed" className="p-1.5 rounded-lg bg-primary-fixed text-primary-foreground-fixed-variant text-[16px]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-primary">1.8h</span>
                <span className="text-xs text-muted-foreground font-semibold">SLA: &lt; 4.0h</span>
              </div>
              <div className="text-xs font-bold text-muted-foreground mt-0.5">Desk Efficiency 94.2%</div>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                Median: 42 mins
              </span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-6 rounded-xl shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container p-4 rounded-lg">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 rounded-lg bg-tertiary text-on-tertiary shadow-sm">
                <PortalIcon name="shield_person" className="text-[22px]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-headline font-bold text-base text-on-surface">Dual-Control Desk Approval Required</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed-variant">
                    {pendingApprovals.length} Pending Sign-Off{pendingApprovals.length === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Under SOX 404 &amp; FINRA Rule 4511, customer reversals and credit notes exceeding $5,000.00 require secondary desk controller sign-off.
                </p>
              </div>
            </div>
            <div className="text-end sm:border-s border-border/30 ps-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Awaiting Disbursement</div>
              <div className="font-headline font-bold text-xl text-primary">
                ${pendingVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          {pendingApprovals.length === 0 ? (
            <div className="bg-surface-bright rounded-xl p-6 text-center text-xs text-muted-foreground">
              All dual-control approval requests have been processed.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {pendingApprovals.slice(0, 3).map((item) => {
                const isCredit = item.type === "Credit Note";
                return (
                  <div
                    key={item.id}
                    className="bg-surface-bright p-4 rounded-xl shadow-sm flex flex-col justify-between space-y-4 hover:shadow transition-shadow"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                            isCredit
                              ? "text-tertiary bg-tertiary-fixed"
                              : "text-primary bg-primary-fixed"
                          }`}
                        >
                          {item.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.type === "Full Refund"
                              ? "bg-error-container text-destructive-foreground-container"
                              : item.type === "Credit Note"
                              ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                              : "bg-secondary-container text-on-secondary-container"
                          }`}
                        >
                          {item.type}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold text-on-surface">{item.traderName}</div>
                          <div className="text-xs text-muted-foreground font-mono">
                            {item.invoiceId} · {item.accountLabel.split(" · ")[0]}
                          </div>
                        </div>
                        <div className="text-end">
                          <span className={`font-headline text-lg font-bold ${isCredit ? "text-primary" : "text-error"}`}>
                            {isCredit ? "+" : "-"}${item.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </span>
                          <div className="text-[10px] text-muted-foreground">{item.settlementRail.split(" (")[0]}</div>
                        </div>
                      </div>
                      <div className="text-xs text-on-surface-variant bg-surface-container p-2.5 rounded-lg">
                        <span className="font-bold text-muted-foreground">Reason:</span> {item.reasonDetail}
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <PortalIcon name="person" className="text-[14px]" />
                        Maker: <span className="font-semibold text-on-surface">{item.makerRole}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-border/20">
                      <button
                        className="flex-1 py-1.5 text-xs font-semibold rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors"
                        type="button"
                        onClick={() => setInspectId(item.id)}
                      >
                        Review
                      </button>
                      <button
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-error-container text-destructive-foreground-container hover:bg-error-container/80 transition-colors"
                        type="button"
                        onClick={() => handleTransitionRecord(item, "Rejected", "Reversal rejected")}
                      >
                        Reject
                      </button>
                      <button
                        className="flex-1 py-1.5 text-xs font-bold rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground transition-colors shadow-sm"
                        type="button"
                        onClick={() =>
                          handleTransitionRecord(
                            item,
                            "Completed",
                            isCredit ? "Credit note issued" : "Reversal wire disbursed"
                          )
                        }
                      >
                        {isCredit ? "Issue Credit" : "Disburse"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-outline text-[18px]" />
              <input
                className="w-full bg-surface ps-9 pe-3 py-2 text-xs rounded-lg text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                placeholder="Search refund reference, invoice ID, trader..."
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <div>
              <select
                className="w-full bg-surface px-3 py-2 text-xs rounded-lg text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "All" | ReversalStatus);
                  setCurrentPage(1);
                }}
              >
                <option value="All">All Statuses ({records.length})</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Approved">Approved</option>
                <option value="Completed">Completed</option>
                <option value="Disputed">Disputed</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
            <div>
              <select
                className="w-full bg-surface px-3 py-2 text-xs rounded-lg text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as "All" | ReversalType);
                  setCurrentPage(1);
                }}
              >
                <option value="All">All Types</option>
                <option value="Full Refund">Full Refund</option>
                <option value="Partial Refund">Partial Refund</option>
                <option value="Credit Note">Credit Note</option>
              </select>
            </div>
            <div>
              <select
                className="w-full bg-surface px-3 py-2 text-xs rounded-lg text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                value={reasonFilter}
                onChange={(e) => {
                  setReasonFilter(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="All">All Reasons</option>
                <option value="Duplicate Charge">Duplicate Charge</option>
                <option value="Service Disruption">Service Disruption</option>
                <option value="Trader Request">Trader Request</option>
                <option value="Bank Reject">Bank Reject</option>
                <option value="Good Faith SLA">Good Faith SLA</option>
                <option value="Chargeback Alert">Chargeback Alert</option>
              </select>
            </div>
            <div className="relative">
              <button
                type="button"
                className="w-full bg-surface px-3 py-2 text-xs rounded-lg text-on-surface flex items-center justify-between shadow-sm cursor-pointer hover:bg-surface-container-high transition-colors"
                onClick={() => setDateRangeIdx((i) => (i + 1) % DATE_RANGES.length)}
              >
                <div className="flex items-center gap-1.5 truncate">
                  <PortalIcon name="date_range" className="text-[16px] text-muted-foreground" />
                  <span className="truncate">{DATE_RANGES[dateRangeIdx]}</span>
                </div>
                <PortalIcon name="expand_more" className="text-[14px] text-outline" />
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-border/20 text-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <PortalIcon name="tune" className="text-[14px]" />
              <span>
                Showing <strong className="text-on-surface">{filteredRecords.length}</strong> of{" "}
                <strong className="text-on-surface">{records.length}</strong> records
              </span>
              <span className="text-muted-foreground/60">|</span>
              <span>
                Filtered Volume:{" "}
                <strong className="text-primary font-mono font-bold">
                  ${filteredVolume.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="text-xs text-primary font-bold hover:underline flex items-center gap-1"
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("All");
                  setTypeFilter("All");
                  setReasonFilter("All");
                  setDateRangeIdx(0);
                  setCurrentPage(1);
                }}
              >
                <PortalIcon name="filter_alt_off" className="text-[14px]" />
                Reset Filters
              </button>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs whitespace-nowrap">
              <thead className="bg-surface-container text-muted-foreground font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">Reference</th>
                  <th className="py-3.5 px-3">Original Invoice</th>
                  <th className="py-3.5 px-4">Trader</th>
                  <th className="py-3.5 px-3 text-end">Original Amt</th>
                  <th className="py-3.5 px-4 text-end">Reversal / Credit</th>
                  <th className="py-3.5 px-3">Type</th>
                  <th className="py-3.5 px-3">Reason</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-3">Initiated (UTC)</th>
                  <th className="py-3.5 px-3">Initiator</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20 font-body">
                {pagedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-muted-foreground">
                      No refunds or credit notes match your filters.
                    </td>
                  </tr>
                ) : (
                  pagedRecords.map((rec) => {
                    const isCredit = rec.type === "Credit Note";
                    return (
                      <tr key={rec.id} className="hover:bg-surface-container/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-on-surface">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              className={`${isCredit ? "text-tertiary" : "text-primary"} hover:underline`}
                              onClick={() => setInspectId(rec.id)}
                            >
                              {rec.id}
                            </button>
                            <button
                              className="text-outline hover:text-on-surface"
                              title="Copy reference"
                              type="button"
                              onClick={() => handleCopyText(rec.id, "Reference")}
                            >
                              <PortalIcon name="content_copy" className="text-[14px]" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-mono text-[11px] font-semibold bg-surface-container px-2 py-0.5 rounded text-on-surface-variant">
                            {rec.invoiceId}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-full font-bold flex items-center justify-center text-[10px] ${rec.avatarBg}`}
                            >
                              {rec.traderInitials}
                            </div>
                            <div>
                              <div className="font-bold text-on-surface">{rec.traderName}</div>
                              <div className="text-[11px] text-muted-foreground">{rec.traderEmail}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-end font-mono text-muted-foreground">
                          ${rec.originalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        <td className={`py-3 px-4 text-end font-mono font-bold ${isCredit ? "text-primary" : "text-error"}`}>
                          {isCredit ? "+" : "-"}${rec.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rec.type === "Full Refund"
                                ? "bg-error-container text-destructive-foreground-container"
                                : rec.type === "Credit Note"
                                ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                : "bg-secondary-container text-on-secondary-container"
                            }`}
                          >
                            {rec.type}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high text-on-surface text-[11px]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                rec.reasonCategory.includes("Bank") || rec.reasonCategory.includes("Chargeback")
                                  ? "bg-error"
                                  : rec.reasonCategory === "Duplicate Charge"
                                  ? "bg-tertiary"
                                  : "bg-primary"
                              }`}
                            ></span>
                            {rec.reasonCategory}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              rec.status === "Pending Approval"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                                : rec.status === "Approved"
                                ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                : rec.status === "Completed"
                                ? "bg-primary text-primary-foreground"
                                : rec.status === "Disputed"
                                ? "bg-error-container text-destructive-foreground-container"
                                : "bg-surface-container-highest text-outline"
                            }`}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-muted-foreground">
                          <div>{rec.initiatedDate}</div>
                          <div className="text-[10px] text-outline">{rec.initiatedTime}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-full bg-primary/20 text-primary text-[10px] font-bold flex items-center justify-center">
                              {rec.initiatorInitials}
                            </span>
                            <span className="text-muted-foreground text-[11px]">{rec.initiator}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          {rec.status === "Pending Approval" ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                className="px-2 py-1 bg-primary text-primary-foreground font-bold rounded text-[11px] hover:bg-primary/90 shadow-sm"
                                type="button"
                                onClick={() => handleTransitionRecord(rec, "Approved", "Reversal approved")}
                              >
                                Approve
                              </button>
                              <button
                                className="px-2 py-1 bg-error-container text-destructive-foreground-container hover:bg-error/20 rounded text-[11px] font-semibold"
                                type="button"
                                onClick={() => handleTransitionRecord(rec, "Rejected", "Reversal rejected")}
                              >
                                Reject
                              </button>
                            </div>
                          ) : rec.status === "Approved" ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                className="px-2 py-1 bg-surface-container hover:bg-surface-container-high text-on-surface rounded text-[11px]"
                                type="button"
                                onClick={() => setInspectId(rec.id)}
                              >
                                View
                              </button>
                              <button
                                className="px-2 py-1 bg-primary text-primary-foreground font-bold rounded text-[11px]"
                                type="button"
                                onClick={() => handleTransitionRecord(rec, "Completed", "Settlement completed")}
                              >
                                Mark Done
                              </button>
                            </div>
                          ) : (
                            <button
                              className="px-2.5 py-1 bg-surface-container hover:bg-surface-container-high text-on-surface rounded text-[11px]"
                              type="button"
                              onClick={() => setInspectId(rec.id)}
                            >
                              {rec.status === "Disputed" ? "Audit Case" : rec.status === "Rejected" ? "Notes" : "View"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-border/20">
            <div className="text-xs text-muted-foreground">
              Showing records{" "}
              <span className="font-bold text-on-surface">
                {filteredRecords.length === 0 ? 0 : (safePage - 1) * pageSize + 1} -{" "}
                {Math.min(safePage * pageSize, filteredRecords.length)}
              </span>{" "}
              of <span className="font-bold text-on-surface">{filteredRecords.length}</span> ledger reversals
            </div>
            <div className="flex items-center gap-1.5">
              <button
                className="w-8 h-8 rounded-lg bg-surface-container text-on-surface flex items-center justify-center hover:bg-surface-container-high text-xs disabled:opacity-40"
                disabled={safePage <= 1}
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <PortalIcon name="chevron_left" className="text-[16px]" />
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  className={`w-8 h-8 rounded-lg text-xs ${
                    pageNum === safePage
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold"
                  }`}
                  onClick={() => setCurrentPage(pageNum)}
                >
                  {pageNum}
                </button>
              ))}
              <button
                className="w-8 h-8 rounded-lg bg-surface-container text-on-surface flex items-center justify-center hover:bg-surface-container-high text-xs disabled:opacity-40"
                disabled={safePage >= totalPages}
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                <PortalIcon name="chevron_right" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col lg:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-on-surface font-semibold">
              <PortalIcon name="verified" className="text-primary text-[18px]" />
              <span>SEC Rule 17a-4 Electronic Records Attestation</span>
            </div>
            <div className="font-mono text-[11px] bg-surface-container px-2.5 py-1 rounded text-muted-foreground/60 select-all">
              SHA-256 Merkle Root: 0x9f4a88e1bb42f1a6603a98c772e0d35511bcf01a42c0
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              <span className="font-semibold text-on-surface">Double-Entry Reconciled</span>
            </div>
            <div className="flex items-center gap-1.5">
              <PortalIcon name="done_all" className="text-primary text-[14px]" />
              <span>
                Daily Contra Checksum: <strong className="text-primary uppercase">Pass</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {createOpen && (
        <>
          <div
            className="fixed inset-0 bg-[#1a2e22]/40 backdrop-blur-sm z-50 transition-opacity duration-300 flex justify-end"
            onClick={() => setCreateOpen(false)}
          >
            <section
              aria-labelledby="slideover-title"
              className="w-full max-w-[680px] h-full bg-surface-bright shadow-2xl flex flex-col justify-between overflow-hidden rounded-s-2xl animate-in slide-in-from-right duration-300"
              role="dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-8 pt-7 pb-6 bg-surface-container-low shrink-0 shadow-sm relative">
                <div className="flex items-start justify-between gap-4 mb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded text-[10px] font-mono font-bold tracking-wider bg-surface-container-highest text-on-surface-variant uppercase">
                      SOX 404 / ASC 606 • REVENUE CONTRA ISSUANCE
                    </span>
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-tertiary-fixed text-[11px] font-bold text-on-tertiary-fixed-variant">
                      <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse"></span>
                      <span>
                        {Number(formAmount.replace(/[^0-9.]/g, "")) >= 5000
                          ? "DUAL-KEY ARMED (> $5,000)"
                          : "STANDARD DESK CLEARANCE"}
                      </span>
                    </div>
                  </div>
                  <button
                    className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                    title="Close drawer"
                    type="button"
                    onClick={() => setCreateOpen(false)}
                  >
                    <PortalIcon name="close" className="text-[18px]" />
                  </button>
                </div>
                <h1 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-snug" id="slideover-title">
                  Issue Refund or Credit Note
                </h1>
                <p className="text-xs text-muted-foreground mt-1 max-w-xl leading-relaxed">
                  Reverse customer receipts or allocate credit balances against historical invoices with automated double-entry GL offset.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto px-8 py-6 space-y-7 text-on-surface">
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Reversal Instrument Type</label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-surface-container rounded-xl">
                    {(
                      [
                        { label: "Full Refund" as ReversalType, icon: "undo" },
                        { label: "Partial Refund" as ReversalType, icon: "pie_chart" },
                        { label: "Credit Note" as ReversalType, icon: "account_balance_wallet" },
                      ] as const
                    ).map((tab) => {
                      const active = formType === tab.label;
                      return (
                        <button
                          key={tab.label}
                          type="button"
                          className={`py-2.5 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 transition-all ${
                            active
                              ? "font-bold bg-primary text-primary-foreground shadow-sm"
                              : "font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                          }`}
                          onClick={() => {
                            setFormType(tab.label);
                            if (tab.label === "Full Refund") {
                              setFormAmount(selectedInvoice.total.toFixed(2));
                            } else if (tab.label === "Partial Refund") {
                              setFormAmount((selectedInvoice.total * 0.5).toFixed(2));
                            }
                          }}
                        >
                          <PortalIcon name={tab.icon} className="text-[16px]" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 px-3 py-2 bg-secondary-container/60 rounded-lg text-[11px] text-on-secondary-container">
                    <PortalIcon name="info" className="text-[15px] text-tertiary" />
                    <span>Credit Note offsets future evaluation fees without triggering gateway chargeback risks.</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <span>Select Original Invoice</span>
                      <span className="text-primary font-bold">(Required)</span>
                    </label>
                    <span className="text-[11px] font-mono text-tertiary">Verified via JPMC Ingestion Feed</span>
                  </div>
                  <select
                    className="w-full bg-surface-container-low px-4 py-3 text-xs font-semibold text-on-surface rounded-xl shadow-inner focus:outline-none focus:ring-1 focus:ring-primary"
                    value={formInvoiceId}
                    onChange={(e) => {
                      const nextInv = INVOICE_OPTIONS.find((x) => x.invoiceId === e.target.value) ?? INVOICE_OPTIONS[0];
                      setFormInvoiceId(nextInv.invoiceId);
                      if (formType === "Full Refund") setFormAmount(nextInv.total.toFixed(2));
                    }}
                  >
                    {INVOICE_OPTIONS.map((inv) => (
                      <option key={inv.invoiceId} value={inv.invoiceId}>
                        {inv.invoiceId} — {inv.traderName} (${inv.total.toLocaleString("en-US", { minimumFractionDigits: 2 })})
                      </option>
                    ))}
                  </select>

                  <div className="bg-surface-container-low p-4 rounded-xl space-y-3 shadow-sm">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant font-bold text-xs">
                          {selectedInvoice.initials}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-on-surface flex items-center gap-2">
                            <span>{selectedInvoice.traderName}</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-container-highest text-muted-foreground font-semibold">
                              {selectedInvoice.traderEmail}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                            <PortalIcon name="workspace_premium" className="text-[13px] text-tertiary" />
                            <span>{selectedInvoice.tier}</span>
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                        Paid &amp; Reconciled
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2 text-[11px] bg-surface-container-high/60 p-3 rounded-lg">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Original Invoice Date</span>
                        <span className="font-semibold text-on-surface mt-0.5 block">{selectedInvoice.date}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Payment Settlement Rail</span>
                        <span className="font-semibold text-on-surface mt-0.5 block">{selectedInvoice.rail}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Original Invoice Total</span>
                        <span className="font-mono font-bold text-on-surface text-xs mt-0.5 block">
                          ${selectedInvoice.total.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Gateway Trace Token</span>
                        <span className="font-mono text-tertiary text-xs mt-0.5 block">{selectedInvoice.trace}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                        <span>Refund / Contra Amount</span>
                        <span className="text-[10px] text-primary font-bold uppercase">{formType}</span>
                      </label>
                      <div className="relative">
                        <span className="absolute start-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-on-surface-variant font-mono">
                          $
                        </span>
                        <input
                          className="w-full bg-surface-container-low ps-8 pe-16 py-2.5 text-sm font-bold font-mono text-on-surface rounded-xl shadow-sm focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary"
                          type="text"
                          value={formAmount}
                          onChange={(e) => setFormAmount(e.target.value)}
                        />
                        <span className="absolute end-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                          USD
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <span>Reason Category</span>
                        <span className="text-primary font-bold">(Required)</span>
                      </label>
                      <div className="relative">
                        <select
                          className="w-full bg-surface-container-low px-3.5 py-2.5 text-xs font-semibold text-on-surface rounded-xl shadow-sm focus:outline-none appearance-none pe-8 cursor-pointer"
                          value={formReason}
                          onChange={(e) => setFormReason(e.target.value)}
                        >
                          <option>Duplicate Charge (Stripe gateway idempotency failure)</option>
                          <option>Service Disruption SLA Credit</option>
                          <option>Goodwill Commercial Adjustment</option>
                          <option>Bank / Wire Rejection Remediation</option>
                          <option>Trader Revocation Request (Uncommenced Test)</option>
                        </select>
                        <PortalIcon
                          name="expand_more"
                          className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px] pointer-events-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <span>Regulatory &amp; Audit Justification Memo</span>
                        <span className="text-primary font-bold">(Rule 17a-4 Mandatory)</span>
                      </label>
                      <span className="text-[10px] font-mono text-muted-foreground">{formMemo.length} / 500 chars</span>
                    </div>
                    <textarea
                      className="w-full bg-surface-container-low p-3.5 text-xs leading-relaxed text-on-surface rounded-xl shadow-sm focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary resize-none"
                      rows={3}
                      maxLength={500}
                      value={formMemo}
                      onChange={(e) => setFormMemo(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-3 bg-surface-container-low p-4 rounded-xl shadow-sm">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between pb-1">
                    <span>Governance &amp; Ledger Automation</span>
                    <span className="text-[10px] font-mono text-primary uppercase font-bold">Policy Profile #US-PROP-88</span>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-tertiary-fixed/30 rounded-lg">
                    <div className="space-y-0.5 max-w-[420px]">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                        <PortalIcon name="enhanced_encryption" className="text-[16px] text-tertiary" />
                        <span>Requires Secondary Dual-Control Sign-Off</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Mandatory for contra amounts exceeding the $5,000.00 desk policy threshold.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <PortalIcon name="lock" className="text-tertiary text-[18px]" />
                      <div className="w-10 h-6 bg-tertiary rounded-full relative flex items-center px-0.5 cursor-not-allowed">
                        <div className="w-5 h-5 bg-on-tertiary rounded-full shadow translate-x-4 transition-transform"></div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg">
                    <div className="space-y-0.5 max-w-[420px]">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                        <PortalIcon name="mark_email_read" className="text-[16px] text-muted-foreground" />
                        <span>Notify Trader via Encrypted Email</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Transmits signed contra-receipt (PDF) and settlement transaction identifier to {selectedInvoice.traderName}.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notifyTraderEmail}
                      className={`w-10 h-6 rounded-full relative flex items-center px-0.5 transition-colors cursor-pointer ${
                        notifyTraderEmail ? "bg-primary justify-end" : "bg-surface-variant justify-start"
                      }`}
                      onClick={() => setNotifyTraderEmail((v) => !v)}
                    >
                      <span className="w-5 h-5 bg-on-primary rounded-full shadow transition-transform"></span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg">
                    <div className="space-y-0.5 max-w-[420px]">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                        <PortalIcon name="account_balance" className="text-[16px] text-primary" />
                        <span>Issue Offsetting General Ledger Journal Entry</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Mapped to debit <span className="font-mono font-semibold text-on-surface">GL #4200 (Contra Revenue)</span> &amp; credit{" "}
                        <span className="font-mono font-semibold text-on-surface">GL #1010 (JPMC Cash Ops)</span>.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={issueGlOffset}
                      className={`w-10 h-6 rounded-full relative flex items-center px-0.5 transition-colors cursor-pointer ${
                        issueGlOffset ? "bg-primary justify-end" : "bg-surface-variant justify-start"
                      }`}
                      onClick={() => setIssueGlOffset((v) => !v)}
                    >
                      <span className="w-5 h-5 bg-on-primary rounded-full shadow transition-transform"></span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-8 py-4 bg-surface-container-low shadow-[0_-2px_12px_rgba(46,50,48,0.06)] shrink-0 flex items-center justify-between gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </button>
                <div className="flex items-center gap-3">
                  <button
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-primary bg-surface-container hover:bg-surface-container-high transition-colors"
                    type="button"
                    onClick={() => handleSubmitCreate(true)}
                  >
                    Save as Draft
                  </button>
                  <button
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_3px_10px_rgba(74,124,89,0.25)] flex items-center gap-2 transition-all"
                    type="button"
                    onClick={() => handleSubmitCreate(false)}
                  >
                    <span>Submit for Dual-Sign Approval (${formAmount || "0.00"})</span>
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}

      {inspectedRecord && (
        <>
          <div
            className="fixed inset-0 bg-[#1a2e22]/40 backdrop-blur-sm z-40"
            onClick={() => setInspectId(null)}
          ></div>
          <div
            className="fixed top-16 end-0 bottom-0 w-full max-w-[720px] bg-surface-bright shadow-2xl z-50 flex flex-col rounded-s-2xl overflow-hidden transition-transform duration-300 ease-out transform translate-x-0"
            id="audit-drawer"
          >
            <div className="h-1.5 w-full bg-surface-container-high relative overflow-hidden">
              <div className="h-full bg-tertiary-container w-2/3 transition-all duration-500"></div>
            </div>
            <div className="p-6 pb-5 bg-surface-container-lowest shadow-sm flex flex-col gap-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-bold tracking-widest uppercase bg-surface-container text-on-surface-variant">
                      SEC RULE 17A-4 AUDIT // REVERSAL VOUCHER
                    </span>
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse"></span>
                      {inspectedRecord.status}
                    </span>
                  </div>
                  <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight mt-1">
                    Refund Record {inspectedRecord.id}
                  </h2>
                </div>
                <button
                  className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors shadow-sm focus:outline-none"
                  id="close-drawer-btn"
                  title="Close sheet (Esc)"
                  type="button"
                  onClick={() => setInspectId(null)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-container-low text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <PortalIcon name="verified_user" className="text-tertiary text-[16px] flex-shrink-0" />
                  <span className="text-muted-foreground font-medium flex-shrink-0">Merkle Root:</span>
                  <span className="font-mono text-[11px] text-on-surface truncate select-all">
                    {inspectedRecord.merkleRoot}...
                  </span>
                </div>
                <button
                  className="px-2 py-1 rounded bg-surface-container-lowest text-[11px] font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-all flex items-center gap-1 flex-shrink-0 shadow-sm"
                  id="copy-hash-btn"
                  type="button"
                  onClick={() => handleCopyText(inspectedRecord.merkleRoot, "Merkle hash", inspectedRecord.id)}
                >
                  <PortalIcon name="content_copy" className="text-[13px]" />
                  <span>{copiedHashId === inspectedRecord.id ? "Copied" : "Copy Hash"}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground">Reversal Amount</span>
                  <div className="mt-1.5 text-lg font-headline font-bold text-error">
                    {inspectedRecord.type === "Credit Note" ? "+" : "-"}$
                    {inspectedRecord.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                  <span className="text-[10px] font-medium text-on-surface-variant mt-0.5">{inspectedRecord.type}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground">Original Invoice</span>
                  <button
                    type="button"
                    className="mt-1.5 text-lg font-headline font-bold text-primary flex items-center gap-1 hover:underline text-start"
                    onClick={() =>
                      toast({
                        title: `Invoice ${inspectedRecord.invoiceId}`,
                        description: `Original $${inspectedRecord.originalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} verified on ${inspectedRecord.initiatedDate}.`,
                      })
                    }
                  >
                    <span>{inspectedRecord.invoiceId}</span>
                    <PortalIcon name="arrow_outward" className="text-[14px]" />
                  </button>
                  <span className="text-[10px] font-medium text-muted-foreground mt-0.5">Settled {inspectedRecord.initiatedDate}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground">Settlement Rail</span>
                  <div className="mt-1.5 text-sm font-bold text-on-surface flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    {inspectedRecord.settlementRail}
                  </div>
                  <span className="text-[10px] font-medium text-muted-foreground mt-0.5">JPMC / PSP Core</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground">Desk Policy</span>
                  <div className="mt-1.5 text-xs font-bold text-tertiary">
                    {inspectedRecord.amount >= 5000 ? "Dual-Control SOX" : "Standard Control"}
                  </div>
                  <span className="text-[10px] font-semibold text-on-tertiary-container mt-0.5">
                    {inspectedRecord.amount >= 5000 ? "Threshold > $5k" : "Within single limit"}
                  </span>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="account_circle" className="text-primary text-[18px]" />
                    <span className="text-xs font-bold tracking-wider uppercase text-on-surface">
                      Trader Context &amp; Root Origin
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-muted-foreground">
                    KYC Level 3 Verified
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center font-headline font-bold text-primary shadow-sm flex-shrink-0">
                      {inspectedRecord.traderInitials}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-bold text-on-surface truncate">{inspectedRecord.traderName}</span>
                      <span className="text-xs text-muted-foreground truncate">{inspectedRecord.traderEmail}</span>
                      <span className="text-[11px] font-mono text-outline">{inspectedRecord.accountLabel}</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-error-container/30 flex items-start gap-2.5">
                    <PortalIcon name="warning" className="text-error text-[16px] mt-0.5 flex-shrink-0" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-bold text-error">{inspectedRecord.reasonCategory}</span>
                      <span className="text-[11px] text-on-surface-variant">{inspectedRecord.reasonDetail}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="receipt_long" className="text-primary text-[18px]" />
                    <span className="text-xs font-bold tracking-wider uppercase text-on-surface">
                      Double-Entry Contra Ledger Preview
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                    ZERO DRIFT · $0.00 NET
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg bg-surface-container-low p-1">
                  <table className="w-full text-xs text-start">
                    <thead className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                      <tr>
                        <th className="px-3 py-2">General Ledger Code</th>
                        <th className="px-3 py-2">Ledger Account Description</th>
                        <th className="px-3 py-2 text-end">Debit (USD)</th>
                        <th className="px-3 py-2 text-end">Credit (USD)</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-[11px]">
                      <tr className="bg-surface-container-lowest rounded">
                        <td className="px-3 py-2.5 font-bold text-primary">GL #4100</td>
                        <td className="px-3 py-2.5 font-sans text-on-surface font-bold">Challenge Revenue Contra</td>
                        <td className="px-3 py-2.5 text-end font-bold text-error">
                          -${inspectedRecord.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2.5 text-end text-muted-foreground">—</td>
                      </tr>
                      <tr className="bg-surface-container-lowest rounded">
                        <td className="px-3 py-2.5 font-bold text-muted-foreground">GL #1020</td>
                        <td className="px-3 py-2.5 font-sans text-on-surface font-bold">JPMC Operating Wire Clearing</td>
                        <td className="px-3 py-2.5 text-end text-muted-foreground">—</td>
                        <td className="px-3 py-2.5 text-end font-bold text-primary">
                          +${inspectedRecord.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="history_edu" className="text-muted-foreground text-[18px]" />
                    <span className="text-xs font-bold tracking-wider uppercase text-on-surface">
                      Audit Investigation Log
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">Maker: {inspectedRecord.makerRole}</span>
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low text-xs text-on-surface-variant leading-relaxed">
                  <span className="font-bold text-on-surface">Operations Memo:</span> {inspectedRecord.notes}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-colors"
                    onClick={() =>
                      toast({
                        title: `Original Invoice ${inspectedRecord.invoiceId}`,
                        description: `${inspectedRecord.traderName} — Paid $${inspectedRecord.originalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
                      })
                    }
                  >
                    <PortalIcon name="launch" className="text-[14px] text-primary" />
                    <span>View Original Invoice {inspectedRecord.invoiceId}</span>
                  </button>
                  <button
                    type="button"
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-colors"
                    onClick={() =>
                      toast({
                        title: "Bank Ingress #TX-93881 Verified",
                        description: `JPMC Chase EOD MT940 batch matched (${inspectedRecord.reasonTag}).`,
                      })
                    }
                  >
                    <PortalIcon name="account_balance" className="text-[14px] text-primary" />
                    <span>View Linked Bank Ingress #TX-93881</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-5 bg-surface-container-lowest shadow-[0_-4px_20px_rgba(46,50,48,0.06)] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-error-container/60 hover:bg-error-container text-error text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5"
                  id="reject-btn"
                  type="button"
                  onClick={() => handleTransitionRecord(inspectedRecord, "Rejected", "Reversal rejected")}
                >
                  <PortalIcon name="cancel" className="text-[16px]" />
                  <span>Reject Reversal</span>
                </button>
                <button
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5"
                  id="dispute-btn"
                  type="button"
                  onClick={() => handleTransitionRecord(inspectedRecord, "Disputed", "Linked to dispute defense")}
                >
                  <PortalIcon name="flag" className="text-[16px]" />
                  <span>Link to Dispute</span>
                </button>
              </div>
              <div className="w-full sm:w-auto flex items-center gap-3">
                <button
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold tracking-wide shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
                  id="authorize-btn"
                  type="button"
                  onClick={() =>
                    handleTransitionRecord(inspectedRecord, "Completed", "Wire authorized & disbursed")
                  }
                >
                  <span>
                    Authorize &amp; Disburse (${inspectedRecord.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })})
                  </span>
                  <PortalIcon name="bolt" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
