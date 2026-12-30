"use client";

/**
 * Manual Trading Account Provisioning Studio (`?view=trading-add-account`).
 *
 * Replaces the legacy Stitch wizard with an institutional 5-step operator
 * studio wired to real prop-firm stores:
 * - Existing trader lookup (with live allocation & KYC status) vs inline
 *   new-trader onboarding (with duplicate email + blacklist/sanctions screen)
 * - Account origin / business rationale taxonomy & mandatory audit rationale
 * - Published challenge templates + archetype-aware built-in presets
 * - Full risk rules, trading permissions, and live Add-On entitlements
 * - Auto-provision vs link-existing broker login, archetype-aware servers &
 *   manager groups, execution book routing, and order reconciliation
 * - Real persistence via `manual-accounts-store` -> visible immediately on
 *   `trading-accounts`, `account-workspace`, and `account-provisioning`
 * - Post-creation Credentials Handoff Receipt (reveal/copy/download .txt)
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  Rocket,
  Server,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantKyc, getTenantTraders } from "@/lib/platform/mock-data";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { checkBlacklistMatch } from "@/lib/kyc-blacklist-store";
import { getAddOnProducts, useAddOnVersion } from "@/lib/add-on-entitlements-store";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import { buildEnrichedOrders } from "@/modules/trading/orders-desk-logic";
import { getOrdersOpsSnapshot, useOrdersOpsVersion } from "@/modules/trading/orders-ops-store";
import {
  ACCOUNT_ORIGIN_META,
  MAX_CAPITAL_ALLOCATION_USD,
  buildCredentialsHandoffText,
  buildProgramPresets,
  computeTraderActiveAllocation,
  evaluateProvisioningGuardrails,
  getBrokerServersForArchetype,
  getManagerGroupsForServer,
  validateManualAccountStep,
  type AccountOrigin,
  type AccountPhaseOption,
  type BillingReconciliationMode,
  type ChallengeModelType,
  type DrawdownModelOption,
  type ExecutionBookMode,
  type KycGateOption,
  type ManualAccountDraft,
  type ProgramPreset,
} from "@/modules/trading/manual-account-logic";
import {
  getManualAccountRecords,
  provisionManualAccount,
  useManualAccountsVersion,
  type ManualProvisionedAccountRecord,
} from "@/modules/trading/manual-accounts-store";
import {
  StitchButton,
  StitchCard,
  StitchDetailRow,
  StitchPageHeader,
  StitchPill,
  StitchSheet,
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

const STEPS = [
  { id: 0, title: "Trader & Origin", short: "Trader" },
  { id: 1, title: "Program & Risk", short: "Program" },
  { id: 2, title: "Broker & Billing", short: "Broker" },
  { id: 3, title: "KYC & Access", short: "KYC" },
  { id: 4, title: "Review & Provision", short: "Review" },
] as const;

const COUNTRY_OPTIONS = [
  "United Kingdom",
  "United States",
  "Germany",
  "United Arab Emirates",
  "Singapore",
  "Canada",
  "Australia",
  "Netherlands",
  "France",
  "Spain",
  "Poland",
  "Ireland",
  "Japan",
  "Switzerland",
  "Iran",
  "North Korea",
  "Syria",
  "Russia",
];

const SIZE_QUICK_PICKS = [10000, 25000, 50000, 100000, 200000];

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-foreground">{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function buildInitialDraft(
  firstTraderId: string,
  firmType?: string,
  firstPreset?: ProgramPreset,
): ManualAccountDraft {
  const servers = getBrokerServersForArchetype(firmType);
  const firstServer = servers[0]!;
  const phase: AccountPhaseOption = firstPreset?.defaultPhase ?? "phase-1";
  const swapFree = firstPreset?.swapFree ?? false;
  const groups = getManagerGroupsForServer(firstServer.platform, phase, swapFree);
  const today = new Date().toISOString().slice(0, 10);

  return {
    traderMode: firstTraderId ? "existing" : "new",
    selectedTraderId: firstTraderId,
    newTraderName: "",
    newTraderEmail: "",
    newTraderCountry: "United Kingdom",

    origin: "paid-otc",
    ticketRef: "",
    rationale: "",

    selectedPresetId: firstPreset?.id ?? "bi-2step-100k",
    challengeName: firstPreset?.name ?? "2-Phase $100K Standard",
    modelType: firstPreset?.modelType ?? "2-step",
    phase,
    initialBalance: firstPreset?.initialBalance ?? 100000,
    profitTargetPct: firstPreset?.profitTargetPct ?? 8,
    dailyDrawdownPct: firstPreset?.dailyDrawdownPct ?? 5,
    maxDrawdownPct: firstPreset?.maxDrawdownPct ?? 10,
    drawdownModel: firstPreset?.drawdownModel ?? "static",
    minTradingDays: firstPreset?.minTradingDays ?? 4,
    consistencyRulePct: 0,
    maxLotSize: 50,
    leverage: firstPreset?.leverage ?? "1:100",

    allowWeekendHolding: firstPreset?.allowWeekendHolding ?? true,
    allowNewsTrading: firstPreset?.allowNewsTrading ?? true,
    allowEaCopy: firstPreset?.allowEaCopy ?? true,
    swapFree,
    selectedAddOnIds: [],

    provisioningMode: "auto-provision",
    existingLogin: "",
    brokerPlatform: firstServer.platform,
    brokerServer: firstServer.name,
    managerGroup: groups[0] ?? firstServer.defaultGroup,
    executionBook: phase === "funded" ? "A-Book (STP Live)" : "B-Book (Simulated)",
    accountCurrency: "USD",

    traderSplitPct: firstPreset?.traderSplitPct ?? 80,
    payoutFrequency: firstPreset?.payoutFrequency ?? "Bi-Weekly",
    firstPayoutDelayDays: 14,
    startDate: today,
    expiryDate: "",

    billingMode: "create-manual-order",
    feeUsd: firstPreset?.defaultFeeUsd ?? 549,
    billingMethod: "Bank Wire",
    paymentReference: "",
    linkedOrderId: "",

    kycGate: "pending-verification",
    docType: "Passport",
    docFileName: null,

    sendWelcomeEmail: true,
    forcePasswordChange: true,
    generateInvestorPassword: true,

    acknowledgeAllocationOverride: false,
    acknowledgeFundedKycOverride: false,
  };
}

export function AddAccountPage() {
  const { runtime, navigate, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const firmType = runtime.tenant?.firmType ?? "fx_cfd";
  const currency = runtime.tenant?.currency ?? "USD";
  const operatorName = runtime.user?.name ?? "Admin Desk";
  const caps = getTradingRoleCapabilities(runtime.user);
  const canWrite = caps.canWriteAccounts;

  const manualVersion = useManualAccountsVersion();
  const ordersVersion = useOrdersOpsVersion();
  const addOnVersion = useAddOnVersion();
  const publishedTemplates = usePublishedChallengeTemplates();

  const traders = React.useMemo(() => {
    void manualVersion;
    return getTenantTraders(tid);
  }, [tid, manualVersion]);

  const accounts = React.useMemo(() => {
    void manualVersion;
    return getTenantAccounts(tid);
  }, [tid, manualVersion]);

  const kycRecords = React.useMemo(() => getTenantKyc(tid), [tid]);

  const orders = React.useMemo(() => {
    void ordersVersion;
    return buildEnrichedOrders(tid, traders, getOrdersOpsSnapshot());
  }, [tid, traders, ordersVersion]);

  const addOnProducts = React.useMemo(() => {
    void addOnVersion;
    return getAddOnProducts().filter((p) => p.enabled);
  }, [addOnVersion]);

  const recentManualRecords = React.useMemo(() => {
    void manualVersion;
    return getManualAccountRecords(tid).slice(0, 5);
  }, [tid, manualVersion]);

  const presets = React.useMemo(
    () => buildProgramPresets(publishedTemplates, firmType),
    [publishedTemplates, firmType],
  );

  const servers = React.useMemo(
    () => getBrokerServersForArchetype(firmType),
    [firmType],
  );

  const draftKey = `pfaas:add-account-draft:${tid}`;

  const [step, setStep] = React.useState(0);
  const [draft, setDraft] = React.useState<ManualAccountDraft>(() =>
    buildInitialDraft(traders[0]?.id ?? "", firmType, presets[0]),
  );
  const [savedDraftCandidate, setSavedDraftCandidate] = React.useState<{
    step: number;
    draft: ManualAccountDraft;
    savedAt: string;
  } | null>(null);
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);
  const [traderSearch, setTraderSearch] = React.useState("");
  const [templateSheetOpen, setTemplateSheetOpen] = React.useState(false);
  const [previewPresetId, setPreviewPresetId] = React.useState<string | null>(null);
  const [stepErrors, setStepErrors] = React.useState<string[]>([]);
  const [preflightState, setPreflightState] = React.useState<"idle" | "running" | "passed">("idle");
  const [provisionedRecord, setProvisionedRecord] =
    React.useState<ManualProvisionedAccountRecord | null>(null);
  const [showMasterPassword, setShowMasterPassword] = React.useState(false);

  // Detect any saved draft on mount for this tenant
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          step?: number;
          draft?: ManualAccountDraft;
          savedAt?: string;
        };
        if (parsed?.draft && typeof parsed.step === "number") {
          setSavedDraftCandidate({
            step: parsed.step,
            draft: parsed.draft,
            savedAt: parsed.savedAt ?? "earlier",
          });
        }
      }
    } catch {
      /* ignore corrupt draft */
    }
  }, [draftKey]);

  const patchDraft = (patch: Partial<ManualAccountDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setPreflightState("idle");
  };

  const selectedTrader = React.useMemo(
    () => traders.find((t) => t.id === draft.selectedTraderId) ?? null,
    [traders, draft.selectedTraderId],
  );

  const selectedTraderKycVerified = React.useMemo(() => {
    if (!selectedTrader) return false;
    return kycRecords.some(
      (k) =>
        (k.traderId === selectedTrader.id || k.traderName === selectedTrader.name) &&
        k.status === "approved",
    );
  }, [selectedTrader, kycRecords]);

  const filteredTraders = React.useMemo(() => {
    const q = traderSearch.trim().toLowerCase();
    if (!q) return traders.slice(0, 8);
    return traders
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.email.toLowerCase().includes(q) ||
          t.country.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [traders, traderSearch]);

  const traderOrders = React.useMemo(() => {
    if (draft.traderMode !== "existing" || !draft.selectedTraderId) return orders.slice(0, 10);
    const owned = orders.filter((o) => o.traderId === draft.selectedTraderId);
    return owned.length > 0 ? owned : orders.slice(0, 8);
  }, [orders, draft.traderMode, draft.selectedTraderId]);

  const selectedServer = React.useMemo(
    () => servers.find((s) => s.name === draft.brokerServer) ?? servers[0],
    [servers, draft.brokerServer],
  );

  const managerGroups = React.useMemo(
    () => getManagerGroupsForServer(draft.brokerPlatform, draft.phase, draft.swapFree),
    [draft.brokerPlatform, draft.phase, draft.swapFree],
  );

  const existingActiveAllocationUsd = React.useMemo(() => {
    if (draft.traderMode !== "existing" || !draft.selectedTraderId) return 0;
    return computeTraderActiveAllocation(draft.selectedTraderId, accounts);
  }, [draft.traderMode, draft.selectedTraderId, accounts]);

  const blacklistResult = React.useMemo(() => {
    const email = draft.traderMode === "existing" ? selectedTrader?.email : draft.newTraderEmail;
    const country = draft.traderMode === "existing" ? selectedTrader?.country : draft.newTraderCountry;
    return checkBlacklistMatch({ email, country });
  }, [draft.traderMode, draft.newTraderEmail, draft.newTraderCountry, selectedTrader]);

  const validationCtx = React.useMemo(
    () => ({
      blacklistResult,
      existingTraderStatus: selectedTrader?.status,
      existingTraderKycVerified: selectedTraderKycVerified,
      existingActiveAllocationUsd,
      existingLogins: accounts.map((a) => a.login),
      existingEmails: traders.map((t) => t.email),
      selectedServer,
      maxAllocationCapUsd: MAX_CAPITAL_ALLOCATION_USD,
    }),
    [
      blacklistResult,
      selectedTrader,
      selectedTraderKycVerified,
      existingActiveAllocationUsd,
      accounts,
      traders,
      selectedServer,
    ],
  );

  const guardrails = React.useMemo(
    () => evaluateProvisioningGuardrails(draft, validationCtx),
    [draft, validationCtx],
  );

  const hasBlocker = guardrails.some((g) => g.severity === "blocker");
  const projectedAllocation = existingActiveAllocationUsd + draft.initialBalance;
  const allocationPct = Math.min(
    100,
    Math.round((projectedAllocation / MAX_CAPITAL_ALLOCATION_USD) * 100),
  );

  const applyPreset = (preset: ProgramPreset) => {
    const groups = getManagerGroupsForServer(
      draft.brokerPlatform,
      preset.defaultPhase,
      preset.swapFree,
    );
    patchDraft({
      selectedPresetId: preset.id,
      challengeName: preset.name,
      modelType: preset.modelType,
      phase: preset.defaultPhase,
      initialBalance: preset.initialBalance,
      profitTargetPct: preset.profitTargetPct,
      dailyDrawdownPct: preset.dailyDrawdownPct,
      maxDrawdownPct: preset.maxDrawdownPct,
      drawdownModel: preset.drawdownModel,
      minTradingDays: preset.minTradingDays,
      leverage: preset.leverage,
      traderSplitPct: preset.traderSplitPct,
      payoutFrequency: preset.payoutFrequency,
      allowWeekendHolding: preset.allowWeekendHolding,
      allowNewsTrading: preset.allowNewsTrading,
      allowEaCopy: preset.allowEaCopy,
      swapFree: preset.swapFree,
      feeUsd: preset.defaultFeeUsd,
      executionBook:
        preset.defaultPhase === "funded" ? "A-Book (STP Live)" : "B-Book (Simulated)",
      managerGroup: groups[0] ?? draft.managerGroup,
    });
  };

  const handleSaveDraft = (exitAfter = false) => {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    try {
      window.localStorage.setItem(
        draftKey,
        JSON.stringify({ step, draft, savedAt: stamp }),
      );
      setDraftSavedAt(stamp);
      setSavedDraftCandidate(null);
      toast({ title: "Draft saved", description: `Saved at ${stamp} for ${tenant.branding.name}.` });
      if (exitAfter) navigate("trading-accounts");
    } catch {
      toast({ title: "Could not save draft", variant: "destructive" });
    }
  };

  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    setSavedDraftCandidate(null);
    setDraftSavedAt(null);
  };

  const handleNext = () => {
    const errs = validateManualAccountStep(step, draft, validationCtx);
    if (errs.length > 0) {
      setStepErrors(errs);
      toast({
        title: "Resolve validation items",
        description: errs[0],
        variant: "destructive",
      });
      return;
    }
    setStepErrors([]);
    setStep((s) => Math.min(4, s + 1));
  };

  const handleRunPreflight = () => {
    const errs = validateManualAccountStep(4, draft, validationCtx);
    if (errs.length > 0) {
      setStepErrors(errs);
      toast({
        title: "Pre-flight blocked",
        description: errs[0],
        variant: "destructive",
      });
      return;
    }
    setStepErrors([]);
    setPreflightState("running");
    setTimeout(() => {
      setPreflightState("passed");
      toast({
        title: "Bridge pre-flight passed",
        description: `${draft.brokerServer} (${draft.managerGroup}) ready for provisioning.`,
      });
    }, 300);
  };

  const handleProvision = () => {
    if (!canWrite) return;
    const errs = validateManualAccountStep(4, draft, validationCtx);
    if (errs.length > 0) {
      setStepErrors(errs);
      toast({
        title: "Cannot provision account",
        description: errs[0],
        variant: "destructive",
      });
      return;
    }

    const record = provisionManualAccount({
      tenantId: tid,
      draft,
      existingTrader: selectedTrader
        ? {
            id: selectedTrader.id,
            name: selectedTrader.name,
            email: selectedTrader.email,
            country: selectedTrader.country,
          }
        : undefined,
      actor: operatorName,
    });

    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    setProvisionedRecord(record);
    setShowMasterPassword(false);
    toast({
      title: "Trading account provisioned",
      description: `${record.credentials.login} active on ${record.brokerServer} for ${record.account.traderName}.`,
    });
  };

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    toast({ title: "Copied", description: `${label} copied to clipboard.` });
  };

  const downloadHandoffCard = (rec: ManualProvisionedAccountRecord) => {
    const content = buildCredentialsHandoffText(rec);
    const blob = new Blob([content + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `credentials-${rec.credentials.login.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetForAnother = () => {
    setProvisionedRecord(null);
    setStep(0);
    setStepErrors([]);
    setPreflightState("idle");
    setDraft(buildInitialDraft(traders[0]?.id ?? "", firmType, presets[0]));
  };

  /* ── Post-Creation Success & Credentials Handoff Receipt ── */
  if (provisionedRecord) {
    return (
      <div className="space-y-5 pb-10">
        <StitchPageHeader
          icon="verified"
          title={`Account Provisioned · ${provisionedRecord.credentials.login}`}
          subtitle={`${provisionedRecord.account.traderName} (${provisionedRecord.traderEmail}) · ${provisionedRecord.brokerPlatform} on ${provisionedRecord.brokerServer}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StitchButton variant="surface" onClick={() => downloadHandoffCard(provisionedRecord)}>
                <Download className="h-3.5 w-3.5" />
                Credentials Card (.txt)
              </StitchButton>
              <StitchButton variant="primary" onClick={resetForAnother}>
                <Plus className="h-3.5 w-3.5" />
                Provision Another
              </StitchButton>
            </div>
          }
        />

        <StitchCard className="p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Broker Login Active & Synchronized
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Bridge Dispatch ID{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {provisionedRecord.credentials.bridgeDispatchId}
                  </span>{" "}
                  · Stored in Accounts Ledger, Provisioning Console, and Audit Trail.
                </p>
              </div>
            </div>
            <StitchPill tone="positive">{ACCOUNT_ORIGIN_META[provisionedRecord.origin].label}</StitchPill>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="text-[11px] font-medium text-muted-foreground">Login ID</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-foreground">
                  {provisionedRecord.credentials.login}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(provisionedRecord.credentials.login, "Login ID")}
                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Copy login ID"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="text-[11px] font-medium text-muted-foreground">Master Password</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-foreground">
                  {showMasterPassword ? provisionedRecord.credentials.masterPassword : "••••••••••••"}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowMasterPassword((v) => !v)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Toggle password visibility"
                  >
                    {showMasterPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(provisionedRecord.credentials.masterPassword, "Master password")}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Copy master password"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="text-[11px] font-medium text-muted-foreground">Investor Password</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-foreground">
                  {provisionedRecord.credentials.investorPassword ?? "Disabled"}
                </span>
                {provisionedRecord.credentials.investorPassword ? (
                  <button
                    type="button"
                    onClick={() => copyText(provisionedRecord.credentials.investorPassword!, "Investor password")}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Copy investor password"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <StitchDetailRow label="Server" value={provisionedRecord.brokerServer} />
            <StitchDetailRow label="Manager Group" value={provisionedRecord.managerGroup} />
            <StitchDetailRow label="Execution Book" value={provisionedRecord.executionBook} />
            <StitchDetailRow
              label="Balance"
              value={formatCurrencyValue(provisionedRecord.account.balance, provisionedRecord.account.currency)}
            />
            <StitchDetailRow
              label="Risk Limits"
              value={`${provisionedRecord.dailyDrawdownPct}% daily / ${provisionedRecord.maxDrawdownPct}% max`}
            />
            <StitchDetailRow
              label="Profit Split"
              value={`${provisionedRecord.traderSplitPct}/${100 - provisionedRecord.traderSplitPct} · ${provisionedRecord.payoutFrequency}`}
            />
            <StitchDetailRow
              label="Linked Order"
              value={provisionedRecord.linkedOrderId ?? "Non-billable"}
            />
            <StitchDetailRow
              label="Add-On Entitlements"
              value={provisionedRecord.addOnIds.length > 0 ? `${provisionedRecord.addOnIds.length} active` : "None"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-4">
            <StitchButton
              variant="primary"
              onClick={() => navigate(`account-workspace?id=${encodeURIComponent(provisionedRecord.account.id)}`)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Account Workspace
            </StitchButton>
            <StitchButton variant="surface" onClick={() => navigate("trading-accounts")}>
              View Trader Accounts
            </StitchButton>
            <StitchButton variant="surface" onClick={() => navigate("account-provisioning")}>
              Provisioning Console
            </StitchButton>
            {provisionedRecord.linkedOrderId ? (
              <StitchButton variant="ghost" onClick={() => navigate("orders")}>
                Orders Ledger
              </StitchButton>
            ) : null}
          </div>
        </StitchCard>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      <StitchPageHeader
        icon="person_add"
        title="Add Trading Account"
        subtitle={`Manually provision a compliant broker login for ${tenant.branding.name} (${firmType.replace(/_/g, " ").toUpperCase()}).`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {draftSavedAt ? <StitchPill tone="info">Draft · {draftSavedAt}</StitchPill> : null}
            <StitchButton variant="outline" onClick={() => navigate("server-catalog")}>
              <Server className="h-3.5 w-3.5" />
              Bridge Servers
            </StitchButton>
            <StitchButton variant="ghost" onClick={() => handleSaveDraft(true)}>
              <Bookmark className="h-3.5 w-3.5" />
              Save &amp; Exit
            </StitchButton>
          </div>
        }
      />

      {!canWrite ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300">
          <Lock className="h-4 w-4 shrink-0" />
          Read-only view: your role lacks <code className="font-mono">account.write</code> permission to provision broker accounts.
        </div>
      ) : null}

      {savedDraftCandidate ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 text-xs">
          <div>
            <span className="font-semibold text-foreground">Saved draft found</span>{" "}
            <span className="text-muted-foreground">
              (Step {savedDraftCandidate.step + 1} · saved at {savedDraftCandidate.savedAt})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <StitchButton
              variant="primary"
              onClick={() => {
                setDraft(savedDraftCandidate.draft);
                setStep(savedDraftCandidate.step);
                setDraftSavedAt(savedDraftCandidate.savedAt);
                setSavedDraftCandidate(null);
                toast({ title: "Draft restored" });
              }}
            >
              Restore Draft
            </StitchButton>
            <StitchButton variant="ghost" onClick={handleDiscardDraft}>
              Discard
            </StitchButton>
          </div>
        </div>
      ) : null}

      {/* Main 2-column Studio Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: 5-Step Wizard */}
        <div className="space-y-4 lg:col-span-8">
          {/* Step Indicator */}
          <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-card p-3 shadow-sm">
            {STEPS.map((s, idx) => {
              const completed = idx < step;
              const current = idx === step;
              return (
                <React.Fragment key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (idx <= step) {
                        setStepErrors([]);
                        setStep(idx);
                      }
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors",
                      idx <= step ? "cursor-pointer hover:bg-muted/50" : "cursor-default",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                        completed
                          ? "bg-primary text-primary-foreground"
                          : current
                            ? "border-2 border-primary bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {completed ? "✓" : idx + 1}
                    </span>
                    <span
                      className={cn(
                        "hidden text-xs font-semibold sm:inline whitespace-nowrap",
                        current ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {s.short}
                    </span>
                  </button>
                  {idx < STEPS.length - 1 ? (
                    <div className={cn("h-0.5 flex-1", completed ? "bg-primary" : "bg-border")} />
                  ) : null}
                </React.Fragment>
              );
            })}
          </div>

          {/* Step Error Callout */}
          {stepErrors.length > 0 ? (
            <div className="rounded-xl border border-destructive/50 bg-destructive/5 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Action required before continuing
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-destructive/90">
                {stepErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <StitchCard className="p-5">
            {/* ── Step 0: Trader & Origin ── */}
            {step === 0 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      1. Trader Identity &amp; Provisioning Origin
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Link an existing participant or onboard a new trader, with mandatory audit rationale.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-border/70 bg-muted/30 p-0.5">
                    <button
                      type="button"
                      onClick={() => patchDraft({ traderMode: "existing" })}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium",
                        draft.traderMode === "existing"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground",
                      )}
                    >
                      <Users className="h-3.5 w-3.5" />
                      Existing Trader
                    </button>
                    <button
                      type="button"
                      onClick={() => patchDraft({ traderMode: "new" })}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium",
                        draft.traderMode === "new"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground",
                      )}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      New Trader
                    </button>
                  </div>
                </div>

                {draft.traderMode === "existing" ? (
                  <div className="space-y-2.5">
                    <Input
                      value={traderSearch}
                      onChange={(e) => setTraderSearch(e.target.value)}
                      placeholder="Search existing trader by name, email, or country…"
                      className="h-9 text-xs"
                    />
                    <div className="max-h-56 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70">
                      {filteredTraders.map((t) => {
                        const activeAlloc = computeTraderActiveAllocation(t.id, accounts);
                        const acctCount = accounts.filter((a) => a.traderId === t.id).length;
                        const isSelected = draft.selectedTraderId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => patchDraft({ selectedTraderId: t.id })}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs transition-colors hover:bg-muted/40",
                              isSelected && "bg-primary/10",
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-foreground">{t.name}</span>
                                <span className="text-[10px] uppercase text-muted-foreground">
                                  {t.country}
                                </span>
                                {t.status === "suspended" ? (
                                  <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                    Suspended
                                  </span>
                                ) : null}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {t.email}
                              </div>
                            </div>
                            <div className="shrink-0 text-right font-mono text-[11px] tabular-nums">
                              <div className="font-semibold text-foreground">
                                ${activeAlloc.toLocaleString()}
                              </div>
                              <div className="text-muted-foreground">
                                {acctCount} acct{acctCount === 1 ? "" : "s"}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Full Name">
                      <Input
                        value={draft.newTraderName}
                        onChange={(e) => patchDraft({ newTraderName: e.target.value })}
                        placeholder="e.g. Elena Althaus"
                        className="h-9 text-xs"
                      />
                    </Field>
                    <Field label="Email Address">
                      <Input
                        type="email"
                        value={draft.newTraderEmail}
                        onChange={(e) => patchDraft({ newTraderEmail: e.target.value })}
                        placeholder="elena@desk.io"
                        className="h-9 text-xs"
                      />
                    </Field>
                    <Field label="Country of Residence">
                      <Select
                        value={draft.newTraderCountry}
                        onValueChange={(v) => patchDraft({ newTraderCountry: v })}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {COUNTRY_OPTIONS.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                )}

                <div className="grid gap-3 border-t border-border/60 pt-4 sm:grid-cols-2">
                  <Field
                    label="Account Origin / Reason"
                    hint={ACCOUNT_ORIGIN_META[draft.origin].description}
                  >
                    <Select
                      value={draft.origin}
                      onValueChange={(val) => {
                        const origin = val as AccountOrigin;
                        patchDraft({
                          origin,
                          billingMode: ACCOUNT_ORIGIN_META[origin].defaultBillingMode,
                        });
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ACCOUNT_ORIGIN_META) as AccountOrigin[]).map((key) => (
                          <SelectItem key={key} value={key}>
                            {ACCOUNT_ORIGIN_META[key].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field label="Support Ticket / Approval Ref (optional)">
                    <Input
                      value={draft.ticketRef}
                      onChange={(e) => patchDraft({ ticketRef: e.target.value })}
                      placeholder="e.g. ZD-48102 or EXEC-2026-19"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                </div>

                <Field
                  label="Internal Audit Rationale (required)"
                  hint="Recorded permanently in the firm audit trail and linked account record."
                >
                  <Textarea
                    rows={2}
                    value={draft.rationale}
                    onChange={(e) => patchDraft({ rationale: e.target.value })}
                    placeholder="e.g. Confirmed incoming Wise wire for $100K 2-Step evaluation; VIP desk expedited."
                    className="text-xs"
                  />
                </Field>
              </div>
            ) : null}

            {/* ── Step 1: Program & Risk Rules ── */}
            {step === 1 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      2. Program Rules, Permissions &amp; Add-Ons
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Load from live published challenge templates or tune parameters manually.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StitchButton variant="surface" onClick={() => setTemplateSheetOpen(true)}>
                      Load Template ({presets.length})
                    </StitchButton>
                    <StitchButton variant="ghost" onClick={() => navigate("challenge-wizard")}>
                      Template Builder
                    </StitchButton>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Program Name">
                    <Input
                      value={draft.challengeName}
                      onChange={(e) => patchDraft({ challengeName: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </Field>
                  <Field label="Challenge Model">
                    <Select
                      value={draft.modelType}
                      onValueChange={(v) => patchDraft({ modelType: v as ChallengeModelType })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1-step">1-Step Express</SelectItem>
                        <SelectItem value="2-step">2-Step Standard</SelectItem>
                        <SelectItem value="3-step">3-Step Pro</SelectItem>
                        <SelectItem value="instant">Instant Funded</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Starting Phase">
                    <Select
                      value={draft.phase}
                      onValueChange={(v) => {
                        const phase = v as AccountPhaseOption;
                        const groups = getManagerGroupsForServer(
                          draft.brokerPlatform,
                          phase,
                          draft.swapFree,
                        );
                        patchDraft({
                          phase,
                          profitTargetPct: phase === "funded" ? 0 : draft.profitTargetPct || 8,
                          executionBook:
                            phase === "funded" ? "A-Book (STP Live)" : "B-Book (Simulated)",
                          managerGroup: groups[0] ?? draft.managerGroup,
                        });
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="phase-1">Phase 1 — Evaluation</SelectItem>
                        <SelectItem value="phase-2">Phase 2 — Verification</SelectItem>
                        <SelectItem value="funded">Funded — Live</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="space-y-2">
                  <Field label="Initial Account Balance (USD)">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="number"
                        min={5000}
                        max={1000000}
                        step={5000}
                        value={draft.initialBalance}
                        onChange={(e) =>
                          patchDraft({ initialBalance: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="h-9 w-40 font-mono text-xs"
                      />
                      {SIZE_QUICK_PICKS.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => patchDraft({ initialBalance: sz })}
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors",
                            draft.initialBalance === sz
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border/70 bg-muted/20 text-foreground hover:bg-muted",
                          )}
                        >
                          ${sz / 1000}K
                        </button>
                      ))}
                    </div>
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <Field label="Profit Target %">
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      value={draft.profitTargetPct}
                      onChange={(e) =>
                        patchDraft({ profitTargetPct: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Daily Drawdown %">
                    <Input
                      type="number"
                      min={0.5}
                      max={25}
                      step={0.5}
                      value={draft.dailyDrawdownPct}
                      onChange={(e) =>
                        patchDraft({ dailyDrawdownPct: Number(e.target.value) || 0 })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Max Drawdown %">
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      step={0.5}
                      value={draft.maxDrawdownPct}
                      onChange={(e) =>
                        patchDraft({ maxDrawdownPct: Number(e.target.value) || 0 })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Drawdown Model">
                    <Select
                      value={draft.drawdownModel}
                      onValueChange={(v) => patchDraft({ drawdownModel: v as DrawdownModelOption })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="static">Static (Balance)</SelectItem>
                        <SelectItem value="eod_trailing">EOD Trailing</SelectItem>
                        <SelectItem value="intraday_trailing">Intraday Trailing</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <Field label="Leverage">
                    <Select
                      value={draft.leverage}
                      onValueChange={(v) => patchDraft({ leverage: v })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["1:10", "1:20", "1:30", "1:50", "1:100", "1:200", "1:500"].map((lev) => (
                          <SelectItem key={lev} value={lev}>
                            {lev}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Min Trading Days">
                    <Input
                      type="number"
                      min={0}
                      max={30}
                      value={draft.minTradingDays}
                      onChange={(e) =>
                        patchDraft({ minTradingDays: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Consistency Rule %">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.consistencyRulePct}
                      onChange={(e) =>
                        patchDraft({ consistencyRulePct: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Max Lot Size">
                    <Input
                      type="number"
                      min={1}
                      max={500}
                      value={draft.maxLotSize}
                      onChange={(e) =>
                        patchDraft({ maxLotSize: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { key: "allowWeekendHolding", label: "Weekend Holding" },
                    { key: "allowNewsTrading", label: "News Trading" },
                    { key: "allowEaCopy", label: "EA / Copy Trading" },
                    { key: "swapFree", label: "Swap-Free (Islamic)" },
                  ].map((perm) => {
                    const checked = draft[perm.key as keyof ManualAccountDraft] as boolean;
                    return (
                      <label
                        key={perm.key}
                        className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs font-medium text-foreground"
                      >
                        {perm.label}
                        <Switch
                          checked={checked}
                          onCheckedChange={(v) => {
                            if (perm.key === "swapFree") {
                              const groups = getManagerGroupsForServer(
                                draft.brokerPlatform,
                                draft.phase,
                                v,
                              );
                              patchDraft({ swapFree: v, managerGroup: groups[0] ?? draft.managerGroup });
                            } else {
                              patchDraft({ [perm.key]: v } as Partial<ManualAccountDraft>);
                            }
                          }}
                        />
                      </label>
                    );
                  })}
                </div>

                {addOnProducts.length > 0 ? (
                  <div className="border-t border-border/60 pt-4 space-y-2">
                    <Label className="text-xs font-semibold text-foreground">
                      Attach Add-On Entitlements (from live catalog)
                    </Label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {addOnProducts.map((addon) => {
                        const checked = draft.selectedAddOnIds.includes(addon.id);
                        return (
                          <label
                            key={addon.id}
                            className={cn(
                              "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition-colors",
                              checked
                                ? "border-primary/50 bg-primary/5"
                                : "border-border/70 bg-card hover:bg-muted/20",
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => {
                                patchDraft({
                                  selectedAddOnIds: checked
                                    ? draft.selectedAddOnIds.filter((id) => id !== addon.id)
                                    : [...draft.selectedAddOnIds, addon.id],
                                });
                              }}
                              className="mt-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 font-medium text-foreground">
                                <span>{addon.name}</span>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  ${addon.price}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                {addon.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* ── Step 2: Broker Bridge, Routing & Commercials ── */}
            {step === 2 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      3. Broker Bridge, Execution Routing &amp; Billing
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Choose auto-provisioning or link an existing login, assign a manager group, and reconcile billing.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-border/70 bg-muted/30 p-0.5">
                    <button
                      type="button"
                      onClick={() => patchDraft({ provisioningMode: "auto-provision" })}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium",
                        draft.provisioningMode === "auto-provision"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground",
                      )}
                    >
                      Auto-Provision New Login
                    </button>
                    <button
                      type="button"
                      onClick={() => patchDraft({ provisioningMode: "link-existing" })}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium",
                        draft.provisioningMode === "link-existing"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground",
                      )}
                    >
                      Link Existing Login
                    </button>
                  </div>
                </div>

                {draft.provisioningMode === "link-existing" ? (
                  <Field
                    label="Existing Broker Login ID"
                    hint="Checked for duplicates against all accounts in this tenant."
                  >
                    <Input
                      value={draft.existingLogin}
                      onChange={(e) => patchDraft({ existingLogin: e.target.value })}
                      placeholder="e.g. MT5-884210"
                      className="h-9 max-w-xs font-mono text-xs"
                    />
                  </Field>
                ) : null}

                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-foreground">
                    Select Broker Server ({servers.length} available for {firmType.replace(/_/g, " ")})
                  </Label>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {servers.map((srv) => {
                      const active = draft.brokerServer === srv.name;
                      const utilPct = Math.round((srv.accountsUsed / srv.maxAccounts) * 100);
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => {
                            const groups = getManagerGroupsForServer(
                              srv.platform,
                              draft.phase,
                              draft.swapFree,
                            );
                            patchDraft({
                              brokerPlatform: srv.platform,
                              brokerServer: srv.name,
                              managerGroup: groups[0] ?? srv.defaultGroup,
                            });
                          }}
                          className={cn(
                            "rounded-xl border p-3 text-left text-xs transition-colors",
                            active
                              ? "border-primary bg-primary/5"
                              : "border-border/70 bg-card hover:bg-muted/30",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{srv.name}</span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                srv.status === "online"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                              )}
                            >
                              {srv.status} · {srv.latencyMs}ms
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {srv.platform} · {srv.region}
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                utilPct >= 90 ? "bg-amber-500" : "bg-primary",
                              )}
                              style={{ width: `${utilPct}%` }}
                            />
                          </div>
                          <div className="mt-1 text-[10px] font-mono text-muted-foreground tabular-nums">
                            {srv.accountsUsed} / {srv.maxAccounts} logins ({utilPct}%)
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Broker Manager Group">
                    <Select
                      value={draft.managerGroup}
                      onValueChange={(v) => patchDraft({ managerGroup: v })}
                    >
                      <SelectTrigger className="h-9 font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {managerGroups.map((g) => (
                          <SelectItem key={g} value={g} className="font-mono text-xs">
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field label="Execution Book">
                    <Select
                      value={draft.executionBook}
                      onValueChange={(v) => patchDraft({ executionBook: v as ExecutionBookMode })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="B-Book (Simulated)">B-Book (Simulated)</SelectItem>
                        <SelectItem value="A-Book (STP Live)">A-Book (STP Live)</SelectItem>
                        <SelectItem value="Hybrid Threshold">Hybrid Threshold</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field label="Base Currency">
                    <Select
                      value={draft.accountCurrency}
                      onValueChange={(v) => patchDraft({ accountCurrency: v })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USD">USD</SelectItem>
                        <SelectItem value="EUR">EUR</SelectItem>
                        <SelectItem value="GBP">GBP</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-3 border-t border-border/60 pt-4 sm:grid-cols-4">
                  <Field label="Trader Profit Split %">
                    <Input
                      type="number"
                      min={50}
                      max={95}
                      value={draft.traderSplitPct}
                      onChange={(e) =>
                        patchDraft({ traderSplitPct: Number(e.target.value) || 0 })
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Payout Frequency">
                    <Select
                      value={draft.payoutFrequency}
                      onValueChange={(v) => patchDraft({ payoutFrequency: v })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Weekly">Weekly</SelectItem>
                        <SelectItem value="Bi-Weekly">Bi-Weekly</SelectItem>
                        <SelectItem value="Monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Start Date">
                    <Input
                      type="date"
                      value={draft.startDate}
                      onChange={(e) => patchDraft({ startDate: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </Field>
                  <Field label="Expiry Date (optional)">
                    <Input
                      type="date"
                      value={draft.expiryDate}
                      onChange={(e) => patchDraft({ expiryDate: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </Field>
                </div>

                {/* Billing & Order Reconciliation */}
                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/15 p-4">
                  <div className="text-xs font-semibold text-foreground">
                    Billing &amp; Orders Ledger Reconciliation
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {(
                      [
                        { id: "create-manual-order", label: "Create Manual Order" },
                        { id: "link-existing-order", label: "Link Existing Order" },
                        { id: "no-billing-comp", label: "No Billing (Comp/QA)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchDraft({ billingMode: opt.id as BillingReconciliationMode })}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                          draft.billingMode === opt.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/70 bg-card text-foreground hover:bg-muted/40",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {draft.billingMode === "create-manual-order" ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Fee Amount (USD)">
                        <Input
                          type="number"
                          min={0}
                          value={draft.feeUsd}
                          onChange={(e) =>
                            patchDraft({ feeUsd: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="h-9 font-mono text-xs"
                        />
                      </Field>
                      <Field label="Settlement Rail">
                        <Select
                          value={draft.billingMethod}
                          onValueChange={(v) =>
                            patchDraft({
                              billingMethod: v as ManualAccountDraft["billingMethod"],
                            })
                          }
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Bank Wire">Bank Wire (Wise)</SelectItem>
                            <SelectItem value="Crypto">Crypto (USDC OTC)</SelectItem>
                            <SelectItem value="Card">Card (Stripe)</SelectItem>
                            <SelectItem value="Apple Pay">Apple Pay</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="Payment Ref / TXID">
                        <Input
                          value={draft.paymentReference}
                          onChange={(e) => patchDraft({ paymentReference: e.target.value })}
                          placeholder="e.g. WIRE-2026-9901"
                          className="h-9 font-mono text-xs"
                        />
                      </Field>
                    </div>
                  ) : null}

                  {draft.billingMode === "link-existing-order" ? (
                    <Field label="Select Order ID from Ledger">
                      <Select
                        value={draft.linkedOrderId}
                        onValueChange={(v) => patchDraft({ linkedOrderId: v })}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Choose order…" />
                        </SelectTrigger>
                        <SelectContent>
                          {traderOrders.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.id} — {o.product} (${o.amount.toFixed(0)} · {o.status})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* ── Step 3: KYC, Compliance & Delivery ── */}
            {step === 3 ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    4. KYC Gate, Compliance Overrides &amp; Credential Delivery
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Define verification requirements before payout and control automated credential dispatch.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="KYC Verification Gate">
                    <Select
                      value={draft.kycGate}
                      onValueChange={(v) => patchDraft({ kycGate: v as KycGateOption })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending-verification">Pending verification</SelectItem>
                        <SelectItem value="pre-verified">Pre-verified (ID confirmed)</SelectItem>
                        <SelectItem value="kyc-before-payout">KYC required before 1st payout</SelectItem>
                        <SelectItem value="exempt-internal">Exempt (Internal / QA)</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field label="Supporting Document Type">
                    <Select
                      value={draft.docType}
                      onValueChange={(v) => patchDraft({ docType: v })}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Passport">Passport</SelectItem>
                        <SelectItem value="National ID">National ID</SelectItem>
                        <SelectItem value="Driver's License">Driver&apos;s License</SelectItem>
                        <SelectItem value="Wire / OTC Receipt">Wire / OTC Receipt</SelectItem>
                        <SelectItem value="Executive Approval Memo">Executive Approval Memo</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <label
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-5 text-center transition-colors",
                    draft.docFileName
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50",
                  )}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    patchDraft({ docFileName: e.dataTransfer.files?.[0]?.name ?? "document.pdf" });
                  }}
                >
                  <span className="text-xs font-semibold text-foreground">
                    {draft.docFileName ?? "Attach supporting KYC, wire receipt, or approval memo (PDF/JPG/PNG)"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Click to browse or drag &amp; drop
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) =>
                      patchDraft({ docFileName: e.target.files?.[0]?.name ?? null })
                    }
                  />
                </label>

                <div className="space-y-2 border-t border-border/60 pt-4">
                  <Label className="text-xs font-semibold text-foreground">
                    Credential Dispatch &amp; Security Policies
                  </Label>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 text-xs font-medium text-foreground">
                      Send welcome email
                      <Switch
                        checked={draft.sendWelcomeEmail}
                        onCheckedChange={(v) => patchDraft({ sendWelcomeEmail: v })}
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 text-xs font-medium text-foreground">
                      Force password change
                      <Switch
                        checked={draft.forcePasswordChange}
                        onCheckedChange={(v) => patchDraft({ forcePasswordChange: v })}
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 text-xs font-medium text-foreground">
                      Investor password
                      <Switch
                        checked={draft.generateInvestorPassword}
                        onCheckedChange={(v) => patchDraft({ generateInvestorPassword: v })}
                      />
                    </label>
                  </div>
                </div>

                {/* Conditional Policy Override Acknowledgements */}
                {guardrails.some((g) => g.requiresAck) ? (
                  <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Explicit Policy Overrides Required
                    </div>
                    {guardrails
                      .filter((g) => g.requiresAck === "allocation")
                      .map((g) => (
                        <label
                          key={g.code}
                          className="flex items-start gap-2.5 text-xs text-foreground"
                        >
                          <Checkbox
                            checked={draft.acknowledgeAllocationOverride}
                            onCheckedChange={(v) =>
                              patchDraft({ acknowledgeAllocationOverride: v === true })
                            }
                            className="mt-0.5"
                          />
                          <span>
                            <strong>Allocation Cap Override:</strong> {g.detail}
                          </span>
                        </label>
                      ))}
                    {guardrails
                      .filter((g) => g.requiresAck === "funded-kyc")
                      .map((g) => (
                        <label
                          key={g.code}
                          className="flex items-start gap-2.5 text-xs text-foreground"
                        >
                          <Checkbox
                            checked={draft.acknowledgeFundedKycOverride}
                            onCheckedChange={(v) =>
                              patchDraft({ acknowledgeFundedKycOverride: v === true })
                            }
                            className="mt-0.5"
                          />
                          <span>
                            <strong>Funded KYC Override:</strong> {g.detail}
                          </span>
                        </label>
                      ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* ── Step 4: Review & Provision ── */}
            {step === 4 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      5. Pre-Flight Review &amp; Provisioning
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Verify every commercial, risk, and bridge parameter before creating the login.
                    </p>
                  </div>
                  <StitchButton
                    variant="surface"
                    disabled={hasBlocker || preflightState === "running"}
                    onClick={handleRunPreflight}
                  >
                    <RefreshCw
                      className={cn(
                        "h-3.5 w-3.5",
                        preflightState === "running" && "animate-spin",
                      )}
                    />
                    {preflightState === "passed"
                      ? "Pre-Flight Passed"
                      : "Run Bridge Pre-Flight Check"}
                  </StitchButton>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <StitchDetailRow
                    label="Trader"
                    value={
                      draft.traderMode === "existing"
                        ? `${selectedTrader?.name ?? "—"} (${selectedTrader?.email ?? ""})`
                        : `${draft.newTraderName} (${draft.newTraderEmail}) · NEW`
                    }
                  />
                  <StitchDetailRow
                    label="Origin"
                    value={`${ACCOUNT_ORIGIN_META[draft.origin].label}${draft.ticketRef ? ` · ${draft.ticketRef}` : ""}`}
                  />
                  <StitchDetailRow
                    label="Program & Phase"
                    value={`${draft.challengeName} · ${draft.phase}`}
                  />
                  <StitchDetailRow
                    label="Initial Balance"
                    value={formatCurrencyValue(draft.initialBalance, draft.accountCurrency)}
                  />
                  <StitchDetailRow
                    label="Risk Rules"
                    value={`Target ${draft.profitTargetPct}% · Daily ${draft.dailyDrawdownPct}% · Max ${draft.maxDrawdownPct}% (${draft.drawdownModel})`}
                  />
                  <StitchDetailRow
                    label="Split & Payout"
                    value={`${draft.traderSplitPct}/${100 - draft.traderSplitPct} · ${draft.payoutFrequency}`}
                  />
                  <StitchDetailRow
                    label="Broker Server"
                    value={`${draft.brokerPlatform} · ${draft.brokerServer}`}
                  />
                  <StitchDetailRow label="Manager Group" value={draft.managerGroup} />
                  <StitchDetailRow label="Execution Book" value={draft.executionBook} />
                  <StitchDetailRow
                    label="Billing"
                    value={
                      draft.billingMode === "create-manual-order"
                        ? `New Order ($${draft.feeUsd} · ${draft.paymentReference})`
                        : draft.billingMode === "link-existing-order"
                          ? `Linked ${draft.linkedOrderId}`
                          : "Non-billable (Comp / QA)"
                    }
                  />
                  <StitchDetailRow label="KYC Gate" value={draft.kycGate} />
                  <StitchDetailRow
                    label="Add-Ons"
                    value={
                      draft.selectedAddOnIds.length > 0
                        ? `${draft.selectedAddOnIds.length} entitlement(s) attached`
                        : "None"
                    }
                  />
                </div>

                {preflightState === "passed" ? (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-4 w-4" />
                      Bridge Pre-Flight Check Passed
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Server heartbeat OK · Manager group slot available · Risk engine ruleset ready · Audit log primed.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </StitchCard>

          {/* Footer Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 py-3 shadow-sm">
            <div className="flex items-center gap-2">
              <StitchButton
                variant="ghost"
                disabled={step === 0}
                onClick={() => {
                  setStepErrors([]);
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </StitchButton>
              <StitchButton variant="ghost" onClick={() => handleSaveDraft(false)}>
                Save Draft
              </StitchButton>
            </div>
            <span className="text-xs font-medium text-muted-foreground">
              Step {step + 1} of {STEPS.length}
            </span>
            {step < STEPS.length - 1 ? (
              <StitchButton variant="primary" onClick={handleNext}>
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </StitchButton>
            ) : (
              <StitchButton
                variant="primary"
                disabled={!canWrite || hasBlocker}
                onClick={handleProvision}
              >
                <Rocket className="h-3.5 w-3.5" />
                Provision Trading Account
              </StitchButton>
            )}
          </div>
        </div>

        {/* Right: Sticky Live Summary, Capital Allocation & Compliance Rail */}
        <div className="space-y-4 lg:col-span-4">
          <StitchCard className="p-4 space-y-3">
            <div className="text-xs font-semibold text-foreground">Live Account Summary</div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Trader</span>
                <span className="truncate font-medium text-foreground max-w-[170px]">
                  {draft.traderMode === "existing"
                    ? selectedTrader?.name ?? "None selected"
                    : draft.newTraderName || "New trader"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Origin</span>
                <span className="font-medium text-foreground">
                  {ACCOUNT_ORIGIN_META[draft.origin].accountLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Balance</span>
                <span className="font-mono font-semibold text-foreground">
                  {formatCurrencyValue(draft.initialBalance, draft.accountCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Platform / Server</span>
                <span className="font-mono text-[11px] font-medium text-foreground">
                  {draft.brokerPlatform} · {draft.brokerServer}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Drawdown</span>
                <span className="font-mono text-[11px] text-foreground">
                  {draft.dailyDrawdownPct}% / {draft.maxDrawdownPct}%
                </span>
              </div>
            </div>

            {/* Capital Allocation Cap Meter */}
            <div className="border-t border-border/60 pt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Capital Allocation Cap</span>
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    projectedAllocation > MAX_CAPITAL_ALLOCATION_USD
                      ? "text-destructive"
                      : "text-foreground",
                  )}
                >
                  ${projectedAllocation.toLocaleString()} / ${MAX_CAPITAL_ALLOCATION_USD.toLocaleString()}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    projectedAllocation > MAX_CAPITAL_ALLOCATION_USD
                      ? "bg-destructive"
                      : allocationPct >= 80
                        ? "bg-amber-500"
                        : "bg-primary",
                  )}
                  style={{ width: `${allocationPct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">
                Existing active: ${existingActiveAllocationUsd.toLocaleString()} + New: $
                {draft.initialBalance.toLocaleString()}
              </p>
            </div>
          </StitchCard>

          {/* Compliance & Risk Guardrails */}
          <StitchCard className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Live Compliance &amp; Guardrails
              </span>
              <span
                className={cn(
                  "text-[11px] font-semibold",
                  hasBlocker
                    ? "text-destructive"
                    : guardrails.length > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {hasBlocker
                  ? "Blocked"
                  : guardrails.length > 0
                    ? `${guardrails.length} Warning(s)`
                    : "All Clear"}
              </span>
            </div>

            {guardrails.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Passed blacklist, sanctions, allocation cap, and server checks.
              </div>
            ) : (
              <div className="space-y-2">
                {guardrails.map((g) => (
                  <div
                    key={g.code}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-[11px]",
                      g.severity === "blocker"
                        ? "border-destructive/40 bg-destructive/5 text-destructive"
                        : "border-amber-500/40 bg-amber-500/5 text-amber-800 dark:text-amber-300",
                    )}
                  >
                    <div className="font-semibold">{g.title}</div>
                    <p className="mt-0.5 text-[10px] opacity-90">{g.detail}</p>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate("kyc")}
              className="text-[11px] font-medium text-primary hover:underline"
            >
              Open KYC &amp; Compliance Console →
            </button>
          </StitchCard>

          {/* Recently Provisioned Manual Accounts */}
          {recentManualRecords.length > 0 ? (
            <StitchCard className="p-4 space-y-2.5">
              <div className="text-xs font-semibold text-foreground">
                Recently Provisioned ({recentManualRecords.length})
              </div>
              <div className="divide-y divide-border/60">
                {recentManualRecords.map((rec) => (
                  <button
                    key={rec.account.id}
                    type="button"
                    onClick={() => navigate(`account-workspace?id=${encodeURIComponent(rec.account.id)}`)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:bg-muted/30 rounded px-1 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-foreground">
                        {rec.credentials.login}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {rec.account.traderName} · {ACCOUNT_ORIGIN_META[rec.origin].accountLabel}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {formatCurrencyValue(rec.account.balance, currency)}
                    </span>
                  </button>
                ))}
              </div>
            </StitchCard>
          ) : null}
        </div>
      </div>

      {/* Program Template Picker Sheet */}
      <StitchSheet
        open={templateSheetOpen}
        onOpenChange={setTemplateSheetOpen}
        title="Load Challenge Program Template"
        description="Choose a live published template or built-in preset for your firm archetype."
      >
        <div className="space-y-2">
          {presets.map((p) => {
            const expanded = previewPresetId === p.id;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-border/70 bg-card p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{p.name}</span>
                      <StitchPill tone={p.source === "published-template" ? "positive" : "info"}>
                        {p.source === "published-template" ? "Published" : "Preset"}
                      </StitchPill>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{p.description}</p>
                  </div>
                  <StitchButton
                    variant="primary"
                    onClick={() => {
                      applyPreset(p);
                      setTemplateSheetOpen(false);
                      toast({ title: "Template applied", description: `${p.name} loaded into wizard.` });
                    }}
                  >
                    Apply
                  </StitchButton>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
                  <span className="font-mono">
                    ${p.initialBalance.toLocaleString()} · {p.modelType} · {p.dailyDrawdownPct}% / {p.maxDrawdownPct}% DD · {p.traderSplitPct}% split
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewPresetId(expanded ? null : p.id)}
                    className="font-medium text-primary hover:underline"
                  >
                    {expanded ? "Hide" : "Details"}
                  </button>
                </div>
                {expanded ? (
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/30 p-2 text-[11px]">
                    <span>Target: {p.profitTargetPct}%</span>
                    <span>Leverage: {p.leverage}</span>
                    <span>Drawdown: {p.drawdownModel}</span>
                    <span>Payout: {p.payoutFrequency}</span>
                    <span>Weekend: {p.allowWeekendHolding ? "Yes" : "No"}</span>
                    <span>News: {p.allowNewsTrading ? "Yes" : "No"}</span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </StitchSheet>
    </div>
  );
}
