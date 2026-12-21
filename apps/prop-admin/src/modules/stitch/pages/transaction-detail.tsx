"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface WormAuditEntry {
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  actionTone: "neutral" | "tertiary" | "primary" | "secondary" | "error";
  detail: string;
  ip: string;
  transition: string;
}

const INITIAL_AUDIT_LOG: WormAuditEntry[] = [
  {
    timestamp: "14:10:02.102",
    actor: "Elena Althaus",
    role: "TRADER",
    action: "INITIALIZED",
    actionTone: "neutral",
    detail: "Session SKU: CH-100K-PRO",
    ip: "84.115.19.42",
    transition: "NULL → PENDING",
  },
  {
    timestamp: "14:11:45.319",
    actor: "Stripe Gateway",
    role: "PSP SYSTEM",
    action: "CAPTURED",
    actionTone: "tertiary",
    detail: "3DS v2 frictionless confirmed",
    ip: "54.187.12.91",
    transition: "PENDING → CAPTURED",
  },
  {
    timestamp: "14:12:09.041",
    actor: "Ledger Engine v4.8",
    role: "CORE DAEMON",
    action: "POSTED",
    actionTone: "primary",
    detail: "Committed GL #1120 / #4100",
    ip: "10.240.4.12",
    transition: "CAPTURED → POSTED",
  },
  {
    timestamp: "14:32:00.180",
    actor: "JPMC Core Feed",
    role: "BANK MT940",
    action: "INGESTED",
    actionTone: "secondary",
    detail: "Statement line LN-2184 parsed",
    ip: "159.20.10.4",
    transition: "UNMATCHED → PAIRED",
  },
  {
    timestamp: "14:35:12.772",
    actor: "Marcus Vance",
    role: "CRO (DESK A)",
    action: "RECONCILED",
    actionTone: "primary",
    detail: "Audit attest: Zero discrepancy",
    ip: "192.168.1.104",
    transition: "POSTED → RECONCILED",
  },
];

function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TransactionDetailStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [voucherOpen, setVoucherOpen] = React.useState(false);
  const [noteOpen, setNoteOpen] = React.useState(false);

  const [bankMatched, setBankMatched] = React.useState(true);
  const [reversed, setReversed] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState(false);
  const [auditEntries, setAuditEntries] = React.useState<WormAuditEntry[]>(INITIAL_AUDIT_LOG);

  const [noteText, setNoteText] = React.useState("");
  const [reversalReason, setReversalReason] = React.useState("trader_cancellation");
  const [reversalNote, setReversalNote] = React.useState(
    "Trader exercised 14-day statutory withdrawal right prior to trading session activation. Offsetting debit memorandum generated with zero drift.",
  );
  const [dualControlAck, setDualControlAck] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(voucherOpen, () => setVoucherOpen(false));
  useEscapeKey(noteOpen, () => setNoteOpen(false));

  const handleCopyTxId = async () => {
    try {
      await navigator.clipboard?.writeText("TX-94182");
    } catch {
      // Clipboard fallback handled cleanly
    }
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
    toast({ title: "Transaction ID copied", description: "TX-94182 copied to clipboard." });
  };

  const handleExportReceipt = () => {
    downloadJsonFile("TX-94182-receipt.json", {
      transactionId: "TX-94182",
      batch: "JOURNAL-BATCH-MAY-2025",
      status: reversed ? "REVERSED (CONTRA GL #4100)" : "POSTED & RECONCILED (GAAP ASC 606)",
      trader: { name: "Elena Althaus", email: "elena.althaus@gmail.com", account: "MT5-882049" },
      grossSettlementUsd: 540,
      bankMatched,
      exportedAt: new Date().toISOString(),
    });
    recordAudit({
      action: "Exported transaction receipt",
      entity: "transaction",
      entityId: "TX-94182",
      summary: "Downloaded cryptographic settlement receipt JSON for TX-94182",
    });
    toast({ title: "Receipt downloaded", description: "TX-94182-receipt.json saved." });
  };

  const handleExportAuditBundle = () => {
    downloadJsonFile("TX-94182-worm-audit-bundle.json", {
      transactionId: "TX-94182",
      merkleRoot: "0x8a9fc271be940176d54cf882199b0c034fead924",
      retentionPolicy: "7-Yr SEC 17a-4 WORM",
      attestedBy: "Marcus Vance, CRO",
      bankMatched,
      reversed,
      auditEntries,
      exportedAt: new Date().toISOString(),
    });
    recordAudit({
      action: "Exported SEC 17a-4 audit bundle",
      entity: "transaction",
      entityId: "TX-94182",
      summary: `Exported WORM audit proof (${auditEntries.length} events) for TX-94182`,
    });
    toast({ title: "Audit bundle exported", description: "SEC 17a-4 WORM proof downloaded for TX-94182." });
  };

  const handleToggleBankMatch = () => {
    const next = !bankMatched;
    setBankMatched(next);
    const now = new Date().toISOString().slice(11, 23);
    setAuditEntries((prev) => [
      ...prev,
      {
        timestamp: now,
        actor: "Marcus Vance",
        role: "CRO (DESK A)",
        action: next ? "RECONCILED" : "UNMATCHED",
        actionTone: next ? "primary" : "tertiary",
        detail: next ? "Re-paired against JPMC Feed #4091" : "Flagged for bank feed re-evaluation",
        ip: "192.168.1.104",
        transition: next ? "UNMATCHED → RECONCILED" : "RECONCILED → UNMATCHED",
      },
    ]);
    recordAudit({
      action: next ? "Re-reconciled bank match" : "Unmatched custodial bank feed",
      entity: "transaction",
      entityId: "TX-94182",
      severity: next ? "info" : "warning",
      summary: next ? "Matched TX-94182 with JPMC statement LN-2184" : "Unmatched TX-94182 for re-evaluation",
    });
    toast({
      title: next ? "Bank feed matched" : "Unmatched for re-evaluation",
      description: next ? "JPMC Feed #4091 paired (100%)." : "TX-94182 moved to re-evaluation queue.",
    });
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) {
      toast({ title: "Audit note required", description: "Enter an audit note before appending to WORM log." });
      return;
    }
    const now = new Date().toISOString().slice(11, 23);
    setAuditEntries((prev) => [
      ...prev,
      {
        timestamp: now,
        actor: "MV-RiskLead",
        role: "DESK OPS",
        action: "NOTE APPENDED",
        actionTone: "secondary",
        detail: noteText.trim(),
        ip: "192.168.1.104",
        transition: reversed ? "REVERSED (ANNOTATED)" : "RECONCILED (ANNOTATED)",
      },
    ]);
    recordAudit({
      action: "Appended transaction audit note",
      entity: "transaction",
      entityId: "TX-94182",
      summary: noteText.trim(),
    });
    setNoteText("");
    setNoteOpen(false);
    toast({ title: "Note sealed in WORM log", description: "Cryptographic entry appended to TX-94182." });
  };

  const handleConfirmReversal = () => {
    if (!dualControlAck || !reversalNote.trim()) {
      toast({ title: "Confirmation required", description: "Complete explanation and dual-control acknowledgment." });
      return;
    }
    setReversed(true);
    setSo0(false);
    const now = new Date().toISOString().slice(11, 23);
    setAuditEntries((prev) => [
      ...prev,
      {
        timestamp: now,
        actor: "MV-RiskLead",
        role: "DUAL CONTROL",
        action: "REVERSED",
        actionTone: "error",
        detail: `DM-94182 (${reversalReason}): ${reversalNote.trim()}`,
        ip: "192.168.1.104",
        transition: "RECONCILED → REVERSED",
      },
    ]);
    recordAudit({
      action: "Reversed transaction TX-94182",
      entity: "transaction",
      entityId: "TX-94182",
      severity: "warning",
      summary: `Generated contra GL #4100 entry (-$540.00) · Reason: ${reversalReason}`,
    });
    toast({ title: "Transaction reversed", description: "Contra-entry posted to GL #4100 and Debit Memo DM-94182 issued." });
  };

  const badgeToneClass = (tone: WormAuditEntry["actionTone"]) => {
    if (tone === "error") return "bg-error-container text-error";
    if (tone === "primary") return "bg-primary/10 text-primary";
    if (tone === "tertiary") return "bg-tertiary-fixed text-on-tertiary-fixed";
    if (tone === "secondary") return "bg-secondary-fixed text-on-secondary-fixed";
    return "bg-surface-container-highest text-muted-foreground";
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-6 pb-24">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase text-muted-foreground">
              <button type="button" onClick={() => navigate("accounting")} className="hover:text-primary transition-colors cursor-pointer uppercase">
                Financial Ledger
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button type="button" onClick={() => navigate("accounting-reconciliation")} className="hover:text-primary transition-colors cursor-pointer uppercase">
                Accounting &amp; Reconciliation
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button type="button" onClick={() => navigate("accounting-transactions")} className="hover:text-primary transition-colors cursor-pointer uppercase">
                Transactions
              </button>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-on-surface font-bold">TX-94182</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate("accounting-transactions")}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant text-xs font-semibold transition-colors cursor-pointer"
              >
                <PortalIcon name="arrow_back" className="text-[15px]" />
                <span>Back to Transactions</span>
              </button>
              <span className="text-muted-foreground/60 text-xs">•</span>
              <span className="text-xs text-muted-foreground font-mono">JOURNAL-BATCH-MAY-2025</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-low text-[11px] font-mono text-muted-foreground">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span className="text-on-surface-variant font-semibold">Dual-Entry Lock:</span>
              <span className="text-muted-foreground">0x4a92c...e108</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-low text-[11px] font-mono text-muted-foreground">
              <PortalIcon name="speed" className="text-[14px] text-primary" />
              <span>0.82ms Ingest</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-fixed text-primary-foreground-fixed text-[11px] font-semibold tracking-wide uppercase">
              <PortalIcon name="account_balance" className="text-[14px]" />
              <span>Subledger GL #4100</span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">TX-94182</h1>
              {reversed ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-error text-xs font-bold tracking-tight">
                  <span className="w-2 h-2 rounded-full bg-error"></span>
                  <span>REVERSED (CONTRA GL #4100)</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold tracking-tight">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                  <span>POSTED &amp; {bankMatched ? "RECONCILED" : "RE-EVALUATING"} (GAAP ASC 606)</span>
                </div>
              )}
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-surface-container text-muted-foreground text-[11px] font-medium font-mono">
                <PortalIcon name="lock" className="text-[13px] text-tertiary" />
                <span>WORM Sealed #8a9fc2</span>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Challenge Evaluation Fee Ingress • <strong className="text-primary font-bold">$540.00 USD</strong> • Trader:{" "}
              <span className="text-on-surface font-semibold">Elena Althaus</span>{" "}
              <span className="font-mono text-xs text-secondary-fixed-dim">(elena.althaus@gmail.com)</span>
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setVoucherOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all cursor-pointer"
            >
              <PortalIcon name="receipt_long" className="text-[16px] text-muted-foreground" />
              <span>Audit Voucher</span>
            </button>
            <button
              type="button"
              onClick={handleExportReceipt}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground hover:opacity-95 text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              <PortalIcon name="file_download" className="text-[16px]" />
              <span>Export Receipt</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Gross Settlement</span>
              <span className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded ${reversed ? "text-error bg-error-container" : "text-primary bg-primary/10"}`}>
                {reversed ? "Reversed (0)" : "Credit (+)"}
              </span>
            </div>
            <div className="my-2">
              <span className={`font-headline font-bold text-xl tracking-tight ${reversed ? "text-error line-through" : "text-primary"}`}>
                +$540.00
              </span>
              <span className="text-xs text-muted-foreground font-mono ms-1">USD</span>
            </div>
            <span className="text-[11px] text-muted-foreground">{reversed ? "Contra DM-94182 Issued" : "Card Auth & Capture"}</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Tx Classification</span>
              <PortalIcon name="category" className="text-[16px] text-tertiary" />
            </div>
            <div className="my-2">
              <span className="font-headline font-semibold text-base text-on-surface">Evaluation Fee</span>
            </div>
            <span className="text-[11px] text-muted-foreground truncate">Phase 1 &amp; 2 Ingress Access</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">General Ledger</span>
              <span className="font-mono text-[10px] text-primary font-bold">ASC 606</span>
            </div>
            <div className="my-2">
              <span className="font-headline font-semibold text-base text-on-surface">GL #4100</span>
            </div>
            <span className="text-[11px] text-muted-foreground truncate">Operating Revenue (Ratable)</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Settlement Time</span>
              <PortalIcon name="schedule" className="text-[16px] text-muted-foreground" />
            </div>
            <div className="my-2">
              <span className="font-headline font-semibold text-sm text-on-surface">May 18, 14:12 UTC</span>
            </div>
            <span className="text-[11px] text-primary font-medium">Cleared 34 mins ago</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Provisioned Unit</span>
              <PortalIcon name="terminal" className="text-[16px] text-muted-foreground" />
            </div>
            <div className="my-2 font-mono font-bold text-base text-on-surface">MT5-882049</div>
            <span className="text-[11px] text-muted-foreground truncate">100k Pro (Phase 1)</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Bank Recon</span>
              <PortalIcon name={bankMatched ? "verified" : "pending"} className={`text-[16px] ${bankMatched ? "text-primary" : "text-tertiary"}`} />
            </div>
            <div className="my-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${
                  bankMatched ? "bg-primary/10 text-primary" : "bg-tertiary-fixed/50 text-on-tertiary-fixed"
                }`}
              >
                {bankMatched ? "Matched (100%)" : "Re-evaluating"}
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground truncate">JPMC Feed #4091</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="font-headline font-bold text-lg text-on-surface">Transaction Lifecycle &amp; Execution Path</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Immutable forward-only state machine transitions with millisecond timestamps</p>
                </div>
                <span className="px-2.5 py-1 rounded bg-surface-container text-muted-foreground text-[11px] font-mono font-medium">
                  {reversed ? "FINITE_STATE_REVERSED" : "FINITE_STATE_COMPLETED"}
                </span>
              </div>
              <div className="relative ps-6 space-y-8 before:absolute before:start-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-container-high">
                <div className="relative group">
                  <div className="absolute -start-6 top-0.5 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center ring-4 ring-surface-container-lowest shadow-sm">
                    <PortalIcon name="check" className="text-[14px]" />
                  </div>
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-sm text-on-surface">1. Initiated / Checkout Session Created</span>
                      <span className="font-mono text-xs text-muted-foreground">May 18, 2025 · 14:10:02.102 UTC</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-on-surface-variant">
                        <PortalIcon name="person" className="text-[14px] text-muted-foreground" />
                        Elena Althaus
                      </span>
                      <span>•</span>
                      <span className="font-mono text-[11px]">Trader IP: 84.115.19.42 (Frankfurt, DE)</span>
                    </div>
                    <p className="text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-3 py-2 rounded-lg mt-1">
                      Stripe Checkout session initialized for SKU: CH-100K-PRO. Fingerprint: fp_live_79a02ce98b.
                    </p>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -start-6 top-0.5 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center ring-4 ring-surface-container-lowest shadow-sm">
                    <PortalIcon name="check" className="text-[14px]" />
                  </div>
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-sm text-on-surface">2. Authorized &amp; Captured (Payment Gateway)</span>
                      <span className="font-mono text-xs text-muted-foreground">May 18, 2025 · 14:11:45.319 UTC</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-on-surface-variant">
                        <PortalIcon name="webhook" className="text-[14px] text-muted-foreground" />
                        Stripe Ingestion Gateway
                      </span>
                      <span>•</span>
                      <span className="font-mono text-[11px]">Webhook ID: evt_1O7yT8...41m8</span>
                    </div>
                    <p className="text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-3 py-2 rounded-lg mt-1">
                      Charge ID: ch_3N8xJ2...92A1 verified. 3D Secure v2 friction-free SCA authenticated (Visa 4242).
                    </p>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -start-6 top-0.5 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center ring-4 ring-surface-container-lowest shadow-sm">
                    <PortalIcon name="check" className="text-[14px]" />
                  </div>
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-sm text-on-surface">3. Posted to Double-Entry Ledger</span>
                      <span className="font-mono text-xs text-muted-foreground">May 18, 2025 · 14:12:09.041 UTC</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-on-surface-variant">
                        <PortalIcon name="hub" className="text-[14px] text-muted-foreground" />
                        Ledger Engine v4.8 (NY4 Core)
                      </span>
                      <span>•</span>
                      <span className="font-mono text-[11px]">Journal: GL-2025-05-94182</span>
                    </div>
                    <p className="text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-3 py-2 rounded-lg mt-1">
                      Debit: Stripe USD Clearing (#1120) $540.00 | Credit: Challenge Revenue (#4100) $540.00. Zero drift.
                    </p>
                  </div>
                </div>
                <div className="relative group">
                  <div className="absolute -start-6 top-0.5 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center ring-4 ring-surface-container-lowest shadow-sm">
                    <PortalIcon name="verified" className="text-[14px]" />
                  </div>
                  <div className="bg-surface-container-low rounded-xl p-4 flex flex-col gap-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-sm text-on-surface">4. Bank Settlement Cleared &amp; Reconciled</span>
                      <span className="font-mono text-xs text-muted-foreground">May 18, 2025 · 14:35:12.772 UTC</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-on-surface-variant">
                        <PortalIcon name="badge" className="text-[14px] text-muted-foreground" />
                        Marcus Vance (Chief Risk Officer)
                      </span>
                      <span>•</span>
                      <span className="font-mono text-[11px]">Batch #JPMC-LN-2184</span>
                    </div>
                    <p className="text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-3 py-2 rounded-lg mt-1">
                      Auto-matched against JPMC Bank Statement line #2184 with $0.00 variance. Reversible lock engaged.
                    </p>
                  </div>
                </div>
                {reversed && (
                  <div className="relative group">
                    <div className="absolute -start-6 top-0.5 w-6 h-6 rounded-full bg-error text-destructive-foreground flex items-center justify-center ring-4 ring-surface-container-lowest shadow-sm">
                      <PortalIcon name="undo" className="text-[14px]" />
                    </div>
                    <div className="bg-error-container/25 rounded-xl p-4 flex flex-col gap-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <span className="font-bold text-sm text-error">5. Contra Reversal Posted (DM-94182)</span>
                        <span className="font-mono text-xs text-muted-foreground">Authorized by MV-RiskLead</span>
                      </div>
                      <p className="text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-3 py-2 rounded-lg">
                        Offsetting entry posted: Debit GL #4100 ($540.00) | Credit GL #1120 ($540.00). Net position $0.00.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-headline font-bold text-lg text-on-surface">Balanced General Ledger Entries</h2>
                  <p className="text-xs text-muted-foreground font-mono">BATCH ID: GL-2025-05-94182 • DOUBLE-ENTRY T-ACCOUNT AUDIT</p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold">
                  <PortalIcon name="done_all" className="text-[15px]" />
                  <span>Balanced &amp; Closed</span>
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl bg-surface-container-low">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="bg-surface-container-high/60 text-muted-foreground font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4">Account Code &amp; Title</th>
                      <th className="py-3 px-4">Classification</th>
                      <th className="py-3 px-4 text-end">Debit (USD)</th>
                      <th className="py-3 px-4 text-end">Credit (USD)</th>
                      <th className="py-3 px-4">Posting Memo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-0 text-on-surface">
                    <tr className="hover:bg-surface-container transition-colors">
                      <td className="py-3.5 px-4 font-mono font-medium">
                        <div className="font-bold text-on-surface">GL #1120</div>
                        <div className="text-[11px] text-muted-foreground font-body">Cash &amp; Clearing — Stripe USD Account</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-surface-container-high text-muted-foreground text-[10px] font-semibold">Asset / Ingress</span>
                      </td>
                      <td className="py-3.5 px-4 text-end font-mono font-bold text-on-surface">$540.00</td>
                      <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">—</td>
                      <td className="py-3.5 px-4 text-muted-foreground text-[11px]">Gross settlement card ingress (Stripe)</td>
                    </tr>
                    <tr className="hover:bg-surface-container transition-colors">
                      <td className="py-3.5 px-4 font-mono font-medium">
                        <div className="font-bold text-on-surface">GL #4100</div>
                        <div className="text-[11px] text-muted-foreground font-body">Challenge Evaluation Revenue — 100k Pro Tier</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-semibold">Revenue / Operating</span>
                      </td>
                      <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">—</td>
                      <td className="py-3.5 px-4 text-end font-mono font-bold text-primary">$540.00</td>
                      <td className="py-3.5 px-4 text-muted-foreground text-[11px]">Ratable revenue recognition (Phase 1 &amp; 2)</td>
                    </tr>
                    {reversed && (
                      <>
                        <tr className="hover:bg-surface-container transition-colors bg-error-container/15">
                          <td className="py-3.5 px-4 font-mono font-medium">
                            <div className="font-bold text-error">GL #4100-REV</div>
                            <div className="text-[11px] text-muted-foreground font-body">Challenge Revenue Reversal — DM-94182</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded bg-error-container text-error text-[10px] font-semibold">Contra Revenue</span>
                          </td>
                          <td className="py-3.5 px-4 text-end font-mono font-bold text-error">$540.00</td>
                          <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">—</td>
                          <td className="py-3.5 px-4 text-muted-foreground text-[11px]">Dual-control reversal ({reversalReason})</td>
                        </tr>
                        <tr className="hover:bg-surface-container transition-colors bg-error-container/15">
                          <td className="py-3.5 px-4 font-mono font-medium">
                            <div className="font-bold text-error">GL #1120</div>
                            <div className="text-[11px] text-muted-foreground font-body">Cash &amp; Clearing — Refund Outflow</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded bg-error-container text-error text-[10px] font-semibold">Asset / Contra</span>
                          </td>
                          <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">—</td>
                          <td className="py-3.5 px-4 text-end font-mono font-bold text-error">$540.00</td>
                          <td className="py-3.5 px-4 text-muted-foreground text-[11px]">Stripe refund settlement DM-94182</td>
                        </tr>
                      </>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-surface-container-high font-semibold text-on-surface text-xs">
                      <td className="py-3 px-4 font-bold" colSpan={2}>Net Ledger Proof (Balanced ✓)</td>
                      <td className="py-3 px-4 text-end font-mono font-bold text-on-surface">{reversed ? "$1,080.00" : "$540.00"}</td>
                      <td className="py-3 px-4 text-end font-mono font-bold text-primary">{reversed ? "$1,080.00" : "$540.00"}</td>
                      <td className="py-3 px-4 text-[11px] font-mono text-primary font-bold">Δ = $0.00 (Exact Zero)</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-headline font-bold text-lg text-on-surface">Cryptographic Audit Trail (SEC Rule 17a-4 WORM Log)</h2>
                  <p className="text-xs text-muted-foreground">Chronological non-repudiation event ledger signed by institutional keys</p>
                </div>
                <div className="flex items-center gap-2">
                  <PortalIcon name="security" className="text-primary text-[18px]" />
                  <span className="text-xs font-mono text-muted-foreground">SHA256 Chained ({auditEntries.length})</span>
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl bg-surface-container-low">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="bg-surface-container-high/60 text-muted-foreground font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4">Timestamp (UTC)</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Audit Detail</th>
                      <th className="py-3 px-4 font-mono">IP Address</th>
                      <th className="py-3 px-4">State Transition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-0 text-on-surface font-body">
                    {auditEntries.map((entry, idx) => (
                      <tr key={`${entry.timestamp}-${idx}`} className="hover:bg-surface-container transition-colors">
                        <td className="py-3 px-4 font-mono text-muted-foreground text-[11px]">{entry.timestamp}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-on-surface">{entry.actor}</div>
                          <span className="text-[10px] text-muted-foreground">{entry.role}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeToneClass(entry.actionTone)}`}>
                            {entry.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-[11px]">{entry.detail}</td>
                        <td className="py-3 px-4 font-mono text-muted-foreground text-[11px]">{entry.ip}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-primary font-semibold">
                          <code>{entry.transition}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 mb-3 bg-surface-container-low/50 -mx-5 -mt-5 p-5 rounded-t-xl">
                <div className="flex items-center gap-2">
                  <PortalIcon name="receipt" className="text-primary text-[18px]" />
                  <h3 className="font-headline font-bold text-sm text-on-surface">Linked Invoice</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                  {reversed ? "CREDIT MEMO ISSUED" : "PAID • CLEARED"}
                </span>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Invoice Reference</span>
                  <button
                    type="button"
                    onClick={() => navigate("accounting-invoice-detail")}
                    className="font-mono font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    INV-2025-0912
                    <PortalIcon name="open_in_new" className="text-[13px]" />
                  </button>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Gross Invoiced</span>
                  <span className="font-mono font-bold text-on-surface">$540.00 USD</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Issued / Due Date</span>
                  <span className="text-on-surface">May 18, 2025 / Net 0</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Tax / VAT Applied</span>
                  <span className="font-mono text-on-surface">0.00% Reverse Charge</span>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => navigate("accounting-invoice-detail")}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors cursor-pointer"
                  >
                    <span>View Invoice Detail</span>
                    <PortalIcon name="arrow_outward" className="text-[14px]" />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 mb-3 bg-surface-container-low/50 -mx-5 -mt-5 p-5 rounded-t-xl">
                <div className="flex items-center gap-2">
                  <PortalIcon name="badge" className="text-primary text-[18px]" />
                  <h3 className="font-headline font-bold text-sm text-on-surface">Trader Profile</h3>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold">
                  <PortalIcon name="verified_user" className="text-[12px]" />
                  Tier 3 KYC
                </span>
              </div>
              <div className="space-y-3.5 text-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-headline font-bold text-sm shrink-0">
                    EA
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-on-surface text-sm truncate">Elena Althaus</div>
                    <div className="text-muted-foreground text-[11px] truncate">elena.althaus@gmail.com</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                      <span>Frankfurt am Main, Germany (DE)</span>
                    </div>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-surface-container-low space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground font-medium">Provisioned Desk Account:</span>
                    <span className="font-mono font-bold text-on-surface">MT5-882049</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground font-medium">Evaluation Model:</span>
                    <span className="font-semibold text-primary">100k Pro (Phase 1)</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground font-medium">Current Allocation:</span>
                    <span className="font-mono font-bold text-on-surface">$100,000.00 USD</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground font-medium">Current Drawdown:</span>
                    <span className="font-mono text-primary">0.00% (No Positions)</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("trader-detail")}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors cursor-pointer"
                >
                  <span>Open Trader Workspace</span>
                  <PortalIcon name="arrow_outward" className="text-[14px]" />
                </button>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 mb-3 bg-surface-container-low/50 -mx-5 -mt-5 p-5 rounded-t-xl">
                <div className="flex items-center gap-2">
                  <PortalIcon name="account_balance" className="text-primary text-[18px]" />
                  <h3 className="font-headline font-bold text-sm text-on-surface">Custodial Bank Match</h3>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${bankMatched ? "bg-primary/10 text-primary" : "bg-tertiary-fixed/50 text-on-tertiary-fixed"}`}>
                  {bankMatched ? "100% PAIR" : "UNMATCHED"}
                </span>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Settlement Institution</div>
                  <div className="font-semibold text-on-surface text-xs mt-0.5">JPMorgan Chase Institutional Operating</div>
                  <div className="font-mono text-[11px] text-muted-foreground">Acct: USD ...4091 • ABA #021000021</div>
                </div>
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">Bank Statement Line:</span>
                    <span className="font-mono font-medium text-on-surface">JPMC-20250518-LN-2184</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">Cleared Timestamp:</span>
                    <span className="font-mono text-on-surface">May 18, 14:32:00 UTC</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">Reported Inflow:</span>
                    <span className="font-mono font-bold text-on-surface">$540.00 USD</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">Variance / Slippage:</span>
                    <span className="font-mono font-bold text-primary">$0.00 USD (Exact)</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">Match Algorithm:</span>
                    <span className="font-mono text-[10px] text-muted-foreground">A-102 (Batch Aggregation)</span>
                  </div>
                </div>
                <div className="pt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => navigate("accounting-reconciliation")}
                    className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                  >
                    View Statement Line
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleBankMatch}
                    className={`text-xs hover:underline cursor-pointer ${bankMatched ? "text-error opacity-85 hover:opacity-100" : "text-primary font-semibold"}`}
                  >
                    {bankMatched ? "Unmatch & Re-evaluate" : "Re-pair Statement Line"}
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <PortalIcon name="verified" className="text-tertiary text-[18px]" />
                <h3 className="font-headline font-bold text-sm text-on-surface">Compliance Attestation</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Transaction TX-94182 adheres strictly to US GAAP ASC 606 revenue performance obligations and FINRA 4511 record retention.
              </p>
              <div className="p-3 rounded-lg bg-surface-container-low space-y-2 text-[11px]">
                <div>
                  <span className="text-muted-foreground font-medium">Merkle Root Hash:</span>
                  <div className="font-mono text-[10px] text-on-surface break-all bg-surface-container-lowest p-1.5 rounded mt-0.5">
                    0x8a9fc271be940176d54cf882199b0c034fead924
                  </div>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Attested By:</span>
                  <span className="font-semibold text-on-surface">Marcus Vance, CRO</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Retention Policy:</span>
                  <span className="text-on-surface">7-Yr SEC 17a-4 WORM</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="fixed bottom-4 start-72 end-0 px-8 z-30 pointer-events-none">
          <div className="max-w-6xl mx-auto bg-surface-container-lowest/95 backdrop-blur-md rounded-2xl shadow-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4 pointer-events-auto">
            <div className="flex items-center gap-3">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${reversed ? "bg-error" : "bg-primary"}`}></span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-on-surface">TX-94182</span>
                <span className="text-muted-foreground/60">•</span>
                <span className="font-mono text-muted-foreground">GL #4100</span>
                <span className="text-muted-foreground/60">•</span>
                <span className="font-mono font-bold text-primary">$540.00 USD</span>
                <span className="text-muted-foreground/60">•</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${reversed ? "bg-error-container text-error" : "bg-primary/10 text-primary"}`}>
                  {reversed ? "REVERSED & SEALED" : "POSTED & SEALED"}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyTxId}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
              >
                <PortalIcon name={copiedId ? "check" : "content_copy"} className="text-[15px] text-muted-foreground" />
                <span>{copiedId ? "Copied" : "Copy ID"}</span>
              </button>
              <button
                type="button"
                onClick={() => setNoteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
              >
                <PortalIcon name="add_comment" className="text-[15px] text-muted-foreground" />
                <span>Add Note</span>
              </button>
              <button
                type="button"
                onClick={handleToggleBankMatch}
                disabled={bankMatched}
                title={bankMatched ? "Already Reconciled" : "Reconcile against JPMC feed"}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  bankMatched
                    ? "bg-surface-container-high text-muted-foreground opacity-60 cursor-not-allowed"
                    : "bg-primary/15 text-primary hover:bg-primary/25 cursor-pointer"
                }`}
              >
                <PortalIcon name="done_all" className="text-[15px]" />
                <span>{bankMatched ? "Reconciled" : "Reconcile Now"}</span>
              </button>
              <button
                type="button"
                disabled={reversed}
                onClick={() => setSo0(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-opacity ${
                  reversed
                    ? "bg-surface-container-high text-muted-foreground opacity-60 cursor-not-allowed"
                    : "bg-error-container text-destructive-foreground-container hover:opacity-90 cursor-pointer"
                }`}
              >
                <PortalIcon name="undo" className="text-[15px]" />
                <span>{reversed ? "Reversed" : "Initiate Reversal"}</span>
              </button>
              <button
                type="button"
                onClick={handleExportAuditBundle}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:opacity-95 text-primary-foreground text-xs font-semibold shadow-sm transition-opacity cursor-pointer"
              >
                <PortalIcon name="picture_as_pdf" className="text-[15px]" />
                <span>Export Audit PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {voucherOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-surface-bright rounded-xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">Double-Entry Audit Voucher</h3>
                <p className="text-xs text-muted-foreground font-mono mt-0.5">TX-94182 · GL-2025-05-94182</p>
              </div>
              <button
                type="button"
                onClick={() => setVoucherOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Debit GL #1120 (Stripe USD Clearing)</span>
                <span className="font-bold text-on-surface">$540.00</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Credit GL #4100 (Evaluation Revenue)</span>
                <span className="font-bold text-primary">$540.00</span>
              </div>
              <div className="pt-2 border-t border-surface-container flex justify-between">
                <span className="text-muted-foreground">WORM Merkle Root</span>
                <span className="text-on-surface">0x8a9fc271...924</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoucherOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleExportAuditBundle();
                  setVoucherOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
              >
                Download Voucher (.json)
              </button>
            </div>
          </div>
        </div>
      )}

      {noteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm">
          <form onSubmit={handleAddNote} className="w-full max-w-md bg-surface-bright rounded-xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">Append WORM Audit Note</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Signed with operator key MV-RiskLead under SEC 17a-4.</p>
              </div>
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Document reconciliation verification, gateway confirmation, or compliance context..."
              className="w-full bg-surface-container rounded-lg p-3 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer">
                Seal Note to Ledger
              </button>
            </div>
          </form>
        </div>
      )}

      {so0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm overflow-y-auto" id="reversalModalOverlay">
          <div className="relative w-full max-w-2xl bg-surface-bright rounded-xl shadow-2xl p-7 space-y-6 my-8">
            <div className="flex items-start justify-between pb-1">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-error-container flex items-center justify-center text-error flex-shrink-0">
                  <PortalIcon name="warning" className="text-[24px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-headline font-bold text-xl text-on-surface tracking-tight">Reverse Transaction TX-94182?</h3>
                    <span className="px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded bg-error-container text-destructive-foreground-container">
                      Critical Action
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">High-stakes financial contra-entry invocation. Requires dual desk validation.</p>
                </div>
              </div>
              <button
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-error-container/30 flex items-start gap-3.5">
              <PortalIcon name="gavel" className="text-error text-[20px] mt-0.5 flex-shrink-0" />
              <div className="text-xs leading-relaxed text-on-surface space-y-1">
                <p className="font-bold text-error">This action cannot be undone.</p>
                <p className="text-on-surface-variant">
                  Initiating a reversal will create an immutable offsetting contra-revenue entry in{" "}
                  <span className="font-mono font-semibold text-on-surface">GL #4100</span>, generate debit memorandum{" "}
                  <span className="font-mono font-semibold text-on-surface">DM-94182</span>, dispatch notice to trader{" "}
                  <span className="font-semibold text-on-surface">Elena Althaus</span>, and log this settlement for{" "}
                  <span className="font-semibold text-on-surface">SEC Rule 17a-4 / FINRA WORM</span> audit review.
                </p>
              </div>
            </div>
            <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <span>Ledger Impact Simulation</span>
                <span className="font-mono text-tertiary">Contra Net Effect: -$540.00</span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-2.5 rounded-lg bg-surface-container flex flex-col justify-between">
                  <span className="text-muted-foreground text-[11px]">Original Gross Amount</span>
                  <div className="text-sm font-bold text-on-surface mt-1 font-mono">+$540.00 USD</div>
                  <span className="text-[10px] text-muted-foreground">Credit Ingress (Stripe Clearing)</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container flex flex-col justify-between">
                  <span className="text-muted-foreground text-[11px]">Offsetting Contra Entry</span>
                  <div className="text-sm font-bold text-error mt-1 font-mono">-$540.00 USD</div>
                  <span className="text-[10px] text-error font-medium">GL #4100 Challenge Rev Reversal</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container flex flex-col justify-between">
                  <span className="text-muted-foreground text-[11px]">Cash Settlement Impact</span>
                  <div className="text-sm font-bold text-error mt-1 font-mono">-$540.00 USD</div>
                  <span className="text-[10px] text-muted-foreground">Stripe USD Clearing GL #1120</span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container flex flex-col justify-between">
                  <span className="text-muted-foreground text-[11px]">Platform Trading Account</span>
                  <div className="text-sm font-bold text-on-surface mt-1 font-mono">MT5-882049</div>
                  <span className="text-[10px] text-muted-foreground">Elena Althaus (Tier 1 Funded)</span>
                </div>
              </div>
            </div>
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="font-bold text-on-surface flex items-center justify-between">
                    <span>Reversal Reason <span className="text-error">*</span></span>
                    <span className="text-[10px] font-normal text-muted-foreground">Required by FINRA</span>
                  </label>
                  <div className="relative">
                    <select
                      value={reversalReason}
                      onChange={(e) => setReversalReason(e.target.value)}
                      className="w-full bg-surface-container rounded-lg py-2.5 ps-3 pe-8 text-xs text-on-surface font-medium appearance-none focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      <option value="dispute">Chargeback / Dispute Ingress</option>
                      <option value="trader_cancellation">Trader Cancellation / Cooling-off Refund</option>
                      <option value="duplicate">Duplicate Processing Adjustment</option>
                      <option value="compliance">Compliance / Fraud Block</option>
                      <option value="accounting">Accounting Ledger Correction</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-2.5 top-2.5 text-muted-foreground pointer-events-none text-[18px]" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-bold text-on-surface flex items-center justify-between">
                    <span>Authorization Memo Code</span>
                    <span className="text-[10px] font-mono text-muted-foreground">Dual-Key Ref</span>
                  </label>
                  <input
                    className="w-full bg-surface-container rounded-lg py-2.5 px-3 text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    readOnly
                    type="text"
                    value="AUTH-REV-2025-05-9418"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-bold text-on-surface flex items-center justify-between">
                  <span>Explanation &amp; Audit Note <span className="text-error">*</span></span>
                  <span className="text-[10px] text-muted-foreground">Embedded in Debit Memo DM-94182</span>
                </label>
                <textarea
                  rows={2}
                  value={reversalNote}
                  onChange={(e) => setReversalNote(e.target.value)}
                  className="w-full bg-surface-container rounded-lg p-3 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed"
                />
              </div>
              <label className="flex items-start gap-3 p-3 rounded-lg bg-surface-container-high/60 cursor-pointer select-none">
                <input
                  checked={dualControlAck}
                  onChange={(e) => setDualControlAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-primary text-primary-foreground cursor-pointer"
                  type="checkbox"
                />
                <div className="flex flex-col text-xs leading-tight">
                  <span className="font-bold text-on-surface">Dual-Control Confirmation</span>
                  <span className="text-[11px] text-on-surface-variant mt-0.5">
                    I confirm that this reversal has been authorized by desk compliance under dual-control policy SEC-17a.
                  </span>
                </div>
              </label>
              <div className="flex items-center justify-between pt-3">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <PortalIcon name="verified_user" className="text-[16px] text-primary" />
                  <span>Audited operator: MV-RiskLead</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    className="px-5 py-2.5 text-xs font-semibold rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-all cursor-pointer"
                    type="button"
                    onClick={() => setSo0(false)}
                  >
                    Cancel
                  </button>
                  <button
                    disabled={!dualControlAck || !reversalNote.trim()}
                    className="px-6 py-2.5 text-xs font-bold rounded-lg bg-error text-destructive-foreground hover:bg-on-error-container disabled:opacity-40 transition-all shadow-md flex items-center gap-2 group cursor-pointer"
                    type="button"
                    onClick={handleConfirmReversal}
                  >
                    <span>Confirm &amp; Reverse Transaction ($540.00)</span>
                    <PortalIcon name="bolt" className="text-[16px] group-hover:rotate-12 transition-transform" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
