"use client";

/**
 * Provider / Integration Registry — Terra Operations Control Plane.
 *
 * Lists all external providers (MetaApi, Veriff, NOWPayments, Postmark,
 * Match2Pay, etc.) with health, latency, credential status (fingerprint
 * only — never the actual key), and tenant usage.
 *
 * Preserves ALL BYOK & Master Pooled Vault features:
 *  - Two-Tier Control Plane across ALL 10 integration domains (no slice(0, 6))
 *  - Paginated Master Pooled Credential Vault (ALL rows accessible, no silent slice(0, 24))
 *  - Hydration-safe readMasterVaultMap()
 *  - Proper write permission checks (platform.config.manage / platform.developer.manage + non-read-only role)
 *  - Dual-key master rotation with dry-run ping routed to SensitiveActionDialog (twoOperator)
 *    without nesting Dialog inside Sheet.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  PROVIDERS,
  POOLED_CANONICAL_PROVIDERS,
  POOLED_CATEGORY_IDS,
  INTEGRATION_CATEGORY_MAP,
  type Provider,
  type CanonicalProviderDefinition,
  type IntegrationCategoryId,
} from "@/lib/platform/provider-catalog";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { DrawerCopyButton, DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { StatusBadge } from "@/components/platform/status";
import { recordAudit } from "@/lib/platform/console-store";
import { hasPermission } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import {
  DEFAULT_EXTERNAL_PROVIDERS,
  INTEGRATION_DOMAINS,
  readExternalProviders,
  subscribeExternalIntegrations,
  getExternalIntegrationsVersion,
  updatePlatformPoolGovernance,
  readMasterVaultMap,
  rotateMasterVaultKey,
  toggleMasterCircuitBreaker,
  subscribeMasterVault,
  getMasterVaultVersion,
  maskSecretFingerprint,
  type IntegrationDomainId,
} from "@pfaas/platform-core";
import {
  Globe,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Fingerprint,
  Clock,
  Lock,
  RefreshCw,
  X,
  ArrowRight,
  MessageSquare,
  Search,
  Power,
  Layers,
  RotateCw,
  Play,
  Loader2,
  Download,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

const VAULT_PAGE_SIZE = 24;

const statusTone = (s: Provider["status"]) =>
  s === "operational" ? "success" : s === "degraded" ? "warning" : "danger";

const formatLatency = (ms: number | null): string =>
  ms === null ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;

const formatPct = (v: number | null): string =>
  v === null ? "—" : `${v.toFixed(1)}%`;

const formatAgo = (at: number): string => {
  const diff = Date.now() - at;
  if (diff < 60_000) return `${Math.max(1, Math.floor(diff / 1000))}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
};

const configLabel = (c: Provider["config"]): string =>
  c === "Configured" ? "Configured" : c === "Not configured" ? "Not configured" : "Pending";

function parseParams(params: Record<string, string>): {
  provider?: string;
  status?: string;
} {
  return {
    provider: params.provider || undefined,
    status: params.status,
  };
}

export function ProviderRegistryPage() {
  const { user, navigate, router } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canRead = hasPermission(user, "platform.provider-registry.read");
  const canWrite =
    !isReadOnly &&
    (hasPermission(user, "platform.config.manage") ||
      hasPermission(user, "platform.developer.manage"));
  const actor = user?.name ?? "operator";

  const {
    data: loadedData,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => PROVIDERS, { delayMs: 400 }), []);
  const providers = loadedData ?? [];
  const [asOf, setAsOf] = useState<number>(() => Date.now());

  const bootedFromUrl = useRef(false);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<Provider | null>(null);
  const [query, setQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState<IntegrationDomainId | "all">("all");
  const [vaultCategoryFilter, setVaultCategoryFilter] = useState<IntegrationCategoryId | "all">("all");
  const [vaultSearch, setVaultSearch] = useState("");
  const [vaultPage, setVaultPage] = useState(0);

  const [rotateTarget, setRotateTarget] = useState<CanonicalProviderDefinition | null>(null);
  const [newMasterKey, setNewMasterKey] = useState("");
  const [graceHours, setGraceHours] = useState("24");
  const [pingRunning, setPingRunning] = useState(false);
  const [pingResult, setPingResult] = useState<{ ok: boolean; latencyMs: number; message: string } | null>(null);

  // Staged rotation moved out of Sheet into SensitiveActionDialog (never nested)
  const [pendingRotation, setPendingRotation] = useState<{
    prov: CanonicalProviderDefinition;
    newKey: string;
    graceHours: number;
    fingerprintPreview: string;
  } | null>(null);

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const poolVersion = useSyncExternalStore(
    subscribeExternalIntegrations,
    getExternalIntegrationsVersion,
    () => 0,
  );
  const vaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );

  const externalProviders = useMemo(() => {
    void poolVersion;
    return isHydrated ? readExternalProviders() : DEFAULT_EXTERNAL_PROVIDERS;
  }, [isHydrated, poolVersion]);

  // Hydration-safe localStorage read prevents SSR/first-paint mismatch
  const masterVaultMap = useMemo(() => {
    void vaultVersion;
    return isHydrated ? readMasterVaultMap() : {};
  }, [isHydrated, vaultVersion]);

  const filteredVaultProviders = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    return POOLED_CANONICAL_PROVIDERS.filter((p) => {
      if (vaultCategoryFilter !== "all" && p.category !== vaultCategoryFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.id} ${INTEGRATION_CATEGORY_MAP[p.category].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vaultCategoryFilter, vaultSearch]);

  const vaultPageCount = Math.max(1, Math.ceil(filteredVaultProviders.length / VAULT_PAGE_SIZE));
  const safeVaultPage = Math.min(vaultPage, vaultPageCount - 1);
  const pagedVaultProviders = useMemo(() => {
    const start = safeVaultPage * VAULT_PAGE_SIZE;
    return filteredVaultProviders.slice(start, start + VAULT_PAGE_SIZE);
  }, [filteredVaultProviders, safeVaultPage]);

  useEffect(() => {
    setVaultPage(0);
  }, [vaultCategoryFilter, vaultSearch]);

  const openRotateDrawer = (prov: CanonicalProviderDefinition) => {
    if (!canWrite) return;
    setRotateTarget(prov);
    setNewMasterKey("");
    setGraceHours("24");
    setPingRunning(false);
    setPingResult(null);
  };

  const handleRunVaultDryRun = () => {
    if (!rotateTarget) return;
    if (newMasterKey.trim().length < 10) {
      setPingResult({
        ok: false,
        latencyMs: 0,
        message: "New master credential must be at least 10 characters before probing.",
      });
      return;
    }
    setPingRunning(true);
    setPingResult(null);
    setTimeout(() => {
      const latency = 96 + ((rotateTarget.id.length * 19) % 140);
      setPingRunning(false);
      setPingResult({
        ok: true,
        latencyMs: latency,
        message: `${rotateTarget.dryRunProbeLabel} succeeded (${latency}ms · fingerprint ${maskSecretFingerprint(newMasterKey)}).`,
      });
    }, 450);
  };

  const handleStageMasterKeySwap = () => {
    if (!canWrite || !rotateTarget || !pingResult?.ok) return;
    const prov = rotateTarget;
    const trimmedKey = newMasterKey.trim();
    const grace = Number(graceHours);
    const fingerprintPreview = maskSecretFingerprint(trimmedKey);
    // Close Sheet first so SensitiveActionDialog is never nested inside a Sheet
    setRotateTarget(null);
    setNewMasterKey("");
    setPingResult(null);
    setPendingRotation({
      prov,
      newKey: trimmedKey,
      graceHours: grace,
      fingerprintPreview,
    });
  };

  const handleMasterBreakerToggle = (prov: CanonicalProviderDefinition, trip: boolean) => {
    if (!canWrite) return;
    toggleMasterCircuitBreaker(prov.id, trip, actor);
    recordAudit({
      actor,
      action: trip ? "Tripped master circuit breaker" : "Restored master circuit breaker",
      target: `integration_connector:${prov.id}`,
      severity: trip ? "critical" : "info",
      detail: `${prov.name} pooled circuit breaker ${trip ? "TRIPPED — tenants shifted to failover chain" : "CLEARED — traffic restored"}`,
    });
    toast({
      title: trip ? `Circuit Breaker Tripped: ${prov.name}` : `Circuit Breaker Cleared: ${prov.name}`,
      description: trip
        ? "Dependent prop firms automatically shifted to their configured failover provider."
        : `${prov.name} pooled rail restored to operational status.`,
      variant: trip ? "destructive" : "default",
    });
  };

  const filteredPoolProviders = useMemo(
    () =>
      domainFilter === "all"
        ? externalProviders
        : externalProviders.filter((p) => p.domain === domainFilter),
    [externalProviders, domainFilter],
  );

  const handleTogglePool = (providerId: string, nextPool: boolean, name: string) => {
    if (!canWrite) return;
    updatePlatformPoolGovernance(providerId, { poolEnabled: nextPool });
    recordAudit({
      actor,
      action: "console.provider_pool_toggle",
      target: providerId,
      severity: "info",
      detail: `${name} Shared Pool ${nextPool ? "enabled" : "disabled"} for tenants`,
    });
    toast({
      title: `${name} Shared Pool ${nextPool ? "Enabled" : "Disabled"}`,
      description: nextPool
        ? "Tenants can now launch on PFaaS wholesale credentials without BYOK setup."
        : "Tenants must supply their own BYOK credentials for this vendor.",
    });
  };

  const handleToggleBreaker = (providerId: string, trip: boolean, name: string) => {
    if (!canWrite) return;
    updatePlatformPoolGovernance(providerId, {
      circuitBreakerTripped: trip,
      status: trip ? "down" : "operational",
    });
    recordAudit({
      actor,
      action: trip ? "console.circuit_breaker_tripped" : "console.circuit_breaker_cleared",
      target: providerId,
      severity: trip ? "critical" : "info",
      detail: `Global circuit breaker ${trip ? "TRIPPED" : "CLEARED"} for ${name}`,
    });
    toast({
      title: trip ? `Circuit Breaker Tripped: ${name}` : `Circuit Breaker Cleared: ${name}`,
      description: trip
        ? "Traffic automatically shifted to fallback vendors across all tenant Prop Admin hubs."
        : `${name} restored to operational traffic routing.`,
      variant: trip ? "destructive" : "default",
    });
  };

  const handleUpdatePricing = (
    providerId: string,
    field: "wholesaleUnitCostUsd" | "tenantBilledPriceUsd",
    raw: string,
  ) => {
    if (!canWrite) return;
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0) return;
    updatePlatformPoolGovernance(providerId, { [field]: Number(val.toFixed(4)) });
  };

  useEffect(() => {
    if (bootedFromUrl.current) return;
    bootedFromUrl.current = true;
    const p = parseParams(router.params);
    if (p.status && ["operational", "degraded", "down"].includes(p.status)) {
      setStatusFilter(p.status);
    }
    if (p.provider) {
      const hit = PROVIDERS.find((x) => x.id === p.provider);
      if (hit) setSelected(hit);
    }
  }, [router.params]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (statusFilter) params.status = statusFilter;
    if (selected?.id) params.provider = selected.id;
    navigate("provider-registry", params, { replace: true });
  }, [selected?.id, statusFilter, navigate]);

  const auditedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) return;
    if (auditedFor.current === selected.id) return;
    auditedFor.current = selected.id;
    recordAudit({
      actor,
      action: "console.provider_detail_open",
      target: selected.id,
      severity: "info",
      detail: `Fingerprint surface viewed: ${selected.credentialFingerprint}`,
    });
  }, [selected, actor]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return providers.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (q) {
        const haystack = `${p.name} ${p.type} ${p.id}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [providers, statusFilter, query]);

  const handleClearFilters = () => {
    setStatusFilter(undefined);
    setQuery("");
  };
  const handleRefresh = () => {
    setAsOf(Date.now());
    retry();
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredVaultProviders,
      [
        { key: "id", header: "Provider ID", value: (p) => p.id },
        { key: "name", header: "Provider", value: (p) => p.name },
        { key: "category", header: "Category", value: (p) => INTEGRATION_CATEGORY_MAP[p.category].shortLabel },
        { key: "ownership", header: "Ownership", value: (p) => p.ownershipPolicy },
        { key: "wave", header: "Wave", value: (p) => p.wave },
        { key: "fingerprint", header: "Fingerprint", value: (p) => masterVaultMap[p.id]?.fingerprint ?? "pk_pool_••••0000" },
        { key: "breaker", header: "Breaker Open", value: (p) => (masterVaultMap[p.id]?.circuitBreakerTripped ? "yes" : "no") },
      ],
      "provider-registry-vault.csv",
    );
  };

  useEscapeKey(selected !== null, () => setSelected(null));

  if (!canRead) {
    return (
      <Page className="gap-5">
        <PageContent className="gap-5">
          <header className="border-b border-border/70 pb-4">
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
              Provider Registry
            </h1>
          </header>
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-muted/30 py-12 text-center">
            <Lock className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">Access restricted</p>
            <p className="text-xs text-muted-foreground">
              Your role does not have the <code>platform.provider-registry.read</code>{" "}
              permission required to view provider credential surfaces.
            </p>
          </div>
        </PageContent>
      </Page>
    );
  }

  const operational = providers.filter((p) => p.status === "operational").length;
  const degraded = providers.filter((p) => p.status === "degraded").length;
  const credentialIssues = providers.filter((p) => p.config === "Not configured").length;
  const hasFilters = Boolean(statusFilter || query);

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  degraded > 0 || credentialIssues > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    degraded > 0 || credentialIssues > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {degraded > 0
                  ? `${degraded} provider${degraded === 1 ? "" : "s"} degraded`
                  : `${operational}/${providers.length} core rails operational`}
              </span>
              <Badge variant="outline" className="gap-1 text-[10px] text-muted-foreground">
                <Lock className="h-3 w-3" /> Fingerprint-only
              </Badge>
              {!canWrite ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Provider Registry
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Master pooled credential vault, all {INTEGRATION_DOMAINS.length} integration domains, pricing governance, and emergency circuit breakers. Credentials never display — only fingerprints.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("integrations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              data-readonly-allow
            >
              Tenant Setup
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("provider-pool")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              data-readonly-allow
            >
              BYOK Matrix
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

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={loadedData !== undefined}
          loadingLabel="Loading provider registry…"
        >
          <div className="flex flex-col gap-3 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Master Pooled Vault vs. Per-Tenant BYOK Setup
              </p>
              <p className="text-muted-foreground">
                This page manages <strong>platform-owned master pooled credentials</strong> (Hybrid &amp; Brokered providers only) and circuit breakers. For Pure BYOK providers like <strong>SendGrid</strong> or white-glove tenant key entry, open <strong>Integrations / Tenant Setup</strong>.
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              <span>As of {new Date(asOf).toLocaleTimeString()}</span>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleRefresh} disabled={loading} data-readonly-allow>
                <RefreshCw className="me-1 h-3 w-3" aria-hidden />
                Refresh
              </Button>
            </span>
          </div>

          {/* ══ ZONE 2: 4-Column Clickable Executive KPI Strip ══ */}
          <section
            aria-label="Provider registry health metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={handleClearFilters}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30"
              data-readonly-allow
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Providers</span>
                <Globe className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {providers.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {POOLED_CANONICAL_PROVIDERS.length} pooled vault entries
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "operational" ? undefined : "operational"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "operational" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
              data-readonly-allow
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Operational</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {operational}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Healthy SLA response</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "degraded" ? undefined : "degraded"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "degraded" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
              data-readonly-allow
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Degraded</span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {degraded}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Elevated latency / errors</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "down" ? undefined : "down"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "down" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
              data-readonly-allow
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Credential Issues</span>
                <KeyRound className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {credentialIssues}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Not configured or invalid</p>
            </button>
          </section>

          {/* Filters — status chips + search */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search providers by name, type, or id…"
                aria-label="Search providers"
                className="h-8 min-w-[260px] flex-1 max-w-md rounded-md border bg-background px-3 text-sm"
                data-readonly-allow
              />
              <div className="ms-auto flex items-center gap-1.5">
                {(["operational", "degraded", "down"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs capitalize transition",
                      statusFilter === s
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted",
                    )}
                    onClick={() => setStatusFilter((cur) => (cur === s ? undefined : s))}
                    data-readonly-allow
                  >
                    {s}
                  </button>
                ))}
                {hasFilters && (
                  <Button size="sm" variant="ghost" onClick={handleClearFilters} data-readonly-allow>
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Clear filters
                  </Button>
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-muted/30 py-12 text-center">
                <Search className="h-8 w-8 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">No providers match</p>
                <p className="text-xs text-muted-foreground">
                  {hasFilters
                    ? `Nothing matches the current filters${query ? ` for "${query}"` : ""}.`
                    : "No providers are registered yet."}
                </p>
                {hasFilters && (
                  <Button size="sm" variant="outline" onClick={handleClearFilters} data-readonly-allow>
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      className={cn(
                        "flex w-full flex-col gap-1 rounded-lg border bg-card px-4 py-3 text-start transition-colors hover:bg-muted/40",
                        selected?.id === p.id && "border-primary ring-1 ring-primary/30",
                      )}
                      onClick={() => setSelected(p)}
                      data-readonly-allow
                    >
                      <CardHeader className="flex flex-row items-center gap-2 p-0 pb-2">
                        <div className="rounded-md bg-muted p-2">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-semibold">{p.name}</p>
                          <p className="text-[10px] text-muted-foreground">{p.type}</p>
                        </div>
                        <span
                          aria-hidden
                          className={cn(
                            "h-2 w-2 rounded-full",
                            p.status === "operational"
                              ? "bg-emerald-500"
                              : p.status === "degraded"
                                ? "bg-amber-500"
                                : "bg-rose-500",
                          )}
                        />
                      </CardHeader>
                      <CardContent className="space-y-1 p-0 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Latency</span>
                          <span className="font-medium tabular-nums">{formatLatency(p.latencyMs)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Error rate</span>
                          <span
                            className={cn(
                              "font-medium tabular-nums",
                              (p.errorRatePct ?? 0) > 1 ? "text-amber-600 dark:text-amber-400" : "",
                            )}
                          >
                            {formatPct(p.errorRatePct)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Tenants</span>
                          <span className="font-medium tabular-nums">{p.tenantsUsing}</span>
                        </div>
                        <div className="flex items-center justify-between border-t pt-1">
                          <span className="flex items-center gap-1 text-muted-foreground">
                            <Fingerprint className="h-3 w-3" />
                            {p.credentialFingerprint}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[9px]",
                              p.config === "Configured"
                                ? "border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                                : p.config === "Pending"
                                  ? "border-sky-500/30 text-sky-700 dark:text-sky-400"
                                  : "border-amber-500/30 text-amber-700 dark:text-amber-400",
                            )}
                          >
                            {configLabel(p.config)}
                          </Badge>
                        </div>
                      </CardContent>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Two-Tier Control Plane: ALL 10 Integration Domains */}
          <Card className="mt-2">
            <CardHeader className="flex flex-col gap-3 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h2 className="font-serif text-base font-semibold">
                    Two-Tier Control Plane — Shared Pool vs. BYOK Governance
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Govern wholesale platform-managed vendor pools, unit COGS vs. tenant markup pricing, and emergency circuit breakers across all {INTEGRATION_DOMAINS.length} integration domains. Changes sync live to Prop Firm Admin.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant={domainFilter === "all" ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setDomainFilter("all")}
                >
                  All {INTEGRATION_DOMAINS.length} Domains ({externalProviders.length})
                </Button>
                {INTEGRATION_DOMAINS.map((dom) => (
                  <Button
                    key={dom.id}
                    size="sm"
                    variant={domainFilter === dom.id ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => setDomainFilter(dom.id)}
                  >
                    {dom.shortLabel}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-start">Provider &amp; Domain</th>
                      <th className="px-4 py-2.5 text-start">Active Tenant Mode</th>
                      <th className="px-4 py-2.5 text-start">Shared Pool</th>
                      <th className="px-4 py-2.5 text-start">Wholesale COGS</th>
                      <th className="px-4 py-2.5 text-start">Tenant Billed</th>
                      <th className="px-4 py-2.5 text-start">Gross Margin</th>
                      <th className="px-4 py-2.5 text-start">Circuit Breaker</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredPoolProviders.map((prov) => {
                      const domainMeta = INTEGRATION_DOMAINS.find((d) => d.id === prov.domain);
                      const margin =
                        prov.tenantBilledPriceUsd > 0
                          ? (((prov.tenantBilledPriceUsd - prov.wholesaleUnitCostUsd) / prov.tenantBilledPriceUsd) * 100).toFixed(0)
                          : null;
                      return (
                        <tr
                          key={prov.id}
                          className={cn(
                            "transition-colors hover:bg-muted/20",
                            prov.circuitBreakerTripped && "bg-rose-50/40 dark:bg-rose-950/15",
                          )}
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5 font-medium text-foreground">
                              <span>{prov.name}</span>
                              {prov.circuitBreakerTripped && (
                                <Badge variant="destructive" className="text-[10px]">
                                  BREAKER OPEN
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {domainMeta?.shortLabel} · {prov.categoryLabel}
                            </p>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px]",
                                prov.mode === "platform_pool"
                                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                                  : "border-sky-500/40 text-sky-700 dark:text-sky-400",
                              )}
                            >
                              {prov.mode === "platform_pool" ? "Platform Pool" : "Tenant BYOK"}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5">
                            {prov.poolSupported ? (
                              <Button
                                size="sm"
                                variant={prov.poolEnabled ? "default" : "outline"}
                                className="h-7 text-[11px]"
                                disabled={!canWrite}
                                onClick={() => handleTogglePool(prov.id, !prov.poolEnabled, prov.name)}
                              >
                                {prov.poolEnabled ? "Pool Enabled" : "BYOK Only"}
                              </Button>
                            ) : (
                              <span className="text-muted-foreground">BYOK-only domain</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {prov.poolSupported && prov.wholesaleUnitCostUsd > 0 ? (
                              <div className="flex items-center gap-1">
                                <span className="text-muted-foreground">$</span>
                                <Input
                                  type="number"
                                  step="0.05"
                                  min="0"
                                  disabled={!canWrite}
                                  aria-label={`${prov.name} wholesale cost`}
                                  defaultValue={prov.wholesaleUnitCostUsd}
                                  onBlur={(e) => handleUpdatePricing(prov.id, "wholesaleUnitCostUsd", e.target.value)}
                                  className="h-7 w-20 font-mono text-xs tabular-nums"
                                />
                                <span className="text-[10px] text-muted-foreground">{prov.unitLabel}</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            {prov.poolSupported && prov.tenantBilledPriceUsd > 0 ? (
                              <div className="flex items-center gap-1">
                                <span className="text-muted-foreground">$</span>
                                <Input
                                  type="number"
                                  step="0.05"
                                  min="0"
                                  disabled={!canWrite}
                                  aria-label={`${prov.name} tenant price`}
                                  defaultValue={prov.tenantBilledPriceUsd}
                                  onBlur={(e) => handleUpdatePricing(prov.id, "tenantBilledPriceUsd", e.target.value)}
                                  className="h-7 w-20 font-mono text-xs tabular-nums"
                                />
                                <span className="text-[10px] text-muted-foreground">{prov.unitLabel}</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium tabular-nums">
                            {margin !== null ? (
                              <span className={Number(margin) >= 30 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                                {margin}%
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Pass-through</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <Button
                              size="sm"
                              variant={prov.circuitBreakerTripped ? "default" : "outline"}
                              disabled={!canWrite}
                              className={cn(
                                "h-7 gap-1 text-[11px]",
                                !prov.circuitBreakerTripped && "text-rose-600 hover:text-rose-700 dark:text-rose-400",
                              )}
                              onClick={() => handleToggleBreaker(prov.id, !prov.circuitBreakerTripped, prov.name)}
                            >
                              <Power className="h-3 w-3" />
                              {prov.circuitBreakerTripped ? "Restore Traffic" : "Trip Breaker"}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Master Pooled Credential Vault — ALL rows paginated, no silent truncation */}
          <Card className="mt-2">
            <CardHeader className="space-y-3 pb-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-primary" />
                    <h2 className="font-serif text-base font-semibold">
                      Master Pooled Credential Vault ({POOLED_CANONICAL_PROVIDERS.length} Hybrid &amp; Brokered Providers)
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Zero-secret fingerprint display, dual-key zero-downtime master rotation with mandatory dry-run ping and 2-operator approval, and emergency failover kill switches.
                  </p>
                </div>
                <Input
                  value={vaultSearch}
                  onChange={(e) => setVaultSearch(e.target.value)}
                  placeholder="Search pooled vault…"
                  className="h-8 w-52 text-xs"
                  aria-label="Search Master Pooled Credential Vault"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant={vaultCategoryFilter === "all" ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setVaultCategoryFilter("all")}
                >
                  All Pooled ({POOLED_CANONICAL_PROVIDERS.length})
                </Button>
                {POOLED_CATEGORY_IDS.map((catId) => {
                  const meta = INTEGRATION_CATEGORY_MAP[catId];
                  const cnt = POOLED_CANONICAL_PROVIDERS.filter((p) => p.category === catId).length;
                  return (
                    <Button
                      key={catId}
                      size="sm"
                      variant={vaultCategoryFilter === catId ? "default" : "outline"}
                      className="h-7 text-xs"
                      onClick={() => setVaultCategoryFilter(catId)}
                    >
                      {meta.shortLabel} ({cnt})
                    </Button>
                  );
                })}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-start">Provider &amp; Category</th>
                      <th className="px-4 py-2.5 text-start">Master Fingerprint</th>
                      <th className="px-4 py-2.5 text-start">Last Rotated</th>
                      <th className="px-4 py-2.5 text-start">Tenants (Pool / BYOK)</th>
                      <th className="px-4 py-2.5 text-start">Latency / Error</th>
                      <th className="px-4 py-2.5 text-start">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pagedVaultProviders.map((prov) => {
                      const vault = masterVaultMap[prov.id];
                      const tripped = vault?.circuitBreakerTripped ?? false;
                      return (
                        <tr
                          key={prov.id}
                          className={cn(
                            "transition-colors hover:bg-muted/20",
                            tripped && "bg-rose-50/40 dark:bg-rose-950/15",
                          )}
                        >
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5 font-medium text-foreground">
                              <span>{prov.name}</span>
                              <Badge variant="outline" className="text-[9px]">
                                Wave {prov.wave}
                              </Badge>
                              {tripped && (
                                <StatusBadge tone="danger">Breaker Open</StatusBadge>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {INTEGRATION_CATEGORY_MAP[prov.category].shortLabel} ·{" "}
                              {prov.ownershipPolicy === "platform_brokered" ? "Platform Brokered" : "Hybrid Pool/BYOK"}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Fingerprint className="h-3 w-3 text-muted-foreground" />
                              {vault?.fingerprint ?? "pk_pool_••••0000"}
                            </span>
                            {vault?.graceFingerprint ? (
                              <span className="block text-[10px] text-amber-600 dark:text-amber-400">
                                Grace: {vault.graceFingerprint}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {vault?.lastRotatedAt
                              ? new Date(vault.lastRotatedAt).toLocaleDateString()
                              : "—"}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            <span className="font-medium text-foreground">{vault?.tenantsUsingPool ?? 10}</span>
                            <span className="text-muted-foreground"> / {vault?.tenantsUsingByok ?? 4}</span>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            <span>{vault?.latencyMs ?? 120}ms</span>
                            <span className="text-muted-foreground"> · {(vault?.errorRatePct ?? 0.1).toFixed(2)}%</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 text-[11px]"
                                disabled={!canWrite}
                                onClick={() => openRotateDrawer(prov)}
                              >
                                <RotateCw className="h-3 w-3" />
                                Rotate Key
                              </Button>
                              <Button
                                size="sm"
                                variant={tripped ? "default" : "outline"}
                                disabled={!canWrite}
                                className={cn(
                                  "h-7 gap-1 text-[11px]",
                                  !tripped && "text-rose-600 hover:text-rose-700 dark:text-rose-400",
                                )}
                                onClick={() => handleMasterBreakerToggle(prov, !tripped)}
                              >
                                <Power className="h-3 w-3" />
                                {tripped ? "Restore" : "Kill Switch"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {filteredVaultProviders.length === 0
                    ? "No matching pooled providers"
                    : `Showing ${safeVaultPage * VAULT_PAGE_SIZE + 1}–${Math.min(
                        (safeVaultPage + 1) * VAULT_PAGE_SIZE,
                        filteredVaultProviders.length,
                      )} of ${filteredVaultProviders.length} pooled providers`}
                </span>
                {vaultPageCount > 1 && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={safeVaultPage === 0}
                      onClick={() => setVaultPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                      Prev
                    </Button>
                    <span className="px-1 font-mono tabular-nums">
                      {safeVaultPage + 1} / {vaultPageCount}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={safeVaultPage >= vaultPageCount - 1}
                      onClick={() => setVaultPage((p) => Math.min(vaultPageCount - 1, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Rotate Master Key Sheet (closes before SensitiveActionDialog opens) */}
          <Sheet open={rotateTarget !== null} onOpenChange={(o) => !o && setRotateTarget(null)}>
            <SheetContent side="right" size="lg">
              {rotateTarget && (() => {
                const currentVault = masterVaultMap[rotateTarget.id];
                return (
                  <>
                    <SheetHeader>
                      <SheetTitle className="flex items-center gap-2 font-serif">
                        <RotateCw className="h-4 w-4 text-primary" />
                        Rotate Master Key — {rotateTarget.name}
                      </SheetTitle>
                      <SheetDescription>
                        Zero-downtime dual-key rotation with mandatory live dry-run probe, followed by 2-operator approval.
                      </SheetDescription>
                    </SheetHeader>
                    <SheetBody className="space-y-4 text-xs">
                      {!canWrite ? (
                        <DrawerReadOnlyNotice message="Read-only access — rotating pooled master credentials requires write permission." />
                      ) : null}
                      <div className="space-y-1 rounded-md border bg-muted/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Active Fingerprint
                        </p>
                        <p className="font-mono text-sm font-semibold text-foreground">
                          {currentVault?.fingerprint ?? "pk_pool_••••0000"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Used by {currentVault?.tenantsUsingPool ?? 10} pooled prop firms. Raw key material is never readable.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="rotate-secret-input" className="text-xs">
                          New Write-Only Master Secret Key
                        </Label>
                        <Input
                          id="rotate-secret-input"
                          type="password"
                          autoComplete="off"
                          value={newMasterKey}
                          onChange={(e) => {
                            setNewMasterKey(e.target.value);
                            setPingResult(null);
                          }}
                          placeholder="Enter new production master key (min 10 chars)"
                          className="font-mono text-xs"
                        />
                        {newMasterKey.trim().length >= 4 && (
                          <p className="text-[11px] text-muted-foreground">
                            Saved fingerprint preview:{" "}
                            <code className="font-mono text-foreground">
                              {maskSecretFingerprint(newMasterKey)}
                            </code>
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs">Dual-Key Grace Period</Label>
                        <Select value={graceHours} onValueChange={setGraceHours}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="24">24 hours (Recommended zero-downtime)</SelectItem>
                            <SelectItem value="72">72 hours (Long webhook retry window)</SelectItem>
                            <SelectItem value="0">Immediate cutover (Incident revocation)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2 rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">Mandatory Dry-Run Probe</span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-xs"
                            disabled={pingRunning || newMasterKey.trim().length === 0}
                            onClick={handleRunVaultDryRun}
                          >
                            {pingRunning ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            Run Dry-Run Ping
                          </Button>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Probe: {rotateTarget.dryRunProbeLabel}
                        </p>
                        {pingResult && (
                          <div
                            className={cn(
                              "rounded border px-2.5 py-2 text-[11px]",
                              pingResult.ok
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                            )}
                          >
                            {pingResult.message}
                          </div>
                        )}
                      </div>
                    </SheetBody>
                    <SheetFooter className="sm:justify-between">
                      <Button variant="outline" size="sm" onClick={() => setRotateTarget(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={!canWrite || !pingResult?.ok}
                        onClick={handleStageMasterKeySwap}
                      >
                        <ShieldCheck className="me-1.5 h-4 w-4" />
                        Proceed to 2-Operator Approval
                      </Button>
                    </SheetFooter>
                  </>
                );
              })()}
            </SheetContent>
          </Sheet>

          {/* Two-operator confirmation for master vault rotation */}
          <SensitiveActionDialog
            open={pendingRotation !== null}
            onOpenChange={(o) => {
              if (!o) setPendingRotation(null);
            }}
            actionKey="provider_vault.rotate"
            twoOperator
            requireReason
            title={
              pendingRotation
                ? `Rotate master key for ${pendingRotation.prov.name}`
                : "Rotate master key"
            }
            consequence="Initiates a maker-checker dual-key master credential rotation for all tenants using this pooled provider."
            blastRadius={
              pendingRotation
                ? [
                    `New fingerprint preview: ${pendingRotation.fingerprintPreview}`,
                    `Dual-key grace period: ${pendingRotation.graceHours}h`,
                    "Requires second operator approval in Approval Center before final cutover",
                  ]
                : undefined
            }
            beforeState={
              pendingRotation
                ? {
                    providerId: pendingRotation.prov.id,
                    fingerprint: masterVaultMap[pendingRotation.prov.id]?.fingerprint ?? "pk_pool_••••0000",
                  }
                : undefined
            }
            afterState={
              pendingRotation
                ? {
                    providerId: pendingRotation.prov.id,
                    fingerprint: pendingRotation.fingerprintPreview,
                    graceHours: pendingRotation.graceHours,
                  }
                : undefined
            }
            approvalPayload={
              pendingRotation
                ? {
                    providerId: pendingRotation.prov.id,
                    graceHours: pendingRotation.graceHours,
                    fingerprintPreview: pendingRotation.fingerprintPreview,
                  }
                : undefined
            }
            onExecute={(reason) => {
              if (!pendingRotation) return;
              const updated = rotateMasterVaultKey(
                pendingRotation.prov.id,
                pendingRotation.newKey,
                actor,
                pendingRotation.graceHours,
              );
              recordAudit({
                actor,
                action: "provider_vault.key_rotated",
                target: `integration_connector:${pendingRotation.prov.id}`,
                severity: "critical",
                detail: `${pendingRotation.prov.name} rotated to ${updated.fingerprint} (grace: ${pendingRotation.graceHours}h) · Reason: ${reason}`,
              });
              toast({
                title: `Master key rotated: ${pendingRotation.prov.name}`,
                description: `Active fingerprint is now ${updated.fingerprint}.`,
              });
              setPendingRotation(null);
            }}
            onApprovalInitiated={() => {
              if (!pendingRotation) return;
              toast({
                title: "Key rotation queued for approval",
                description: `${pendingRotation.prov.name} rotation (${pendingRotation.fingerprintPreview}) awaits a second operator in Approval Center.`,
              });
              setPendingRotation(null);
            }}
          />

          {/* Selected provider detail Sheet */}
          <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
            <SheetContent side="right" size="lg">
              {selected && (
                <>
                  <SheetHeader>
                    <SheetTitle className="flex flex-wrap items-center gap-2 font-serif">
                      {selected.name}
                      <StatusBadge tone={statusTone(selected.status)}>{selected.status}</StatusBadge>
                    </SheetTitle>
                    <SheetDescription>{selected.type}</SheetDescription>
                  </SheetHeader>
                  <SheetBody className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Service type</p>
                        <p className="font-medium">{selected.type}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Status</p>
                        <StatusBadge tone={statusTone(selected.status)}>{selected.status}</StatusBadge>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Latency</p>
                        <p className="font-medium tabular-nums">{formatLatency(selected.latencyMs)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Error rate</p>
                        <p className="font-medium tabular-nums">{formatPct(selected.errorRatePct)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Tenants using</p>
                        <p className="font-medium tabular-nums">{selected.tenantsUsing}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Last success</p>
                        <p className="font-medium">{formatAgo(selected.lastSuccessAt)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Credential fingerprint</p>
                        <div className="flex items-center gap-1.5 font-mono">
                          <Fingerprint className="h-3 w-3 shrink-0" />
                          <span className="truncate">{selected.credentialFingerprint}</span>
                          <DrawerCopyButton
                            value={selected.credentialFingerprint}
                            iconOnly
                            variant="ghost"
                            toastTitle="Fingerprint copied"
                            className="h-5 w-5 shrink-0"
                          />
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Last rotated</p>
                        <p className="flex items-center gap-1 font-medium">
                          <Clock className="h-3 w-3" />
                          {formatAgo(selected.lastRotatedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-50/30 p-2 text-[11px] text-muted-foreground dark:bg-amber-950/10">
                      <ShieldCheck className="me-1 inline h-3 w-3" />
                      API credentials are never displayed in the UI. Only the fingerprint ({selected.credentialFingerprint}) is shown.
                    </div>
                    {selected.payoutCapability !== "none" && (
                      <div className="mt-2 space-y-1 rounded-lg border bg-muted/20 p-2 text-[11px]">
                        <p className="font-medium uppercase tracking-wide text-muted-foreground">
                          Payout slice
                        </p>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Capability</span>
                          <span className="font-medium capitalize">{selected.payoutCapability}</span>
                        </div>
                        {selected.payoutsInFlight !== undefined && (
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">In flight</span>
                            <span className="font-medium tabular-nums">{selected.payoutsInFlight}</span>
                          </div>
                        )}
                        {selected.lastFailure && (
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">Last failure</span>
                            <span className="font-medium">{selected.lastFailure.code}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {selected.status === "degraded" && (
                      <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-50/30 p-2 text-[11px] text-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                        <span>
                          {selected.id === "metaapi" || selected.id === "postmark" || selected.id === "skrill-payouts"
                            ? `${selected.id === "metaapi" ? 3 : selected.id === "postmark" ? 2 : 3} open incidents correlated`
                            : "Provider degraded — check incident center for correlated incidents."}
                        </span>
                      </div>
                    )}
                  </SheetBody>
                  <SheetFooter className="flex-wrap sm:justify-between">
                    <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
                      Close
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                      {canWrite ? (() => {
                        const vaultMatch = POOLED_CANONICAL_PROVIDERS.find(
                          (p) => p.id === selected.id || p.legacyRegistryId === selected.id,
                        );
                        return vaultMatch ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelected(null);
                              openRotateDrawer(vaultMatch);
                            }}
                          >
                            <RotateCw className="me-1.5 h-3.5 w-3.5" />
                            Rotate Key
                          </Button>
                        ) : null;
                      })() : null}
                      <Button
                        size="sm"
                        onClick={() => navigate("provider-incident-runbook", { provider: selected.id })}
                        data-readonly-allow
                      >
                        Start incident response
                        <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                      </Button>
                    </div>
                  </SheetFooter>
                </>
              )}
            </SheetContent>
          </Sheet>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
