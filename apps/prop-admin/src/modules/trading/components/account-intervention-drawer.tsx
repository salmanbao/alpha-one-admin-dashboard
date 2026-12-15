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
  "Other Operational Override",
] as const;

type PrimaryAction = "reset" | "extend_days" | "manual_pass" | "freeze_toggle";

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
  const [reasonCode, setReasonCode] = useState<string>(REASON_CODES[0]);
  const [reasonNote, setReasonNote] = useState("");

  if (!account) return null;

  const override = getAccountOverride(account.id);
  const history = getAccountInterventions(account.id);
  const effectiveStatus = override.statusOverride ?? account.status;
  const effectivePhase = override.phaseOverride ?? account.phase;
  const isFrozen = effectiveStatus === "disabled" || effectiveStatus === "blocked";

  const resolvedType: AccountInterventionType =
    selectedAction === "freeze_toggle"
      ? isFrozen
        ? "enable"
        : "disable"
      : selectedAction;

  const currentPhaseLabel =
    effectivePhase.toLowerCase().includes("1")
      ? "Phase 1"
      : effectivePhase.toLowerCase().includes("2")
        ? "Phase 2"
        : "Funded";

  const handleApply = () => {
    const combinedReason = reasonNote.trim()
      ? `[${reasonCode}] ${reasonNote.trim()}`
      : `[${reasonCode}]`;

    const res = applyAccountIntervention({
      accountId: account.id,
      login: account.login,
      currentPhase: currentPhaseLabel,
      type: resolvedType,
      reason: combinedReason,
      actor,
      extendDays: resolvedType === "extend_days" ? Number(extendDays) : undefined,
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
      severity: resolvedType === "disable" || resolvedType === "reset" ? "warning" : "info",
      module: "trading",
    });

    toast({
      title: "Account intervention applied",
      description: `${account.login}: ${resolvedType.replace(/_/g, " ")} persisted and logged.`,
    });
    setReasonNote("");
  };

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
            {account.traderName ? ` · ${account.traderName}` : ""} · Every override requires a
            structured reason code and writes to the immutable audit trail.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 py-4">
          {/* Live Effective Account Snapshot */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border bg-muted/30 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Status</span>
              <div className="mt-0.5">
                <Badge
                  variant={isFrozen || effectiveStatus === "breached" ? "destructive" : "default"}
                  className="capitalize text-[10px]"
                >
                  {effectiveStatus}
                </Badge>
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Phase</span>
              <p className="mt-0.5 font-semibold capitalize text-foreground">{effectivePhase}</p>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Equity</span>
              <p className="mt-0.5 font-mono font-semibold text-foreground">
                {formatCurrencyValue(account.equity + override.balanceDeltaUsd, currency)}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase text-muted-foreground">Days Extended</span>
              <p className="mt-0.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                +{override.extendedDays}d
              </p>
            </div>
          </div>

          {/* 4 Primary Operator Actions */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Select Intervention Action</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSelectedAction("reset")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  selectedAction === "reset"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Reset Account</p>
                  <p className="text-[10px] text-muted-foreground">Restore Phase 1 &amp; starting balance</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedAction("extend_days")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  selectedAction === "extend_days"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <CalendarPlus className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold text-foreground">Extend Trading Days</p>
                  <p className="text-[10px] text-muted-foreground">Add custom days to deadline</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedAction("manual_pass")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  selectedAction === "manual_pass"
                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <ArrowUpCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-foreground">Manual Phase Upgrade</p>
                  <p className="text-[10px] text-muted-foreground">Promote to next phase / Funded</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedAction("freeze_toggle")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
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
                    {isFrozen ? "Restore trading execution" : "Halt order placement immediately"}
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Custom Days input when Extend Trading Days selected */}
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

          {/* Mandatory Reason Code + Operator Note */}
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Mandatory Reason Code</Label>
              <Select value={reasonCode} onValueChange={setReasonCode}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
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
            <Button
              type="button"
              size="sm"
              variant={resolvedType === "disable" || resolvedType === "reset" ? "destructive" : "default"}
              className="w-full text-xs font-semibold"
              onClick={handleApply}
            >
              Execute {resolvedType === "manual_pass" ? "Manual Phase Upgrade" : resolvedType === "extend_days" ? `Extend +${extendDays} Days` : resolvedType === "disable" ? "Freeze Account" : resolvedType === "enable" ? "Unfreeze Account" : "Account Reset"}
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
