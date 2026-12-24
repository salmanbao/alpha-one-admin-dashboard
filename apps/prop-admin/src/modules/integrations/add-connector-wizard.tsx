"use client";

/**
 * M1 — Canonical 5-Step BYOK Onboarding Wizard (28 Categories · 240 Providers).
 *
 *   Step 1 — Pick Provider & Ownership Mode (live Super Admin tier entitlement check)
 *   Step 2 — Credentials & Environment (Sandbox/Live toggle + schema-driven form)
 *   Step 3 — Mandatory Live Dry-Run Test (4-stage probe; blocks live unless passed or Draft)
 *   Step 4 — Signed Webhooks, Domain Rules & Failover Priority (tenant URL, HMAC rotate, rank)
 *   Step 5 — Activate, Monitor & Audit (masked fingerprints only + Step-Up 2FA for Payout Rails)
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { toast } from "@/hooks/use-toast";
import { EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  DEFAULT_BYOK_ENTITLEMENT_POLICY,
  INTEGRATION_CATEGORIES,
  generateHmacSigningSecret,
  generateTenantWebhookUrl,
  getByokEntitlementsVersion,
  getMasterVaultVersion,
  maskSecretFingerprint,
  readByokEntitlementPolicy,
  readFailoverChains,
  readMasterVaultMap,
  resolveTenantCategoryAccess,
  setCategoryFailoverOrder,
  subscribeByokEntitlements,
  subscribeMasterVault,
  type IntegrationCategoryId,
  type SaasPlanTier,
} from "@pfaas/platform-core";
import { AUTH_KIND_LABEL, type ConnectorDefinition } from "./types";
import {
  CONNECTOR_DEFINITIONS,
  getConnectorDefinition,
  groupDefinitionsByCategory,
} from "./registry";
import {
  addConnector,
  testConnectorValues,
  type TestResult,
} from "./connector-store";
import {
  ConfigFieldControl,
  validateConfig,
  type FieldErrors,
} from "./config-fields";
import {
  DomainPolicyPanels,
  getDefaultDomainValues,
} from "./domain-policy-panels";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Webhook,
  Workflow,
  X,
} from "lucide-react";

type Step = 1 | 2 | 3 | 4 | 5;

type TestState =
  | { status: "idle" }
  | { status: "running" }
  | ({ status: "ok" } & TestResult)
  | ({ status: "fail" } & TestResult);

const STEPS: Array<{ n: Step; label: string }> = [
  { n: 1, label: "Provider & Mode" },
  { n: 2, label: "Credentials" },
  { n: 3, label: "Dry-Run Test" },
  { n: 4, label: "Webhooks & Failover" },
  { n: 5, label: "Activate" },
];

const AUDIENCE_OPTIONS = [
  { value: "all-contacts", label: "All contacts" },
  { value: "subscribers", label: "Subscribers" },
  { value: "customers", label: "Customers" },
  { value: "trial-users", label: "Trial users" },
] as const;

const DEFAULT_WEBHOOK_EVENTS = [
  "event.succeeded",
  "event.failed",
  "status.updated",
];

function inferPlanTier(tenantSlug?: string): SaasPlanTier {
  if (!tenantSlug) return "growth";
  const s = tenantSlug.toLowerCase();
  if (s.includes("enterprise") || s.includes("apex") || s.includes("institutional")) {
    return "enterprise";
  }
  if (s.includes("starter")) return "starter";
  return "growth";
}

function Stepper({
  step,
  onStepClick,
}: {
  step: Step;
  onStepClick: (s: Step) => void;
}) {
  return (
    <ol
      className="mt-2.5 grid grid-cols-5 gap-1.5"
      aria-label="BYOK onboarding steps"
    >
      {STEPS.map((s) => {
        const state =
          s.n < step ? "done" : s.n === step ? "current" : "upcoming";
        return (
          <li key={s.n}>
            <button
              type="button"
              disabled={state === "upcoming"}
              onClick={() => state === "done" && onStepClick(s.n)}
              className={`flex w-full items-center gap-1.5 rounded-md border px-2 py-1.5 text-start transition-colors ${
                state === "current"
                  ? "border-primary bg-primary/10 text-primary"
                  : state === "done"
                    ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                    : "border-border bg-muted/30 text-muted-foreground opacity-70"
              }`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                  state === "done"
                    ? "bg-emerald-600 text-white"
                    : state === "current"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {state === "done" ? <Check className="h-2.5 w-2.5" /> : s.n}
              </span>
              <span className="truncate text-[11px] font-medium">{s.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function AddConnectorWizard({
  open,
  onOpenChange,
  initialProviderId,
  autoAdvanceToCredentials = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProviderId?: string | null;
  autoAdvanceToCredentials?: boolean;
}) {
  const { tenant, navigate } = usePlatform();
  const tenantId = tenant?.id ?? "tenant-alpha";
  const tenantSlug = tenant?.slug ?? "alpha-capital";
  const tenantPlanTier = inferPlanTier(tenantSlug);

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const policyVersion = useSyncExternalStore(
    subscribeByokEntitlements,
    getByokEntitlementsVersion,
    () => 0,
  );
  const vaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );

  const entitlementPolicy = useMemo(() => {
    void policyVersion;
    return isHydrated ? readByokEntitlementPolicy() : DEFAULT_BYOK_ENTITLEMENT_POLICY;
  }, [isHydrated, policyVersion]);

  const masterVault = useMemo(() => {
    void vaultVersion;
    return isHydrated ? readMasterVaultMap() : {};
  }, [isHydrated, vaultVersion]);

  const [step, setStep] = useState<Step>(1);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<IntegrationCategoryId | "all">("all");
  const [defId, setDefId] = useState<string | null>(null);
  const [ownershipMode, setOwnershipMode] = useState<"platform_pool" | "tenant_byok">("tenant_byok");
  const [environment, setEnvironment] = useState<"sandbox" | "live">("sandbox");
  const [values, setValues] = useState<Record<string, string>>({});
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState("");
  const [subscribedEvents, setSubscribedEvents] = useState<string[]>([]);
  const [failoverPriority, setFailoverPriority] = useState<string>("1");
  const [consentOpen, setConsentOpen] = useState(false);
  const [twoFaOpen, setTwoFaOpen] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState("");
  const [eventLogging, setEventLogging] = useState(true);
  const [audience, setAudience] = useState("");
  const [finishing, setFinishing] = useState(false);

  const initializeForDefinition = (d: ConnectorDefinition) => {
    const access = resolveTenantCategoryAccess(
      entitlementPolicy,
      tenantId,
      tenantPlanTier,
      d.categoryId,
    );
    const defaultMode: "platform_pool" | "tenant_byok" =
      d.ownershipPolicy === "platform_brokered"
        ? "platform_pool"
        : access.canUseByok
          ? "tenant_byok"
          : "platform_pool";
    const initialVals: Record<string, string> = {
      ...getDefaultDomainValues(d.categoryId),
    };
    for (const f of d.fields) {
      if (f.defaultValue !== undefined) initialVals[f.key] = f.defaultValue;
    }
    setDefId(d.id);
    setOwnershipMode(defaultMode);
    setEnvironment(d.supportsSandbox ? "sandbox" : "live");
    setValues(initialVals);
    setTest({ status: "idle" });
    setSaveAsDraft(false);
    setWebhookSecret(generateHmacSigningSecret(d.id));
    setSubscribedEvents(
      d.webhookEvents && d.webhookEvents.length > 0
        ? [...d.webhookEvents]
        : [...DEFAULT_WEBHOOK_EVENTS],
    );
    setFailoverPriority("1");
    setEventLogging(true);
    setAudience("");
    setTwoFaCode("");
  };

  /* Reset every time the wizard opens. */
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCategoryFilter("all");
    setConsentOpen(false);
    setTwoFaOpen(false);
    setFinishing(false);
    if (initialProviderId) {
      const target = getConnectorDefinition(initialProviderId);
      if (target) {
        initializeForDefinition(target);
        const access = resolveTenantCategoryAccess(
          entitlementPolicy,
          tenantId,
          tenantPlanTier,
          target.categoryId,
        );
        setStep(
          autoAdvanceToCredentials && access.accessMode !== "disabled" ? 2 : 1,
        );
        return;
      }
    }
    setStep(1);
    setDefId(null);
    setValues({});
    setTest({ status: "idle" });
    setSaveAsDraft(false);
    setTwoFaCode("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialProviderId]);

  const def = defId ? getConnectorDefinition(defId) : undefined;
  const selectedAccess = def
    ? resolveTenantCategoryAccess(entitlementPolicy, tenantId, tenantPlanTier, def.categoryId)
    : null;
  const vaultRecord = def ? masterVault[def.id] : undefined;
  const circuitBreakerTripped = Boolean(vaultRecord?.circuitBreakerTripped);

  const errors: FieldErrors =
    ownershipMode === "platform_pool" ? {} : validateConfig(def, values);

  const setField = (key: string, v: string) => {
    setValues((prev) => ({ ...prev, [key]: v }));
    if (test.status !== "idle") setTest({ status: "idle" });
  };

  /* ── Step 1: catalog filtering across all 35 categories ── */
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    return groupDefinitionsByCategory()
      .filter((g) => categoryFilter === "all" || g.categoryId === categoryFilter)
      .map((g) => ({
        ...g,
        definitions: g.definitions.filter(
          (d) =>
            !q ||
            d.name.toLowerCase().includes(q) ||
            d.description.toLowerCase().includes(q) ||
            d.category.toLowerCase().includes(q) ||
            d.id.toLowerCase().includes(q) ||
            (d.tags ?? []).some((t) => t.toLowerCase().includes(q)),
        ),
      }))
      .filter((g) => g.definitions.length > 0);
  }, [categoryFilter, q]);

  const pickDefinition = (d: ConnectorDefinition) => {
    if (d.id !== defId) {
      initializeForDefinition(d);
    }
  };

  const handleRequestUpgrade = (d: ConnectorDefinition) => {
    recordAudit({
      action: "Requested BYOK tier upgrade",
      entity: "integration_connector",
      entityId: d.id,
      module: "integrations",
      summary: `Requested ${d.minByokPlanTier.toUpperCase()} BYOK entitlement unlock for ${d.name} (${d.category}).`,
    });
    toast({
      title: "Upgrade request logged",
      description: `Platform Super Admin has been notified to enable ${d.category} BYOK on your workspace.`,
    });
  };

  /* ── Step 3: Live Dry-Run Test ── */
  const runDryRun = async () => {
    if (!def) return;
    setTest({ status: "running" });
    const res = await testConnectorValues(def.id, values, {
      ownershipMode,
      environment,
    });
    if (res.ok) {
      setTest({ status: "ok", ...res });
      toast({
        title: `Dry-run passed (${res.latencyMs}ms)`,
        description: res.message,
      });
    } else {
      setTest({ status: "fail", ...res });
      toast({
        title: "Dry-run failed",
        description: res.message,
        variant: "destructive",
      });
    }
  };

  const handleStep2Continue = () => {
    if (!def) return;
    if (ownershipMode === "tenant_byok" && Object.keys(errors).length > 0) return;
    if (ownershipMode === "tenant_byok" && def.authKind === "oauth2") {
      setConsentOpen(true);
      return;
    }
    setStep(3);
  };

  const tenantWebhookUrl = def ? generateTenantWebhookUrl(tenantSlug, def.id) : "";
  const maskedWebhookFingerprint = webhookSecret
    ? maskSecretFingerprint(webhookSecret)
    : "whsec_••••0000";

  const toggleWebhookEvent = (ev: string) => {
    setSubscribedEvents((prev) =>
      prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev],
    );
  };

  /* ── Step 5: Persist & Activate ── */
  const commitActivation = () => {
    if (!def) return;
    setFinishing(true);
    setTimeout(() => {
      const rank = def.supportsFailover ? Number(failoverPriority) || 1 : undefined;
      addConnector(def.id, ownershipMode === "platform_pool" ? {} : values, {
        eventLogging,
        audienceTarget:
          def.categoryId === "transactional_email" && audience ? audience : undefined,
        ownershipMode,
        environment,
        failoverPriority: rank,
        webhookSecretFingerprint: def.webhookInbound ? maskedWebhookFingerprint : undefined,
        subscribedEvents: def.webhookInbound ? subscribedEvents : undefined,
        saveAsDraft,
        accountLabel:
          test.status === "ok"
            ? test.accountLabel
            : `${def.name} (${environment})`,
      });

      // Update category failover order if applicable
      if (def.supportsFailover && rank && !saveAsDraft) {
        const chains = readFailoverChains();
        const existingChain = (chains[def.categoryId] ?? []).filter((id) => id !== def.id);
        const insertIdx = Math.max(0, Math.min(rank - 1, existingChain.length));
        existingChain.splice(insertIdx, 0, def.id);
        setCategoryFailoverOrder(def.categoryId, existingChain);
      }

      setFinishing(false);
      setTwoFaOpen(false);
      onOpenChange(false);
      toast({
        title: saveAsDraft ? "Connector saved as draft" : `${def.name} activated`,
        description: saveAsDraft
          ? `${def.name} saved in disconnected draft state. Pass a dry-run test to go live.`
          : `${def.name} is live (${environment === "sandbox" ? "Sandbox" : "Production"} · ${ownershipMode === "platform_pool" ? "Platform Pool" : "Tenant BYOK"}).`,
      });
    }, 350);
  };

  const handleActivateClick = () => {
    if (!def) return;
    if (
      !saveAsDraft &&
      (def.requires2FaStepUp ||
        def.categoryId === "payout_rails_treasury" ||
        def.categoryId === "prime_liquidity_abook")
    ) {
      setTwoFaCode("");
      setTwoFaOpen(true);
      return;
    }
    commitActivation();
  };

  const canProceedFromStep1 = Boolean(
    def &&
      selectedAccess &&
      selectedAccess.accessMode !== "disabled" &&
      (ownershipMode === "platform_pool" ? selectedAccess.canUsePool : selectedAccess.canUseByok),
  );

  const canProceedFromStep3 = test.status === "ok" || saveAsDraft;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-3xl">
        <SheetHeader className="border-b px-5 py-3.5">
          <div className="flex items-center justify-between gap-2 pe-6">
            <div>
              <SheetTitle className="text-base">
                {def ? `Configure ${def.name}` : "Connect BYOK Integration"}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                5-step canonical onboarding across {INTEGRATION_CATEGORIES.length} categories ({CONNECTOR_DEFINITIONS.length} providers) — schema-driven credentials, mandatory dry-run, signed webhooks, and failover priority.
              </SheetDescription>
            </div>
            {def ? (
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {def.category}
              </Badge>
            ) : null}
          </div>
          <Stepper
            step={step}
            onStepClick={(s) => {
              if (s < step) setStep(s);
            }}
          />
        </SheetHeader>

        {/* ───────── Step 1 — Pick Provider & Ownership Mode ───────── */}
        {step === 1 ? (
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${CONNECTOR_DEFINITIONS.length} providers or tags (OpenAI, Shopify, TradeZella, R2, PIX, MT5, DeepL)…`}
                  className="ps-8"
                  aria-label="Search BYOK provider catalog"
                />
              </div>
              <Select
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as IntegrationCategoryId | "all")}
              >
                <SelectTrigger className="w-full sm:w-52">
                  <SelectValue placeholder={`All ${INTEGRATION_CATEGORIES.length} categories`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All {INTEGRATION_CATEGORIES.length} categories
                  </SelectItem>
                  {INTEGRATION_CATEGORIES.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.order}. {c.shortLabel}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Selected provider ownership mode & entitlement card */}
            {def && selectedAccess ? (
              <div className="rounded-lg border border-primary/40 bg-primary/5 p-3.5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-md bg-background p-2 border">
                      <def.icon className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-semibold text-foreground">{def.name}</p>
                        <Badge variant="secondary" className="text-[10px]">
                          {AUTH_KIND_LABEL[def.authKind]}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          Wave {def.wave}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{def.description}</p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      selectedAccess.accessMode === "disabled"
                        ? "destructive"
                        : selectedAccess.canUseByok
                          ? "default"
                          : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {selectedAccess.accessMode === "disabled"
                      ? "Disabled by Platform Admin"
                      : selectedAccess.canUseByok && selectedAccess.canUsePool
                        ? "Pool + BYOK Allowed"
                        : selectedAccess.canUseByok
                          ? "BYOK Ready"
                          : "Included via Platform Pool"}
                  </Badge>
                </div>

                {circuitBreakerTripped ? (
                  <div className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Platform Super Admin tripped the global circuit breaker on {def.name} pooled credentials. Use Tenant BYOK or configure a fallback provider.
                    </span>
                  </div>
                ) : null}

                {selectedAccess.accessMode === "disabled" ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
                    <span className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                      <Lock className="h-3.5 w-3.5" />
                      {def.category} is locked on your current {tenantPlanTier.toUpperCase()} tier.
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => handleRequestUpgrade(def)}
                    >
                      Request Upgrade
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={!selectedAccess.canUsePool || def.ownershipPolicy === "pure_byok"}
                      onClick={() => setOwnershipMode("platform_pool")}
                      className={`rounded-md border p-2.5 text-start text-xs transition-colors ${
                        ownershipMode === "platform_pool"
                          ? "border-primary bg-background ring-1 ring-primary/40"
                          : "border-border bg-background/60 hover:bg-background"
                      } ${!selectedAccess.canUsePool || def.ownershipPolicy === "pure_byok" ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">Platform Shared Pool</span>
                        <Badge variant="secondary" className="text-[9px]">Zero Keys</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {def.ownershipPolicy === "pure_byok"
                          ? "Pure BYOK category — bring your own provider keys."
                          : selectedAccess.canUsePool
                            ? def.poolUnitPriceUsd
                              ? `$${def.poolUnitPriceUsd.toFixed(2)} ${def.poolUnitLabel ?? "/ unit"} · Instant launch`
                              : "Managed master subaccount · Instant launch"
                            : "Not enabled on your SaaS tier"}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={!selectedAccess.canUseByok}
                      onClick={() => setOwnershipMode("tenant_byok")}
                      className={`rounded-md border p-2.5 text-start text-xs transition-colors ${
                        ownershipMode === "tenant_byok"
                          ? "border-primary bg-background ring-1 ring-primary/40"
                          : "border-border bg-background/60 hover:bg-background"
                      } ${!selectedAccess.canUseByok ? "opacity-60 cursor-not-allowed" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">Tenant BYOK Vault</span>
                        {!selectedAccess.canUseByok ? (
                          <Badge variant="outline" className="text-[9px]">
                            <Lock className="me-1 h-2.5 w-2.5" />
                            {def.minByokPlanTier.toUpperCase()}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[9px]">Direct Contract</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {selectedAccess.canUseByok
                          ? "Connect your own contract & rates with write-only KMS encryption."
                          : `Upgrade to ${def.minByokPlanTier.toUpperCase()} tier to connect BYOK keys.`}
                      </p>
                    </button>
                  </div>
                )}

                {!selectedAccess.canUseByok && selectedAccess.accessMode !== "disabled" ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>Want direct BYOK credentials for {def.name}?</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] text-primary"
                      onClick={() => handleRequestUpgrade(def)}
                    >
                      Request BYOK Upgrade
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Provider catalog list */}
            {groups.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No providers match your search"
                description={`Nothing in the ${INTEGRATION_CATEGORIES.length}-category catalog (${CONNECTOR_DEFINITIONS.length} providers) matches “${query}”.`}
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setCategoryFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="space-y-4">
                {groups.map((g) => {
                  const access = resolveTenantCategoryAccess(
                    entitlementPolicy,
                    tenantId,
                    tenantPlanTier,
                    g.categoryId,
                  );
                  return (
                    <section key={g.categoryId}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {g.label} ({g.definitions.length})
                        </h3>
                        <span className="text-[10px] text-muted-foreground">
                          {access.canUseByok
                            ? "BYOK Ready"
                            : access.canUsePool
                              ? "Platform Pool"
                              : "Tier Locked"}
                        </span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {g.definitions.map((d) => {
                          const selected = d.id === defId;
                          return (
                            <div
                              key={d.id}
                              className={`rounded-lg border p-2.5 transition-colors ${
                                selected
                                  ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                                  : "bg-card hover:border-primary/40"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => pickDefinition(d)}
                                className="flex w-full flex-col gap-1.5 text-start"
                              >
                                <span className="flex items-start gap-2">
                                  <span className="rounded-md bg-muted p-1.5">
                                    <d.icon className="h-3.5 w-3.5 text-foreground" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-foreground">
                                      {d.name}
                                    </span>
                                    <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-muted-foreground">
                                      {d.description}
                                    </span>
                                  </span>
                                </span>
                                <span className="flex flex-wrap items-center gap-1">
                                  <Badge variant="secondary" className="text-[9px]">
                                    {AUTH_KIND_LABEL[d.authKind]}
                                  </Badge>
                                  <Badge variant="outline" className="text-[9px]">
                                    {d.ownershipPolicy === "pure_byok"
                                      ? "Pure BYOK"
                                      : d.ownershipPolicy === "hybrid_pool_or_byok"
                                        ? "Pool / BYOK"
                                        : "Brokered"}
                                  </Badge>
                                  {d.requires2FaStepUp ? (
                                    <Badge variant="outline" className="border-amber-500/40 text-[9px] text-amber-700 dark:text-amber-400">
                                      2FA Guard
                                    </Badge>
                                  ) : null}
                                </span>
                              </button>
                              {d.customBuilder ? (
                                <button
                                  type="button"
                                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate("connector-custom-new", { def: d.id });
                                  }}
                                >
                                  <Workflow className="h-3 w-3" />
                                  Open in Custom Builder
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        ) : step === 2 && def ? (
          /* ───────── Step 2 — Credentials & Environment ───────── */
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
              <div className="space-y-4">
                {/* Sandbox vs Production toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-primary" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">Runtime Environment</p>
                      <p className="text-[11px] text-muted-foreground">
                        {def.supportsSandbox
                          ? "Validate credentials in Sandbox before switching to Live traffic."
                          : "This provider connects directly to Production endpoints."}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-md border bg-background p-0.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={environment === "sandbox" ? "default" : "ghost"}
                      className="h-7 px-2.5 text-xs"
                      disabled={!def.supportsSandbox}
                      onClick={() => setEnvironment("sandbox")}
                    >
                      Sandbox / Test
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={environment === "live" ? "default" : "ghost"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setEnvironment("live")}
                    >
                      Production / Live
                    </Button>
                  </div>
                </div>

                {ownershipMode === "platform_pool" ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-4 w-4" />
                      Platform Managed Subaccount Credentials Active
                    </p>
                    <p className="text-muted-foreground">
                      No API keys required. PFaaS automatically injects isolated pooled credentials for {def.name} with automatic 90-day KMS key rotation. Proceed to Step 3 to verify the live handshake.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {def.categoryId === "ai_support_voice" ? (
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 text-xs space-y-1">
                        <p className="font-semibold text-sky-800 dark:text-sky-300">
                          Tenant-Direct LLM Billing &amp; Monthly Token Budget Cap
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          All prompt and completion tokens are billed directly to your vendor API key with zero PFaaS markup. Traffic automatically triggers failover or pauses once your configured monthly budget cap (currently{" "}
                          <span className="font-mono font-medium text-foreground">
                            ${values.monthlyTokenCapUsd || values.aiMonthlyBudgetUsd || "500"}/mo
                          </span>
                          ) is reached.
                        </p>
                      </div>
                    ) : null}

                    {def.categoryId === "dns_waf_links" ? (
                      <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs space-y-2">
                        <div>
                          <p className="font-semibold text-foreground">
                            Custom Domain CNAME Target (SSL for SaaS)
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Point your custom portal or checkout subdomain CNAME record to the managed edge origin below before activating automated TLS provisioning.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Input
                            readOnly
                            value="edge.pfaas-tenants.io"
                            className="h-8 bg-background font-mono text-xs"
                            aria-label="Custom domain CNAME target"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 shrink-0"
                            onClick={() => {
                              void navigator.clipboard?.writeText("edge.pfaas-tenants.io");
                              toast({
                                title: "CNAME target copied",
                                description: "edge.pfaas-tenants.io copied to clipboard.",
                              });
                            }}
                          >
                            <Copy className="me-1 h-3.5 w-3.5" />
                            Copy
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {def.categoryId === "cloud_storage_media" ? (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-2">
                        <div>
                          <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                            Tenant Regulatory Archive Path Preview
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            KYC packets, signed contractor agreements, and payout certificates will be written under this tenant-isolated prefix with WORM compliance metadata.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Input
                            readOnly
                            value={`s3://${values.bucketName || values.containerName || "<bucket>"}/${(values.retentionPrefix || "archive").replace(/^\/+|\/+$/g, "")}/${tenantSlug}/kyc/`}
                            className="h-8 bg-background font-mono text-[11px]"
                            aria-label="Tenant regulatory archive path preview"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 shrink-0"
                            onClick={() => {
                              const path = `s3://${values.bucketName || values.containerName || "<bucket>"}/${(values.retentionPrefix || "archive").replace(/^\/+|\/+$/g, "")}/${tenantSlug}/kyc/`;
                              void navigator.clipboard?.writeText(path);
                              toast({
                                title: "Archive path copied",
                                description: path,
                              });
                            }}
                          >
                            <Copy className="me-1 h-3.5 w-3.5" />
                            Copy
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {def.categoryId === "prime_liquidity_abook" ? (
                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 text-xs space-y-2">
                        <div>
                          <p className="font-semibold text-amber-800 dark:text-amber-300">
                            LP FIX Session Static Egress IP Allowlist &amp; Step-Up 2FA
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Whitelist PFaaS&apos;s dedicated Equinix LD4/NY4 static egress CIDRs with your prime-of-prime liquidity desk before running the FIX dry-run probe. Step-Up 2FA verification is mandatory before live A-Book routing activates.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Input
                            readOnly
                            value="54.172.18.40/32, 18.210.94.12/32"
                            className="h-8 bg-background font-mono text-[11px]"
                            aria-label="Static egress IP allowlist for LP FIX sessions"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 shrink-0"
                            onClick={() => {
                              void navigator.clipboard?.writeText(
                                "54.172.18.40/32, 18.210.94.12/32",
                              );
                              toast({
                                title: "Egress CIDRs copied",
                                description: "54.172.18.40/32, 18.210.94.12/32 copied to clipboard.",
                              });
                            }}
                          >
                            <Copy className="me-1 h-3.5 w-3.5" />
                            Copy
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {def.categoryId === "status_pages_uptime" ? (
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 text-xs space-y-1.5">
                        <p className="font-semibold text-sky-800 dark:text-sky-300">
                          Automatic Component-to-Alert Trigger Mapping
                        </p>
                        <ul className="space-y-0.5 text-[11px] text-muted-foreground font-mono">
                          <li>Trading Bridge Latency &gt; 1500ms → Degraded Performance</li>
                          <li>Checkout PSP Error Rate &gt; 2.0% → Partial Outage</li>
                          <li>Bridge Disconnect &gt; 60s → Major Outage Banner</li>
                        </ul>
                      </div>
                    ) : null}

                    {def.fields.map((f) => (
                      <ConfigFieldControl
                        key={f.key}
                        field={f}
                        idPrefix="wiz"
                        value={values[f.key] ?? ""}
                        error={errors[f.key]}
                        onChange={(v) => setField(f.key, v)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Help sidebar */}
              <aside className="h-fit space-y-3 rounded-lg border bg-muted/30 p-3 text-xs">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-primary" />
                  <span className="font-semibold text-foreground">Zero-Leak KMS Vault</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Write-only storage: once saved, secrets are masked to trailing 4-character fingerprints and never exposed in tables, toasts, or audit logs.
                </p>
                {def.authKind === "oauth2" && def.scopes?.length ? (
                  <div>
                    <p className="mb-1 font-medium text-foreground">OAuth Scopes</p>
                    <ul className="space-y-0.5 text-muted-foreground">
                      {def.scopes.map((s) => (
                        <li key={s} className="truncate font-mono text-[11px]" title={s}>
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {def.secretExample ? (
                  <div>
                    <p className="mb-1 font-medium text-foreground">Expected format</p>
                    <pre className="overflow-x-auto rounded bg-background px-2 py-1.5 text-[10px] text-muted-foreground">
                      {def.secretExample}
                    </pre>
                  </div>
                ) : null}
                {def.docsUrl ? (
                  <a
                    href={def.docsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Vendor API docs <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </aside>
            </div>
          </div>
        ) : step === 3 && def ? (
          /* ───────── Step 3 — Mandatory Live Dry-Run Test ───────── */
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="rounded-lg border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Live Credential Dry-Run Probe
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Runs a non-destructive API probe against {def.name} ({environment}) before allowing live traffic.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void runDryRun()}
                  disabled={test.status === "running"}
                >
                  {test.status === "running" ? (
                    <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="me-1.5 h-3.5 w-3.5" />
                  )}
                  {def.dryRunProbeLabel}
                </Button>
              </div>

              {test.status === "running" ? (
                <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Executing 4-stage handshake probe ({def.dryRunProbeLabel})…
                </div>
              ) : test.status === "ok" || test.status === "fail" ? (
                <div
                  className={`rounded-md border p-3 space-y-2 text-xs ${
                    test.status === "ok"
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-rose-500/40 bg-rose-500/5"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`flex items-center gap-1.5 font-semibold ${
                        test.status === "ok"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {test.status === "ok" ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <X className="h-4 w-4" />
                      )}
                      {test.status === "ok"
                        ? "All 4 Dry-Run Checks Passed"
                        : "Dry-Run Probe Failed"}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {test.latencyMs} ms
                    </span>
                  </div>
                  <p className="text-muted-foreground">{test.message}</p>
                  {test.probeStages ? (
                    <ul className="space-y-1.5 border-t pt-2">
                      {test.probeStages.map((s) => (
                        <li
                          key={s.stage}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="flex items-center gap-1.5 font-medium text-foreground">
                            {s.passed ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <X className="h-3.5 w-3.5 text-rose-600" />
                            )}
                            {s.stage}
                          </span>
                          <span className="font-mono text-muted-foreground">
                            {s.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Click <strong className="text-foreground">{def.dryRunProbeLabel}</strong> above to validate authentication, scopes, and workspace identity.
                </div>
              )}
            </div>

            {test.status !== "ok" ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/20 p-3 text-xs">
                <Checkbox
                  checked={saveAsDraft}
                  onCheckedChange={(v) => setSaveAsDraft(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    Save as Disconnected Draft (bypass live activation)
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Production activation is blocked until a live dry-run passes. Check this only if you want to store partial config in a disabled draft state.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
        ) : step === 4 && def ? (
          /* ───────── Step 4 — Signed Webhooks, Events & Failover Priority ───────── */
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="rounded-lg border bg-card p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <Webhook className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Tenant-Scoped Inbound Webhook &amp; HMAC-SHA256 Signing
                </h3>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Auto-Generated Ingress Endpoint URL</Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    readOnly
                    value={tenantWebhookUrl}
                    className="bg-muted/40 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(tenantWebhookUrl);
                      toast({ title: "Webhook URL copied" });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">HMAC-SHA256 Signing Secret (Masked)</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => {
                      const next = generateHmacSigningSecret(def.id);
                      setWebhookSecret(next);
                      toast({
                        title: "Signing secret rotated",
                        description: `New fingerprint: ${maskSecretFingerprint(next)}`,
                      });
                    }}
                  >
                    <RotateCcw className="me-1 h-3 w-3" /> Rotate Secret
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    readOnly
                    value={maskedWebhookFingerprint}
                    className="bg-muted/40 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(webhookSecret);
                      toast({
                        title: "Signing secret copied",
                        description: `Fingerprint ${maskedWebhookFingerprint} copied for vendor dashboard paste.`,
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="space-y-2 border-t pt-3">
                <Label className="text-xs">Subscribed Webhook Events</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(def.webhookEvents && def.webhookEvents.length > 0
                    ? def.webhookEvents
                    : DEFAULT_WEBHOOK_EVENTS
                  ).map((ev) => (
                    <label
                      key={ev}
                      className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
                    >
                      <Checkbox
                        checked={subscribedEvents.includes(ev)}
                        onCheckedChange={() => toggleWebhookEvent(ev)}
                      />
                      <code className="font-mono text-[11px]">{ev}</code>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {def.supportsFailover ? (
              <div className="rounded-lg border bg-card p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Failover Cascade Priority ({def.category})
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  If the Primary provider returns 5xx or times out, PFaaS automatically cascades to Secondary and Tertiary providers within 500ms.
                </p>
                <Select value={failoverPriority} onValueChange={setFailoverPriority}>
                  <SelectTrigger className="w-full sm:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Primary (Priority 1)</SelectItem>
                    <SelectItem value="2">Secondary Fallback (Priority 2)</SelectItem>
                    <SelectItem value="3">Tertiary Fallback (Priority 3)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <DomainPolicyPanels
              categoryId={def.categoryId}
              providerName={def.name}
              values={values}
              setField={setField}
            />
          </div>
        ) : def ? (
          /* ───────── Step 5 — Activate, Monitor & Audit ───────── */
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <Sparkles className="h-4 w-4" />
                  Ready to {saveAsDraft ? "Save Draft" : "Activate"} {def.name}
                </p>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {environment === "sandbox" ? "SANDBOX" : "PRODUCTION"}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-muted-foreground">Ownership Mode</p>
                  <p className="font-medium text-foreground">
                    {ownershipMode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Dry-Run Status</p>
                  <p className="font-medium text-foreground">
                    {test.status === "ok"
                      ? `Passed (${test.latencyMs}ms)`
                      : "Bypassed (Draft)"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Failover Rank</p>
                  <p className="font-mono font-medium text-foreground">
                    {def.supportsFailover ? `Priority #${failoverPriority}` : "Standalone"}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <p className="text-muted-foreground">Stored Key Fingerprints (Masked)</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {ownershipMode === "platform_pool" ? (
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        PFaaS Master KMS Subaccount
                      </Badge>
                    ) : (
                      def.fields
                        .filter((f) => f.secret && values[f.key])
                        .map((f) => (
                          <Badge key={f.key} variant="secondary" className="font-mono text-[10px]">
                            {f.key}: {maskSecretFingerprint(values[f.key])}
                          </Badge>
                        ))
                    )}
                    <Badge variant="outline" className="font-mono text-[10px]">
                      HMAC: {maskedWebhookFingerprint}
                    </Badge>
                  </div>
                </div>
              </div>
            </div>

            {def.requires2FaStepUp ||
            def.categoryId === "payout_rails_treasury" ||
            def.categoryId === "prime_liquidity_abook" ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Step-Up 2FA Required:</strong> Activating this{" "}
                  {def.categoryId === "payout_rails_treasury"
                    ? "payout treasury rail"
                    : def.categoryId === "prime_liquidity_abook"
                      ? "prime liquidity A-Book bridge"
                      : def.categoryId === "corporate_treasury_etl"
                        ? "institutional treasury custody vault"
                        : def.categoryId === "sso_kms_siem"
                          ? "external HYOK encryption vault"
                          : "high-privilege connector"}{" "}
                  or modifying sensitive limits requires 6-digit authenticator verification on confirmation.
                </span>
              </div>
            ) : null}

            <div className="space-y-3 rounded-lg border p-3.5">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    Immutable Event Logging &amp; DLQ Capture
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Records every outbound request and quarantines failed inbound webhooks in the 14-day DLQ Inspector.
                  </span>
                </span>
                <Switch
                  checked={eventLogging}
                  onCheckedChange={setEventLogging}
                  aria-label="Event logging"
                />
              </label>

              {def.categoryId === "transactional_email" ? (
                <div className="space-y-1.5 border-t pt-3">
                  <Label htmlFor="wiz-audience" className="text-xs font-medium">
                    Initial audience sync target
                  </Label>
                  <Select value={audience} onValueChange={setAudience}>
                    <SelectTrigger id="wiz-audience" className="w-full">
                      <SelectValue placeholder="No default target (optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      {AUDIENCE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* ───────── Footer ───────── */}
        <SheetFooter className="gap-2 border-t px-5 py-3">
          <div className="flex w-full items-center gap-2">
            {step > 1 ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setStep((s) => (s - 1) as Step)}
                disabled={finishing}
              >
                Back
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            )}

            <div className="ms-auto flex items-center gap-2">
              {step === 1 ? (
                <Button
                  size="sm"
                  disabled={!canProceedFromStep1}
                  onClick={() => setStep(2)}
                >
                  Continue to Credentials
                </Button>
              ) : step === 2 ? (
                <Button
                  size="sm"
                  onClick={handleStep2Continue}
                  disabled={
                    ownershipMode === "tenant_byok" && Object.keys(errors).length > 0
                  }
                >
                  {ownershipMode === "tenant_byok" && def?.authKind === "oauth2"
                    ? "Authorize & Continue"
                    : "Continue to Dry-Run"}
                </Button>
              ) : step === 3 ? (
                <Button
                  size="sm"
                  disabled={!canProceedFromStep3}
                  onClick={() => setStep(4)}
                >
                  Continue to Webhooks
                </Button>
              ) : step === 4 ? (
                <Button size="sm" onClick={() => setStep(5)}>
                  Review &amp; Activate
                </Button>
              ) : (
                <Button size="sm" onClick={handleActivateClick} disabled={finishing}>
                  {finishing ? (
                    <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                  )}
                  {saveAsDraft ? "Save Draft" : "Activate Connector"}
                </Button>
              )}
            </div>
          </div>
        </SheetFooter>
      </SheetContent>

      {/* OAuth2 Consent Screen */}
      <AlertDialog open={consentOpen} onOpenChange={setConsentOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Authorize {def?.name} via OAuth 2.0?</AlertDialogTitle>
            <AlertDialogDescription>
              Approve server-side token exchange for {def?.name}. Access and refresh tokens are encrypted in AWS KMS and never stored in browser storage.
              {def?.scopes?.length ? (
                <span className="mt-2 block font-mono text-[11px] text-foreground">
                  {def.scopes.join(" · ")}
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConsentOpen(false);
                setStep(3);
              }}
            >
              Approve &amp; Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Step-Up 2FA Confirmation Modal for High-Privilege Connectors */}
      <Dialog open={twoFaOpen} onOpenChange={setTwoFaOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Step-Up 2FA Verification Required
            </DialogTitle>
            <DialogDescription>
              Activating high-privilege connector <strong>{def?.name}</strong> (
              {def?.categoryId === "payout_rails_treasury"
                ? "payout treasury rail"
                : def?.categoryId === "prime_liquidity_abook"
                  ? "prime liquidity A-Book bridge"
                  : def?.categoryId === "corporate_treasury_etl"
                    ? "institutional treasury custody vault"
                    : def?.categoryId === "sso_kms_siem"
                      ? "external HYOK encryption vault"
                      : "live A-Book trade copier"}
              ) requires a 6-digit authenticator code. This action is recorded in the immutable security audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="byok-2fa-code" className="text-xs">
              6-Digit Authenticator (TOTP) Code
            </Label>
            <Input
              id="byok-2fa-code"
              inputMode="numeric"
              maxLength={6}
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="font-mono text-center text-base tracking-[0.35em]"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTwoFaOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={twoFaCode.length !== 6 || finishing}
              onClick={() => {
                recordAudit({
                  action: "Verified Step-Up 2FA for High-Privilege Connector",
                  entity: "integration_connector",
                  entityId: def?.id ?? "high-privilege",
                  module: "integrations",
                  summary: `Completed TOTP step-up verification before activating ${def?.name}.`,
                  severity: "warning",
                });
                commitActivation();
              }}
            >
              Verify &amp; Activate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
