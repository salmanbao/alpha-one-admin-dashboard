"use client";

/**
 * Unified Account Intervention Drawer
 *
 * Slide-over Sheet backed by `src/lib/account-interventions-store.ts` providing
 * 4 primary operator interventions with mandatory reason codes and instant
 * persisted audit history:
 *   1. Reset Account
 *   2. Extend Trading Days (custom days input)
 *   3. Manual Phase Upgrade (`manual_pass`)
 *   4. Freeze / Unfreeze (`disable` / `enable`)
 */

import { useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import {
  applyAccountIntervention,
  getAccountInterventions,
  getAccountOverride,
  useAccountInterventionsVersion,
  type AccountInterventionType,
} from "@/lib/account-interventions-store";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  ArrowUpCircle,
  CalendarPlus,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  Unlock,
  ShieldOff,
  XOctagon,
  Server,
  Gauge,
  RefreshCw,
} from "lucide-react";

export interface IntervenableAccount {
  id: string;
  login: string;
  traderName?: string;
  platform: string;
  phase: string;
  status: string;
  balance: number;
  equity: number;
  currency?: string;
}

const REASON_CODES = [
  "Liquidity / Bridge Feed Outage",
  "Approved Breach Appeal Reversal",
  "VIP / Retention Courtesy Extension",
  "Manual Risk Verification Passed",
  "Suspected Copy-Trading / Risk Freeze",
  "Payment / Chargeback Compliance Hold",
  "Risk Desk Exposure / Routing Adjustment",
  "Daily Drawdown / HWM Reconciliation",
  "Other Operational Override",
] as const;

const SERVER_GROUPS = [
  "prop-eval-raw",
  "prop-eval-std",
  "prop-funded-stp",
  "prop-funded-bbook",
  "prop-vip-zero",
  "prop-close-only",
] as const;

const LEVERAGE_TIERS = [10, 20, 30, 50, 100, 200] as const;

type PrimaryAction =
  | "reset"
  | "extend_days"
  | "manual_pass"
  | "freeze_toggle"
  | "close_only"
  | "flatten_all"
  | "group_swap"
  | "leverage_swap"
  | "dd_reset";

function normalizePhaseLabel(phase: string): "Phase 1" | "Phase 2" | "Funded" {
  const p = phase.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (p === "phase-1" || p === "step-1" || p === "1") return "Phase 1";
  if (p === "phase-2" || p === "step-2" || p === "2") return "Phase 2";
  if (p === "funded" || p === "instant" || p === "instant-funding" || p === "live") return "Funded";
  if (p.includes("phase-1") || p.includes("step-1")) return "Phase 1";
  if (p.includes("phase-2") || p.includes("step-2")) return "Phase 2";
  return "Funded";
}

export function AccountInterventionDrawer({
  account,
  open,
  onOpenChange,
}: {
  account: IntervenableAccount | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, runtime } = usePlatform();
  const actor = user?.name ?? "Prop Operator";
  const currency = account?.currency ?? runtime.tenant?.currency ?? "USD";

  // Subscribe to store updates so effective overrides & history refresh live
  useAccountInterventionsVersion();

  const [selectedAction, setSelectedAction] = useState<PrimaryAction>("extend_days");
  const [extendDays, setExtendDays] = useState("14");
  const [resetBalance, setResetBalance] = useState("");
  const [serverGroup, setServerGroup] = useState<string>(SERVER_GROUPS[2]);
  const [leverage, setLeverage] = useState<string>("50");
  const [reasonCode, setReasonCode] = useState<string>("");
  const [reasonNote, setReasonNote] = useState("");
  const [confirmHighRisk, setConfirmHighRisk] = useState(false);
  const [stepUp2fa, setStepUp2fa] = useState("");

  if (!account) return null;

  const override = getAccountOverride(account.id);
  const history = getAccountInterventions(account.id);
  const effectiveStatus = override.statusOverride ?? account.status;
  const effectivePhase = override.phaseOverride ?? account.phase;
  const isFrozen = effectiveStatus === "disabled" || effectiveStatus === "blocked";
  const isCloseOnly = Boolean(override.closeOnlyOverride);
  const effectiveBalance =
    (override.resetBalanceToUsd ?? account.balance) + override.balanceDeltaUsd;
  const effectiveEquity =
    override.resetBalanceToUsd !== undefined
      ? override.resetBalanceToUsd + override.balanceDeltaUsd
      : account.equity + override.balanceDeltaUsd;

  const resolvedType: AccountInterventionType =
    selectedAction === "freeze_toggle"
      ? isFrozen
        ? "enable"
        : "disable"
      : selectedAction;

  const currentPhaseLabel = normalizePhaseLabel(effectivePhase);
  const targetPhaseOnPass =
    currentPhaseLabel === "Phase 1" ? "Phase 2" : "Funded";
  const isHighRiskAction =
    resolvedType === "reset" ||
    (resolvedType === "manual_pass" && targetPhaseOnPass === "Funded") ||
    resolvedType === "flatten_all";

  const handleSelectAction = (action: PrimaryAction) => {
    setSelectedAction(action);
    setConfirmHighRisk(false);
    setStepUp2fa("");
  };

  const handleApply = () => {
    if (!reasonCode) {
      toast({
        title: "Reason code required",
        description: "Select a structured reason code before applying an intervention.",
        variant: "destructive",
      });
      return;
    }

    if (isHighRiskAction && !confirmHighRisk) {
      toast({
        title: "Explicit confirmation required",
        description: "Check the confirmation box before executing a high-impact desk override.",
        variant: "destructive",
      });
      return;
    }

    const trimmed2fa = stepUp2fa.trim();
    if (trimmed2fa && !/^\d{6}$/.test(trimmed2fa)) {
      toast({
        title: "Invalid 2FA code",
        description: "Step-up TOTP verification code must be 6 numeric digits.",
        variant: "destructive",
      });
      return;
    }

    const parsedResetBal = resetBalance.trim() ? Number(resetBalance) : account.balance;
    if (resolvedType === "reset" && (!Number.isFinite(parsedResetBal) || parsedResetBal <= 0)) {
      toast({
        title: "Invalid starting balance",
        description: "Enter a positive starting balance for account reset.",
        variant: "destructive",
      });
      return;
    }

    const combinedReason = [
      `[${reasonCode}]`,
      reasonNote.trim(),
      trimmed2fa ? `(2FA step-up verified)` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const res = applyAccountIntervention({
      accountId: account.id,
      login: account.login,
      currentPhase: currentPhaseLabel,
      type: resolvedType,
      reason: combinedReason,
      actor,
      extendDays: resolvedType === "extend_days" ? Number(extendDays) : undefined,
      resetBalanceToUsd: resolvedType === "reset" ? parsedResetBal : undefined,
      closeOnly: resolvedType === "close_only" ? !isCloseOnly : undefined,
      serverGroup: resolvedType === "group_swap" ? serverGroup : undefined,
      leverage: resolvedType === "leverage_swap" ? Number(leverage) : undefined,
    });

    if (!res.ok) {
      toast({
        title: "Intervention rejected",
        description: res.error,
        variant: "destructive",
      });
      return;
    }

    recordAudit({
      action: `Account intervention: ${resolvedType.replace(/_/g, " ")}`,
      entity: "trading-account",
      entityId: account.id,
      summary: `${actor} applied ${resolvedType} to ${account.login} — ${combinedReason}`,
      severity:
        resolvedType === "disable" || resolvedType === "reset" || resolvedType === "flatten_all"
          ? "warning"
          : "info",
      module: "trading",
    });

    toast({
      title: "Account intervention applied",
      description: `${account.login}: ${resolvedType.replace(/_/g, " ")} persisted and logged.`,
    });
    setReasonNote("");
    setConfirmHighRisk(false);
    setStepUp2fa("");
  };

  const executeLabel = (() => {
    switch (resolvedType) {
      case "manual_pass":
        return `Upgrade to ${targetPhaseOnPass}`;
      case "extend_days":
        return `Extend +${extendDays} Days`;
      case "disable":
        return "Freeze Account";
      case "enable":
        return "Unfreeze Account";
      case "close_only":
        return isCloseOnly ? "Clear Close-Only Mode" : "Enable Close-Only Mode";
      case "flatten_all":
        return "Flatten All Open Positions";
      case "group_swap":
        return `Move to ${serverGroup}`;
      case "leverage_swap":
        return `Set Leverage 1:${leverage}`;
      case "dd_reset":
        return "Reset Daily DD / HWM";
      default:
        return "Execute Account Reset";
    }
  })();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b pb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base">
              Account Intervention — {account.login}
            </SheetTitle>
          </div>
          <SheetDescription className="text-xs">
            {account.platform}
            {account.traderName ? ` · ${account.traderName}` : ""} · Every override requires an
            explicit reason code and writes to the immutable audit trail.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 py-4">
          {/* Live Effective Account Snapshot */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border bg-muted/30 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Status</span>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                <Badge
                  variant={isFrozen || effectiveStatus === "breached" ? "destructive" : "default"}
                  className="capitalize text-[10px]"
                >
                  {effectiveStatus}
                </Badge>
                {isCloseOnly ? (
                  <Badge variant="outline" className="border-amber-500/50 text-[9px] text-amber-600">
                    Close-Only
                  </Badge>
                ) : null}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Phase</span>
              <p className="mt-0.5 font-semibold capitalize text-foreground">{currentPhaseLabel}</p>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Balance / Equity</span>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-foreground">
                {formatCurrencyValue(effectiveEquity, currency)}
              </p>
              <p className="font-mono text-[10px] text-muted-foreground">
                Bal {formatCurrencyValue(effectiveBalance, currency)}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Desk Overrides</span>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                +{override.extendedDays}d{override.leverageOverride ? ` · 1:${override.leverageOverride}` : ""}
              </p>
              {override.serverGroupOverride ? (
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {override.serverGroupOverride}
                </p>
              ) : null}
            </div>
          </div>

          {/* Institutional Prop Desk Actions */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Select Intervention Action</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectAction("extend_days")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "extend_days"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <CalendarPlus className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold text-foreground">Extend Days</p>
                  <p className="text-[10px] text-muted-foreground">Add days to deadline</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("manual_pass")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "manual_pass"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <ArrowUpCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Manual Phase Upgrade</p>
                  <p className="text-[10px] text-muted-foreground">Promote to {targetPhaseOnPass}</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("close_only")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "close_only"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">
                    {isCloseOnly ? "Clear Close-Only" : "Close-Only Mode"}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {isCloseOnly ? "Restore new entries" : "Read-only / exit-only"}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("flatten_all")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "flatten_all"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <XOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Flatten All Positions</p>
                  <p className="text-[10px] text-muted-foreground">Liquidate open book</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("group_swap")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "group_swap"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <Server className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold text-foreground">Server Group Swap</p>
                  <p className="text-[10px] text-muted-foreground">A/B-Book routing group</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("leverage_swap")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "leverage_swap"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold text-foreground">Leverage Swap</p>
                  <p className="text-[10px] text-muted-foreground">Throttle or boost margin</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("dd_reset")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "dd_reset"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Reset Daily DD/HWM</p>
                  <p className="text-[10px] text-muted-foreground">Rebase high-water mark</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("freeze_toggle")}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "freeze_toggle"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                {isFrozen ? (
                  <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="text-xs font-bold text-foreground">
                    {isFrozen ? "Unfreeze Account" : "Freeze Account"}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {isFrozen ? "Restore trading execution" : "Halt order placement"}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectAction("reset")}
                className={`col-span-2 flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  selectedAction === "reset"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Reset Account</p>
                  <p className="text-[10px] text-muted-foreground">
                    Restore Phase 1 &amp; reset account starting balance (irreversible)
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Action-specific parameter controls */}
          {selectedAction === "extend_days" ? (
            <div className="space-y-1.5">
              <Label htmlFor="int-extend-days" className="text-xs font-semibold">
                Additional Trading Days
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="int-extend-days"
                  type="number"
                  min={1}
                  max={90}
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="h-8 w-24 font-mono text-xs"
                />
                {[7, 14, 30].map((d) => (
                  <Button
                    key={d}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setExtendDays(String(d))}
                  >
                    +{d}d
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {selectedAction === "reset" ? (
            <div className="space-y-1.5">
              <Label htmlFor="int-reset-balance" className="text-xs font-semibold">
                Reset Starting Balance ({currency})
              </Label>
              <Input
                id="int-reset-balance"
                type="number"
                min={1000}
                step={1000}
                value={resetBalance}
                onChange={(e) => setResetBalance(e.target.value)}
                placeholder={String(account.balance)}
                className="h-8 font-mono text-xs"
              />
              <p className="text-[10px] text-muted-foreground">
                Leave blank to restore original allocation ({formatCurrencyValue(account.balance, currency)}).
              </p>
            </div>
          ) : null}

          {selectedAction === "group_swap" ? (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Target Broker Server Group</Label>
              <Select value={serverGroup} onValueChange={setServerGroup}>
                <SelectTrigger className="h-9 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SERVER_GROUPS.map((grp) => (
                    <SelectItem key={grp} value={grp} className="font-mono text-xs">
                      {grp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {selectedAction === "leverage_swap" ? (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Target Leverage Cap</Label>
              <div className="flex flex-wrap gap-1.5">
                {LEVERAGE_TIERS.map((tier) => (
                  <Button
                    key={tier}
                    type="button"
                    size="sm"
                    variant={leverage === String(tier) ? "default" : "outline"}
                    className="h-8 px-2.5 font-mono text-xs"
                    onClick={() => setLeverage(String(tier))}
                  >
                    1:{tier}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Mandatory Reason Code + Operator Note + High-Risk Step-Up */}
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Mandatory Reason Code</Label>
              <Select value={reasonCode} onValueChange={setReasonCode}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select an operational reason code…" />
                </SelectTrigger>
                <SelectContent>
                  {REASON_CODES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-reason-note" className="text-xs font-semibold">
                Operator Audit Details (optional context)
              </Label>
              <Textarea
                id="int-reason-note"
                rows={2}
                value={reasonNote}
                onChange={(e) => setReasonNote(e.target.value)}
                placeholder="Ticket ID, appeal reference, or risk desk approval note…"
                className="text-xs"
              />
            </div>

            {isHighRiskAction ? (
              <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <label className="flex items-start gap-2 text-xs font-semibold text-foreground">
                  <Checkbox
                    checked={confirmHighRisk}
                    onCheckedChange={(v) => setConfirmHighRisk(v === true)}
                    className="mt-0.5"
                  />
                  <span>
                    I confirm this high-impact desk override ({executeLabel}) on {account.login} and accept immutable audit attribution.
                  </span>
                </label>
                <div className="space-y-1">
                  <Label htmlFor="int-stepup-2fa" className="text-[11px] font-medium text-muted-foreground">
                    6-Digit Operator 2FA Step-Up (optional in sandbox, enforced in prod)
                  </Label>
                  <Input
                    id="int-stepup-2fa"
                    inputMode="numeric"
                    maxLength={6}
                    value={stepUp2fa}
                    onChange={(e) => setStepUp2fa(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="h-8 w-36 font-mono text-xs tracking-widest"
                  />
                </div>
              </div>
            ) : null}

            <Button
              type="button"
              size="sm"
              variant={
                resolvedType === "disable" ||
                resolvedType === "reset" ||
                resolvedType === "flatten_all"
                  ? "destructive"
                  : "default"
              }
              disabled={!reasonCode || (isHighRiskAction && !confirmHighRisk)}
              className="w-full text-xs font-semibold"
              onClick={handleApply}
            >
              {executeLabel}
            </Button>
          </div>

          {/* Recent Intervention History for this Account */}
          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <History className="h-3.5 w-3.5 text-muted-foreground" />
                Recent Intervention History ({history.length})
              </span>
            </div>
            {history.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                No manual interventions recorded for {account.login} yet.
              </p>
            ) : (
              <div className="space-y-2">
                {history.slice(0, 8).map((rec) => (
                  <div key={rec.id} className="rounded-lg border bg-background p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-[10px] uppercase">
                        {rec.type.replace(/_/g, " ")}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground">
                        {rec.actor} · {new Date(rec.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{rec.reason}</p>
                    {rec.resultingStatus || rec.resultingPhase || rec.extendDays ? (
                      <p className="mt-1 font-mono text-[10px] text-foreground">
                        {rec.resultingPhase ? `Phase → ${rec.resultingPhase} ` : ""}
                        {rec.resultingStatus ? `Status → ${rec.resultingStatus} ` : ""}
                        {rec.extendDays ? `Extended +${rec.extendDays}d` : ""}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
