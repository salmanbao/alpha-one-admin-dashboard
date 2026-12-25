"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  Lock,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  togglePayoutMethod,
  type PayoutMethod,
} from "@/lib/platform/payout-filters";
import {
  usePayoutPolicyStore,
  type GlobalPayoutPolicy,
  type TenantPayoutPolicyOverride,
} from "@/lib/platform/payout-policy-store";
import { cn } from "@/lib/utils";

const MIN_SLA_DAYS = 1;
const MAX_SLA_DAYS = 30;
const MIN_FEE_BPS = 0;
const MAX_FEE_BPS = 500;
const MIN_CADENCE_DAYS = 1;
const MAX_CADENCE_DAYS = 90;
const MIN_VELOCITY = 0;
const MAX_VELOCITY = 50;
const MIN_AMOUNT = 0;
const MAX_AMOUNT = 1_000_000;

const METHOD_OPTIONS: { id: PayoutMethod; label: string }[] = [
  { id: "bank-transfer", label: "Bank Transfer" },
  { id: "crypto", label: "Crypto" },
  { id: "paypal", label: "PayPal" },
  { id: "skrill", label: "Skrill" },
];

type OverrideFieldKey =
  | "onTimeSlaDays"
  | "minRequest"
  | "maxRequest"
  | "processingFeeBps"
  | "cadenceDays"
  | "velocityLimit"
  | "largeAmountThreshold"
  | "availableMethods"
  | "methodEnabled";

type CustomFlags = Record<OverrideFieldKey, boolean>;

const EMPTY_FLAGS: CustomFlags = {
  onTimeSlaDays: false,
  minRequest: false,
  maxRequest: false,
  processingFeeBps: false,
  cadenceDays: false,
  velocityLimit: false,
  largeAmountThreshold: false,
  availableMethods: false,
  methodEnabled: false,
};

function policiesEqual(a: GlobalPayoutPolicy, b: GlobalPayoutPolicy): boolean {
  const ma = [...a.availableMethods].sort().join(",");
  const mb = [...b.availableMethods].sort().join(",");
  return (
    a.onTimeSlaDays === b.onTimeSlaDays &&
    a.defaultMinRequest === b.defaultMinRequest &&
    a.defaultMaxRequest === b.defaultMaxRequest &&
    a.defaultProcessingFeeBps === b.defaultProcessingFeeBps &&
    a.defaultCadenceDays === b.defaultCadenceDays &&
    a.defaultVelocityLimit === b.defaultVelocityLimit &&
    a.largeAmountThreshold === b.largeAmountThreshold &&
    a.defaultMethodEnabled === b.defaultMethodEnabled &&
    ma === mb
  );
}

function validatePolicyValues(values: {
  onTimeSlaDays: number;
  minRequest: number;
  maxRequest: number;
  processingFeeBps: number;
  cadenceDays: number;
  velocityLimit: number;
  largeAmountThreshold: number;
  availableMethods: string[];
}): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(values.onTimeSlaDays) || values.onTimeSlaDays < MIN_SLA_DAYS || values.onTimeSlaDays > MAX_SLA_DAYS) {
    errors.push(`SLA must be between ${MIN_SLA_DAYS} and ${MAX_SLA_DAYS} days.`);
  }
  if (!Number.isFinite(values.minRequest) || values.minRequest < MIN_AMOUNT || values.minRequest > MAX_AMOUNT) {
    errors.push(`Min request must be between ${MIN_AMOUNT} and ${MAX_AMOUNT.toLocaleString()}.`);
  }
  if (!Number.isFinite(values.maxRequest) || values.maxRequest < MIN_AMOUNT || values.maxRequest > MAX_AMOUNT) {
    errors.push(`Max request must be between ${MIN_AMOUNT} and ${MAX_AMOUNT.toLocaleString()}.`);
  }
  if (values.minRequest > values.maxRequest) {
    errors.push("Min request cannot exceed Max request.");
  }
  if (!Number.isFinite(values.processingFeeBps) || values.processingFeeBps < MIN_FEE_BPS || values.processingFeeBps > MAX_FEE_BPS) {
    errors.push(`Processing fee must be between ${MIN_FEE_BPS} and ${MAX_FEE_BPS} bps.`);
  }
  if (!Number.isFinite(values.cadenceDays) || values.cadenceDays < MIN_CADENCE_DAYS || values.cadenceDays > MAX_CADENCE_DAYS) {
    errors.push(`Cadence must be between ${MIN_CADENCE_DAYS} and ${MAX_CADENCE_DAYS} days.`);
  }
  if (!Number.isFinite(values.velocityLimit) || values.velocityLimit < MIN_VELOCITY || values.velocityLimit > MAX_VELOCITY) {
    errors.push(`Velocity limit must be between ${MIN_VELOCITY} and ${MAX_VELOCITY}.`);
  }
  if (!Number.isFinite(values.largeAmountThreshold) || values.largeAmountThreshold < MIN_AMOUNT || values.largeAmountThreshold > MAX_AMOUNT) {
    errors.push(`Large-amount review threshold must be between ${MIN_AMOUNT} and ${MAX_AMOUNT.toLocaleString()}.`);
  }
  if (values.availableMethods.length < 1) {
    errors.push("At least one payout method must remain enabled.");
  }
  return errors;
}

function parseNumberOrRaw(raw: string, fallback: number): number {
  if (raw.trim() === "") return NaN;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function PayoutPolicyConsolePage() {
  const { user, navigate } = usePlatform();
  const policyStore = usePayoutPolicyStore();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove =
    !isReadOnly && can(["*", "payout.approve", "payout.*", "platform.billing.*"], user);

  const globalPolicy = policyStore.global;
  const overrides = policyStore.overrides;

  const tenantMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const activeTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const resolveTenantName = (tid: string): string => tenantMap.get(tid) ?? tid;

  // Buffered global defaults draft (zero per-keystroke localStorage/audit spam)
  const [draft, setDraft] = useState<GlobalPayoutPolicy>(() => ({
    ...globalPolicy,
    availableMethods: [...globalPolicy.availableMethods],
  }));
  const isDirty = !policiesEqual(draft, globalPolicy);

  useEffect(() => {
    if (!isDirty) {
      setDraft({
        ...globalPolicy,
        availableMethods: [...globalPolicy.availableMethods],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalPolicy]);

  const draftErrors = useMemo(
    () =>
      validatePolicyValues({
        onTimeSlaDays: draft.onTimeSlaDays,
        minRequest: draft.defaultMinRequest,
        maxRequest: draft.defaultMaxRequest,
        processingFeeBps: draft.defaultProcessingFeeBps,
        cadenceDays: draft.defaultCadenceDays,
        velocityLimit: draft.defaultVelocityLimit,
        largeAmountThreshold: draft.largeAmountThreshold,
        availableMethods: draft.availableMethods,
      }),
    [draft],
  );

  const globalDiffPatch = useMemo((): Partial<GlobalPayoutPolicy> => {
    const patch: Partial<GlobalPayoutPolicy> = {};
    if (draft.onTimeSlaDays !== globalPolicy.onTimeSlaDays) patch.onTimeSlaDays = draft.onTimeSlaDays;
    if (draft.defaultMinRequest !== globalPolicy.defaultMinRequest) patch.defaultMinRequest = draft.defaultMinRequest;
    if (draft.defaultMaxRequest !== globalPolicy.defaultMaxRequest) patch.defaultMaxRequest = draft.defaultMaxRequest;
    if (draft.defaultProcessingFeeBps !== globalPolicy.defaultProcessingFeeBps) patch.defaultProcessingFeeBps = draft.defaultProcessingFeeBps;
    if (draft.defaultCadenceDays !== globalPolicy.defaultCadenceDays) patch.defaultCadenceDays = draft.defaultCadenceDays;
    if (draft.defaultVelocityLimit !== globalPolicy.defaultVelocityLimit) patch.defaultVelocityLimit = draft.defaultVelocityLimit;
    if (draft.largeAmountThreshold !== globalPolicy.largeAmountThreshold) patch.largeAmountThreshold = draft.largeAmountThreshold;
    if (draft.defaultMethodEnabled !== globalPolicy.defaultMethodEnabled) patch.defaultMethodEnabled = draft.defaultMethodEnabled;
    const prevMethods = [...globalPolicy.availableMethods].sort().join(",");
    const nextMethods = [...draft.availableMethods].sort().join(",");
    if (prevMethods !== nextMethods) patch.availableMethods = [...draft.availableMethods];
    return patch;
  }, [draft, globalPolicy]);

  // Confirmation dialogs
  const [globalCommitOpen, setGlobalCommitOpen] = useState(false);
  const [confirmResetTenant, setConfirmResetTenant] = useState<string | null>(null);

  // Tenant override edit dialog + staged sensitive commit
  const [editingTenant, setEditingTenant] = useState<string | null>(null);
  const [customFlags, setCustomFlags] = useState<CustomFlags>(EMPTY_FLAGS);
  const [editingValues, setEditingValues] = useState<{
    onTimeSlaDays: number;
    minRequest: number;
    maxRequest: number;
    processingFeeBps: number;
    cadenceDays: number;
    velocityLimit: number;
    largeAmountThreshold: number;
    availableMethods: PayoutMethod[];
    methodEnabled: boolean;
  }>({
    onTimeSlaDays: globalPolicy.onTimeSlaDays,
    minRequest: globalPolicy.defaultMinRequest,
    maxRequest: globalPolicy.defaultMaxRequest,
    processingFeeBps: globalPolicy.defaultProcessingFeeBps,
    cadenceDays: globalPolicy.defaultCadenceDays,
    velocityLimit: globalPolicy.defaultVelocityLimit,
    largeAmountThreshold: globalPolicy.largeAmountThreshold,
    availableMethods: [...globalPolicy.availableMethods],
    methodEnabled: globalPolicy.defaultMethodEnabled,
  });

  const [pendingTenantCommit, setPendingTenantCommit] = useState<{
    override: TenantPayoutPolicyOverride;
    beforeState: Record<string, unknown>;
    afterState: Record<string, unknown>;
  } | null>(null);

  const openTenantEditor = (tid: string) => {
    const existing = overrides.find((o) => o.tenantId === tid);
    const effective = policyStore.getEffectivePolicy(tid);
    setEditingTenant(tid);
    setCustomFlags({
      onTimeSlaDays: existing?.onTimeSlaDays !== undefined,
      minRequest: existing?.minRequest !== undefined,
      maxRequest: existing?.maxRequest !== undefined,
      processingFeeBps: existing?.processingFeeBps !== undefined,
      cadenceDays: existing?.cadenceDays !== undefined,
      velocityLimit: existing?.velocityLimit !== undefined,
      largeAmountThreshold: existing?.largeAmountThreshold !== undefined,
      availableMethods: existing?.availableMethods !== undefined,
      methodEnabled: existing?.methodEnabled !== undefined,
    });
    setEditingValues({
      onTimeSlaDays: effective.onTimeSlaDays,
      minRequest: effective.defaultMinRequest,
      maxRequest: effective.defaultMaxRequest,
      processingFeeBps: effective.defaultProcessingFeeBps,
      cadenceDays: effective.defaultCadenceDays,
      velocityLimit: effective.defaultVelocityLimit,
      largeAmountThreshold: effective.largeAmountThreshold,
      availableMethods: [...effective.availableMethods],
      methodEnabled: effective.defaultMethodEnabled,
    });
  };

  const closeTenantEditor = () => {
    setEditingTenant(null);
    setCustomFlags(EMPTY_FLAGS);
  };

  const effectivePreview = useMemo(
    () => ({
      onTimeSlaDays: customFlags.onTimeSlaDays
        ? editingValues.onTimeSlaDays
        : globalPolicy.onTimeSlaDays,
      minRequest: customFlags.minRequest
        ? editingValues.minRequest
        : globalPolicy.defaultMinRequest,
      maxRequest: customFlags.maxRequest
        ? editingValues.maxRequest
        : globalPolicy.defaultMaxRequest,
      processingFeeBps: customFlags.processingFeeBps
        ? editingValues.processingFeeBps
        : globalPolicy.defaultProcessingFeeBps,
      cadenceDays: customFlags.cadenceDays
        ? editingValues.cadenceDays
        : globalPolicy.defaultCadenceDays,
      velocityLimit: customFlags.velocityLimit
        ? editingValues.velocityLimit
        : globalPolicy.defaultVelocityLimit,
      largeAmountThreshold: customFlags.largeAmountThreshold
        ? editingValues.largeAmountThreshold
        : globalPolicy.largeAmountThreshold,
      availableMethods: customFlags.availableMethods
        ? editingValues.availableMethods
        : globalPolicy.availableMethods,
      methodEnabled: customFlags.methodEnabled
        ? editingValues.methodEnabled
        : globalPolicy.defaultMethodEnabled,
    }),
    [customFlags, editingValues, globalPolicy],
  );

  const tenantErrors = useMemo(
    () => validatePolicyValues(effectivePreview),
    [effectivePreview],
  );

  const stageTenantOverride = () => {
    if (!editingTenant || tenantErrors.length > 0 || !canApprove) return;
    const override: TenantPayoutPolicyOverride = { tenantId: editingTenant };
    if (customFlags.onTimeSlaDays) override.onTimeSlaDays = editingValues.onTimeSlaDays;
    if (customFlags.minRequest) override.minRequest = editingValues.minRequest;
    if (customFlags.maxRequest) override.maxRequest = editingValues.maxRequest;
    if (customFlags.processingFeeBps) override.processingFeeBps = editingValues.processingFeeBps;
    if (customFlags.cadenceDays) override.cadenceDays = editingValues.cadenceDays;
    if (customFlags.velocityLimit) override.velocityLimit = editingValues.velocityLimit;
    if (customFlags.largeAmountThreshold) override.largeAmountThreshold = editingValues.largeAmountThreshold;
    if (customFlags.availableMethods) override.availableMethods = [...editingValues.availableMethods];
    if (customFlags.methodEnabled) override.methodEnabled = editingValues.methodEnabled;

    const currentEffective = policyStore.getEffectivePolicy(editingTenant);
    const beforeState: Record<string, unknown> = {
      onTimeSlaDays: currentEffective.onTimeSlaDays,
      minRequest: currentEffective.defaultMinRequest,
      maxRequest: currentEffective.defaultMaxRequest,
      processingFeeBps: currentEffective.defaultProcessingFeeBps,
      cadenceDays: currentEffective.defaultCadenceDays,
      velocityLimit: currentEffective.defaultVelocityLimit,
      largeAmountThreshold: currentEffective.largeAmountThreshold,
      availableMethods: currentEffective.availableMethods.join(", "),
      methodEnabled: currentEffective.defaultMethodEnabled,
    };
    const afterState: Record<string, unknown> = {
      onTimeSlaDays: effectivePreview.onTimeSlaDays,
      minRequest: effectivePreview.minRequest,
      maxRequest: effectivePreview.maxRequest,
      processingFeeBps: effectivePreview.processingFeeBps,
      cadenceDays: effectivePreview.cadenceDays,
      velocityLimit: effectivePreview.velocityLimit,
      largeAmountThreshold: effectivePreview.largeAmountThreshold,
      availableMethods: effectivePreview.availableMethods.join(", "),
      methodEnabled: effectivePreview.methodEnabled,
    };

    // Close edit dialog before opening SensitiveActionDialog (no nested dialogs)
    closeTenantEditor();
    setPendingTenantCommit({ override, beforeState, afterState });
  };

  const handleResetTenant = (tid: string) => {
    if (!canApprove) return;
    policyStore.removeTenantOverride(tid, user.name);
    toast({
      title: "Tenant override cleared",
      description: `${resolveTenantName(tid)} now inherits global payout policy defaults.`,
    });
    setConfirmResetTenant(null);
  };

  const handleExportCsv = () => {
    const rows = activeTenants.map((t) => {
      const eff = policyStore.getEffectivePolicy(t.id);
      const hasOverride = overrides.some((o) => o.tenantId === t.id);
      return {
        tenantId: t.id,
        tenantName: t.name,
        mode: hasOverride ? "Custom Override" : "Inherited Global",
        slaDays: eff.onTimeSlaDays,
        minRequest: eff.defaultMinRequest,
        maxRequest: eff.defaultMaxRequest,
        feeBps: eff.defaultProcessingFeeBps,
        cadenceDays: eff.defaultCadenceDays,
        velocityLimit: eff.defaultVelocityLimit,
        largeAmountThreshold: eff.largeAmountThreshold,
        methodEnabled: eff.defaultMethodEnabled ? "Yes" : "No",
        methods: eff.availableMethods.join(" | "),
      };
    });
    if (rows.length === 0) return;
    exportToCsv(
      rows,
      [
        { key: "tenantName", header: "Tenant", value: (r) => r.tenantName },
        { key: "mode", header: "Policy Mode", value: (r) => r.mode },
        { key: "slaDays", header: "SLA (days)", value: (r) => r.slaDays },
        { key: "minRequest", header: "Min Request (base)", value: (r) => r.minRequest },
        { key: "maxRequest", header: "Max Request (base)", value: (r) => r.maxRequest },
        { key: "feeBps", header: "Processing Fee (bps)", value: (r) => r.feeBps },
        { key: "cadenceDays", header: "Cadence (days)", value: (r) => r.cadenceDays },
        { key: "velocityLimit", header: "Velocity Limit", value: (r) => r.velocityLimit },
        { key: "largeAmountThreshold", header: "Large-Amount Review", value: (r) => r.largeAmountThreshold },
        { key: "methodEnabled", header: "Methods Enabled", value: (r) => r.methodEnabled },
        { key: "methods", header: "Available Methods", value: (r) => r.methods },
      ],
      `payout-policies-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.policy.exported",
      target: "payout-policy-console",
      severity: "info",
      detail: `Exported effective payout policy matrix for ${rows.length} tenant(s).`,
    });
  };

  const renderInheritToggle = (field: OverrideFieldKey) => {
    const isCustom = customFlags[field];
    return (
      <Button
        type="button"
        variant={isCustom ? "secondary" : "ghost"}
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={() =>
          setCustomFlags((prev) => ({
            ...prev,
            [field]: !prev[field],
          }))
        }
      >
        {isCustom ? "Custom" : "Inherit"}
      </Button>
    );
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isDirty
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isDirty
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {isDirty
                  ? "Unsaved global draft changes"
                  : `${overrides.length} tenant override${overrides.length === 1 ? "" : "s"} active`}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Policy Console
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Governance engine for global payout defaults and per-tenant overrides. Policy mutations stage maker-checker diffs via Approval Center before taking effect.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={activeTenants.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("approval-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Approval Center
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Payout policy summary metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Global SLA Target</span>
              <Clock className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {globalPolicy.onTimeSlaDays}d
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cadence {globalPolicy.defaultCadenceDays}d · {globalPolicy.defaultVelocityLimit} payouts/window
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Global Request Bounds</span>
              <Settings2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-lg font-semibold tracking-tight tabular-nums whitespace-nowrap text-foreground">
              {formatCurrency(globalPolicy.defaultMinRequest)} – {formatCurrency(globalPolicy.defaultMaxRequest)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Large-amount review above {formatCurrency(globalPolicy.largeAmountThreshold)}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Processing Fee</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {globalPolicy.defaultProcessingFeeBps} bps
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {(globalPolicy.defaultProcessingFeeBps / 100).toFixed(2)}% default fee
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenant Overrides</span>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {overrides.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {activeTenants.length} active prop firm tenant{activeTenants.length === 1 ? "" : "s"}
            </p>
          </div>
        </section>

        {/* ══ Global Defaults (Buffered Draft) ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-2 border-b border-border/60 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Global Defaults (Buffered Draft)</h2>
              <p className="text-xs text-muted-foreground">
                Changes stay local until committed through two-operator review with before/after diff.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isDirty ? (
                <StatusBadge tone="warning">Unsaved changes</StatusBadge>
              ) : (
                <StatusBadge tone="success">Synced with live policy</StatusBadge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="gp-sla">On-time SLA (days)</Label>
                <Input
                  id="gp-sla"
                  type="number"
                  min={MIN_SLA_DAYS}
                  max={MAX_SLA_DAYS}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.onTimeSlaDays) ? draft.onTimeSlaDays : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      onTimeSlaDays: parseNumberOrRaw(e.target.value, prev.onTimeSlaDays),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-min">Min Request (base)</Label>
                <Input
                  id="gp-min"
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.defaultMinRequest) ? draft.defaultMinRequest : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultMinRequest: parseNumberOrRaw(e.target.value, prev.defaultMinRequest),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-max">Max Request (base)</Label>
                <Input
                  id="gp-max"
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.defaultMaxRequest) ? draft.defaultMaxRequest : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultMaxRequest: parseNumberOrRaw(e.target.value, prev.defaultMaxRequest),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-fee">Processing Fee (bps)</Label>
                <Input
                  id="gp-fee"
                  type="number"
                  min={MIN_FEE_BPS}
                  max={MAX_FEE_BPS}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.defaultProcessingFeeBps) ? draft.defaultProcessingFeeBps : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultProcessingFeeBps: parseNumberOrRaw(
                        e.target.value,
                        prev.defaultProcessingFeeBps,
                      ),
                    }))
                  }
                />
                <p className="text-[11px] text-muted-foreground">100 bps = 1.00%</p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-cadence">Cadence Window (days)</Label>
                <Input
                  id="gp-cadence"
                  type="number"
                  min={MIN_CADENCE_DAYS}
                  max={MAX_CADENCE_DAYS}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.defaultCadenceDays) ? draft.defaultCadenceDays : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultCadenceDays: parseNumberOrRaw(e.target.value, prev.defaultCadenceDays),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-velocity">Velocity Limit / Cadence</Label>
                <Input
                  id="gp-velocity"
                  type="number"
                  min={MIN_VELOCITY}
                  max={MAX_VELOCITY}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.defaultVelocityLimit) ? draft.defaultVelocityLimit : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultVelocityLimit: parseNumberOrRaw(
                        e.target.value,
                        prev.defaultVelocityLimit,
                      ),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="gp-large">Large-Amount Review</Label>
                <Input
                  id="gp-large"
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  disabled={!canApprove}
                  value={Number.isFinite(draft.largeAmountThreshold) ? draft.largeAmountThreshold : ""}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      largeAmountThreshold: parseNumberOrRaw(
                        e.target.value,
                        prev.largeAmountThreshold,
                      ),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Global Payout Kill-Switch</Label>
                <label className="flex items-center gap-2 rounded-md border border-border/80 px-3 py-2 text-xs">
                  <Checkbox
                    checked={draft.defaultMethodEnabled}
                    disabled={!canApprove}
                    onCheckedChange={(v) =>
                      setDraft((prev) => ({
                        ...prev,
                        defaultMethodEnabled: v === true,
                      }))
                    }
                  />
                  <span>Methods enabled globally</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/60 pt-3">
              <Label>Available Settlement Methods</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {METHOD_OPTIONS.map((m) => {
                  const checked = draft.availableMethods.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border/80 px-3 py-2 text-xs"
                    >
                      <Checkbox
                        checked={checked}
                        disabled={!canApprove}
                        onCheckedChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            availableMethods: togglePayoutMethod(
                              prev.availableMethods as PayoutMethod[],
                              m.id,
                              v === true,
                            ),
                          }))
                        }
                      />
                      <span>{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {draftErrors.length > 0 ? (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:border-rose-400/40 dark:text-rose-300"
              >
                <ul className="list-disc list-inside space-y-0.5">
                  {draftErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {canApprove ? (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isDirty}
                  onClick={() =>
                    setDraft({
                      ...globalPolicy,
                      availableMethods: [...globalPolicy.availableMethods],
                    })
                  }
                >
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                  Reset Draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isDirty || draftErrors.length > 0}
                  onClick={() => setGlobalCommitOpen(true)}
                >
                  <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                  Submit Global Policy Update
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* ══ Per-Tenant Overrides ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-2 border-b border-border/60 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Per-Tenant Overrides</h2>
              <p className="text-xs text-muted-foreground">
                Each field can inherit platform global defaults or enforce a custom tenant-scoped value.
              </p>
            </div>
            <Badge variant="outline" className="w-fit text-xs">
              {overrides.length} tenant{overrides.length === 1 ? "" : "s"} customized
            </Badge>
          </CardHeader>
          <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeTenants.map((tenant) => {
              const effective = policyStore.getEffectivePolicy(tenant.id);
              const override = overrides.find((o) => o.tenantId === tenant.id);
              const hasOverride = Boolean(override);
              return (
                <div
                  key={tenant.id}
                  className={cn(
                    "flex flex-col justify-between rounded-lg border p-4",
                    hasOverride
                      ? "border-primary/40 bg-primary/5"
                      : "border-border/80 bg-card",
                  )}
                >
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{tenant.name}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {hasOverride ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Custom
                          </Badge>
                        ) : null}
                        <StatusBadge tone="success">
                          {effective.onTimeSlaDays}d SLA
                        </StatusBadge>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 text-xs text-muted-foreground sm:grid-cols-2">
                      <div className="font-mono tabular-nums">
                        Min: {formatCurrency(effective.defaultMinRequest)}
                      </div>
                      <div className="font-mono tabular-nums">
                        Max: {formatCurrency(effective.defaultMaxRequest)}
                      </div>
                      <div className="font-mono tabular-nums">
                        Fee: {effective.defaultProcessingFeeBps} bps
                      </div>
                      <div className="font-mono tabular-nums">
                        Vel: {effective.defaultVelocityLimit}/{effective.defaultCadenceDays}d
                      </div>
                      <div className="font-mono tabular-nums sm:col-span-2">
                        Review: {formatCurrency(effective.largeAmountThreshold)}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {effective.availableMethods.map((m) => (
                        <Badge key={m} variant="outline" className="text-[10px] capitalize">
                          {m}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {canApprove ? (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => openTenantEditor(tenant.id)}
                      >
                        <Settings2 className="me-1.5 h-3.5 w-3.5" />
                        {hasOverride ? "Configure" : "Override"}
                      </Button>
                      {hasOverride ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-muted-foreground"
                          onClick={() => setConfirmResetTenant(tenant.id)}
                        >
                          <RotateCcw className="me-1 h-3 w-3" /> Reset
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>

      {/* Edit Tenant Override Dialog (All 8+1 Fields with Inherit vs Custom) */}
      <Dialog
        open={editingTenant !== null}
        onOpenChange={(open) => {
          if (!open) closeTenantEditor();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Tenant Payout Policy — {editingTenant ? resolveTenantName(editingTenant) : ""}
            </DialogTitle>
            <DialogDescription>
              Toggle any field between Inherit (uses global default) and Custom (tenant override). Committing stages a peer-approval request.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-3 py-2 text-sm sm:grid-cols-2">
            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-sla">On-time SLA (days)</Label>
                {renderInheritToggle("onTimeSlaDays")}
              </div>
              <Input
                id="to-sla"
                type="number"
                min={MIN_SLA_DAYS}
                max={MAX_SLA_DAYS}
                disabled={!customFlags.onTimeSlaDays}
                value={
                  customFlags.onTimeSlaDays
                    ? (Number.isFinite(editingValues.onTimeSlaDays) ? editingValues.onTimeSlaDays : "")
                    : globalPolicy.onTimeSlaDays
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    onTimeSlaDays: parseNumberOrRaw(e.target.value, prev.onTimeSlaDays),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-fee">Processing Fee (bps)</Label>
                {renderInheritToggle("processingFeeBps")}
              </div>
              <Input
                id="to-fee"
                type="number"
                min={MIN_FEE_BPS}
                max={MAX_FEE_BPS}
                disabled={!customFlags.processingFeeBps}
                value={
                  customFlags.processingFeeBps
                    ? (Number.isFinite(editingValues.processingFeeBps) ? editingValues.processingFeeBps : "")
                    : globalPolicy.defaultProcessingFeeBps
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    processingFeeBps: parseNumberOrRaw(e.target.value, prev.processingFeeBps),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-min">Min Request (base)</Label>
                {renderInheritToggle("minRequest")}
              </div>
              <Input
                id="to-min"
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                disabled={!customFlags.minRequest}
                value={
                  customFlags.minRequest
                    ? (Number.isFinite(editingValues.minRequest) ? editingValues.minRequest : "")
                    : globalPolicy.defaultMinRequest
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    minRequest: parseNumberOrRaw(e.target.value, prev.minRequest),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-max">Max Request (base)</Label>
                {renderInheritToggle("maxRequest")}
              </div>
              <Input
                id="to-max"
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                disabled={!customFlags.maxRequest}
                value={
                  customFlags.maxRequest
                    ? (Number.isFinite(editingValues.maxRequest) ? editingValues.maxRequest : "")
                    : globalPolicy.defaultMaxRequest
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    maxRequest: parseNumberOrRaw(e.target.value, prev.maxRequest),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-cadence">Cadence Window (days)</Label>
                {renderInheritToggle("cadenceDays")}
              </div>
              <Input
                id="to-cadence"
                type="number"
                min={MIN_CADENCE_DAYS}
                max={MAX_CADENCE_DAYS}
                disabled={!customFlags.cadenceDays}
                value={
                  customFlags.cadenceDays
                    ? (Number.isFinite(editingValues.cadenceDays) ? editingValues.cadenceDays : "")
                    : globalPolicy.defaultCadenceDays
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    cadenceDays: parseNumberOrRaw(e.target.value, prev.cadenceDays),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-velocity">Velocity Limit / Cadence</Label>
                {renderInheritToggle("velocityLimit")}
              </div>
              <Input
                id="to-velocity"
                type="number"
                min={MIN_VELOCITY}
                max={MAX_VELOCITY}
                disabled={!customFlags.velocityLimit}
                value={
                  customFlags.velocityLimit
                    ? (Number.isFinite(editingValues.velocityLimit) ? editingValues.velocityLimit : "")
                    : globalPolicy.defaultVelocityLimit
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    velocityLimit: parseNumberOrRaw(e.target.value, prev.velocityLimit),
                  }))
                }
              />
            </div>

            <div className="space-y-1 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="to-large">Large-Amount Review</Label>
                {renderInheritToggle("largeAmountThreshold")}
              </div>
              <Input
                id="to-large"
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                disabled={!customFlags.largeAmountThreshold}
                value={
                  customFlags.largeAmountThreshold
                    ? (Number.isFinite(editingValues.largeAmountThreshold) ? editingValues.largeAmountThreshold : "")
                    : globalPolicy.largeAmountThreshold
                }
                onChange={(e) =>
                  setEditingValues((prev) => ({
                    ...prev,
                    largeAmountThreshold: parseNumberOrRaw(
                      e.target.value,
                      prev.largeAmountThreshold,
                    ),
                  }))
                }
              />
            </div>

            <div className="space-y-1.5 rounded-md border border-border/70 p-2.5">
              <div className="flex items-center justify-between">
                <Label>Methods Enabled</Label>
                {renderInheritToggle("methodEnabled")}
              </div>
              <label className="flex items-center gap-2 pt-1.5 text-xs">
                <Checkbox
                  checked={
                    customFlags.methodEnabled
                      ? editingValues.methodEnabled
                      : globalPolicy.defaultMethodEnabled
                  }
                  disabled={!customFlags.methodEnabled}
                  onCheckedChange={(v) =>
                    setEditingValues((prev) => ({
                      ...prev,
                      methodEnabled: v === true,
                    }))
                  }
                />
                <span>Allow payout requests for this tenant</span>
              </label>
            </div>

            <div className="space-y-1.5 rounded-md border border-border/70 p-2.5 sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Available Methods</Label>
                {renderInheritToggle("availableMethods")}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
                {METHOD_OPTIONS.map((m) => {
                  const list = customFlags.availableMethods
                    ? editingValues.availableMethods
                    : globalPolicy.availableMethods;
                  return (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-2 text-xs"
                    >
                      <Checkbox
                        checked={list.includes(m.id)}
                        disabled={!customFlags.availableMethods}
                        onCheckedChange={(v) =>
                          setEditingValues((prev) => ({
                            ...prev,
                            availableMethods: togglePayoutMethod(
                              prev.availableMethods,
                              m.id,
                              v === true,
                            ),
                          }))
                        }
                      />
                      <span>{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {tenantErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:border-rose-400/40 dark:text-rose-300"
            >
              <ul className="list-disc list-inside space-y-0.5">
                {tenantErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:justify-between">
            <div>
              {editingTenant && overrides.some((o) => o.tenantId === editingTenant) ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => {
                    const tid = editingTenant;
                    // Close edit dialog before opening Reset AlertDialog (no nested dialogs)
                    closeTenantEditor();
                    setConfirmResetTenant(tid);
                  }}
                >
                  <RotateCcw className="me-1 h-3.5 w-3.5" /> Reset to Global
                </Button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={closeTenantEditor}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={tenantErrors.length > 0 || !canApprove}
                onClick={stageTenantOverride}
              >
                <CheckCircle2 className="me-1 h-4 w-4" /> Submit Override
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Global Policy Sensitive Action Dialog */}
      <SensitiveActionDialog
        open={globalCommitOpen}
        onOpenChange={setGlobalCommitOpen}
        actionKey="payout_policy.global_update"
        title="Update Global Payout Policy Defaults"
        consequence="Updates platform-wide payout policy defaults for all inheriting tenants after second-operator approval."
        blastRadius={[
          `Affects every non-overridden tenant across ${activeTenants.length} active firms.`,
          `Changed fields: ${Object.keys(globalDiffPatch).join(", ") || "none"}.`,
          "Routes to Approval Center for maker-checker sign-off before persistence.",
        ]}
        twoOperator
        requireReason
        beforeState={{
          onTimeSlaDays: globalPolicy.onTimeSlaDays,
          defaultMinRequest: globalPolicy.defaultMinRequest,
          defaultMaxRequest: globalPolicy.defaultMaxRequest,
          defaultProcessingFeeBps: globalPolicy.defaultProcessingFeeBps,
          defaultCadenceDays: globalPolicy.defaultCadenceDays,
          defaultVelocityLimit: globalPolicy.defaultVelocityLimit,
          largeAmountThreshold: globalPolicy.largeAmountThreshold,
          defaultMethodEnabled: globalPolicy.defaultMethodEnabled,
          availableMethods: globalPolicy.availableMethods.join(", "),
        }}
        afterState={{
          onTimeSlaDays: draft.onTimeSlaDays,
          defaultMinRequest: draft.defaultMinRequest,
          defaultMaxRequest: draft.defaultMaxRequest,
          defaultProcessingFeeBps: draft.defaultProcessingFeeBps,
          defaultCadenceDays: draft.defaultCadenceDays,
          defaultVelocityLimit: draft.defaultVelocityLimit,
          largeAmountThreshold: draft.largeAmountThreshold,
          defaultMethodEnabled: draft.defaultMethodEnabled,
          availableMethods: draft.availableMethods.join(", "),
        }}
        approvalPayload={{ patch: globalDiffPatch }}
        onExecute={() => {
          policyStore.updateGlobalDefaults(globalDiffPatch, user.name);
        }}
        onApprovalInitiated={() => {
          setDraft({
            ...globalPolicy,
            availableMethods: [...globalPolicy.availableMethods],
          });
          toast({
            title: "Global policy update submitted",
            description: "Queued in Approval Center for second-operator sign-off.",
          });
        }}
      />

      {/* Two-Operator Tenant Override Sensitive Action Dialog */}
      <SensitiveActionDialog
        open={pendingTenantCommit !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTenantCommit(null);
        }}
        actionKey="payout_policy.tenant_override"
        title={
          pendingTenantCommit
            ? `Apply Payout Override — ${resolveTenantName(pendingTenantCommit.override.tenantId)}`
            : "Apply Tenant Payout Override"
        }
        consequence="Applies tenant-specific payout SLA, limits, fees, and enabled rails after second-operator approval."
        blastRadius={[
          "Overrides platform global defaults only for this tenant.",
          "Impacts compliance SLA breach thresholds and anomaly velocity alerts.",
          "Routes to Approval Center for maker-checker sign-off before execution.",
        ]}
        tenantId={pendingTenantCommit?.override.tenantId}
        twoOperator
        requireReason
        beforeState={pendingTenantCommit?.beforeState}
        afterState={pendingTenantCommit?.afterState}
        approvalPayload={
          pendingTenantCommit ? { override: pendingTenantCommit.override } : undefined
        }
        onExecute={() => {
          if (pendingTenantCommit) {
            policyStore.setTenantOverride(pendingTenantCommit.override, user.name);
          }
        }}
        onApprovalInitiated={() => {
          toast({
            title: "Tenant override submitted",
            description: "Queued in Approval Center for second-operator sign-off.",
          });
        }}
      />

      {/* Reset Tenant Override Confirmation */}
      <AlertDialog
        open={confirmResetTenant !== null}
        onOpenChange={(o) => {
          if (!o) setConfirmResetTenant(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Reset Override for {confirmResetTenant ? resolveTenantName(confirmResetTenant) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Removes the custom payout policy override so this tenant reverts immediately to platform global defaults. This action is audited under {user.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmResetTenant) handleResetTenant(confirmResetTenant);
              }}
            >
              Reset to Global
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
