"use client";

/**
 * Payout Detail (Admin-side) — view-id: `payout-detail`
 *
 * Moved out of `modules/stitch/pages/` (R2-W3-03): it reads the real
 * payout store (applyPayoutDecision / AML freeze state) and mock-data by
 * reference, so it is a product surface, not a stitch reference render —
 * keeping it in stitch would make the CI poster guard (a product-claimed
 * id must not resolve to a stitch component) fail.
 *
 * Source: stitch_screens/payout_detail_po_94102_elena_althaus
 * Spec: [NEW] · overlay states: 2/2 wired
 * States: payout_detail_add_note_sheet_state✓, payout_detail_reverse_payout_destructive_confirmation_alertdialog_state✓
 */

import * as React from "react";
import { MsIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
// R3-F02 (hand-wired; regenerating this page drops the banner below):
// the payout detail sheet must read the AML freeze state + block reason.
import {
  applyPayoutDecision,
  effectivePayoutStatus,
  payoutAmlBlock,
  usePayoutVersion,
} from "@/modules/payouts/payout-store";
import { getTenantPayouts, type Payout } from "@/lib/platform/mock-data";
import { formatCurrency } from "@/components/platform/status";

export function PayoutDetailPage() {
  const { router, navigate, runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  usePayoutVersion();
  // Look up the payout by reference from real mock-data instead of
  // hardcoded stitch poster data. The detail overlay passes { id: p.reference }
  // via router.params.id.
  const reference = router.params.id ?? "";
  const rawPayout = getTenantPayouts(tid).find((p) => p.reference === reference);
  const payout = rawPayout
    ? { ...rawPayout, status: effectivePayoutStatus(rawPayout) }
    : undefined;
  const currency = payout?.currency ?? runtime.tenant?.currency ?? "USD";
  const displayRef = payout?.reference ?? reference ?? "#PO-…";
  const displayName = payout?.traderName ?? "Unknown trader";
  const displayAmount = payout ? formatCurrency(payout.amount, currency) : "—";
  const displayNet = payout
    ? formatCurrency((payout.amount * (payout.profitSplit ?? 80)) / 100, currency)
    : "—";
  const aml = payoutAmlBlock(reference);
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const [explorerOpen, setExplorerOpen] = React.useState(false);
  const [stampOpen, setStampOpen] = React.useState(false);
  const [auditQuery, setAuditQuery] = React.useState("");
  const [noteCategory, setNoteCategory] = React.useState<"kyc" | "risk" | "treasury" | "account" | "exception">("kyc");
  const [noteVisibility, setNoteVisibility] = React.useState<"internal" | "public">("internal");
  const [noteText, setNoteText] = React.useState(
    "Quarterly compliance audit confirmation: Trader identity KYC Tier 3 re-verified against Sumsub biometric record #SUM-882049. Ledger debit of $24,500 verified against MT5 terminal bridge tick history with 0 overlapping positions. Approved by Senior Desk Operator Morgan Vance.",
  );
  const [noteTags, setNoteTags] = React.useState<string[]>(["sumsub-verified", "zero-drawdown", "hwm-reset-confirmed"]);
  const [newTagInput, setNewTagInput] = React.useState("");
  const [addingTag, setAddingTag] = React.useState(false);
  const [addedAuditNotes, setAddedAuditNotes] = React.useState<Array<{
    id: string;
    ts: string;
    actor: string;
    role: string;
    category: string;
    visibility: string;
    text: string;
  }>>([]);

  const copyText = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    toast({ title: `${label} copied`, description: value });
  };

  const downloadReceipt = () => {
    const content = [
      `PAYOUT SETTLEMENT RECEIPT`,
      `========================================`,
      `Reference:        ${displayRef}`,
      `Trader:           ${displayName} (${payout?.traderId ?? "—"})`,
      `Status:           ${(payout?.status ?? "settled").toUpperCase()}`,
      `Payment Method:   ${payout?.method ?? "USDT TRC-20"}`,
      `Gross Amount:     ${displayAmount}`,
      `Profit Split:     ${payout ? `${payout.profitSplit}%` : "80%"}`,
      `Net Disbursed:    ${displayNet}`,
      `Beneficiary:      TTX94a2b89c71e0971b489c0288f1`,
      `Tx Hash:          0x88f1a942b00ef901239c38e91244`,
      `Invoice:          #INV-2025-0941`,
      `Attestation:      SEC Rule 17a-4 / HSM Key #0x9482`,
      `Generated At:     ${new Date().toISOString()}`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payout-receipt-${displayRef.replace(/[^a-zA-Z0-9_-]/g, "")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Receipt downloaded", description: `Saved settlement receipt for ${displayRef}.` });
  };

  const handleHoldBlockedOrToggle = () => {
    if (!payout?.reference) return;
    if (payout.status === "paid" || payout.status === "rejected") {
      toast({
        title: "Disbursement sealed",
        description: `${displayRef} is already ${payout.status}. Use Reverse (Clawback) with compliance sign-off if a clawback is required.`,
      });
      return;
    }
    const res = applyPayoutDecision(payout.reference, "escalated", { reason: "Compliance hold placed from payout detail" });
    if (res.ok) {
      toast({ title: "Payout placed on hold", description: `${displayRef} moved to compliance hold.` });
    } else {
      toast({ title: "Hold blocked", description: res.reason, variant: "destructive" });
    }
  };
  return (
    <>
      <div className="flex flex-col w-full space-y-6 pb-28">
        {aml && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3">
            <MsIcon name="warning" className="text-[20px] text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-rose-700 dark:text-rose-300">
                AML HOLD · Case {aml.caseId} — {aml.typology}
              </p>
              <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
                {aml.risk.toUpperCase()} risk · this payout cannot be approved, processed or paid until the case releases the freeze.
                Release requires compliance.aml.approve on the AML case.
              </p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
              onClick={() => navigate("aml-case", { id: aml.caseId })}
            >
              <MsIcon name="shield" className="text-[14px]" />
              Open AML Case
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-surface-container-low px-5 py-3 rounded-xl shadow-sm">
          <div className="flex items-center gap-3 flex-wrap">
            <button type="button" className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-primary hover:bg-surface-container transition-colors" onClick={() => navigate("payouts")}>
              <MsIcon name="arrow_back" className="text-[16px]" />
              <span>Back to Payouts</span>
            </button>
            <div className="h-4 w-[1px] bg-outline-variant/60"></div>
            <nav className="flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-tsc">
              <span>Operations Core</span>
              <span className="text-outline-variant">/</span>
              <a className="hover:text-primary transition-colors" href="#payouts" onClick={(e) => { e.preventDefault(); navigate("payouts"); }}>Payouts</a>
              <span className="text-outline-variant">/</span>
              <span className="text-on-surface">Payout Detail</span>
            </nav>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-mono tracking-tight font-medium">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span>{"SETTLEMENT GATEWAY // ACTIVE · HSM KEY #0x9482"}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold tracking-wider uppercase">
<MsIcon name="verified" className="text-[14px] text-tertiary" />
              <span>SEC RULE 17a-4 / MiFID II AUDITED RECORD</span>
            </div>
          </div>
        </div>
        <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute -right-16 -top-16 w-56 h-56 bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-xl lg:text-2xl font-bold tracking-tight text-on-surface bg-surface-container-high px-3 py-1 rounded-lg">{displayRef}</span>
              <button type="button" onClick={() => copyText(displayRef, "Reference ID")} className="inline-flex items-center gap-1.5 text-xs text-primary font-semibold hover:bg-surface-container px-2.5 py-1 rounded-lg transition-colors" title="Copy Reference ID">
<MsIcon name="content_copy" className="text-[16px]" />
                <span>Copy Reference</span>
              </button>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold text-xs ${payout?.status === "rejected" ? "bg-error-container text-on-error-container" : "bg-primary-fixed text-on-primary-fixed"}`}>
<MsIcon name="check_circle" className="text-[14px]" />
                {payout
                  ? payout.status === "paid"
                    ? "SETTLED & CLEARED"
                    : payout.status === "approved"
                    ? "APPROVED"
                    : payout.status === "processing"
                    ? "PROCESSING"
                    : payout.status === "rejected"
                    ? "REJECTED"
                    : "PENDING"
                  : "—"}
              </span>
              <span className="text-xs text-on-surface-variant font-medium bg-surface-container-low px-2.5 py-1 rounded-md">{payout ? `${payout.method}` : "—"}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-sm text-on-surface-variant">
              <span className="font-semibold text-on-surface">{displayName}</span>
              <span className="text-outline-variant">·</span>
              <span className="font-mono text-xs">{payout ? `Trader ${payout.traderId}` : "—"}</span>
              <span className="text-outline-variant">·</span>
              <span className="font-semibold text-on-surface">Gross: {displayAmount}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => navigate("trader-detail", payout?.traderId ? { id: payout.traderId } : undefined)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-primary bg-surface-container hover:bg-surface-container-high transition-colors"
            >
<MsIcon name="person_search" className="text-[16px]" />
              <span>View Trader Profile ↗</span>
            </button>
            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors"
            >
<MsIcon name="receipt_long" className="text-[16px]" />
              <span>Invoice #INV-2025-0941 ↗</span>
            </button>
            <button
              type="button"
              onClick={downloadReceipt}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-on-primary hover:opacity-90 shadow-sm transition-all"
            >
<MsIcon name="download" className="text-[16px]" />
              <span>Download Receipt PDF</span>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Requested At</span>
<MsIcon name="schedule" className="text-[16px] text-tertiary" />
            </div>
            <div>
              <p className="font-headline font-bold text-sm text-on-surface">{payout?.createdAt ? new Date(payout.createdAt).toLocaleDateString("en-US") : "May 28, 2025"}</p>
              <p className="text-[11px] font-mono text-on-surface-variant">13:40:12 UTC</p>
            </div>
            <p className="text-[10px] text-primary font-semibold mt-2">Passed initial checks</p>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Gross Amount</span>
<MsIcon name="payments" className="text-[16px] text-primary" />
            </div>
            <div>
              <p className="font-headline font-bold text-base text-on-surface">$24,500.00</p>
              <p className="text-[11px] text-on-surface-variant">USD Currency</p>
            </div>
            <p className="text-[10px] text-on-surface-variant mt-2">Disbursable profit pool</p>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Profit Split</span>
<MsIcon name="pie_chart" className="text-[16px] text-tertiary" />
            </div>
            <div>
              <p className="font-headline font-bold text-sm text-primary">{payout ? payout.profitSplit + "% / " + (100 - payout.profitSplit) + "%" : "80% / 20%"}</p>
              <p className="text-[11px] font-mono text-on-surface-variant">$19,600 / $4,900</p>
            </div>
            <p className="text-[10px] text-tsc font-semibold mt-2">Trader / Desk Ratio</p>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Payment Method</span>
<MsIcon name="currency_exchange" className="text-[16px] text-primary" />
            </div>
            <div>
              <p className="font-headline font-bold text-sm text-on-surface">{payout?.method ?? "USDT TRC-20"}</p>
              <p className="text-[11px] text-on-surface-variant truncate">Tron · Hot Vault-01</p>
            </div>
            <p className="text-[10px] text-primary font-semibold mt-2">Direct Settlement</p>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Processing Latency</span>
<MsIcon name="timer" className="text-[16px] text-tertiary" />
            </div>
            <div>
              <p className="font-headline font-bold text-base text-on-surface">45 mins</p>
              <p className="text-[11px] text-on-surface-variant">Pre-flight: 1.4s</p>
            </div>
            <p className="text-[10px] text-primary font-semibold mt-2">SLA 120m target</p>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-tsc mb-2">
              <span className="font-label text-[10px] uppercase font-bold tracking-wider">Settlement Date</span>
<MsIcon name="done_all" className="text-[16px] text-primary" />
            </div>
            <div>
              <p className="font-headline font-bold text-sm text-on-surface">{payout?.processedAt ? new Date(payout.processedAt).toLocaleDateString("en-US") : "May 28, 2025"}</p>
              <p className="text-[11px] font-mono text-on-surface-variant">14:25:08 UTC</p>
            </div>
            <p className="text-[10px] text-on-surface-variant mt-2">Block #68,912,402</p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
              <div className="flex items-center justify-between pb-4 mb-6 bg-surface-container-low/50 -mx-6 -mt-6 p-6 rounded-t-2xl">
                <div>
                  <h2 className="font-headline font-bold text-lg text-on-surface">Settlement Lifecycle Stepper</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">Automated surveillance validation through multi-sig broadcast confirmation</p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-primary text-on-primary">
<MsIcon name="lock_reset" className="text-[14px]" />
                  LIFECYCLE SEALED
                </span>
              </div>
              <div className="relative pl-6 space-y-7 before:absolute before:left-2.5 before:top-2 before:bottom-3 before:w-0.5 before:bg-primary/40">
                <div className="relative group">
                  <div className="absolute -left-6 top-0 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-on-primary text-[10px] font-bold shadow-sm"><MsIcon name="check" className="text-[12px]" /></div>
                  <div className="bg-surface-container-low p-4 rounded-xl ml-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-on-surface tracking-wide uppercase">1. Requested by Trader</span>
                      <span className="font-mono text-[11px] text-tsc">May 28, 13:40:12 UTC</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1.5">
                      Elena Althaus submitted payout request of
                      <strong className="text-on-surface">$24,500.00 USD</strong>
                      via Trader Portal v4.2. Target address: TRC-20 beneficiary wallet.
                    </p>
                    <div className="mt-2.5 flex items-center gap-2 text-[11px] text-tsc font-mono bg-surface-container px-2.5 py-1 rounded">
                      <span>Client Session: DE-BER-RESIDENTIAL-45</span>
                      <span>·</span>
                      <span>2FA WebAuthn Verified</span>
                    </div>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -left-6 top-0 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-on-primary text-[10px] font-bold shadow-sm"><MsIcon name="check" className="text-[12px]" /></div>
                  <div className="bg-surface-container-low p-4 rounded-xl ml-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-on-surface tracking-wide uppercase">2. Pre-Flight Algorithmic Clearance</span>
                      <span className="font-mono text-[11px] text-tsc">May 28, 13:41:26 UTC</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1.5">
                      Surveillance Daemon v4.12 ran 14 pre-flight checks in 1.4s. Result:
                      <span className="text-primary font-bold">ALL PASS</span>
                      . 0 open positions, 0 daily drawdown violations, 0 tick manipulation flags, max leverage adherence confirmed.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <span className="px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed text-[10px] font-bold">0 OPEN LOTS</span>
                      <span className="px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed text-[10px] font-bold">IP CONSISTENCY 99.4%</span>
                      <span className="px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed text-[10px] font-bold">DRAWDOWN BUFFER: $8,240</span>
                    </div>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -left-6 top-0 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-on-primary text-[10px] font-bold shadow-sm"><MsIcon name="check" className="text-[12px]" /></div>
                  <div className="bg-surface-container-low p-4 rounded-xl ml-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-on-surface tracking-wide uppercase">3. Desk Supervisor Approval</span>
                      <span className="font-mono text-[11px] text-tsc">May 28, 14:15:02 UTC</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1.5">

                Manual desk review conducted by <strong className="text-on-surface">Morgan Vance (Senior Desk Operator)</strong>. Note: <em>"Verified KYC Tier 3 and trading consistency. Sweep approved for full disbursable balance."</em>

                    </p>
                    <div className="mt-2.5 inline-flex items-center gap-2 text-[11px] text-on-tertiary-container bg-tertiary-fixed px-2.5 py-1 rounded">
<MsIcon name="verified_user" className="text-[14px]" />
                      <span>Desk Stamp: OP-VANCE-LDN-8812</span>
                    </div>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -left-6 top-0 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-on-primary text-[10px] font-bold shadow-sm"><MsIcon name="check" className="text-[12px]" /></div>
                  <div className="bg-surface-container-low p-4 rounded-xl ml-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-on-surface tracking-wide uppercase">4. Vault Dispatch &amp; Multi-Sig Broadcast</span>
                      <span className="font-mono text-[11px] text-tsc">May 28, 14:22:11 UTC</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1.5">
                      Automated Treasury Engine unlocked
                      <strong className="text-on-surface">Hot Vault-01</strong>
                      with 3-of-4 hardware signers. Broadcasted transaction across Tron Validator Nodes.
                    </p>
                    <div className="mt-2 text-xs font-mono text-tsc truncate">                      Disbursed: 19,600.00 USDT · Gas: 1.50 USDT (Hot Vault Absorbed)</div>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -left-6 top-0 w-5 h-5 rounded-full bg-primary flex items-center justify-center text-on-primary text-[10px] font-bold shadow-sm"><MsIcon name="done_all" className="text-[12px]" /></div>
                  <div className="bg-surface-container p-4 rounded-xl ml-2 shadow-sm">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-xs font-bold text-primary tracking-wide uppercase">5. Settled &amp; Cleared (Final)</span>
                      <span className="font-mono text-[11px] text-tsc">May 28, 14:25:08 UTC</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1.5">                      Tron Network Node #4 registered 18 block confirmations. Account high-water mark recalibrated. Trader balance updated in MT5 ledger.</p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <span className="font-mono text-xs text-on-surface font-semibold bg-surface-container-lowest px-2 py-0.5 rounded">Tx: 0x88f1a942b00...c38e912</span>
                      <a className="text-xs text-primary font-bold hover:underline inline-flex items-center gap-1" href="#explorer" onClick={(e) => { e.preventDefault(); setExplorerOpen(true); }}>TronScan <MsIcon name="open_in_new" className="text-[14px]" /></a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-headline font-bold text-lg text-on-surface">Audit Trail &amp; Forensic Log</h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-secondary-container text-on-secondary-container">{6 + addedAuditNotes.length} Audit Events</span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Immutable event history for compliance and regulatory reporting</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
<MsIcon name="search" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[16px]" />
<input
  className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-surface-container-low text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-1 focus:ring-primary w-40"
  placeholder="Filter audit trail..."
  type="text"
  value={auditQuery}
  onChange={(e) => setAuditQuery(e.target.value)}
/>
                  </div>
                  <button className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-primary text-on-primary hover:opacity-90 transition-opacity" type="button" onClick={() => setSo0(true)}>
<MsIcon name="add_comment" className="text-[16px]" />
                    <span>+ Add Note</span>
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl bg-surface-container-low/40">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-surface-container text-on-surface font-semibold text-[11px] uppercase tracking-wider">
                      <th className="py-3 px-3.5">Timestamp</th>
                      <th className="py-3 px-3.5">Actor</th>
                      <th className="py-3 px-3.5">Action</th>
                      <th className="py-3 px-3.5">Before → After</th>
                      <th className="py-3 px-3.5">IP Hash</th>
                      <th className="py-3 px-3.5">Forensic Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container-high/60 text-on-surface-variant">
                    {addedAuditNotes
                      .filter((n) => !auditQuery.trim() || `${n.actor} ${n.category} ${n.text}`.toLowerCase().includes(auditQuery.trim().toLowerCase()))
                      .map((n) => (
                        <tr key={n.id} className="bg-primary/5 hover:bg-surface-container-high/30 transition-colors">
                          <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">{n.ts}</td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center">MV</span>
                              <div>
                                <p className="font-semibold text-on-surface text-[11px]">{n.actor}</p>
                                <p className="text-[9px] text-tsc">{n.role}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-on-primary-fixed uppercase">{n.category}_NOTE</span>
                          </td>
                          <td className="py-3 px-3.5 font-mono text-[10px] text-tsc">{n.visibility}</td>
                          <td className="py-3 px-3.5 font-mono text-[11px]">194.22.81.4</td>
                          <td className="py-3 px-3.5 text-on-surface italic">"{n.text}"</td>
                        </tr>
                      ))}
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">14:25:08</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-primary-fixed text-on-primary-fixed text-[10px] font-bold flex items-center justify-center">TN</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Tron Node #4</p>
                            <p className="text-[9px] text-tsc">Treasury Daemon</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-on-primary-fixed">FINALIZED</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px]">

<span className="text-tertiary">PENDING_TX</span> → <span className="text-primary font-bold">SETTLED</span>

                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">185.193.x.10</td>
                      <td className="py-3 px-3.5 text-on-surface">Block #68,912,402 confirmed on-chain</td>
                    </tr>
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">14:22:11</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-surface-container-highest text-on-surface text-[10px] font-bold flex items-center justify-center">TE</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Treasury Engine</p>
                            <p className="text-[9px] text-tsc">HSM Vault-01</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">VAULT_DISPATCH</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px]">

<span className="text-tsc">APPROVED</span> → <span className="text-tertiary font-bold">BROADCAST</span>

                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">10.200.4.12</td>
                      <td className="py-3 px-3.5 text-on-surface">Sweep of $19,600.00 signed by 3 keys</td>
                    </tr>
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">14:15:02</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center">MV</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Morgan Vance</p>
                            <p className="text-[9px] text-tsc">Senior Desk Operator</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-on-primary-fixed">DESK_APPROVED</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px]">

<span className="text-tsc">PRE_CHECK</span> → <span className="text-primary font-bold">APPROVED</span>

                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">194.22.81.4</td>
                      <td className="py-3 px-3.5 text-on-surface">Desk clearance signed without conditions</td>
                    </tr>
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">14:14:18</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold flex items-center justify-center">MV</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Morgan Vance</p>
                            <p className="text-[9px] text-tsc">Senior Desk Operator</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">NOTE_ADDED</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px] text-tsc">                        No state change</td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">194.22.81.4</td>
                      <td className="py-3 px-3.5 text-on-surface italic">"Verified KYC Tier 3 &amp; sweep consistency."</td>
                    </tr>
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">13:41:26</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-surface-container-highest text-on-surface text-[10px] font-bold flex items-center justify-center">SD</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Surveillance Daemon</p>
                            <p className="text-[9px] text-tsc">Core v4.12</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-on-primary-fixed">PRE_CHECK_PASS</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px]">

<span className="text-tsc">UNCHECKED</span> → <span className="text-primary font-bold">VALIDATED</span>

                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">127.0.0.1</td>
                      <td className="py-3 px-3.5 text-on-surface">14/14 automated rules clean</td>
                    </tr>
                    <tr className="hover:bg-surface-container-high/30 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[11px] whitespace-nowrap">13:40:12</td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold flex items-center justify-center">EA</span>
                          <div>
                            <p className="font-semibold text-on-surface text-[11px]">Elena Althaus</p>
                            <p className="text-[9px] text-tsc">Trader (ID #882049)</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">REQUESTED</span></td>
                      <td className="py-3 px-3.5 font-mono text-[10px]">

<span className="text-tsc">DRAFT</span> → <span className="text-tsc font-bold">SUBMITTED</span>

                      </td>
                      <td className="py-3 px-3.5 font-mono text-[11px]">84.115.19.23</td>
                      <td className="py-3 px-3.5 text-on-surface">Requested $24,500 withdrawal from MT5 account</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-on-primary font-headline font-bold text-lg shadow-sm">                    EA</div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline font-bold text-base text-on-surface">Elena Althaus</h3>
                      <span className="text-xs px-1.5 py-0.5 bg-surface-container-high rounded font-medium">🇩🇪 DE</span>
                    </div>
                    <p className="text-xs text-on-surface-variant">elena.althaus@fintech-traders.de</p>
                    <p className="text-xs font-mono text-tsc">+49 171 892041</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed">ACTIVE</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="bg-surface-container-low p-2.5 rounded-lg">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Assigned Account</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono text-xs font-bold text-on-surface">MT5-882049</span>
                    <a className="text-primary text-[11px] font-semibold hover:underline" href="#account" onClick={(e) => { e.preventDefault(); navigate("account-workspace"); }}>View ↗</a>
                  </div>
                  <p className="text-[10px] text-on-surface-variant">Funded Master Tier 1 ($100k)</p>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-lg">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Identity Verification</span>
                  <div className="flex items-center gap-1 mt-1 text-primary">
<MsIcon name="verified" className="text-[14px]" />
                    <span className="text-xs font-bold">KYC Tier 3</span>
                  </div>
                  <p className="text-[10px] text-on-surface-variant">Sumsub ID &amp; Liveness Valid</p>
                </div>
              </div>
              <div className="bg-surface-container-low p-3 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-tsc font-semibold">Surveillance Risk Rating</span>
                  <span className="font-mono font-bold text-primary">Score 24/100 (Low Risk)</span>
                </div>
                <div className="w-full bg-surface-container-high h-2 rounded-full overflow-hidden">                  <div className="bg-primary h-full rounded-full" style={{ width: '24%' }}></div></div>
                <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span>0 Breaches in 180 days</span>
                  <span>Consistency: 94.2%</span>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t-0 bg-surface-container-high/30 p-3 rounded-xl text-xs">
                <div>
                  <span className="text-[10px] text-tsc uppercase font-bold block">Lifetime Payouts</span>
                  <span className="font-headline font-bold text-sm text-on-surface">4 Approved</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Gross Volume</span>
                  <span className="font-mono font-bold text-sm text-primary">$68,400.00 USD</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Chargebacks</span>
                  <span className="font-mono font-bold text-xs text-on-surface">0 Events</span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
<MsIcon name="account_balance_wallet" className="text-primary text-[20px]" />
                  <h3 className="font-headline font-bold text-base text-on-surface">Method &amp; Vault Telemetry</h3>
                </div>
                <span className="text-[11px] font-mono text-tertiary bg-secondary-container px-2 py-0.5 rounded font-bold">TRC-20</span>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center py-1.5 border-b-0 bg-surface-container-low px-3 py-2 rounded-lg">
                  <span className="text-tsc font-medium">Source Vault</span>
                  <span className="font-semibold text-on-surface">Terra Hot Vault-01 (Tron Core)</span>
                </div>
                <div className="flex justify-between items-center py-1.5 bg-surface-container-low px-3 py-2 rounded-lg">
                  <span className="text-tsc font-medium">Hot Vault Reserve</span>
                  <span className="font-mono font-bold text-primary">$1,420,540.00 USDT</span>
                </div>
                <div className="bg-surface-container-low p-3 rounded-lg space-y-1">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Beneficiary Address (Elena TRC-20)</span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-on-surface font-semibold truncate">TTX94a2b89c71e0971b489c0288f1</span>
                    <button type="button" onClick={() => copyText("TTX94a2b89c71e0971b489c0288f1", "Beneficiary Address")} className="text-primary hover:text-on-surface p-1" title="Copy Address"><MsIcon name="content_copy" className="text-[16px]" /></button>
                  </div>
                </div>
                <div className="bg-surface-container-low p-3 rounded-lg space-y-1">
                  <span className="text-[10px] text-tsc uppercase font-bold block">Blockchain Transaction Hash</span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-primary font-semibold truncate">0x88f1a942b00ef901239c38e91244</span>
                    <a className="text-tsc hover:text-primary p-1" href="#explorer" title="View on TronScan" onClick={(e) => { e.preventDefault(); setExplorerOpen(true); }}><MsIcon name="open_in_new" className="text-[16px]" /></a>
                  </div>
                </div>
                <div className="flex justify-between items-center text-[11px] text-on-surface-variant pt-1 px-1">
                  <span>Network Gas Fee: $1.50 USDT (Absorbed by firm)</span>
                  <span className="font-bold text-primary">FIX Engine 4.4</span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
<MsIcon name="calculate" className="text-tertiary text-[20px]" />
                  <h3 className="font-headline font-bold text-base text-on-surface">Financial Accounting Split</h3>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-surface-container text-tsc">GL RECONCILED</span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between items-center py-1">
                  <span className="text-tsc">Gross Payout Allocation</span>
                  <span className="font-mono font-bold text-on-surface">$24,500.00 USD</span>
                </div>
                <div className="flex justify-between items-center py-1 text-tertiary">
                  <span>Firm Profit Retention (20%)</span>
                  <span className="font-mono font-bold">+$4,900.00 USD</span>
                </div>
                <div className="flex justify-between items-center py-1 text-on-surface-variant">
                  <span>Network Mining / Transmission</span>
                  <span className="font-mono">$0.00 (Subsidized)</span>
                </div>
                <div className="flex justify-between items-center py-2 bg-surface-container px-3 rounded-lg font-bold text-on-surface">
                  <span>Net Disbursed to Trader (80%)</span>
                  <span className="font-mono text-primary text-sm">$19,600.00 USD</span>
                </div>
                <div className="pt-3 border-t-0 flex items-center justify-between text-[11px] text-tsc">
                  <span>GL Account: <strong>#2100 (Disbursements)</strong></span>
                  <a className="text-primary font-bold hover:underline inline-flex items-center gap-1" href="#invoice" onClick={(e) => { e.preventDefault(); setInvoiceOpen(true); }}>Open Invoice #INV-2025-0941 ↗</a>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-3">
              <h3 className="font-headline font-bold text-base text-on-surface">MT5 Ledger Adjustments</h3>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-surface-container-low p-2.5 rounded-lg">
                  <div>
                    <span className="font-semibold text-on-surface block">Disbursement Adjustment</span>
                    <span className="text-[10px] text-on-surface-variant">Ticket #99102488 · MT5 Cash Out</span>
                  </div>
                  <span className="font-mono font-bold text-error">-$24,500.00</span>
                </div>
                <div className="flex items-center justify-between bg-surface-container-low p-2.5 rounded-lg">
                  <div>
                    <span className="font-semibold text-on-surface block">High-Water Mark (HWM) Reset</span>
                    <span className="text-[10px] text-on-surface-variant">Base Principal Reset</span>
                  </div>
                  <span className="font-mono font-bold text-primary">$100,000.00</span>
                </div>
                <div className="flex items-center justify-between bg-surface-container-low p-2.5 rounded-lg">
                  <div>
                    <span className="font-semibold text-on-surface block">Maximum Loss Threshold</span>
                    <span className="text-[10px] text-on-surface-variant">Recalculated from new balance</span>
                  </div>
                  <span className="font-mono font-bold text-on-surface">$95,000.00 (5%)</span>
                </div>
              </div>
              <p className="text-[10px] text-tsc mt-2">                MT5 bridge synchronized via LDN-GATEWAY FIX port 443 with 0 latency queue lag.</p>
            </div>
          </div>
        </div>
        <div className="fixed bottom-0 left-72 right-0 bg-surface-container-lowest/95 backdrop-blur-md shadow-[0_-4px_24px_rgba(46,50,48,0.08)] z-40 px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold bg-surface-container-high px-2 py-1 rounded text-on-surface">REF: {displayRef}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span className="text-xs font-bold text-primary">STATUS: {(payout?.status ?? "—").toUpperCase()}</span>
            </div>
            <div className="h-4 w-[1px] bg-outline-variant/60 hidden sm:block"></div>
            <div className="text-xs font-mono text-on-surface font-semibold">
              AMOUNT: <span className="text-primary font-bold">{displayAmount}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button type="button" onClick={() => copyText(displayRef, "Reference ID")} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors">
<MsIcon name="content_copy" className="text-[16px]" />
              <span>Copy Ref</span>
            </button>
            <button type="button" onClick={downloadReceipt} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors">
<MsIcon name="download" className="text-[16px]" />
              <span>Receipt PDF</span>
            </button>
            <button type="button" onClick={handleHoldBlockedOrToggle} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors">
<MsIcon name="pause_circle" className="text-[16px]" />
              <span>Put on Hold</span>
            </button>
            <button type="button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-error bg-error-container/40 hover:bg-error-container transition-colors" onClick={() => setSo1(true)}>
<MsIcon name="restart_alt" className="text-[16px]" />
              <span>Reverse (Clawback)</span>
            </button>
            <button type="button" onClick={() => setStampOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-primary text-on-primary hover:opacity-90 shadow-sm transition-all">
<MsIcon name="approval" className="text-[16px]" />
              <span>Print Ledger Stamp</span>
            </button>
          </div>
        </div>
      </div>
      {so0 && (
        <>
        <div className="fixed inset-0 z-50 bg-[#1e2320]/45 backdrop-blur-[3px] transition-opacity duration-300 ease-out flex justify-end" id="slideover-backdrop">
          <div className="w-full max-w-[540px] h-full bg-[#fcfbf9] text-on-surface shadow-2xl flex flex-col justify-between overflow-hidden relative border-l border-outline-variant/30 transform transition-transform duration-300 ease-out" id="drawer-container">
            <div className="h-1 w-full bg-gradient-to-r from-primary via-primary-container to-tertiary-container shrink-0"></div>
            <div className="p-6 bg-surface-container-low shrink-0 border-b border-outline-variant/20 space-y-2">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <span className="font-label text-[11px] font-bold tracking-widest text-tsc uppercase flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                    {"               Operational Audit // Compliance Annotation             "}
                  </span>
                  <h2 className="text-xl font-bold font-headline text-on-surface tracking-tight">Add Forensic &amp; Audit Note</h2>
                </div>
                <button className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0" id="close-drawer-btn" title="Close sheet" onClick={() => setSo0(false)}><MsIcon name="close" className="text-[20px]" /></button>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">

          Annotate payout record <span className="font-semibold text-on-surface">#PO-…</span> (<span className="font-semibold text-on-surface">Elena Althaus</span> · $24,500.00 USD) for SEC Rule 17a-4 and institutional regulatory compliance.
        
              </p>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-primary px-2 py-0.5 rounded bg-primary-fixed">#PO-…</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-on-primary-fixed-variant px-2 py-0.5 rounded-full bg-primary-fixed/60">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    Settled &amp; Cleared
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-on-surface pt-1 border-t border-outline-variant/15">
                  <div className="flex items-center gap-1.5">
<MsIcon name="person" className="text-[16px] text-tsc" />
                    <span className="font-semibold">Elena Althaus</span>
                    <span className="text-tsc">(MT5-882049)</span>
                  </div>
                  <div className="font-mono font-bold text-primary text-xs">                    $19,600.00 Net</div>
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-tsc">Audit Classification</label>
                  <span className="text-[11px] text-on-surface-variant">Required</span>
                </div>
                <div className="flex flex-wrap gap-2" id="category-pills">
                  {(
                    [
                      { id: "kyc", icon: "verified_user", label: "Compliance & KYC Attestation" },
                      { id: "risk", icon: "shield", label: "Risk Surveillance Clearance" },
                      { id: "treasury", icon: "account_balance", label: "Treasury & Ledger Note" },
                      { id: "account", icon: "chat", label: "Trader Inquiries & Correspondence" },
                      { id: "exception", icon: "report_problem", label: "Exception Documentation" },
                    ] as const
                  ).map((cat) => {
                    const active = noteCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setNoteCategory(cat.id)}
                        className={`category-pill px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                          active
                            ? "active-pill bg-primary text-on-primary shadow-sm"
                            : "bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        <MsIcon name={cat.icon} className="text-[15px]" />
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-tsc block">Visibility &amp; Dissemination Tier</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" id="visibility-selector">
                  <button
                    type="button"
                    onClick={() => setNoteVisibility("internal")}
                    className={`relative text-left flex flex-col justify-between p-3.5 rounded-xl cursor-pointer transition-all shadow-sm ${
                      noteVisibility === "internal" ? "bg-surface-container ring-2 ring-primary" : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                          <MsIcon name="visibility_off" className="text-[16px] text-primary" />
                          Internal Only
                        </span>
                        <span className="px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider rounded bg-tertiary-fixed text-on-tertiary-fixed uppercase">Restricted</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">Visible solely to desk supervisors, compliance auditors, and treasury. Excluded from trader portal view.</p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-outline-variant/15 flex items-center justify-between w-full">
                      <span className="text-[10px] font-bold text-error tracking-wider uppercase flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                        CONFIDENTIAL
                      </span>
                      <MsIcon name={noteVisibility === "internal" ? "radio_button_checked" : "radio_button_unchecked"} className={noteVisibility === "internal" ? "text-primary text-[18px]" : "text-outline-variant text-[18px]"} />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteVisibility("public")}
                    className={`relative text-left flex flex-col justify-between p-3.5 rounded-xl cursor-pointer transition-all shadow-sm ${
                      noteVisibility === "public" ? "bg-surface-container ring-2 ring-primary" : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                          <MsIcon name="visibility" className="text-[16px] text-tsc" />
                          Trader Visible
                        </span>
                        <span className="px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider rounded bg-surface-container-high text-tsc uppercase">Portal</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">Appears in {displayName}’s Trader Portal payout receipts and email correspondence ledger.</p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-outline-variant/15 flex items-center justify-between w-full">
                      <span className="text-[10px] font-bold text-primary tracking-wider uppercase flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                        PORTAL VISIBLE
                      </span>
                      <MsIcon name={noteVisibility === "public" ? "radio_button_checked" : "radio_button_unchecked"} className={noteVisibility === "public" ? "text-primary text-[18px]" : "text-outline-variant text-[18px]"} />
                    </div>
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-tsc" htmlFor="audit-textarea">
                    Audit Note Content
                    <span className="text-error">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-tsc" id="char-counter">{noteText.length} characters</span>
                </div>
                <div className="relative rounded-xl overflow-hidden shadow-inner bg-surface-container">
                  <textarea
                    className="w-full p-3.5 text-xs text-on-surface bg-transparent placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-1 focus:ring-primary font-body leading-relaxed resize-none"
                    id="audit-textarea"
                    rows={5}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                  />
                </div>
                <div className="flex items-start gap-1.5 text-[11px] text-on-surface-variant">
<MsIcon name="verified" className="text-[15px] text-primary shrink-0 mt-0.5" />
                  <span>Minimum 20 characters. Stamped with your operator ID (<span className="font-mono text-on-surface font-semibold">#OP-VANCE-LDN-8812</span>) and cryptographically sealed into WORM storage.</span>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-secondary-container/50 shadow-sm flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-tertiary-container flex items-center justify-center shrink-0 text-on-tertiary-container"><MsIcon name="gavel" className="text-[18px]" /></div>
                <div className="space-y-1 text-xs">
                  <span className="font-bold text-on-secondary-container uppercase tracking-wide text-[10px] block">Regulatory &amp; Immutable Log Notice</span>
                  <p className="text-on-secondary-container leading-relaxed">                    Notes appended to settled payouts are immutable and appended to the SEC 17a-4 WORM audit ledger. Edits or deletions will create subsequent permanent audit amendment events.</p>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-tsc block">Indexed Telemetry Tags</label>
                <div className="flex flex-wrap items-center gap-2">
                  {noteTags.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-surface-container text-on-surface shadow-xs">
                      <span className="text-primary font-bold">#</span>
                      {tag}
                      <button
                        aria-label={`Remove tag ${tag}`}
                        className="text-tsc hover:text-on-surface ml-0.5"
                        type="button"
                        onClick={() => setNoteTags((prev) => prev.filter((t) => t !== tag))}
                      >
                        <MsIcon name="close" className="text-[13px]" />
                      </button>
                    </span>
                  ))}
                  {addingTag ? (
                    <div className="inline-flex items-center gap-1">
                      <input
                        className="h-7 w-32 rounded-full bg-surface-container px-2.5 text-[11px] font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                        placeholder="new-tag"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="rounded-full bg-primary px-2 py-1 text-[10px] font-semibold text-on-primary"
                        onClick={() => {
                          const clean = newTagInput.trim().toLowerCase().replace(/\s+/g, "-");
                          if (clean && !noteTags.includes(clean)) setNoteTags((prev) => [...prev, clean]);
                          setNewTagInput("");
                          setAddingTag(false);
                        }}
                      >
                        Add
                      </button>
                    </div>
                  ) : (
                    <button
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-surface-container-high text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors"
                      type="button"
                      onClick={() => setAddingTag(true)}
                    >
                      <MsIcon name="add" className="text-[14px]" />
                      Add Tag
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="p-5 bg-surface-container-low shrink-0 border-t border-outline-variant/20 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant px-1">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                  <span>Operator: <span className="font-semibold text-on-surface">Morgan Vance</span> (LDN-DESK-01)</span>
                </div>
                <span className="font-mono text-tsc">{payout?.processedAt ? new Date(payout.processedAt).toLocaleDateString("en-US") + " · " + (payout.processedAt ? new Date(payout.processedAt).toLocaleTimeString() : "14:32 UTC") : "May 28, 2025 · 14:32 UTC"}</span>
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                <button className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors shadow-xs" id="cancel-note-btn" type="button" onClick={() => setSo0(false)}>                  Cancel</button>
                <button
                  className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-primary hover:bg-primary-container text-on-primary hover:text-on-primary-fixed shadow-md hover:shadow-lg transition-all flex items-center gap-2 group"
                  id="submit-note-btn"
                  type="button"
                  onClick={() => {
                    if (noteText.trim().length < 20) {
                      toast({ title: "Note too short", description: "Audit note must be at least 20 characters.", variant: "destructive" });
                      return;
                    }
                    setAddedAuditNotes((prev) => [
                      {
                        id: `note-${Date.now()}`,
                        ts: new Date().toTimeString().slice(0, 8),
                        actor: "Morgan Vance",
                        role: "Senior Desk Operator",
                        category: noteCategory,
                        visibility: noteVisibility === "internal" ? "INTERNAL ONLY" : "PORTAL VISIBLE",
                        text: noteText.trim(),
                      },
                      ...prev,
                    ]);
                    toast({ title: "Audit note sealed", description: "Note appended to the immutable payout audit trail." });
                    setSo0(false);
                  }}
                >
                  <span>Append &amp; Seal Audit Note</span>
<MsIcon name="arrow_forward" className="text-[16px] group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </div>
          </div>
        </div>
        </>
      )}
      {so1 && (
        <>
        <div aria-labelledby="modal-title" aria-modal="true" className="fixed inset-0 z-50 bg-inverse-surface/65 backdrop-blur-[4px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto" role="dialog">
          <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.3)] overflow-hidden my-auto transform transition-all animate-[fadeIn_0.2s_ease-out]">
            <div className="h-1.5 w-full bg-error"></div>
            <button aria-label="Dismiss reversal modal" className="absolute top-5 right-5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container p-1.5 rounded-lg transition-colors" type="button" onClick={() => setSo1(false)}><MsIcon name="close" className="text-[20px] block" /></button>
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start gap-4 pr-8">
                <div className="w-12 h-12 rounded-xl bg-error-container text-error flex items-center justify-center shrink-0 shadow-sm"><MsIcon name="currency_exchange" className="text-[24px]" /></div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold tracking-wider text-error uppercase">{"Treasury Exception // Ledger Clawback & Reversal"}</span>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-error-container text-on-error-container uppercase">Critical</span>
                  </div>
                  <h2 className="font-headline font-bold text-xl sm:text-2xl text-on-surface tracking-tight mt-0.5" id="modal-title">Reverse Payout {displayRef}?</h2>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    You are initiating a high-impact ledger reversal for payout <strong className="text-on-surface font-semibold">{displayRef}</strong> for <strong className="text-on-surface font-semibold">{displayName}</strong>.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-surface-container-low p-3.5 rounded-xl">
                <div className="p-1">
                  <p className="text-[10px] uppercase font-bold text-tsc tracking-wider">Gross Amount</p>
                  <p className="text-xs font-bold text-on-surface font-headline mt-0.5">{displayAmount}</p>
                </div>
                <div className="p-1">
                  <p className="text-[10px] uppercase font-bold text-tsc tracking-wider">Net (est.)</p>
                  <p className="text-xs font-bold text-error font-headline mt-0.5">{displayNet}</p>
                </div>
                <div className="p-1">
                  <p className="text-[10px] uppercase font-bold text-tsc tracking-wider">Method</p>
                  <p className="text-xs font-semibold text-on-surface mt-0.5">{payout?.method ?? "—"}</p>
                </div>
                <div className="p-1">
                  <p className="text-[10px] uppercase font-bold text-tsc tracking-wider">Status</p>
                  <p className="text-xs font-mono text-on-surface mt-0.5">{payout?.status ?? "—"}</p>
                </div>
              </div>
              <div className="bg-error-container/40 p-4 rounded-xl space-y-2.5">
                <div className="flex items-center gap-2 text-error">
<MsIcon name="warning" className="text-[18px]" />
                  <span className="text-xs font-bold font-label uppercase tracking-wide">Consequence &amp; Operational Protocol:</span>
                </div>
                <ul className="space-y-1.5 text-xs text-on-surface-variant leading-relaxed">
                  <li className="flex items-start gap-2">
<MsIcon name="account_balance_wallet" className="text-error text-[15px] shrink-0 mt-0.5" />
                    <span><strong className="text-on-surface font-semibold">Balance Restoration:</strong> Net trader disbursement ({displayNet}) will be credited back to the trader ledger and balances recalibrated (demo).</span>
                  </li>
                  <li className="flex items-start gap-2">
<MsIcon name="receipt_long" className="text-error text-[15px] shrink-0 mt-0.5" />
                    <span><strong className="text-on-surface font-semibold">Treasury Correction:</strong> A reversal decision will be recorded for {displayRef} ({displayAmount}).</span>
                  </li>
                  <li className="flex items-start gap-2">
<MsIcon name="link_off" className="text-tertiary text-[15px] shrink-0 mt-0.5" />
                    <span><strong className="text-on-surface font-semibold">External Asset Status:</strong> On-chain Tron USDT transactions cannot be autonomously reversed. An offline clawback ticket will be assigned to Legal &amp; Compliance.</span>
                  </li>
                  <li className="flex items-start gap-2">
<MsIcon name="forward_to_inbox" className="text-tsc text-[15px] shrink-0 mt-0.5" />
                    <span><strong className="text-on-surface font-semibold">Trader Notification:</strong> Automated registered notice will be dispatched immediately to <code className="text-[11px] font-mono bg-surface-container px-1 py-0.5 rounded text-on-surface">elena.althaus@fintech-traders.de</code> with rationale.</span>
                  </li>
                </ul>
              </div>
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wide mb-1.5">
                    Reversal Category
                    <span className="text-error">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
<input defaultChecked className="w-4 h-4 text-primary focus:ring-primary focus:ring-offset-0 bg-surface" name="reversal_category" type="radio" defaultValue="breach" />
                      <span className="text-on-surface font-semibold leading-tight">Surveillance / Rule Breach (Latency Arbitrage, Hedging)</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
<input className="w-4 h-4 text-primary focus:ring-primary focus:ring-offset-0 bg-surface" name="reversal_category" type="radio" defaultValue="duplicate" />
                      <span className="text-on-surface leading-tight">Erroneous Duplicate Payout</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
<input className="w-4 h-4 text-primary focus:ring-primary focus:ring-offset-0 bg-surface" name="reversal_category" type="radio" defaultValue="sanctions" />
                      <span className="text-on-surface leading-tight">Sanctions / PEP / Compliance Freeze</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
<input className="w-4 h-4 text-primary focus:ring-primary focus:ring-offset-0 bg-surface" name="reversal_category" type="radio" defaultValue="ledger" />
                      <span className="text-on-surface leading-tight">Accounting Ledger Discrepancy</span>
                    </label>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-on-surface uppercase tracking-wide" htmlFor="rationale_text">
                      Forensic Rationale / Explanation
                      <span className="text-error">*</span>
                    </label>
                    <span className="text-[11px] text-on-surface-variant font-mono">SEC 17a-4 / RTS 25 compliant</span>
                  </div>
<textarea className="w-full text-xs font-body leading-relaxed p-3 rounded-lg bg-surface-container-low text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-1 focus:ring-primary resize-none shadow-none" id="rationale_text" placeholder="Detailed forensic rationale for reversal (required for SEC Rule 17a-4 and MiFID II RTS 25 compliance audit)..." rows={3} defaultValue="Post-settlement tick audit identified anomalous sub-second latency arbitrage execution on EURUSD during London market open. Position POS-894201 breached Section 4.2 of Trader Agreement. Payout settlement reversed pending compliance review." />
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low flex items-start gap-3">
<input defaultChecked className="w-4 h-4 mt-0.5 rounded text-error focus:ring-error bg-surface" id="attestation" type="checkbox" />
                  <label className="text-xs text-on-surface font-semibold leading-snug cursor-pointer select-none" htmlFor="attestation">                    I confirm that this clawback action has been authorized by the Chief Risk Officer and Treasury Lead.</label>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-tsc w-full sm:w-auto">
<MsIcon name="key" className="text-[16px] text-tertiary" />
                <span className="font-mono text-[10px] tracking-wider uppercase font-bold text-on-surface-variant">HSM DUAL-KEY AUTH REQUIRED · SESSION #LDN-VANCE-84</span>
              </div>
              <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
                <button className="px-4 py-2 rounded-lg bg-surface-container-highest hover:bg-surface-container text-xs font-bold text-on-surface transition-colors" type="button" onClick={() => setSo1(false)}>Cancel &amp; Keep Settled</button>
                <button
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-error hover:bg-on-error-container text-on-error text-xs font-bold shadow-sm transition-all hover:shadow"
                  type="button"
                  onClick={() => {
                    if (!payout?.reference) {
                      toast({ title: "No payout selected", description: "Open a payout from the list to reverse it.", variant: "destructive" });
                      setSo1(false);
                      return;
                    }
                    const result = applyPayoutDecision(payout.reference, "rejected", {
                      reason: "Ledger reversal / clawback (stitch detail)",
                    });
                    if (!result.ok) {
                      toast({ title: "Reversal blocked", description: result.reason, variant: "destructive" });
                    } else {
                      toast({
                        title: "Payout reversed",
                        description: `${payout.reference} reversed — ${formatCurrency(payout.amount, currency)} marked rejected (clawback).`,
                        variant: "destructive",
                      });
                    }
                    setSo1(false);
                  }}
                >
                  <span>Confirm &amp; Reverse Payout ({displayAmount})</span>
<MsIcon name="warning" className="text-[15px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
        </>
      )}

      {invoiceOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-[3px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-headline text-lg font-bold text-on-surface">Settlement Invoice #INV-2025-0941</h3>
                <p className="text-xs text-tsc">{displayName} · Ref {displayRef}</p>
              </div>
              <button type="button" onClick={() => setInvoiceOpen(false)} className="rounded-lg p-1 text-tsc hover:bg-surface-container"><MsIcon name="close" className="text-[18px]" /></button>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 text-xs space-y-2">
              <div className="flex justify-between"><span className="text-tsc">Gross Payout Pool</span><span className="font-mono font-bold text-on-surface">{displayAmount}</span></div>
              <div className="flex justify-between"><span className="text-tsc">Trader Share ({payout?.profitSplit ?? 80}%)</span><span className="font-mono font-bold text-primary">{displayNet}</span></div>
              <div className="flex justify-between"><span className="text-tsc">GL Ledger Mapping</span><span className="font-mono text-on-surface">#2100 Disbursements · Reconciled</span></div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setInvoiceOpen(false)} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">Close</button>
              <button type="button" onClick={() => { setInvoiceOpen(false); navigate("accounting-invoices"); }} className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-on-primary">Open Accounting Invoices ↗</button>
            </div>
          </div>
        </div>
      )}

      {explorerOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-[3px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-headline text-lg font-bold text-on-surface">On-Chain Settlement Proof (Tron TRC-20)</h3>
                <p className="text-xs text-tsc">Block #68,912,402 · 18 Validator Confirmations</p>
              </div>
              <button type="button" onClick={() => setExplorerOpen(false)} className="rounded-lg p-1 text-tsc hover:bg-surface-container"><MsIcon name="close" className="text-[18px]" /></button>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 text-xs space-y-2">
              <div className="flex justify-between gap-2"><span className="text-tsc">Transaction Hash</span><span className="font-mono font-semibold text-primary truncate">0x88f1a942b00ef901239c38e91244</span></div>
              <div className="flex justify-between gap-2"><span className="text-tsc">Beneficiary Wallet</span><span className="font-mono text-on-surface">TTX94a2b89c71e0971b489c0288f1</span></div>
              <div className="flex justify-between gap-2"><span className="text-tsc">Net Settled</span><span className="font-mono font-bold text-primary">{displayNet}</span></div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => copyText("0x88f1a942b00ef901239c38e91244", "Transaction Hash")} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">Copy Tx Hash</button>
              <button type="button" onClick={() => setExplorerOpen(false)} className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-on-primary">Done</button>
            </div>
          </div>
        </div>
      )}

      {stampOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-[3px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-headline text-lg font-bold text-on-surface">SEC Rule 17a-4 WORM Ledger Stamp</h3>
                <p className="text-xs text-tsc">Cryptographic attestation certificate for {displayRef}</p>
              </div>
              <button type="button" onClick={() => setStampOpen(false)} className="rounded-lg p-1 text-tsc hover:bg-surface-container"><MsIcon name="close" className="text-[18px]" /></button>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 font-mono text-[11px] space-y-1.5 text-on-surface">
              <p>HSM_KEY: #0x9482-LDN-VAULT</p>
              <p>ENTITY:  {displayRef} · {displayAmount}</p>
              <p>SIGNER:  Morgan Vance (#OP-VANCE-LDN-8812)</p>
              <p>SHA256:  9f4a81c2e7b490d11c4820f3e19881c</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setStampOpen(false)} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface">Close</button>
              <button type="button" onClick={() => { downloadReceipt(); setStampOpen(false); }} className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-on-primary">Export Attestation</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
