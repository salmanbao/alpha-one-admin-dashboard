"use client";

/**
 * Account Workspace cluster — Stitch conversion (Batches 2-3)
 *
 * From stitch_screens:
 *  - account_workspace_mt5_882049_elena_althaus
 *  - account_workspace_block_account_risk_quarantine_confirmation_state
 *  - account_workspace_sync_bridge_reconciliation_modal_state
 *  - account_broker_details_* (base + edit mode + bridge connection log)
 *  - account_kyc_statuses_* (base + doc inspection + mark all approved)
 *  - account_related_accounts_* (base + link account + compare)
 *  - account_configuration_* (base + resend credentials + reset confirm)
 *  - account_events_* (base + event detail + subscribe)
 *  - account_version_history_* (base + compare versions + revert confirm)
 */

import * as React from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantTraders,
  getTenantKyc,
  getTenantPositions,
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
  StitchProgress,
  StitchMonoChip,
  StitchEmpty,
  StitchInfoHint,
} from "@/components/stitch/stitch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import {
  extendAccount,
  reenableAccount,
  blockAccount,
  manualFailAccount,
  getAccountState,
  useAccountStateVersion,
} from "@/modules/trading/account-state-store";
import {
  applyAccountIntervention,
  getAccountOverride,
  useAccountInterventionsVersion,
} from "@/lib/account-interventions-store";
import {
  applyKycDecision,
  effectiveKycStatus,
  reinitiateKyc,
  useKycVersion,
} from "@/modules/kyc/kyc-store";
import { AccountInterventionDrawer } from "@/modules/trading/components/account-intervention-drawer";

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
 * finding #7: exact amounts follow the canonical money rules —
 * delegates to the central utility in `@pfaas/platform-core`.
 */
function money(v: number, currency = "USD") {
  return formatCurrencyValue(v, currency);
}
export function toneFor(s: string): "positive" | "negative" | "warning" | "info" | "muted" {
  switch (s) {
    case "active": case "connected": case "approved": return "positive";
    case "breached": case "rejected": case "blocked": return "negative";
    case "pending": case "review": return "warning";
    case "passed": case "info": return "info";
    default: return "muted";
  }
}

const TABS = [
  { id: "configuration", label: "Configuration", icon: "settings" },
  { id: "positions", label: "Open Positions", icon: "candlestick_chart" },
  { id: "closed-trades", label: "Closed Trades", icon: "receipt_long" },
  { id: "events", label: "Events", icon: "history" },
  { id: "versions", label: "Version History", icon: "difference" },
  { id: "broker", label: "Broker Details", icon: "dns" },
  { id: "kyc", label: "KYC Statuses", icon: "verified_user" },
  { id: "related", label: "Related Accounts", icon: "link" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function AccountWorkspaceStitchPage() {
  const { runtime, navigate, router, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const accountId = router.params.id || "";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop Operator";

  useAccountStateVersion();
  useAccountInterventionsVersion();
  useKycVersion();

  const accounts = getTenantAccounts(tid);
  const rawAccount = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? {
    id: accountId || "acct-0",
    tenantId: tid,
    traderId: "t0",
    traderName: "Assigned Trader",
    login: "MT5-100001",
    platform: "MT5" as const,
    type: "challenge" as const,
    phase: "phase-1" as const,
    balance: 50000,
    equity: 50000,
    leverage: "1:100",
    currency,
    status: "active" as const,
    createdAt: new Date().toISOString(),
  };

  const statePatch = getAccountState(rawAccount.id);
  const override = getAccountOverride(rawAccount.id);
  const effectiveStatus = (override.statusOverride ?? statePatch?.status ?? rawAccount.status) as typeof rawAccount.status;
  const effectivePhase = (override.phaseOverride ?? rawAccount.phase) as typeof rawAccount.phase;
  const effectiveBalance =
    (override.resetBalanceToUsd ?? rawAccount.balance) + override.balanceDeltaUsd;
  const effectiveEquity =
    override.resetBalanceToUsd !== undefined
      ? override.resetBalanceToUsd + override.balanceDeltaUsd
      : rawAccount.equity + override.balanceDeltaUsd;
  const effectiveLeverage = override.leverageOverride ? `1:${override.leverageOverride}` : rawAccount.leverage;

  const account = {
    ...rawAccount,
    status: effectiveStatus,
    phase: effectivePhase,
    balance: effectiveBalance,
    equity: effectiveEquity,
    leverage: effectiveLeverage,
  };

  const trader = getTenantTraders(tid).find((t) => t.id === account.traderId);
  const traderEmail = trader?.email ?? `${account.traderId}@trader.local`;
  const positions = getTenantPositions(tid).filter((p) => p.accountId === account.id);

  const [tab, setTab] = React.useState<TabId>("configuration");
  const [noteOpen, setNoteOpen] = React.useState(false);
  const [syncOpen, setSyncOpen] = React.useState(false);
  const [blockOpen, setBlockOpen] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [overrideFailOpen, setOverrideFailOpen] = React.useState(false);
  const [overridePassOpen, setOverridePassOpen] = React.useState(false);
  const [interveneOpen, setInterveneOpen] = React.useState(false);

  const pnl = account.equity - account.balance;

  return (
    <div className="flex flex-col gap-6">
      <button className="inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-muted/60" onClick={() => navigate("trading-accounts")}>
        <PortalIconSafe name="arrow_back" /> Back to Accounts
      </button>

      <StitchPageHeader
        icon="account_balance_wallet"
        title={`Account ${account.login}`}
        subtitle={`${account.platform} · ${trader?.name ?? "Trader"} · ${account.type}`}
        actions={
          <>
            <StitchButton variant="primary" icon="tune" onClick={() => setInterveneOpen(true)}>Intervene</StitchButton>
            <StitchButton variant="surface" icon="open_in_new" onClick={() => navigate("trader-detail", { id: account.traderId })}>View Trader</StitchButton>
            <StitchButton variant="surface" icon="sticky_note_2" onClick={() => setNoteOpen(true)}>Add Note</StitchButton>
            <StitchButton variant="surface" icon="sync" onClick={() => setSyncOpen(true)}>Sync Account</StitchButton>
            {/* PRD §4.18 /accounts/:id/extend + /enable */}
            <StitchButton variant="surface" icon="schedule" onClick={() => { extendAccount(account.id, account.login); toast({ title: "Time limit extended (Demo)", description: `${account.login} deadline pushed +7 days (POST /accounts/:id/extend).` }); }}>Extend Time</StitchButton>
            <StitchButton variant="surface" icon="toggle_on" onClick={() => { reenableAccount(account.id, account.login); toast({ title: "Account re-enabled (Demo)", description: `${account.login} trading access restored (POST /accounts/:id/enable).` }); }}>Re-enable</StitchButton>
            <StitchButton variant="destructive" icon="block" onClick={() => setBlockOpen(true)}>Block</StitchButton>
          </>
        }
      />

      {/* KPI strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StitchKpi label="Balance" value={money(account.balance, currency)} icon="account_balance" hint="Initial + realized" />
        <StitchKpi
          label="Equity" value={money(account.equity, currency)}
          delta={`${pnl >= 0 ? "+" : ""}${((pnl / Math.max(1, account.balance)) * 100).toFixed(1)}%`}
          icon="show_chart" hint={pnl >= 0 ? "P&L direction positive" : "P&L direction negative"}
        />
        <StitchKpi label="Status" value={account.status} icon="toggler" tone={account.status === "active" ? "positive" : "default"} hint="Live from bridge" />
        <StitchKpi label="Phase" value={account.phase} icon="alt_route" hint="Provisioned objective set" />
      </section>

      {/* Status badge row */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 px-4 py-2.5 shadow-sm">
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Account ID</span>
        <StitchMonoChip>{account.id}</StitchMonoChip>
        <StitchStateBadge state={account.status} tone={toneFor(account.status)} meaning="Live account state" />
        <StitchPill tone="muted">{account.platform}</StitchPill>
        <StitchPill tone="info">{account.type}</StitchPill>
        <StitchPill tone="muted">{account.phase}</StitchPill>
        {override.closeOnlyOverride ? <StitchPill tone="warning">Close-Only</StitchPill> : null}
        {override.serverGroupOverride ? <StitchPill tone="muted">{override.serverGroupOverride}</StitchPill> : null}
        {override.extendedDays > 0 ? <StitchPill tone="positive">+{override.extendedDays}d extended</StitchPill> : null}
      </div>

      {/* Tabs */}
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-muted/40 p-1 shadow-sm">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={cn("no-scrollbar shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-colors", tab === t.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
            {t.label}
            {t.id === "positions" && positions.length > 0 ? ` (${positions.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "configuration" ? (
        <ConfigurationTab
          account={account}
          traderEmail={traderEmail}
          initialBalance={rawAccount.balance}
          extendedDays={override.extendedDays}
          onSync={() => setSyncOpen(true)}
          onBlock={() => setBlockOpen(true)}
          onReset={() => setResetOpen(true)}
          onOverridePass={() => setOverridePassOpen(true)}
          onOverrideFail={() => setOverrideFailOpen(true)}
        />
      ) : null}
      {tab === "positions" ? <OpenPositionsTab account={account} positions={positions} currency={currency} navigate={navigate} /> : null}
      {tab === "closed-trades" ? <ClosedTradesTab account={account} positions={positions} currency={currency} /> : null}
      {tab === "events" ? <EventsTab account={account} /> : null}
      {tab === "versions" ? <VersionHistoryTab account={account} /> : null}
      {tab === "broker" ? <BrokerDetailsTab account={account} serverGroup={override.serverGroupOverride ?? "prop-firm-core"} onSync={() => setSyncOpen(true)} /> : null}
      {tab === "kyc" ? <KycTab account={account} tenantId={tid} /> : null}
      {tab === "related" ? <RelatedAccountsTab account={account} traderEmail={traderEmail} accounts={accounts} /> : null}

      {/* Shared sheets */}
      <AddNoteSheet open={noteOpen} onOpenChange={setNoteOpen} accountId={account.id} login={account.login} />
      <SyncSheet open={syncOpen} onOpenChange={setSyncOpen} />
      <StitchConfirm
        open={blockOpen} onOpenChange={setBlockOpen} icon="block"
        title={`Block ${account.login}?`}
        body="The account will be immediately blocked and the trader will lose all trading access. This action is logged in the audit trail."
        confirmLabel="Block account"
        onConfirm={() => { blockAccount(account.id, account.login); toast({ title: "Account blocked", description: account.login }); }}
      />
      <ResetAccountConfirm
        open={resetOpen}
        onOpenChange={setResetOpen}
        accountId={account.id}
        login={account.login}
        initialBalance={rawAccount.balance}
        currentPhase={account.phase}
        actor={actor}
      />
      <StitchConfirm
        open={overridePassOpen} onOpenChange={setOverridePassOpen} icon="task_alt"
        title={`Mark ${account.login} as passed?`}
        body="A manual override promotes this evaluation account to passed immediately. The trader is notified and the decision is written to the audit trail with your reason."
        confirmLabel="Record manual pass"
        destructive={false}
        requireReason
        onConfirm={(reason) => {
          applyAccountIntervention({
            accountId: account.id,
            login: account.login,
            currentPhase: account.phase.toLowerCase().includes("1") ? "Phase 1" : account.phase.toLowerCase().includes("2") ? "Phase 2" : "Funded",
            type: "manual_pass",
            reason: reason ?? "Manual pass override",
            actor,
          });
          recordAudit({ action: "Override Pass", entity: "account", entityId: account.id, summary: `${account.login} manually passed — ${reason}`, severity: "info" });
          toast({ title: "Manual pass recorded", description: `${account.login} promoted (${reason}).` });
        }}
      />
      <StitchConfirm
        open={overrideFailOpen} onOpenChange={setOverrideFailOpen} icon="gpp_bad"
        title={`Force-fail ${account.login}?`}
        body="A manual fail immediately breaches this account and halts trading. Provide a mandatory risk or compliance justification for the audit trail."
        confirmLabel="Record manual fail"
        destructive
        requireReason
        onConfirm={(reason) => {
          const r = reason?.trim() || "Manual risk override fail";
          manualFailAccount(account.id, account.login, r);
          applyAccountIntervention({
            accountId: account.id,
            login: account.login,
            currentPhase: account.phase.toLowerCase().includes("1") ? "Phase 1" : account.phase.toLowerCase().includes("2") ? "Phase 2" : "Funded",
            type: "manual_fail",
            reason: r,
            actor,
          });
          toast({ title: "Manual fail recorded", description: `${account.login} marked failed (${r}).` });
        }}
      />
      {override.statusOverride || statePatch?.status ? (
        <div className="rounded-xl border border-primary/30 bg-primary/30 px-4 py-2 text-xs font-semibold text-primary">
          Active session override: status is <span className="font-mono uppercase">{account.status}</span>
          {statePatch?.failedReason ? ` · ${statePatch.failedReason}` : ""}
        </div>
      ) : null}
      <AccountInterventionDrawer
        account={account}
        open={interveneOpen}
        onOpenChange={setInterveneOpen}
      />
    </div>
  );
}

/* ═══════════════ Configuration tab (account_configuration) ═══════════════ */

function ConfigurationTab({ account, traderEmail, initialBalance, extendedDays, onSync, onBlock, onReset, onOverridePass, onOverrideFail }: {
  account: ReturnType<typeof getTenantAccounts>[number];
  traderEmail: string;
  initialBalance: number;
  extendedDays: number;
  onSync: () => void;
  onBlock: () => void;
  onReset: () => void;
  onOverridePass: () => void;
  onOverrideFail: () => void;
}) {
  const currency = account.currency;
  const [resendOpen, setResendOpen] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState<string | null>(null);
  const [profitSplit, setProfitSplit] = React.useState(20);
  const [payoutFreq, setPayoutFreq] = React.useState("Weekly");
  // Positive profit means 0% drawdown — never use Math.abs() on profit!
  const maxDrawdownLimitPct = 10;
  const dailyDrawdownLimitPct = 5;
  const profitTargetLimitPct = 10;
  const rawDrawdownPct =
    account.equity >= initialBalance
      ? 0
      : ((initialBalance - account.equity) / Math.max(1, initialBalance)) * 100;
  const drawdownUsagePct = Math.min(100, (rawDrawdownPct / maxDrawdownLimitPct) * 100);
  const netProfitUsd = Math.max(0, account.equity - initialBalance);
  const profitTargetUsd = initialBalance * (profitTargetLimitPct / 100);
  const profitProgressPct = Math.min(100, (netProfitUsd / Math.max(1, profitTargetUsd)) * 100);
  const totalDaysLimit = 30 + extendedDays;
  const daysElapsed = account.createdAt
    ? Math.max(1, Math.min(totalDaysLimit, Math.floor((Date.now() - new Date(account.createdAt).getTime()) / (24 * 60 * 60 * 1000))))
    : 12;
  const daysUsedPct = Math.min(100, (daysElapsed / Math.max(1, totalDaysLimit)) * 100);
  const loginDigits = account.login.replace(/^\D+-?/, "") || account.login;

  const persistConfig = (continueEditing: boolean) => {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setSavedAt(stamp);
    recordAudit({
      action: "Updated account configuration",
      entity: "account",
      entityId: account.id,
      summary: `${account.login} split=${profitSplit}% freq=${payoutFreq}`,
      severity: "info",
    });
    toast({
      title: continueEditing ? "Saved — continuing configuration" : "Account configuration saved",
      description: `Synced split (${profitSplit}%) & schedule (${payoutFreq}) at ${stamp}.`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Health strip */}
      <StitchCard>
        <StitchCardHeader icon="health_and_safety" title="Account Health" description="Objective consumption at a glance" />
        <div className="grid gap-5 sm:grid-cols-3">
          <Meter
            label="Max Drawdown Used"
            used={drawdownUsagePct}
            detail={`${rawDrawdownPct.toFixed(1)}% of ${maxDrawdownLimitPct}% limit (${money(Math.max(0, initialBalance - account.equity), currency)})`}
            mode="limit"
          />
          <Meter
            label="Profit Target"
            used={profitProgressPct}
            detail={`${money(netProfitUsd, currency)} of ${money(profitTargetUsd, currency)} (${profitTargetLimitPct}%)`}
            mode="target"
          />
          <Meter
            label="Trading Window"
            used={daysUsedPct}
            detail={`${daysElapsed} of ${totalDaysLimit} days elapsed`}
            mode="limit"
          />
        </div>
      </StitchCard>

      <StitchCard>
        <StitchCardHeader icon="settings" title="Account Configuration" description="Provisioning, payout policy and ordering" right={<StitchPill tone="muted">{account.platform}</StitchPill>} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="User Email"><Input className="stitch-input" value={traderEmail} readOnly /></Field>
          <Field label="Phase"><Input className="stitch-input" value={account.phase} readOnly /></Field>
          <Field label="Start Date"><Input className="stitch-input" type="datetime-local" defaultValue={(account.createdAt || "2026-05-01T08:00").slice(0, 16)} /></Field>
          <Field label="End Date"><Input className="stitch-input" type="datetime-local" /><span className="text-[10px] text-muted-foreground">Leave empty for no limit</span></Field>
          <Field label="Profit Split %"><Input className="stitch-input" type="number" value={profitSplit} onChange={(e) => setProfitSplit(Number(e.target.value) || 0)} /><span className="text-[10px] text-muted-foreground">Trader keeps {Math.max(0, 100 - profitSplit)}%, firm {profitSplit}%</span></Field>
          <Field label="Payout Frequency">
            <select value={payoutFreq} onChange={(e) => setPayoutFreq(e.target.value)} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary">
              <option>Weekly</option><option>Bi-Weekly</option><option>Monthly</option><option>Quarterly</option>
            </select>
          </Field>
          <Field label="First Withdrawal Delay"><Input className="stitch-input" defaultValue="14 days" /></Field>
          <Field label="Next Withdrawal Date"><Input className="stitch-input" type="datetime-local" /></Field>
          <Field label="Account Label">
            <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary">
              <option>Paid</option><option>Giveaway</option><option>Third Party</option><option>Standard</option>
            </select>
          </Field>
        </div>
      </StitchCard>

      <StitchCard>
        <StitchCardHeader icon="savings" title="Balance & Drawdown Metrics" description="Read-only ledger state synced from bridge" />
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <StitchDetailRow label="Initial Balance" value={money(initialBalance, currency)} />
          <StitchDetailRow label="Live Balance" value={money(account.balance, currency)} />
          <StitchDetailRow label="Live Equity" value={money(account.equity, currency)} />
          <StitchDetailRow label="P&L" value={<span className={account.equity >= account.balance ? "text-primary" : "text-destructive"}>{money(account.equity - account.balance, currency)}</span>} />
          <StitchDetailRow label="Daily Starting Balance" value={money(account.balance, currency)} />
          <StitchDetailRow label="Daily Drawdown Limit" value={`${money(initialBalance * (dailyDrawdownLimitPct / 100), currency)} · ${dailyDrawdownLimitPct}%`} />
          <StitchDetailRow label="Profit Target Amount" value={`${money(profitTargetUsd, currency)} · ${profitTargetLimitPct}%`} />
          <StitchDetailRow label="Global Drawdown Limit" value={`${money(initialBalance * (maxDrawdownLimitPct / 100), currency)} · ${maxDrawdownLimitPct}%`} />
          <StitchDetailRow label="Daily Drawdown Expiry" value="23:00 UTC" />
          <StitchDetailRow label="Drawdown Locked" value={<Switch defaultChecked aria-label="Drawdown locked" />} />
        </div>
      </StitchCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <StitchCard>
          <StitchCardHeader icon="dns" title="Broker Details" description="Bridge and matching configuration" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Login"><Input className="stitch-input font-mono" value={account.login} readOnly /></Field>
            <Field label="Broker Type">
              <select defaultValue={account.platform} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary">
                <option value="MT5">MetaTrader 5</option>
                <option value="MT4">MetaTrader 4</option>
                <option value="cTrader">cTrader</option>
                <option value="TradeLocker">TradeLocker</option>
                <option value="DXTrade">DXTrade</option>
                <option value="MatchTrader">Match-Trader</option>
                <option value="Rithmic">Rithmic (Futures)</option>
                <option value="Tradovate">Tradovate (Futures)</option>
                <option value="CQG">CQG (Futures)</option>
                <option value="DAS Trader">DAS Trader (Equities)</option>
                <option value="Sterling Trader">Sterling Trader (Options)</option>
                <option value="Bybit Institutional">Bybit Institutional (Crypto)</option>
              </select>
            </Field>
            <Field label="Platform Login ID"><Input className="stitch-input font-mono" defaultValue={loginDigits} /></Field>
            <Field label="Secondary Bridge Account"><Input className="stitch-input font-mono" placeholder="—" /></Field>
          </div>
          <div className="mt-4 flex gap-2">
            <StitchButton variant="surface" icon="sync" onClick={onSync}>Sync Account</StitchButton>
            <StitchButton variant="surface" icon="forward_to_inbox" onClick={() => setResendOpen(true)}>Resend Credentials</StitchButton>
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="toggles" title="Account Status Details" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status Reason">
              <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary">
                <option>None</option><option>Manual Review</option><option>Policy Violation</option><option>Risk Concern</option><option>Documentation Issue</option><option>Payment Failed</option>
              </select>
            </Field>
            <Field label="Status Finalised At"><Input className="stitch-input" type="datetime-local" /></Field>
            <Field label="Custom Status Reason"><Textarea className="stitch-input" placeholder="Free-text context for the status" /></Field>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Copy Trading Detected
              <Switch defaultChecked={false} />
            </label>
            <Field label="Failed Review Reason"><Textarea className="stitch-input" /></Field>
          </div>
        </StitchCard>
      </div>

      <StitchCard>
        <StitchCardHeader icon="tune" title="Extra Settings" description="Visibility and behavioral flags for this account" />
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { k: "HIDE_ACCOUNT", d: "Hide this account from public dashboards", on: false },
            { k: "PUBLIC_TRACK_RECORD", d: "Include in public track record", on: true },
            { k: "PUBLIC_BALANCE", d: "Show balance publicly", on: false },
            { k: "PUBLIC_TRADE_HISTORY", d: "Show trade history publicly", on: false },
            { k: "PUBLIC_LOTS", d: "Show traded lots publicly", on: false },
          ].map((f) => (
            <label key={f.k} className="flex items-start gap-3 rounded-lg bg-muted/40 px-3 py-2.5">
              <Checkbox defaultChecked={f.on} className="mt-0.5 border-border/40" />
              <span className="min-w-0">
                <span className="block font-mono text-xs font-semibold text-foreground">{f.k}</span>
                <span className="block text-[10px] text-muted-foreground">{f.d}</span>
              </span>
            </label>
          ))}
        </div>
      </StitchCard>

      {/* Footer action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <StitchButton variant="primary" icon="save" onClick={() => persistConfig(false)}>Save Changes</StitchButton>
          <StitchButton variant="surface" icon="save" onClick={() => persistConfig(true)}>Save and Continue</StitchButton>
          {savedAt ? <span className="text-[11px] font-semibold text-primary">Saved at {savedAt}</span> : null}
        </div>
        <div className="flex gap-2">
          <StitchButton variant="primary" icon="task_alt" onClick={onOverridePass}>Override Pass</StitchButton>
          <StitchButton variant="destructive" icon="gpp_bad" onClick={onOverrideFail}>Override Fail</StitchButton>
          <StitchButton variant="destructive" icon="block" onClick={onBlock}>Block Account</StitchButton>
          <StitchButton variant="outline" icon="restart_alt" onClick={onReset}>Reset Account</StitchButton>
        </div>
      </div>

      <ResendCredentialsSheet open={resendOpen} onOpenChange={setResendOpen} traderEmail={traderEmail} />
    </div>
  );
}

function Meter({
  label,
  used,
  detail,
  mode = "limit",
}: {
  label: string;
  used: number;
  detail: string;
  mode?: "limit" | "target";
}) {
  const clamped = Math.max(0, Math.min(100, used));
  const resolvedTone: "positive" | "warning" | "negative" =
    mode === "target"
      ? clamped >= 80
        ? "positive"
        : clamped >= 40
          ? "positive"
          : "warning"
      : clamped >= 80
        ? "negative"
        : clamped >= 60
          ? "warning"
          : "positive";
  const textToneClass =
    resolvedTone === "negative"
      ? "text-destructive"
      : resolvedTone === "warning"
        ? "text-amber-700"
        : "text-primary";

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-bold text-foreground">{label}</span>
        <span className={cn("text-xs font-bold tabular-nums", textToneClass)}>{Math.round(clamped)}%</span>
      </div>
      <StitchProgress value={clamped} tone={resolvedTone} />
      <p className="mt-1 text-[10px] text-muted-foreground">{detail}</p>
    </div>
  );
}

/* ═══════════════ Open Positions & Closed Trades tabs ═══════════════ */

function OpenPositionsTab({
  account,
  positions,
  currency,
  navigate,
}: {
  account: ReturnType<typeof getTenantAccounts>[number];
  positions: ReturnType<typeof getTenantPositions>;
  currency: string;
  navigate: (view: string, params?: Record<string, string>) => void;
}) {
  const floatingPnl = positions.reduce((s, p) => s + p.pnl, 0);
  const totalLots = positions.reduce((s, p) => s + p.volume, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Open Positions" value={positions.length} icon="candlestick_chart" />
        <StitchKpi label="Gross Lots" value={`${totalLots.toFixed(2)} L`} icon="stacked_bar_chart" />
        <StitchKpi
          label="Floating P&L"
          value={money(floatingPnl, currency)}
          tone={floatingPnl >= 0 ? "positive" : "negative"}
          icon="trending_up"
        />
        <StitchKpi label="Leverage" value={account.leverage} icon="speed" />
      </div>

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(p) => p.id}
          onRowClick={(p) => navigate("position-detail-live", { id: p.id })}
          rows={positions}
          columns={[
            { header: "Position ID", cell: (p) => <span className="font-mono text-xs font-semibold text-foreground">{p.id}</span> },
            { header: "Symbol", cell: (p) => <span className="font-mono text-xs font-bold text-foreground">{p.symbol}</span> },
            { header: "Side", cell: (p) => <StitchPill tone={p.side === "buy" ? "positive" : "negative"}>{p.side.toUpperCase()}</StitchPill> },
            { header: "Volume", cell: (p) => `${p.volume.toFixed(2)} L`, numeric: true },
            { header: "Entry", cell: (p) => p.entryPrice, numeric: true },
            { header: "Mark", cell: (p) => p.currentPrice, numeric: true },
            { header: "Swap", cell: (p) => money(p.swap, currency), numeric: true },
            {
              header: "Unrealized P&L",
              cell: (p) => (
                <span className={cn("font-mono text-xs font-bold", p.pnl >= 0 ? "text-primary" : "text-destructive")}>
                  {p.pnl >= 0 ? "+" : ""}{money(p.pnl, currency)}
                </span>
              ),
              numeric: true,
            },
          ]}
          emptyState={<StitchEmpty icon="check_circle" title="Flat book" body={`Account ${account.login} has no open positions right now.`} />}
        />
      </StitchCard>
    </div>
  );
}

function ClosedTradesTab({
  account,
  positions,
  currency,
}: {
  account: ReturnType<typeof getTenantAccounts>[number];
  positions: ReturnType<typeof getTenantPositions>;
  currency: string;
}) {
  const closedTrades = React.useMemo(() => {
    const symbols = positions.length > 0 ? positions.map((p) => p.symbol) : ["EURUSD", "XAUUSD", "NAS100", "GBPUSD"];
    const baseNet = account.equity - account.balance;
    const weights = [0.42, -0.18, 0.51, 0.25];
    const seedNum = account.id.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
    return weights.map((w, idx) => {
      const sym = symbols[idx % symbols.length];
      const pnl = Number(((baseNet || 1240) * w).toFixed(2));
      const lots = Number((0.5 + ((seedNum + idx) % 4) * 0.5).toFixed(2));
      const closeTime = new Date(Date.now() - (idx + 1) * 18 * 60 * 60 * 1000);
      return {
        id: `TRD-${account.login.slice(-4)}-${100 + idx}`,
        symbol: sym,
        side: (seedNum + idx) % 2 === 0 ? ("buy" as const) : ("sell" as const),
        lots,
        commission: Number((-lots * 7).toFixed(2)),
        pnl,
        closedAt: closeTime.toISOString().replace("T", " ").slice(0, 16) + " UTC",
      };
    });
  }, [account.id, account.login, account.balance, account.equity, positions]);

  const realizedPnl = closedTrades.reduce((s, t) => s + t.pnl, 0);
  const winners = closedTrades.filter((t) => t.pnl > 0).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Closed Trades" value={closedTrades.length} icon="receipt_long" />
        <StitchKpi
          label="Realized P&L"
          value={money(realizedPnl, currency)}
          tone={realizedPnl >= 0 ? "positive" : "negative"}
          icon="payments"
        />
        <StitchKpi
          label="Win Rate"
          value={`${Math.round((winners / Math.max(1, closedTrades.length)) * 100)}%`}
          icon="percent"
        />
        <StitchKpi
          label="Commissions"
          value={money(closedTrades.reduce((s, t) => s + t.commission, 0), currency)}
          icon="receipt"
        />
      </div>

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(t) => t.id}
          rows={closedTrades}
          columns={[
            { header: "Deal ID", cell: (t) => <span className="font-mono text-xs font-semibold text-foreground">{t.id}</span> },
            { header: "Symbol", cell: (t) => <span className="font-mono text-xs font-bold text-foreground">{t.symbol}</span> },
            { header: "Side", cell: (t) => <StitchPill tone={t.side === "buy" ? "positive" : "negative"}>{t.side.toUpperCase()}</StitchPill> },
            { header: "Lots", cell: (t) => `${t.lots.toFixed(2)} L`, numeric: true },
            { header: "Commission", cell: (t) => money(t.commission, currency), numeric: true },
            {
              header: "Realized P&L",
              cell: (t) => (
                <span className={cn("font-mono text-xs font-bold", t.pnl >= 0 ? "text-primary" : "text-destructive")}>
                  {t.pnl >= 0 ? "+" : ""}{money(t.pnl, currency)}
                </span>
              ),
              numeric: true,
            },
            { header: "Closed At", cell: (t) => <span className="font-mono text-[11px] text-muted-foreground">{t.closedAt}</span> },
          ]}
          emptyState={<StitchEmpty icon="history" title="No closed deals" body="Settled trades for this account will appear here." />}
        />
      </StitchCard>
    </div>
  );
}

/* ═══════════════ Events tab (account_events) ═══════════════ */

const MOCK_EVENTS = [
  { id: "evt-1", type: "Status Changed", desc: "Account status changed to active", actor: "Sarah Chen", role: "Admin", at: "2025-05-28 14:32 UTC" },
  { id: "evt-2", type: "Phase Upgraded", desc: "Phase 1 → Phase 2 transition recorded", actor: "System", role: "Engine", at: "2025-05-27 09:40 UTC" },
  { id: "evt-3", type: "Drawdown Alert", desc: "Daily drawdown reached 80% of limit", actor: "Risk Engine", role: "Engine", at: "2025-05-27 11:12 UTC" },
  { id: "evt-4", type: "Payout Event", desc: "Payout PO-… settled & cleared", actor: "Treasury Engine", role: "Engine", at: "2025-05-26 14:25 UTC" },
  { id: "evt-5", type: "Status Changed", desc: "Bridge reconnected after failover", actor: "Aiden Lloyd", role: "Admin", at: "2025-05-25 20:02 UTC" },
];

function EventsTab({ account }: { account: ReturnType<typeof getTenantAccounts>[number] }) {
  const [query, setQuery] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [detail, setDetail] = React.useState<(typeof MOCK_EVENTS)[number] | null>(null);
  const [subscribeOpen, setSubscribeOpen] = React.useState(false);
  const [subscribedChannels, setSubscribedChannels] = React.useState<string[]>(["Email"]);
  const [subCadence, setSubCadence] = React.useState("Real-time");

  const filtered = MOCK_EVENTS.filter(
    (e) => (typeFilter === "all" || e.type === typeFilter) && (!query || `${e.type} ${e.desc}`.toLowerCase().includes(query.toLowerCase())),
  );

  const exportEventsCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Event ID", value: (e) => e.id },
        { key: "type", header: "Type", value: (e) => e.type },
        { key: "desc", header: "Description", value: (e) => e.desc },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "role", header: "Role", value: (e) => e.role },
        { key: "at", header: "Timestamp", value: (e) => e.at },
      ],
      `${account.login}-events.csv`,
    );
    toast({ title: "Events CSV downloaded", description: `${filtered.length} rows exported.` });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StitchKpi label="Total Events" value={MOCK_EVENTS.length} icon="list_alt" />
        <StitchKpi label="Status Changes" value={2} icon="toggler" tone="warning" />
        <StitchKpi label="Phase Transitions" value={1} icon="alt_route" tone="positive" />
        <StitchKpi label="Payout Events" value={1} icon="payments" tone="positive" />
        <StitchKpi label="Breach Events" value={0} icon="gpp_maybe" tone="positive" />
      </div>

      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events…" className="h-8 w-44 rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-primary" />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-8 rounded-lg bg-card px-2.5 text-xs font-medium text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary">
            <option value="all">All types</option>
            {Array.from(new Set(MOCK_EVENTS.map((e) => e.type))).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          {typeFilter !== "all" || query ? (
            <StitchButton variant="ghost" icon="restart_alt" onClick={() => { setTypeFilter("all"); setQuery(""); }}>Clear</StitchButton>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StitchPill tone="info">{subscribedChannels.join(", ")} · {subCadence}</StitchPill>
          <StitchButton variant="surface" icon="notifications_add" onClick={() => setSubscribeOpen(true)}>Subscribe</StitchButton>
          <StitchButton variant="surface" icon="download" onClick={exportEventsCsv}>Export CSV</StitchButton>
        </div>
      </div>

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(e) => e.id}
          onRowClick={(e) => setDetail(e)}
          rows={filtered}
          columns={[
            { header: "Event Type", cell: (e) => <StitchPill tone={e.type.startsWith("Breach") ? "negative" : e.type.startsWith("Payout") ? "positive" : e.type.startsWith("Status") ? "warning" : "info"}>{e.type}</StitchPill> },
            { header: "Description", cell: (e) => <span className="text-foreground">{e.desc}</span> },
            { header: "Actor", cell: (e) => <span className="flex items-center gap-1.5"><span className="font-semibold text-foreground">{e.actor}</span><StitchPill tone="muted">{e.role}</StitchPill></span> },
            { header: "Created", cell: (e) => <span className="font-mono text-[11px] text-muted-foreground">{e.at}</span> },
          ]}
          emptyState={<StitchEmpty icon="contactless_off" title="No events match" body="Adjust filters to see lifecycle events for this account." />}
        />
      </StitchCard>

      {/* Event detail sheet */}
      <StitchSheet
        open={!!detail} onOpenChange={(o) => !o && setDetail(null)} icon="touch_app"
        title={detail?.type ?? ""} description="Immutable event payload"
        footer={
          <>
            <StitchButton
              variant="surface"
              icon="content_copy"
              onClick={() => {
                if (detail) {
                  void navigator.clipboard?.writeText(JSON.stringify({ account: account.login, ...detail }, null, 2));
                }
                toast({ title: "Event JSON copied", description: `${detail?.id} copied to clipboard.` });
              }}
            >
              Copy Event JSON
            </StitchButton>
            <StitchButton variant="primary" onClick={() => setDetail(null)}>Close</StitchButton>
          </>
        }
      >
        {detail ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Event ID" value={detail.id} />
            <StitchDetailRow label="Type" value={detail.type} />
            <StitchDetailRow label="Actor" value={detail.actor} />
            <StitchDetailRow label="Actor Role" value={detail.role} />
            <StitchDetailRow label="Created" value={detail.at} />
            <StitchDetailRow label="IP Address" value="194.22.81.4" />
            <StitchDetailRow label="Before State" value="pending" />
            <StitchDetailRow label="After State" value="active" />
          </div>
        ) : null}
      </StitchSheet>

      {/* Subscribe sheet */}
      <StitchSheet
        open={subscribeOpen} onOpenChange={setSubscribeOpen} icon="notifications_add"
        title="Subscribe to events" description="Choose channels, event types and cadence"
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setSubscribeOpen(false)}>Cancel</StitchButton>
            <StitchButton variant="primary" onClick={() => { setSubscribeOpen(false); toast({ title: "Subscription saved", description: `${subscribedChannels.join(", ")} · ${subCadence}` }); }}>Save Subscription</StitchButton>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Notification Channels">
            <div className="space-y-1.5">
              {["Email", "Slack", "Webhook"].map((c) => (
                <label key={c} className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2 text-xs font-medium text-foreground">
                  <Checkbox
                    checked={subscribedChannels.includes(c)}
                    onCheckedChange={(v) => setSubscribedChannels((prev) => v ? [...prev, c] : prev.filter((x) => x !== c))}
                    className="border-border/40"
                  />
                  {c}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Event Types">
            <div className="space-y-1.5">
              {["Status Changed", "Phase Upgraded", "Breach Detected", "Drawdown Alert", "Payout Events"].map((c) => (
                <label key={c} className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2 text-xs font-medium text-foreground">
                  <Checkbox defaultChecked className="border-border/40" /> {c}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Cadence">
            <div className="flex gap-2">
              {["Real-time", "Daily digest", "Weekly digest"].map((c) => (
                <button key={c} type="button" onClick={() => setSubCadence(c)} className={cn("flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium", subCadence === c ? "bg-primary text-primary-foreground" : "bg-muted/40 text-foreground")}>
                  {c}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ Version history tab (account_version_history) ═══════════════ */

function VersionHistoryTab({ account }: { account: ReturnType<typeof getTenantAccounts>[number] }) {
  const objectLabel = `${account.traderName} · ${account.login}`;
  const [versions, setVersions] = React.useState(() => [
    { id: "v-1042", obj: objectLabel, at: "2026-05-28 14:02 UTC", comment: "Profit Split updated", by: "Sarah Chen", role: "Admin", reason: "Updated challenge payout policy", diff: "Profit Split: 15% → 20%" },
    { id: "v-1041", obj: objectLabel, at: "2026-05-26 10:20 UTC", comment: "Payout Frequency changed", by: "Aiden Lloyd", role: "Admin", reason: "Finance ops request", diff: "Payout Frequency: Monthly → Weekly" },
    { id: "v-1040", obj: objectLabel, at: "2026-05-21 16:44 UTC", comment: "Account Label set", by: "System", role: "Engine", reason: "Automated coupon match", diff: "Account Label: Standard → Paid" },
  ]);
  React.useEffect(() => {
    setVersions((prev) => prev.map((v) => ({ ...v, obj: `${account.traderName} · ${account.login}` })));
  }, [account.traderName, account.login]);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [verA, setVerA] = React.useState("v-1040");
  const [verB, setVerB] = React.useState("v-1042");
  const [revertTarget, setRevertTarget] = React.useState<(typeof versions)[number] | null>(null);
  const [revertReason, setRevertReason] = React.useState("");

  const exportVersionsCsv = () => {
    exportToCsv(
      versions,
      [
        { key: "id", header: "Snapshot", value: (v) => v.id },
        { key: "obj", header: "Object", value: (v) => v.obj },
        { key: "at", header: "Timestamp", value: (v) => v.at },
        { key: "comment", header: "Comment", value: (v) => v.comment },
        { key: "by", header: "Actor", value: (v) => v.by },
        { key: "diff", header: "Diff", value: (v) => v.diff },
      ],
      `${account.login}-version-history.csv`,
    );
    toast({ title: "Version history downloaded", description: `${versions.length} snapshots exported.` });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Total Versions" value={versions.length} icon="difference" />
        <StitchKpi label="Unique Actors" value={2} icon="people_alt" />
        <StitchKpi label="Fields Tracked" value={41} icon="text_select_start" />
        <StitchKpi label="Latest Change" value="May 28" icon="update" />
      </div>

      <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <span className="text-xs text-muted-foreground" aria-live="polite">{versions.length} snapshots · every save creates one</span>
        <div className="flex gap-2">
          <StitchButton variant="surface" icon="compare_arrows" onClick={() => setCompareOpen(true)}>Compare two versions</StitchButton>
          <StitchButton variant="surface" icon="download" onClick={exportVersionsCsv}>Export CSV</StitchButton>
        </div>
      </div>

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(v) => v.id}
          onRowClick={(v) => setExpanded((e) => (e === v.id ? null : v.id))}
          rows={versions}
          columns={[
            { header: "Object", cell: (v) => <span className="text-foreground">{v.obj}</span> },
            { header: "Date/Time", cell: (v) => <span className="font-mono text-[11px] text-muted-foreground">{v.at}</span> },
            { header: "Comment", cell: (v) => v.comment },
            { header: "Changed By", cell: (v) => <span className="flex items-center gap-1.5">{v.by}<StitchPill tone="muted">{v.role}</StitchPill></span> },
            { header: "Changes", cell: (v) => <span className="font-mono text-[10px] text-foreground">{v.diff}</span> },
            {
              header: "Action",
              cell: (v) => (
                <StitchButton variant="surface" className="h-7 px-2" onClick={(e) => { e.stopPropagation(); setRevertTarget(v); }}>Revert</StitchButton>
              ),
            },
          ]}
        />
      </StitchCard>

      {expanded ? (
        <StitchCard>
          <StitchCardHeader icon="unfold_more" title={`Version ${expanded}`} description="Full field-level diff for this snapshot" />
          <div className="grid gap-2 sm:grid-cols-2">
            <StitchDetailRow label="Profit Split" value="15% → 20%" />
            <StitchDetailRow label="Payout Frequency" value="Monthly" />
            <StitchDetailRow label="Account Label" value="Standard → Paid" />
            <StitchDetailRow label="End Date" value="unchanged" />
          </div>
        </StitchCard>
      ) : null}

      {/* Compare sheet */}
      <StitchSheet
        open={compareOpen} onOpenChange={setCompareOpen} icon="compare_arrows" wide
        title="Compare versions" description={`Side-by-side field diff (${verA} vs ${verB})`}
        footer={<StitchButton variant="primary" onClick={() => setCompareOpen(false)}>Close</StitchButton>}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Version A">
              <select value={verA} onChange={(e) => setVerA(e.target.value)} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none">
                {versions.map((v) => <option key={v.id} value={v.id}>{v.id} ({v.at})</option>)}
              </select>
            </Field>
            <Field label="Version B">
              <select value={verB} onChange={(e) => setVerB(e.target.value)} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none">
                {versions.map((v) => <option key={v.id} value={v.id}>{v.id} ({v.at})</option>)}
              </select>
            </Field>
          </div>
          <div className="rounded-xl border border-border">
            {verA === verB ? (
              <div className="px-4 py-6 text-center text-xs text-muted-foreground">Select two distinct snapshots above to inspect field-level deltas.</div>
            ) : (
              [
                ["Profit Split", verA === "v-1040" ? "15%" : "18%", verB === "v-1042" ? "20%" : "15%"],
                ["Payout Frequency", verA === "v-1040" ? "Monthly" : "Bi-Weekly", verB === "v-1042" ? "Weekly" : "Monthly"],
                ["Account Label", "Standard", verB === "v-1042" ? "Paid" : "Standard"],
              ].map(([f, a, b]) => (
                <div key={f} className="grid grid-cols-3 items-center gap-2 border-b border-border px-3 py-2 text-xs last:border-0">
                  <span className="font-semibold text-foreground">{f}</span>
                  <span className="rounded bg-destructive/40 px-2 py-0.5 font-mono text-[10px] text-destructive line-through">{a}</span>
                  <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">{b}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </StitchSheet>

      {/* Revert confirm */}
      <StitchConfirm
        open={!!revertTarget} onOpenChange={(o) => !o && setRevertTarget(null)} icon="settings_backup_restore"
        title={`Revert to ${revertTarget?.id ?? ""}?`}
        body="The configuration fields below will change back to this version's values. The revert itself is logged as a new version."
        confirmLabel={revertTarget ? `Revert to ${revertTarget.id}` : "Revert"}
        onConfirm={() => {
          if (revertTarget) {
            setVersions((prev) => [
              {
                id: `v-${1043 + prev.length}`,
                obj: revertTarget.obj,
                at: "Just now",
                comment: `Reverted to ${revertTarget.id}`,
                by: "Operator",
                role: "Admin",
                reason: revertReason || "Manual rollback",
                diff: revertTarget.diff,
              },
              ...prev,
            ]);
          }
          setRevertReason("");
          toast({ title: "Version reverted", description: "A new snapshot recorded the revert." });
        }}
      >
        <div className="space-y-1.5">
          {(revertTarget?.diff ?? "").split(", ").map((d) => (
            <div key={d} className="rounded-lg bg-muted/40 px-3 py-2 font-mono text-[10px] text-foreground">{d}</div>
          ))}
        </div>
        <Field label="Reason (required)"><Textarea className="stitch-input" value={revertReason} onChange={(e) => setRevertReason(e.target.value)} /></Field>
        <label className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          <Checkbox defaultChecked className="border-border/40" /> Acknowledge: revert will be logged as a new version
        </label>
      </StitchConfirm>
    </div>
  );
}

/* ═══════════════ Broker details tab (account_broker_details) ═══════════════ */

function BrokerDetailsTab({ account, serverGroup, onSync }: { account: ReturnType<typeof getTenantAccounts>[number]; serverGroup: string; onSync: () => void }) {
  const currency = account.currency;
  const [editing, setEditing] = React.useState(false);
  const [bridgeLogOpen, setBridgeLogOpen] = React.useState(false);
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [resetMasterOpen, setResetMasterOpen] = React.useState(false);
  const [bridgeStatus, setBridgeStatus] = React.useState("Connected");
  const [lastSync, setLastSync] = React.useState("2 min ago");
  const [diagResult, setDiagResult] = React.useState<string | null>(null);
  const marginUsed = Math.round(account.balance * 0.12);
  const freeMargin = Math.max(0, account.equity - marginUsed);
  const marginLevel = marginUsed > 0 ? (account.equity / marginUsed) * 100 : 999;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StitchKpi label="Balance" value={money(account.balance, currency)} icon="account_balance" />
        <StitchKpi label="Equity" value={money(account.equity, currency)} icon="show_chart" />
        <StitchKpi label="Margin" value={money(marginUsed, currency)} icon="avg_pace" />
        <StitchKpi label="Free Margin" value={money(freeMargin, currency)} icon="payments" />
        <StitchKpi label="Margin Level" value={`${marginLevel.toFixed(1)}%`} icon="speed" tone={marginLevel >= 120 ? "positive" : "warning"} hint="Above 100% is safe" />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-foreground">Edit broker configuration</span>
          <StitchInfoHint text="Changes are applied to the bridge on save and are fully audited." />
        </div>
        {editing ? (
          <div className="flex gap-2">
            <StitchButton variant="surface" onClick={() => setEditing(false)}>Cancel</StitchButton>
            <StitchButton variant="primary" icon="save" onClick={() => { setEditing(false); toast({ title: "Broker configuration saved" }); }}>Save Changes</StitchButton>
          </div>
        ) : (
          <StitchButton variant="surface" icon="edit" onClick={() => setEditing(true)}>Edit</StitchButton>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <StitchCard className="lg:col-span-2">
          <StitchCardHeader icon="key" title="Login Credentials" description="Masked — reveal requires audit logging" right={<StitchPill tone="warning">Protected</StitchPill>} />
          <div className="grid gap-3 sm:grid-cols-2">
            <StitchDetailRow label="Login ID" value={<span className="font-mono">{account.login}</span>} />
            <StitchDetailRow label="Password" value="••••••••••" />
            <StitchDetailRow label="Server" value={<span className="font-mono">Terra-LD4-01</span>} />
            <StitchDetailRow label="Investor Password" value="••••••••" />
          </div>
          <div className="mt-4 flex gap-2">
            <StitchButton variant="destructive" icon="key" onClick={() => setRotateOpen(true)}>Rotate Password</StitchButton>
            <StitchButton variant="destructive" icon="lock_reset" onClick={() => setResetMasterOpen(true)}>Reset Master Password</StitchButton>
          </div>
        </StitchCard>

        <StitchCard>
          <StitchCardHeader icon="dns" title="Broker Configuration" description={editing ? "Editable — changes audited on save" : "Read-only — press Edit to change"} />
          <div className="space-y-3">
            <Field label="Broker Type">
              <select disabled={!editing} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none disabled:opacity-50">
                <option>MT5</option>
                <option>MT4</option>
                <option>cTrader</option>
                <option>TradeLocker</option>
                <option>DXTrade</option>
                <option>Rithmic</option>
                <option>Tradovate</option>
                <option>CQG</option>
                <option>DAS Trader</option>
                <option>Sterling Trader</option>
                <option>Bybit Institutional</option>
              </select>
            </Field>
            <Field label="Leverage"><Input className="stitch-input" value={account.leverage} readOnly={!editing} disabled={!editing} /></Field>
            <Field label="Account Group"><Input className="stitch-input" defaultValue={serverGroup} disabled={!editing} /></Field>
            <Field label="Currency"><Input className="stitch-input" defaultValue={account.currency} disabled={!editing} /></Field>
          </div>
        </StitchCard>
      </div>

      <StitchCard>
        <StitchCardHeader icon="hub" title="Trading Account Matching" description="Bridge match + live sync state" right={<StitchPill tone="positive" icon="link">Matched</StitchPill>} />
        <div className="grid gap-2 sm:grid-cols-4">
          <StitchDetailRow label="Matched Account" value={<span className="text-primary">Matched to broker login</span>} />
          <StitchDetailRow label="Bridge Status" value={<StitchStateBadge state={bridgeStatus} tone="positive" />} />
          <StitchDetailRow label="Last Sync" value={lastSync} />
          <StitchDetailRow label="Sync Action" value={<StitchButton variant="surface" className="h-7 px-2" onClick={() => { setLastSync("Just now"); onSync(); }}>Sync Now</StitchButton>} />
        </div>
        {diagResult ? (
          <div className="mt-3 rounded-lg bg-primary/30 px-3 py-2 font-mono text-[11px] text-primary">
            {diagResult}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
          <StitchButton variant="ghost" onClick={() => setBridgeLogOpen(true)}>Bridge Connection Log</StitchButton>
          <StitchButton variant="surface" icon="wifi" onClick={() => { setDiagResult(`TLS 1.3 handshake OK · RTT 14ms · FIX sequence verified (${new Date().toLocaleTimeString()})`); toast({ title: "Connection diagnostics passed", description: "RTT 14ms · Equinix LD4 healthy." }); }}>Test Connection</StitchButton>
          <StitchButton variant="surface" icon="cable" onClick={() => { setBridgeStatus("Connected (Failover Sync)"); setLastSync("Just now"); setDiagResult("Bridge session rotated on Terra-LD4-01 with zero dropped ticks."); toast({ title: "Bridge reconnected" }); }}>Reconnect Bridge</StitchButton>
        </div>
        <p className="mt-2 text-[10px] text-muted-foreground">The bridge keeps broker login ↔ platform account state synchronized. Connection events are retained for 90 days.</p>
      </StitchCard>

      {/* Bridge connection log sheet */}
      <StitchSheet
        open={bridgeLogOpen} onOpenChange={setBridgeLogOpen} icon="cable" wide
        title="Bridge Connection Log" description="Last 50 connection events — filter by type"
        footer={<StitchButton variant="primary" onClick={() => setBridgeLogOpen(false)}>Close</StitchButton>}
      >
        <div className="space-y-2">
          {[
            { t: "14:25:08", e: "CONNECT", lat: "12ms", s: "OK" },
            { t: "14:02:11", e: "POSITION_SYNC", lat: "48ms", s: "OK" },
            { t: "13:40:02", e: "RECONNECT", lat: "156ms", s: "RETRY" },
            { t: "13:39:58", e: "DISCONNECT", lat: "—", s: "TIMEOUT" },
            { t: "12:15:40", e: "EQUITY_SYNC", lat: "22ms", s: "OK" },
          ].map((l, i) => (
            <div key={i} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
              <span className="flex items-center gap-3"><span className="font-mono text-[11px] text-muted-foreground">{l.t}</span><StitchPill tone={l.s === "OK" ? "positive" : l.s === "RETRY" ? "warning" : "negative"}>{l.e}</StitchPill></span>
              <span className="font-mono text-[11px] text-muted-foreground">{l.lat}</span>
            </div>
          ))}
        </div>
      </StitchSheet>

      <RotatePasswordSheetWrapped open={rotateOpen} onOpenChange={setRotateOpen} title={`Rotate password — ${account.login}`} />
      <StitchConfirm
        open={resetMasterOpen} onOpenChange={setResetMasterOpen} icon="lock_reset"
        title="Reset master password?"
        body="The trader will receive a new temporary password by email. All open sessions will be force-logged-out."
        confirmLabel="Reset Password"
        onConfirm={() => toast({ title: "Master password reset" })}
      />
    </div>
  );
}

/* Shared sheets for this cluster */

function RotatePasswordSheetWrapped({ open, onOpenChange, title }: { open: boolean; onOpenChange: (o: boolean) => void; title: string }) {
  const [send, setSend] = React.useState(true);
  const [pw, setPw] = React.useState("Xk9#mQ2$vL7p");
  const [reason, setReason] = React.useState("");
  return (
    <StitchSheet
      open={open} onOpenChange={onOpenChange} icon="key" title={title}
      footer={<>
        <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
        <StitchButton variant="primary" onClick={() => { onOpenChange(false); toast({ title: "Password rotated", description: send ? "Credential email dispatched." : "Password updated silently." }); }}>Rotate</StitchButton>
      </>}
    >
      <div className="space-y-3">
        <Field label="New Password">
          <div className="flex gap-2">
            <Input className="stitch-input font-mono" value={pw} onChange={(e) => setPw(e.target.value)} />
            <StitchButton variant="surface" icon="casino" onClick={() => setPw(`Xk${Math.random().toString(36).slice(2, 7)}#${Math.random().toString(36).slice(2, 5)}`)}>Regen</StitchButton>
          </div>
        </Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Send to trader<Switch checked={send} onCheckedChange={setSend} /></label>
        <Field label="Audit Reason (required)"><Textarea className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </StitchSheet>
  );
}

function ResetAccountConfirm({
  open,
  onOpenChange,
  accountId,
  login,
  initialBalance,
  currentPhase,
  actor,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  accountId: string;
  login: string;
  initialBalance: number;
  currentPhase: string;
  actor: string;
}) {
  const [ack, setAck] = React.useState(false);
  const [reason, setReason] = React.useState("");
  return (
    <StitchConfirm
      open={open} onOpenChange={onOpenChange} icon="restart_alt"
      title={`Reset ${login}?`}
      body="Reset account to its initial state? All progress (balance, equity, P&L, drawdown) will be lost. The account will return to its starting balance. This action is irreversible."
      confirmLabel="Reset Account"
      onConfirm={() => {
        const trimmed = reason.trim();
        if (!ack || trimmed.length < 5) {
          toast({
            title: "Confirmation & reason required",
            description: "Provide a reason (min 5 characters) and check the acknowledgement box.",
            variant: "destructive",
          });
          return;
        }
        applyAccountIntervention({
          accountId,
          login,
          currentPhase: currentPhase.toLowerCase().includes("1") ? "Phase 1" : currentPhase.toLowerCase().includes("2") ? "Phase 2" : "Funded",
          type: "reset",
          reason: trimmed,
          actor,
          resetBalanceToUsd: initialBalance,
        });
        recordAudit({
          action: "Reset trading account",
          entity: "account",
          entityId: accountId,
          summary: `${login} reset to Phase 1 (${initialBalance}) — ${trimmed}`,
          severity: "warning",
        });
        setAck(false);
        setReason("");
        toast({ title: "Account reset", description: `${login} restored to initial balance and logged.` });
      }}
    >
      <Field label="Reason (required, min 5 chars)">
        <Textarea className="stitch-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why this account is being reset…" />
      </Field>
      <label className="flex items-center gap-2.5 rounded-lg bg-destructive/40 px-3 py-2.5 text-xs font-semibold text-destructive">
        <Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} className="border-destructive/40" />
        I acknowledge all progress will be lost
      </label>
    </StitchConfirm>
  );
}

function AddNoteSheet({ open, onOpenChange, accountId, login }: { open: boolean; onOpenChange: (o: boolean) => void; accountId: string; login: string }) {
  const [noteBody, setNoteBody] = React.useState("");
  return (
    <StitchSheet
      open={open} onOpenChange={onOpenChange} icon="sticky_note_2" title={`Add note — ${login}`}
      footer={<>
        <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
        <StitchButton
          variant="primary"
          disabled={!noteBody.trim()}
          onClick={() => {
            recordAudit({
              action: "Added account note",
              entity: "account",
              entityId: accountId,
              summary: `${login}: ${noteBody.trim()}`,
              severity: "info",
            });
            setNoteBody("");
            onOpenChange(false);
            toast({ title: "Note saved", description: `Logged against ${login}.` });
          }}
        >
          Save
        </StitchButton>
      </>}
    >
      <div className="space-y-3">
        <Field label="Note"><Textarea className="stitch-input min-h-24" value={noteBody} onChange={(e) => setNoteBody(e.target.value)} /></Field>
        <Field label="Visibility">
          <div className="flex gap-2">
            <label className="flex flex-1 items-center gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground"><Checkbox defaultChecked className="border-border/40" />Internal Only</label>
            <label className="flex flex-1 items-center gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground"><Checkbox className="border-border/40" />Visible to Trader</label>
          </div>
        </Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Pin to top<Switch defaultChecked={false} /></label>
      </div>
    </StitchSheet>
  );
}

function ResendCredentialsSheet({ open, onOpenChange, traderEmail }: { open: boolean; onOpenChange: (o: boolean) => void; traderEmail: string }) {
  const [sendTo, setSendTo] = React.useState(traderEmail);
  React.useEffect(() => {
    setSendTo(traderEmail);
  }, [traderEmail]);
  return (
    <StitchSheet
      open={open} onOpenChange={onOpenChange} icon="forward_to_inbox" title="Resend Credentials"
      description="Sends an existing credential email to the trader"
      footer={<>
        <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
        <StitchButton variant="primary" icon="send" onClick={() => { onOpenChange(false); toast({ title: "Credentials sent", description: `Dispatched to ${sendTo}` }); }}>Send</StitchButton>
      </>}
    >
      <div className="space-y-3">
        <Field label="Template">
          <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none">
            <option>Welcome</option><option>Reset Password</option><option>Account Reactivation</option>
          </select>
        </Field>
        <Field label="Custom Message (optional)"><Textarea className="stitch-input" /></Field>
        <Field label="Send To"><Input className="stitch-input" value={sendTo} onChange={(e) => setSendTo(e.target.value)} /></Field>
      </div>
    </StitchSheet>
  );
}

function SyncSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const steps = ["Connecting to bridge", "Fetching balance", "Fetching positions", "Reconciling"];
  const [done, setDone] = React.useState(0);
  React.useEffect(() => {
    if (!open) { setDone(0); return; }
    const t = setInterval(() => setDone((d) => (d >= steps.length ? d : d + 1)), 650);
    return () => clearInterval(t);
  }, [open, steps.length]);
  return (
    <StitchSheet
      open={open} onOpenChange={onOpenChange} icon="sync" title="Bridge reconciliation" description="Estimated 12 seconds"
      footer={<StitchButton variant="surface" onClick={() => onOpenChange(false)}>{done >= steps.length ? "Done" : "Cancel"}</StitchButton>}
    >
      <div className="space-y-2">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium text-foreground">
              {i < done ? <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground">✓</span> : <span className="h-4 w-4 rounded-full border-2 border-border" />}
              {s}
            </span>
            <span className={cn("text-[10px] font-bold", i < done ? "text-primary" : "text-muted-foreground")}>{i < done ? "DONE" : i === done ? "RUNNING…" : "PENDING"}</span>
          </div>
        ))}
      </div>
    </StitchSheet>
  );
}

/* ═══════════════ KYC tab (account_kyc_statuses) ═══════════════ */

function KycTab({ account, tenantId }: { account: ReturnType<typeof getTenantAccounts>[number]; tenantId: string }) {
  useKycVersion();
  const liveKycRecord = getTenantKyc(tenantId).find((k) => k.traderId === account.traderId);
  const liveStatus = liveKycRecord ? effectiveKycStatus(liveKycRecord) : "pending";
  const initials = account.traderName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "TR";

  const [kycRows, setKycRows] = React.useState(() => [
    { provider: "SUMSUB", status: liveStatus, docs: 2, lastChecked: liveKycRecord?.reviewedAt ?? liveKycRecord?.submittedAt ?? "Pending review" },
    { provider: "VERIFF", status: liveStatus === "approved" ? "approved" : "pending", docs: 1, lastChecked: liveKycRecord?.submittedAt ?? "Awaiting check" },
  ]);
  React.useEffect(() => {
    setKycRows((prev) =>
      prev.map((row, idx) =>
        idx === 0 ? { ...row, status: liveStatus } : row,
      ),
    );
  }, [liveStatus, account.id]);
  const [addOpen, setAddOpen] = React.useState(false);
  const [newProvider, setNewProvider] = React.useState("MANUAL");
  const [docOpen, setDocOpen] = React.useState<(typeof kycRows)[number] | null>(null);
  const [markAllOpen, setMarkAllOpen] = React.useState(false);
  const [rejectProvider, setRejectProvider] = React.useState<string | null>(null);
  const [reinitLink, setReinitLink] = React.useState<{ provider: string; url: string } | null>(null);

  const downloadDocsManifest = (row: (typeof kycRows)[number]) => {
    const files = ["passport_front.jpg", "passport_back.jpg", "proof_address.pdf"].slice(0, row.docs);
    const content = `KYC Document Bundle\nTrader: ${account.traderName}\nAccount: ${account.login}\nProvider: ${row.provider}\nStatus: ${row.status}\nFiles:\n${files.map((f) => ` - ${f}`).join("\n")}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${account.login}-${row.provider.toLowerCase()}-docs.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Document manifest downloaded", description: `${files.length} KYC artifact(s) bundled.` });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{initials}</span>
          <div>
            <p className="text-sm font-bold text-foreground">{account.traderName}</p>
            <p className="text-[11px] text-muted-foreground">Login {account.login} · {account.platform}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <StitchButton variant="surface" onClick={() => setMarkAllOpen(true)}>Mark All Approved</StitchButton>
          <StitchButton variant="primary" icon="add" onClick={() => setAddOpen(true)}>Add KYC Provider</StitchButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Providers" value={kycRows.length} icon="verified_user" />
        <StitchKpi label="Verified" value={kycRows.filter((r) => r.status === "approved").length} tone="positive" icon="check_circle" />
        <StitchKpi label="Pending" value={kycRows.filter((r) => r.status === "pending").length} tone="warning" icon="pending" />
        <StitchKpi label="Rejected" value={kycRows.filter((r) => r.status === "rejected").length} tone="positive" icon="cancel" />
      </div>

      <StitchCard>
        <StitchTable
          keyOf={(r) => r.provider}
          onRowClick={(r) => setDocOpen(r)}
          rows={kycRows}
          columns={[
            { header: "Provider", cell: (r) => <span className="font-mono text-xs font-bold text-foreground">{r.provider}</span> },
            { header: "Status", cell: (r) => <StitchStateBadge state={r.status} tone={toneFor(r.status)} /> },
            { header: "Documents", cell: (r) => <StitchPill tone="info">{r.docs}</StitchPill>, numeric: true },
            { header: "Last Checked", cell: (r) => <span className="font-mono text-[11px] text-muted-foreground">{r.lastChecked}</span> },
            {
              header: "Action",
              cell: (r) => (
                <div className="flex gap-1.5">
                  <StitchButton
                    variant="surface"
                    className="h-7 px-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (liveKycRecord) reinitiateKyc(liveKycRecord.id, account.traderName);
                      setKycRows((prev) => prev.map((row) => (row.provider === r.provider ? { ...row, status: "pending", lastChecked: "Just now" } : row)));
                      setReinitLink({ provider: r.provider, url: `https://verify.apexmarkets.io/session/${r.provider.toLowerCase()}-${account.id}` });
                    }}
                  >
                    Re-initiate
                  </StitchButton>
                  <RowMenu
                    provider={r.provider}
                    onVerify={() => {
                      if (liveKycRecord) applyKycDecision(liveKycRecord.id, "approved");
                      setKycRows((prev) => prev.map((row) => (row.provider === r.provider ? { ...row, status: "approved", lastChecked: "Just now" } : row)));
                      toast({ title: `${r.provider} verified` });
                    }}
                    onReject={() => setRejectProvider(r.provider)}
                  />
                </div>
              ),
            },
          ]}
        />
        <div className="rounded-b-xl border-t border-border bg-primary/40 px-4 py-2.5 text-[11px] text-primary">
          Tip: payout eligibility requires at least one approved provider per compliance policy.
        </div>
      </StitchCard>

      {/* Re-initiate Verification Link sheet */}
      <StitchSheet
        open={!!reinitLink} onOpenChange={(o) => !o && setReinitLink(null)} icon="link"
        title={`Verification session · ${reinitLink?.provider ?? ""}`}
        description="Hosted KYC session link generated for trader delivery"
        footer={<>
          <StitchButton variant="surface" icon="content_copy" onClick={() => { if (reinitLink) void navigator.clipboard?.writeText(reinitLink.url); toast({ title: "Verification URL copied" }); }}>Copy Link</StitchButton>
          <StitchButton variant="primary" onClick={() => setReinitLink(null)}>Done</StitchButton>
        </>}
      >
        <div className="rounded-lg bg-muted/40 p-3 font-mono text-xs text-foreground break-all">
          {reinitLink?.url}
        </div>
      </StitchSheet>

      {/* Add provider sheet */}
      <StitchSheet
        open={addOpen} onOpenChange={setAddOpen} icon="add_business"
        title="Add KYC provider" description="Connects a verification provider for this trader"
        footer={<>
          <StitchButton variant="surface" onClick={() => setAddOpen(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => {
            setKycRows((prev) => prev.some((r) => r.provider === newProvider) ? prev : [...prev, { provider: newProvider, status: "pending", docs: 0, lastChecked: "Just now" }]);
            setAddOpen(false);
            toast({ title: `${newProvider} added to trader KYC profile` });
          }}>Add Provider</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Provider">
            <select value={newProvider} onChange={(e) => setNewProvider(e.target.value)} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none"><option>VERIFF</option><option>SUMSUB</option><option>ONFIDO</option><option>MANUAL</option></select>
          </Field>
          <Field label="API Key"><Input className="stitch-input font-mono" type="password" /></Field>
          <Field label="Webhook URL (optional)"><Input className="stitch-input" /></Field>
          <Field label="Default Document Type">
            <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none"><option>Passport</option><option>Driver's License</option><option>National ID</option><option>Residence Permit</option></select>
          </Field>
          <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Auto-verify on submission<Switch defaultChecked /></label>
        </div>
      </StitchSheet>

      {/* Document detail inspection sheet */}
      <StitchSheet
        open={!!docOpen} onOpenChange={(o) => !o && setDocOpen(null)} icon="folder_open" wide
        title={`${docOpen?.provider ?? ""} documents`}
        footer={
          <>
            <StitchButton variant="surface" icon="download" onClick={() => docOpen && downloadDocsManifest(docOpen)}>Download All</StitchButton>
            <StitchButton variant="primary" onClick={() => setDocOpen(null)}>Close</StitchButton>
          </>
        }
      >
        <div className="space-y-2">
          {["passport_front.jpg", "passport_back.jpg", "proof_address.pdf"].slice(0, Math.max(1, docOpen?.docs ?? 1)).map((f) => (
            <div key={f} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs">
              <span className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded bg-muted"><PortalIconSafe name="description" /></span><span className="font-medium text-foreground">{f}</span></span>
              <StitchPill tone={toneFor(docOpen?.status ?? "")}>{docOpen?.status}</StitchPill>
            </div>
          ))}
        </div>
      </StitchSheet>

      {/* Reject dialog */}
      <StitchConfirm
        open={!!rejectProvider} onOpenChange={(o) => !o && setRejectProvider(null)} icon="gpp_bad"
        title={`Reject ${rejectProvider ?? "provider"}?`}
        body="The trader will be notified with the reason and re-submission instructions. The rejection is logged."
        confirmLabel="Reject"
        onConfirm={() => {
          if (rejectProvider) {
            if (liveKycRecord) applyKycDecision(liveKycRecord.id, "rejected");
            setKycRows((prev) => prev.map((r) => (r.provider === rejectProvider ? { ...r, status: "rejected", lastChecked: "Just now" } : r)));
          }
          toast({ title: `${rejectProvider ?? "Provider"} rejected` });
        }}
      >
        <Field label="Rejection Reason">
          <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none"><option>Document Expired</option><option>Document Unclear</option><option>Identity Mismatch</option><option>Other</option></select>
        </Field>
        <Field label="Notes (required)"><Textarea className="stitch-input" /></Field>
      </StitchConfirm>

      {/* Mark all approved */}
      <StitchConfirm
        open={markAllOpen} onOpenChange={setMarkAllOpen} icon="done_all"
        title="Mark all pending providers approved?"
        body="This will unlock payout eligibility for the trader. Each provider state change is logged."
        confirmLabel="Mark All Approved"
        destructive={false}
        onConfirm={() => {
          if (liveKycRecord) applyKycDecision(liveKycRecord.id, "approved");
          setKycRows((prev) => prev.map((r) => ({ ...r, status: "approved", lastChecked: "Just now" })));
          toast({ title: "All providers approved" });
        }}
      />
    </div>
  );
}

function RowMenu({ provider, onVerify, onReject }: { provider: string; onVerify: () => void; onReject: () => void }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Actions for ${provider}`} onClick={() => setOpen((o) => !o)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
        <PortalIconSafe />
      </button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-40 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          <button type="button" onClick={() => { setOpen(false); onVerify(); }} className="flex w-full items-center gap-2 px-3 py-2 text-start text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"><PortalIconSafe name="check_circle" />Verify</button>
          <button type="button" onClick={() => { setOpen(false); onReject(); }} className="flex w-full items-center gap-2 px-3 py-2 text-start text-xs text-destructive hover:bg-destructive/30"><PortalIconSafe name="cancel" />Reject</button>
        </div>
      ) : null}
    </div>
  );
}

/* ═══════════════ Related accounts tab (account_related_accounts) ═══════════════ */

function RelatedAccountsTab({
  account,
  traderEmail,
  accounts,
}: {
  account: ReturnType<typeof getTenantAccounts>[number];
  traderEmail: string;
  accounts: ReturnType<typeof getTenantAccounts>;
}) {
  const currency = account.currency;
  const [unlinkedIds, setUnlinkedIds] = React.useState<Set<string>>(() => new Set());
  const [extraLinked, setExtraLinked] = React.useState<ReturnType<typeof getTenantAccounts>>([]);
  const [linkLogin, setLinkLogin] = React.useState("");
  const [linkPlatform, setLinkPlatform] = React.useState<"MT5" | "MT4" | "DXTrade">("MT5");
  const related = React.useMemo(
    () => [...accounts.filter((a) => a.traderId === account.traderId && !unlinkedIds.has(a.id)), ...extraLinked.filter((a) => !unlinkedIds.has(a.id))],
    [accounts, account.traderId, unlinkedIds, extraLinked],
  );
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [unlinkTarget, setUnlinkTarget] = React.useState<(typeof related)[number] | null>(null);
  const [mergeOpen, setMergeOpen] = React.useState(false);
  const { navigate } = usePlatform();

  const toggleOne = (id: string) =>
    setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <p className="text-sm font-bold text-foreground">{account.traderName} <span className="text-xs font-medium text-muted-foreground">· showing {related.length} accounts · current {account.login}</span></p>
        <div className="flex gap-2">
          <StitchButton variant="surface" icon="compare_arrows" disabled={selected.size < 2} onClick={() => setCompareOpen(true)}>Compare</StitchButton>
          <StitchButton variant="destructive" icon="merge" disabled={selected.size !== 2} onClick={() => setMergeOpen(true)}>Merge</StitchButton>
          <StitchButton variant="primary" icon="link" onClick={() => setLinkOpen(true)}>Link Account</StitchButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Related Accounts" value={related.length} icon="link" />
        <StitchKpi label="Funded" value={related.filter((a) => a.phase === "funded").length} tone="positive" icon="workspace_premium" />
        <StitchKpi label="Active" value={related.filter((a) => a.status === "active").length} tone="positive" icon="play_circle" />
        <StitchKpi label="Breached" value={related.filter((a) => a.status === "breached").length} tone={related.some((a) => a.status === "breached") ? "negative" : "positive"} icon="gpp_maybe" />
      </div>

      <StitchCard>
        <StitchTable
          keyOf={(a) => a.id}
          onRowClick={(row) => navigate("account-workspace", { id: row.id })}
          rows={related}
          columns={[
            {
              header: "",
              cell: (a) => <Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggleOne(a.id)} className="border-border/40" onClick={(e: React.MouseEvent) => e.stopPropagation()} />,
              className: "w-10",
            },
            { header: "Login", cell: (a) => <span className="flex items-center gap-1.5"><span className="font-mono text-xs font-semibold text-foreground">{a.login}</span>{a.id === account.id ? <StitchPill tone="info">current</StitchPill> : null}</span> },
            { header: "Phase", cell: (a) => <StitchPill tone="muted">{a.phase}</StitchPill> },
            { header: "Broker Type", cell: (a) => <StitchPill tone="info">{a.platform}</StitchPill> },
            { header: "Initial Balance", cell: (a) => money(a.balance, currency), numeric: true },
            { header: "Current Equity", cell: (a) => money(a.equity, currency), numeric: true },
            { header: "Profit Split", cell: () => "80% / 20%" },
            { header: "Status", cell: (a) => <StitchStateBadge state={a.status} tone={toneFor(a.status)} /> },
            {
              header: "Actions",
              cell: (a) => (a.id === account.id ? null : (
                <StitchButton variant="ghost" className="h-7 px-2 text-destructive" onClick={(e) => { e.stopPropagation(); setUnlinkTarget(a); }}>Unlink</StitchButton>
              )),
            },
          ]}
          emptyState={<StitchEmpty icon="link_off" title="No related accounts" body="Only the current account belongs to this trader." />}
        />
      </StitchCard>

      {/* Link account sheet */}
      <StitchSheet
        open={linkOpen} onOpenChange={setLinkOpen} icon="link"
        title="Link account" description="Attach an external broker login to this trader"
        footer={<>
          <StitchButton variant="surface" onClick={() => setLinkOpen(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => {
            const login = linkLogin.trim() || `${linkPlatform}-${Math.floor(900000 + Math.random() * 99999)}`;
            setExtraLinked((prev) => [...prev, { ...account, id: `linked-${Date.now()}`, login, platform: linkPlatform, phase: "phase-1", status: "active" }]);
            setLinkLogin("");
            setLinkOpen(false);
            toast({ title: "Account linked", description: `${login} attached to ${account.traderName}.` });
          }}>Link Account</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Broker Login"><Input className="stitch-input font-mono" value={linkLogin} onChange={(e) => setLinkLogin(e.target.value)} placeholder="e.g. MT5-993201" /></Field>
          <Field label="Broker Type">
            <select value={linkPlatform} onChange={(e) => setLinkPlatform(e.target.value as "MT5" | "MT4" | "DXTrade")} className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none"><option>MT5</option><option>MT4</option><option>DXTrade</option></select>
          </Field>
          <Field label="Trader Email"><Input className="stitch-input" value={traderEmail} readOnly /></Field>
          <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Verify identity (email match)<Switch defaultChecked /></label>
        </div>
      </StitchSheet>

      {/* Unlink confirm */}
      <StitchConfirm
        open={!!unlinkTarget} onOpenChange={(o) => !o && setUnlinkTarget(null)} icon="link_off"
        title={`Unlink ${unlinkTarget?.login ?? ""}?`}
        body="The account will be detached from this trader's portfolio. It can be re-linked later."
        confirmLabel="Unlink"
        onConfirm={() => {
          if (unlinkTarget) {
            setUnlinkedIds((prev) => new Set(prev).add(unlinkTarget.id));
            toast({ title: "Account unlinked", description: unlinkTarget.login });
          }
        }}
      />

      {/* Compare sheet */}
      <StitchSheet
        open={compareOpen} onOpenChange={setCompareOpen} icon="compare_arrows" wide
        title="Compare accounts"
        footer={<StitchButton variant="primary" onClick={() => setCompareOpen(false)}>Close</StitchButton>}
      >
        <StitchTable
          keyOf={(a) => a.id}
          rows={related.filter((a) => selected.has(a.id))}
          columns={[
            { header: "Field", cell: () => "" },
            ...related.filter((a) => selected.has(a.id)).map((a) => ({ header: a.login, cell: (r: (typeof related)[number]) => (r.id === a.id ? <span className="font-bold text-primary">selected</span> : "") })),
          ]}
        />
        <div className="mt-3 grid gap-2">
          <StitchDetailRow label="Platform" value="differs" />
          <StitchDetailRow label="Phase" value="same" />
          <StitchDetailRow label="Status" value="differs" />
        </div>
      </StitchSheet>

      {/* Merge confirm */}
      <StitchConfirm
        open={mergeOpen} onOpenChange={setMergeOpen} icon="merge"
        title="Merge accounts?"
        body="The secondary account will be archived and its history consolidated into the primary. This cannot be undone."
        confirmLabel="Merge Accounts"
        onConfirm={() => {
          const sel = related.filter((a) => selected.has(a.id));
          if (sel.length === 2) {
            setUnlinkedIds((prev) => new Set(prev).add(sel[1].id));
          }
          setSelected(new Set());
          toast({ title: "Accounts merged", description: "Secondary account archived into primary." });
        }}
      >
        <Field label="Primary Account (wins)">
          <div className="space-y-1.5">
            {related.filter((a) => selected.has(a.id)).map((a, i) => (
              <label key={a.id} className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2 text-xs font-medium text-foreground">
                <Checkbox defaultChecked={i === 0} className="border-border/40" /> {a.login}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Reason (required)"><Textarea className="stitch-input" /></Field>
        <label className="flex items-center gap-2.5 rounded-lg bg-destructive/40 px-3 py-2.5 text-xs font-semibold text-destructive">
          <Checkbox className="border-destructive/40" /> Acknowledge data loss on secondary
        </label>
      </StitchConfirm>
    </div>
  );
}
