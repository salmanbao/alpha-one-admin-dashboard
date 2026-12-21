"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type QueueAccountFilter = "all" | "jpmc_4091" | "svb_9120" | "barclays_8841";
type AmountFilter = "all" | "gt50k" | "10k_50k" | "lt10k";
type BatchStatusFilter = "all" | "Completed" | "Processing" | "Failed";

interface PendingMatchLine {
  id: string;
  date: string;
  accountKey: Exclude<QueueAccountFilter, "all">;
  accountLabel: string;
  dotTone: "primary" | "tertiary" | "tsc";
  description: string;
  channelMeta: string;
  amountDisplay: string;
  amountUsdValue: number;
  currency: "USD" | "EUR";
  suggestedGlId: string;
  suggestedGlDesc: string;
  suggestedGlMeta: string;
  suggestedGlAmount: string;
  confidence: number;
  confidenceLabel: string;
  confidenceTone: "high" | "medium" | "conflict";
  hasTiebreaker?: boolean;
  candidates?: Array<{
    id: string;
    title: string;
    glAccount: string;
    amount: string;
    timestamp: string;
    offset: string;
    trader: string;
    confidence: number;
    recommended?: boolean;
    note: string;
  }>;
  status: "pending" | "matched" | "deferred" | "flagged";
}

interface IngestionBatch {
  id: string;
  filename: string;
  spec: string;
  icon: "description" | "data_object" | "receipt_long" | "table_view";
  iconTone: "primary" | "tertiary" | "tsc" | "error";
  accountName: string;
  accountDot: "primary" | "tertiary" | "tsc" | "error";
  period: string;
  lines: number | null;
  matchedCount: number;
  matchedPct: number;
  pendingCount: number;
  discrepancyCount: number;
  actorInitials: string;
  actorBg: string;
  actorName: string;
  actorTime: string;
  status: "Completed" | "Processing" | "Failed";
  errorNote?: string;
}

const INITIAL_PENDING_LINES: PendingMatchLine[] = [
  {
    id: "TR-98412-US",
    date: "May 18, 2025",
    accountKey: "jpmc_4091",
    accountLabel: "JPMC Operating ...4091",
    dotTone: "primary",
    description: "STRIPE PAYOUTS RECON ID: TR-98412-US WIRE INWARD CREDIT",
    channelMeta: "Clearing Channel: Fedwire IMAD 20250518B1Q8092C001928",
    amountDisplay: "+$42,500.00",
    amountUsdValue: 42500,
    currency: "USD",
    suggestedGlId: "TX-94182",
    suggestedGlDesc: "TX-94182 · Stripe USD Clearing",
    suggestedGlMeta: "GL Account #1120-04 · May 18 11:30 UTC",
    suggestedGlAmount: "$42,500.00",
    confidence: 88,
    confidenceLabel: "88% High Candidate",
    confidenceTone: "high",
    status: "pending",
  },
  {
    id: "LMAX-004921",
    date: "May 17, 2025",
    accountKey: "svb_9120",
    accountLabel: "SVB Custody ...9120",
    dotTone: "tertiary",
    description: "LMAX PRIME EXEC LIQUIDITY SETTLEMENT NY4-FEED-9901",
    channelMeta: "SWIFT MT202 Ref: //LMAX/SETTL/2025-05-17/004921",
    amountDisplay: "-$18,240.00",
    amountUsdValue: 18240,
    currency: "USD",
    suggestedGlId: "TX-94019",
    suggestedGlDesc: "TX-94019 · LMAX Prime GL",
    suggestedGlMeta: "GL Account #5200-01 · May 16 23:59 UTC (+1d)",
    suggestedGlAmount: "-$18,240.00",
    confidence: 74,
    confidenceLabel: "74% Date Offset (+1d)",
    confidenceTone: "medium",
    status: "pending",
  },
  {
    id: "CAMT-BARC-99214",
    date: "May 16, 2025",
    accountKey: "barclays_8841",
    accountLabel: "Barclays UK ...8841",
    dotTone: "tsc",
    description: "BARCLAYS SEPA INSTANT B2B MARGIN CALL COLLATERAL",
    channelMeta: "CAMT.053 MsgId: CAMT-BARC-2025-05-16-99214-EUR",
    amountDisplay: "+€9,450.00",
    amountUsdValue: 10253.25,
    currency: "EUR",
    suggestedGlId: "CONFLICT-2",
    suggestedGlDesc: "2 Candidates Detected",
    suggestedGlMeta: "TX-93881 (€9,450.00) vs TX-93890 (€9,450.00)",
    suggestedGlAmount: "Conflict",
    confidence: 62,
    confidenceLabel: "62% Multi-Tie Tiebreaker",
    confidenceTone: "conflict",
    hasTiebreaker: true,
    candidates: [
      {
        id: "TX-93881",
        title: "TX-93881 • Challenge Evaluation Fee (100k Pro Tier)",
        glAccount: "GL #5200-01 (LMAX Prime Clearing - EUR Vault)",
        amount: "€9,450.00 EUR",
        timestamp: "May 16, 2025 09:18:22 UTC",
        offset: "-3m 18s offset",
        trader: "Lukas Weber (Tier 2 Funded) • IBAN: DE89 3704 ... 9102",
        confidence: 94,
        recommended: true,
        note: "Verified against Barclays SEPA instant settlement ticket #99214. Timestamp offset (-3m) matches automated MT940 queueing latency. TX-93881 confirmed as primary clearing match.",
      },
      {
        id: "TX-93890",
        title: "TX-93890 • Account Reset Fee (50k Scalper)",
        glAccount: "GL #5200-02 (Barclays Commercial Reserve)",
        amount: "€9,450.00 EUR",
        timestamp: "May 16, 2025 11:42:05 UTC",
        offset: "+2h 20m offset",
        trader: "Matteo Rossi (Evaluation) • IBAN: IT60 X054 ... 4410",
        confidence: 68,
        note: "Manual override linking Barclays SEPA wire #99214 to TX-93890 after verifying trader IBAN remittance notice.",
      },
    ],
    status: "pending",
  },
  {
    id: "SVB-WIRE-77104",
    date: "May 15, 2025",
    accountKey: "svb_9120",
    accountLabel: "SVB Custody ...9120",
    dotTone: "tertiary",
    description: "CHECKOUT.COM USD ESCROW TOP-UP BATCH #CKO-2025-515",
    channelMeta: "ACH Trace: 121140399004812 · Escrow Top-Up",
    amountDisplay: "+$64,120.00",
    amountUsdValue: 64120,
    currency: "USD",
    suggestedGlId: "TX-93755",
    suggestedGlDesc: "TX-93755 · Checkout.com Clearing",
    suggestedGlMeta: "GL Account #1125-02 · May 15 15:10 UTC",
    suggestedGlAmount: "$64,120.00",
    confidence: 85,
    confidenceLabel: "85% High Candidate",
    confidenceTone: "high",
    status: "pending",
  },
  {
    id: "JPMC-FEE-22910",
    date: "May 14, 2025",
    accountKey: "jpmc_4091",
    accountLabel: "JPMC Operating ...4091",
    dotTone: "primary",
    description: "FEDWIRE INTERMEDIARY CLEARING FEE ASSESSMENT MAY-B2",
    channelMeta: "Fedwire Fee Ref: FW-20250514-00891",
    amountDisplay: "-$3,590.00",
    amountUsdValue: 3590,
    currency: "USD",
    suggestedGlId: "TX-93602",
    suggestedGlDesc: "TX-93602 · Bank Custody Fees",
    suggestedGlMeta: "GL Account #6110-01 · May 14 20:00 UTC",
    suggestedGlAmount: "-$3,590.00",
    confidence: 71,
    confidenceLabel: "71% Memo Fuzzy Match",
    confidenceTone: "medium",
    status: "pending",
  },
];

const INITIAL_BATCHES: IngestionBatch[] = [
  {
    id: "batch-jpmc-0518",
    filename: "JPMC_OPER_20250518_v1.csv",
    spec: "RFC-4180 CSV Standard · 1.4 MB",
    icon: "description",
    iconTone: "primary",
    accountName: "JPMC Operating #4091",
    accountDot: "primary",
    period: "May 01 – May 18, 2025",
    lines: 1248,
    matchedCount: 1185,
    matchedPct: 95.0,
    pendingCount: 8,
    discrepancyCount: 2,
    actorInitials: "MV",
    actorBg: "bg-primary text-primary-foreground",
    actorName: "M. Vance",
    actorTime: "14:18 UTC",
    status: "Completed",
  },
  {
    id: "batch-svb-0515",
    filename: "SVB_CUSTODY_MAY15_2025.ofx",
    spec: "Open Financial Exchange 2.2 · 840 KB",
    icon: "data_object",
    iconTone: "tertiary",
    accountName: "SVB Custody #9120",
    accountDot: "tertiary",
    period: "May 01 – May 15, 2025",
    lines: 842,
    matchedCount: 814,
    matchedPct: 96.6,
    pendingCount: 4,
    discrepancyCount: 0,
    actorInitials: "SK",
    actorBg: "bg-secondary-fixed text-on-secondary-fixed",
    actorName: "S. Kowalski",
    actorTime: "May 15, 18:02",
    status: "Completed",
  },
  {
    id: "batch-barc-q1",
    filename: "BARCLAYS_CLEARING_Q1_FINAL.qif",
    spec: "Quicken Interchange File · 4.1 MB",
    icon: "receipt_long",
    iconTone: "tsc",
    accountName: "Barclays UK #8841",
    accountDot: "tsc",
    period: "Jan 01 – Mar 31, 2025",
    lines: 4890,
    matchedCount: 4710,
    matchedPct: 96.3,
    pendingCount: 12,
    discrepancyCount: 1,
    actorInitials: "AL",
    actorBg: "bg-primary text-primary-foreground",
    actorName: "A. Laurent",
    actorTime: "Apr 02, 09:12",
    status: "Completed",
  },
  {
    id: "batch-lmax-live",
    filename: "LMAX_NY4_INTRADAY_CAMT053.xml",
    spec: "ISO 20022 CAMT.053 · 620 KB",
    icon: "data_object",
    iconTone: "primary",
    accountName: "SVB Custody #9120",
    accountDot: "tertiary",
    period: "May 18 – May 19, 2025",
    lines: 318,
    matchedCount: 280,
    matchedPct: 88.1,
    pendingCount: 14,
    discrepancyCount: 1,
    actorInitials: "MV",
    actorBg: "bg-primary text-primary-foreground",
    actorName: "M. Vance",
    actorTime: "Running...",
    status: "Processing",
  },
  {
    id: "batch-equinix-apr",
    filename: "EQUINIX_SETTLE_APR2025.xlsx",
    spec: "Header delimiter mismatch on row 412",
    icon: "table_view",
    iconTone: "error",
    accountName: "JPMC Operating #4091",
    accountDot: "error",
    period: "Apr 01 – Apr 30, 2025",
    lines: null,
    matchedCount: 0,
    matchedPct: 0,
    pendingCount: 0,
    discrepancyCount: 0,
    actorInitials: "MV",
    actorBg: "bg-error text-destructive-foreground",
    actorName: "M. Vance",
    actorTime: "May 02, 11:20",
    status: "Failed",
    errorNote: "Parser aborted (Encoding: UTF-16LE error)",
  },
];

export function BankStatementImportStitchPage() {
  const { navigate } = usePlatform();

  const [pendingLines, setPendingLines] = React.useState<PendingMatchLine[]>(INITIAL_PENDING_LINES);
  const [batches, setBatches] = React.useState<IngestionBatch[]>(INITIAL_BATCHES);
  const [flaggedCount, setFlaggedCount] = React.useState(4);
  const [varianceNet, setVarianceNet] = React.useState(-412.3);

  const [accountFilter, setAccountFilter] = React.useState<QueueAccountFilter>("all");
  const [amountFilter, setAmountFilter] = React.useState<AmountFilter>("all");
  const [showAllQueue, setShowAllQueue] = React.useState(false);

  const [batchStatusFilter, setBatchStatusFilter] = React.useState<BatchStatusFilter>("all");
  const [batchSearch, setBatchSearch] = React.useState("");

  // Active modals / drawers
  const [showImportDrawer, setShowImportDrawer] = React.useState(false);
  const [importStep, setImportStep] = React.useState<1 | 2>(1);
  const [importAccount, setImportAccount] = React.useState("jpmc_4091");
  const [importFilename, setImportFilename] = React.useState("JPMC_OPER_20250519_v2.csv");
  const [importAutoMl, setImportAutoMl] = React.useState(true);
  const [importWeekendAdj, setImportWeekendAdj] = React.useState(true);
  const [colDate, setColDate] = React.useState("Value_Date");
  const [colDesc, setColDesc] = React.useState("Narrative_Tx_Desc");
  const [colAmt, setColAmt] = React.useState("Net_Settlement_Amt");
  const [colRef, setColRef] = React.useState("IMAD_FED_REF_NO");
  const [colAcct, setColAcct] = React.useState("Originator_Acct");
  const [retryBatchId, setRetryBatchId] = React.useState<string | null>(null);

  const [manualMatchLine, setManualMatchLine] = React.useState<PendingMatchLine | null>(null);
  const [matchMemo, setMatchMemo] = React.useState("");

  const [tiebreakerLine, setTiebreakerLine] = React.useState<PendingMatchLine | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = React.useState("TX-93881");
  const [tiebreakerNote, setTiebreakerNote] = React.useState("");
  const [flagSecondaryCandidate, setFlagSecondaryCandidate] = React.useState(true);

  const [discrepancyLine, setDiscrepancyLine] = React.useState<PendingMatchLine | null>(null);
  const [discrepancyCategory, setDiscrepancyCategory] = React.useState("FX Drift (Exchange rate variance > 15 bps)");
  const [discrepancyVariance, setDiscrepancyVariance] = React.useState("-$42.50");
  const [discrepancyMemo, setDiscrepancyMemo] = React.useState("");

  const [inspectBatch, setInspectBatch] = React.useState<IngestionBatch | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  useEscapeKey(showImportDrawer || Boolean(manualMatchLine) || Boolean(tiebreakerLine) || Boolean(discrepancyLine) || Boolean(inspectBatch), () => {
    setShowImportDrawer(false);
    setManualMatchLine(null);
    setTiebreakerLine(null);
    setDiscrepancyLine(null);
    setInspectBatch(null);
  });

  const activePending = React.useMemo(
    () => pendingLines.filter((l) => l.status === "pending" || l.status === "deferred"),
    [pendingLines]
  );

  const filteredPending = React.useMemo(() => {
    const list = activePending.filter((line) => {
      if (accountFilter !== "all" && line.accountKey !== accountFilter) return false;
      if (amountFilter === "gt50k" && line.amountUsdValue <= 50000) return false;
      if (amountFilter === "10k_50k" && (line.amountUsdValue < 10000 || line.amountUsdValue > 50000)) return false;
      if (amountFilter === "lt10k" && line.amountUsdValue >= 10000) return false;
      return true;
    });
    return showAllQueue ? list : list.slice(0, 3);
  }, [activePending, accountFilter, amountFilter, showAllQueue]);

  const filteredBatches = React.useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return batches.filter((b) => {
      if (batchStatusFilter !== "all" && b.status !== batchStatusFilter) return false;
      if (!q) return true;
      return (
        b.filename.toLowerCase().includes(q) ||
        b.accountName.toLowerCase().includes(q) ||
        b.actorName.toLowerCase().includes(q)
      );
    });
  }, [batches, batchStatusFilter, batchSearch]);

  const matchedThisSession = pendingLines.filter((l) => l.status === "matched").length;
  const totalAutoMatched = 14028 + matchedThisSession;
  const pendingRemainingCount = 38 - matchedThisSession - pendingLines.filter((l) => l.status === "flagged").length;
  const pendingVolume = activePending.reduce((acc, item) => acc + item.amountUsdValue, 0);

  const openMatchForLine = (line: PendingMatchLine) => {
    if (line.hasTiebreaker && line.candidates) {
      const def = line.candidates.find((c) => c.recommended) ?? line.candidates[0];
      setSelectedCandidateId(def.id);
      setTiebreakerNote(def.note);
      setFlagSecondaryCandidate(true);
      setTiebreakerLine(line);
      return;
    }
    setMatchMemo(`Verified ${line.id} against ${line.suggestedGlId} under SEC 17a-4 clearing tolerance.`);
    setManualMatchLine(line);
  };

  const handleConfirmSingleMatch = () => {
    if (!manualMatchLine) return;
    setPendingLines((prev) =>
      prev.map((l) => (l.id === manualMatchLine.id ? { ...l, status: "matched" } : l))
    );
    recordAudit({
      action: "bank.reconcile.manual_match",
      target: manualMatchLine.id,
      detail: `Matched ${manualMatchLine.id} (${manualMatchLine.amountDisplay}) to ${manualMatchLine.suggestedGlId}. Memo: ${matchMemo || "n/a"}`,
    });
    toast({
      title: "Ledger match committed",
      description: `${manualMatchLine.id} posted to ${manualMatchLine.suggestedGlId} in SEC 17a-4 journal.`,
      variant: "success",
    });
    setManualMatchLine(null);
  };

  const handleConfirmTiebreaker = () => {
    if (!tiebreakerLine) return;
    const chosen = tiebreakerLine.candidates?.find((c) => c.id === selectedCandidateId);
    setPendingLines((prev) =>
      prev.map((l) => (l.id === tiebreakerLine.id ? { ...l, status: "matched" } : l))
    );
    recordAudit({
      action: "bank.reconcile.tiebreaker_resolved",
      target: tiebreakerLine.id,
      detail: `Resolved multi-candidate conflict using ${selectedCandidateId} (${chosen?.amount ?? tiebreakerLine.amountDisplay}). Flag remaining: ${flagSecondaryCandidate}.`,
    });
    toast({
      title: "Conflict tiebreaker reconciled",
      description: `${tiebreakerLine.id} bound to ${selectedCandidateId} and sealed to WORM vault.`,
      variant: "success",
    });
    setTiebreakerLine(null);
  };

  const handleDeferLine = (line: PendingMatchLine) => {
    setPendingLines((prev) => {
      const rest = prev.filter((l) => l.id !== line.id);
      return [...rest, { ...line, status: "deferred" }];
    });
    recordAudit({
      action: "bank.reconcile.line_deferred",
      target: line.id,
      detail: `Deferred ${line.id} (${line.amountDisplay}) to end of manual review queue.`,
    });
    toast({
      title: "Statement line deferred",
      description: `${line.id} moved to the end of the clearing review queue.`,
      variant: "info",
    });
  };

  const openDiscrepancyModal = (line: PendingMatchLine) => {
    setDiscrepancyLine(line);
    setDiscrepancyCategory("FX Drift (Exchange rate variance > 15 bps)");
    setDiscrepancyVariance("-$42.50");
    setDiscrepancyMemo("");
  };

  const handleFlagDiscrepancy = () => {
    if (!discrepancyLine) return;
    const parsedDelta = Number.parseFloat(discrepancyVariance.replace(/[^0-9.-]/g, "")) || -42.5;
    setPendingLines((prev) =>
      prev.map((l) => (l.id === discrepancyLine.id ? { ...l, status: "flagged" } : l))
    );
    setFlaggedCount((c) => c + 1);
    setVarianceNet((v) => Number((v + parsedDelta).toFixed(2)));
    recordAudit({
      action: "bank.reconcile.discrepancy_flagged",
      target: discrepancyLine.id,
      detail: `${discrepancyCategory} (${discrepancyVariance}). ${discrepancyMemo || "Routed to CRO Risk Desk."}`,
    });
    toast({
      title: "Discrepancy routed to Risk Desk",
      description: `${discrepancyLine.id} flagged (${discrepancyVariance}) under ${discrepancyCategory}.`,
      variant: "warning",
    });
    setDiscrepancyLine(null);
    setTiebreakerLine(null);
  };

  const handleQuickApproveHighConfidence = () => {
    const highLines = activePending.filter((l) => l.confidence >= 80);
    if (highLines.length === 0) {
      toast({
        title: "No eligible high-confidence lines",
        description: "All pending statement rows with ≥80% confidence are already reconciled.",
        variant: "info",
      });
      return;
    }
    const ids = new Set(highLines.map((l) => l.id));
    setPendingLines((prev) => prev.map((l) => (ids.has(l.id) ? { ...l, status: "matched" } : l)));
    recordAudit({
      action: "bank.reconcile.quick_approve",
      target: `${highLines.length} lines`,
      detail: `Batch-approved ${highLines.length} queue rows with ML match confidence >= 80%.`,
    });
    toast({
      title: `Approved ${highLines.length} high-confidence match${highLines.length > 1 ? "es" : ""}`,
      description: "Matched transactions committed to general ledger WORM journal.",
      variant: "success",
    });
  };

  const handleRerunAutoMatches = () => {
    let upgraded = 0;
    setPendingLines((prev) =>
      prev.map((line) => {
        if (line.status === "pending" && line.confidence < 88 && !line.hasTiebreaker) {
          upgraded += 1;
          const nextConf = Math.min(92, line.confidence + 12);
          return {
            ...line,
            confidence: nextConf,
            confidenceLabel: `${nextConf}% Re-scored Match`,
            confidenceTone: nextConf >= 85 ? "high" : "medium",
          };
        }
        return line;
      })
    );
    recordAudit({
      action: "bank.ingestion.rerun_ml_matcher",
      target: "ingestion_engine_v4_8",
      detail: `Executed ML re-match pass across ${activePending.length} pending lines (${upgraded} confidence scores improved).`,
    });
    toast({
      title: "ML auto-matcher pass completed",
      description: upgraded > 0
        ? `Re-scored ${upgraded} pending line(s) against updated general ledger vouchers.`
        : "All open lines evaluated; remaining conflicts require manual sign-off.",
      variant: "success",
    });
  };

  const handleExportAuditLog = () => {
    exportToCsv(
      batches.map((b) => ({
        filename: b.filename,
        spec: b.spec,
        account: b.accountName,
        period: b.period,
        lines: b.lines ?? 0,
        matchedCount: b.matchedCount,
        matchedPct: `${b.matchedPct}%`,
        pendingCount: b.pendingCount,
        discrepancyCount: b.discrepancyCount,
        actor: b.actorName,
        timestamp: b.actorTime,
        status: b.status,
      })),
      [
        { key: "filename", header: "Filename" },
        { key: "account", header: "Custodial Account" },
        { key: "period", header: "Period" },
        { key: "lines", header: "Total Lines" },
        { key: "matchedCount", header: "Matched Lines" },
        { key: "matchedPct", header: "Match Rate" },
        { key: "pendingCount", header: "Pending Review" },
        { key: "discrepancyCount", header: "Discrepancies" },
        { key: "actor", header: "Actor" },
        { key: "status", header: "Status" },
      ],
      `bank-statement-ingestion-audit-${new Date().toISOString().slice(0, 10)}.csv`
    );
    recordAudit({
      action: "bank.ingestion.export_audit_log",
      target: `${batches.length} batches`,
      detail: "Downloaded SEC Rule 17a-4 bank statement ingestion audit manifest.",
    });
    toast({
      title: "Audit log exported",
      description: `Downloaded CSV manifest covering ${batches.length} ingestion batches.`,
      variant: "success",
    });
  };

  const openNewImport = (prefillBatch?: IngestionBatch) => {
    if (prefillBatch) {
      setRetryBatchId(prefillBatch.id);
      setImportFilename(prefillBatch.filename);
      setImportAccount("jpmc_4091");
      setImportStep(2);
    } else {
      setRetryBatchId(null);
      setImportFilename("JPMC_OPER_20250519_v2.csv");
      setImportStep(1);
    }
    setShowImportDrawer(true);
  };

  const handleCommitImport = () => {
    const acctLabel =
      importAccount === "svb_9120"
        ? "SVB Custody #9120"
        : importAccount === "barclays_8841"
          ? "Barclays UK #8841"
          : importAccount === "bnp_1102"
            ? "BNP Paribas #1102"
            : "JPMC Operating #4091";

    if (retryBatchId) {
      setBatches((prev) =>
        prev.map((b) =>
          b.id === retryBatchId
            ? {
                ...b,
                spec: "UTF-8 Normalized CSV · Remapped Schema",
                icon: "description",
                iconTone: "primary",
                accountDot: "primary",
                lines: 964,
                matchedCount: 928,
                matchedPct: 96.3,
                pendingCount: 3,
                discrepancyCount: 1,
                actorTime: "Just now",
                status: "Completed",
                errorNote: undefined,
              }
            : b
        )
      );
      recordAudit({
        action: "bank.ingestion.retry_mapped",
        target: importFilename,
        detail: `Re-mapped schema (${colDate}, ${colDesc}, ${colAmt}) and completed ingestion for ${acctLabel}.`,
      });
      toast({
        title: "Failed batch re-mapped & ingested",
        description: `${importFilename} processed cleanly (928/964 lines matched).`,
        variant: "success",
      });
    } else {
      const newBatch: IngestionBatch = {
        id: `batch-${Date.now()}`,
        filename: importFilename || "STATEMENT_UPLOAD_v1.csv",
        spec: "RFC-4180 CSV Standard · 1.8 MB",
        icon: "description",
        iconTone: "primary",
        accountName: acctLabel,
        accountDot: importAccount === "svb_9120" ? "tertiary" : "primary",
        period: "May 18 – May 19, 2025",
        lines: 1420,
        matchedCount: importAutoMl ? 1364 : 1120,
        matchedPct: importAutoMl ? 96.1 : 78.9,
        pendingCount: importAutoMl ? 4 : 18,
        discrepancyCount: 1,
        actorInitials: "MV",
        actorBg: "bg-primary text-primary-foreground",
        actorName: "M. Vance",
        actorTime: "Just now",
        status: "Completed",
      };
      setBatches((prev) => [newBatch, ...prev]);
      recordAudit({
        action: "bank.ingestion.upload_completed",
        target: newBatch.filename,
        detail: `Ingested ${newBatch.lines} lines to ${acctLabel} with mapping [${colDate}/${colDesc}/${colAmt}/${colRef}].`,
      });
      toast({
        title: "Statement ingested & hashed",
        description: `${newBatch.filename} parsed (${newBatch.matchedCount}/${newBatch.lines} auto-matched).`,
        variant: "success",
      });
    }
    setShowImportDrawer(false);
    setRetryBatchId(null);
  };

  const handleRematchBatch = (batch: IngestionBatch) => {
    if (batch.status === "Failed") {
      openNewImport(batch);
      return;
    }
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batch.id || !b.lines) return b;
        const nextMatched = Math.min(b.lines, b.matchedCount + Math.max(1, Math.floor(b.pendingCount / 2)));
        const nextPending = Math.max(0, b.pendingCount - Math.max(1, Math.floor(b.pendingCount / 2)));
        return {
          ...b,
          matchedCount: nextMatched,
          matchedPct: Number(((nextMatched / b.lines) * 100).toFixed(1)),
          pendingCount: nextPending,
          status: "Completed",
          actorTime: "Just now",
        };
      })
    );
    recordAudit({
      action: "bank.ingestion.batch_rematch",
      target: batch.filename,
      detail: `Re-ran reconciliation pass on ${batch.filename} (${batch.accountName}).`,
    });
    toast({
      title: "Batch re-match completed",
      description: `${batch.filename} re-evaluated against current general ledger entries.`,
      variant: "success",
    });
  };

  const handleDeleteBatch = (batch: IngestionBatch) => {
    setBatches((prev) => prev.filter((b) => b.id !== batch.id));
    recordAudit({
      action: "bank.ingestion.batch_archived",
      target: batch.filename,
      detail: `Removed unsealed staging manifest for ${batch.filename} (${batch.accountName}).`,
    });
    toast({
      title: "Batch removed from active list",
      description: `${batch.filename} archived from active ingestion queue.`,
      variant: "info",
    });
  };

  const totalBatchesCount = 143 + batches.length;
  const completedCount = 139 + batches.filter((b) => b.status === "Completed").length;
  const processingCount = batches.filter((b) => b.status === "Processing").length;
  const failedCount = batches.filter((b) => b.status === "Failed").length;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="flex flex-col gap-3 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav className="flex items-center gap-2 text-xs text-muted-foreground font-medium tracking-wide">
              <button
                type="button"
                onClick={() => navigate("accounting-pl")}
                className="hover:text-primary transition-colors cursor-pointer uppercase"
              >
                FINANCIAL LEDGER
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <button
                type="button"
                onClick={() => navigate("accounting-reconciliation")}
                className="hover:text-primary transition-colors cursor-pointer uppercase"
              >
                ACCOUNTING &amp; RECONCILIATION
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <span className="text-on-surface font-semibold">BANK STATEMENT IMPORT</span>
            </nav>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-semibold text-primary">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                </span>
                INGESTION ENGINE v4.8
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high text-[11px] font-semibold text-muted-foreground font-mono tracking-tight">
                <PortalIcon name="verified_user" className="text-[13px] text-tertiary" />
                MT940 / CAMT.053
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/40 text-[11px] font-semibold text-primary-foreground-fixed-variant">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                JPMC &amp; SVB FEED: ACTIVE
              </span>
            </div>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pt-1">
            <div className="space-y-1.5 max-w-3xl">
              <h1 className="text-3xl font-headline font-bold text-on-surface tracking-tight leading-tight">Bank Statement Import</h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Upload multi-custody bank statements to auto-match against general ledger entries, verify MT940 / CAMT.053 feeds, and resolve operational variance discrepancies under SEC Rule 17a-4 compliance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRerunAutoMatches}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant font-label text-xs font-semibold shadow-sm transition-all active:scale-95"
              >
                <PortalIcon name="sync" className="text-[16px] text-primary" />
                Re-run Auto-Matches
              </button>
              <button
                type="button"
                onClick={handleExportAuditLog}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant font-label text-xs font-semibold shadow-sm transition-all active:scale-95"
              >
                <PortalIcon name="download" className="text-[16px] text-muted-foreground" />
                Export Audit Log
              </button>
              <button
                type="button"
                onClick={() => openNewImport()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-label text-xs font-bold shadow-md transition-all active:scale-95"
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                + New Import
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Imports</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-primary font-mono">+12 this mo</span>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-on-surface tracking-tight">{totalBatchesCount} Batches</div>
              <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 font-label">
                <PortalIcon name="view_list" className="text-[13px] text-primary" />
                14,892 statement lines parsed
              </div>
            </div>
            <div className="absolute -end-3 -bottom-3 w-14 h-14 bg-primary/5 rounded-full blur-sm group-hover:scale-125 transition-transform pointer-events-none"></div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Auto-Matched</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed/40 text-primary-foreground-fixed-variant font-mono">
                {((totalAutoMatched / 14892) * 100).toFixed(1)}%
              </span>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-primary tracking-tight">
                {totalAutoMatched.toLocaleString("en-US")} <span className="text-xs font-normal text-muted-foreground">/ 14,892</span>
              </div>
              <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 font-label">
                <PortalIcon name="auto_awesome" className="text-[13px] text-primary" />
                ML Match Confidence ≥ 90%
              </div>
            </div>
            <div className="absolute -end-3 -bottom-3 w-14 h-14 bg-primary/10 rounded-full blur-sm group-hover:scale-125 transition-transform pointer-events-none"></div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending Review</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed font-mono">Sign-off needed</span>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-tertiary tracking-tight">{Math.max(0, pendingRemainingCount)} Lines</div>
              <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 font-label font-mono">
                <PortalIcon name="account_balance_wallet" className="text-[13px] text-tertiary" />
                ${pendingVolume.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} queued
              </div>
            </div>
            <div className="absolute -end-3 -bottom-3 w-14 h-14 bg-tertiary/10 rounded-full blur-sm group-hover:scale-125 transition-transform pointer-events-none"></div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Discrepancies</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-destructive-foreground-container font-mono">{flaggedCount} Flagged</span>
            </div>
            <div>
              <div className="text-2xl font-headline font-bold text-error tracking-tight">
                {varianceNet < 0 ? `-$${Math.abs(varianceNet).toFixed(2)}` : `$${varianceNet.toFixed(2)}`}{" "}
                <span className="text-xs font-body font-normal text-muted-foreground">variance</span>
              </div>
              <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 font-label">
                <PortalIcon name="troubleshoot" className="text-[13px] text-error" />
                FX drift &amp; fee variances
              </div>
            </div>
            <div className="absolute -end-3 -bottom-3 w-14 h-14 bg-error/10 rounded-full blur-sm group-hover:scale-125 transition-transform pointer-events-none"></div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Last Ingestion</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-surface-container-high text-on-surface font-mono">
                {batches[0]?.actorTime ?? "14:18 UTC"}
              </span>
            </div>
            <div>
              <div className="text-xs font-mono font-semibold text-on-surface truncate" title={batches[0]?.filename}>
                {batches[0]?.filename ?? "JPMC_OPER_20250518_v1.csv"}
              </div>
              <div className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1.5 font-label">
                <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[9px] font-bold">M</span>
                <span>{batches[0]?.actorName ?? "M. Vance"} (CRO Desk)</span>
              </div>
            </div>
            <div className="absolute -end-3 -bottom-3 w-14 h-14 bg-primary/5 rounded-full blur-sm group-hover:scale-125 transition-transform pointer-events-none"></div>
          </div>
        </div>

        <section className="mb-10 rounded-xl bg-surface-container-lowest shadow-sm overflow-hidden flex flex-col">
          <div className="p-6 bg-surface-container-low flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-headline font-bold text-on-surface">Pending Manual Match Review</h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-tertiary/15 text-tertiary">
                  {activePending.length} rows in active queue
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-normal">
                Bank transaction lines where algorithmic match confidence is &lt; 90%, multiple candidate ledger vouchers tied, or execution timestamps span weekend settlement windows.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <select
                  aria-label="Filter queue by bank account"
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value as QueueAccountFilter)}
                  className="appearance-none bg-surface-container ps-3 pe-8 py-1.5 rounded-lg text-xs font-medium text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="all">All Bank Accounts (3)</option>
                  <option value="jpmc_4091">JPMorgan Chase Operating ...4091</option>
                  <option value="svb_9120">Silicon Valley Bank Custody ...9120</option>
                  <option value="barclays_8841">Barclays UK Clearing ...8841</option>
                </select>
                <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
              </div>
              <div className="relative">
                <select
                  aria-label="Filter queue by amount"
                  value={amountFilter}
                  onChange={(e) => setAmountFilter(e.target.value as AmountFilter)}
                  className="appearance-none bg-surface-container ps-3 pe-8 py-1.5 rounded-lg text-xs font-medium text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="all">Amount: Any</option>
                  <option value="gt50k">&gt; $50,000 USD</option>
                  <option value="10k_50k">$10k - $50k USD</option>
                  <option value="lt10k">&lt; $10,000 USD</option>
                </select>
                <PortalIcon name="expand_more" className="absolute end-2 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
              </div>
              <button
                type="button"
                onClick={handleQuickApproveHighConfidence}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-semibold transition-colors"
              >
                <PortalIcon name="done_all" className="text-[15px] text-primary" />
                Quick Approve Matches (&gt;80%)
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-surface-container-high/60 text-muted-foreground uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-3 px-5">Import Source &amp; Date</th>
                  <th className="py-3 px-5 max-w-xs">Bank Statement Description</th>
                  <th className="py-3 px-5 text-end font-mono">Statement Amount</th>
                  <th className="py-3 px-5">Suggested Ledger Match</th>
                  <th className="py-3 px-5 text-center">Confidence</th>
                  <th className="py-3 px-5 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {filteredPending.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-6 text-center text-xs text-muted-foreground">
                      No pending lines match the selected account or amount filter.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setAccountFilter("all");
                          setAmountFilter("all");
                        }}
                        className="text-primary font-semibold hover:underline ms-1"
                      >
                        Reset queue filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredPending.map((line) => (
                    <tr key={line.id} className="hover:bg-surface-container-low transition-colors group">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-on-surface font-body">{line.date}</div>
                        <div className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              line.dotTone === "primary"
                                ? "bg-primary"
                                : line.dotTone === "tertiary"
                                  ? "bg-tertiary"
                                  : "bg-muted-foreground"
                            }`}
                          ></span>
                          {line.accountLabel}
                        </div>
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="font-mono text-xs font-semibold text-on-surface tracking-tight">{line.description}</div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">{line.channelMeta}</div>
                      </td>
                      <td
                        className={`py-3.5 px-5 text-right font-mono font-bold text-sm whitespace-nowrap ${
                          line.amountDisplay.startsWith("+") ? "text-primary" : "text-on-surface"
                        }`}
                      >
                        {line.amountDisplay} <span className="text-[10px] text-muted-foreground font-normal">{line.currency}</span>
                      </td>
                      <td className="py-3.5 px-5">
                        <div
                          className={`p-2 rounded-lg flex items-center justify-between gap-3 max-w-sm ${
                            line.hasTiebreaker ? "bg-surface-container-high/60" : "bg-surface-container"
                          }`}
                        >
                          <div>
                            <div
                              className={`font-mono text-xs font-semibold ${
                                line.hasTiebreaker ? "text-muted-foreground" : "text-on-surface"
                              }`}
                            >
                              {line.suggestedGlDesc}
                            </div>
                            <div className="text-[10px] text-muted-foreground">{line.suggestedGlMeta}</div>
                          </div>
                          {line.hasTiebreaker ? (
                            <span className="text-[10px] font-bold text-tertiary uppercase">Conflict</span>
                          ) : (
                            <span className="text-xs font-mono font-bold text-on-surface shrink-0">{line.suggestedGlAmount}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            line.confidenceTone === "high"
                              ? "bg-primary-fixed/40 text-primary-foreground-fixed-variant"
                              : line.confidenceTone === "medium"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                : "bg-error-container text-destructive-foreground-container"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              line.confidenceTone === "high"
                                ? "bg-primary"
                                : line.confidenceTone === "medium"
                                  ? "bg-tertiary"
                                  : "bg-error"
                            }`}
                          ></span>
                          {line.confidenceLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => openMatchForLine(line)}
                            className="px-2.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary-container hover:text-primary-foreground-container font-semibold text-xs flex items-center gap-1 shadow-sm transition-all"
                          >
                            {line.hasTiebreaker ? "Resolve" : "Match"}
                            <PortalIcon name={line.hasTiebreaker ? "tune" : "arrow_outward"} className="text-[13px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeferLine(line)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors"
                            title="Defer Line"
                          >
                            <PortalIcon name="redo" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDiscrepancyModal(line)}
                            className="p-1.5 rounded-lg text-error hover:bg-error-container transition-colors"
                            title="Flag Discrepancy"
                          >
                            <PortalIcon name="flag" className="text-[16px]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-6 py-3 bg-surface-container-low flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground font-medium">
            <div className="flex items-center gap-2">
              <PortalIcon name="security" className="text-[16px] text-primary" />
              <span>All reconciliations cryptographically committed to SEC Rule 17a-4 WORM journal.</span>
            </div>
            <div className="flex items-center gap-4">
              {activePending.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllQueue((v) => !v)}
                  className="text-primary hover:underline font-semibold flex items-center gap-1"
                >
                  {showAllQueue ? "Show top 3 priority rows" : `Show all ${activePending.length} staged rows`}
                  <PortalIcon name={showAllQueue ? "expand_less" : "chevron_right"} className="text-[14px]" />
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate("accounting-reconciliation")}
                className="text-on-surface hover:text-primary hover:underline font-semibold flex items-center gap-1"
              >
                Open Full Reconciliation Workspace
                <PortalIcon name="arrow_outward" className="text-[14px]" />
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-xl bg-surface-container-lowest shadow-sm overflow-hidden flex flex-col mb-10">
          <div className="p-6 bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-headline font-bold text-on-surface">Statement Ingestion Batches</h2>
                <span className="text-xs font-mono font-medium px-2 py-0.5 rounded bg-surface-container text-muted-foreground">
                  Total: {totalBatchesCount} archives
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Multi-format statements processed through the auto-reconciliation normalization queue.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center p-1 rounded-xl bg-surface-container text-xs font-semibold">
                {(
                  [
                    { key: "all", label: `All (${totalBatchesCount})` },
                    { key: "Completed", label: `Completed (${completedCount})` },
                    { key: "Processing", label: `Processing (${processingCount})` },
                    { key: "Failed", label: `Failed (${failedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setBatchStatusFilter(tab.key)}
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      batchStatusFilter === tab.key
                        ? "bg-surface-container-lowest text-on-surface shadow-sm"
                        : "text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <PortalIcon name="search" className="absolute start-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground" />
                <input
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  className="bg-surface-container ps-8 pe-3 py-1.5 rounded-lg text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-1 focus:ring-primary w-48"
                  placeholder="Filter batch or file..."
                  type="text"
                />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-surface-container-high/60 text-muted-foreground uppercase font-semibold text-[10px] tracking-wider">
                  <th className="py-3 px-5">Filename &amp; Spec</th>
                  <th className="py-3 px-5">Custodial Account</th>
                  <th className="py-3 px-5">Period</th>
                  <th className="py-3 px-5 text-end font-mono">Lines</th>
                  <th className="py-3 px-5 min-w-[200px]">Auto-Match Status</th>
                  <th className="py-3 px-5 text-center">Pending</th>
                  <th className="py-3 px-5 text-center">Discrepancy</th>
                  <th className="py-3 px-5">Ingestion Actor</th>
                  <th className="py-3 px-5 text-center">Status</th>
                  <th className="py-3 px-5 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 px-6 text-center text-xs text-muted-foreground">
                      No ingestion batches match your filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map((batch) => {
                    const pendingPct = batch.lines ? Math.min(100 - batch.matchedPct, Math.max(2, (batch.pendingCount / batch.lines) * 100)) : 0;
                    const errPct = batch.lines ? Math.max(0, 100 - batch.matchedPct - pendingPct) : 0;
                    return (
                      <tr key={batch.id} className="hover:bg-surface-container-low transition-colors">
                        <td className="py-3.5 px-5 font-mono text-on-surface">
                          <div className="flex items-center gap-2">
                            <PortalIcon
                              name={batch.icon}
                              className={`text-[18px] ${
                                batch.iconTone === "primary"
                                  ? "text-primary"
                                  : batch.iconTone === "tertiary"
                                    ? "text-tertiary"
                                    : batch.iconTone === "error"
                                      ? "text-error"
                                      : "text-muted-foreground"
                              }`}
                            />
                            <span className="font-bold">{batch.filename}</span>
                          </div>
                          <span
                            className={`text-[10px] font-label pl-6 block ${
                              batch.status === "Failed" ? "text-error" : "text-muted-foreground"
                            }`}
                          >
                            {batch.spec}
                          </span>
                        </td>
                        <td className="py-3.5 px-5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container text-xs font-medium text-on-surface">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                batch.accountDot === "primary"
                                  ? "bg-primary"
                                  : batch.accountDot === "tertiary"
                                    ? "bg-tertiary"
                                    : batch.accountDot === "error"
                                      ? "bg-error"
                                      : "bg-muted-foreground"
                              }`}
                            ></span>
                            {batch.accountName}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-muted-foreground whitespace-nowrap">{batch.period}</td>
                        <td className="py-3.5 px-5 text-end font-mono font-bold text-on-surface">
                          {batch.lines !== null ? batch.lines.toLocaleString("en-US") : "--"}
                        </td>
                        <td className="py-3.5 px-5">
                          {batch.errorNote ? (
                            <span className="text-xs text-error font-medium">{batch.errorNote}</span>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="text-primary font-bold">
                                  {batch.matchedCount.toLocaleString("en-US")} matched
                                </span>
                                <span className="text-muted-foreground">{batch.matchedPct.toFixed(1)}%</span>
                              </div>
                              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden flex">
                                <div className="bg-primary h-full" style={{ width: `${batch.matchedPct}%` }}></div>
                                <div className="bg-tertiary h-full" style={{ width: `${pendingPct}%` }}></div>
                                {batch.discrepancyCount > 0 && (
                                  <div className="bg-error h-full" style={{ width: `${errPct}%` }}></div>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono">
                          {batch.lines === null ? (
                            <span className="text-muted-foreground">--</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-tertiary-fixed text-on-tertiary-fixed">
                              {batch.pendingCount}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono">
                          {batch.lines === null ? (
                            <span className="text-muted-foreground">--</span>
                          ) : batch.discrepancyCount > 0 ? (
                            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-error-container text-destructive-foreground-container">
                              {batch.discrepancyCount}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${batch.actorBg}`}
                            >
                              {batch.actorInitials}
                            </div>
                            <div className="flex flex-col">
                              <span className="text-xs font-medium text-on-surface">{batch.actorName}</span>
                              <span className="text-[10px] text-muted-foreground font-mono">{batch.actorTime}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          {batch.status === "Completed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                              Completed
                            </span>
                          )}
                          {batch.status === "Processing" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">
                              <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-pulse"></span>
                              Processing
                            </span>
                          )}
                          {batch.status === "Failed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-error-container text-destructive-foreground-container">
                              <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                              Failed
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-end whitespace-nowrap">
                          {batch.status === "Failed" ? (
                            <div className="inline-flex items-center gap-1 justify-end">
                              <button
                                type="button"
                                onClick={() => openNewImport(batch)}
                                className="px-2 py-1 rounded bg-error/10 hover:bg-error/20 text-error text-xs font-bold transition-colors"
                              >
                                Retry &amp; Map
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1 justify-end">
                              <button
                                type="button"
                                onClick={() => setInspectBatch(batch)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="View Ingestion Log"
                              >
                                <PortalIcon name="visibility" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRematchBatch(batch)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="Re-match Batch"
                              >
                                <PortalIcon name="sync" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBatch(batch)}
                                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-error"
                                title="Archive Batch"
                              >
                                <PortalIcon name="delete" className="text-[16px]" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="csv" className="text-[20px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface uppercase tracking-wide">Delimited Flat Files</div>
                <div className="text-[10px] text-muted-foreground font-mono">.CSV / .TSV / .TXT</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed mb-3">
              Custom delimiter mapping engine with auto-detection for semicolon, comma, and fixed-width bank statements.
            </p>
            <div className="text-[11px] font-semibold text-primary flex items-center gap-1">
              <span>Parser latency: ~0.4ms/10k rows</span>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                <PortalIcon name="account_balance" className="text-[20px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface uppercase tracking-wide">Direct Open Exchange</div>
                <div className="text-[10px] text-muted-foreground font-mono">OFX 1.6 - 2.2 / QFX</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed mb-3">
              Standard banking XML payload parser parsing balance tags, FITID hashes, and transaction security tokens.
            </p>
            <div className="text-[11px] font-semibold text-tertiary flex items-center gap-1">
              <span>Zero-loss XML checksum verification</span>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-muted-foreground">
                <PortalIcon name="history_edu" className="text-[20px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface uppercase tracking-wide">Legacy Quicken Format</div>
                <div className="text-[10px] text-muted-foreground font-mono">.QIF Interchange</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed mb-3">
              Backward-compatible parser for legacy custodial clearing archives and international private wealth bank accounts.
            </p>
            <div className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
              <span>Header normalization active</span>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-primary-fixed/50 flex items-center justify-center text-primary">
                <PortalIcon name="hub" className="text-[20px]" />
              </div>
              <div>
                <div className="text-xs font-bold text-on-surface uppercase tracking-wide">SWIFT / ISO 20022</div>
                <div className="text-[10px] text-primary font-mono font-semibold">MT940 / CAMT.053 XML</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed mb-3">
              Sub-millisecond direct feed matching for NY4 institutional liquidity, clearing broker collaterals, and repo deposits.
            </p>
            <div className="text-[11px] font-semibold text-primary flex items-center gap-1">
              <span>Fedwire &amp; SEPA Instant bridge ready</span>
            </div>
          </div>
        </section>

        <div className="p-4 rounded-xl bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <PortalIcon name="verified" className="text-[22px] text-primary" />
            <div>
              <span className="font-bold text-on-surface font-headline">WORM Immutable Storage Compliant</span>
              <span className="mx-2 text-muted-foreground/60">•</span>
              <span>SEC Rule 17a-4 &amp; FINRA 4511 Verified Journal</span>
            </div>
          </div>
          <div className="font-mono text-[11px] text-muted-foreground flex items-center gap-2 bg-surface-container px-3 py-1 rounded-lg">
            <span>AUDIT HASH:</span>
            <span className="text-primary font-bold">0x7a8e99b4102d8471c32ff881</span>
          </div>
        </div>
      </div>

      {/* Import / Map Statement Drawer */}
      {showImportDrawer && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-end transition-opacity">
          <div className="w-full max-w-2xl h-full bg-surface-container-lowest shadow-2xl flex flex-col justify-between overflow-hidden border-s border-border/60 rounded-s-2xl">
            <div className="p-6 bg-surface-container-low border-b border-surface-container shrink-0">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-primary">
                    STATEMENT INGESTION ENGINE // SEC RULE 17A-4 AUDIT READY
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportDrawer(false)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-headline font-bold text-on-surface tracking-tight">
                  {retryBatchId ? "Retry & Remap Statement Columns" : "Import Bank Statement"}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Upload bank statements (.csv, .xlsx, .ofx, .qif, .mt940) to parse lines and auto-reconcile against general ledger vouchers.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-5 pt-3 border-t border-surface-container">
                <button
                  type="button"
                  onClick={() => setImportStep(1)}
                  className="flex items-center gap-2 text-start"
                >
                  <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[10px] font-bold">
                    {importStep === 2 ? <PortalIcon name="check" className="text-[12px]" /> : "1"}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-bold text-on-surface leading-tight truncate">1. Upload Source</span>
                    <span className="text-[9px] text-primary font-semibold uppercase">
                      {importStep === 2 ? "Completed" : "Active"}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setImportStep(2)}
                  className="flex items-center gap-2 text-start"
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                      importStep === 2
                        ? "bg-primary text-primary-foreground ring-2 ring-primary/30 ring-offset-1"
                        : "bg-surface-container text-muted-foreground"
                    }`}
                  >
                    2
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className={`text-[11px] font-bold leading-tight truncate ${importStep === 2 ? "text-primary" : "text-muted-foreground"}`}>
                      2. Map Columns
                    </span>
                    <span className="text-[9px] text-muted-foreground uppercase">{importStep === 2 ? "In Progress" : "Upcoming"}</span>
                  </div>
                </button>
                <div className="flex items-center gap-2 opacity-70">
                  <div className="w-5 h-5 rounded-full bg-surface-container text-muted-foreground flex items-center justify-center text-[10px] font-bold">3</div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[11px] font-medium text-muted-foreground leading-tight truncate">3. Auto-Match &amp; Seal</span>
                    <span className="text-[9px] text-muted-foreground">WORM Vault</span>
                  </div>
                </div>
              </div>
            </div>

            {importStep === 1 ? (
              <div className="p-6 space-y-6 overflow-y-auto flex-1 bg-surface-bright">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Target Custodial Bank Account</label>
                  <div className="relative">
                    <select
                      value={importAccount}
                      onChange={(e) => setImportAccount(e.target.value)}
                      className="w-full bg-surface-container-low ps-3 pe-10 py-2.5 rounded-xl text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm appearance-none"
                    >
                      <option value="jpmc_4091">JPMorgan Chase NY — Operating Desk (...4091) [USD]</option>
                      <option value="svb_9120">Silicon Valley Bank — Institutional Custody (...9120) [USD]</option>
                      <option value="barclays_8841">Barclays Bank PLC — London Forex Clearing (...8841) [EUR/GBP]</option>
                      <option value="bnp_1102">BNP Paribas — European Liquidity Collateral (...1102) [EUR]</option>
                    </select>
                    <PortalIcon name="account_balance" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Statement File (.CSV, .XLSX, .OFX, .QIF, .MT940)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.ofx,.qif,.mt940,.xml,.txt"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setImportFilename(file.name);
                        toast({
                          title: "File staged for parsing",
                          description: `${file.name} checksum validated (SHA-256).`,
                          variant: "success",
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-border/60 hover:border-primary rounded-xl p-8 bg-surface-container-lowest/50 text-center flex flex-col items-center justify-center cursor-pointer transition-colors group"
                  >
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                      <PortalIcon name="upload_file" className="text-[28px]" />
                    </div>
                    <p className="text-xs font-bold text-on-surface mb-1">{importFilename}</p>
                    <p className="text-[11px] text-muted-foreground">Click to select a local bank statement file (SHA-256 verification)</p>
                    <span className="inline-block mt-3 px-3 py-1 rounded bg-surface-container text-[10px] font-mono font-semibold text-muted-foreground">
                      Max batch: 50,000 lines (50MB)
                    </span>
                  </button>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                  <span className="text-xs font-bold text-on-surface uppercase tracking-wide">Parser Telemetry Configuration</span>
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="flex items-center gap-2 text-on-surface font-medium">
                      <input
                        checked={importAutoMl}
                        onChange={(e) => setImportAutoMl(e.target.checked)}
                        className="rounded text-primary focus:ring-0 cursor-pointer"
                        type="checkbox"
                      />
                      Execute instant ML match pipeline (&gt;90% threshold)
                    </span>
                    <span className="text-[10px] font-mono text-primary font-bold">{importAutoMl ? "Enabled" : "Manual"}</span>
                  </label>
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="flex items-center gap-2 text-on-surface font-medium">
                      <input
                        checked={importWeekendAdj}
                        onChange={(e) => setImportWeekendAdj(e.target.checked)}
                        className="rounded text-primary focus:ring-0 cursor-pointer"
                        type="checkbox"
                      />
                      Allow ±2 day weekend settlement drift
                    </span>
                    <span className="text-[10px] font-mono text-primary font-bold">NY4 Cal</span>
                  </label>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-muted-foreground font-medium">
                      <input checked disabled className="rounded text-primary opacity-60" type="checkbox" />
                      Automatic WORM ledger audit lock (Mandatory)
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">Rule 17a-4</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 space-y-6 overflow-y-auto flex-1 bg-surface-bright">
                <div className="p-4 rounded-xl bg-surface-container-low border border-border/60 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-primary-fixed/50 flex items-center justify-center text-primary">
                        <PortalIcon name="description" className="text-[18px]" />
                      </div>
                      <div>
                        <div className="text-xs font-mono font-bold text-on-surface">{importFilename}</div>
                        <div className="text-[10px] text-muted-foreground font-label">
                          RFC-4180 Standard • <span className="text-primary font-semibold">1,420 rows detected</span>
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-primary-fixed/40 text-primary-foreground-fixed-variant uppercase">
                      Parsed OK
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface font-headline">Map File Columns to Ledger Schema</h4>
                    <span className="text-[10px] font-mono text-primary font-bold">5 / 5 Fields Validated</span>
                  </div>
                  <div className="space-y-2.5">
                    {[
                      { label: "Transaction Date", req: true, match: "99%", val: colDate, set: setColDate, opts: ["Value_Date", "Booking_Date", "Posting_Timestamp"], rule: "YYYY-MM-DD (ISO-8601)" },
                      { label: "Description / Memo", req: true, match: "100%", val: colDesc, set: setColDesc, opts: ["Narrative_Tx_Desc", "Remittance_Info", "Payment_Details"], rule: "Strip BIC/IBAN whitespace" },
                      { label: "Settlement Amount", req: true, match: "98%", val: colAmt, set: setColAmt, opts: ["Net_Settlement_Amt", "Amount_Gross", "Tx_Value"], rule: "Signed (+ = Credit)" },
                      { label: "Bank Transaction Reference", req: true, match: "95%", val: colRef, set: setColRef, opts: ["IMAD_FED_REF_NO", "SWIFT_EndToEnd_Id", "Voucher_Id"], rule: "Regex: [A-Z0-9]{12,24}" },
                      { label: "Counterparty / Account Last-4", req: false, match: "92%", val: colAcct, set: setColAcct, opts: ["Originator_Acct", "Beneficiary_Name", "Routing_ABA"], rule: "GL Entity Tagging" },
                    ].map((row) => (
                      <div key={row.label} className="p-3 rounded-xl bg-surface-container-lowest border border-border/60 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-on-surface">{row.label}</span>
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                                row.req ? "bg-error-container text-destructive-foreground-container" : "bg-surface-container text-muted-foreground"
                              }`}
                            >
                              {row.req ? "Required" : "Optional"}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-primary">{row.match} Match</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={row.val}
                            onChange={(e) => row.set(e.target.value)}
                            className="w-full bg-surface-container-low px-3 py-1.5 rounded-lg text-xs font-mono font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                          >
                            {row.opts.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          <div className="px-2.5 py-1.5 rounded-lg bg-surface-container text-[11px] font-mono text-muted-foreground flex items-center justify-between">
                            <span>{row.rule}</span>
                            <PortalIcon name="check_circle" className="text-[13px] text-primary" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="p-5 bg-surface-container-low border-t border-surface-container flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportDrawer(false)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
                >
                  Cancel
                </button>
                {importStep === 2 && (
                  <button
                    type="button"
                    onClick={() => setImportStep(1)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors flex items-center gap-1"
                  >
                    <PortalIcon name="arrow_back" className="text-[15px]" />
                    Back to Upload
                  </button>
                )}
              </div>
              {importStep === 1 ? (
                <button
                  type="button"
                  onClick={() => setImportStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-label text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
                >
                  <span>Next: Map Schema Columns</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCommitImport}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-label text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
                >
                  <span>Upload &amp; Begin Reconciliation</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Single Match Reconciliation Modal */}
      {manualMatchLine && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-surface-bright rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="p-6 bg-surface-container-low flex items-center justify-between border-b border-surface-container">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center">
                  <PortalIcon name="link" className="text-[20px]" />
                </div>
                <div>
                  <h3 className="text-base font-headline font-bold text-on-surface">Confirm Ledger Reconciliation</h3>
                  <p className="text-xs text-muted-foreground">Bind unassigned bank line to general ledger journal voucher</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManualMatchLine(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface"
              >
                <PortalIcon name="close" />
              </button>
            </div>
            <div className="p-6 space-y-6 overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Bank Statement Entry</span>
                  <div className="text-xs font-mono font-bold text-on-surface break-words">{manualMatchLine.description}</div>
                  <div className="text-sm font-mono font-extrabold text-primary">
                    {manualMatchLine.amountDisplay} {manualMatchLine.currency}
                  </div>
                  <div className="text-[11px] text-muted-foreground font-mono">{manualMatchLine.date} • {manualMatchLine.accountLabel}</div>
                </div>
                <div className="p-4 rounded-xl bg-surface-container space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Selected GL Ledger Entry</span>
                  <div className="text-xs font-mono font-bold text-on-surface">{manualMatchLine.suggestedGlDesc}</div>
                  <div className="text-sm font-mono font-extrabold text-on-surface">{manualMatchLine.suggestedGlAmount} {manualMatchLine.currency}</div>
                  <div className="text-[11px] text-muted-foreground font-mono">{manualMatchLine.suggestedGlMeta}</div>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-high/60 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <PortalIcon name="balance" className="text-primary text-[18px]" />
                  <span className="font-medium text-on-surface">Reconciliation Variance:</span>
                </div>
                <span className="font-mono font-bold text-primary">$0.00 {manualMatchLine.currency} (Exact Net Match)</span>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1">Reconciliation Notes &amp; Sign-off Memo</label>
                <textarea
                  value={matchMemo}
                  onChange={(e) => setMatchMemo(e.target.value)}
                  className="w-full bg-surface-container-low p-2.5 rounded-xl text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Enter auditor memo or clearing confirmation..."
                  rows={2}
                />
              </div>
            </div>
            <div className="p-4 bg-surface-container-low border-t border-surface-container flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setManualMatchLine(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleMatch}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-label text-xs font-bold shadow-md transition-all"
              >
                Confirm Match &amp; Post to GL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Candidate Tiebreaker Drawer */}
      {tiebreakerLine && tiebreakerLine.candidates && (
        <div aria-modal="true" className="fixed inset-0 z-50 flex justify-end bg-inverse-surface/40 backdrop-blur-sm" role="dialog">
          <div className="w-full max-w-2xl h-full bg-surface-container-lowest border-s border-surface-container-highest shadow-2xl flex flex-col justify-between overflow-hidden rounded-s-2xl">
            <div className="p-6 bg-surface-container-low/80 border-b border-surface-container flex flex-col gap-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse"></span>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-tertiary">
                    RECONCILIATION TIEBREAKER // {tiebreakerLine.candidates.length} CANDIDATES DETECTED
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setTiebreakerLine(null)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div>
                <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight">Manual Match Investigation</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Review ambiguous bank statement line against candidate ledger vouchers to break tie and reconcile.
                </p>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-surface-container-lowest">
              <div className="rounded-xl border border-surface-container bg-surface-container-low p-5 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-on-surface">{tiebreakerLine.accountLabel} • {tiebreakerLine.id}</span>
                  <span className="text-[11px] font-mono text-muted-foreground bg-surface-container px-2 py-0.5 rounded">{tiebreakerLine.date}</span>
                </div>
                <div className="text-xs font-mono font-semibold text-on-surface p-2.5 rounded-lg bg-surface-container-lowest/80 border border-surface-container break-words">
                  {tiebreakerLine.description} // {tiebreakerLine.channelMeta}
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-surface-container/60">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Statement Amount</span>
                    <span className="text-lg font-mono font-bold text-primary">
                      {tiebreakerLine.amountDisplay} {tiebreakerLine.currency}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-error-container text-destructive-foreground-container">
                    {tiebreakerLine.confidenceLabel}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface">Candidate Ledger Transactions Selection</span>
                  <span className="text-[11px] font-mono text-muted-foreground font-semibold">{tiebreakerLine.candidates.length} Matches Available</span>
                </div>
                <div className="space-y-3 pt-1">
                  {tiebreakerLine.candidates.map((cand) => {
                    const selected = selectedCandidateId === cand.id;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          setSelectedCandidateId(cand.id);
                          setTiebreakerNote(cand.note);
                        }}
                        className={`w-full text-left rounded-xl p-4 relative cursor-pointer transition-all flex flex-col gap-3 ${
                          selected
                            ? "border-2 border-primary bg-primary/5 shadow-sm"
                            : "border border-surface-container bg-surface-container-low hover:border-border"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div
                              className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                selected
                                  ? "bg-primary text-primary-foreground shadow-sm"
                                  : "border-2 border-border bg-surface-container"
                              }`}
                            >
                              {selected && <PortalIcon name="check" className="text-[14px] font-bold" />}
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-mono font-bold text-on-surface">{cand.title}</span>
                                {cand.recommended && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed">
                                    Recommended
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-mono mt-0.5">{cand.glAccount}</div>
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <div className="text-xs font-mono font-bold text-on-surface">{cand.amount}</div>
                            <span className="text-[10px] font-mono text-primary font-semibold block">Variance: €0.00</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-surface-container text-xs">
                          <div className="text-muted-foreground">
                            {cand.timestamp} <strong className="text-on-surface font-mono">({cand.offset})</strong>
                          </div>
                          <div className="text-muted-foreground truncate">{cand.trader}</div>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className={`text-[11px] font-bold ${cand.confidence >= 80 ? "text-primary" : "text-tertiary"}`}>
                            {cand.confidence}% Confidence
                          </span>
                          <span className="text-[10px] uppercase tracking-wider font-bold font-mono text-primary">
                            {selected ? "Selected Candidate" : "Click to Select"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 p-4 rounded-xl bg-surface-container-low border border-surface-container">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground" htmlFor="audit-justification-note">
                    Audit Note / Operator Justification <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] font-mono text-primary font-semibold">SEC 17a-4 Compliant</span>
                </div>
                <textarea
                  id="audit-justification-note"
                  rows={3}
                  value={tiebreakerNote}
                  onChange={(e) => setTiebreakerNote(e.target.value)}
                  className="w-full bg-surface-container-lowest p-3 rounded-xl text-xs font-mono text-on-surface border border-surface-container focus:outline-none focus:ring-1 focus:ring-primary shadow-sm leading-relaxed"
                />
                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    checked={flagSecondaryCandidate}
                    onChange={(e) => setFlagSecondaryCandidate(e.target.checked)}
                    className="rounded text-primary focus:ring-0 cursor-pointer w-4 h-4"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface font-medium">
                    Flag unselected candidate for subsequent batch review
                  </span>
                </label>
              </div>
            </div>
            <div className="p-6 bg-surface-container-low border-t border-surface-container flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTiebreakerLine(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => openDiscrepancyModal(tiebreakerLine)}
                  className="text-xs text-error hover:underline font-semibold flex items-center gap-1 transition-colors"
                >
                  <PortalIcon name="report_problem" className="text-[15px]" />
                  Flag as Unresolvable Discrepancy
                </button>
              </div>
              <button
                type="button"
                onClick={handleConfirmTiebreaker}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-label text-xs font-bold shadow-md transition-all active:scale-95 flex items-center gap-2"
              >
                <span>Confirm &amp; Reconcile ({selectedCandidateId})</span>
                <PortalIcon name="check" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discrepancy Flag Modal */}
      {discrepancyLine && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-surface-bright rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="p-6 bg-error-container/20 flex items-center justify-between border-b border-surface-container">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-error text-destructive-foreground flex items-center justify-center">
                  <PortalIcon name="warning" className="text-[20px]" />
                </div>
                <div>
                  <h3 className="text-base font-headline font-bold text-on-surface">Flag Operational Discrepancy</h3>
                  <p className="text-xs text-muted-foreground">Route to Risk &amp; Settlement variance queue</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDiscrepancyLine(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface"
              >
                <PortalIcon name="close" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Subject Transaction</span>
                <div className="font-mono text-xs font-bold text-on-surface mt-1">{discrepancyLine.id}</div>
                <div className="font-mono text-sm font-bold text-error mt-0.5">
                  {discrepancyLine.amountDisplay} {discrepancyLine.currency}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1">Discrepancy Category</label>
                <select
                  value={discrepancyCategory}
                  onChange={(e) => setDiscrepancyCategory(e.target.value)}
                  className="w-full bg-surface-container-low p-2 rounded-xl text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-error"
                >
                  <option>FX Drift (Exchange rate variance &gt; 15 bps)</option>
                  <option>Intermediary Bank Fee deduction</option>
                  <option>Duplicate Credit / Chargeback</option>
                  <option>Unrecognized Counterparty / AML Review Hold</option>
                  <option>Partial Liquidity Settlement Split</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1">Variance Amount (USD)</label>
                <input
                  value={discrepancyVariance}
                  onChange={(e) => setDiscrepancyVariance(e.target.value)}
                  className="w-full bg-surface-container-low p-2.5 rounded-xl font-mono text-xs text-error font-bold focus:outline-none focus:ring-1 focus:ring-error"
                  type="text"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1">Investigation Memo</label>
                <textarea
                  value={discrepancyMemo}
                  onChange={(e) => setDiscrepancyMemo(e.target.value)}
                  className="w-full bg-surface-container-low p-2.5 rounded-xl text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-1 focus:ring-error"
                  placeholder="Describe the variance cause for Chief Risk Officer review..."
                  rows={3}
                />
              </div>
            </div>
            <div className="p-4 bg-surface-container-low border-t border-surface-container flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDiscrepancyLine(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleFlagDiscrepancy}
                className="px-5 py-2.5 rounded-xl bg-error hover:bg-error/90 text-destructive-foreground font-label text-xs font-bold shadow-md transition-all"
              >
                Flag to Risk Desk
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Ingestion Log Modal */}
      {inspectBatch && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-surface-bright rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="p-5 bg-surface-container-low border-b border-surface-container flex items-center justify-between">
              <div>
                <h3 className="text-base font-headline font-bold text-on-surface">Ingestion Batch Log</h3>
                <p className="text-xs font-mono text-muted-foreground mt-0.5">{inspectBatch.filename}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectBatch(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface"
              >
                <PortalIcon name="close" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-surface-container-low p-4 rounded-xl">
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Custodial Account</span>
                  <span className="font-semibold text-on-surface">{inspectBatch.accountName}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Statement Window</span>
                  <span className="font-semibold text-on-surface">{inspectBatch.period}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Auto-Matched Lines</span>
                  <span className="font-mono font-bold text-primary">
                    {inspectBatch.matchedCount} / {inspectBatch.lines ?? 0} ({inspectBatch.matchedPct}%)
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Operator &amp; Timestamp</span>
                  <span className="font-mono text-on-surface">{inspectBatch.actorName} • {inspectBatch.actorTime}</span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-surface-container font-mono text-[11px] space-y-1 text-on-surface-variant">
                <div>[00.04ms] SHA-256 checksum verified against bank payload.</div>
                <div>[01.18ms] Normalized {inspectBatch.lines ?? 0} statement lines to ISO-20022 ledger schema.</div>
                <div>[03.42ms] Auto-matched {inspectBatch.matchedCount} entries; staged {inspectBatch.pendingCount} for review.</div>
                <div>[04.01ms] WORM audit block appended under SEC Rule 17a-4.</div>
              </div>
            </div>
            <div className="p-4 bg-surface-container-low border-t border-surface-container flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  exportToCsv(
                    [
                      {
                        batch: inspectBatch.filename,
                        account: inspectBatch.accountName,
                        period: inspectBatch.period,
                        lines: inspectBatch.lines ?? 0,
                        matched: inspectBatch.matchedCount,
                        pending: inspectBatch.pendingCount,
                        discrepancies: inspectBatch.discrepancyCount,
                        status: inspectBatch.status,
                      },
                    ],
                    [
                      { key: "batch", header: "Batch File" },
                      { key: "account", header: "Account" },
                      { key: "period", header: "Period" },
                      { key: "lines", header: "Total Lines" },
                      { key: "matched", header: "Matched" },
                      { key: "pending", header: "Pending" },
                      { key: "discrepancies", header: "Discrepancies" },
                      { key: "status", header: "Status" },
                    ],
                    `${inspectBatch.filename.replace(/\.[^.]+$/, "")}-log.csv`
                  );
                  toast({ title: "Batch log CSV exported", variant: "success" });
                }}
                className="px-4 py-2 rounded-xl bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-variant"
              >
                Download CSV Log
              </button>
              <button
                type="button"
                onClick={() => setInspectBatch(null)}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
