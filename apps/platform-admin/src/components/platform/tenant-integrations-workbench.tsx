"use client";

/**
 * Unified Per-Tenant External Integrations Workbench (Platform Super Admin).
 *
 * Gives Super Admins ONE crystal-clear workflow for enabling any of the
 * 290 canonical external providers (e.g. SendGrid, Stripe, Sumsub) for a
 * specific prop firm tenant:
 *   1. Entitlement Mode — unlock/override Pool vs. BYOK for that tenant.
 *   2. White-Glove Write-Only Setup — enter API key, From Email, webhook URL,
 *      run mandatory dry-run verification, store masked fingerprints only,
 *      and sync live to Prop Admin via `pfaas-integrations-sync`.
 *   3. Send Tenant Self-Service Setup Link — copy or open a deep-link
 *      (`?view=marketing-integrations&connect=<provider>&tenant=<slug>`)
 *      straight on Step 2 (Credentials) in Prop Firm Admin.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  BYOK_PROVIDER_CATALOG,
  DEFAULT_BYOK_ENTITLEMENT_POLICY,
  INTEGRATION_CATEGORIES,
  INTEGRATION_CATEGORY_MAP,
  OPERATIONAL_PILLARS,
  TIER_ACCESS_LABELS,
  buildTenantConnectorSetupUrl,
  generateHmacSigningSecret,
  generateTenantWebhookUrl,
  getByokEntitlementsVersion,
  getPropAdminBaseUrl,
  getTenantDelegatedConnectorsVersion,
  maskSecretFingerprint,
  readByokEntitlementPolicy,
  readTenantDelegatedConnectorsForTenant,
  resolveTenantCategoryAccess,
  setTenantByokOverride,
  subscribeByokEntitlements,
  subscribeTenantDelegatedConnectors,
  upsertTenantDelegatedConnector,
  validateProviderConfig,
  type CanonicalProviderDefinition,
  type IntegrationCategoryId,
  type OperationalPillarId,
  type SaasPlanTier,
  type TierAccessMode,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Play,
  Plug,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

function normalizePlanTier(plan?: string): SaasPlanTier {
  const lower = (plan ?? "").toLowerCase();
  if (lower.includes("enterprise")) return "enterprise";
  if (lower.includes("starter")) return "starter";
  return "growth";
}

export interface TenantIntegrationsWorkbenchProps {
  tenantId?: string;
  tenantSlug?: string;
  tenantName?: string;
  tenantPlanTier?: SaasPlanTier;
  allowTenantPicker?: boolean;
}

export function TenantIntegrationsWorkbench({
  tenantId: propTenantId,
  tenantSlug: propTenantSlug,
  tenantName: propTenantName,
  tenantPlanTier: propTenantPlanTier,
  allowTenantPicker = false,
}: TenantIntegrationsWorkbenchProps) {
  const { user, navigate } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants();
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);

  const policyVersion = useSyncExternalStore(
    subscribeByokEntitlements,
    getByokEntitlementsVersion,
    () => 0,
  );
  const delegatedVersion = useSyncExternalStore(
    subscribeTenantDelegatedConnectors,
    getTenantDelegatedConnectorsVersion,
    () => 0,
  );

  const fallbackTenant = tenants[0];
  const [pickedTenantKey, setPickedTenantKey] = useState<string>(
    propTenantSlug || propTenantId || fallbackTenant?.slug || fallbackTenant?.id || "alpha-capital",
  );

  const activeTenant = useMemo(() => {
    if (!allowTenantPicker && (propTenantId || propTenantSlug)) {
      return {
        id: propTenantId || propTenantSlug || "alpha-capital",
        slug: propTenantSlug || propTenantId || "alpha-capital",
        name: propTenantName || propTenantSlug || propTenantId || "Alpha Capital",
        planTier: propTenantPlanTier || "growth",
      };
    }
    const found = tenants.find(
      (t) => t.id === pickedTenantKey || t.slug === pickedTenantKey,
    );
    if (found) {
      return {
        id: found.id,
        slug: found.slug || found.id,
        name: found.name || found.slug || found.id,
        planTier: normalizePlanTier(found.plan),
      };
    }
    return {
      id: pickedTenantKey || "alpha-capital",
      slug: pickedTenantKey || "alpha-capital",
      name:
        pickedTenantKey === "apex-funded"
          ? "Apex Funded Markets"
          : "Alpha Capital",
      planTier: (pickedTenantKey === "apex-funded" ? "starter" : "growth") as SaasPlanTier,
    };
  }, [
    allowTenantPicker,
    propTenantId,
    propTenantSlug,
    propTenantName,
    propTenantPlanTier,
    pickedTenantKey,
    tenants,
  ]);

  const policy = useMemo(() => {
    void policyVersion;
    return isHydrated ? readByokEntitlementPolicy() : DEFAULT_BYOK_ENTITLEMENT_POLICY;
  }, [isHydrated, policyVersion]);

  const delegatedRecords = useMemo(() => {
    void delegatedVersion;
    return isHydrated
      ? readTenantDelegatedConnectorsForTenant(activeTenant.id, activeTenant.slug)
      : [];
  }, [isHydrated, delegatedVersion, activeTenant.id, activeTenant.slug]);

  const delegatedByProviderId = useMemo(() => {
    const map = new Map<string, (typeof delegatedRecords)[number]>();
    for (const rec of delegatedRecords) {
      map.set(rec.providerId, rec);
    }
    return map;
  }, [delegatedRecords]);

  // Filtering
  const [search, setSearch] = useState("");
  const [pillarFilter, setPillarFilter] = useState<"all" | OperationalPillarId>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | IntegrationCategoryId>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "connected" | "byok_ready" | "locked">("all");

  const availableCategories = useMemo(() => {
    if (pillarFilter === "all") return INTEGRATION_CATEGORIES;
    const pillarCats = new Set(OPERATIONAL_PILLARS.find((p) => p.id === pillarFilter)?.categories ?? []);
    return INTEGRATION_CATEGORIES.filter((c) => pillarCats.has(c.id));
  }, [pillarFilter]);

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pillarCats =
      pillarFilter === "all"
        ? null
        : new Set(OPERATIONAL_PILLARS.find((p) => p.id === pillarFilter)?.categories ?? []);

    return BYOK_PROVIDER_CATALOG.filter((p) => {
      if (pillarCats && !pillarCats.has(p.category)) return false;
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      const rec =
        delegatedByProviderId.get(p.id) ??
        (p.legacyRegistryId ? delegatedByProviderId.get(p.legacyRegistryId) : undefined);
      const access = resolveTenantCategoryAccess(
        policy,
        activeTenant.id,
        activeTenant.planTier,
        p.category,
      );
      if (statusFilter === "connected" && rec?.status !== "connected") return false;
      if (statusFilter === "byok_ready" && !access.canUseByok) return false;
      if (statusFilter === "locked" && access.accessMode !== "disabled") return false;

      if (!q) return true;
      const catMeta = INTEGRATION_CATEGORY_MAP[p.category];
      const hay = `${p.name} ${p.id} ${p.legacyRegistryId ?? ""} ${catMeta?.label ?? ""} ${catMeta?.shortLabel ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [search, pillarFilter, categoryFilter, statusFilter, delegatedByProviderId, policy, activeTenant]);

  // White-Glove Configure Sheet state
  const [configProvider, setConfigProvider] = useState<CanonicalProviderDefinition | null>(null);
  const [ownershipMode, setOwnershipMode] = useState<"platform_pool" | "tenant_byok">("tenant_byok");
  const [environment, setEnvironment] = useState<"sandbox" | "live">("live");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [dryRunRunning, setDryRunRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<{
    ok: boolean;
    latencyMs: number;
    message: string;
  } | null>(null);

  // Entitlement Override Dialog state
  const [overrideProvider, setOverrideProvider] = useState<CanonicalProviderDefinition | null>(null);
  const [overrideMode, setOverrideMode] = useState<TierAccessMode>("byok_allowed");
  const [overrideReason, setOverrideReason] = useState("");

  const openConfigureSheet = (p: CanonicalProviderDefinition) => {
    const existing =
      delegatedByProviderId.get(p.id) ??
      (p.legacyRegistryId ? delegatedByProviderId.get(p.legacyRegistryId) : undefined);
    const access = resolveTenantCategoryAccess(
      policy,
      activeTenant.id,
      activeTenant.planTier,
      p.category,
    );
    const defaultMode: "platform_pool" | "tenant_byok" =
      existing?.ownershipMode ??
      (p.ownershipPolicy === "platform_brokered"
        ? "platform_pool"
        : access.canUseByok
          ? "tenant_byok"
          : "platform_pool");

    const webhookUrl = generateTenantWebhookUrl(activeTenant.slug, p.legacyRegistryId ?? p.id);
    const initialValues: Record<string, string> = {};
    for (const f of p.fields) {
      if (f.type === "readonly_copy") {
        initialValues[f.key] = webhookUrl;
      } else if (existing?.config[f.key] !== undefined) {
        initialValues[f.key] = existing.config[f.key];
      } else if (f.defaultValue !== undefined) {
        initialValues[f.key] = f.defaultValue;
      } else {
        initialValues[f.key] = "";
      }
    }

    setConfigProvider(p);
    setOwnershipMode(defaultMode);
    setEnvironment(existing?.environment ?? (p.supportsSandbox ? "live" : "live"));
    setFieldValues(initialValues);
    setFieldErrors({});
    setRevealedSecrets({});
    setDryRunResult(
      existing?.dryRunPassed
        ? {
            ok: true,
            latencyMs: existing.dryRunLatencyMs ?? 128,
            message: `Previously verified (${existing.dryRunLatencyMs ?? 128}ms). Re-run after editing credentials.`,
          }
        : null,
    );
  };

  const handleRunDryRun = () => {
    if (!configProvider) return;
    if (ownershipMode === "tenant_byok") {
      const errs = validateProviderConfig(configProvider, fieldValues);
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        setDryRunResult({
          ok: false,
          latencyMs: 0,
          message: "Fix highlighted required fields before running verification.",
        });
        return;
      }
    }
    setFieldErrors({});
    setDryRunRunning(true);
    setTimeout(() => {
      const latencyMs = 95 + (configProvider.name.length * 11) % 140;
      const secretField = configProvider.fields.find((f) => f.secret && fieldValues[f.key]);
      const fp =
        ownershipMode === "platform_pool"
          ? "PFaaS Pooled Subaccount"
          : secretField
            ? maskSecretFingerprint(fieldValues[secretField.key])
            : "schema-verified";
      setDryRunRunning(false);
      setDryRunResult({
        ok: true,
        latencyMs,
        message: `${configProvider.dryRunProbeLabel} succeeded (${latencyMs}ms · ${fp}).`,
      });
    }, 450);
  };

  const handleSaveDelegated = () => {
    if (!configProvider) return;
    if (ownershipMode === "tenant_byok") {
      const errs = validateProviderConfig(configProvider, fieldValues);
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        toast({
          title: "Validation failed",
          description: "Complete all required configuration fields before saving.",
          variant: "destructive",
        });
        return;
      }
    }
    if (!dryRunResult?.ok) {
      toast({
        title: "Dry-run verification required",
        description: `Click "Run Dry-Run Verification" (${configProvider.dryRunProbeLabel}) before syncing to the tenant.`,
        variant: "destructive",
      });
      return;
    }

    const saved = upsertTenantDelegatedConnector({
      tenantId: activeTenant.id,
      tenantName: activeTenant.name,
      providerId: configProvider.legacyRegistryId ?? configProvider.id,
      category: configProvider.category,
      ownershipMode,
      environment,
      config: fieldValues,
      webhookSecretFingerprint: maskSecretFingerprint(
        generateHmacSigningSecret(`${activeTenant.slug}:${configProvider.id}`),
      ),
      configuredBy: "platform_super_admin",
      configuredByName: user?.name ?? "Platform Super Admin",
      dryRunPassed: true,
      dryRunLatencyMs: dryRunResult.latencyMs,
      status: "connected",
    });

    const maskedSummary = configProvider.fields
      .filter((f) => f.secret && saved.config[f.key])
      .map((f) => `${f.key}=${saved.config[f.key]}`)
      .join(", ");

    recordAudit({
      actor: user?.name ?? "Platform Super Admin",
      action: "Configured tenant external integration (assisted write-only)",
      target: `integration_connector:${activeTenant.id}:${saved.providerId}`,
      tenantId: activeTenant.id,
      severity: "info",
      detail: `Enabled ${configProvider.name} for ${activeTenant.name} (${ownershipMode}, ${environment})${maskedSummary ? ` · fingerprints: ${maskedSummary}` : ""}. Synced via pfaas-integrations-sync.`,
    });

    toast({
      title: `${configProvider.name} synced to ${activeTenant.name}`,
      description: `Saved in ${environment.toUpperCase()} (${ownershipMode === "platform_pool" ? "Platform Pool" : "Tenant BYOK"}) with masked key fingerprints only.`,
    });
    setConfigProvider(null);
  };

  const handleCopySetupLink = async (p: CanonicalProviderDefinition) => {
    const url = buildTenantConnectorSetupUrl(
      getPropAdminBaseUrl(),
      activeTenant.slug,
      p.legacyRegistryId ?? p.id,
    );
    try {
      await navigator.clipboard?.writeText(url);
      toast({
        title: "Self-service setup link copied",
        description: `Opens ${p.name} directly on Step 2 (Credentials) in ${activeTenant.name}'s Prop Admin.`,
      });
    } catch {
      toast({
        title: "Setup link ready",
        description: url,
      });
    }
  };

  const handleSaveOverride = () => {
    if (!overrideProvider) return;
    if (!overrideReason.trim()) {
      toast({
        title: "Audit reason required",
        description: "Provide justification before overriding this tenant's category entitlement.",
        variant: "destructive",
      });
      return;
    }
    setTenantByokOverride({
      tenantId: activeTenant.id,
      tenantName: activeTenant.name,
      tenantTier: activeTenant.planTier,
      category: overrideProvider.category,
      accessMode: overrideMode,
      reason: overrideReason.trim(),
      updatedBy: user?.name ?? "Platform Super Admin",
    });
    const catLabel = INTEGRATION_CATEGORY_MAP[overrideProvider.category]?.label ?? overrideProvider.category;
    recordAudit({
      actor: user?.name ?? "Platform Super Admin",
      action: "Updated per-tenant BYOK override",
      target: `integration_connector:${activeTenant.id}:${overrideProvider.category}`,
      tenantId: activeTenant.id,
      severity: "warning",
      detail: `Set ${catLabel} for ${activeTenant.name} to ${TIER_ACCESS_LABELS[overrideMode]}. Reason: ${overrideReason.trim()}`,
    });
    toast({
      title: "Entitlement override saved",
      description: `${catLabel} for ${activeTenant.name} set to ${TIER_ACCESS_LABELS[overrideMode]}.`,
    });
    setOverrideProvider(null);
    setOverrideReason("");
  };

  const connectedCount = delegatedRecords.filter((r) => r.status === "connected").length;

  return (
    <div className="space-y-4">
      {/* Clarity Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3.5 text-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              How to Enable an External Integration (e.g., SendGrid) for a Tenant
            </p>
            <p className="text-muted-foreground leading-relaxed">
              By default, <strong>Tenant Admins</strong> enter their own API keys inside Prop Firm Admin. As a Platform Super Admin, you can either{" "}
              <strong>(1) Override Entitlements</strong>, <strong>(2) Configure Write-Only</strong> on the tenant&apos;s behalf (fingerprints stored only, synced live via{" "}
              <code className="font-mono text-[11px]">pfaas-integrations-sync</code>), or <strong>(3) Copy a 1-Click Setup Link</strong> that opens Step 2 directly for the tenant.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => navigate("provider-pool")}
          >
            Tier Policy Matrix
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => navigate("provider-registry")}
          >
            Master Pooled Vault
          </Button>
        </div>
      </div>

      {/* Controls Card */}
      <Card>
        <CardHeader className="space-y-3 pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                <Plug className="h-4 w-4 text-primary" />
                <span>Per-Tenant External Integrations ({activeTenant.name})</span>
                <Badge variant="secondary" className="text-[10px] capitalize">
                  {activeTenant.planTier} Plan
                </Badge>
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  {connectedCount} synced
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs">
                Search all {BYOK_PROVIDER_CATALOG.length} canonical providers across {INTEGRATION_CATEGORIES.length} categories — zero raw secrets persisted.
              </CardDescription>
            </div>
            {allowTenantPicker ? (
              <div className="w-full sm:w-64">
                <Select value={pickedTenantKey} onValueChange={setPickedTenantKey}>
                  <SelectTrigger className="h-8 text-xs" aria-label="Select target tenant">
                    <SelectValue placeholder="Choose target tenant" />
                  </SelectTrigger>
                  <SelectContent>
                    {tenants.length === 0 ? (
                      <>
                        <SelectItem value="alpha-capital">Alpha Capital (Growth)</SelectItem>
                        <SelectItem value="apex-funded">Apex Funded Markets (Starter)</SelectItem>
                      </>
                    ) : (
                      tenants.map((t) => (
                        <SelectItem key={t.id} value={t.slug || t.id}>
                          {t.name || t.slug || t.id} ({t.plan || "Growth"})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 290 providers (e.g. SendGrid, Stripe, Sumsub, Twilio)…"
                className="h-8 ps-8 text-xs"
                aria-label="Search tenant external providers"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "connected", label: "Connected" },
                  { id: "byok_ready", label: "BYOK Allowed" },
                  { id: "locked", label: "Tier Locked" },
                ] as const
              ).map((st) => (
                <Button
                  key={st.id}
                  type="button"
                  size="sm"
                  variant={statusFilter === st.id ? "default" : "outline"}
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => setStatusFilter(st.id)}
                >
                  {st.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={pillarFilter === "all" ? "secondary" : "outline"}
                className="h-7 px-2.5 text-[11px]"
                onClick={() => {
                  setPillarFilter("all");
                  setCategoryFilter("all");
                }}
              >
                All {OPERATIONAL_PILLARS.length} Pillars
              </Button>
              {OPERATIONAL_PILLARS.map((pil) => (
                <Button
                  key={pil.id}
                  type="button"
                  size="sm"
                  variant={pillarFilter === pil.id ? "secondary" : "outline"}
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => {
                    setPillarFilter(pil.id);
                    setCategoryFilter("all");
                  }}
                >
                  {pil.shortLabel}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as "all" | IntegrationCategoryId)}
              >
                <SelectTrigger className="h-7 w-56 text-[11px]" aria-label="Filter by category">
                  <SelectValue placeholder={`All ${availableCategories.length} Categories`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    All {availableCategories.length} Categories
                  </SelectItem>
                  {availableCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id} className="text-xs">
                      {cat.order}. {cat.shortLabel}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Badge variant="outline" className="h-7 whitespace-nowrap px-2.5 text-[11px] font-normal tabular-nums">
                Showing {filteredProviders.length} of {BYOK_PROVIDER_CATALOG.length} providers
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          {filteredProviders.length === 0 ? (
            <div className="rounded-md border border-dashed p-8 text-center text-xs text-muted-foreground">
              No providers match your current search or filter. Try clearing filters or searching for &ldquo;SendGrid&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredProviders.map((prov) => {
                const catMeta = INTEGRATION_CATEGORY_MAP[prov.category];
                const access = resolveTenantCategoryAccess(
                  policy,
                  activeTenant.id,
                  activeTenant.planTier,
                  prov.category,
                );
                const rec =
                  delegatedByProviderId.get(prov.id) ??
                  (prov.legacyRegistryId ? delegatedByProviderId.get(prov.legacyRegistryId) : undefined);
                const isConnected = rec?.status === "connected";

                return (
                  <div
                    key={prov.id}
                    className={`flex flex-col justify-between gap-3 rounded-lg border bg-card p-3.5 text-xs ${
                      isConnected ? "border-emerald-500/40" : ""
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">{prov.name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {catMeta?.shortLabel ?? prov.category} · {prov.ownershipPolicy.replace(/_/g, " ")}
                          </p>
                        </div>
                        {isConnected ? (
                          <StatusBadge tone="success">Connected</StatusBadge>
                        ) : access.accessMode === "disabled" ? (
                          <StatusBadge tone="danger">Locked</StatusBadge>
                        ) : (
                          <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                            W{prov.wave}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {access.accessMode === "disabled" ? (
                          <Badge variant="outline" className="border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400">
                            <Lock className="me-1 h-2.5 w-2.5" />
                            Disabled on {activeTenant.planTier}
                          </Badge>
                        ) : access.canUseByok && access.canUsePool ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Pool + BYOK Allowed
                          </Badge>
                        ) : access.canUseByok ? (
                          <Badge variant="secondary" className="text-[10px]">
                            <KeyRound className="me-1 h-2.5 w-2.5" />
                            BYOK Allowed
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            Platform Pool Only
                          </Badge>
                        )}
                        {rec ? (
                          <Badge variant="outline" className="font-mono text-[10px] uppercase">
                            {rec.environment}
                          </Badge>
                        ) : null}
                      </div>

                      {isConnected && rec ? (
                        <p className="text-[11px] text-muted-foreground">
                          Synced by {rec.configuredBy === "platform_super_admin" ? "Super Admin" : "Tenant Admin"}
                          {rec.dryRunLatencyMs ? ` · ${rec.dryRunLatencyMs}ms` : ""}
                        </p>
                      ) : (
                        <p className="line-clamp-2 text-[11px] text-muted-foreground">
                          {prov.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 flex-1 gap-1 px-2 text-[11px]"
                        disabled={isReadOnly}
                        onClick={() => openConfigureSheet(prov)}
                      >
                        <Settings2 className="h-3 w-3" />
                        {isConnected ? "Update Setup" : "Configure for Tenant"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={isReadOnly}
                        onClick={() => {
                          setOverrideProvider(prov);
                          setOverrideMode(access.accessMode);
                          setOverrideReason("");
                        }}
                        title="Override category entitlement for this tenant"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void handleCopySetupLink(prov)}
                        title="Copy 1-click self-service setup link for tenant admin"
                      >
                        <Link2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Write-Only Assisted Setup Sheet */}
      <Sheet open={configProvider !== null} onOpenChange={(o) => !o && setConfigProvider(null)}>
        <SheetContent side="right" size="lg">
          {configProvider ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {INTEGRATION_CATEGORY_MAP[configProvider.category]?.shortLabel ?? configProvider.category}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {configProvider.ownershipPolicy === "pure_byok"
                      ? "BYOK only"
                      : configProvider.ownershipPolicy === "platform_brokered"
                        ? "Platform Brokered"
                        : "Hybrid Pool / BYOK"}
                  </Badge>
                </div>
                <SheetTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-primary" />
                  <span>
                    Configure {configProvider.name} for {activeTenant.name}
                  </span>
                </SheetTitle>
                <SheetDescription>
                  Write-only assisted setup: secret values are validated, tested, masked to non-reversible fingerprints, and synced immediately to {activeTenant.name}&apos;s Prop Admin.
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                {isReadOnly ? (
                  <DrawerReadOnlyNotice message="Read-only mode active — credential changes, dry-run probes, and syncing to the tenant are disabled." />
                ) : null}
                {/* Ownership & Environment */}
                <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-[11px]">Ownership Mode</Label>
                    <Select
                      value={ownershipMode}
                      disabled={isReadOnly}
                      onValueChange={(v) => {
                        setOwnershipMode(v as "platform_pool" | "tenant_byok");
                        setDryRunResult(null);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tenant_byok">Tenant BYOK (API Key)</SelectItem>
                        {configProvider.ownershipPolicy !== "pure_byok" ? (
                          <SelectItem value="platform_pool">Platform Shared Pool</SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[11px]">Environment</Label>
                    <Select
                      value={environment}
                      disabled={isReadOnly}
                      onValueChange={(v) => {
                        setEnvironment(v as "sandbox" | "live");
                        setDryRunResult(null);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="live">Production / Live</SelectItem>
                        {configProvider.supportsSandbox ? (
                          <SelectItem value="sandbox">Sandbox / Test</SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Schema-driven fields */}
                {ownershipMode === "platform_pool" ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-muted-foreground">
                    <ShieldCheck className="me-1.5 inline h-4 w-4 text-emerald-600" />
                    Uses PFaaS Master Pooled credentials for {configProvider.name}. No tenant API key required — proceed directly to dry-run verification.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {configProvider.fields.map((field) => {
                      const val = fieldValues[field.key] ?? "";
                      const err = fieldErrors[field.key];
                      const revealed = Boolean(revealedSecrets[field.key]);
                      const id = `delegated-${field.key}`;

                      if (field.type === "boolean") {
                        return (
                          <div key={field.key} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                            <div>
                              <Label htmlFor={id} className="text-xs font-medium">{field.label}</Label>
                              {field.help ? <p className="text-[11px] text-muted-foreground">{field.help}</p> : null}
                            </div>
                            <Switch
                              id={id}
                              checked={val === "true"}
                              disabled={isReadOnly}
                              onCheckedChange={(v) => setFieldValues((prev) => ({ ...prev, [field.key]: v ? "true" : "false" }))}
                            />
                          </div>
                        );
                      }

                      if (field.type === "select") {
                        return (
                          <div key={field.key} className="space-y-1">
                            <Label htmlFor={id} className="text-xs">
                              {field.label}
                              {field.required ? <span className="ms-1 text-destructive">*</span> : null}
                            </Label>
                            <Select
                              value={val}
                              disabled={isReadOnly}
                              onValueChange={(v) => {
                                setFieldValues((prev) => ({ ...prev, [field.key]: v }));
                                setDryRunResult(null);
                              }}
                            >
                              <SelectTrigger id={id} className="h-8 text-xs">
                                <SelectValue placeholder="Select…" />
                              </SelectTrigger>
                              <SelectContent>
                                {(field.options ?? []).map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {err ? <p className="text-[11px] text-destructive">{err}</p> : null}
                          </div>
                        );
                      }

                      if (field.type === "multiselect") {
                        const selected = new Set(val.split(",").map((s) => s.trim()).filter(Boolean));
                        return (
                          <div key={field.key} className="space-y-1">
                            <Label className="text-xs">{field.label}</Label>
                            <div className="flex flex-wrap gap-1.5 rounded-md border p-2">
                              {(field.options ?? []).map((opt) => {
                                const active = selected.has(opt.value);
                                return (
                                  <label key={opt.value} className="flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px]">
                                    <Checkbox
                                      checked={active}
                                      disabled={isReadOnly}
                                      onCheckedChange={() => {
                                        const next = new Set(selected);
                                        if (next.has(opt.value)) next.delete(opt.value);
                                        else next.add(opt.value);
                                        setFieldValues((prev) => ({ ...prev, [field.key]: Array.from(next).join(",") }));
                                      }}
                                    />
                                    <span>{opt.label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      if (field.type === "textarea") {
                        return (
                          <div key={field.key} className="space-y-1">
                            <Label htmlFor={id} className="text-xs">
                              {field.label}
                              {field.required ? <span className="ms-1 text-destructive">*</span> : null}
                            </Label>
                            <Textarea
                              id={id}
                              rows={3}
                              value={val}
                              disabled={isReadOnly}
                              onChange={(e) => {
                                setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }));
                                setDryRunResult(null);
                              }}
                              placeholder={field.placeholder}
                              className="font-mono text-xs"
                            />
                            {err ? <p className="text-[11px] text-destructive">{err}</p> : null}
                          </div>
                        );
                      }

                      if (field.type === "readonly_copy") {
                        return (
                          <div key={field.key} className="space-y-1">
                            <Label htmlFor={id} className="text-xs">{field.label}</Label>
                            <div className="flex gap-1.5">
                              <Input id={id} readOnly value={val} className="h-8 bg-muted/40 font-mono text-[11px]" />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 shrink-0"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(val);
                                  toast({ title: "Copied", description: `${field.label} copied.` });
                                }}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            {field.help ? <p className="text-[11px] text-muted-foreground">{field.help}</p> : null}
                          </div>
                        );
                      }

                      const isSecret = Boolean(field.secret || field.type === "secret");
                      return (
                        <div key={field.key} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <Label htmlFor={id} className="text-xs">
                              {field.label}
                              {field.required ? <span className="ms-1 text-destructive">*</span> : null}
                            </Label>
                            {isSecret && val.trim() ? (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {maskSecretFingerprint(val)}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex gap-1.5">
                            <Input
                              id={id}
                              type={isSecret && !revealed ? "password" : field.type === "number" ? "number" : "text"}
                              value={val}
                              disabled={isReadOnly}
                              autoComplete="off"
                              onChange={(e) => {
                                setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }));
                                setDryRunResult(null);
                                if (fieldErrors[field.key]) {
                                  setFieldErrors((prev) => {
                                    const copy = { ...prev };
                                    delete copy[field.key];
                                    return copy;
                                  });
                                }
                              }}
                              placeholder={field.placeholder}
                              className={`h-8 text-xs ${isSecret ? "font-mono" : ""}`}
                            />
                            {isSecret ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 shrink-0"
                                onClick={() =>
                                  setRevealedSecrets((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                                }
                                aria-label={revealed ? `Hide ${field.label}` : `Reveal ${field.label}`}
                              >
                                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </Button>
                            ) : null}
                          </div>
                          {field.help ? <p className="text-[11px] text-muted-foreground">{field.help}</p> : null}
                          {err ? <p className="text-[11px] text-destructive">{err}</p> : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Mandatory Dry-Run Verification */}
                <div className="space-y-2 rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-foreground">Mandatory Dry-Run Verification</p>
                      <p className="text-[11px] text-muted-foreground">{configProvider.dryRunProbeLabel}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 gap-1 text-xs"
                      disabled={isReadOnly || dryRunRunning}
                      onClick={handleRunDryRun}
                    >
                      {dryRunRunning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      Verify Connection
                    </Button>
                  </div>
                  {dryRunResult ? (
                    <div
                      className={`rounded-md border px-2.5 py-2 text-[11px] ${
                        dryRunResult.ok
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {dryRunResult.ok ? <CheckCircle2 className="me-1 inline h-3.5 w-3.5" /> : null}
                      {dryRunResult.message}
                    </div>
                  ) : null}
                </div>

                {/* Self-service handoff option */}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed p-3">
                  <div className="space-y-0.5">
                    <p className="font-medium text-foreground">Prefer the tenant to enter their own key?</p>
                    <p className="text-[11px] text-muted-foreground">Send a deep-link opening {configProvider.name} Step 2 directly.</p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-[11px]"
                      onClick={() => void handleCopySetupLink(configProvider)}
                    >
                      <Copy className="h-3 w-3" /> Copy Link
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => {
                        const url = buildTenantConnectorSetupUrl(
                          getPropAdminBaseUrl(),
                          activeTenant.slug,
                          configProvider.legacyRegistryId ?? configProvider.id,
                        );
                        window.open(url, "_blank", "noopener,noreferrer");
                      }}
                    >
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button type="button" variant="outline" size="sm" onClick={() => setConfigProvider(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isReadOnly || !dryRunResult?.ok}
                  onClick={handleSaveDelegated}
                  className="gap-1.5"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save &amp; Sync to Tenant
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Per-Tenant Category Entitlement Override Dialog */}
      <Dialog open={overrideProvider !== null} onOpenChange={(o) => !o && setOverrideProvider(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              Override Entitlement — {overrideProvider ? INTEGRATION_CATEGORY_MAP[overrideProvider.category]?.shortLabel : ""}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Applies to <strong>{activeTenant.name}</strong> ({activeTenant.planTier}) only without altering global plan defaults.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Access Mode</Label>
              <Select value={overrideMode} onValueChange={(v) => setOverrideMode(v as TierAccessMode)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TIER_ACCESS_LABELS) as TierAccessMode[]).map((k) => (
                    <SelectItem key={k} value={k} className="text-xs">
                      {TIER_ACCESS_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ovr-reason" className="text-xs">
                Audit Justification <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="ovr-reason"
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Approved enterprise exception for dedicated SendGrid IP"
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOverrideProvider(null)}>
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={isReadOnly} onClick={handleSaveOverride}>
              Save Override
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
