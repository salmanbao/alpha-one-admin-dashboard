"use client";

/**
 * Trading module — Stitch conversion (Batches 2 & 4)
 *
 * Base screens: add-account wizard, closed positions, closed position detail,
 * trading credentials + NEW: trader comparison, bridge sync log, trader audit
 * log, MT4/DXTrade server catalog, bulk account operations.
 *
 * State screens wired:
 *  - add_account_validation_error_bridge_failure_state
 *  - closed_positions_empty_state / _no_filter_results_state
 *  - closed_position_detail_reopen_reverse_position_modal_state / _destructive_delete_confirmation_state
 *  - trading_credentials_reveal_master_password_alertdialog_state / _rotate_password_modal_state
 *  - trader_comparison_pick_trader_sheet_state / _schedule_report_sheet_state
 *  - bridge_sync_log_sync_detail_sheet_state / _retry_failed_replay_progress_state
 *  - trader_audit_log_event_subscription_sheet_state / _compare_to_previous_period_state
 *  - server_catalog_add_server_provisioning_sheet_state / _connection_test_diagnostics_modal_state
 *  - bulk_account_operations_step_4_review_execute_alertdialog_state / _operation_history_sheet_state
 */

import * as React from "react";
import { formatCurrencyValue, formatCompactCurrencyValue } from "@pfaas/platform-core";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { blockAccount } from "@/modules/trading/account-state-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantTraders,
  getTenantPositions,
  getTenantAudit,
} from "@/lib/platform/mock-data";
import {
  StitchCard,
  StitchCardHeader,
  StitchPageHeader,
  StitchPill,
  StitchTable,
  StitchSheet,
  StitchConfirm,
  StitchButton,
  StitchStateBadge,
  StitchKpi,
  StitchDetailRow,
  StitchTimeline,
  StitchStepper,
  StitchMonoChip,
  StitchEmpty,
  StitchSegmented,
  StitchInfoHint,
  StitchSubHeader,
  StitchActionBar,
} from "@/components/stitch/stitch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { exportToCsv } from "@/lib/platform/export-utils";

function PortalIconSafe({ name = "more_vert" }: { name?: string }) {
  return <span aria-hidden className="ms-icon text-[18px] leading-none">{name}</span>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-foreground">{label}</Label>
      {children}
    </div>
  );
}
/**
 * finding #7: money formatting delegates to the central utility in
 * `@pfaas/platform-core`. Non-compact = exact amounts (2 decimals);
 * compact = dense KPI/chart labels only (canonical compact rules).
 */
function money(v: number, currency = "USD", compact = false) {
  return compact ? formatCompactCurrencyValue(v, currency) : formatCurrencyValue(v, currency);
}
function toneFor(s: string): "positive" | "negative" | "warning" | "info" | "muted" {
  switch (s) {
    case "active": case "approved": case "passed": case "connected": case "online": case "completed": return "positive";
    case "breached": case "failed": case "rejected": case "blocked": case "offline": return "negative";
    case "pending": case "review": case "degraded": case "running": return "warning";
    case "info": return "info";
    default: return "muted";
  }
}

/* ═══════════════════════════════════════════════════════════════ */
/* Add Account wizard (view-id: trading-add-account)                */
/* ═══════════════════════════════════════════════════════════════ */

const WIZ_STEPS = ["User", "Challenge", "Account", "KYC", "Review"] as const;

export function AddAccountStitchPage() {
  const { navigate } = usePlatform();
  const [step, setStep] = React.useState(0);
  const [welcome, setWelcome] = React.useState(true);
  const [email, setEmail] = React.useState("elena@example.com");
  const [fullName, setFullName] = React.useState("Elena Althaus");
  const [challengeType, setChallengeType] = React.useState("2-Phase Standard (2 phases)");
  const [challengePhase, setChallengePhase] = React.useState("Phase 1 — Evaluation");
  const [firmSplitPct, setFirmSplitPct] = React.useState(20);
  const [payoutFrequency, setPayoutFrequency] = React.useState("Weekly");
  const [initialBalance, setInitialBalance] = React.useState(100000);
  const [brokerType, setBrokerType] = React.useState("MT5");
  const [kycStatus, setKycStatus] = React.useState("Pending verification");
  const [docType, setDocType] = React.useState("Passport");
  const [templateOpen, setTemplateOpen] = React.useState(false);
  const [selectedTemplate, setSelectedTemplate] = React.useState("2-Phase $100K Standard");
  const [previewTemplate, setPreviewTemplate] = React.useState<string | null>(null);
  const [bridgeError, setBridgeError] = React.useState(false);
  const [uploadName, setUploadName] = React.useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);

  const applyTemplatePreset = (templateName: string) => {
    if (templateName.includes("1-Phase")) {
      setChallengeType("1-Phase Turbo (1 phase)");
      setChallengePhase("Phase 1 — Evaluation");
      setInitialBalance(50000);
      setFirmSplitPct(15);
    } else if (templateName.includes("Instant")) {
      setChallengeType("Instant Funded");
      setChallengePhase("Funded — Live");
      setInitialBalance(25000);
      setFirmSplitPct(20);
    } else {
      setChallengeType("2-Phase Standard (2 phases)");
      setChallengePhase("Phase 1 — Evaluation");
      setInitialBalance(100000);
      setFirmSplitPct(20);
    }
  };

  const saveWizardDraft = () => {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setDraftSavedAt(stamp);
    try {
      window.localStorage.setItem(
        "pfaas:add-account-draft",
        JSON.stringify({
          step,
          welcome,
          email,
          fullName,
          challengeType,
          challengePhase,
          firmSplitPct,
          payoutFrequency,
          initialBalance,
          brokerType,
          kycStatus,
          docType,
          selectedTemplate,
          uploadName,
          savedAt: stamp,
        }),
      );
    } catch { /* ignore */ }
    toast({ title: "Draft saved", description: `Saved at ${stamp} — resume any time.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="person_add"
        title="Add Account"
        subtitle="Create a new trader account with associated challenge and KYC."
        actions={
          <div className="flex items-center gap-2">
            {draftSavedAt ? <StitchPill tone="info">Draft · {draftSavedAt}</StitchPill> : null}
            <StitchButton variant="ghost" icon="bookmark" onClick={() => { saveWizardDraft(); navigate("trading-accounts"); }}>Resume Later</StitchButton>
          </div>
        }
      />

      {/* Step indicator */}
      <div className="flex items-center gap-2 rounded-xl bg-muted/40 p-4 shadow-sm">
        {WIZ_STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <div className="flex items-center gap-2">
              <span className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary bg-card text-primary" : "bg-muted/60 text-muted-foreground",
              )}>
                {i < step ? <PortalIconSafe name="check" /> : i + 1}
              </span>
              <span className={cn("hidden text-xs font-semibold sm:block", i === step ? "text-foreground" : "text-muted-foreground")}>{s}</span>
            </div>
            {i < WIZ_STEPS.length - 1 ? <div className={cn("h-0.5 flex-1", i < step ? "bg-primary" : "bg-muted")} /> : null}
          </React.Fragment>
        ))}
      </div>

      {/* Step content */}
      <StitchCard className="min-h-72 p-6">
        {step === 0 ? (
          <div className="space-y-4">
            <div><h2 className="font-serif text-lg font-bold text-foreground">User Information</h2><p className="text-xs text-muted-foreground">The trader identity behind this account</p></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Email"><Input className="stitch-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="elena@example.com" /></Field>
              <Field label="Full Name"><Input className="stitch-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Elena Althaus" /></Field>
            </div>
            <label className="flex w-fit items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Send welcome email automatically<Switch checked={welcome} onCheckedChange={setWelcome} /></label>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div><h2 className="font-serif text-lg font-bold text-foreground">Challenge & Phase</h2><p className="text-xs text-muted-foreground">Objectives the trader must complete</p></div>
              <StitchButton variant="ghost" icon="content_paste" onClick={() => setTemplateOpen(true)}>Load from existing template</StitchButton>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Challenge Type">
                <Select value={challengeType} onValueChange={setChallengeType}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2-Phase Standard (2 phases)">2-Phase Standard (2 phases)</SelectItem>
                    <SelectItem value="1-Phase Turbo (1 phase)">1-Phase Turbo (1 phase)</SelectItem>
                    <SelectItem value="Instant Funded">Instant Funded</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Phase">
                <Select value={challengePhase} onValueChange={setChallengePhase}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Phase 1 — Evaluation">Phase 1 — Evaluation</SelectItem>
                    <SelectItem value="Phase 2 — Verification">Phase 2 — Verification</SelectItem>
                    <SelectItem value="Funded — Live">Funded — Live</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="rounded-xl bg-muted/40 p-4">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Phase defaults</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StitchDetailRow label="Account Size" value={money(initialBalance)} />
                <StitchDetailRow label="Profit Target" value={challengeType.includes("Instant") ? "None" : "10%"} />
                <StitchDetailRow label="Max Drawdown" value="10%" />
                <StitchDetailRow label="Daily Drawdown" value="5%" />
              </div>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            <div><h2 className="font-serif text-lg font-bold text-foreground">Account Configuration</h2><p className="text-xs text-muted-foreground">Economics and broker platform</p></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Firm Profit Split %">
                <Input className="stitch-input" type="number" min={0} max={50} value={firmSplitPct} onChange={(e) => setFirmSplitPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} />
                <span className="text-[10px] text-muted-foreground">Trader keeps {100 - firmSplitPct}%, firm {firmSplitPct}%</span>
              </Field>
              <Field label="Payout Frequency">
                <Select value={payoutFrequency} onValueChange={setPayoutFrequency}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Weekly">Weekly</SelectItem>
                    <SelectItem value="Bi-Weekly">Bi-Weekly</SelectItem>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Initial Balance USD"><Input className="stitch-input" type="number" min={5000} step={5000} value={initialBalance} onChange={(e) => setInitialBalance(Math.max(1000, Number(e.target.value) || 10000))} /></Field>
              <Field label="Broker Type">
                <Select value={brokerType} onValueChange={setBrokerType}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MT5">MT5</SelectItem>
                    <SelectItem value="cTrader">cTrader</SelectItem>
                    <SelectItem value="DXTrade">DXTrade</SelectItem>
                    <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {bridgeError ? (
              <div className="rounded-xl bg-destructive/50 p-4">
                <p className="flex items-center gap-2 text-xs font-bold text-destructive"><PortalIconSafe name="error" /> Bridge provisioning failed</p>
                <p className="mt-1 text-xs text-muted-foreground">The {brokerType} bridge rejected the provisioning request (timeout after 30s). The account was NOT created — retry or choose a different server group.</p>
                <div className="mt-2 flex gap-2">
                  <StitchButton variant="surface" icon="refresh" onClick={() => setBridgeError(false)}>Retry</StitchButton>
                  <StitchButton variant="ghost" onClick={() => setBridgeError(false)}>Dismiss</StitchButton>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <div><h2 className="font-serif text-lg font-bold text-foreground">KYC Status</h2><p className="text-xs text-muted-foreground">Initial verification state</p></div>
            <Field label="Initial KYC Status">
              <Select value={kycStatus} onValueChange={setKycStatus}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pending verification">Pending verification</SelectItem>
                  <SelectItem value="Pre-verified">Pre-verified</SelectItem>
                  <SelectItem value="Skip KYC">Skip KYC</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Document Type">
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Passport">Passport</SelectItem>
                  <SelectItem value="Driver's License">Driver&apos;s License</SelectItem>
                  <SelectItem value="National ID">National ID</SelectItem>
                  <SelectItem value="Residence Permit">Residence Permit</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <label
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                uploadName ? "border-primary bg-primary/30" : "border-border hover:border-primary/50",
              )}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); setUploadName(e.dataTransfer.files?.[0]?.name ?? "document.pdf"); }}
            >
              <PortalIconSafe name="upload_file" />
              <span className="text-xs font-semibold text-foreground">{uploadName ?? "Drag & drop document (PDF / JPG / PNG, max 10 MB)"}</span>
              <span className="text-[10px] text-muted-foreground">or click to browse · camera capture supported</span>
              <input type="file" className="hidden" onChange={(e) => setUploadName(e.target.files?.[0]?.name ?? null)} />
            </label>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-4">
            <div><h2 className="font-serif text-lg font-bold text-foreground">Review & Create</h2><p className="text-xs text-muted-foreground">Confirm everything before provisioning</p></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <StitchDetailRow label="Email" value={email || "—"} />
              <StitchDetailRow label="Full Name" value={fullName || "—"} />
              <StitchDetailRow label="Challenge Type" value={challengeType} />
              <StitchDetailRow label="Phase" value={challengePhase} />
              <StitchDetailRow label="Account Size" value={money(initialBalance)} />
              <StitchDetailRow label="Profit Split" value={`${100 - firmSplitPct} / ${firmSplitPct}`} />
              <StitchDetailRow label="Payout Frequency" value={payoutFrequency} />
              <StitchDetailRow label="Initial Balance" value={money(initialBalance)} />
              <StitchDetailRow label="Broker Type" value={brokerType} />
              <StitchDetailRow label="KYC Status" value={kycStatus} />
              <StitchDetailRow label="Document Type" value={docType} />
            </div>
            <div className="rounded-xl border-s-4 border-primary bg-primary/40 p-4">
              <p className="flex items-center gap-2 text-xs font-bold text-primary"><PortalIconSafe name="verified" /> Ready to provision</p>
              <p className="mt-1 text-xs text-muted-foreground">The account, challenge and KYC record will be created. A welcome email {welcome ? "will" : "will not"} be sent.</p>
            </div>
          </div>
        ) : null}
      </StitchCard>

      {/* Footer nav */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <div className="flex gap-2">
          <StitchButton variant="ghost" icon="arrow_back" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</StitchButton>
          <StitchButton variant="ghost" icon="save" onClick={saveWizardDraft}>Save Draft</StitchButton>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">Step {step + 1} of 5</span>
        {step < 4 ? (
          <StitchButton
            variant="primary"
            onClick={() => {
              if (step === 0 && (!email.trim() || !fullName.trim())) {
                toast({ title: "Trader identity required", description: "Enter both email and full name to continue.", variant: "destructive" });
                return;
              }
              setBridgeError(false);
              setStep((s) => Math.min(4, s + 1));
            }}
          >
            Next
          </StitchButton>
        ) : (
          <StitchButton variant="primary" icon="rocket_launch" onClick={() => {
            const now = Date.now();
            emitLifecycle({
              entity: { kind: "provisioning", id: `wizard-${now}` },
              name: "provisioning.dispatched",
              actor: "prop-admin",
              key: `wizard-${now}`,
              payload: { accountName: fullName.trim() || "New account", brokerType, initialBalance, source: "add-account-wizard" },
            });
            recordAudit({
              action: "Dispatched account provisioning",
              entity: "provisioning",
              entityId: `wizard-${now}`,
              module: "trading",
              summary: `Add-account wizard provisioned ${money(initialBalance)} ${brokerType} (${challengeType}) for ${fullName} <${email}>`,
              severity: "info",
            });
            toast({ title: "Account provisioned", description: `${brokerType} login queued for ${fullName}.` });
            navigate("account-provisioning");
          }}>Create Account</StitchButton>
        )}
      </div>

      {/* Template sheet */}
      <StitchSheet
        open={templateOpen} onOpenChange={setTemplateOpen} icon="content_paste" title="Load template"
        description="Populates steps 2-4 from a saved template"
        footer={<>
          <StitchButton variant="surface" onClick={() => setTemplateOpen(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => { applyTemplatePreset(selectedTemplate); setTemplateOpen(false); toast({ title: "Template applied", description: `${selectedTemplate} loaded into wizard.` }); }}>Apply Template</StitchButton>
        </>}
      >
        <div className="space-y-2">
          {["2-Phase $100K Standard", "1-Phase $50K Turbo", "Instant $25K Funded"].map((t) => (
            <label key={t} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              <span className="flex items-center gap-2.5">
                <Checkbox checked={selectedTemplate === t} onCheckedChange={() => setSelectedTemplate(t)} className="border-border/40" />
                {t}
              </span>
              <button type="button" onClick={(e) => { e.preventDefault(); setPreviewTemplate((p) => (p === t ? null : t)); }} className="text-[11px] font-bold text-primary hover:underline">
                {previewTemplate === t ? "Hide Preview" : "Preview"}
              </button>
            </label>
          ))}
          {previewTemplate ? (
            <div className="rounded-lg border border-primary/30 bg-primary/25 p-3 text-xs">
              <p className="font-bold text-foreground">{previewTemplate}</p>
              <p className="mt-1 text-muted-foreground">Target: 10% / 5% · Daily DD: 5% · Max DD: 10% · Split: 80/20 · Leverage 1:100</p>
            </div>
          ) : null}
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* Closed Positions (view-id: closed-positions)                     */
/* ═══════════════════════════════════════════════════════════════ */

const CLOSED_ROWS = [
  { id: "pos-908412", symbol: "XAUUSD", side: "buy" as const, volume: 2.0, entry: 2312.4, close: 2338.9, pnl: 5300, opened: "May 20 09:14", closed: "May 21 15:42", duration: "3h 42m", reason: "Take Profit" },
  { id: "pos-907901", symbol: "EURUSD", side: "sell" as const, volume: 5.0, entry: 1.0862, close: 1.0841, pnl: 1050, opened: "May 19 11:02", closed: "May 19 19:44", duration: "8h 42m", reason: "Manual" },
  { id: "pos-906554", symbol: "NAS100", side: "buy" as const, volume: 1.0, entry: 18240, close: 18118, pnl: -1220, opened: "May 18 14:30", closed: "May 18 16:20", duration: "1h 50m", reason: "Stop Loss" },
  { id: "pos-905110", symbol: "GBPJPY", side: "sell" as const, volume: 3.0, entry: 196.44, close: 195.88, pnl: 840, opened: "May 17 08:55", closed: "May 17 12:10", duration: "3h 15m", reason: "Take Profit" },
  { id: "pos-904887", symbol: "USDJPY", side: "buy" as const, volume: 4.0, entry: 156.2, close: 155.7, pnl: -2000, opened: "May 16 21:12", closed: "May 17 02:03", duration: "4h 51m", reason: "Stop Loss" },
];

export function ClosedPositionsStitchPage() {
  const { navigate } = usePlatform();
  const currency = "USD";
  const [query, setQuery] = React.useState("");
  const [symbolF, setSymbolF] = React.useState("all");
  const [dirF, setDirF] = React.useState("all");
  const [reasonF, setReasonF] = React.useState("all");
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [tagTarget, setTagTarget] = React.useState<(typeof CLOSED_ROWS)[number] | null>(null);
  const [journalTarget, setJournalTarget] = React.useState<(typeof CLOSED_ROWS)[number] | null>(null);

  const filtered = CLOSED_ROWS.filter((r) =>
    (symbolF === "all" || r.symbol === symbolF) &&
    (dirF === "all" || r.side === dirF) &&
    (reasonF === "all" || r.reason === reasonF) &&
    (!query || `${r.id} ${r.symbol}`.toLowerCase().includes(query.toLowerCase())),
  );

  const totalProfit = CLOSED_ROWS.filter((r) => r.pnl > 0).reduce((s, r) => s + r.pnl, 0);
  const totalLoss = CLOSED_ROWS.filter((r) => r.pnl < 0).reduce((s, r) => s + r.pnl, 0);
  const wins = CLOSED_ROWS.filter((r) => r.pnl > 0).length;

  const exportClosedCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Position ID", value: (r) => r.id },
        { key: "symbol", header: "Symbol", value: (r) => r.symbol },
        { key: "side", header: "Side", value: (r) => r.side },
        { key: "volume", header: "Volume", value: (r) => r.volume },
        { key: "entry", header: "Entry", value: (r) => r.entry },
        { key: "close", header: "Close", value: (r) => r.close },
        { key: "pnl", header: "P&L", value: (r) => r.pnl },
        { key: "reason", header: "Close Reason", value: (r) => r.reason },
      ],
      "closed-positions.csv",
    );
    toast({ title: "Closed positions CSV downloaded", description: `${filtered.length} rows exported.` });
  };

  const downloadTradeTicket = (r: (typeof CLOSED_ROWS)[number]) => {
    const content = `TRADE EXECUTION TICKET\nPosition: ${r.id}\nSymbol: ${r.symbol} (${r.side.toUpperCase()})\nVolume: ${r.volume} lots\nEntry: ${r.entry} -> Close: ${r.close}\nP&L: ${money(r.pnl)}\nOpened: ${r.opened}\nClosed: ${r.closed} (${r.duration})\nReason: ${r.reason}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${r.id}-trade-ticket.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Trade ticket downloaded", description: `${r.id}-trade-ticket.txt` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="history"
        title="Closed Positions"
        subtitle="Historical trading positions that have been closed."
        actions={<StitchButton variant="surface" icon="download" onClick={exportClosedCsv}>Export CSV</StitchButton>}
      />

      {/* KPI strip */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-7">
        <StitchKpi label="Total Closed" value={CLOSED_ROWS.length} icon="inventory_2" />
        <StitchKpi label="Total Profit" value={money(totalProfit, currency, true)} tone="positive" icon="trending_up" />
        <StitchKpi label="Total Loss" value={money(totalLoss, currency, true)} tone="negative" icon="trending_down" />
        <StitchKpi label="Win Rate" value={`${Math.round((wins / CLOSED_ROWS.length) * 100)}%`} tone={wins >= 3 ? "positive" : "negative"} icon="percent" />
        <StitchKpi label="Avg Duration" value="4h 28m" icon="timer" />
        <StitchKpi label="Best Trade" value={money(5300, currency, true)} tone="positive" icon="emoji_events" />
        <StitchKpi label="Worst Trade" value={money(-2000, currency, true)} tone="negative" icon="sentiment_very_dissatisfied" />
      </section>

      {/* Filter bar */}
      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="h-8 w-40 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary" />
          <Select value={symbolF} onValueChange={setSymbolF}>
            <SelectTrigger className="h-8 w-[124px] rounded-lg bg-card text-xs font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All symbols</SelectItem>
              {Array.from(new Set(CLOSED_ROWS.map((r) => r.symbol))).map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={dirF} onValueChange={setDirF}>
            <SelectTrigger className="h-8 w-[130px] rounded-lg bg-card text-xs font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All directions</SelectItem>
              <SelectItem value="buy">Buy</SelectItem>
              <SelectItem value="sell">Sell</SelectItem>
            </SelectContent>
          </Select>
          <Select value={reasonF} onValueChange={setReasonF}>
            <SelectTrigger className="h-8 w-[132px] rounded-lg bg-card text-xs font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All reasons</SelectItem>
              <SelectItem value="Take Profit">Take Profit</SelectItem>
              <SelectItem value="Stop Loss">Stop Loss</SelectItem>
              <SelectItem value="Manual">Manual</SelectItem>
            </SelectContent>
          </Select>
          {symbolF !== "all" || dirF !== "all" || reasonF !== "all" || query ? <StitchButton variant="ghost" icon="restart_alt" onClick={() => { setSymbolF("all"); setDirF("all"); setReasonF("all"); setQuery(""); }}>Clear</StitchButton> : null}
        </div>
        <span className="text-xs text-muted-foreground" aria-live="polite">{filtered.length} of {CLOSED_ROWS.length} shown</span>
      </div>

      <StitchCard className="p-0">
        {filtered.length === 0 ? (
          <StitchEmpty
            icon={CLOSED_ROWS.length === 0 ? "history" : "filter_alt_off"}
            title={CLOSED_ROWS.length === 0 ? "No closed positions yet" : "No results match your filters"}
            body={CLOSED_ROWS.length === 0 ? "When trades close, the full record — entry, exit, duration and reason — is archived here." : "Try clearing a filter or adjusting your search."}
          />
        ) : (
          <StitchTable
            keyOf={(r) => r.id}
            onRowClick={(r) => setExpanded((e) => (e === r.id ? null : r.id))}
            rows={filtered}
            columns={[
              { header: "Login", cell: () => <StitchMonoChip>MT5-882049</StitchMonoChip> },
              { header: "Trader", cell: () => "Elena Althaus" },
              { header: "Direction", cell: (r) => <span className={cn("font-bold", r.side === "buy" ? "text-primary" : "text-destructive")}>{r.side === "buy" ? "Buy" : "Sell"}</span> },
              { header: "Symbol", cell: (r) => <StitchMonoChip>{r.symbol}</StitchMonoChip> },
              { header: "Volume", cell: (r) => r.volume, numeric: true },
              { header: "Entry", cell: (r) => r.entry, numeric: true },
              { header: "Close", cell: (r) => r.close, numeric: true },
              { header: "P&L", cell: (r) => <span className={cn("font-bold", r.pnl >= 0 ? "text-primary" : "text-destructive")}>{money(r.pnl, currency)}</span>, numeric: true },
              { header: "Closed", cell: (r) => <span className="text-muted-foreground">{r.closed}</span> },
              { header: "Duration", cell: (r) => r.duration },
              { header: "Reason", cell: (r) => <StitchPill tone={r.reason === "Take Profit" ? "positive" : r.reason === "Stop Loss" ? "negative" : "muted"}>{r.reason}</StitchPill> },
              {
                header: "",
                cell: (r) => (
                  <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                    <RowMenu items={[
                      { label: "View Detail", icon: "open_in_new", action: () => navigate("closed-position-detail") },
                      { label: "Tag Trade", icon: "sell", action: () => setTagTarget(r) },
                      { label: "Convert to Journal Entry", icon: "auto_stories", action: () => setJournalTarget(r) },
                      { label: "Export Trade Ticket", icon: "picture_as_pdf", action: () => downloadTradeTicket(r) },
                    ]} />
                  </div>
                ),
                className: "w-12",
              },
            ]}
          />
        )}
      </StitchCard>

      {/* Expanded inline detail panel */}
      {expanded ? (
        <StitchCard>
          <StitchCardHeader icon="receipt_long" title={`Position ${expanded}`} description="Full closed-trade record" />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <StitchDetailRow label="Commission" value="-$7.20" />
            <StitchDetailRow label="Swap" value="-$1.10" />
            <StitchDetailRow label="P&L %" value="+11.9%" />
            <StitchDetailRow label="Open Order ID" value="#88410221" />
            <StitchDetailRow label="Close Order ID" value="#88439900" />
            <StitchDetailRow label="Open Time" value="May 20 09:14" />
            <StitchDetailRow label="Close Time" value="May 21 15:42" />
            <StitchDetailRow label="Net Profit" value={<span className="text-primary">{money(5300, currency)}</span>} />
          </div>
        </StitchCard>
      ) : null}

      {/* Tag sheet */}
      <StitchSheet
        open={!!tagTarget} onOpenChange={(o) => !o && setTagTarget(null)} icon="sell" title={`Tag ${tagTarget?.symbol ?? ""} trade`}
        footer={<>
          <StitchButton variant="surface" onClick={() => setTagTarget(null)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => { setTagTarget(null); toast({ title: "Tags saved" }); }}>Save</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Tags (type to add)">
            <div className="flex flex-wrap gap-1.5 rounded-lg bg-muted/40 p-2">
              {["breakout", "news", "A-setup"].map((t) => <StitchPill key={t} tone="info">{t} ×</StitchPill>)}
              <input className="min-w-24 flex-1 bg-transparent text-xs text-foreground outline-none" placeholder="add tag…" />
            </div>
          </Field>
          <Field label="Internal Note (optional)"><Textarea className="stitch-input" /></Field>
        </div>
      </StitchSheet>

      {/* Journal sheet */}
      <StitchSheet
        open={!!journalTarget} onOpenChange={(o) => !o && setJournalTarget(null)} icon="auto_stories" title="Convert to journal entry"
        footer={<>
          <StitchButton variant="surface" onClick={() => setJournalTarget(null)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => { setJournalTarget(null); toast({ title: "Saved to journal" }); }}>Save to Journal</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Journal Name"><Input className="stitch-input" defaultValue={journalTarget ? `${journalTarget.symbol} ${journalTarget.side} ${journalTarget.volume}` : ""} /></Field>
          <Field label="Entry Date"><Input className="stitch-input" type="date" /></Field>
          <Field label="Strategy Tags"><Input className="stitch-input" placeholder="breakout, trend…" /></Field>
          <Field label="Notes"><Textarea className="stitch-input" /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

function RowMenu({ items }: { items: { label: string; icon: string; action: () => void }[] }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Row actions" onClick={() => setOpen((o) => !o)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"><PortalIconSafe /></button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-52 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { setOpen(false); it.action(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
              <PortalIconSafe name={it.icon} />{it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* Closed Position Detail (view-id: closed-position-detail)         */
/* ═══════════════════════════════════════════════════════════════ */

export function ClosedPositionDetailStitchPage() {
  const { navigate } = usePlatform();
  const [editing, setEditing] = React.useState(false);
  const [posType, setPosType] = React.useState("Market");
  const [entryType, setEntryType] = React.useState("Out");
  const [closeReason, setCloseReason] = React.useState("Take Profit");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [reopenOpen, setReopenOpen] = React.useState(false);
  const [reverseOpen, setReverseOpen] = React.useState(false);
  const [fullHistoryOpen, setFullHistoryOpen] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState<string | null>(null);

  const downloadTicket = () => {
    const content = `TRADE EXECUTION TICKET — pos-908412\nAccount: MT5-882049 (Elena Althaus)\nSymbol: XAUUSD (Buy 2.00 lots)\nOpen: 2312.40 @ May 20 09:14 UTC\nClose: 2338.90 @ May 21 15:42 UTC (Take Profit)\nNet Profit: $5,291.70 (Commission -$7.20, Swap -$1.10)\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pos-908412-ticket.txt";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Trade ticket downloaded", description: "Saved pos-908412-ticket.txt" });
  };

  const savePositionEdits = (stay: boolean) => {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setSavedAt(stamp);
    recordAudit({ action: "Updated closed position", entity: "position", entityId: "pos-908412", summary: "Operator saved position classification/metadata edits", severity: "info" });
    if (!stay) setEditing(false);
    toast({ title: stay ? "Saved — still editing" : "Position edits saved", description: `Recorded in ledger audit at ${stamp}.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchSubHeader back={{ label: "Closed Positions", onClick: () => navigate("closed-positions") }} trail={["Trading", "Closed Positions", "pos-908412"]} />

      <StitchPageHeader
        icon="receipt_long"
        title="pos-908412 · XAUUSD"
        subtitle="Gold vs US Dollar · closed May 21, 15:42 UTC"
        chip={
          <span className="flex gap-2">
            <StitchPill tone="positive">Buy</StitchPill>
            <StitchPill tone="info">Closed · Take Profit</StitchPill>
            {savedAt ? <StitchPill tone="positive">Saved · {savedAt}</StitchPill> : null}
          </span>
        }
        actions={
          <>
            <StitchButton variant="surface" icon="picture_as_pdf" onClick={downloadTicket}>Download Ticket</StitchButton>
            <StitchButton variant="surface" icon="undo" onClick={() => setReopenOpen(true)}>Reopen</StitchButton>
            <StitchButton variant="surface" icon="swap_vert" onClick={() => setReverseOpen(true)}>Reverse</StitchButton>
            <StitchButton variant={editing ? "primary" : "surface"} icon={editing ? "done" : "edit"} onClick={() => setEditing((e) => !e)}>{editing ? "Done" : "Edit"}</StitchButton>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <StitchCard>
          <StitchCardHeader icon="badge" title="Identity" description="Position ownership and linkage" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Uid" value="pos-908412" />
            <StitchDetailRow label="Trader" value="Elena Althaus" />
            <StitchDetailRow label="Account" value="MT5-882049" />
            <StitchDetailRow label="Direction" value={<StitchPill tone="positive">Buy</StitchPill>} />
            <StitchDetailRow label="State" value="closed" />
            <StitchDetailRow label="Symbol" value="XAUUSD" />
            <StitchDetailRow
              label="Position Type"
              value={
                editing ? (
                  <Select value={posType} onValueChange={setPosType}>
                    <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Market">Market</SelectItem>
                      <SelectItem value="Pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                ) : posType
              }
            />
            <StitchDetailRow
              label="Entry Type"
              value={
                editing ? (
                  <Select value={entryType} onValueChange={setEntryType}>
                    <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="In">In</SelectItem>
                      <SelectItem value="Out">Out</SelectItem>
                    </SelectContent>
                  </Select>
                ) : entryType
              }
            />
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="price_change" title="Volume & Pricing" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Volume" value="2.00 lots" />
            <StitchDetailRow label="Open Price" value="2312.40" />
            <StitchDetailRow label="Close Price" value="2338.90" />
            <StitchDetailRow label="Current Price" value="2338.90" />
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="schedule" title="Timing" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Open Time" value="May 20 09:14 UTC" />
            <StitchDetailRow label="Close Time" value="May 21 15:42 UTC" />
            <StitchDetailRow label="Duration" value="3h 42m" />
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="tag" title="Order IDs" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Open Order ID" value="#88410221" />
            <StitchDetailRow label="Close Order ID" value="#88439900" />
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="payments" title="P&L" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Profit" value={<span className="text-primary">{money(5300)}</span>} />
            <StitchDetailRow label="Commission" value="-$7.20" />
            <StitchDetailRow label="Swap" value="-$1.10" />
            <StitchDetailRow label="Net Profit" value={<span className="font-serif text-base font-bold text-primary">{money(5291.7)}</span>} />
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="shield" title="Risk & Flags" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Stop Loss" value="2298.10" />
            <StitchDetailRow label="Take Profit" value="2338.90" />
            <StitchDetailRow label="RR Ratio" value="1 : 2.8" />
            <StitchDetailRow label="Is Partial" value="No" />
            <StitchDetailRow
              label="Close Reason"
              value={
                editing ? (
                  <Select value={closeReason} onValueChange={setCloseReason}>
                    <SelectTrigger className="h-7 w-32 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Take Profit">Take Profit</SelectItem>
                      <SelectItem value="Stop Loss">Stop Loss</SelectItem>
                      <SelectItem value="Manual">Manual</SelectItem>
                      <SelectItem value="System">System</SelectItem>
                      <SelectItem value="Liquidation">Liquidation</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <StitchPill tone={closeReason === "Take Profit" ? "positive" : closeReason === "Stop Loss" || closeReason === "Liquidation" ? "negative" : "muted"}>
                    {closeReason}
                  </StitchPill>
                )
              }
            />
          </div>
        </StitchCard>
      </div>

      {/* Audit history preview */}
      <StitchCard>
        <StitchCardHeader icon="history" title="Audit History" description="Recent entries for this position" right={<StitchButton variant="ghost" onClick={() => setFullHistoryOpen(true)}>View full history</StitchButton>} />
        <StitchTimeline
          items={[
            { dotClass: "bg-primary", title: "Position closed at Take Profit", time: "May 21 15:42", body: "Bridge confirmed fill at 2338.90." },
            { dotClass: "bg-muted-foreground", title: "SL modified to breakeven+", time: "May 21 11:20", body: "Trader adjusted stop via mobile terminal." },
            { dotClass: "bg-muted-foreground", title: "Position opened", time: "May 20 09:14", body: "2.00 lots XAUUSD at 2312.40." },
          ]}
        />
      </StitchCard>

      <StitchActionBar
        left={<StitchButton variant="destructive" icon="delete_forever" onClick={() => setDeleteOpen(true)}>Delete Closed Position</StitchButton>}
        right={
          <>
            <StitchButton variant="ghost" onClick={() => navigate("closed-positions")}>Back to Closed Positions</StitchButton>
            <StitchButton variant="surface" icon="save" onClick={() => savePositionEdits(true)}>Save and Continue</StitchButton>
            <StitchButton variant="primary" icon="save" onClick={() => savePositionEdits(false)}>Save Changes</StitchButton>
          </>
        }
      />

      {/* Full history sheet */}
      <StitchSheet
        open={fullHistoryOpen} onOpenChange={setFullHistoryOpen} icon="history" wide
        title="Complete Position Audit History — pos-908412"
        description="Chronological broker bridge & operator audit log"
        footer={<StitchButton variant="primary" onClick={() => setFullHistoryOpen(false)}>Close</StitchButton>}
      >
        <StitchTimeline
          items={[
            { dotClass: "bg-primary", title: "Take Profit executed (#88439900)", time: "May 21 15:42:08 UTC", body: "Bridge fill @ 2338.90 · Net +$5,291.70 reconciled." },
            { dotClass: "bg-primary", title: "Drawdown headroom recalculated", time: "May 21 15:42:09 UTC", body: "Risk engine updated equity watermark for MT5-882049." },
            { dotClass: "bg-muted-foreground", title: "Stop Loss modified (2298.10 → 2315.00)", time: "May 21 11:20:44 UTC", body: "Submitted from MT5 iOS client (IP 84.112.91.18)." },
            { dotClass: "bg-muted-foreground", title: "Overnight swap applied", time: "May 21 00:00:01 UTC", body: "Rollover swap -$1.10 posted to ledger." },
            { dotClass: "bg-muted-foreground", title: "Order opened (#88410221)", time: "May 20 09:14:12 UTC", body: "Buy 2.00 XAUUSD @ 2312.40 · Margin required $4,624.80." },
          ]}
        />
      </StitchSheet>

      {/* Wired state screens */}
      <StitchConfirm
        open={deleteOpen} onOpenChange={setDeleteOpen} icon="shield" title="Delete closed position?"
        body="This trade record will be permanently deleted. The position data, P&L, and audit trail will be lost."
        confirmLabel="Delete permanently"
        onConfirm={() => { toast({ title: "Position deleted" }); navigate("closed-positions"); }}
      />
      <StitchConfirm
        open={reopenOpen} onOpenChange={setReopenOpen} icon="undo" title="Reopen pos-908412?"
        body="The position will return to the open-positions list with the original entry price and volume."
        confirmLabel="Reopen"
        destructive={false}
        onConfirm={() => toast({ title: "Position reopened" })}
      >
        <div className="grid grid-cols-2 gap-2">
          <Field label="Reopen at Price"><Input className="stitch-input" defaultValue="2338.90" /></Field>
          <Field label="Reopen Volume"><Input className="stitch-input" defaultValue="2.00" /></Field>
        </div>
        <Field label="Reason (required)"><Textarea className="stitch-input" /></Field>
      </StitchConfirm>
      <StitchConfirm
        open={reverseOpen} onOpenChange={setReverseOpen} icon="swap_vert" title="Open reverse trade?"
        body="An opposite-side position will be opened at the close price of this trade."
        confirmLabel="Open Reverse"
        destructive={false}
        onConfirm={() => toast({ title: "Reverse position opened" })}
      >
        <Field label="Volume"><Input className="stitch-input" defaultValue="2.00" /></Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Use current market price<Switch defaultChecked /></label>
      </StitchConfirm>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* Trading Credentials (view-id: trading-credentials)               */
/* ═══════════════════════════════════════════════════════════════ */

export function TradingCredentialsStitchPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const [selectedId, setSelectedId] = React.useState<string>(() => accounts[0]?.id ?? "");
  const selected = React.useMemo(
    () => accounts.find((a) => a.id === selectedId) ?? accounts[0],
    [accounts, selectedId],
  );

  const [revealOpen, setRevealOpen] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);
  const [investorRevealed, setInvestorRevealed] = React.useState(false);
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [rotatedPasswords, setRotatedPasswords] = React.useState<Record<string, { pw: string; rotatedAt: string }>>({});

  const serverInfo = React.useMemo(() => {
    const platform = selected?.platform ?? "MT5";
    if (platform === "DXTrade") {
      return { platformLabel: "DXTrade", host: "DX-NY4-02.equinix.com:443", ip: "198.51.100.42", dc: "New York Equinix NY4", ping: "11ms" };
    }
    if (platform === "MT4") {
      return { platformLabel: "MetaTrader 4", host: "Terra-LD4-04.equinix.com:443", ip: "185.193.38.14", dc: "London Equinix LD4", ping: "16ms" };
    }
    return { platformLabel: "MetaTrader 5", host: "Terra-LD4-01.equinix.com:443", ip: "185.193.38.10", dc: "London Equinix LD4", ping: "14ms" };
  }, [selected?.platform]);

  const loginId = selected?.login ?? "882049";
  const acctKey = selected?.id ?? "default";
  const currentMasterPw = rotatedPasswords[acctKey]?.pw ?? `Xk9#mQ${loginId.slice(-2)}vL7p`;
  const currentInvestorPw = `Inv#${loginId.slice(-4)}!r9`;

  const handleSelectAccount = (id: string) => {
    setSelectedId(id);
    setRevealed(false);
    setInvestorRevealed(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="key"
        title="Trading Credentials"
        subtitle={
          selected
            ? `Broker login, server routing, and password vault for ${selected.traderName} (#${selected.login}).`
            : "Broker login, server routing, and password vault."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {accounts.length > 0 ? (
              <Select value={selected?.id ?? ""} onValueChange={handleSelectAccount}>
                <SelectTrigger className="h-9 w-[260px] text-xs" aria-label="Select trading account">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      #{a.login} — {a.traderName} ({a.platform})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {selected ? (
              <StitchButton variant="surface" icon="open_in_new" onClick={() => navigate("account-configuration", { id: selected.id })}>
                Account Config
              </StitchButton>
            ) : null}
          </div>
        }
      />

      {/* Security banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/40 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><PortalIconSafe name="lock" /></span>
          <div>
            <p className="font-serif text-sm font-bold text-foreground">Credential Security Notice</p>
            <p className="text-xs text-muted-foreground">Every reveal, copy, and rotation of these credentials is audit-logged with your admin ID, IP, and timestamp.</p>
          </div>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary whitespace-nowrap">SSL / TLS 1.3</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <StitchCard>
          <StitchCardHeader icon="dns" title="Platform Connection Details" right={<StitchPill tone="info">Primary Routing</StitchPill>} />
          <div className="space-y-2">
            {[
              { l: "Platform", v: serverInfo.platformLabel },
              { l: "Trading Server", v: serverInfo.host },
              { l: "Login Account ID", v: loginId },
              { l: "Server IP", v: serverInfo.ip },
            ].map((r) => (
              <div key={r.l} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5">
                <span className="text-xs font-medium text-muted-foreground">{r.l}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-foreground">{r.v}</span>
                  <button
                    type="button"
                    aria-label={`Copy ${r.l}`}
                    className="text-primary hover:text-foreground"
                    onClick={() => {
                      void navigator.clipboard?.writeText(r.v);
                      recordAudit({
                        action: "credentials.copy_field",
                        entity: "account",
                        entityId: selected?.id,
                        module: "trading",
                        summary: `Copied ${r.l} for login #${loginId}.`,
                        severity: "info",
                      });
                      toast({ title: `${r.l} copied`, description: r.v });
                    }}
                  >
                    <PortalIconSafe name="content_copy" />
                  </button>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Server Online</span>
            <span className="text-xs tabular-nums text-muted-foreground">Ping {serverInfo.ping} · {serverInfo.dc} · <StitchPill tone="positive">99.98%</StitchPill></span>
          </div>
          <div className="mt-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Network Hop Distribution</p>
            <div className="flex h-2 w-full overflow-hidden rounded-full">
              <div className="h-full bg-primary" style={{ width: "62%" }} /><div className="h-full bg-amber-600" style={{ width: "24%" }} /><div className="h-full bg-muted-foreground" style={{ width: "14%" }} />
            </div>
            <div className="mt-1 flex justify-between text-[10px] tabular-nums text-muted-foreground"><span>LD4 62%</span><span>NY4 24%</span><span>FRA 14%</span></div>
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader
            icon="key"
            title="Account Access Passwords"
            description="Master grants trading, investor read-only"
            right={
              revealed || investorRevealed ? (
                <StitchPill tone="warning">Revealed — audit logged</StitchPill>
              ) : rotatedPasswords[acctKey] ? (
                <StitchPill tone="positive">Rotated {rotatedPasswords[acctKey].rotatedAt}</StitchPill>
              ) : null
            }
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5">
              <span className="text-xs font-medium text-muted-foreground">Master Password</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-foreground">{revealed ? currentMasterPw : "••••••••••"}</span>
                {revealed ? (
                  <StitchButton variant="surface" className="h-7 px-2" icon="visibility_off" onClick={() => setRevealed(false)}>Hide</StitchButton>
                ) : (
                  <StitchButton variant="surface" className="h-7 px-2" icon="visibility" onClick={() => setRevealOpen(true)}>Reveal</StitchButton>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5">
              <span className="text-xs font-medium text-muted-foreground">Investor Password</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-foreground">{investorRevealed ? currentInvestorPw : "••••••••"}</span>
                <StitchButton
                  variant="surface"
                  className="h-7 px-2"
                  icon={investorRevealed ? "visibility_off" : "visibility"}
                  onClick={() => {
                    if (!investorRevealed) {
                      recordAudit({
                        action: "credentials.reveal_investor",
                        entity: "account",
                        entityId: selected?.id,
                        module: "trading",
                        summary: `Revealed read-only investor password for login #${loginId}.`,
                        severity: "info",
                      });
                      toast({ title: "Investor password revealed", description: "This action has been audit-logged." });
                    }
                    setInvestorRevealed((v) => !v);
                  }}
                >
                  {investorRevealed ? "Hide" : "Reveal"}
                </StitchButton>
              </span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <StitchButton
                variant="surface"
                icon="content_copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(`Login: ${loginId}\nServer: ${serverInfo.host}\nPlatform: ${serverInfo.platformLabel}`);
                  recordAudit({
                    action: "credentials.copy_bundle",
                    entity: "account",
                    entityId: selected?.id,
                    module: "trading",
                    summary: `Copied connection bundle (server + login #${loginId}) without plaintext password.`,
                    severity: "info",
                  });
                  toast({ title: "Connection bundle copied", description: `Server & login #${loginId} copied.` });
                }}
              >
                Copy Connection
              </StitchButton>
              <StitchButton variant="destructive" icon="key" onClick={() => setRotateOpen(true)}>Rotate Password</StitchButton>
            </div>
          </div>
        </StitchCard>
      </div>

      <StitchCard>
        <StitchCardHeader icon="download" title="Download & Launch Trading Platform" description="Official builds and connection guides" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { i: "desktop_windows", t: "Desktop Terminal", d: "Windows / macOS · v5.12", file: `${serverInfo.platformLabel.replace(/\s+/g, "-")}-${loginId}.srv`, body: `Server=${serverInfo.host}\nLogin=${loginId}\n` },
            { i: "language", t: "Web Terminal", d: "Launch in browser — no install", file: `WebTerminal-${loginId}.txt`, body: `Web Terminal URL: https://trade.pfaas.local/?login=${loginId}&server=${serverInfo.host}\n` },
            { i: "menu_book", t: "Setup Guide", d: "Connection walkthrough", file: `${serverInfo.platformLabel.replace(/\s+/g, "-")}-Setup.txt`, body: `1. Open ${serverInfo.platformLabel}\n2. File -> Login to Trade Account\n3. Server: ${serverInfo.host}\n4. Login: ${loginId}\n` },
          ].map((d) => (
            <button key={d.t} type="button" onClick={() => {
              const blob = new Blob([d.body], { type: "text/plain;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = d.file;
              a.click();
              URL.revokeObjectURL(url);
              toast({ title: `${d.t} downloaded`, description: d.file });
            }} className="group flex items-center gap-3 rounded-xl bg-muted/40 p-4 text-start transition-shadow hover:shadow-md">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><PortalIconSafe name={d.i} /></span>
              <span className="min-w-0"><span className="block text-xs font-bold text-foreground group-hover:text-primary">{d.t}</span><span className="block text-[10px] text-muted-foreground">{d.d}</span></span>
            </button>
          ))}
        </div>
      </StitchCard>

      {/* Wired state screens */}
      <StitchConfirm
        open={revealOpen}
        onOpenChange={setRevealOpen}
        icon="lock_open"
        title={`Reveal master password for #${loginId}?`}
        body="The master password will be shown on screen. This reveal is recorded in the audit trail with your admin ID, IP address, and timestamp."
        confirmLabel="Reveal Password"
        destructive={false}
        onConfirm={() => {
          setRevealed(true);
          recordAudit({
            action: "credentials.reveal_master",
            entity: "account",
            entityId: selected?.id,
            module: "trading",
            summary: `Revealed master trading password for login #${loginId}.`,
            severity: "warning",
          });
          toast({ title: "Master password revealed", description: "Audit entry recorded." });
        }}
      />
      <RotateSheet
        open={rotateOpen}
        onOpenChange={setRotateOpen}
        loginId={loginId}
        onRotated={(nextPw, reason, sendNotice) => {
          const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          setRotatedPasswords((prev) => ({ ...prev, [acctKey]: { pw: nextPw, rotatedAt: stamp } }));
          recordAudit({
            action: "credentials.rotate_master",
            entity: "account",
            entityId: selected?.id,
            module: "trading",
            summary: `Rotated master password for #${loginId} (${sendNotice ? "emailed trader" : "silent"}): ${reason}`,
            severity: "warning",
          });
        }}
      />
    </div>
  );
}

function RotateSheet({
  open,
  onOpenChange,
  loginId,
  onRotated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  loginId: string;
  onRotated: (pw: string, reason: string, send: boolean) => void;
}) {
  const [send, setSend] = React.useState(true);
  const [pw, setPw] = React.useState("Rt4$pW8!zQ1n");
  const [reason, setReason] = React.useState("");
  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="key"
      title={`Rotate password — #${loginId}`}
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            disabled={reason.trim().length < 5 || pw.trim().length < 8}
            onClick={() => {
              onRotated(pw.trim(), reason.trim(), send);
              setReason("");
              onOpenChange(false);
              toast({
                title: "Password rotated",
                description: send ? `New master password dispatched for #${loginId}.` : `Rotated silently for #${loginId}.`,
              });
            }}
          >
            Rotate
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="New Password (min 8 chars)">
          <div className="flex gap-2">
            <Input className="stitch-input font-mono" value={pw} onChange={(e) => setPw(e.target.value)} />
            <StitchButton variant="surface" icon="casino" onClick={() => setPw(`Rt${Math.random().toString(36).slice(2, 7)}!${Math.random().toString(36).slice(2, 5)}`)}>Regen</StitchButton>
          </div>
        </Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Send credential notice to trader<Switch checked={send} onCheckedChange={setSend} /></label>
        <Field label="Audit Reason (min 5 chars, required)">
          <Textarea className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Trader requested reset after device change" />
        </Field>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* NEW — Bridge Sync Log (view-id: bridge-sync-log)                 */
/* ═══════════════════════════════════════════════════════════════ */

export function BridgeSyncLogStitchPage() {
  const [detail, setDetail] = React.useState<(typeof LOG)[number] | null>(null);
  const [retryOpen, setRetryOpen] = React.useState(false);
  const [LOG, setLog] = React.useState([
    { id: "sync-8841", at: "May 28 14:25:08", type: "POSITION_SYNC", account: "MT5-882049", status: "completed", latency: "48ms", rows: 312 },
    { id: "sync-8840", at: "May 28 14:02:11", type: "EQUITY_SYNC", account: "MT5-882049", status: "completed", latency: "22ms", rows: 1 },
    { id: "sync-8839", at: "May 28 13:40:02", type: "HISTORY_SYNC", account: "DX-441200", status: "failed", latency: "—", rows: 0 },
    { id: "sync-8838", at: "May 28 13:12:44", type: "BALANCE_SYNC", account: "MT4-771410", status: "completed", latency: "31ms", rows: 4 },
    { id: "sync-8837", at: "May 28 12:59:19", type: "POSITION_SYNC", account: "MT5-882049", status: "partial", latency: "310ms", rows: 141 },
  ]);

  const exportSyncCsv = () => {
    exportToCsv(
      LOG,
      [
        { key: "id", header: "Run ID", value: (r) => r.id },
        { key: "at", header: "Timestamp", value: (r) => r.at },
        { key: "type", header: "Sync Type", value: (r) => r.type },
        { key: "account", header: "Account", value: (r) => r.account },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "latency", header: "Latency", value: (r) => r.latency },
        { key: "rows", header: "Rows", value: (r) => r.rows },
      ],
      "bridge-sync-log.csv",
    );
    toast({ title: "Bridge sync log downloaded", description: `${LOG.length} runs exported.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="sync"
        title="Bridge Sync Log"
        subtitle="Every bridge synchronization run — outcome, latency and row counts."
        actions={<StitchButton variant="surface" icon="download" onClick={exportSyncCsv}>Export CSV</StitchButton>}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Syncs (24h)" value={1842} icon="sync" />
        <StitchKpi label="Completed" value={1811} tone="positive" icon="check_circle" />
        <StitchKpi label="Partial" value={28} tone="warning" icon="rule" />
        <StitchKpi label="Failed" value={3} tone="negative" icon="error" />
      </section>

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(r) => r.id}
          onRowClick={(r) => setDetail(r)}
          rows={LOG}
          columns={[
            { header: "Run", cell: (r) => <StitchMonoChip>{r.id}</StitchMonoChip> },
            { header: "Time", cell: (r) => <span className="font-mono text-[11px] text-muted-foreground">{r.at}</span> },
            { header: "Type", cell: (r) => <StitchPill tone="info">{r.type}</StitchPill> },
            { header: "Account", cell: (r) => <span className="font-mono text-xs">{r.account}</span> },
            { header: "Status", cell: (r) => <StitchStateBadge state={r.status} tone={toneFor(r.status)} meaning={`Bridge sync ${r.status}`} /> },
            { header: "Latency", cell: (r) => r.latency, numeric: true },
            { header: "Rows", cell: (r) => r.rows, numeric: true },
          ]}
          emptyState={<StitchEmpty icon="sync_problem" title="No sync runs" body="Bridge synchronization runs will appear here with latency and outcome." />}
        />
      </StitchCard>

      {/* Detail sheet */}
      <StitchSheet
        open={!!detail} onOpenChange={(o) => !o && setDetail(null)} icon="sync" wide
        title={`Sync ${detail?.id ?? ""}`} description={detail ? `${detail.type} · ${detail.account}` : ""}
        footer={
          detail?.status !== "completed" ? (
            <>
              <StitchButton variant="surface" onClick={() => setDetail(null)}>Close</StitchButton>
              <StitchButton variant="primary" icon="refresh" onClick={() => { setRetryOpen(true); setDetail(null); }}>Retry / Replay</StitchButton>
            </>
          ) : (
            <StitchButton variant="primary" onClick={() => setDetail(null)}>Close</StitchButton>
          )
        }
      >
        {detail ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Run ID" value={detail.id} />
            <StitchDetailRow label="Type" value={detail.type} />
            <StitchDetailRow label="Account" value={detail.account} />
            <StitchDetailRow label="Status" value={<StitchStateBadge state={detail.status} tone={toneFor(detail.status)} />} />
            <StitchDetailRow label="Latency" value={detail.latency} />
            <StitchDetailRow label="Rows Synced" value={detail.rows} />
            <div className="sm:col-span-2">
              <p className="mb-2 mt-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Step timeline</p>
              <StitchStepper steps={[
                { label: "Connect to bridge", time: "0.2s", state: "done", body: "TLS handshake with LD4 gateway." },
                { label: "Fetch deltas", time: "0.8s", state: detail.status === "failed" ? "pending" : "done", body: `${detail.rows} rows requested.` },
                { label: "Apply + reconcile", time: detail.status === "failed" ? "—" : "0.4s", state: detail.status === "failed" ? "pending" : "done", body: detail.status === "partial" ? "Timed out mid-batch — partial application." : "Ledger reconciled with zero drift." },
              ]} />
            </div>
          </div>
        ) : null}
      </StitchSheet>

      {/* Retry progress state */}
      <StitchSheet
        open={retryOpen} onOpenChange={setRetryOpen} icon="refresh" title="Replaying sync…"
        description="Re-dispatching the failed run against the bridge"
        footer={<StitchButton variant="surface" onClick={() => { setLog((prev) => prev.map((r) => (r.id === "sync-8839" ? { ...r, status: "completed", latency: "44ms", rows: 842 } : r))); setRetryOpen(false); toast({ title: "Replay completed", description: "sync-8839 marked completed (842 rows)." }); }}>Done</StitchButton>}
      >
        <StitchTimeline
          items={[
            { dotClass: "bg-primary", title: "Replay dispatched", time: "0:00", body: "Run sync-8839 re-queued with backoff." },
            { dotClass: "bg-primary", title: "Bridge acknowledged", time: "0:02", body: "LD4 gateway accepted the replay." },
            { dotClass: "bg-amber-600", title: "Applying deltas…", time: "running", body: "HISTORY_SYNC 842 rows in progress." },
          ]}
        />
      </StitchSheet>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* NEW — MT4/DXTrade Server Config Catalog (mt4-dxtrade-server-catalog) */
/* ═══════════════════════════════════════════════════════════════ */

export function ServerCatalogStitchPage() {
  const [addOpen, setAddOpen] = React.useState(false);
  const [diagOpen, setDiagOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newPlatform, setNewPlatform] = React.useState("MT4");
  const [newRegion, setNewRegion] = React.useState("Frankfurt");
  const [servers, setServers] = React.useState([
    { name: "Terra-LD4-01", platform: "MT4", region: "London LD4", status: "online", latency: "6ms", accounts: 412 },
    { name: "Terra-NY4-02", platform: "MT4", region: "New York NY4", status: "online", latency: "22ms", accounts: 188 },
    { name: "DX-Cloud-EU", platform: "DXTrade", region: "Frankfurt", status: "degraded", latency: "87ms", accounts: 96 },
    { name: "DX-Cloud-US", platform: "DXTrade", region: "Ashburn", status: "online", latency: "18ms", accounts: 143 },
  ]);

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="dns"
        title="Server Config Catalog"
        subtitle="MT4 / DXTrade server endpoints available for account provisioning."
        actions={<StitchButton variant="primary" icon="add" onClick={() => setAddOpen(true)}>Add Server</StitchButton>}
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(s) => s.name}
          rows={servers}
          columns={[
            { header: "Server", cell: (s) => <span className="font-mono text-xs font-bold text-foreground">{s.name}</span> },
            { header: "Platform", cell: (s) => <StitchPill tone="info">{s.platform}</StitchPill> },
            { header: "Region", cell: (s) => s.region },
            { header: "Status", cell: (s) => <StitchStateBadge state={s.status} tone={toneFor(s.status)} /> },
            { header: "Latency", cell: (s) => s.latency, numeric: true },
            { header: "Accounts", cell: (s) => s.accounts, numeric: true },
            {
              header: "",
              cell: () => <StitchButton variant="surface" className="h-7 px-2" icon="speed" onClick={() => setDiagOpen(true)}>Test</StitchButton>,
            },
          ]}
          emptyState={<StitchEmpty icon="dns" title="No servers configured" body="Add an MT4 or DXTrade server endpoint to enable provisioning on that platform." />}
        />
      </StitchCard>

      <StitchSheet
        open={addOpen} onOpenChange={setAddOpen} icon="add" title="Add server"
        description="Registers a new provisioning endpoint"
        footer={<>
          <StitchButton variant="surface" onClick={() => setAddOpen(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => {
            const name = newName.trim() || `Terra-FRA-0${servers.length + 1}`;
            setServers((prev) => [{ name, platform: newPlatform, region: newRegion || "Frankfurt", status: "online", latency: "14ms", accounts: 0 }, ...prev]);
            setNewName("");
            setAddOpen(false);
            toast({ title: "Server registered", description: `${name} (${newPlatform}) ready for provisioning.` });
          }}>Add Server</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Server Name"><Input className="stitch-input font-mono" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Terra-FRA-03" /></Field>
          <Field label="Platform">
            <Select value={newPlatform} onValueChange={setNewPlatform}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="MT4">MT4</SelectItem>
                <SelectItem value="MT5">MT5</SelectItem>
                <SelectItem value="cTrader">cTrader</SelectItem>
                <SelectItem value="DXTrade">DXTrade</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Region"><Input className="stitch-input" value={newRegion} onChange={(e) => setNewRegion(e.target.value)} placeholder="Frankfurt" /></Field>
          <Field label="Endpoint"><Input className="stitch-input font-mono" placeholder="host:443" /></Field>
          <Field label="Max Accounts"><Input className="stitch-input" type="number" defaultValue={500} /></Field>
        </div>
      </StitchSheet>

      {/* Diagnostics modal */}
      <StitchSheet
        open={diagOpen} onOpenChange={setDiagOpen} icon="speed" title="Connection test"
        description="Diagnostic ping sequence"
        footer={<StitchButton variant="primary" onClick={() => setDiagOpen(false)}>Done</StitchButton>}
      >
        <StitchTimeline
          items={[
            { dotClass: "bg-primary", title: "DNS resolution", time: "4ms", body: "Resolved to 185.193.38.10." },
            { dotClass: "bg-primary", title: "TLS handshake", time: "11ms", body: "TLS 1.3 · X25519 · valid certificate." },
            { dotClass: "bg-primary", title: "Auth probe", time: "9ms", body: "API key accepted, scopes OK." },
            { dotClass: "bg-amber-600", title: "Load probe", time: "in progress", body: "Measuring throughput under 50 concurrent sessions…" },
          ]}
        />
      </StitchSheet>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* NEW — Bulk Account Operations (bulk-account-operations)          */
/* ═══════════════════════════════════════════════════════════════ */

export function BulkAccountOperationsStitchPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const accounts = getTenantAccounts(tid);
  const [step, setStep] = React.useState(0);
  const [op, setOp] = React.useState("block");
  const [reason, setReason] = React.useState("");
  const [schedule, setSchedule] = React.useState("Execute immediately");
  const [notifyTraders, setNotifyTraders] = React.useState(true);
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set(accounts.slice(0, 3).map((a) => a.id)));
  const [executeOpen, setExecuteOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [historyRuns, setHistoryRuns] = React.useState([
    { id: "bulk-441", op: "Rotate passwords", count: 118, by: "Sarah Chen", at: "May 27 09:12", status: "completed" },
    { id: "bulk-440", op: "Force bridge sync", count: 312, by: "System", at: "May 26 02:00", status: "completed" },
    { id: "bulk-439", op: "Block accounts", count: 4, by: "Aiden Lloyd", at: "May 25 16:40", status: "partial" },
  ]);
  const STEPS = ["Select Operation", "Select Accounts", "Configure", "Review & Execute"];

  const OPS = [
    { v: "block", l: "Block accounts", i: "block", d: "Immediately revoke trading access. Reversible." },
    { v: "reset", l: "Reset accounts", i: "restart_alt", d: "Restore initial balance and discard progress. Irreversible." },
    { v: "rotate", l: "Rotate passwords", i: "key", d: "Generate new master passwords and email traders." },
    { v: "sync", l: "Force bridge sync", i: "sync", d: "Re-run a full reconciliation for each account." },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="layers"
        title="Bulk Account Operations"
        subtitle="Apply an operation to many accounts safely, with review and full audit."
        actions={<StitchButton variant="surface" icon="history" onClick={() => setHistoryOpen(true)}>Operation History</StitchButton>}
      />

      {/* Step indicator */}
      <div className="flex items-center gap-2 rounded-xl bg-muted/40 p-4 shadow-sm">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <div className="flex items-center gap-2">
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary bg-card text-primary" : "bg-muted/60 text-muted-foreground")}>{i < step ? <PortalIconSafe name="check" /> : i + 1}</span>
              <span className={cn("hidden text-xs font-semibold sm:block", i === step ? "text-foreground" : "text-muted-foreground")}>{s}</span>
            </div>
            {i < STEPS.length - 1 ? <div className={cn("h-0.5 flex-1", i < step ? "bg-primary" : "bg-muted")} /> : null}
          </React.Fragment>
        ))}
      </div>

      {step === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {OPS.map((o) => (
            <button key={o.v} type="button" onClick={() => setOp(o.v)} className={cn("rounded-xl p-4 text-start transition-shadow", op === o.v ? "bg-primary/50 ring-2 ring-primary" : "bg-card shadow-sm hover:shadow-md")}>
              <span className="flex items-center gap-2.5 text-sm font-bold text-foreground"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><PortalIconSafe name={o.i} /></span>{o.l}</span>
              <p className="mt-1.5 ps-12 text-xs text-muted-foreground">{o.d}</p>
            </button>
          ))}
        </div>
      ) : null}

      {step === 1 ? (
        <StitchCard className="p-0">
          <StitchTable
            keyOf={(a) => a.id}
            rows={accounts}
            columns={[
              { header: "", cell: (a) => <Checkbox checked={selected.has(a.id)} onCheckedChange={() => setSelected((p) => { const n = new Set(p); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })} className="border-border/40" />, className: "w-10" },
              { header: "Login", cell: (a) => <StitchMonoChip>{a.login}</StitchMonoChip> },
              { header: "Trader", cell: (a) => a.traderName },
              { header: "Status", cell: (a) => <StitchStateBadge state={a.status} tone={toneFor(a.status)} /> },
              { header: "Equity", cell: (a) => money(a.equity), numeric: true },
            ]}
          />
          <div className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">{selected.size} accounts selected</div>
        </StitchCard>
      ) : null}

      {step === 2 ? (
        <StitchCard>
          <StitchCardHeader icon="tune" title="Operation options" description={OPS.find((o) => o.v === op)?.d} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Reason (required)"><Textarea className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this bulk operation being run?" /></Field>
            <Field label="Schedule">
              <Select value={schedule} onValueChange={setSchedule}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Execute immediately">Execute immediately</SelectItem>
                  <SelectItem value="Next maintenance window">Next maintenance window</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Notify affected traders<Switch checked={notifyTraders} onCheckedChange={setNotifyTraders} /></label>
          </div>
        </StitchCard>
      ) : null}

      {step === 3 ? (
        <StitchCard>
          <StitchCardHeader icon="fact_check" title="Review & Execute" description="Confirm the operation before it is dispatched" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Operation" value={OPS.find((o) => o.v === op)?.l} />
            <StitchDetailRow label="Accounts" value={`${selected.size} selected`} />
            <StitchDetailRow label="Schedule" value={schedule} />
            <StitchDetailRow label="Notify traders" value={notifyTraders ? "Yes" : "No"} />
          </div>
        </StitchCard>
      ) : null}

      <div className="flex items-center justify-between rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <StitchButton variant="ghost" icon="arrow_back" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</StitchButton>
        {step < 3 ? (
          <StitchButton variant="primary" disabled={step === 1 && selected.size === 0} onClick={() => setStep((s) => Math.min(3, s + 1))}>Next</StitchButton>
        ) : (
          <StitchButton variant="primary" icon="rocket_launch" onClick={() => setExecuteOpen(true)}>Execute Operation</StitchButton>
        )}
      </div>

      {/* Execute confirm (step_4_review_execute_alertdialog_state) */}
      <StitchConfirm
        open={executeOpen} onOpenChange={setExecuteOpen} icon="rocket_launch"
        title={`Execute ${OPS.find((o) => o.v === op)?.l.toLowerCase()} on ${selected.size} accounts?`}
        body="This will be applied immediately to every selected account and recorded as a single audited bulk operation."
        confirmLabel="Execute"
        onConfirm={() => {
          const targetAccounts = accounts.filter((a) => selected.has(a.id));
          if (op === "block") {
            targetAccounts.forEach((a) => blockAccount(a.id, a.login, reason || "Bulk operator block"));
          } else {
            recordAudit({
              action: `Bulk ${OPS.find((o) => o.v === op)?.l ?? op}`,
              entity: "account",
              entityId: `bulk-${targetAccounts.length}`,
              summary: `${targetAccounts.length} accounts processed${reason ? ` — ${reason}` : ""}`,
              severity: "info",
              actor: user.name,
            });
          }
          setHistoryRuns((prev) => [
            {
              id: `bulk-${442 + prev.length}`,
              op: OPS.find((o) => o.v === op)?.l ?? op,
              count: targetAccounts.length,
              by: user.name,
              at: "Just now",
              status: "completed",
            },
            ...prev,
          ]);
          setExecuteOpen(false);
          toast({ title: "Bulk operation executed", description: `${targetAccounts.length} accounts processed and logged.` });
          setStep(0);
          setReason("");
        }}
      />

      {/* History sheet (operation_history_sheet_state) */}
      <StitchSheet
        open={historyOpen} onOpenChange={setHistoryOpen} icon="history" wide
        title="Operation History" description="Past bulk operations and their outcomes"
        footer={<StitchButton variant="primary" onClick={() => setHistoryOpen(false)}>Close</StitchButton>}
      >
        <StitchTable
          keyOf={(r) => r.id}
          rows={historyRuns}
          columns={[
            { header: "Run", cell: (r) => <StitchMonoChip>{r.id}</StitchMonoChip> },
            { header: "Operation", cell: (r) => r.op },
            { header: "Accounts", cell: (r) => r.count, numeric: true },
            { header: "By", cell: (r) => r.by },
            { header: "When", cell: (r) => <span className="text-muted-foreground">{r.at}</span> },
            { header: "Status", cell: (r) => <StitchStateBadge state={r.status} tone={toneFor(r.status)} /> },
          ]}
        />
      </StitchSheet>


    </div>
  );
}
