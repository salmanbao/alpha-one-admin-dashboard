"use client";

/**
 * M1 — Unified 35-Category BYOK Integrations Marketplace & Hub (290 Providers).
 *
 * Unifies all 290 external BYOK & Pooled integrations across 35 canonical
 * categories and 7 operational pillars into one searchable marketplace, live
 * Failover Chain Manager, responsive Configured Inventory (`hidden md:block`
 * DataTable + `md:hidden` mobile cards), 10-Domain Control Plane & Bots, and
 * Live Webhook DLQ Inspector.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { EmptyState, PageAsyncBoundary } from "@/components/platform/guards";
import { ErrorAlert } from "@/components/platform/error-alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useSavedViews } from "@/lib/platform/saved-views";
import {
  DEFAULT_BYOK_ENTITLEMENT_POLICY,
  DEFAULT_FAILOVER_CHAINS,
  INTEGRATION_CATEGORIES,
  OPERATIONAL_PILLARS,
  getByokEntitlementsVersion,
  getFailoverChainsVersion,
  getMasterVaultVersion,
  readByokEntitlementPolicy,
  readFailoverChains,
  readMasterVaultMap,
  resolveTenantCategoryAccess,
  setCategoryFailoverOrder,
  subscribeByokEntitlements,
  subscribeFailoverChains,
  subscribeMasterVault,
  type IntegrationCategoryId,
  type OperationalPillarId,
  type OwnershipPolicy,
  type RolloutWave,
  type SaasPlanTier,
} from "@pfaas/platform-core";
import {
  CONNECTOR_CATEGORIES,
  AUTH_KIND_LABEL,
  CONNECTOR_STATUS_LABEL,
  connectorStatusTone,
  type ConnectorCategory,
  type ConnectorDefinition,
  type ConnectorRecord,
  type HubPreset,
  type HubStatusFilter,
} from "../types";
import { CONNECTOR_DEFINITIONS, getConnectorDefinition } from "../registry";
import {
  addConnector,
  disconnectConnector,
  getConnectors,
  getHubKpis,
  matchesHubFilters,
  syncDelegatedConnectorsForTenant,
  testConnector,
  toggleConnectorActive,
  toggleConnectorEventLogging,
  useConnectorVersion,
} from "../connector-store";
import { ConnectorDrawer } from "../connector-drawer";
import { AddConnectorWizard } from "../add-connector-wizard";
import { ExternalIntegrationsSuite } from "../components/external-integrations-suite";
import { WebhookDlqInspector } from "../components/webhook-dlq-inspector";
import { absoluteTime, relativeTime } from "../format";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Layers,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Plug,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Upload,
  X,
  Zap,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Per-user filter/view persistence                                    */
/* ------------------------------------------------------------------ */

interface HubState {
  search: string;
  categories: ConnectorCategory[];
  status: HubStatusFilter;
  viewMode: "table" | "cards";
  preset: HubPreset;
}

const DEFAULT_HUB_STATE: HubState = {
  search: "",
  categories: [],
  status: "all",
  viewMode: "table",
  preset: "all",
};

function hubStorageKey(userId: string): string {
  return `pfaas:connectorHub:${userId}`;
}

function loadHubState(userId: string): HubState {
  if (typeof window === "undefined") return DEFAULT_HUB_STATE;
  try {
    const raw = window.localStorage.getItem(hubStorageKey(userId));
    if (!raw) return DEFAULT_HUB_STATE;
    const parsed = JSON.parse(raw) as Partial<HubState>;
    return {
      search: typeof parsed.search === "string" ? parsed.search : "",
      categories: Array.isArray(parsed.categories)
        ? parsed.categories.filter((c): c is ConnectorCategory =>
            (CONNECTOR_CATEGORIES as readonly string[]).includes(c),
          )
        : [],
      status:
        parsed.status === "all" ||
        parsed.status === "connected" ||
        parsed.status === "degraded" ||
        parsed.status === "error" ||
        parsed.status === "disconnected"
          ? parsed.status
          : "all",
      viewMode: parsed.viewMode === "cards" ? "cards" : "table",
      preset:
        parsed.preset === "attention" ||
        parsed.preset === "connected" ||
        parsed.preset === "custom"
          ? parsed.preset
          : "all",
    };
  } catch {
    return DEFAULT_HUB_STATE;
  }
}

function saveHubState(userId: string, state: HubState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(hubStorageKey(userId), JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

function serializeFilters(s: HubState): Record<string, string> {
  return {
    search: s.search,
    categories: s.categories.join(","),
    status: s.status,
    viewMode: s.viewMode,
    preset: s.preset,
  };
}

function deserializeFilters(f: Record<string, string>): HubState {
  return {
    search: f.search ?? "",
    categories: (f.categories ?? "")
      .split(",")
      .filter((c): c is ConnectorCategory =>
        (CONNECTOR_CATEGORIES as readonly string[]).includes(c),
      ),
    status:
      f.status === "connected" ||
      f.status === "degraded" ||
      f.status === "error" ||
      f.status === "disconnected"
        ? f.status
        : "all",
    viewMode: f.viewMode === "cards" ? "cards" : "table",
    preset:
      f.preset === "attention" || f.preset === "connected" || f.preset === "custom"
        ? f.preset
        : "all",
  };
}

function inferTenantPlanTier(slug?: string): SaasPlanTier {
  if (!slug) return "growth";
  const s = slug.toLowerCase();
  if (s.includes("enterprise") || s.includes("apex") || s.includes("institutional")) {
    return "enterprise";
  }
  if (s.includes("starter")) return "starter";
  return "growth";
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const HEALTH_DOT: Record<ConnectorRecord["health"], { className: string; label: string }> = {
  ok: { className: "bg-emerald-500", label: "Healthy" },
  warn: { className: "bg-amber-500", label: "Degraded" },
  fail: { className: "bg-rose-500", label: "Failing" },
  idle: { className: "bg-slate-400", label: "Idle" },
};

function HealthDot({
  record,
  testing,
}: {
  record: ConnectorRecord;
  testing: boolean;
}) {
  const dot = HEALTH_DOT[record.health];
  const tip = testing
    ? "Testing connection…"
    : record.lastError
      ? `${record.lastError}${record.lastErrorAt ? ` (${absoluteTime(record.lastErrorAt)})` : ""}`
      : `${dot.label} — last check ${relativeTime(record.lastSync)}`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={`inline-block h-2.5 w-2.5 rounded-full ${dot.className} ${
            testing ? "animate-pulse ring-2 ring-primary/40" : ""
          }`}
          role="img"
          aria-label={`${dot.label} — ${tip}`}
        />
      </TooltipTrigger>
      <TooltipContent side="left" className="max-w-xs text-xs">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}

function ConnectorCell({ record }: { record: ConnectorRecord }) {
  const def = getConnectorDefinition(record.definitionId);
  const Icon = def?.icon ?? Plug;
  return (
    <div className="flex items-center gap-2.5">
      <div className="rounded-md bg-muted/60 p-1.5">
        <Icon className="h-3.5 w-3.5 text-foreground" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-sm font-medium text-foreground">
            {def?.name ?? record.definitionId}
          </p>
          {record.environment === "sandbox" ? (
            <Badge variant="outline" className="px-1 py-0 font-mono text-[9px]">
              SANDBOX
            </Badge>
          ) : null}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {def?.category ?? "Custom"} ·{" "}
          {record.ownershipMode === "platform_pool" ? "Pool" : "BYOK"}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function IntegrationsHubPage() {
  const { user, tenant, router, navigate } = usePlatform();
  const userId = user?.id ?? "anon";
  const tenantId = tenant?.id ?? "tenant-alpha";
  const tenantPlanTier = inferTenantPlanTier(tenant?.slug);

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const policyVersion = useSyncExternalStore(
    subscribeByokEntitlements,
    getByokEntitlementsVersion,
    () => 0,
  );
  const failoverVersion = useSyncExternalStore(
    subscribeFailoverChains,
    getFailoverChainsVersion,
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

  const failoverChains = useMemo(() => {
    void failoverVersion;
    return isHydrated ? readFailoverChains() : DEFAULT_FAILOVER_CHAINS;
  }, [isHydrated, failoverVersion]);

  const masterVault = useMemo(() => {
    void vaultVersion;
    return isHydrated ? readMasterVaultMap() : {};
  }, [isHydrated, vaultVersion]);

  const trippedProviders = useMemo(
    () => Object.values(masterVault).filter((v) => v.circuitBreakerTripped),
    [masterVault],
  );

  const {
    data: loadedAt,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => Date.now(), { delayMs: 350 }), []);

  const recordsVersion = useConnectorVersion();
  const records = getConnectors();
  const kpis = useMemo(() => getHubKpis(records), [records, recordsVersion]);

  const recordsByDefId = useMemo(() => {
    const m = new Map<string, ConnectorRecord>();
    for (const r of records) m.set(r.definitionId, r);
    return m;
  }, [records]);

  /* Active top-level tab */
  const [activeTab, setActiveTab] = useState<string>("marketplace");

  /* Configuration drawer + 5-step BYOK wizard */
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(() => router.view === "connector-new");
  const [wizardProviderId, setWizardProviderId] = useState<string | null>(null);
  const [wizardAutoAdvance, setWizardAutoAdvance] = useState(false);

  // Sync Super Admin delegated setups into connector-store on mount & tenant switch.
  useEffect(() => {
    syncDelegatedConnectorsForTenant(tenantId, tenant?.slug, tenant?.name);
  }, [tenantId, tenant?.slug, tenant?.name]);

  const openWizardFor = (providerId?: string, autoAdvance = false) => {
    setWizardProviderId(providerId ?? null);
    setWizardAutoAdvance(autoAdvance);
    setWizardOpen(true);
  };

  // Support deep-link auto-open: ?view=marketing-integrations&connect=sendgrid
  const connectParam = router.params.connect;
  useEffect(() => {
    if (!connectParam) return;
    const def = getConnectorDefinition(connectParam);
    if (!def) return;
    const existing = getConnectors().find((r) => r.definitionId === def.id);
    if (existing && existing.status !== "disconnected") {
      setDrawerId(existing.id);
    } else {
      setWizardProviderId(def.id);
      setWizardAutoAdvance(true);
      setWizardOpen(true);
    }
  }, [connectParam]);

  const setWizard = (open: boolean) => {
    setWizardOpen(open);
    if (!open) {
      setWizardProviderId(null);
      setWizardAutoAdvance(false);
      if (router.view === "connector-new") navigate("marketing-integrations");
    }
  };

  /* Marketplace filters */
  const [marketSearch, setMarketSearch] = useState("");
  const [marketPillar, setMarketPillar] = useState<OperationalPillarId | "all">("all");
  const [marketCategory, setMarketCategory] = useState<IntegrationCategoryId | "all">("all");
  const [marketWave, setMarketWave] = useState<RolloutWave | "all">("all");
  const [marketOwnership, setMarketOwnership] = useState<OwnershipPolicy | "all">("all");

  const visibleMarketCategories = useMemo(() => {
    if (marketPillar === "all") return INTEGRATION_CATEGORIES;
    const pillar = OPERATIONAL_PILLARS.find((p) => p.id === marketPillar);
    if (!pillar) return INTEGRATION_CATEGORIES;
    return INTEGRATION_CATEGORIES.filter((c) => pillar.categories.includes(c.id));
  }, [marketPillar]);

  const filteredMarketplace = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    const activePillar =
      marketPillar === "all"
        ? null
        : OPERATIONAL_PILLARS.find((p) => p.id === marketPillar) ?? null;
    return CONNECTOR_DEFINITIONS.filter((d) => {
      if (activePillar && !activePillar.categories.includes(d.categoryId)) return false;
      if (marketCategory !== "all" && d.categoryId !== marketCategory) return false;
      if (marketWave !== "all" && d.wave !== marketWave) return false;
      if (marketOwnership !== "all" && d.ownershipPolicy !== marketOwnership) return false;
      if (q) {
        const hay = `${d.name} ${d.description} ${d.category} ${d.id} ${(d.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [marketSearch, marketPillar, marketCategory, marketWave, marketOwnership]);

  /* Inventory filters + view mode */
  const [initial] = useState<HubState>(() => loadHubState(userId));
  const [searchInput, setSearchInput] = useState(initial.search);
  const [query, setQuery] = useState(initial.search);
  const [categories, setCategories] = useState<ConnectorCategory[]>(initial.categories);
  const [status, setStatus] = useState<HubStatusFilter>(initial.status);
  const [viewMode, setViewMode] = useState<"table" | "cards">(initial.viewMode);
  const [preset, setPreset] = useState<HubPreset>(initial.preset);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    saveHubState(userId, { search: searchInput, categories, status, viewMode, preset });
  }, [userId, searchInput, categories, status, viewMode, preset]);

  /* Row interaction state */
  const [testingId, setTestingId] = useState<string | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectorRecord | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [docsOpen, setDocsOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  const { views, saveView, deleteView } = useSavedViews("connector-hub", userId);

  const filtered = useMemo(
    () =>
      records.filter((r) =>
        matchesHubFilters(r, { preset, status, categories, query }),
      ),
    [records, preset, status, categories, query],
  );

  /* Failover chain categories & special geo/sanctions routing state */
  const failoverCategories = useMemo(
    () => INTEGRATION_CATEGORIES.filter((c) => c.failoverGroup !== null),
    [],
  );

  const [paymentGeoRoutes, setPaymentGeoRoutes] = useState<string[]>([
    "BR → dLocal",
    "IN → Razorpay",
    "NG/ZA → Paystack",
    "Global Cards → NMI → Stripe",
  ]);
  const [kycSanctionedCountries, setKycSanctionedCountries] = useState<string[]>([
    "KP",
    "IR",
    "SY",
    "CU",
    "RU",
  ]);

  const togglePaymentGeoRoute = (tag: string) => {
    setPaymentGeoRoutes((prev) => {
      const next = prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag];
      recordAudit({
        action: "Updated payment geo-routing tag",
        entity: "integration_connector",
        entityId: "payment_gateways_apms",
        module: "integrations",
        summary: `${prev.includes(tag) ? "Disabled" : "Enabled"} payment geo-route "${tag}".`,
      });
      toast({
        title: "Geo-routing policy updated",
        description: `${tag} is now ${prev.includes(tag) ? "paused" : "active"}.`,
      });
      return next;
    });
  };

  const toggleSanctionedCountry = (code: string) => {
    setKycSanctionedCountries((prev) => {
      const removing = prev.includes(code);
      const next = removing ? prev.filter((c) => c !== code) : [...prev, code];
      recordAudit({
        action: "Updated KYC sanctioned country auto-reject list",
        entity: "integration_connector",
        entityId: "kyc_kyb_aml",
        module: "integrations",
        summary: `${removing ? "Removed" : "Added"} ${code} in KYC auto-reject sanctions filter (${next.join(", ")}).`,
        severity: "warning",
      });
      toast({
        title: "KYC sanctions policy updated",
        description: `${code} ${removing ? "removed from" : "added to"} automatic rejection list.`,
      });
      return next;
    });
  };

  const moveFailoverItem = (
    catId: IntegrationCategoryId,
    providerId: string,
    direction: "up" | "down",
  ) => {
    const current = [...(failoverChains[catId] ?? [])];
    const idx = current.indexOf(providerId);
    if (idx < 0) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    [current[idx], current[targetIdx]] = [current[targetIdx], current[idx]];
    setCategoryFailoverOrder(catId, current);
    const provName = getConnectorDefinition(providerId)?.name ?? providerId;
    recordAudit({
      action: "Reordered failover cascade",
      entity: "integration_connector",
      entityId: catId,
      module: "integrations",
      summary: `Moved ${provName} ${direction} in ${catId} failover chain (${current.join(" → ")}).`,
    });
    toast({
      title: "Failover chain updated",
      description: `${provName} moved to Priority #${targetIdx + 1}.`,
    });
  };

  /* ---------------------------------------------------------------- */
  /* Inventory Actions                                                 */
  /* ---------------------------------------------------------------- */

  const onToggleActive = (r: ConnectorRecord) => {
    const next = toggleConnectorActive(r.id);
    const name = getConnectorDefinition(r.definitionId)?.name ?? r.definitionId;
    toast({
      title: next ? "Connector activated" : "Connector paused",
      description: `${name} is now ${next ? "dispatching traffic" : "paused"}.`,
    });
  };

  const onToggleLogging = (r: ConnectorRecord) => {
    const next = toggleConnectorEventLogging(r.id);
    const name = getConnectorDefinition(r.definitionId)?.name ?? r.definitionId;
    toast({
      title: next ? "Event logging enabled" : "Event logging disabled",
      description: `${name} will ${next ? "record" : "stop recording"} connector events.`,
    });
  };

  const onTest = async (r: ConnectorRecord) => {
    const name = getConnectorDefinition(r.definitionId)?.name ?? r.definitionId;
    setTestingId(r.id);
    const result = await testConnector(r.id);
    setTestingId(null);
    if (result.ok) {
      toast({
        title: "Dry-run passed",
        description: `${name} responded in ${result.latencyMs} ms${
          result.accountLabel ? ` — ${result.accountLabel}` : ""
        }.`,
      });
    } else {
      toast({
        title: "Dry-run failed",
        description: result.message,
        variant: "destructive",
      });
    }
  };

  const onDisconnect = () => {
    if (!disconnectTarget) return;
    const name =
      getConnectorDefinition(disconnectTarget.definitionId)?.name ??
      disconnectTarget.definitionId;
    disconnectConnector(disconnectTarget.id);
    setDisconnectTarget(null);
    setConfirmText("");
    toast({
      title: "Connector disconnected",
      description: `${name} credentials were purged and sync stopped.`,
    });
  };

  const onExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "name", header: "Connector", value: (r) => getConnectorDefinition(r.definitionId)?.name ?? r.definitionId },
        { key: "category", header: "Category", value: (r) => getConnectorDefinition(r.definitionId)?.category ?? "Custom" },
        { key: "ownership", header: "Ownership", value: (r) => r.ownershipMode ?? "tenant_byok" },
        { key: "environment", header: "Environment", value: (r) => r.environment ?? "live" },
        { key: "auth", header: "Auth", value: (r) => AUTH_KIND_LABEL[getConnectorDefinition(r.definitionId)?.authKind ?? "api_key"] },
        { key: "status", header: "Status", value: (r) => CONNECTOR_STATUS_LABEL[r.status] },
        { key: "active", header: "Active", value: (r) => (r.active ? "yes" : "no") },
        { key: "lastSync", header: "Last Sync", value: (r) => (r.lastSync ? absoluteTime(r.lastSync) : "Never") },
        { key: "events", header: "Events 24h", value: (r) => r.events24h },
      ],
      "byok-integrations.csv",
    );
    toast({
      title: "Export ready",
      description: `${filtered.length} connector${filtered.length === 1 ? "" : "s"} exported to CSV (zero raw secrets included).`,
    });
  };

  const onImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const entries: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { connectors?: unknown[] })?.connectors)
          ? (parsed as { connectors: unknown[] }).connectors
          : [];
      if (entries.length === 0) {
        toast({
          title: "Nothing to import",
          description: "Expected an array of { definitionId, config } entries.",
          variant: "destructive",
        });
        return;
      }
      let imported = 0;
      const skipped: string[] = [];
      for (const entry of entries) {
        const e = entry as {
          definitionId?: string;
          name?: string;
          config?: Record<string, string>;
        };
        const def =
          (e.definitionId ? getConnectorDefinition(e.definitionId) : undefined) ??
          CONNECTOR_DEFINITIONS.find(
            (d) => d.name.toLowerCase() === (e.name ?? "").toLowerCase(),
          );
        if (!def) {
          skipped.push(`${e.definitionId ?? e.name ?? "unknown"} (not in catalog)`);
          continue;
        }
        const missing = def.fields
          .filter((f) => f.required && f.type !== "boolean" && !(e.config ?? {})[f.key])
          .map((f) => f.key);
        if (missing.length > 0) {
          skipped.push(`${def.name} (missing: ${missing.join(", ")})`);
          continue;
        }
        addConnector(def.id, e.config ?? {});
        imported += 1;
      }
      if (imported > 0) {
        toast({
          title: `Imported ${imported} connector${imported === 1 ? "" : "s"}`,
          description:
            skipped.length > 0
              ? `Skipped ${skipped.length}: ${skipped.join("; ")}`
              : "All entries passed schema validation.",
        });
      } else {
        toast({
          title: "Import failed",
          description: skipped.join("; ") || "No valid entries found.",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Import failed",
        description: "That file is not valid JSON.",
        variant: "destructive",
      });
    }
  };

  const applyPreset = (p: "all" | "attention" | "connected") => {
    setPreset(p);
    setStatus("all");
    setCategories([]);
    setSearchInput("");
    setQuery("");
  };

  const applyCustomFilters = (patch: Partial<HubState>) => {
    setPreset("custom");
    if (patch.status !== undefined) setStatus(patch.status);
    if (patch.categories !== undefined) setCategories(patch.categories);
    if (patch.search !== undefined) {
      setSearchInput(patch.search);
      setQuery(patch.search);
    }
    if (patch.viewMode !== undefined) setViewMode(patch.viewMode);
  };

  const onSaveView = () => {
    const name = viewName.trim();
    if (!name) return;
    saveView(
      name,
      serializeFilters({ search: searchInput, categories, status, viewMode, preset }),
    );
    setViewName("");
    setViewsOpen(false);
    toast({ title: "View saved", description: `“${name}” is now in your saved views.` });
  };

  const columns: Column<ConnectorRecord>[] = [
    {
      key: "connector",
      header: "Connector",
      cell: (r) => <ConnectorCell record={r} />,
      sortValue: (r) => getConnectorDefinition(r.definitionId)?.name ?? r.definitionId,
    },
    {
      key: "auth",
      header: "Auth",
      cell: (r) => {
        const def = getConnectorDefinition(r.definitionId);
        return (
          <StatusBadge tone="info">
            {AUTH_KIND_LABEL[def?.authKind ?? "api_key"]}
          </StatusBadge>
        );
      },
      sortValue: (r) => getConnectorDefinition(r.definitionId)?.authKind ?? "",
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge tone={connectorStatusTone(r.status)}>
          {CONNECTOR_STATUS_LABEL[r.status]}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
    {
      key: "active",
      header: "Active",
      width: "84px",
      cell: (r) => (
        <Switch
          checked={r.active}
          disabled={r.status === "disconnected"}
          onCheckedChange={() => onToggleActive(r)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Toggle active for ${getConnectorDefinition(r.definitionId)?.name ?? r.definitionId}`}
        />
      ),
      sortValue: (r) => (r.active ? 1 : 0),
    },
    {
      key: "eventLogging",
      header: "Event Logging",
      width: "116px",
      cell: (r) => (
        <Switch
          checked={r.eventLogging}
          onCheckedChange={() => onToggleLogging(r)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Toggle event logging for ${getConnectorDefinition(r.definitionId)?.name ?? r.definitionId}`}
        />
      ),
      sortValue: (r) => (r.eventLogging ? 1 : 0),
    },
    {
      key: "lastSync",
      header: "Last Sync",
      cell: (r) => (
        <span
          className="text-xs text-muted-foreground"
          title={absoluteTime(r.lastSync)}
        >
          {relativeTime(r.lastSync)}
        </span>
      ),
      sortValue: (r) => r.lastSync ?? "",
    },
    {
      key: "health",
      header: "Health",
      width: "80px",
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()} className="inline-flex">
          <HealthDot record={r} testing={testingId === r.id} />
        </span>
      ),
      sortValue: (r) => r.health,
    },
    {
      key: "actions",
      header: "",
      width: "52px",
      cell: (r) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <RowActions
            record={r}
            testing={testingId === r.id}
            onConfigure={() => setDrawerId(r.id)}
            onTest={() => void onTest(r)}
            onToggleLogging={() => onToggleLogging(r)}
            onDisconnect={() => {
              setDisconnectTarget(r);
              setConfirmText("");
            }}
          />
        </div>
      ),
    },
  ];

  const targetName = disconnectTarget
    ? getConnectorDefinition(disconnectTarget.definitionId)?.name ??
      disconnectTarget.definitionId
    : "";

  const headerActions = (
    <>
      <Button size="sm" onClick={() => openWizardFor()}>
        <Plus className="me-1 h-4 w-4" /> New BYOK Connection
      </Button>
      <Button size="sm" variant="outline" onClick={() => importInputRef.current?.click()}>
        <Upload className="me-1 h-4 w-4" /> Import JSON
      </Button>
      <Popover open={docsOpen} onOpenChange={setDocsOpen}>
        <PopoverTrigger asChild>
          <Button size="sm" variant="ghost">
            <BookOpen className="me-1 h-4 w-4" /> Architecture
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 text-sm">
          <p className="font-medium text-foreground">
            {INTEGRATION_CATEGORIES.length}-Category BYOK Integration Engine
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            All {CONNECTOR_DEFINITIONS.length} external providers across {OPERATIONAL_PILLARS.length} operational pillars are rendered from one declarative registry with 5 non-negotiable standards.
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-4 text-xs text-muted-foreground">
            <li>Write-only KMS secret masking to 4-char fingerprints.</li>
            <li>Mandatory live dry-run probe &amp; Sandbox/Live toggle.</li>
            <li>Signed inbound webhooks with 14-day DLQ replay.</li>
            <li>Payout rails enforce Step-Up 2FA; 500ms failover cascades.</li>
          </ul>
        </PopoverContent>
      </Popover>
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Import connector configuration JSON"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onImportFile(f);
          e.target.value = "";
        }}
      />
    </>
  );

  return (
    <Page>
      <PageHeader
        title="Integrations Hub & BYOK Marketplace"
        description={`Unified ${INTEGRATION_CATEGORIES.length}-category external catalog (${CONNECTOR_DEFINITIONS.length} providers across ${OPERATIONAL_PILLARS.length} pillars) — bring your own keys, manage failover cascades, and inspect signed webhooks.`}
        icon={Plug}
        actions={headerActions}
      />

      <PageAsyncBoundary
        loading={loading}
        error={error}
        hasData={loadedAt !== undefined}
        onRetry={retry}
        loadingLabel="Loading BYOK integrations catalog…"
      >
        <PageContent className="space-y-4">
          {/* Live Super Admin Circuit Breaker Alert */}
          {trippedProviders.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>Platform Circuit Breaker Active:</strong> Super Admin paused shared pooled keys for{" "}
                  {trippedProviders
                    .map((v) => getConnectorDefinition(v.providerId)?.name ?? v.providerId)
                    .join(", ")}
                  . Switch affected categories to Tenant BYOK or adjust your Failover Chain.
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 border-rose-500/40 text-xs"
                onClick={() => setActiveTab("failover")}
              >
                Review Failover Chains
              </Button>
            </div>
          ) : null}

          {/* KPI row — 4 MetricCards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="BYOK Catalog Coverage"
              value={`${CONNECTOR_DEFINITIONS.length} Providers`}
              deltaLabel={`${INTEGRATION_CATEGORIES.length} categories · ${OPERATIONAL_PILLARS.length} pillars`}
              icon={Sparkles}
              tone="positive"
            />
            <MetricCard
              label="Connected on Workspace"
              value={`${kpis.connected} of ${kpis.total}`}
              delta={kpis.connectedDelta}
              deltaLabel="vs prev 24h"
              icon={Check}
              tone="positive"
            />
            <MetricCard
              label="Active Dispatching"
              value={kpis.active}
              delta={kpis.activeDelta}
              deltaLabel={`Tier: ${tenantPlanTier.toUpperCase()}`}
              icon={Zap}
            />
            <MetricCard
              label="Events Logged 24h"
              value={kpis.events24h.toLocaleString("en-US")}
              delta={kpis.eventsDelta}
              deltaLabel={
                kpis.needsAttention > 0
                  ? `${kpis.needsAttention} need attention`
                  : "All healthy"
              }
              icon={Activity}
              tone={kpis.needsAttention > 0 ? "warning" : "default"}
            />
          </div>

          {error && loadedAt !== undefined ? (
            <ErrorAlert
              title="Couldn't refresh connectors"
              description={`${error.message} Showing the last loaded inventory.`}
              onRetry={retry}
            >
              <Badge variant="outline" className="ms-1">
                Data as of {new Date(loadedAt).toLocaleTimeString()}
              </Badge>
            </ErrorAlert>
          ) : null}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList className="flex flex-wrap h-auto justify-start">
              <TabsTrigger value="marketplace">
                BYOK Marketplace ({CONNECTOR_DEFINITIONS.length})
              </TabsTrigger>
              <TabsTrigger value="connectors">
                Configured Inventory ({records.length})
              </TabsTrigger>
              <TabsTrigger value="failover">
                Failover Chains ({failoverCategories.length})
              </TabsTrigger>
              <TabsTrigger value="control-plane">
                10-Domain Pool &amp; Bots
              </TabsTrigger>
              <TabsTrigger value="dlq-inspector">
                Live Webhook DLQ
              </TabsTrigger>
            </TabsList>

            {/* ───────── TAB 1: 28-CATEGORY BYOK MARKETPLACE (240 PROVIDERS) ───────── */}
            <TabsContent value="marketplace" className="mt-0 space-y-4">
              {/* 5 Non-Negotiable BYOK Standards Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3.5 py-2 text-[11px] text-muted-foreground">
                <span className="font-semibold text-foreground">
                  5 Non-Negotiable BYOK Standards:
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" /> Write-Only Secret Masking
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Zap className="h-3 w-3 text-emerald-600" /> Live Dry-Run Probe
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Sandbox / Live Toggle
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Activity className="h-3 w-3 text-emerald-600" /> Signed Webhooks + DLQ Replay
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3 w-3 text-emerald-600" /> Auto Failover Cascade
                  </span>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="flex flex-col gap-2.5 rounded-lg border bg-card p-3.5">
                <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={marketSearch}
                      onChange={(e) => setMarketSearch(e.target.value)}
                      placeholder={`Search ${CONNECTOR_DEFINITIONS.length} providers or tags (oneZero, OpenAI, Shopify, TradeZella, Safe, Statuspage)…`}
                      className="ps-8"
                      aria-label="Search BYOK marketplace"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      value={String(marketWave)}
                      onValueChange={(v) => {
                        if (!v) return;
                        setMarketWave(v === "all" ? "all" : (Number(v) as RolloutWave));
                      }}
                    >
                      <ToggleGroupItem value="all">All Waves</ToggleGroupItem>
                      <ToggleGroupItem value="1">Wave 1</ToggleGroupItem>
                      <ToggleGroupItem value="2">Wave 2</ToggleGroupItem>
                      <ToggleGroupItem value="3">Wave 3</ToggleGroupItem>
                    </ToggleGroup>
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      value={marketOwnership}
                      onValueChange={(v) => {
                        if (v) setMarketOwnership(v as OwnershipPolicy | "all");
                      }}
                    >
                      <ToggleGroupItem value="all">All Models</ToggleGroupItem>
                      <ToggleGroupItem value="pure_byok">Pure BYOK</ToggleGroupItem>
                      <ToggleGroupItem value="hybrid_pool_or_byok">Hybrid</ToggleGroupItem>
                      <ToggleGroupItem value="platform_brokered">Brokered</ToggleGroupItem>
                    </ToggleGroup>
                  </div>
                </div>

                {/* 7 Operational Pillars Filter Strip */}
                <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                  <span className="me-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Pillars
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMarketPillar("all");
                      setMarketCategory("all");
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      marketPillar === "all"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All {OPERATIONAL_PILLARS.length} Pillars ({CONNECTOR_DEFINITIONS.length})
                  </button>
                  {OPERATIONAL_PILLARS.map((pillar) => {
                    const count = CONNECTOR_DEFINITIONS.filter((d) =>
                      pillar.categories.includes(d.categoryId),
                    ).length;
                    const active = marketPillar === pillar.id;
                    return (
                      <button
                        key={pillar.id}
                        type="button"
                        onClick={() => {
                          setMarketPillar(pillar.id);
                          setMarketCategory("all");
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {pillar.shortLabel}{" "}
                        <span className="font-mono text-[10px] opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Canonical Category Filter Strip (scoped by active pillar) */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setMarketCategory("all")}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      marketCategory === "all"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {marketPillar === "all"
                      ? `All ${INTEGRATION_CATEGORIES.length} Categories`
                      : `All ${visibleMarketCategories.length} in Pillar`}
                  </button>
                  {visibleMarketCategories.map((cat) => {
                    const count = CONNECTOR_DEFINITIONS.filter(
                      (d) => d.categoryId === cat.id,
                    ).length;
                    const active = marketCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setMarketCategory(cat.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {cat.shortLabel}{" "}
                        <span className="font-mono text-[10px] opacity-70">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Provider Cards Grid */}
              {filteredMarketplace.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="No providers match these filters"
                  description="Try clearing your search keyword, operational pillar, rollout wave, or category filter."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setMarketSearch("");
                        setMarketPillar("all");
                        setMarketCategory("all");
                        setMarketWave("all");
                        setMarketOwnership("all");
                      }}
                    >
                      Reset marketplace filters
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {filteredMarketplace.map((def) => {
                    const access = resolveTenantCategoryAccess(
                      entitlementPolicy,
                      tenantId,
                      tenantPlanTier,
                      def.categoryId,
                    );
                    const configured = recordsByDefId.get(def.id);
                    const isTripped = Boolean(masterVault[def.id]?.circuitBreakerTripped);
                    const Icon = def.icon;

                    return (
                      <Card
                        key={def.id}
                        className={`flex flex-col justify-between transition-colors ${
                          isTripped
                            ? "border-rose-500/40"
                            : configured && configured.status === "connected"
                              ? "border-emerald-500/30"
                              : ""
                        }`}
                      >
                        <CardHeader className="pb-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="rounded-md border bg-muted/50 p-2 shrink-0">
                                <Icon className="h-4 w-4 text-foreground" />
                              </div>
                              <div className="min-w-0">
                                <CardTitle className="truncate text-sm">
                                  {def.name}
                                </CardTitle>
                                <CardDescription className="truncate text-[11px]">
                                  {def.category} · {AUTH_KIND_LABEL[def.authKind]}
                                </CardDescription>
                              </div>
                            </div>
                            {configured && configured.status !== "disconnected" ? (
                              <StatusBadge tone={connectorStatusTone(configured.status)}>
                                {CONNECTOR_STATUS_LABEL[configured.status]}
                              </StatusBadge>
                            ) : (
                              <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                                W{def.wave}
                              </Badge>
                            )}
                          </div>
                        </CardHeader>

                        <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0 text-xs">
                          <p className="line-clamp-2 text-muted-foreground">
                            {def.description}
                          </p>

                          <div className="space-y-2">
                            {/* Live Super Admin Entitlement Badge */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {access.accessMode === "disabled" ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  <Lock className="me-1 h-2.5 w-2.5" />
                                  Tier Locked
                                </Badge>
                              ) : access.canUseByok && access.canUsePool ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  <ShieldCheck className="me-1 h-2.5 w-2.5 text-emerald-600" />
                                  Pool + BYOK Ready
                                </Badge>
                              ) : access.canUseByok ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  <CheckCircle2 className="me-1 h-2.5 w-2.5 text-emerald-600" />
                                  BYOK Ready
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px]">
                                  Included via Platform Pool
                                </Badge>
                              )}

                              {def.supportsFailover ? (
                                <Badge variant="outline" className="text-[10px]">
                                  Failover
                                </Badge>
                              ) : null}
                              {def.requires2FaStepUp ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
                                >
                                  2FA Guard
                                </Badge>
                              ) : null}
                              {isTripped ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Pool Paused
                                </Badge>
                              ) : null}
                            </div>

                            <div className="flex items-center justify-between border-t pt-2.5">
                              <span className="text-[11px] text-muted-foreground">
                                {def.fields.length} config field{def.fields.length === 1 ? "" : "s"}
                              </span>
                              {configured && configured.status !== "disconnected" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => setDrawerId(configured.id)}
                                >
                                  Manage
                                </Button>
                              ) : access.accessMode === "disabled" ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2.5 text-xs text-primary"
                                  onClick={() => {
                                    recordAudit({
                                      action: "Requested BYOK tier upgrade",
                                      entity: "integration_connector",
                                      entityId: def.id,
                                      module: "integrations",
                                      summary: `Requested ${def.minByokPlanTier.toUpperCase()} unlock for ${def.name}.`,
                                    });
                                    toast({
                                      title: "Upgrade request sent",
                                      description: `Platform Super Admin notified for ${def.name}.`,
                                    });
                                  }}
                                >
                                  Upgrade for BYOK
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() => openWizardFor(def.id)}
                                >
                                  Configure BYOK
                                </Button>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* ───────── TAB 2: CONFIGURED INVENTORY ───────── */}
            <TabsContent value="connectors" className="mt-0 space-y-4">
              {records.length === 0 ? (
                <EmptyState
                  icon={Plug}
                  title="No integrations configured yet"
                  description={`Pick any provider from the ${INTEGRATION_CATEGORIES.length}-category BYOK Marketplace (${CONNECTOR_DEFINITIONS.length} providers) to start.`}
                  action={
                    <Button size="sm" onClick={() => openWizardFor()}>
                      <Plus className="me-1 h-4 w-4" /> Add your first connection
                    </Button>
                  }
                />
              ) : (
                <TooltipProvider>
                  {/* Saved views bar */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card px-3 py-2">
                    <span className="me-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Views
                    </span>
                    {(
                      [
                        ["all", "All"],
                        ["attention", "Needs Attention"],
                        ["connected", "Connected"],
                      ] as const
                    ).map(([p, label]) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => applyPreset(p)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                          preset === p
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {label}
                        {p === "attention" && kpis.needsAttention > 0 ? (
                          <span className="ms-1 opacity-80">({kpis.needsAttention})</span>
                        ) : null}
                      </button>
                    ))}
                    {preset === "custom" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        Custom filters
                        <button
                          type="button"
                          aria-label="Clear custom filters"
                          onClick={() => applyPreset("all")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ) : null}
                    {views.length > 0 ? (
                      <Separator orientation="vertical" className="mx-1 h-4" />
                    ) : null}
                    {views.map((v) => (
                      <span
                        key={v.id}
                        className="group inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 text-xs text-foreground"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const s = deserializeFilters(v.filters);
                            setSearchInput(s.search);
                            setQuery(s.search);
                            setCategories(s.categories);
                            setStatus(s.status);
                            setViewMode(s.viewMode);
                            setPreset(s.preset);
                          }}
                        >
                          {v.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete view ${v.name}`}
                          onClick={() => deleteView(v.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <div className="ms-auto">
                      <Popover open={viewsOpen} onOpenChange={setViewsOpen}>
                        <PopoverTrigger asChild>
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                            <Save className="me-1 h-3 w-3" /> Save view
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-64">
                          <p className="mb-2 text-sm font-medium">Save current view</p>
                          <div className="flex gap-2">
                            <Input
                              value={viewName}
                              onChange={(e) => setViewName(e.target.value)}
                              placeholder="View name"
                              className="h-8"
                              onKeyDown={(e) => {
                                if (e.key === "Enter") onSaveView();
                              }}
                            />
                            <Button
                              size="sm"
                              className="h-8"
                              onClick={onSaveView}
                              disabled={!viewName.trim()}
                            >
                              Save
                            </Button>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {/* Toolbar */}
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-56">
                        <Search className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={searchInput}
                          onChange={(e) => setSearchInput(e.target.value)}
                          placeholder="Search configured…"
                          className="ps-8"
                          aria-label="Search configured connectors"
                        />
                      </div>

                      {/* Canonical Category multiselect */}
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button size="sm" variant="outline" className="h-9">
                            Category
                            {categories.length > 0 ? (
                              <Badge variant="secondary" className="ms-1.5 px-1.5">
                                {categories.length}
                              </Badge>
                            ) : null}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="max-h-72 w-60 overflow-y-auto">
                          <div className="space-y-2">
                            {CONNECTOR_CATEGORIES.map((c) => (
                              <label
                                key={c}
                                className="flex cursor-pointer items-center gap-2 text-xs"
                              >
                                <Checkbox
                                  checked={categories.includes(c)}
                                  onCheckedChange={(checked) =>
                                    applyCustomFilters({
                                      categories: checked
                                        ? [...categories, c]
                                        : categories.filter((x) => x !== c),
                                    })
                                  }
                                />
                                {c}
                              </label>
                            ))}
                            <div className="flex justify-between border-t pt-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => applyCustomFilters({ categories: [] })}
                              >
                                Clear
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() =>
                                  applyCustomFilters({
                                    categories: [...CONNECTOR_CATEGORIES],
                                  })
                                }
                              >
                                Select all
                              </Button>
                            </div>
                          </div>
                        </PopoverContent>
                      </Popover>

                      {/* Status segmented control */}
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={status}
                        onValueChange={(v) => {
                          if (v) applyCustomFilters({ status: v as HubStatusFilter });
                        }}
                        aria-label="Filter by status"
                      >
                        <ToggleGroupItem value="all">All</ToggleGroupItem>
                        <ToggleGroupItem value="connected">Connected</ToggleGroupItem>
                        <ToggleGroupItem value="degraded">Degraded</ToggleGroupItem>
                        <ToggleGroupItem value="error">Error</ToggleGroupItem>
                        <ToggleGroupItem value="disconnected">Disconnected</ToggleGroupItem>
                      </ToggleGroup>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={viewMode}
                        onValueChange={(v) => {
                          if (v === "table" || v === "cards") {
                            applyCustomFilters({ viewMode: v });
                          }
                        }}
                        aria-label="Layout"
                      >
                        <ToggleGroupItem value="table">
                          <Table2 className="me-1 h-3.5 w-3.5" /> Table
                        </ToggleGroupItem>
                        <ToggleGroupItem value="cards">
                          <LayoutGrid className="me-1 h-3.5 w-3.5" /> Cards
                        </ToggleGroupItem>
                      </ToggleGroup>
                      <Button size="sm" variant="outline" onClick={onExport}>
                        <Download className="me-1 h-4 w-4" /> Export CSV
                      </Button>
                    </div>
                  </div>

                  {/* Desktop Table + Responsive Mobile Cards */}
                  {viewMode === "table" ? (
                    <>
                      <div className="hidden md:block">
                        <DataTable
                          columns={columns}
                          data={filtered}
                          rowKey={(r) => r.id}
                          onRowClick={(r) => setDrawerId(r.id)}
                          pageSize={10}
                          emptyTitle="No connectors match these filters"
                          emptyDescription="Adjust the search, category or status filter."
                        />
                      </div>
                      <div className="md:hidden">
                        <ConnectorCards
                          records={filtered}
                          testingId={testingId}
                          onToggleActive={onToggleActive}
                          onToggleLogging={onToggleLogging}
                          onTest={(r) => void onTest(r)}
                          onConfigure={(r) => setDrawerId(r.id)}
                          onDisconnect={(r) => {
                            setDisconnectTarget(r);
                            setConfirmText("");
                          }}
                        />
                      </div>
                    </>
                  ) : (
                    <ConnectorCards
                      records={filtered}
                      testingId={testingId}
                      onToggleActive={onToggleActive}
                      onToggleLogging={onToggleLogging}
                      onTest={(r) => void onTest(r)}
                      onConfigure={(r) => setDrawerId(r.id)}
                      onDisconnect={(r) => {
                        setDisconnectTarget(r);
                        setConfirmText("");
                      }}
                    />
                  )}
                </TooltipProvider>
              )}
            </TabsContent>

            {/* ───────── TAB 3: FAILOVER CHAIN MANAGER ───────── */}
            <TabsContent value="failover" className="mt-0 space-y-4">
              <div className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <Layers className="h-4 w-4 text-primary" />
                      Multi-Provider Failover Cascade Manager
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Order Primary (1) → Secondary (2) → Tertiary (3) fallback providers per mission-critical category. Changes sync live and are logged to the immutable audit trail.
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    500ms Auto-Cascade
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {failoverCategories.map((cat) => {
                  const chain = failoverChains[cat.id] ?? [];
                  return (
                    <Card key={cat.id}>
                      <CardHeader className="pb-2.5">
                        <CardTitle className="text-sm">{cat.label}</CardTitle>
                        <CardDescription className="text-xs">
                          {cat.specialFeatureNote ?? cat.description}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {chain.length === 0 ? (
                          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                            No failover providers configured yet.
                          </p>
                        ) : (
                          <ol className="space-y-1.5">
                            {chain.map((pid, idx) => {
                              const def = getConnectorDefinition(pid);
                              const tripped = Boolean(masterVault[pid]?.circuitBreakerTripped);
                              return (
                                <li
                                  key={pid}
                                  className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${
                                    tripped ? "border-rose-500/40 bg-rose-500/5" : "bg-muted/20"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-background border font-mono text-[10px] font-semibold">
                                      {idx + 1}
                                    </span>
                                    <span className="truncate font-medium text-foreground">
                                      {def?.name ?? pid}
                                    </span>
                                    <Badge
                                      variant={idx === 0 ? "default" : "outline"}
                                      className="text-[10px]"
                                    >
                                      {idx === 0 ? "Primary" : `Fallback #${idx}`}
                                    </Badge>
                                    {tripped ? (
                                      <Badge variant="destructive" className="text-[9px]">
                                        Breaker Tripped
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0"
                                      disabled={idx === 0}
                                      onClick={() => moveFailoverItem(cat.id, pid, "up")}
                                      aria-label={`Move ${def?.name ?? pid} up`}
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0"
                                      disabled={idx === chain.length - 1}
                                      onClick={() => moveFailoverItem(cat.id, pid, "down")}
                                      aria-label={`Move ${def?.name ?? pid} down`}
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}

                        {cat.id === "payment_gateways_apms" ? (
                          <div className="space-y-1.5 border-t pt-2.5">
                            <p className="text-[11px] font-semibold text-foreground">
                              Smart Geo-Routing Tags
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                "BR → dLocal",
                                "IN → Razorpay",
                                "NG/ZA → Paystack",
                                "Global Cards → NMI → Stripe",
                              ].map((tag) => {
                                const active = paymentGeoRoutes.includes(tag);
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() => togglePaymentGeoRoute(tag)}
                                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                      active
                                        ? "border-primary bg-primary/10 text-primary"
                                        : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    {tag}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}

                        {cat.id === "kyc_kyb_aml" ? (
                          <div className="space-y-2 border-t pt-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <p className="text-[11px] font-semibold text-foreground">
                                Geo-Waterfall &amp; Auto-Reject Sanctioned Countries
                              </p>
                              <Badge variant="outline" className="text-[9px]">
                                Primary: Sumsub → LatAm: Veriff / Persona
                              </Badge>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {["KP", "IR", "SY", "CU", "RU", "BY"].map((code) => {
                                const blocked = kycSanctionedCountries.includes(code);
                                return (
                                  <button
                                    key={code}
                                    type="button"
                                    onClick={() => toggleSanctionedCountry(code)}
                                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                                      blocked
                                        ? "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                                        : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    {code} {blocked ? "✕" : ""}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}

                        {cat.id === "ai_support_voice" ? (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-2.5 text-[11px]">
                            <span className="font-semibold text-foreground">
                              LLM Guardrail &amp; Token Budget
                            </span>
                            <div className="flex flex-wrap gap-1">
                              <Badge variant="outline" className="text-[10px]">
                                Rule-Grounded RAG
                              </Badge>
                              <Badge variant="secondary" className="font-mono text-[10px]">
                                Auto-Escalate &lt; 0.82 conf.
                              </Badge>
                            </div>
                          </div>
                        ) : null}

                        {cat.id === "cloud_storage_media" ? (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-2.5 text-[11px]">
                            <span className="font-semibold text-foreground">
                              WORM Compliance Archival Policy
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              7-Yr KYC + Contracts + Video Interviews
                            </Badge>
                          </div>
                        ) : null}

                        {cat.id === "telephony_video_interviews" ? (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-2.5 text-[11px]">
                            <span className="font-semibold text-foreground">
                              Mandatory Payout Interview Trigger
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              Payouts ≥ $10,000 · Auto-Record to Vault
                            </Badge>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            {/* ───────── TAB 4: 10-DOMAIN CONTROL PLANE & BOTS ───────── */}
            <TabsContent value="control-plane" className="mt-0">
              <ExternalIntegrationsSuite
                onConfigureProvider={(canonicalId) => {
                  const def = getConnectorDefinition(canonicalId);
                  if (!def) {
                    openWizardFor(canonicalId, true);
                    return;
                  }
                  const existing = getConnectors().find((r) => r.definitionId === def.id);
                  if (existing && existing.status !== "disconnected") {
                    setDrawerId(existing.id);
                  } else {
                    openWizardFor(def.id, true);
                  }
                }}
              />
            </TabsContent>

            {/* ───────── TAB 5: LIVE WEBHOOK DLQ ───────── */}
            <TabsContent value="dlq-inspector" className="mt-0">
              <WebhookDlqInspector />
            </TabsContent>
          </Tabs>
        </PageContent>
      </PageAsyncBoundary>

      {/* Disconnect — typed confirmation */}
      <AlertDialog
        open={disconnectTarget !== null}
        onOpenChange={(o) => {
          if (!o) {
            setDisconnectTarget(null);
            setConfirmText("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {targetName}?</AlertDialogTitle>
            <AlertDialogDescription>
              This purges stored credentials and stops all event sync. Type{" "}
              <span className="font-medium text-foreground">{targetName}</span> to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={targetName}
            aria-label={`Type ${targetName} to confirm`}
            className="font-mono"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirmText !== targetName}
              className="bg-rose-600 hover:bg-rose-700 disabled:bg-muted disabled:text-muted-foreground"
              onClick={onDisconnect}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 4-Tab Configuration Drawer + 5-Step BYOK Onboarding Wizard */}
      <ConnectorDrawer
        recordId={drawerId}
        onClose={() => setDrawerId(null)}
        onOpenDlqTab={() => setActiveTab("dlq-inspector")}
      />
      <AddConnectorWizard
        open={wizardOpen}
        onOpenChange={setWizard}
        initialProviderId={wizardProviderId}
        autoAdvanceToCredentials={wizardAutoAdvance}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Row actions dropdown                                                */
/* ------------------------------------------------------------------ */

function RowActions({
  record,
  testing,
  onConfigure,
  onTest,
  onToggleLogging,
  onDisconnect,
}: {
  record: ConnectorRecord;
  testing: boolean;
  onConfigure: () => void;
  onTest: () => void;
  onToggleLogging: () => void;
  onDisconnect: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0"
          aria-label={`Actions for ${getConnectorDefinition(record.definitionId)?.name ?? record.definitionId}`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onConfigure}>Configure</DropdownMenuItem>
        <DropdownMenuItem onClick={onTest} disabled={testing}>
          <Zap className="me-2 h-3.5 w-3.5" /> Test Connection
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onToggleLogging}>
          {record.eventLogging ? "Pause Event Logging" : "Resume Event Logging"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onDisconnect}
          className="text-rose-600 focus:text-rose-600"
        >
          Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Cards layout (also used on mobile < md)                             */
/* ------------------------------------------------------------------ */

function ConnectorCards({
  records,
  testingId,
  onToggleActive,
  onToggleLogging,
  onTest,
  onConfigure,
  onDisconnect,
}: {
  records: ConnectorRecord[];
  testingId: string | null;
  onToggleActive: (r: ConnectorRecord) => void;
  onToggleLogging: (r: ConnectorRecord) => void;
  onTest: (r: ConnectorRecord) => void;
  onConfigure: (r: ConnectorRecord) => void;
  onDisconnect: (r: ConnectorRecord) => void;
}) {
  if (records.length === 0) {
    return (
      <EmptyState
        title="No connectors match these filters"
        description="Adjust the search, category or status filter."
        action={null}
      />
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {records.map((r) => {
        const def = getConnectorDefinition(r.definitionId);
        const Icon = def?.icon ?? Plug;
        return (
          <div
            key={r.id}
            className="flex flex-col gap-3 rounded-lg border bg-card p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="rounded-md bg-muted/60 p-2 shrink-0">
                  <Icon className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {def?.name ?? r.definitionId}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {def?.category ?? "Custom"} ·{" "}
                    {AUTH_KIND_LABEL[def?.authKind ?? "api_key"]}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <HealthDot record={r} testing={testingId === r.id} />
                <StatusBadge tone={connectorStatusTone(r.status)}>
                  {CONNECTOR_STATUS_LABEL[r.status]}
                </StatusBadge>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
              <span title={absoluteTime(r.lastSync)}>
                Synced {relativeTime(r.lastSync)}
              </span>
              <span className="font-mono tabular-nums">
                {r.events24h.toLocaleString("en-US")} events / 24h
              </span>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                Active
                <Switch
                  checked={r.active}
                  disabled={r.status === "disconnected"}
                  onCheckedChange={() => onToggleActive(r)}
                  aria-label={`Toggle active for ${def?.name ?? r.definitionId}`}
                />
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                Event logging
                <Switch
                  checked={r.eventLogging}
                  onCheckedChange={() => onToggleLogging(r)}
                  aria-label={`Toggle event logging for ${def?.name ?? r.definitionId}`}
                />
              </label>
            </div>

            <div className="flex items-center justify-between border-t pt-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => onTest(r)}
              >
                <Zap className="me-1 h-3 w-3" /> Test
              </Button>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => onConfigure(r)}
                >
                  Configure
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                  onClick={() => onDisconnect(r)}
                >
                  Disconnect
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
