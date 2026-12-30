"use client";

/**
 * Account Configuration & Risk Control Studio (`?view=account-configuration`).
 *
 * Institutional prop-firm per-account governance workbench:
 * - Full persistent config (`account-configuration-store`) merged with live
 *   `account-interventions-store`, `manual-accounts-store`, Bridge Servers,
 *   `rules-versions-store` (grandfathered rule pinning & re-pinning),
 *   `add-on-entitlements-store`, and open positions
 * - RBAC-gated mutations (`getTradingRoleCapabilities`)
 * - All 11 manual & broker interventions exposed (`manual_pass`, `manual_fail`,
 *   `extend_days`, `balance_adjust`, `reset` w/ target balance, `disable`/`enable`,
 *   `close_only`, `flatten_all`, `group_swap`, `leverage_swap`, `dd_reset`)
 * - Field-level change diff preview dialog, cross-field validation, and
 *   mandatory audit reason for sensitive risk/commercial/broker changes
 * - Unified chronological Revision Diff & Intervention History
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import {
  Page,
  PageHeader,
  PageContent,
  MetricCard,
  EntityHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { ExplainableStateBadge } from "@/components/platform/state-explanations";
import { AccountHealthWidget } from "@/components/platform/account-health";
import { LabelWithHelp, ContextualHelp } from "@/components/platform/contextual-help";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  applyAccountIntervention,
  getAccountInterventions,
  getAccountOverride,
  useAccountInterventionsVersion,
  type AccountInterventionType,
} from "@/lib/account-interventions-store";
import {
  getAddOnProducts,
  getPurchases,
  purchaseAddOn,
  useAddOnVersion,
} from "@/lib/add-on-entitlements-store";
import {
  getRuleVersion,
  getRuleVersions,
  latestVersionFor,
  pinFor,
  repinAccount,
  resolvePinnedRules,
  useRulesVersionsVersion,
} from "@/lib/rules-versions-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  getManualAccountRecords,
  useManualAccountsVersion,
} from "@/modules/trading/manual-accounts-store";
import {
  ACCOUNT_LABELS,
  BROKER_TYPES,
  DAILY_RESET_TIMEZONES,
  DRAWDOWN_MODELS,
  EXECUTION_BOOKS,
  LEVERAGE_OPTIONS,
  PAYOUT_FREQUENCIES,
  STATUS_REASONS,
  buildAccountConfigCsvRow,
  buildAccountConfigurationSnapshot,
  computeAccountRiskHeadroom,
  computeConfigFieldDiffs,
  parseSafeLocalDatetime,
  toLocalInputValue,
  validateAccountConfigurationDraft,
  validateInterventionPayload,
  type AccountConfigData,
  type DrawdownModel,
  type ExecutionBook,
} from "@/modules/trading/account-configuration-logic";
import {
  getPersistedAccountConfig,
  revertAccountConfigurationOverrides,
  saveAccountConfiguration,
  useAccountConfigurationVersion,
} from "@/modules/trading/account-configuration-store";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Download,
  ExternalLink,
  Gauge,
  Gift,
  History,
  KeyRound,
  Link2,
  Lock,
  Percent,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Server,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Undo2,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";

function SectionCard({
  title,
  description,
  icon: Icon,
  defaultOpen = false,
  badge,
  children,
}: {
  title: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-lg border bg-card"
    >
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 p-4 text-start hover:bg-muted/30">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-foreground">{title}</p>
              {badge}
            </div>
            {description ? (
              <p className="text-xs text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <Separator />
        <div className="p-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">
        {label}
        {hint ? (
          <ContextualHelp label={typeof label === "string" ? label : "Info"}>
            {hint}
          </ContextualHelp>
        ) : null}
      </Label>
      {children}
    </div>
  );
}

function ReadonlyField({
  label,
  value,
  mono,
}: {
  label: React.ReactNode;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <div
        className={cn(
          "flex h-9 items-center rounded-md border border-input bg-muted/30 px-3 text-sm",
          mono && "font-mono text-xs",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function FlagRow({
  checked,
  disabled,
  onCheckedChange,
  label,
  description,
}: {
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (v: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <label
      htmlFor={`flag-${label}`}
      className={cn(
        "flex items-start gap-2 rounded-md border bg-muted/20 p-3",
        disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:bg-muted/40",
      )}
    >
      <Checkbox
        id={`flag-${label}`}
        disabled={disabled}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className="mt-0.5"
      />
      <div className="space-y-0.5">
        <p className="text-xs font-mono font-medium text-foreground">{label}</p>
        <p className="text-[11px] text-muted-foreground">{description}</p>
      </div>
    </label>
  );
}

const INTERVENTION_LABELS: Record<AccountInterventionType, string> = {
  manual_pass: "Manual Pass",
  manual_fail: "Manual Fail",
  reset: "Account Reset",
  extend_days: "Extend Days",
  balance_adjust: "Balance Adjustment",
  disable: "Disable Account",
  enable: "Re-enable Account",
  close_only: "Toggle Close-Only Mode",
  flatten_all: "Flatten All Open Positions",
  group_swap: "Swap Server Group",
  leverage_swap: "Swap Leverage",
  dd_reset: "Reset Daily DD / HWM",
  sync_bridge: "Bridge Synced",
  resend_credentials: "Credentials Resent",
  save_config: "Config Saved",
};

export function AccountConfigurationPage() {
  const { runtime, router, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const actor = user?.name ?? user?.email ?? "Operator";
  const accountIdParam = router.params.id;
  const currency = runtime.tenant?.currency ?? "USD";

  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canEdit = caps.canWriteAccounts;
  const canIntervene = caps.canIntervenePositions;
  const canExport = caps.canExportAccounts;

  const interventionsVersion = useAccountInterventionsVersion();
  const configVersion = useAccountConfigurationVersion();
  const manualVersion = useManualAccountsVersion();
  const addOnVersion = useAddOnVersion();
  const rulesVersion = useRulesVersionsVersion();

  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const bridgeServers = useMemo(() => getBridgeServers(), []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const effectiveAccountId = selectedId ?? accountIdParam ?? accounts[0]?.id;

  const account = useMemo(
    () => accounts.find((a) => a.id === effectiveAccountId) ?? accounts[0],
    [accounts, effectiveAccountId],
  );

  const snapshot = useMemo(() => {
    void interventionsVersion;
    void configVersion;
    void manualVersion;
    if (!account) return null;
    const trader = traders.find((t) => t.id === account.traderId);
    const manualRecord = getManualAccountRecords(tid).find(
      (r) => r.account.id === account.id,
    );
    const interventionOverride = getAccountOverride(account.id);
    const persistedConfig = getPersistedAccountConfig(tid, account.id);

    return buildAccountConfigurationSnapshot({
      account,
      trader,
      bridgeServers,
      manualRecord,
      interventionOverride,
      persistedConfig,
      positions,
    });
  }, [
    account,
    traders,
    bridgeServers,
    positions,
    tid,
    interventionsVersion,
    configVersion,
    manualVersion,
  ]);

  const interventions = useMemo(() => {
    void interventionsVersion;
    return account ? getAccountInterventions(account.id) : [];
  }, [account, interventionsVersion]);

  const accountPurchases = useMemo(() => {
    void addOnVersion;
    return account ? getPurchases({ accountId: account.id }) : [];
  }, [account, addOnVersion]);

  const enabledAddOns = useMemo(() => {
    void addOnVersion;
    return getAddOnProducts().filter((p) => p.enabled);
  }, [addOnVersion]);

  const ruleVersions = useMemo(() => {
    void rulesVersion;
    return getRuleVersions();
  }, [rulesVersion]);

  const currentPinInfo = useMemo(() => {
    void rulesVersion;
    if (!account) return { pin: undefined, pinnedVersion: undefined, latest: null };
    const pin = pinFor(account.id);
    const pinnedVersion = pin ? getRuleVersion(pin.ruleVersionId) : undefined;
    const latest = latestVersionFor(account.phaseConfigId);
    return { pin, pinnedVersion, latest };
  }, [account, rulesVersion]);

  const orderOptions = useMemo(() => {
    if (!snapshot) return [];
    const base = [snapshot.config.order];
    const seedNum = Number(snapshot.login.replace(/\D/g, "").slice(-4)) || 1000;
    for (let i = 0; i < 4; i += 1) {
      const candidate = `ORD-${10000 + ((seedNum + i * 137) % 9999)}`;
      if (!base.includes(candidate)) base.push(candidate);
    }
    return base;
  }, [snapshot]);

  const [draft, setDraft] = useState<AccountConfigData | null>(null);
  const activeDraft = draft ?? snapshot?.config ?? null;

  const update = <K extends keyof AccountConfigData>(
    key: K,
    value: AccountConfigData[K],
  ) => {
    if (!snapshot) return;
    setDraft((prev) => ({ ...(prev ?? snapshot.config), [key]: value }));
  };

  const handleSelectAccount = (nextId: string) => {
    setSelectedId(nextId);
    setDraft(null);
  };

  // Dialog states
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveReason, setSaveReason] = useState("");
  const [revertDialogOpen, setRevertDialogOpen] = useState(false);
  const [revertReason, setRevertReason] = useState("");

  const [pendingAction, setPendingAction] = useState<AccountInterventionType | null>(
    null,
  );
  const [actionReason, setActionReason] = useState("");
  const [adjustDelta, setAdjustDelta] = useState("250");
  const [extendDaysInput, setExtendDaysInput] = useState("14");
  const [resetBalanceInput, setResetBalanceInput] = useState("");
  const [targetServerGroup, setTargetServerGroup] = useState("");
  const [targetLeverage, setTargetLeverage] = useState("100");
  const [interventionError, setInterventionError] = useState<string | null>(null);

  const [repinDialogOpen, setRepinDialogOpen] = useState(false);
  const [repinTargetVersionId, setRepinTargetVersionId] = useState("");
  const [repinReason, setRepinReason] = useState("");

  const [addOnDialogOpen, setAddOnDialogOpen] = useState(false);
  const [selectedAddOnId, setSelectedAddOnId] = useState("");
  const [addOnRef, setAddOnRef] = useState("");

  const unsavedDiffs = useMemo(() => {
    if (!snapshot || !activeDraft) return [];
    return computeConfigFieldDiffs(snapshot.config, activeDraft);
  }, [snapshot, activeDraft]);

  const draftHeadroom = useMemo(() => {
    if (!snapshot || !activeDraft) return null;
    return computeAccountRiskHeadroom({
      initialBalance: snapshot.initialBalance,
      dailyLossLimitPct: activeDraft.dailyLossLimitPct,
      maxDrawdownPct: activeDraft.maxDrawdownPct,
      profitTargetPct: activeDraft.profitTargetPct,
      dailyDrawdownAmount: snapshot.dailyDrawdownAmount,
      globalDrawdownAmount: snapshot.globalDrawdownAmount,
      effectivePnl: snapshot.effectivePnl,
    });
  }, [snapshot, activeDraft]);

  const validationPreview = useMemo(() => {
    if (!snapshot || !activeDraft) return null;
    return validateAccountConfigurationDraft(activeDraft, snapshot.config, saveReason);
  }, [snapshot, activeDraft, saveReason]);

  const weekendEntitled = accountPurchases.some(
    (p) => p.entitlementType === "weekend-trading" && p.status === "active",
  );
  const expressPayoutEntitled = accountPurchases.some(
    (p) => p.entitlementType === "express-payout" && p.status === "active",
  );

  if (!account || !snapshot || !activeDraft || !draftHeadroom) {
    return (
      <Page>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("trading-accounts")}
          className="w-fit"
        >
          <ArrowLeft className="me-1 h-4 w-4" /> Back
        </Button>
        <p className="text-muted-foreground">Account not found.</p>
      </Page>
    );
  }

  const runDirectAction = (
    type: "sync_bridge" | "resend_credentials",
    summary: string,
    title: string,
  ) => {
    const res = applyAccountIntervention({
      accountId: account.id,
      login: account.login,
      currentPhase: snapshot.effectivePhase,
      type,
      reason: summary,
      actor,
    });
    if (!res.ok) return;
    recordAudit({
      action: title,
      entity: "account",
      entityId: account.id,
      summary,
      severity: "info",
      module: "trading",
    });
    toast({ title, description: summary });
  };

  const openInterventionDialog = (type: AccountInterventionType) => {
    setActionReason("");
    setInterventionError(null);
    setResetBalanceInput(String(snapshot.initialBalance));
    setTargetServerGroup(activeDraft.managerGroup);
    const parsedLev = Number(activeDraft.leverage.split(":")[1] ?? "100");
    setTargetLeverage(Number.isFinite(parsedLev) && parsedLev > 0 ? String(parsedLev) : "100");
    setPendingAction(type);
  };

  const submitIntervention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAction) return;

    const deltaNum = pendingAction === "balance_adjust" ? Number(adjustDelta) : undefined;
    const daysNum = pendingAction === "extend_days" ? Number(extendDaysInput) : undefined;
    const resetNum =
      pendingAction === "reset" && resetBalanceInput.trim().length > 0
        ? Number(resetBalanceInput)
        : undefined;
    const levNum = pendingAction === "leverage_swap" ? Number(targetLeverage) : undefined;

    const check = validateInterventionPayload(pendingAction, {
      reason: actionReason,
      deltaUsd: deltaNum,
      extendDays: daysNum,
      serverGroup: targetServerGroup,
      leverage: levNum,
      resetBalanceToUsd: resetNum,
    });
    if (!check.valid) {
      setInterventionError(check.error);
      return;
    }

    const res = applyAccountIntervention({
      accountId: account.id,
      login: account.login,
      currentPhase: snapshot.effectivePhase,
      type: pendingAction,
      reason: actionReason,
      actor,
      deltaUsd: deltaNum,
      extendDays: daysNum,
      resetBalanceToUsd: resetNum,
      serverGroup: pendingAction === "group_swap" ? targetServerGroup.trim() : undefined,
      leverage: levNum,
      closeOnly: pendingAction === "close_only" ? !snapshot.closeOnlyActive : undefined,
    });
    if (!res.ok) {
      setInterventionError(res.error);
      return;
    }

    const label = INTERVENTION_LABELS[pendingAction];
    recordAudit({
      action: label,
      entity: "account",
      entityId: account.id,
      summary: `${label} on login #${account.login}: ${actionReason.trim()}`,
      severity:
        pendingAction === "manual_fail" ||
        pendingAction === "disable" ||
        pendingAction === "reset" ||
        pendingAction === "flatten_all"
          ? "warning"
          : "info",
      module: "trading",
    });
    toast({
      title: `${label} recorded`,
      description: `Login #${account.login} updated and logged in audit trail.`,
      variant:
        pendingAction === "manual_fail" || pendingAction === "disable"
          ? "destructive"
          : "default",
    });
    setPendingAction(null);
    setActionReason("");
    setInterventionError(null);
    setDraft(null);
  };

  const handleConfirmSave = () => {
    if (!validationPreview || !validationPreview.valid) return;
    saveAccountConfiguration({
      tenantId: tid,
      accountId: account.id,
      login: account.login,
      currentPhase: snapshot.effectivePhase,
      actor,
      reason: saveReason.trim(),
      nextConfig: activeDraft,
      diffs: validationPreview.diffs,
    });
    setSaveDialogOpen(false);
    setSaveReason("");
    setDraft(null);
    toast({
      title: "Account configuration saved",
      description: `Persisted ${validationPreview.diffs.length} change(s) for login #${account.login}.`,
    });
  };

  const handleConfirmRevert = () => {
    revertAccountConfigurationOverrides({
      tenantId: tid,
      accountId: account.id,
      login: account.login,
      actor,
      reason: revertReason.trim(),
    });
    setRevertDialogOpen(false);
    setRevertReason("");
    setDraft(null);
    toast({
      title: "Overrides reverted",
      description: `Login #${account.login} restored to baseline defaults.`,
    });
  };

  const handleConfirmRepin = () => {
    if (!repinTargetVersionId || repinReason.trim().length < 5) return;
    // Ensure pin exists before calling repinAccount
    resolvePinnedRules(account.id, account.phaseConfigId, account.login);
    repinAccount(account.id, repinTargetVersionId, repinReason.trim());
    setRepinDialogOpen(false);
    setRepinReason("");
    toast({
      title: "Rule version re-pinned",
      description: `Updated rule version pin for #${account.login}.`,
    });
  };

  const handleConfirmGrantAddOn = () => {
    if (!selectedAddOnId) return;
    const purchase = purchaseAddOn(account.traderId, account.id, selectedAddOnId, {
      paymentReference: addOnRef.trim() || `admin-grant-${account.login}`,
      actor,
    });
    setAddOnDialogOpen(false);
    setAddOnRef("");
    if (purchase) {
      toast({
        title: "Add-on entitlement active",
        description: `${purchase.addOnName} applied to #${account.login}.`,
      });
    } else {
      toast({
        title: "Could not grant add-on",
        description: "Selected product is disabled or unavailable.",
        variant: "destructive",
      });
    }
  };

  const isGrandfathered =
    currentPinInfo.pinnedVersion &&
    currentPinInfo.latest &&
    currentPinInfo.pinnedVersion.version < currentPinInfo.latest.version;

  return (
    <Page>
      {/* Top navigation & account selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("account-workspace", { id: account.id })}
          >
            <ArrowLeft className="me-1 h-4 w-4" /> Workspace
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => navigate("trading-credentials", { account: account.id })}
          >
            <KeyRound className="me-1 h-3 w-3" /> Credentials
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => navigate("account-pauses")}
          >
            Pauses
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => navigate("account-ip-addresses")}
          >
            IP Forensics
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => navigate("account-provisioning")}
          >
            Provisioning
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">
            Inspect Account
          </Label>
          <Select value={account.id} onValueChange={handleSelectAccount}>
            <SelectTrigger
              className="h-8 w-[270px] text-xs"
              aria-label="Switch trading account"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  #{a.login} — {a.traderName} ({a.platform})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <PageHeader
        title="Account Configuration & Risk Control Studio"
        description="Persistent commercial terms, drawdown engine rules, trading policies, broker routing, rule version pinning, and live interventions."
        icon={Settings2}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {snapshot.hasCustomOverrides && canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRevertReason("");
                  setRevertDialogOpen(true);
                }}
                className="gap-1.5"
              >
                <Undo2 className="h-3.5 w-3.5" /> Revert Overrides
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={!canExport}
              onClick={() => {
                const row = buildAccountConfigCsvRow(snapshot);
                exportToCsv(
                  [row],
                  [
                    { key: "login", header: "Login", value: (r) => r.login },
                    { key: "trader", header: "Trader", value: (r) => r.trader },
                    { key: "platform", header: "Platform", value: (r) => r.platform },
                    { key: "phase", header: "Phase", value: (r) => r.phase },
                    { key: "status", header: "Status", value: (r) => r.status },
                    { key: "closeOnly", header: "Close Only", value: (r) => r.closeOnly },
                    { key: "initialBalance", header: "Initial Balance", value: (r) => r.initialBalance },
                    { key: "effectiveBalance", header: "Effective Balance", value: (r) => r.effectiveBalance },
                    { key: "effectiveEquity", header: "Effective Equity", value: (r) => r.effectiveEquity },
                    { key: "profitSplit", header: "Profit Split (%)", value: (r) => r.profitSplit },
                    { key: "payoutFrequency", header: "Payout Frequency", value: (r) => r.payoutFrequency },
                    { key: "drawdownModel", header: "Drawdown Model", value: (r) => r.drawdownModel },
                    { key: "dailyLossLimitPct", header: "Daily Loss Limit (%)", value: (r) => r.dailyLossLimitPct },
                    { key: "maxDrawdownPct", header: "Max Drawdown (%)", value: (r) => r.maxDrawdownPct },
                    { key: "profitTargetPct", header: "Profit Target (%)", value: (r) => r.profitTargetPct },
                    { key: "consistencyCapPct", header: "Consistency Cap (%)", value: (r) => r.consistencyCapPct },
                    { key: "allowNewsTrading", header: "News Trading", value: (r) => r.allowNewsTrading },
                    { key: "allowWeekendHolding", header: "Weekend Holding", value: (r) => r.allowWeekendHolding },
                    { key: "allowExpertAdvisors", header: "EAs Allowed", value: (r) => r.allowExpertAdvisors },
                    { key: "swapFree", header: "Swap Free", value: (r) => r.swapFree },
                    { key: "executionBook", header: "Execution Book", value: (r) => r.executionBook },
                    { key: "brokerServer", header: "Broker Server", value: (r) => r.brokerServer },
                    { key: "managerGroup", header: "Manager Group", value: (r) => r.managerGroup },
                    { key: "leverage", header: "Leverage", value: (r) => r.leverage },
                  ],
                  `account-config-${account.login}-${Date.now()}.csv`,
                );
                recordAudit({
                  action: "Exported account configuration CSV",
                  entity: "account",
                  entityId: account.id,
                  module: "trading",
                  summary: `Exported configuration snapshot for login #${account.login}.`,
                  severity: "info",
                });
                toast({
                  title: "Configuration exported",
                  description: `Saved snapshot for #${account.login}.`,
                });
              }}
              className="gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      {/* RBAC Guardrail Banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs",
          canEdit
            ? "border-sky-500/30 bg-sky-500/5 text-foreground"
            : "border-amber-500/40 bg-amber-500/10 text-foreground",
        )}
      >
        <div className="flex items-center gap-2">
          {canEdit ? (
            <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          ) : (
            <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          )}
          <span>
            {canEdit ? (
              <>
                <strong>Audited configuration mode.</strong> Risk, commercial, and broker overrides require a reason and write field-level revision diffs.
              </>
            ) : (
              <>
                <strong>Read-only mode.</strong> Your role lacks <code>account.write</code> permission — configuration fields and interventions are locked.
              </>
            )}
          </span>
        </div>
        {unsavedDiffs.length > 0 && (
          <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px]">
            {unsavedDiffs.length} unsaved change(s)
          </Badge>
        )}
      </div>

      {/* Entity Header */}
      <EntityHeader
        title={`Login #${snapshot.login}`}
        subtitle={`${snapshot.traderName} · ${snapshot.platform} · ${snapshot.effectivePhase} · ${activeDraft.brokerServer}`}
        badges={
          <>
            <Badge variant="outline" className="text-[10px]">
              {snapshot.accountType}
            </Badge>
            <ExplainableStateBadge
              status={snapshot.effectiveStatus}
              entityType="account"
            />
            <StatusBadge tone={snapshot.source === "Webhook" ? "info" : "muted"}>
              {snapshot.source}
            </StatusBadge>
            <StatusBadge tone="default">{activeDraft.accountLabel}</StatusBadge>
            {snapshot.closeOnlyActive && (
              <Badge variant="destructive" className="text-[10px]">
                Close-Only
              </Badge>
            )}
            {activeDraft.drawdownLocked && (
              <Badge
                variant="outline"
                className="border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[10px]"
              >
                <Lock className="me-1 h-2.5 w-2.5" /> DD Locked
              </Badge>
            )}
            {currentPinInfo.pinnedVersion && (
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  isGrandfathered
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                )}
              >
                Rules v{currentPinInfo.pinnedVersion.version}
                {isGrandfathered ? " (Grandfathered)" : ""}
              </Badge>
            )}
            {snapshot.hasCustomOverrides && (
              <Badge variant="secondary" className="text-[10px]">
                Custom Overrides
              </Badge>
            )}
          </>
        }
      />

      {/* 5-Card KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <MetricCard
          label="Effective Equity"
          value={formatCurrency(snapshot.effectiveEquity, currency)}
          deltaLabel={`Initial ${formatCurrency(snapshot.initialBalance, currency)}`}
          icon={Wallet}
        />
        <MetricCard
          label="Effective Balance"
          value={formatCurrency(snapshot.effectiveBalance, currency)}
          deltaLabel={`${snapshot.openPositionsCount} open pos · ${snapshot.openLotsTotal} lots`}
          icon={CircleDollarSign}
        />
        <MetricCard
          label="Net P&L"
          value={`${snapshot.effectivePnl >= 0 ? "+" : ""}${formatCurrency(snapshot.effectivePnl, currency)}`}
          deltaLabel={`Floating ${snapshot.floatingPnlUsd >= 0 ? "+" : ""}${formatCurrency(snapshot.floatingPnlUsd, currency)}`}
          tone={snapshot.effectivePnl >= 0 ? "positive" : "negative"}
          icon={snapshot.effectivePnl >= 0 ? TrendingUp : TrendingDown}
        />
        <MetricCard
          label="Max DD Buffer"
          value={formatCurrency(draftHeadroom.maxRemainingUsd, currency)}
          deltaLabel={`${draftHeadroom.maxUsedPct}% of ${activeDraft.maxDrawdownPct}% used`}
          tone={
            draftHeadroom.healthGrade === "critical"
              ? "negative"
              : draftHeadroom.healthGrade === "caution"
                ? "warning"
                : "default"
          }
          icon={Percent}
        />
        <MetricCard
          label="Days Remaining"
          value={snapshot.daysRemaining === null ? "∞" : `${snapshot.daysRemaining}`}
          deltaLabel={
            snapshot.extendedDays > 0
              ? `+${snapshot.extendedDays}d extended`
              : snapshot.daysRemaining === null
                ? "No time limit"
                : "Until expiry"
          }
          icon={CalendarClock}
          tone={
            snapshot.daysRemaining === null
              ? "default"
              : snapshot.daysRemaining <= 7
                ? "negative"
                : snapshot.daysRemaining <= 14
                  ? "warning"
                  : "default"
          }
        />
      </div>

      {/* Live Account Health Widget (synced with draft limits!) */}
      <div className="rounded-lg border bg-card p-4">
        <AccountHealthWidget
          dailyLoss={{
            current: snapshot.dailyDrawdownAmount,
            limit: draftHeadroom.dailyLimitUsd,
          }}
          maxDrawdown={{
            current: snapshot.globalDrawdownAmount,
            limit: draftHeadroom.maxLimitUsd,
          }}
          profitTarget={{
            current: Math.max(0, snapshot.effectivePnl),
            limit: draftHeadroom.profitTargetUsd,
          }}
          accountBalance={snapshot.effectiveBalance}
        />
      </div>

      {/* Manual Lifecycle & Broker Interventions Console */}
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">
              Lifecycle & Broker Risk Interventions
            </p>
            <p className="text-xs text-muted-foreground">
              Every action requires a mandatory audit reason (&ge;5 chars) and writes to the immutable intervention and lifecycle log.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("manual_pass")}
              className="gap-1.5 text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Manual Pass
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("manual_fail")}
              className="gap-1.5 text-xs"
            >
              <XCircle className="h-3.5 w-3.5 text-rose-600" /> Manual Fail
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("extend_days")}
              className="gap-1.5 text-xs"
            >
              <CalendarClock className="h-3.5 w-3.5" /> Extend Days
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("balance_adjust")}
              className="gap-1.5 text-xs"
            >
              <PlusCircle className="h-3.5 w-3.5" /> Adjust Balance
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("reset")}
              className="gap-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Account
            </Button>
            <Button
              size="sm"
              variant={snapshot.effectiveStatus === "disabled" ? "default" : "destructive"}
              disabled={!canEdit}
              onClick={() =>
                openInterventionDialog(
                  snapshot.effectiveStatus === "disabled" ? "enable" : "disable",
                )
              }
              className="gap-1.5 text-xs"
            >
              <Ban className="h-3.5 w-3.5" />
              {snapshot.effectiveStatus === "disabled" ? "Re-enable" : "Disable"}
            </Button>
          </div>
        </div>

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Broker Execution Controls
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant={snapshot.closeOnlyActive ? "default" : "outline"}
              disabled={!canIntervene}
              onClick={() => openInterventionDialog("close_only")}
              className="gap-1.5 text-xs"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {snapshot.closeOnlyActive ? "Lift Close-Only" : "Set Close-Only"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canIntervene || snapshot.openPositionsCount === 0}
              onClick={() => openInterventionDialog("flatten_all")}
              className="gap-1.5 text-xs"
            >
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Flatten Positions ({snapshot.openPositionsCount})
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("group_swap")}
              className="gap-1.5 text-xs"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" /> Swap Group
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => openInterventionDialog("leverage_swap")}
              className="gap-1.5 text-xs"
            >
              <Gauge className="h-3.5 w-3.5" /> Swap Leverage
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canIntervene}
              onClick={() => openInterventionDialog("dd_reset")}
              className="gap-1.5 text-xs"
            >
              <Activity className="h-3.5 w-3.5" /> Reset Daily DD / HWM
            </Button>
          </div>
        </div>
      </div>

      <PageContent className="gap-4">
        {/* Section 1 — Commercial, Schedule & Payout Terms */}
        <SectionCard
          title="Commercial, Schedule & Payout Terms"
          description="Trading window, profit split, payout cadence, linked order, and account classification."
          icon={Settings2}
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ReadonlyField
              label={
                <LabelWithHelp help="Trader's email on file. Edit from the trader profile.">
                  User email
                </LabelWithHelp>
              }
              value={snapshot.userEmail}
            />
            <ReadonlyField label="Effective phase" value={snapshot.effectivePhase} />
            <Field label="Start date">
              <Input
                type="datetime-local"
                disabled={!canEdit}
                value={toLocalInputValue(activeDraft.startDate)}
                onChange={(e) =>
                  update(
                    "startDate",
                    parseSafeLocalDatetime(e.target.value, activeDraft.startDate),
                  )
                }
                className="h-9 text-xs"
              />
            </Field>
            <Field label="End date">
              <div className="flex gap-1.5">
                <Input
                  type="datetime-local"
                  disabled={!canEdit}
                  value={toLocalInputValue(activeDraft.endDate)}
                  onChange={(e) =>
                    update(
                      "endDate",
                      parseSafeLocalDatetime(e.target.value, ""),
                    )
                  }
                  className="h-9 flex-1 text-xs"
                />
                {canEdit && activeDraft.endDate && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 px-2 text-[11px]"
                    onClick={() => update("endDate", "")}
                  >
                    Clear
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                Leave empty for accounts without time limits (e.g. Funded).
              </p>
            </Field>
            <Field label="Profit split (%)">
              <Input
                type="number"
                disabled={!canEdit}
                min={0}
                max={100}
                value={activeDraft.profitSplit}
                onChange={(e) => update("profitSplit", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Payout frequency">
              <Select
                disabled={!canEdit}
                value={activeDraft.payoutFrequency}
                onValueChange={(v) => update("payoutFrequency", v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYOUT_FREQUENCIES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="First withdrawal delay">
              <Input
                disabled={!canEdit}
                value={activeDraft.firstWithdrawalDelay}
                onChange={(e) => update("firstWithdrawalDelay", e.target.value)}
                className="h-9 text-xs"
              />
              {expressPayoutEntitled && (
                <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                  Express Payout add-on active — standard wait window waived.
                </p>
              )}
            </Field>
            <Field label="Linked order">
              <div className="flex gap-1.5">
                <Select
                  disabled={!canEdit}
                  value={activeDraft.order}
                  onValueChange={(v) => update("order", v)}
                >
                  <SelectTrigger className="h-9 flex-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {orderOptions.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 px-2"
                  onClick={() => navigate("orders")}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Field>
            <Field label="Next withdrawal date">
              <Input
                type="datetime-local"
                disabled={!canEdit}
                value={toLocalInputValue(activeDraft.nextWithdrawalDate)}
                onChange={(e) =>
                  update(
                    "nextWithdrawalDate",
                    parseSafeLocalDatetime(
                      e.target.value,
                      activeDraft.nextWithdrawalDate,
                    ),
                  )
                }
                className="h-9 text-xs"
              />
            </Field>
            <ReadonlyField label="Source" value={snapshot.source} />
            <Field label="Account label">
              <Select
                disabled={!canEdit}
                value={activeDraft.accountLabel}
                onValueChange={(v) => update("accountLabel", v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_LABELS.map((l) => (
                    <SelectItem key={l} value={l}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Link2 className="h-3 w-3" />
            <span>
              Email linked to trader record —{" "}
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => navigate("trader-detail", { id: account.traderId })}
              >
                open trader profile
              </button>
              .
            </span>
          </div>
        </SectionCard>

        {/* Section 2 — Drawdown Engine & Risk Rule Overrides */}
        <SectionCard
          title="Drawdown Engine & Risk Rule Overrides"
          description="Live effective balances paired with editable drawdown mechanics, consistency cap, trading day rules, and lot caps."
          icon={Wallet}
          defaultOpen={true}
        >
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ReadonlyField
              label="Initial Balance"
              value={formatCurrency(snapshot.initialBalance, currency)}
              mono
            />
            <ReadonlyField
              label="Effective Balance"
              value={formatCurrency(snapshot.effectiveBalance, currency)}
              mono
            />
            <ReadonlyField
              label="Daily DD Used / Limit"
              value={`${formatCurrency(snapshot.dailyDrawdownAmount, currency)} / ${formatCurrency(draftHeadroom.dailyLimitUsd, currency)}`}
              mono
            />
            <ReadonlyField
              label="Max DD Used / Limit"
              value={`${formatCurrency(snapshot.globalDrawdownAmount, currency)} / ${formatCurrency(draftHeadroom.maxLimitUsd, currency)}`}
              mono
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Drawdown model">
              <Select
                disabled={!canEdit}
                value={activeDraft.drawdownModel}
                onValueChange={(v) => update("drawdownModel", v as DrawdownModel)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DRAWDOWN_MODELS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                {DRAWDOWN_MODELS.find((m) => m.value === activeDraft.drawdownModel)?.description}
              </p>
            </Field>
            <Field label="Daily loss limit (%)">
              <Input
                type="number"
                step="0.1"
                disabled={!canEdit}
                min={0.1}
                max={50}
                value={activeDraft.dailyLossLimitPct}
                onChange={(e) => update("dailyLossLimitPct", Number(e.target.value))}
                className="h-9 text-xs"
              />
              <p className="text-[10px] text-muted-foreground">
                Buffer remaining: {formatCurrency(draftHeadroom.dailyRemainingUsd, currency)}
              </p>
            </Field>
            <Field label="Max drawdown (%)">
              <Input
                type="number"
                step="0.1"
                disabled={!canEdit}
                min={0.1}
                max={100}
                value={activeDraft.maxDrawdownPct}
                onChange={(e) => update("maxDrawdownPct", Number(e.target.value))}
                className="h-9 text-xs"
              />
              <p className="text-[10px] text-muted-foreground">
                Buffer remaining: {formatCurrency(draftHeadroom.maxRemainingUsd, currency)}
              </p>
            </Field>
            <Field label="Profit target (%)">
              <Input
                type="number"
                step="0.1"
                disabled={!canEdit}
                min={0}
                max={100}
                value={activeDraft.profitTargetPct}
                onChange={(e) => update("profitTargetPct", Number(e.target.value))}
                className="h-9 text-xs"
              />
              <p className="text-[10px] text-muted-foreground">
                Target USD: {formatCurrency(draftHeadroom.profitTargetUsd, currency)}
              </p>
            </Field>
            <Field label="Daily reset timezone">
              <Select
                disabled={!canEdit}
                value={activeDraft.dailyResetTimezone}
                onValueChange={(v) => update("dailyResetTimezone", v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAILY_RESET_TIMEZONES.map((tz) => (
                    <SelectItem key={tz} value={tz}>
                      {tz}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Consistency cap (% best day, 0 = off)">
              <Input
                type="number"
                disabled={!canEdit}
                min={0}
                max={100}
                value={activeDraft.consistencyCapPct}
                onChange={(e) => update("consistencyCapPct", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Min trading days">
              <Input
                type="number"
                disabled={!canEdit}
                min={0}
                max={365}
                value={activeDraft.minTradingDays}
                onChange={(e) => update("minTradingDays", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Inactivity window (days, 0 = off)">
              <Input
                type="number"
                disabled={!canEdit}
                min={0}
                max={365}
                value={activeDraft.inactivityDays}
                onChange={(e) => update("inactivityDays", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Max open lots / Max positions">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  min={0.1}
                  max={1000}
                  value={activeDraft.maxOpenLots}
                  onChange={(e) => update("maxOpenLots", Number(e.target.value))}
                  className="h-9 text-xs"
                  aria-label="Max open lots"
                />
                <Input
                  type="number"
                  disabled={!canEdit}
                  min={1}
                  max={500}
                  value={activeDraft.maxOpenPositions}
                  onChange={(e) => update("maxOpenPositions", Number(e.target.value))}
                  className="h-9 text-xs"
                  aria-label="Max open positions"
                />
              </div>
            </Field>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">HWM lock at initial balance</div>
                <div className="text-[10px] text-muted-foreground">
                  Stops trailing drawdown once equity clears starting balance
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.hwmLockAtInitial}
                onCheckedChange={(v) => update("hwmLockAtInitial", v)}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">Drawdown locked</div>
                <div className="text-[10px] text-muted-foreground">
                  Freeze daily drawdown window (no midnight reset)
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.drawdownLocked}
                onCheckedChange={(v) => update("drawdownLocked", v)}
              />
            </label>
          </div>
        </SectionCard>

        {/* Section 3 — Trading Policy, Rule Version Pin & Add-On Entitlements */}
        <SectionCard
          title="Trading Policy, Rule Pin & Entitlements"
          description="News embargo, weekend holding, EAs, execution book routing, grandfathered rule pin, and active add-ons."
          icon={ShieldCheck}
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">Allow news trading</div>
                <div className="text-[10px] text-muted-foreground">
                  High-impact red-folder events
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.allowNewsTrading}
                onCheckedChange={(v) => update("allowNewsTrading", v)}
              />
            </label>
            <Field label="News embargo window (min)">
              <Input
                type="number"
                disabled={!canEdit || activeDraft.allowNewsTrading}
                min={0}
                max={60}
                value={activeDraft.newsEmbargoMinutes}
                onChange={(e) => update("newsEmbargoMinutes", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">
                  Weekend holding
                  {weekendEntitled && (
                    <Badge variant="outline" className="ms-1.5 border-emerald-500/40 text-emerald-600 text-[9px]">
                      Add-On Active
                    </Badge>
                  )}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Hold positions past Friday close
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.allowWeekendHolding}
                onCheckedChange={(v) => update("allowWeekendHolding", v)}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">Allow EAs / Bots</div>
                <div className="text-[10px] text-muted-foreground">
                  Automated trading terminals
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.allowExpertAdvisors}
                onCheckedChange={(v) => update("allowExpertAdvisors", v)}
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
              <div>
                <div className="font-medium text-foreground">Swap-Free (Islamic)</div>
                <div className="text-[10px] text-muted-foreground">
                  Disable overnight rollover swaps
                </div>
              </div>
              <Switch
                disabled={!canEdit}
                checked={activeDraft.swapFree}
                onCheckedChange={(v) => update("swapFree", v)}
              />
            </label>
            <Field label="Min trade duration (sec)">
              <Input
                type="number"
                disabled={!canEdit}
                min={0}
                max={3600}
                value={activeDraft.minTradeDurationSec}
                onChange={(e) => update("minTradeDurationSec", Number(e.target.value))}
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Execution book routing">
              <Select
                disabled={!canEdit}
                value={activeDraft.executionBook}
                onValueChange={(v) => update("executionBook", v as ExecutionBook)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXECUTION_BOOKS.map((book) => (
                    <SelectItem key={book} value={book}>
                      {book}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {/* Connected Sub-Panels: Rule Version Pin + Add-On Entitlements */}
          <div className="mt-4 grid gap-3 border-t pt-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Pinned Rule Version
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {currentPinInfo.pinnedVersion
                      ? `Pinned to Rules v${currentPinInfo.pinnedVersion.version}${
                          currentPinInfo.latest
                            ? ` (Latest: v${currentPinInfo.latest.version})`
                            : ""
                        }`
                      : currentPinInfo.latest
                        ? `Unpinned — will bind to Rules v${currentPinInfo.latest.version}`
                        : "No published rule versions available"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  disabled={!canEdit || ruleVersions.length === 0}
                  onClick={() => {
                    setRepinTargetVersionId(
                      currentPinInfo.latest?.id ?? ruleVersions[0]?.id ?? "",
                    );
                    setRepinReason("");
                    setRepinDialogOpen(true);
                  }}
                >
                  Re-pin
                </Button>
              </div>
              {currentPinInfo.pin?.repinnedBy && (
                <p className="text-[10px] text-muted-foreground">
                  Last re-pinned by {currentPinInfo.pin.repinnedBy} on{" "}
                  {currentPinInfo.pin.pinnedAt.slice(0, 10)}
                </p>
              )}
            </div>

            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Gift className="h-3.5 w-3.5 text-primary" />
                    Add-On Entitlements ({accountPurchases.length})
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Active perks enforced at payout & pre-trade gates
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  disabled={!canEdit || enabledAddOns.length === 0}
                  onClick={() => {
                    setSelectedAddOnId(enabledAddOns[0]?.id ?? "");
                    setAddOnRef("");
                    setAddOnDialogOpen(true);
                  }}
                >
                  Grant Add-On
                </Button>
              </div>
              {accountPurchases.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No add-ons attached to this account yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {accountPurchases.map((p) => (
                    <Badge key={p.id} variant="secondary" className="text-[10px]">
                      {p.addOnName} ({p.status})
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {/* Section 4 — Broker, Server & Bridge Routing */}
        <SectionCard
          title="Broker, Server & Bridge Routing"
          description="Live server pool assignment, manager group, leverage, and bridge sync controls."
          icon={Server}
          defaultOpen={false}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ReadonlyField label="Login" value={snapshot.login} mono />
            <Field label="Broker type">
              <Select
                disabled={!canEdit}
                value={activeDraft.brokerType}
                onValueChange={(v) => update("brokerType", v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BROKER_TYPES.map((b) => (
                    <SelectItem key={b} value={b}>
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Broker server">
              <Select
                disabled={!canEdit}
                value={activeDraft.brokerServer}
                onValueChange={(v) => update("brokerServer", v)}
              >
                <SelectTrigger className="h-9 text-xs font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(
                    new Set([
                      activeDraft.brokerServer,
                      ...bridgeServers.map((s) => s.name),
                    ]),
                  ).map((srv) => (
                    <SelectItem key={srv} value={srv}>
                      {srv}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Manager group">
              <Input
                disabled={!canEdit}
                value={activeDraft.managerGroup}
                onChange={(e) => update("managerGroup", e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </Field>
            <Field label="Leverage">
              <Select
                disabled={!canEdit}
                value={activeDraft.leverage}
                onValueChange={(v) => update("leverage", v)}
              >
                <SelectTrigger className="h-9 text-xs font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(
                    new Set([activeDraft.leverage, ...LEVERAGE_OPTIONS]),
                  ).map((lev) => (
                    <SelectItem key={lev} value={lev}>
                      {lev}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="MetaTrader account ref">
              <Input
                disabled={!canEdit}
                value={activeDraft.mtTradingAccount}
                onChange={(e) => update("mtTradingAccount", e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </Field>
            <Field label="MatchTrader account ref">
              <Input
                disabled={!canEdit}
                value={activeDraft.matchTraderTradingAccount}
                onChange={(e) =>
                  update("matchTraderTradingAccount", e.target.value)
                }
                className="h-9 font-mono text-xs"
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() =>
                runDirectAction(
                  "sync_bridge",
                  `Synchronized login #${account.login} from ${activeDraft.brokerServer} (${activeDraft.brokerType}).`,
                  "Broker bridge synchronized",
                )
              }
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Sync Bridge
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() =>
                runDirectAction(
                  "resend_credentials",
                  `Dispatched credentials for login #${account.login} to ${snapshot.userEmail}.`,
                  "Credentials resent to trader",
                )
              }
              className="gap-1.5"
            >
              <Send className="h-3.5 w-3.5" /> Resend Credentials
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate("trading-credentials", { account: account.id })}
              className="gap-1.5"
            >
              <KeyRound className="h-3.5 w-3.5" /> Open Credentials Vault
            </Button>
          </div>
        </SectionCard>

        {/* Section 5 — Account Status & Compliance Review */}
        <SectionCard
          title="Account Status & Compliance Review"
          description="Live effective status, review notes, copy-trading flag, and failure rationale."
          icon={AlertTriangle}
          defaultOpen={false}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Effective status">
              <div className="flex h-9 items-center">
                <ExplainableStateBadge
                  status={snapshot.effectiveStatus}
                  entityType="account"
                />
              </div>
            </Field>
            <Field label="Status reason">
              <Select
                disabled={!canEdit}
                value={activeDraft.statusReason}
                onValueChange={(v) => update("statusReason", v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Status finalised timestamp">
              <Input
                type="datetime-local"
                disabled={!canEdit}
                value={toLocalInputValue(activeDraft.statusFinalisedAt)}
                onChange={(e) =>
                  update(
                    "statusFinalisedAt",
                    parseSafeLocalDatetime(
                      e.target.value,
                      activeDraft.statusFinalisedAt,
                    ),
                  )
                }
                className="h-9 text-xs"
              />
            </Field>
            <Field label="Custom status reason">
              <Textarea
                disabled={!canEdit}
                rows={2}
                value={activeDraft.customStatusReason}
                onChange={(e) => update("customStatusReason", e.target.value)}
                className="text-xs"
                placeholder="Add compliance or review notes…"
              />
            </Field>
            <Field label="Copy trading detected">
              <div className="flex h-9 items-center gap-2">
                <Switch
                  disabled={!canEdit}
                  checked={activeDraft.copyTradingDetected}
                  onCheckedChange={(v) => update("copyTradingDetected", v)}
                />
                {activeDraft.copyTradingDetected ? (
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                  >
                    <AlertTriangle className="me-1 h-3 w-3" /> Flagged
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Clear
                  </Badge>
                )}
              </div>
            </Field>
            <Field label="Failed review reason">
              <Textarea
                disabled={!canEdit}
                rows={2}
                value={activeDraft.failedReviewReason}
                onChange={(e) => update("failedReviewReason", e.target.value)}
                className="text-xs"
                placeholder="Describe failure basis if rejected…"
              />
            </Field>
          </div>
        </SectionCard>

        {/* Section 6 — Public Visibility & Extra Flags */}
        <SectionCard
          title="Public Visibility & Extra Flags"
          description="Controls leaderboard and public track record exposure (non-sensitive)."
          icon={Lock}
          defaultOpen={false}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FlagRow
              disabled={!canEdit}
              checked={activeDraft.hideAccount}
              onCheckedChange={(v) => update("hideAccount", v)}
              label="HIDE_ACCOUNT"
              description="Hide this account from public leaderboards"
            />
            <FlagRow
              disabled={!canEdit}
              checked={activeDraft.publicTrackRecord}
              onCheckedChange={(v) => update("publicTrackRecord", v)}
              label="PUBLIC_TRACK_RECORD"
              description="Allow public viewing of track record"
            />
            <FlagRow
              disabled={!canEdit}
              checked={activeDraft.publicBalance}
              onCheckedChange={(v) => update("publicBalance", v)}
              label="PUBLIC_BALANCE"
              description="Allow public viewing of account balance"
            />
            <FlagRow
              disabled={!canEdit}
              checked={activeDraft.publicTradeHistory}
              onCheckedChange={(v) => update("publicTradeHistory", v)}
              label="PUBLIC_TRADE_HISTORY"
              description="Allow public viewing of trade history"
            />
            <FlagRow
              disabled={!canEdit}
              checked={activeDraft.publicLots}
              onCheckedChange={(v) => update("publicLots", v)}
              label="PUBLIC_LOTS"
              description="Allow public viewing of lot sizes"
            />
          </div>
        </SectionCard>

        {/* Sticky / Footer Change Diff & Save Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!canEdit || unsavedDiffs.length === 0}
              onClick={() => {
                setSaveReason("");
                setSaveDialogOpen(true);
              }}
              className="gap-1.5"
            >
              <Save className="h-3.5 w-3.5" />
              Review &amp; Save Changes
              {unsavedDiffs.length > 0 ? ` (${unsavedDiffs.length})` : ""}
            </Button>
            {unsavedDiffs.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDraft(null)}
              >
                Discard Draft
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {unsavedDiffs.length === 0 ? (
              <span>No unsaved edits</span>
            ) : unsavedDiffs.some((d) => d.sensitive) ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                Includes sensitive field(s) — audit reason required on save
              </span>
            ) : (
              <span>Only non-sensitive visibility/note changes</span>
            )}
          </div>
        </div>

        {/* Unified Configuration & Intervention History */}
        <SectionCard
          title={`Configuration & Intervention History (${snapshot.revisions.length + interventions.length})`}
          description="Chronological record of field-level configuration revisions and manual interventions."
          icon={History}
          defaultOpen={false}
        >
          {snapshot.revisions.length === 0 && interventions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No configuration revisions or interventions logged for this account yet.
            </p>
          ) : (
            <div className="space-y-3">
              {snapshot.revisions.map((rev) => (
                <div key={rev.id} className="rounded-md border bg-muted/20 p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        CONFIG DIFF ({rev.diffs.length})
                      </Badge>
                      <span className="font-medium text-foreground">{rev.reason}</span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {rev.actor} · {rev.at.slice(0, 16).replace("T", " ")} UTC
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rev.diffs.map((d) => (
                      <Badge key={`${rev.id}-${d.field}`} variant="secondary" className="font-mono text-[10px]">
                        {d.label}: {d.from} &rarr; {d.to}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
              {interventions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="outline" className="font-mono text-[10px] uppercase">
                      {item.type.replace(/_/g, " ")}
                    </Badge>
                    <span className="truncate text-foreground">{item.reason}</span>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {item.actor} · {item.timestamp.slice(0, 16).replace("T", " ")} UTC
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </PageContent>

      {/* Review & Save Diff Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Review &amp; Save Configuration — #{account.login}</DialogTitle>
            <DialogDescription>
              Verify every modified field before committing overrides to persistent storage.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="max-h-[220px] space-y-1.5 overflow-y-auto rounded-md border p-2.5 text-xs">
              {unsavedDiffs.map((d) => (
                <div
                  key={d.field}
                  className="flex items-center justify-between gap-2 rounded bg-muted/40 px-2 py-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-foreground">{d.label}</span>
                    {d.sensitive && (
                      <Badge variant="outline" className="border-amber-500/40 text-amber-600 text-[9px]">
                        Sensitive
                      </Badge>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {d.from} &rarr; <strong className="text-foreground">{d.to}</strong>
                  </span>
                </div>
              ))}
            </div>

            {validationPreview?.errors.length ? (
              <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                {validationPreview.errors.map((err) => (
                  <p key={err}>&bull; {err}</p>
                ))}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="save-audit-reason" className="text-xs">
                Audit Reason{" "}
                {validationPreview?.requiresReason
                  ? "(required, min 5 chars)"
                  : "(optional)"}
              </Label>
              <Textarea
                id="save-audit-reason"
                rows={2}
                value={saveReason}
                onChange={(e) => setSaveReason(e.target.value)}
                placeholder="Ticket reference or risk/commercial justification..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!validationPreview?.valid}
              onClick={handleConfirmSave}
            >
              Commit {unsavedDiffs.length} Change(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revert Overrides Dialog */}
      <Dialog open={revertDialogOpen} onOpenChange={setRevertDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revert Custom Overrides — #{account.login}</DialogTitle>
            <DialogDescription>
              Clears custom configuration overrides and restores baseline program defaults.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={2}
              value={revertReason}
              onChange={(e) => setRevertReason(e.target.value)}
              placeholder="e.g. Returning account to standard program template"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevertDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRevert}>
              Revert to Baseline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mandatory-reason Intervention Dialog */}
      <Dialog
        open={pendingAction !== null}
        onOpenChange={(o) => !o && setPendingAction(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingAction ? INTERVENTION_LABELS[pendingAction] : ""} — #{account.login}
            </DialogTitle>
            <DialogDescription>
              Mandatory audit reason (minimum 5 characters). Persisted and emitted to the platform lifecycle log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitIntervention} className="space-y-3">
            {pendingAction === "balance_adjust" && (
              <div className="space-y-1">
                <Label htmlFor="int-delta" className="text-xs">
                  Adjustment Amount ({currency}, negative for debit)
                </Label>
                <Input
                  id="int-delta"
                  type="number"
                  step="0.01"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                />
              </div>
            )}
            {pendingAction === "extend_days" && (
              <div className="space-y-1">
                <Label htmlFor="int-days" className="text-xs">
                  Additional Days to Grant
                </Label>
                <Input
                  id="int-days"
                  type="number"
                  min="1"
                  max="180"
                  value={extendDaysInput}
                  onChange={(e) => setExtendDaysInput(e.target.value)}
                />
              </div>
            )}
            {pendingAction === "reset" && (
              <div className="space-y-1">
                <Label htmlFor="int-reset-bal" className="text-xs">
                  Target Reset Balance ({currency})
                </Label>
                <Input
                  id="int-reset-bal"
                  type="number"
                  min="100"
                  step="100"
                  value={resetBalanceInput}
                  onChange={(e) => setResetBalanceInput(e.target.value)}
                />
              </div>
            )}
            {pendingAction === "group_swap" && (
              <div className="space-y-1">
                <Label htmlFor="int-group" className="text-xs">
                  Target Server Manager Group
                </Label>
                <Input
                  id="int-group"
                  className="font-mono text-xs"
                  value={targetServerGroup}
                  onChange={(e) => setTargetServerGroup(e.target.value)}
                  placeholder="e.g. mt5\\funded\\stp\\100k"
                />
              </div>
            )}
            {pendingAction === "leverage_swap" && (
              <div className="space-y-1">
                <Label className="text-xs">Target Leverage (1:N)</Label>
                <Select value={targetLeverage} onValueChange={setTargetLeverage}>
                  <SelectTrigger className="h-9 text-xs font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["10", "20", "30", "50", "100", "200"].map((n) => (
                      <SelectItem key={n} value={n}>
                        1:{n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="int-reason" className="text-xs">
                Mandatory Audit Reason
              </Label>
              <Textarea
                id="int-reason"
                rows={3}
                placeholder="Explain the policy basis, ticket ID, or risk check..."
                value={actionReason}
                onChange={(e) => {
                  setActionReason(e.target.value);
                  if (interventionError) setInterventionError(null);
                }}
              />
            </div>
            {interventionError && (
              <p className="text-[11px] font-medium text-destructive">
                {interventionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingAction(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={
                  pendingAction === "manual_fail" || pendingAction === "disable"
                    ? "destructive"
                    : "default"
                }
              >
                Confirm &amp; Log Audit Entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Re-pin Rule Version Dialog */}
      <Dialog open={repinDialogOpen} onOpenChange={setRepinDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Re-pin Rule Version — #{account.login}</DialogTitle>
            <DialogDescription>
              Re-pinning explicitly moves this account from grandfathered rules onto another published snapshot.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Target Published Version</Label>
              <Select
                value={repinTargetVersionId}
                onValueChange={setRepinTargetVersionId}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select version" />
                </SelectTrigger>
                <SelectContent>
                  {ruleVersions.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      Rules v{v.version} — {v.notes.slice(0, 40)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Audit Reason (min 5 chars)</Label>
              <Textarea
                rows={2}
                value={repinReason}
                onChange={(e) => setRepinReason(e.target.value)}
                placeholder="e.g. Approved migration under trader appeal #AP-104"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRepinDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!repinTargetVersionId || repinReason.trim().length < 5}
              onClick={handleConfirmRepin}
            >
              Re-pin Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Grant Add-On Entitlement Dialog */}
      <Dialog open={addOnDialogOpen} onOpenChange={setAddOnDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Grant Add-On Entitlement — #{account.login}</DialogTitle>
            <DialogDescription>
              Attaches an active entitlement directly to this account for payout and pre-trade gate checks.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Add-On Product</Label>
              <Select value={selectedAddOnId} onValueChange={setSelectedAddOnId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select add-on" />
                </SelectTrigger>
                <SelectContent>
                  {enabledAddOns.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} (${p.price})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reference / Ticket ID (optional)</Label>
              <Input
                value={addOnRef}
                onChange={(e) => setAddOnRef(e.target.value)}
                placeholder={`admin-grant-${account.login}`}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOnDialogOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!selectedAddOnId} onClick={handleConfirmGrantAddOn}>
              Grant Entitlement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
