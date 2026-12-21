"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type BatchStatus = "Matched" | "Variance" | "In Transit";
type DrawerTab = "summary" | "flagged";

interface FlaggedEntry {
  id: string;
  description: string;
  amount: number;
}

interface SettlementBatch {
  id: string;
  psp: string;
  letter: string;
  railId: string;
  period: string;
  platformTotal: number;
  pspTotal: number;
  variance: number;
  status: BatchStatus;
  settledAgo: string;
  filename: string;
  shaShort: string;
  txCount: number;
  interchangeFee: number;
  rollingReserve: number;
  fxSpread: number;
  expectedNet: number;
  diagnostic: string;
  flaggedEntries: FlaggedEntry[];
}

const INITIAL_BATCHES: SettlementBatch[] = [
  {
    id: "STR-20260430",
    psp: "Stripe Direct",
    letter: "S",
    railId: "psp_str_eu01",
    period: "2026-04-15 → 04-30",
    platformTotal: 246850,
    pspTotal: 246850,
    variance: 0,
    status: "Matched",
    settledAgo: "2h ago",
    filename: "settle_str_20260430_v1.csv",
    shaShort: "3a91...8c04",
    txCount: 682,
    interchangeFee: -4937,
    rollingReserve: 0,
    fxSpread: -18,
    expectedNet: 241895,
    diagnostic: "All 682 Stripe Connect EU/US payout lines matched Fedwire settlement file with zero residual delta.",
    flaggedEntries: [],
  },
  {
    id: "AD-9014",
    psp: "Adyen Global",
    letter: "A",
    railId: "psp_ady_settle_main",
    period: "2026-04-15 → 04-30",
    platformTotal: 142300,
    pspTotal: 140850,
    variance: -1450,
    status: "Variance",
    settledAgo: "5h ago",
    filename: "settle_ady_20260430_v1.csv",
    shaShort: "7ec3...11ba",
    txCount: 412,
    interchangeFee: -2846,
    rollingReserve: -1423,
    fxSpread: -27,
    expectedNet: 138004,
    diagnostic: "A mismatch of -$1,450.00 was isolated across batch #AD-9014. Adyen charged an unmapped quarterly Chargeback Defense Surcharge ($1,200.00) plus secondary cross-border acquirer markup ($250.00).",
    flaggedEntries: [
      { id: "TX-ADY-992144", description: "Adyen RevenueProtect / Chargeback Defense", amount: -1200 },
      { id: "TX-ADY-992148", description: "Card Scheme Assessment (EEA cross-border)", amount: -180 },
      { id: "TX-ADY-992149", description: "Acquirer Interchange Optimization delta", amount: -70 },
    ],
  },
  {
    id: "CKO-20260430",
    psp: "Checkout.com",
    letter: "C",
    railId: "psp_cko_uk_v2",
    period: "2026-04-15 → 04-30",
    platformTotal: 68400,
    pspTotal: 68010,
    variance: -390,
    status: "Variance",
    settledAgo: "Yesterday",
    filename: "settle_cko_20260430_v1.csv",
    shaShort: "9b12...44f0",
    txCount: 214,
    interchangeFee: -1368,
    rollingReserve: -684,
    fxSpread: -48,
    expectedNet: 66300,
    diagnostic: "GBP→USD multi-rail FX conversion lag produced a -$390.00 settlement variance across 19 UK debit payouts.",
    flaggedEntries: [
      { id: "TX-CKO-44108", description: "GBP/USD Interbank Settlement Spread", amount: -290 },
      { id: "TX-CKO-44119", description: "UK Faster Payments Acquirer Fee", amount: -100 },
    ],
  },
  {
    id: "BTP-20260430",
    psp: "BitPay Crypto",
    letter: "B",
    railId: "psp_btp_usdc_main",
    period: "2026-04-15 → 04-30",
    platformTotal: 28660,
    pspTotal: 28660,
    variance: 0,
    status: "Matched",
    settledAgo: "2d ago",
    filename: "settle_btp_20260430_v1.csv",
    shaShort: "51ad...c092",
    txCount: 84,
    interchangeFee: -286.6,
    rollingReserve: 0,
    fxSpread: 0,
    expectedNet: 28373.4,
    diagnostic: "On-chain USDC/USDT ERC-20 settlement hashes confirmed with 100% parity against BitPay clearing batch.",
    flaggedEntries: [],
  },
  {
    id: "STR-20260414",
    psp: "Stripe Direct",
    letter: "S",
    railId: "psp_str_eu01",
    period: "2026-04-01 → 04-14",
    platformTotal: 231100,
    pspTotal: 231100,
    variance: 0,
    status: "Matched",
    settledAgo: "14d ago",
    filename: "settle_str_20260414_v1.csv",
    shaShort: "84de...19b2",
    txCount: 640,
    interchangeFee: -4622,
    rollingReserve: 0,
    fxSpread: -12,
    expectedNet: 226466,
    diagnostic: "Historical semi-monthly clearing batch fully reconciled and sealed in WORM ledger.",
    flaggedEntries: [],
  },
  {
    id: "ADY-20260414",
    psp: "Adyen Global",
    letter: "A",
    railId: "psp_ady_settle_main",
    period: "2026-04-01 → 04-14",
    platformTotal: 138400,
    pspTotal: 138400,
    variance: 0,
    status: "Matched",
    settledAgo: "14d ago",
    filename: "settle_ady_20260414_v1.csv",
    shaShort: "2c7f...08aa",
    txCount: 398,
    interchangeFee: -2768,
    rollingReserve: -1384,
    fxSpread: 0,
    expectedNet: 134248,
    diagnostic: "Zero variance detected after rolling reserve release schedule.",
    flaggedEntries: [],
  },
  {
    id: "CKO-20260501",
    psp: "Checkout.com",
    letter: "C",
    railId: "psp_cko_uk_v2",
    period: "2026-05-01 → 05-02",
    platformTotal: 41200,
    pspTotal: 41200,
    variance: 0,
    status: "In Transit",
    settledAgo: "Pending T+1",
    filename: "settle_cko_20260502_staging.csv",
    shaShort: "6e2a...f301",
    txCount: 118,
    interchangeFee: -824,
    rollingReserve: -412,
    fxSpread: 0,
    expectedNet: 39964,
    diagnostic: "Awaiting Fedwire intraday remittance confirmation before 00:00 UTC cutoff.",
    flaggedEntries: [],
  },
];

function fmtUsd(value: number) {
  const abs = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return value < 0 ? `-$${abs}` : `$${abs}`;
}

export function CheckoutSettlementStitchPage() {
  const { navigate } = usePlatform();
  const [batches, setBatches] = React.useState<SettlementBatch[]>(INITIAL_BATCHES);
  const [gatewayFilter, setGatewayFilter] = React.useState("all");
  const [cycleFilter, setCycleFilter] = React.useState("Semi-Monthly (15-day clearing)");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [page, setPage] = React.useState(1);

  const [selectedBatch, setSelectedBatch] = React.useState<SettlementBatch | null>(null);
  const [drawerTab, setDrawerTab] = React.useState<DrawerTab>("summary");

  const [adjustBatch, setAdjustBatch] = React.useState<SettlementBatch | null>(null);
  const [adjClassification, setAdjClassification] = React.useState("PSP Fee Misclassification (Chargeback / Surcharge)");
  const [adjDebitAcct, setAdjDebitAcct] = React.useState("6020 - Payment Gateway & Processing Fees");
  const [adjCreditAcct, setAdjCreditAcct] = React.useState("1040 - Adyen Clearing Escrow Account");
  const [adjMemo, setAdjMemo] = React.useState("");
  const [adjSoxAck, setAdjSoxAck] = React.useState(true);

  const [showReportModal, setShowReportModal] = React.useState(false);
  const [reportPsp, setReportPsp] = React.useState("All Gateways");
  const [reportCycle, setReportCycle] = React.useState("Semi-Monthly (15-day clearing)");
  const [reportRange, setReportRange] = React.useState("Apr 15, 2026 – Apr 30, 2026");

  useEscapeKey(Boolean(adjustBatch) || showReportModal || Boolean(selectedBatch), () => {
    setAdjustBatch(null);
    setShowReportModal(false);
    setSelectedBatch(null);
  });

  const filteredBatches = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return batches.filter((b) => {
      if (gatewayFilter !== "all" && b.psp !== gatewayFilter) return false;
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.psp.toLowerCase().includes(q) ||
        b.railId.toLowerCase().includes(q) ||
        b.filename.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
  }, [batches, gatewayFilter, statusFilter, searchQuery]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedBatches = filteredBatches.slice((safePage - 1) * pageSize, safePage * pageSize);

  const discrepancyBatches = batches.filter((b) => b.status === "Variance");
  const netDelta = discrepancyBatches.reduce((sum, b) => sum + b.variance, 0);
  const platformSummaryTotal = filteredBatches.reduce((sum, b) => sum + b.platformTotal, 0);
  const pspSummaryTotal = filteredBatches.reduce((sum, b) => sum + b.pspTotal, 0);
  const summaryVariance = pspSummaryTotal - platformSummaryTotal;

  const handleDownloadBatchFile = (batch: SettlementBatch) => {
    exportToCsv(
      [
        {
          batchId: batch.id,
          psp: batch.psp,
          railId: batch.railId,
          period: batch.period,
          platformTotal: batch.platformTotal.toFixed(2),
          pspTotal: batch.pspTotal.toFixed(2),
          variance: batch.variance.toFixed(2),
          status: batch.status,
          sha256: batch.shaShort,
        },
      ],
      [
        { key: "batchId", header: "Batch ID" },
        { key: "psp", header: "PSP" },
        { key: "railId", header: "Rail ID" },
        { key: "period", header: "Period" },
        { key: "platformTotal", header: "Platform Total" },
        { key: "pspTotal", header: "PSP Total" },
        { key: "variance", header: "Variance" },
        { key: "status", header: "Status" },
        { key: "sha256", header: "SHA256" },
      ],
      batch.filename
    );
    recordAudit({
      action: "settlement.file.downloaded",
      target: batch.filename,
      detail: `Downloaded settlement CSV ${batch.filename} for ${batch.psp} (${batch.period}).`,
    });
    toast({ title: "Settlement file downloaded", description: batch.filename, variant: "success" });
  };

  const handleExportMasterCsv = () => {
    exportToCsv(
      filteredBatches.map((b) => ({
        id: b.id,
        psp: b.psp,
        railId: b.railId,
        period: b.period,
        platformTotal: b.platformTotal.toFixed(2),
        pspTotal: b.pspTotal.toFixed(2),
        variance: b.variance.toFixed(2),
        status: b.status,
        settled: b.settledAgo,
        file: b.filename,
      })),
      [
        { key: "id", header: "Batch ID" },
        { key: "psp", header: "PSP" },
        { key: "railId", header: "Rail ID" },
        { key: "period", header: "Period" },
        { key: "platformTotal", header: "Platform Total (USD)" },
        { key: "pspTotal", header: "PSP Total (USD)" },
        { key: "variance", header: "Variance (USD)" },
        { key: "status", header: "Status" },
        { key: "settled", header: "Settled" },
        { key: "file", header: "Settlement File" },
      ],
      `settlement-reconciliation-master-${new Date().toISOString().slice(0, 10)}.csv`
    );
    recordAudit({
      action: "settlement.master_csv.exported",
      target: `${filteredBatches.length} batches`,
      detail: "Exported master PSP settlement reconciliation CSV.",
    });
    toast({
      title: "Master CSV exported",
      description: `Downloaded ${filteredBatches.length} settlement clearing batch rows.`,
      variant: "success",
    });
  };

  const openInspector = (batch: SettlementBatch, initialTab: DrawerTab = "summary") => {
    setSelectedBatch(batch);
    setDrawerTab(initialTab);
  };

  const openAdjustModal = (batch: SettlementBatch) => {
    setAdjustBatch(batch);
    setAdjMemo(
      `Reconcile ${batch.psp} unmapped settlement variance (${fmtUsd(batch.variance)}) per clearing audit batch ${batch.id}.`
    );
    setAdjSoxAck(true);
  };

  const handleAuthorizeAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    if (!adjSoxAck || !adjMemo.trim()) {
      toast({
        title: "SOX 404 confirmation & memo required",
        description: "Please provide an audit justification memo and confirm SOX 404 attestation.",
        variant: "warning",
      });
      return;
    }
    const resolvedId = adjustBatch.id;
    const resolvedDelta = adjustBatch.variance;
    setBatches((prev) =>
      prev.map((b) =>
        b.id === resolvedId
          ? {
              ...b,
              variance: 0,
              pspTotal: b.platformTotal,
              status: "Matched",
              settledAgo: "Reconciled just now",
              flaggedEntries: [],
              diagnostic: `Reconciled via SOX 404 compensating entry (${adjDebitAcct} DR / ${adjCreditAcct} CR). Memo: ${adjMemo}`,
            }
          : b
      )
    );
    setSelectedBatch((prev) =>
      prev && prev.id === resolvedId
        ? {
            ...prev,
            variance: 0,
            pspTotal: prev.platformTotal,
            status: "Matched",
            settledAgo: "Reconciled just now",
            flaggedEntries: [],
          }
        : prev
    );
    recordAudit({
      action: "settlement.ledger_adjustment.posted",
      target: resolvedId,
      detail: `Posted compensating GL entry (${fmtUsd(Math.abs(resolvedDelta))}) [${adjClassification}] DR ${adjDebitAcct} / CR ${adjCreditAcct}.`,
    });
    toast({
      title: "Ledger adjustment authorized & sealed",
      description: `Batch ${resolvedId} reconciled ($0.00 remaining variance).`,
      variant: "success",
    });
    setAdjustBatch(null);
  };

  const handleDownloadAuditZipBundle = (batch: SettlementBatch) => {
    const bundle = {
      bundleId: `AUDIT-ZIP-${batch.id}`,
      generatedAt: new Date().toISOString(),
      standard: "SEC Rule 17a-4 / SOX 404",
      merkleRoot: "0x9f4a218d...8812c3f",
      batch,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-bundle-${batch.id.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "settlement.audit_bundle.downloaded",
      target: batch.id,
      detail: `Exported signed WORM reconciliation audit package for ${batch.psp}.`,
    });
    toast({
      title: "Audit package downloaded",
      description: `Signed reconciliation archive saved for ${batch.id}.`,
      variant: "success",
    });
  };

  const handleGenerateReport = (e: React.FormEvent) => {
    e.preventDefault();
    handleExportMasterCsv();
    recordAudit({
      action: "settlement.report.generated",
      target: reportPsp,
      detail: `Generated clearing report for ${reportPsp} (${reportCycle} · ${reportRange}).`,
    });
    setShowReportModal(false);
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <section className="w-full bg-surface-container-low px-8 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-outline">
                <button type="button" onClick={() => navigate("overview")} className="hover:text-primary uppercase">
                  SUPER-ADMIN
                </button>
                <span className="text-muted-foreground/60">/</span>
                <button type="button" onClick={() => navigate("orders")} className="hover:text-primary uppercase">
                  CHECKOUT &amp; REVENUE
                </button>
                <span className="text-muted-foreground/60">/</span>
                <span className="text-primary">SETTLEMENT &amp; RECONCILIATION</span>
              </div>
              <span className="hidden md:inline-block h-3.5 w-[1px] bg-border/60"></span>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                <span>MERKLE AUDIT #SETTLE-8812 · SEC 17a-4 COMPLIANT</span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-medium text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>LD4 Node:{" "}
                <strong className="text-on-surface font-semibold">Optimal (1.1ms)</strong>
              </span>
              <span className="text-muted-foreground/60">·</span>
              <span>Clearing Cycle: <strong className="text-on-surface font-semibold">T+1</strong></span>
              <span className="text-muted-foreground/60">·</span>
              <span>Cutoff: <strong className="text-on-surface font-semibold">00:00 UTC</strong></span>
            </div>
          </div>
        </section>

        <div className="px-8 py-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)]">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <PortalIcon name="description" className="text-[28px]" />
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">Settlement &amp; Reconciliation</h1>
                  <span className="px-2.5 py-0.5 rounded-md bg-secondary-container text-on-secondary-container text-[10px] font-bold tracking-wider uppercase">
                    PSP Clearing &amp; Multi-Rail
                  </span>
                </div>
                <p className="font-body text-xs text-on-surface-variant max-w-3xl mt-1 leading-relaxed">
                  Per-PSP, per-period settlement clearing report reconciling platform-side internal transactions against PSP-side bank settlement files, gross-to-net fees, interchange, and rolling reserve balances.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                type="button"
                onClick={() => navigate("payout-rules")}
                className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-semibold flex items-center gap-2 transition-all"
              >
                <PortalIcon name="tune" className="text-[16px]" />
                Reconciliation Rules
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold tracking-wide flex items-center gap-2 shadow-[0_2px_10px_rgba(74,124,89,0.25)] transition-all"
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                + Generate Report
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-outline text-[11px] font-bold uppercase tracking-wider">
                  <span>Settled (30d)</span>
                  <PortalIcon name="verified" className="text-[18px] text-primary" />
                </div>
                <div className="mt-2 font-headline text-2xl font-bold text-on-surface tracking-tight">
                  $1,428,950.00 <span className="text-xs font-normal text-muted-foreground">USD</span>
                </div>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] bg-surface-container-low/60 -mx-5 -mb-5 px-5 py-2.5">
                <span className="text-primary font-bold flex items-center gap-0.5">
                  <PortalIcon name="trending_up" className="text-[14px]" />
                  +8.4%
                </span>
                <span className="text-muted-foreground font-medium">1,842 Batches Settled</span>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-outline text-[11px] font-bold uppercase tracking-wider">
                  <span>Outstanding Clearing</span>
                  <PortalIcon name="hourglass_top" className="text-[18px] text-tertiary" />
                </div>
                <div className="mt-2 font-headline text-2xl font-bold text-on-surface tracking-tight">
                  $118,420.00 <span className="text-xs font-normal text-muted-foreground">USD</span>
                </div>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] bg-surface-container-low/60 -mx-5 -mb-5 px-5 py-2.5">
                <span className="text-tertiary font-bold">In Transit (T+1)</span>
                <span className="text-muted-foreground font-medium">
                  {batches.filter((b) => b.status === "In Transit").length} PSPs Pending
                </span>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-outline text-[11px] font-bold uppercase tracking-wider">
                  <span>Reconciliation Discrepancies</span>
                  <PortalIcon name="warning" className={`text-[18px] ${discrepancyBatches.length > 0 ? "text-error" : "text-primary"}`} />
                </div>
                <div className={`mt-2 font-headline text-2xl font-bold tracking-tight ${discrepancyBatches.length > 0 ? "text-error" : "text-primary"}`}>
                  {discrepancyBatches.length} Discrepancies
                </div>
              </div>
              <div className={`mt-4 pt-3 flex items-center justify-between text-[11px] -mx-5 -mb-5 px-5 py-2.5 ${discrepancyBatches.length > 0 ? "bg-error-container/20" : "bg-primary-fixed/40"}`}>
                <span className={`font-bold ${discrepancyBatches.length > 0 ? "text-error" : "text-primary"}`}>
                  {fmtUsd(netDelta)} Net Variance
                </span>
                <span className="text-muted-foreground font-medium">
                  {discrepancyBatches.length > 0 ? "Action Required" : "All Balanced"}
                </span>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-outline text-[11px] font-bold uppercase tracking-wider">
                  <span>Avg Settlement Lag</span>
                  <PortalIcon name="speed" className="text-[18px] text-muted-foreground" />
                </div>
                <div className="mt-2 font-headline text-2xl font-bold text-on-surface tracking-tight">
                  1.4 Days <span className="text-xs font-normal text-muted-foreground tracking-normal">vs ≤ 2.0d SLA</span>
                </div>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] bg-surface-container-low/60 -mx-5 -mb-5 px-5 py-2.5">
                <span className="text-muted-foreground font-medium">Stripe 1.1d · Adyen 1.2d</span>
                <span className="text-primary font-bold">In Compliance</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.02)] flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-low rounded-xl">
                <PortalIcon name="account_balance" className="text-outline text-[16px]" />
                <select
                  aria-label="Filter by payment gateway"
                  value={gatewayFilter}
                  onChange={(e) => {
                    setGatewayFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-on-surface outline-none cursor-pointer"
                >
                  <option value="all">All Gateways (Stripe, Adyen, CKO, BitPay)</option>
                  <option value="Stripe Direct">Stripe Direct</option>
                  <option value="Adyen Global">Adyen Global</option>
                  <option value="Checkout.com">Checkout.com</option>
                  <option value="BitPay Crypto">BitPay Crypto</option>
                </select>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-low rounded-xl">
                <PortalIcon name="calendar_view_day" className="text-outline text-[16px]" />
                <select
                  aria-label="Clearing cycle"
                  value={cycleFilter}
                  onChange={(e) => setCycleFilter(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-on-surface outline-none cursor-pointer"
                >
                  <option>Semi-Monthly (15-day clearing)</option>
                  <option>Daily Cutoff</option>
                  <option>Weekly Standard</option>
                  <option>Monthly Consolidated</option>
                </select>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-low rounded-xl text-xs font-semibold text-on-surface">
                <PortalIcon name="date_range" className="text-outline text-[16px]" />
                <span>Apr 15, 2026 – Apr 30, 2026 (UTC)</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-low rounded-xl">
                <PortalIcon name="filter_list" className="text-outline text-[16px]" />
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-on-surface outline-none cursor-pointer"
                >
                  <option value="all">All Statuses (Matched, Variance, Pending)</option>
                  <option value="Matched">Matched Only</option>
                  <option value="Variance">Variance Only</option>
                  <option value="In Transit">In Transit Only</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold">
                Showing {filteredBatches.length} batches
              </span>
              <button
                type="button"
                onClick={() => {
                  setGatewayFilter("all");
                  setStatusFilter("all");
                  setSearchQuery("");
                  setPage(1);
                }}
                className="text-xs font-semibold text-outline hover:text-on-surface flex items-center gap-1 transition-colors"
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                Reset Filters
              </button>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                <h2 className="font-headline font-bold text-base text-on-surface">
                  Reconciliation Summary ({cycleFilter})
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold">
                  {platformSummaryTotal > 0
                    ? `${((pspSummaryTotal / platformSummaryTotal) * 100).toFixed(2)}% Parity`
                    : "100% Parity"}
                </span>
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">
                Dual-Entry Audit Reference:{" "}
                <code className="font-mono text-on-surface bg-surface-container-low px-1.5 py-0.5 rounded">AUD-2026-Q2-SEM2</code>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-surface-container-low p-4 rounded-xl">
                <div className="flex items-center justify-between text-outline text-xs font-semibold">
                  <span>Platform-Side Internal Total</span>
                  <PortalIcon name="database" className="text-[16px]" />
                </div>
                <div className="mt-2 font-headline text-xl font-bold text-on-surface">
                  {fmtUsd(platformSummaryTotal)} <span className="text-xs font-normal text-muted-foreground">USD</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1">Gross volume across {filteredBatches.length} filtered clearing batches</p>
              </div>
              <div className="bg-surface-container-low p-4 rounded-xl">
                <div className="flex items-center justify-between text-outline text-xs font-semibold">
                  <span>PSP-Side Received Total</span>
                  <PortalIcon name="account_balance_wallet" className="text-[16px]" />
                </div>
                <div className="mt-2 font-headline text-xl font-bold text-on-surface">
                  {fmtUsd(pspSummaryTotal)} <span className="text-xs font-normal text-muted-foreground">USD</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1">Confirmed bank wires + recognized gateway processor balance</p>
              </div>
              <div className={`p-4 rounded-xl flex flex-col justify-between ${summaryVariance !== 0 ? "bg-tertiary/10" : "bg-primary-fixed/30"}`}>
                <div>
                  <div className={`flex items-center justify-between text-xs font-bold ${summaryVariance !== 0 ? "text-tertiary" : "text-primary"}`}>
                    <span>Net Reconciliation Delta</span>
                    <PortalIcon name="balance" className="text-[16px]" />
                  </div>
                  <div className={`mt-2 font-headline text-xl font-bold ${summaryVariance !== 0 ? "text-tertiary" : "text-primary"}`}>
                    {fmtUsd(summaryVariance)} <span className="text-xs font-medium">USD</span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    {summaryVariance !== 0
                      ? "Click Inspect or Reconcile on flagged batches to post compensating ledger entries"
                      : "Zero residual variance across currently filtered settlement batches"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.03)] overflow-hidden">
            <div className="p-5 flex flex-wrap items-center justify-between gap-4 bg-surface-container-lowest">
              <div className="flex items-center gap-3">
                <h3 className="font-headline font-bold text-base text-on-surface">Settlement Batches</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-xs font-bold text-on-surface">
                  {filteredBatches.length} Loaded
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-outline text-[16px]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    className="ps-8 pe-4 py-1.5 rounded-xl bg-surface-container-low text-xs text-on-surface placeholder-outline focus:outline-none focus:bg-surface-container-high w-64 transition-all"
                    placeholder="Search batch, PSP, file ID..."
                    type="text"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportMasterCsv}
                  className="px-3.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-bold flex items-center gap-1.5 transition-all"
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  Export Master CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-[11px] font-bold uppercase tracking-wider text-outline">
                    <th className="py-3 px-5">PSP &amp; Rail ID</th>
                    <th className="py-3 px-4">Period</th>
                    <th className="py-3 px-4 text-end">Platform Total</th>
                    <th className="py-3 px-4 text-end">PSP Total</th>
                    <th className="py-3 px-4 text-end">Variance</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Settled</th>
                    <th className="py-3 px-4">Settlement File</th>
                    <th className="py-3 px-5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-surface-container/60">
                  {paginatedBatches.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 px-6 text-center text-xs text-muted-foreground">
                        No settlement batches match your current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedBatches.map((batch) => (
                      <tr
                        key={batch.id}
                        className={`transition-colors ${
                          batch.status === "Variance" ? "bg-tertiary/5 hover:bg-tertiary/10" : "hover:bg-surface-container-low/50"
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs ${
                                batch.status === "Variance"
                                  ? "bg-tertiary/20 text-tertiary"
                                  : "bg-surface-container-high text-primary"
                              }`}
                            >
                              {batch.letter}
                            </div>
                            <div>
                              <span className="font-bold text-on-surface block leading-tight">{batch.psp}</span>
                              <span className="text-[10px] text-outline font-mono">{batch.railId}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[11px] text-on-surface">{batch.period}</td>
                        <td className="py-3.5 px-4 text-end font-medium text-on-surface">{fmtUsd(batch.platformTotal)}</td>
                        <td className="py-3.5 px-4 text-end font-medium text-on-surface">{fmtUsd(batch.pspTotal)}</td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono font-bold ${
                            batch.variance !== 0 ? "text-error" : "text-primary"
                          }`}
                        >
                          {fmtUsd(batch.variance)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {batch.status === "Matched" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold">
                              <PortalIcon name="check_circle" className="text-[12px]" />
                              Matched
                            </span>
                          )}
                          {batch.status === "Variance" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-error-container text-destructive-foreground-container text-[10px] font-bold">
                              <PortalIcon name="warning" className="text-[12px]" />
                              Variance
                            </span>
                          )}
                          {batch.status === "In Transit" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-bold">
                              <PortalIcon name="hourglass_top" className="text-[12px]" />
                              In Transit
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground">{batch.settledAgo}</td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleDownloadBatchFile(batch)}
                            className="font-mono text-[10px] text-outline hover:text-primary flex items-center gap-1 bg-surface-container-low px-2 py-0.5 rounded transition-colors"
                          >
                            <PortalIcon name="attachment" className="text-[12px]" />
                            {batch.filename}
                          </button>
                        </td>
                        <td className="py-3.5 px-5 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openInspector(batch)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                batch.status === "Variance"
                                  ? "bg-tertiary text-on-tertiary shadow-sm"
                                  : "bg-surface-container-high hover:bg-surface-variant text-on-surface font-semibold"
                              }`}
                            >
                              {batch.status === "Variance" ? "Inspect" : "View"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadBatchFile(batch)}
                              className="p-1 rounded-lg hover:bg-surface-container-high text-outline hover:text-on-surface"
                              title="Download Settlement File"
                            >
                              <PortalIcon name="file_download" className="text-[16px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-surface-container-low/50 flex flex-wrap items-center justify-between gap-4 text-xs text-muted-foreground">
              <div>
                Showing <span className="font-bold text-on-surface">{filteredBatches.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</span> to{" "}
                <span className="font-bold text-on-surface">{Math.min(safePage * pageSize, filteredBatches.length)}</span> of{" "}
                <span className="font-bold text-on-surface">{filteredBatches.length}</span> settlement batches
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-high text-on-surface disabled:text-outline disabled:cursor-not-allowed text-xs font-semibold"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                  <button
                    key={pNum}
                    type="button"
                    onClick={() => setPage(pNum)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      pNum === safePage
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-surface-container-high text-on-surface hover:bg-surface-variant font-semibold"
                    }`}
                  >
                    {pNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface disabled:text-outline disabled:cursor-not-allowed text-xs font-semibold"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl flex items-start gap-3 shadow-[0_2px_8px_rgba(46,50,48,0.02)]">
            <PortalIcon name="lock" className="text-primary text-[20px] mt-0.5 flex-shrink-0" />
            <div className="text-[11px] leading-relaxed text-muted-foreground">
              <strong className="text-on-surface font-semibold">SEC Rule 17a-4 &amp; SOX 404 Immutable Financial Ledger Attestation</strong> — All platform-to-PSP clearing schedules, fee schedules, and discrepancy adjustments are cryptographically anchored into WORM storage. Merkle Root:{" "}
              <code className="font-mono text-on-surface bg-surface-container px-1 py-0.5 rounded">0x9f4a218d...8812c3f</code> · Clearing Engine Node{" "}
              <code className="font-mono text-on-surface bg-surface-container px-1 py-0.5 rounded">LD4-SETTLE-01</code>.
            </div>
          </div>
        </div>
      </div>

      {/* Settlement Batch Inspector Drawer (Only open when a batch is clicked) */}
      {selectedBatch && (
        <>
          <div
            onClick={() => setSelectedBatch(null)}
            className="fixed inset-0 bg-on-surface/20 backdrop-blur-sm z-40 transition-opacity duration-300"
          />
          <aside className="fixed top-0 end-0 h-full w-full max-w-2xl bg-surface-container-lowest z-50 shadow-2xl flex flex-col justify-between">
            <div className="p-6 bg-surface-container-low/70 flex items-start justify-between">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-tertiary/20 flex items-center justify-center text-tertiary font-bold text-lg flex-shrink-0">
                  {selectedBatch.letter}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-headline font-bold text-lg text-on-surface">
                      Settlement Report — {selectedBatch.psp}
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        selectedBatch.status === "Variance"
                          ? "bg-error-container text-destructive-foreground-container"
                          : selectedBatch.status === "Matched"
                            ? "bg-primary-fixed text-primary-foreground-fixed"
                            : "bg-tertiary-fixed text-on-tertiary-fixed"
                      }`}
                    >
                      {selectedBatch.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                    Period: {selectedBatch.period} ({selectedBatch.railId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close inspector"
                onClick={() => setSelectedBatch(null)}
                className="w-8 h-8 rounded-full bg-surface-container-high hover:bg-surface-variant flex items-center justify-center text-outline hover:text-on-surface transition-colors"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="grid grid-cols-3 gap-3 bg-surface-container-low p-4 rounded-xl">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">Platform Side</span>
                  <span className="font-headline font-bold text-base text-on-surface mt-1 block">{fmtUsd(selectedBatch.platformTotal)}</span>
                  <span className="text-[10px] text-muted-foreground">{selectedBatch.txCount} Transactions</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">PSP Bank Settle</span>
                  <span className="font-headline font-bold text-base text-on-surface mt-1 block">{fmtUsd(selectedBatch.pspTotal)}</span>
                  <span className="text-[10px] text-muted-foreground">Gross Wire Confirmed</span>
                </div>
                <div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider block ${selectedBatch.variance !== 0 ? "text-error" : "text-primary"}`}>
                    Net Variance
                  </span>
                  <span className={`font-headline font-bold text-base mt-1 block ${selectedBatch.variance !== 0 ? "text-error" : "text-primary"}`}>
                    {fmtUsd(selectedBatch.variance)}
                  </span>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    {selectedBatch.platformTotal > 0
                      ? `${((Math.abs(selectedBatch.variance) / selectedBatch.platformTotal) * 100).toFixed(2)}% Deviation`
                      : "0.00%"}
                  </span>
                </div>
              </div>

              <div className="px-4 py-3 bg-surface-container rounded-xl flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-on-surface font-mono text-[11px]">
                  <PortalIcon name="sim_card_download" className="text-primary text-[18px]" />
                  <span>{selectedBatch.filename}</span>
                  <span className="text-outline text-[10px]">(SHA256: {selectedBatch.shaShort})</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold uppercase">
                  Verified SHA256
                </span>
              </div>

              <div className="flex items-center gap-6 border-b border-surface-container-high pt-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab("summary")}
                  className={`pb-3 border-b-2 font-headline font-semibold text-xs tracking-wide flex items-center gap-1.5 transition-all ${
                    drawerTab === "summary"
                      ? "text-primary border-primary"
                      : "text-outline border-transparent hover:text-on-surface"
                  }`}
                >
                  <PortalIcon name="analytics" className="text-[16px]" />
                  Summary &amp; Breakdown
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab("flagged")}
                  className={`pb-3 border-b-2 font-headline font-semibold text-xs tracking-wide flex items-center gap-1.5 transition-all ${
                    drawerTab === "flagged"
                      ? "text-primary border-primary"
                      : "text-outline border-transparent hover:text-on-surface"
                  }`}
                >
                  <PortalIcon name="receipt_long" className="text-[16px]" />
                  Flagged Entries ({selectedBatch.flaggedEntries.length})
                </button>
              </div>

              {drawerTab === "summary" ? (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <h4 className="font-headline font-bold text-xs uppercase tracking-wider text-outline">Waterfall Clearing Reconciliation</h4>
                    <div className="bg-surface-container-low rounded-xl p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-on-surface">Gross Captured Order Volume</span>
                        <span className="font-mono font-bold text-on-surface">{fmtUsd(selectedBatch.platformTotal)}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Interchange &amp; Scheme Assessment</span>
                        <span className="font-mono text-error">{fmtUsd(selectedBatch.interchangeFee)}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Rolling Reserve Retention</span>
                        <span className="font-mono text-tertiary">{fmtUsd(selectedBatch.rollingReserve)}</span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>FX Multi-Rail Settlement Spread</span>
                        <span className="font-mono text-muted-foreground">{fmtUsd(selectedBatch.fxSpread)}</span>
                      </div>
                      <div className="pt-2 border-t border-border/30 flex items-center justify-between font-bold text-on-surface">
                        <span>Expected Net Bank Remittance</span>
                        <span className="font-mono">{fmtUsd(selectedBatch.expectedNet)}</span>
                      </div>
                      <div className={`flex items-center justify-between text-xs font-semibold pt-1 ${selectedBatch.variance !== 0 ? "text-error" : "text-primary"}`}>
                        <span>Unreconciled PSP File Variance</span>
                        <span className="font-mono">{fmtUsd(selectedBatch.variance)}</span>
                      </div>
                    </div>
                  </div>
                  <div className={`p-4 rounded-xl space-y-2 ${selectedBatch.variance !== 0 ? "bg-error-container/30" : "bg-primary-fixed/30"}`}>
                    <div className={`flex items-center gap-2 font-bold text-xs ${selectedBatch.variance !== 0 ? "text-error" : "text-primary"}`}>
                      <PortalIcon name="troubleshoot" className="text-[16px]" />
                      <span>Root Cause Diagnostics — Automated Matching Engine</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-on-surface-variant">{selectedBatch.diagnostic}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <h4 className="font-headline font-bold text-xs uppercase tracking-wider text-outline">Unmapped Surcharge Records</h4>
                  {selectedBatch.flaggedEntries.length === 0 ? (
                    <div className="p-6 rounded-xl bg-surface-container-low text-center text-xs text-muted-foreground">
                      No unmapped or flagged surcharge records remain on this batch.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedBatch.flaggedEntries.map((entry) => (
                        <div key={entry.id} className="p-3 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono font-bold text-on-surface block">{entry.id}</span>
                            <span className="text-[11px] text-muted-foreground">{entry.description}</span>
                          </div>
                          <span className="font-mono font-bold text-error">{fmtUsd(entry.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-6 bg-surface-container-low/70 flex flex-col gap-2.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => openAdjustModal(selectedBatch)}
                  className="flex-1 py-3 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold tracking-wide flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(74,124,89,0.25)] transition-all"
                >
                  <PortalIcon name="published_with_changes" className="text-[18px]" />
                  Adjust Ledger &amp; Reconcile
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadAuditZipBundle(selectedBatch)}
                  className="px-4 py-3 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-semibold flex items-center gap-2 transition-all"
                >
                  <PortalIcon name="archive" className="text-[16px]" />
                  Audit ZIP
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBatch(null)}
                className="w-full text-center py-1.5 text-xs font-medium text-outline hover:text-on-surface transition-colors"
              >
                Dismiss Inspector Drawer
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Adjust Ledger & Reconcile Modal */}
      {adjustBatch && (
        <div className="fixed inset-0 z-50 bg-[#1e1a13]/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div aria-modal="true" className="w-full max-w-[680px] my-auto bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-7 relative overflow-hidden flex flex-col gap-5 text-on-surface" role="dialog">
            <div className="flex items-start justify-between gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-error-container text-error text-[10px] font-bold tracking-wider uppercase">
                    Financial Ledger Adjustment
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold tracking-wider uppercase">
                    SOX 404 Dual Sign-Off
                  </span>
                </div>
                <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface leading-snug">
                  Post Ledger Adjustment &amp; Clear Variance
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Reconcile <span className="font-semibold text-error">{fmtUsd(adjustBatch.variance)}</span> on {adjustBatch.psp} batch{" "}
                  <code className="px-1.5 py-0.5 bg-surface-container rounded font-mono text-[11px]">{adjustBatch.filename}</code>.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setAdjustBatch(null)}
                className="p-2 rounded-xl text-outline hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <form onSubmit={handleAuthorizeAdjustment} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Adjustment Classification
                  </label>
                  <select
                    value={adjClassification}
                    onChange={(e) => setAdjClassification(e.target.value)}
                    className="w-full bg-surface-container text-xs font-medium text-on-surface rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option>PSP Fee Misclassification (Chargeback / Surcharge)</option>
                    <option>Foreign Exchange FX Slippage / Conversion Drift</option>
                    <option>Delayed Rolling Reserve Deductions</option>
                    <option>Interchange++ Direct Scheme Assessment Offset</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">Debit Account (DR)</label>
                  <select
                    value={adjDebitAcct}
                    onChange={(e) => setAdjDebitAcct(e.target.value)}
                    className="w-full bg-surface-container text-xs font-medium text-on-surface rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option>6020 - Payment Gateway &amp; Processing Fees</option>
                    <option>6035 - Card Brand Scheme Assessments</option>
                    <option>6040 - Dispute Remediation Expenses</option>
                    <option>6900 - Treasury Foreign Exchange Loss</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant">Credit Account (CR)</label>
                  <select
                    value={adjCreditAcct}
                    onChange={(e) => setAdjCreditAcct(e.target.value)}
                    className="w-full bg-surface-container text-xs font-medium text-on-surface rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option>1040 - Adyen Clearing Escrow Account</option>
                    <option>1020 - Operating Cash Treasury Ledger</option>
                    <option>1090 - Unallocated Gateway Holding Pool</option>
                  </select>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="auditMemo">
                    Statutory Audit Justification Memo <span className="text-error">*</span>
                  </label>
                  <textarea
                    id="auditMemo"
                    rows={2}
                    value={adjMemo}
                    onChange={(e) => setAdjMemo(e.target.value)}
                    className="w-full bg-surface-container text-xs text-on-surface rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 p-3 bg-surface-container rounded-xl cursor-pointer select-none">
                <input
                  checked={adjSoxAck}
                  onChange={(e) => setAdjSoxAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                  type="checkbox"
                />
                <span className="text-xs text-on-surface leading-snug">
                  I confirm this compensating entry adjusts the general ledger without altering immutable PSP source settlement files (
                  <span className="font-bold">SOX 404 Section 404(b)</span>).
                </span>
              </label>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setAdjustBatch(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  Cancel &amp; Keep Flagged
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      toast({ title: "Adjustment saved as draft", description: `${adjustBatch.id} memo staged.`, variant: "info" });
                      setAdjustBatch(null);
                    }}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-all"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-primary-foreground bg-primary hover:bg-primary/90 shadow-md flex items-center justify-center gap-2"
                  >
                    <PortalIcon name="done_all" className="text-[16px]" />
                    <span>Authorize &amp; Post Adjustment ({fmtUsd(Math.abs(adjustBatch.variance))})</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Generate Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface-bright rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-5 bg-surface-container-low border-b border-surface-container flex items-center justify-between">
              <h3 className="text-base font-headline font-bold text-on-surface">Generate Settlement Clearing Report</h3>
              <button type="button" onClick={() => setShowReportModal(false)} className="p-1 text-muted-foreground hover:text-on-surface">
                <PortalIcon name="close" />
              </button>
            </div>
            <form onSubmit={handleGenerateReport} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold uppercase text-muted-foreground mb-1">Gateway Scope</label>
                <select
                  value={reportPsp}
                  onChange={(e) => setReportPsp(e.target.value)}
                  className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-semibold text-on-surface"
                >
                  <option>All Gateways</option>
                  <option>Stripe Direct</option>
                  <option>Adyen Global</option>
                  <option>Checkout.com</option>
                  <option>BitPay Crypto</option>
                </select>
              </div>
              <div>
                <label className="block font-bold uppercase text-muted-foreground mb-1">Clearing Cycle</label>
                <select
                  value={reportCycle}
                  onChange={(e) => setReportCycle(e.target.value)}
                  className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-semibold text-on-surface"
                >
                  <option>Semi-Monthly (15-day clearing)</option>
                  <option>Daily Cutoff</option>
                  <option>Weekly Standard</option>
                  <option>Monthly Consolidated</option>
                </select>
              </div>
              <div>
                <label className="block font-bold uppercase text-muted-foreground mb-1">Period Window</label>
                <input
                  value={reportRange}
                  onChange={(e) => setReportRange(e.target.value)}
                  className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-mono text-on-surface"
                  type="text"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-muted-foreground hover:text-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold shadow-md"
                >
                  Generate &amp; Export CSV
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
