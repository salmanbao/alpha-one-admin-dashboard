"use client";

/**
 * Headless Frontend & Provider-Governed CRM API Governance Console.
 *
 * Allows Platform Super Admins to control which prop firms run White-Label
 * vs. Hybrid Headless (custom Trader Frontend) vs. Full Headless + CRM API,
 * enforce default-deny on provider-hosted CRM endpoints, require signed
 * API Terms & Conditions + CRM Addendum, configure zero-trust security rules
 * (mTLS, HMAC-SHA256, Idempotency, CIDR allowlists, CORS origin pinning,
 * PII redaction), approve Prop Firm access requests, and dry-run requests
 * through the Live Gateway Policy Simulator.
 */

import { useMemo, useState } from "react";
import {
  API_TERMS_CLAUSES,
  CURRENT_API_TOS_VERSION,
  CURRENT_CRM_ADDENDUM_VERSION,
  computeSecurityPostureScore,
  evaluateApiGatewayRequest,
  isValidCorsOrigin,
  isValidIpv4Cidr,
  resolveEffectiveEndpointAccess,
  type ApiEndpointSpec,
  type ApiSurfaceCategory,
  type EndpointAccessLevel,
  type EndpointAccessRequest,
  type FrontendDeliveryMode,
  type PiiMaskingMode,
  type TenantHeadlessApiProfile,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  changeTenantDeliveryModeAudited,
  decideEndpointRequestAudited,
  saveTenantSecurityPolicyAudited,
  saveTenantTermsStatusAudited,
  setTenantEndpointGrantAudited,
  updateCatalogEndpointDefaultAudited,
  useHeadlessApiGovernance,
} from "@/lib/platform/headless-api-store";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Code2,
  Download,
  FileCheck2,
  Gauge,
  Globe,
  KeyRound,
  Lock,
  Network,
  Play,
  Plus,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";

const SURFACE_LABELS: Record<ApiSurfaceCategory, string> = {
  trader_frontend: "Trader Frontend (Headless)",
  storefront_checkout: "Storefront & Checkout",
  risk_telemetry: "Risk & Market Telemetry",
  webhooks_events: "Webhooks & Events",
  crm_backoffice: "CRM Back-Office (Restricted)",
};

const DELIVERY_MODE_META: Record<
  FrontendDeliveryMode,
  { label: string; tone: "muted" | "info" | "warning" }
> = {
  white_label_hosted: { label: "White-Label Hosted", tone: "muted" },
  hybrid_headless_trader: { label: "Hybrid Headless Frontend", tone: "info" },
  full_headless_with_crm: { label: "Full Headless + CRM API", tone: "warning" },
};

const ACCESS_META: Record<
  EndpointAccessLevel,
  { label: string; tone: "danger" | "warning" | "info" | "success" }
> = {
  blocked: { label: "Blocked", tone: "danger" },
  sandbox_only: { label: "Sandbox Only", tone: "warning" },
  read_only: { label: "Read-Only", tone: "info" },
  production_allowed: { label: "Production", tone: "success" },
};

const TERMS_TONE: Record<string, "success" | "warning" | "danger" | "muted"> = {
  signed_active: "success",
  pending_verification: "warning",
  suspended_violation: "danger",
  expired: "danger",
  not_signed: "muted",
};

type PendingSensitiveAction =
  | {
      kind: "unlock_crm_endpoint";
      tenant: TenantHeadlessApiProfile;
      endpoint: ApiEndpointSpec;
      access: EndpointAccessLevel;
      customRpmCap?: number;
      requireDualApprovalHeader?: boolean;
    }
  | {
      kind: "approve_crm_request";
      request: EndpointAccessRequest;
      decision: "approved_production";
    }
  | {
      kind: "suspend_tos_breach";
      tenant: TenantHeadlessApiProfile;
    }
  | {
      kind: "unmask_pii_dpa";
      tenant: TenantHeadlessApiProfile;
    }
  | null;

function formatCompactCalls(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function HeadlessApiGovernancePage() {
  const { user, navigate } = usePlatform();
  const actorName = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const canManage =
    (can("platform.developer.manage", user) || can("platform.infra.manage", user)) &&
    roleProfile.accessLevel !== "Read-only review";

  const state = useHeadlessApiGovernance();
  const [activeTab, setActiveTab] = useState("matrix");

  // Tenant Entitlements Drawer state
  const [inspectTenantId, setInspectTenantId] = useState<string | null>(null);
  const [drawerSurfaceFilter, setDrawerSurfaceFilter] = useState<"all" | ApiSurfaceCategory>("all");
  const [domainInput, setDomainInput] = useState("");

  // Catalog filter
  const [catalogSurface, setCatalogSurface] = useState<"all" | ApiSurfaceCategory>("all");

  // Security Policy tab state
  const [secTenantId, setSecTenantId] = useState<string>(
    state.tenants[0]?.tenantId ?? "tenant-alpha",
  );
  const [newCidr, setNewCidr] = useState("");
  const [newOrigin, setNewOrigin] = useState("");
  const [certDraft, setCertDraft] = useState("");

  // Live Gateway Policy Simulator state
  const [simTenantId, setSimTenantId] = useState<string>(
    state.tenants[0]?.tenantId ?? "tenant-alpha",
  );
  const [simEndpointId, setSimEndpointId] = useState<string>("ep-crm-provision");
  const [simEnv, setSimEnv] = useState<"sandbox" | "production">("production");
  const [simIp, setSimIp] = useState("185.214.12.44");
  const [simOrigin, setSimOrigin] = useState("https://portal.alphacapital.io");
  const [simBearer, setSimBearer] = useState(true);
  const [simMtls, setSimMtls] = useState(false);
  const [simHmac, setSimHmac] = useState(true);
  const [simSkew, setSimSkew] = useState("8");
  const [simIdempotency, setSimIdempotency] = useState(true);
  const [simDualApproval, setSimDualApproval] = useState(false);
  const [simRpm, setSimRpm] = useState("45");
  const [simPayoutUsd, setSimPayoutUsd] = useState("12000");

  // Two-operator Maker-Checker dialog state
  const [pendingAction, setPendingAction] = useState<PendingSensitiveAction>(null);

  const inspectedTenant = useMemo(
    () => state.tenants.find((t) => t.tenantId === inspectTenantId) ?? null,
    [state.tenants, inspectTenantId],
  );

  const secTenant = useMemo(
    () => state.tenants.find((t) => t.tenantId === secTenantId) ?? state.tenants[0],
    [state.tenants, secTenantId],
  );

  const simTenant = useMemo(
    () => state.tenants.find((t) => t.tenantId === simTenantId) ?? state.tenants[0],
    [state.tenants, simTenantId],
  );

  const simEndpoint = useMemo(
    () => state.catalog.find((e) => e.id === simEndpointId) ?? state.catalog[0],
    [state.catalog, simEndpointId],
  );

  const crmEndpoints = useMemo(
    () => state.catalog.filter((e) => e.surface === "crm_backoffice"),
    [state.catalog],
  );

  const kpis = useMemo(() => {
    const headlessCount = state.tenants.filter(
      (t) => t.deliveryMode !== "white_label_hosted",
    ).length;
    const crmUnlockedFirms = state.tenants.filter(
      (t) => t.deliveryMode === "full_headless_with_crm" && t.terms.crmAddendumSigned,
    ).length;
    const pendingRequests = state.requests.filter((r) => r.status === "pending").length;
    const signedTermsCount = state.tenants.filter(
      (t) => t.terms.status === "signed_active",
    ).length;
    const avgScore =
      state.tenants.length > 0
        ? Math.round(
            state.tenants.reduce(
              (sum, t) => sum + computeSecurityPostureScore(t).score,
              0,
            ) / state.tenants.length,
          )
        : 0;
    const totalBlocked30d = state.tenants.reduce((sum, t) => sum + t.blockedCalls30d, 0);

    return {
      headlessCount,
      crmUnlockedFirms,
      pendingRequests,
      signedTermsCount,
      avgScore,
      totalBlocked30d,
    };
  }, [state]);

  const simulationResult = useMemo(() => {
    if (!simTenant || !simEndpoint) return null;
    return evaluateApiGatewayRequest(simTenant, simEndpoint, {
      environment: simEnv,
      sourceIp: simIp,
      origin: simOrigin,
      hasValidBearerToken: simBearer,
      hasMtlsCert: simMtls,
      hasValidHmacSignature: simHmac,
      hmacTimestampSkewSec: Number(simSkew) || 0,
      hasIdempotencyKey: simIdempotency,
      hasDualApprovalHeader: simDualApproval,
      currentRpmLoad: Number(simRpm) || 0,
      payoutAmountUsd: simEndpoint.isPayoutExecution ? Number(simPayoutUsd) || 0 : undefined,
    });
  }, [
    simTenant,
    simEndpoint,
    simEnv,
    simIp,
    simOrigin,
    simBearer,
    simMtls,
    simHmac,
    simSkew,
    simIdempotency,
    simDualApproval,
    simRpm,
    simPayoutUsd,
  ]);

  const countUnlockedCrm = (tenant: TenantHeadlessApiProfile): number =>
    crmEndpoints.filter((ep) => resolveEffectiveEndpointAccess(tenant, ep).access !== "blocked")
      .length;

  const openTenantDrawer = (tenant: TenantHeadlessApiProfile) => {
    setInspectTenantId(tenant.tenantId);
    setDomainInput(tenant.customFrontendDomain ?? "");
    setDrawerSurfaceFilter("all");
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "headless_api.exported",
      target: "headless-api-governance",
      severity: "info",
      detail: `Exported Headless & CRM API Governance matrix for ${state.tenants.length} tenants.`,
    });
    exportToCsv(
      state.tenants,
      [
        { key: "tenant", header: "Prop Firm", value: (t) => t.tenantName },
        { key: "mode", header: "Delivery Mode", value: (t) => t.deliveryMode },
        { key: "domain", header: "Custom Frontend Domain", value: (t) => t.customFrontendDomain ?? "Provider Hosted" },
        { key: "tos", header: "API T&C Status", value: (t) => t.terms.status },
        { key: "crmAddendum", header: "CRM Addendum Signed", value: (t) => (t.terms.crmAddendumSigned ? "Yes" : "No") },
        { key: "crmUnlocked", header: "CRM Endpoints Unlocked", value: (t) => `${countUnlockedCrm(t)} / ${crmEndpoints.length}` },
        { key: "posture", header: "Security Posture Score", value: (t) => computeSecurityPostureScore(t).score },
        { key: "pii", header: "PII Masking", value: (t) => t.security.piiMaskingMode },
        { key: "calls", header: "30d API Calls", value: (t) => t.monthlyApiCalls },
        { key: "blocked", header: "30d Blocked Calls", value: (t) => t.blockedCalls30d },
      ],
      `headless-crm-api-governance-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleGrantChange = (
    tenant: TenantHeadlessApiProfile,
    ep: ApiEndpointSpec,
    nextAccess: EndpointAccessLevel,
  ) => {
    if (!canManage) return;
    // Restricted CRM endpoint promotion to Production ALWAYS requires Two-Operator Maker-Checker!
    if (ep.surface === "crm_backoffice" && nextAccess === "production_allowed") {
      setPendingAction({
        kind: "unlock_crm_endpoint",
        tenant,
        endpoint: ep,
        access: nextAccess,
        requireDualApprovalHeader: ep.riskTier === "critical",
      });
      return;
    }
    setTenantEndpointGrantAudited(
      tenant.tenantId,
      ep.id,
      {
        access: nextAccess,
        note: `Updated via Tenant Entitlement Matrix by ${actorName}`,
      },
      actorName,
    );
    toast({
      title: "Endpoint policy updated",
      description: `${ep.path} set to ${ACCESS_META[nextAccess].label} for ${tenant.tenantName}.`,
    });
  };

  const handleAddCidr = () => {
    if (!canManage || !secTenant) return;
    const trimmed = newCidr.trim();
    if (!isValidIpv4Cidr(trimmed)) {
      toast({
        title: "Invalid IPv4 CIDR",
        description: 'Enter a valid CIDR such as "198.51.100.0/24" or "203.0.113.10/32".',
      });
      return;
    }
    if (secTenant.security.allowedIpCidrs.includes(trimmed)) {
      toast({ title: "Already allowlisted", description: `${trimmed} is already present.` });
      return;
    }
    saveTenantSecurityPolicyAudited(
      secTenant.tenantId,
      { allowedIpCidrs: [...secTenant.security.allowedIpCidrs, trimmed] },
      actorName,
    );
    setNewCidr("");
    toast({ title: "CIDR added", description: `Allowlisted ${trimmed} for ${secTenant.tenantName}.` });
  };

  const handleAddOrigin = () => {
    if (!canManage || !secTenant) return;
    const trimmed = newOrigin.trim();
    if (!isValidCorsOrigin(trimmed)) {
      toast({
        title: "Invalid CORS origin",
        description:
          'Must be an exact HTTPS origin without path or wildcard (e.g. "https://app.firm.com"). Wildcard "*" is forbidden.',
      });
      return;
    }
    if (secTenant.security.allowedCorsOrigins.includes(trimmed)) {
      toast({ title: "Already pinned", description: `${trimmed} is already pinned.` });
      return;
    }
    saveTenantSecurityPolicyAudited(
      secTenant.tenantId,
      { allowedCorsOrigins: [...secTenant.security.allowedCorsOrigins, trimmed] },
      actorName,
    );
    setNewOrigin("");
    toast({ title: "CORS origin pinned", description: `Pinned ${trimmed} for ${secTenant.tenantName}.` });
  };

  const tenantColumns: Column<TenantHeadlessApiProfile>[] = [
    {
      key: "tenant",
      header: "Prop Firm",
      sortValue: (t) => t.tenantName,
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{t.tenantName}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {t.customFrontendDomain ?? "Provider white-label domain"}
          </p>
        </div>
      ),
    },
    {
      key: "deliveryMode",
      header: "Frontend Delivery Mode",
      sortValue: (t) => t.deliveryMode,
      cell: (t) => {
        const meta = DELIVERY_MODE_META[t.deliveryMode];
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      },
    },
    {
      key: "terms",
      header: "API T&C & CRM Addendum",
      sortValue: (t) => t.terms.status,
      cell: (t) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone={TERMS_TONE[t.terms.status] ?? "muted"}>
            {t.terms.status.replace(/_/g, " ")}
          </StatusBadge>
          {t.terms.crmAddendumSigned ? (
            <Badge
              variant="outline"
              className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
            >
              CRM Addendum
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              CRM Hosted-Only
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "crmCount",
      header: "CRM Endpoints",
      sortValue: (t) => countUnlockedCrm(t),
      cell: (t) => {
        const unlocked = countUnlockedCrm(t);
        return (
          <span
            className={cn(
              "font-mono text-xs font-medium tabular-nums",
              unlocked > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
            )}
          >
            {unlocked} / {crmEndpoints.length} unlocked
          </span>
        );
      },
    },
    {
      key: "posture",
      header: "Security Posture",
      sortValue: (t) => computeSecurityPostureScore(t).score,
      cell: (t) => {
        const report = computeSecurityPostureScore(t);
        const tone =
          report.score >= 85 ? "success" : report.score >= 65 ? "warning" : "danger";
        return (
          <div className="flex items-center gap-2">
            <StatusBadge tone={tone}>
              Grade {report.grade} · {report.score}
            </StatusBadge>
          </div>
        );
      },
    },
    {
      key: "traffic",
      header: "30d Calls / Blocked",
      sortValue: (t) => t.monthlyApiCalls,
      cell: (t) => (
        <div className="text-xs tabular-nums">
          <span className="font-medium text-foreground">{formatCompactCalls(t.monthlyApiCalls)}</span>
          <span className="mx-1 text-muted-foreground">/</span>
          <span className="text-rose-700 dark:text-rose-400">
            {formatCompactCalls(t.blockedCalls30d)} denied
          </span>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Governance",
      cell: (t) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => openTenantDrawer(t)}
          >
            <SlidersHorizontal className="h-3 w-3" />
            {canManage ? "Manage Endpoints" : "Inspect"}
          </Button>
          {canManage && t.terms.status !== "suspended_violation" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-rose-700 hover:bg-rose-500/10 hover:text-rose-800 dark:text-rose-400"
              aria-label={`Suspend API for ${t.tenantName}`}
              onClick={() => setPendingAction({ kind: "suspend_tos_breach", tenant: t })}
            >
              <Ban className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const filteredCatalog = useMemo(
    () =>
      state.catalog.filter(
        (ep) => catalogSurface === "all" || ep.surface === catalogSurface,
      ),
    [state.catalog, catalogSurface],
  );

  const catalogColumns: Column<ApiEndpointSpec>[] = [
    {
      key: "endpoint",
      header: "Endpoint",
      sortValue: (e) => e.path,
      cell: (e) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px]",
                e.method === "GET"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : e.method === "POST"
                    ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
              )}
            >
              {e.method}
            </Badge>
            <code className="truncate font-mono text-xs font-medium text-foreground">
              {e.path}
            </code>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{e.title}</p>
        </div>
      ),
    },
    {
      key: "surface",
      header: "API Surface",
      sortValue: (e) => e.surface,
      cell: (e) => (
        <Badge
          variant="outline"
          className={cn(
            "text-[10px]",
            e.surface === "crm_backoffice"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "border-border bg-muted/40 text-foreground",
          )}
        >
          {SURFACE_LABELS[e.surface]}
        </Badge>
      ),
    },
    {
      key: "defaultAccess",
      header: "Provider Default",
      sortValue: (e) => e.defaultAccess,
      cell: (e) => {
        const meta = ACCESS_META[e.defaultAccess];
        return (
          <div className="flex flex-col gap-0.5">
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            {e.providerHostedByDefault ? (
              <span className="text-[10px] text-muted-foreground">Hosted CRM Default</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "guards",
      header: "Mandatory Security Guards",
      cell: (e) => (
        <div className="flex flex-wrap gap-1">
          {e.requiresCrmAddendum ? (
            <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-800 dark:text-amber-300">
              CRM T&amp;C
            </Badge>
          ) : null}
          {e.requiresMtls ? (
            <Badge variant="outline" className="text-[10px]">
              mTLS
            </Badge>
          ) : null}
          {e.requiresHmac ? (
            <Badge variant="outline" className="text-[10px]">
              HMAC
            </Badge>
          ) : null}
          {e.requiresIdempotency ? (
            <Badge variant="outline" className="text-[10px]">
              Idempotency
            </Badge>
          ) : null}
          {e.requiresIpAllowlist ? (
            <Badge variant="outline" className="text-[10px]">
              CIDR
            </Badge>
          ) : null}
          {e.exposesPii ? (
            <Badge variant="outline" className="border-rose-500/30 text-[10px] text-rose-700 dark:text-rose-300">
              PII
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "rpm",
      header: "Default RPM",
      sortValue: (e) => e.defaultRpmCap,
      cell: (e) => <span className="font-mono text-xs tabular-nums">{e.defaultRpmCap}/m</span>,
    },
    {
      key: "toggle",
      header: "Strict mTLS",
      cell: (e) => (
        <Switch
          aria-label={`Toggle mTLS requirement for ${e.path}`}
          checked={e.requiresMtls}
          disabled={!canManage}
          onCheckedChange={(checked) => {
            updateCatalogEndpointDefaultAudited(e.id, { requiresMtls: checked }, actorName);
            toast({
              title: "Catalog guard updated",
              description: `mTLS ${checked ? "enabled" : "disabled"} on ${e.path}.`,
            });
          }}
        />
      ),
    },
  ];

  const activeSecPosture = useMemo(
    () => (secTenant ? computeSecurityPostureScore(secTenant) : null),
    [secTenant],
  );

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  kpis.pendingRequests > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    kpis.pendingRequests > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {kpis.pendingRequests > 0
                  ? `${kpis.pendingRequests} Headless / CRM API access request${kpis.pendingRequests === 1 ? "" : "s"} awaiting review`
                  : "All Headless & CRM API policies reconciled"}
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {CURRENT_API_TOS_VERSION} · {CURRENT_CRM_ADDENDUM_VERSION}
              </Badge>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only review
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Headless Frontend &amp; CRM API Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Control custom-frontend API entitlements versus provider white-label delivery,
                enforce default-deny on provider-hosted CRM endpoints, bind Terms &amp; Conditions
                addenda, and validate zero-trust security rules per prop firm.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => navigate("api-keys")}
            >
              <KeyRound className="h-3.5 w-3.5" /> API Keys
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => navigate("rate-limits")}
            >
              <Gauge className="h-3.5 w-3.5" /> Rate Limits
            </Button>
          </div>
        </header>

        {/* ══ Executive KPI Strip ══ */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Headless / API-First Firms</span>
                <Globe className="h-3.5 w-3.5 text-sky-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                {kpis.headlessCount}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  / {state.tenants.length}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Building custom Trader UIs over provider APIs
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>CRM API Unlocked Firms</span>
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                {kpis.crmUnlockedFirms}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Default-deny CRM routes unlocked via Addendum
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Pending Access Requests</span>
                <FileCheck2 className="h-3.5 w-3.5 text-amber-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                {kpis.pendingRequests}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Prop-firm submissions awaiting T&amp;C &amp; security sign-off
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Avg Security Posture</span>
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                {kpis.avgScore}
                <span className="text-xs font-normal text-muted-foreground"> / 100</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                mTLS, HMAC, CIDR, CORS &amp; anti-resell hygiene
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>30d Gateway Denials</span>
                <Ban className="h-3.5 w-3.5 text-rose-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                {formatCompactCalls(kpis.totalBlocked30d)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Blocked unentitled CRM / bad origin / replay calls
              </p>
            </CardContent>
          </Card>
        </section>

        {/* ══ Main Governance Tabs ══ */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="matrix" className="gap-1.5 text-xs">
              <Server className="h-3.5 w-3.5" /> Tenant API Matrix
            </TabsTrigger>
            <TabsTrigger value="catalog" className="gap-1.5 text-xs">
              <Code2 className="h-3.5 w-3.5" /> Master Endpoint Catalog ({state.catalog.length})
            </TabsTrigger>
            <TabsTrigger value="terms" className="gap-1.5 text-xs">
              <FileCheck2 className="h-3.5 w-3.5" /> Terms &amp; Access Requests
              {kpis.pendingRequests > 0 ? (
                <Badge variant="secondary" className="ms-1 h-4 px-1.5 text-[10px]">
                  {kpis.pendingRequests}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="security" className="gap-1.5 text-xs">
              <Shield className="h-3.5 w-3.5" /> Security Rules &amp; Perimeter
            </TabsTrigger>
            <TabsTrigger value="simulator" className="gap-1.5 text-xs">
              <Terminal className="h-3.5 w-3.5" /> Live Policy Simulator
            </TabsTrigger>
          </TabsList>

          {/* ── TAB 1: TENANT API MATRIX ── */}
          <TabsContent value="matrix" className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Prop Firm Delivery Modes &amp; CRM Endpoint Entitlements
                </CardTitle>
                <CardDescription>
                  Prop firms building custom frontends consume Headless Trader &amp; Storefront
                  endpoints. Provider-hosted CRM Back-Office endpoints stay locked by default
                  unless explicitly unlocked under a signed CRM Addendum and zero-trust security
                  perimeter.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={state.tenants}
                  columns={tenantColumns}
                  rowKey={(t) => t.tenantId}
                  searchPlaceholder="Filter prop firms, domains, or delivery modes..."
                  searchableText={(t) =>
                    `${t.tenantName} ${t.deliveryMode} ${t.customFrontendDomain ?? ""} ${t.terms.status}`
                  }
                  onRowClick={openTenantDrawer}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── TAB 2: MASTER ENDPOINT CATALOG ── */}
          <TabsContent value="catalog" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    Provider-Managed Endpoint Registry
                  </CardTitle>
                  <CardDescription>
                    All {state.catalog.length} platform endpoints — {crmEndpoints.length} restricted
                    CRM Back-Office endpoints are enforced as Provider-Hosted Default (Blocked).
                  </CardDescription>
                </div>
                <div className="w-full sm:w-64">
                  <Select
                    value={catalogSurface}
                    onValueChange={(v) => setCatalogSurface(v as "all" | ApiSurfaceCategory)}
                  >
                    <SelectTrigger aria-label="Filter API surface" className="h-8 text-xs">
                      <SelectValue placeholder="Filter surface" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All API Surfaces ({state.catalog.length})</SelectItem>
                      {(Object.keys(SURFACE_LABELS) as ApiSurfaceCategory[]).map((surface) => (
                        <SelectItem key={surface} value={surface}>
                          {SURFACE_LABELS[surface]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={filteredCatalog}
                  columns={catalogColumns}
                  rowKey={(e) => e.id}
                  searchPlaceholder="Search endpoint paths, methods, or descriptions..."
                  searchableText={(e) => `${e.method} ${e.path} ${e.title} ${e.description}`}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── TAB 3: TERMS & CONDITIONS & ACCESS REQUESTS ── */}
          <TabsContent value="terms" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <Card className="xl:col-span-7">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    Prop Firm Headless &amp; CRM Endpoint Access Requests
                  </CardTitle>
                  <CardDescription>
                    Incoming requests submitted by Prop Firm Admins. Approving Production CRM
                    endpoints requires Two-Operator Maker-Checker authorization and verified T&amp;C
                    acceptance.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {state.requests.map((req) => {
                    const includesCrm = req.requestedEndpointIds.some((id) =>
                      id.startsWith("ep-crm-"),
                    );
                    return (
                      <div
                        key={req.id}
                        className="rounded-lg border border-border/80 bg-card p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {req.id}
                              </span>
                              <span className="text-sm font-medium text-foreground">
                                {req.tenantName}
                              </span>
                              <StatusBadge
                                tone={DELIVERY_MODE_META[req.requestedDeliveryMode].tone}
                              >
                                {DELIVERY_MODE_META[req.requestedDeliveryMode].label}
                              </StatusBadge>
                              {includesCrm ? (
                                <Badge
                                  variant="outline"
                                  className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-700 dark:text-rose-300"
                                >
                                  Includes Restricted CRM APIs
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Signatory: <strong className="text-foreground">{req.signatoryName}</strong>{" "}
                              ({req.signatoryTitle}) · Origin:{" "}
                              <code className="font-mono text-[11px]">{req.requestedOrigin}</code>
                            </p>
                          </div>
                          <StatusBadge
                            tone={
                              req.status === "pending"
                                ? "warning"
                                : req.status === "rejected"
                                  ? "danger"
                                  : "success"
                            }
                          >
                            {req.status.replace(/_/g, " ")}
                          </StatusBadge>
                        </div>

                        <p className="rounded-md bg-muted/40 p-2.5 text-xs text-foreground">
                          {req.businessJustification}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Requested Endpoints:
                          </span>
                          {req.requestedEndpointIds.map((epId) => {
                            const ep = state.catalog.find((e) => e.id === epId);
                            return (
                              <Badge key={epId} variant="outline" className="font-mono text-[10px]">
                                {ep ? `${ep.method} ${ep.path}` : epId}
                              </Badge>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                          <span className="text-[11px] text-muted-foreground">
                            Accepted {req.acceptedClauseIds.length} / {API_TERMS_CLAUSES.length}{" "}
                            mandatory legal clauses · CIDRs:{" "}
                            <code className="font-mono">
                              {req.requestedCidrs.join(", ") || "None"}
                            </code>
                          </span>

                          {req.status === "pending" && canManage ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => {
                                  decideEndpointRequestAudited(
                                    req.id,
                                    "approved_sandbox",
                                    actorName,
                                    "Staged in Sandbox pending mTLS & load verification.",
                                  );
                                  toast({
                                    title: "Approved for Sandbox",
                                    description: `${req.tenantName} granted Sandbox access on requested endpoints.`,
                                  });
                                }}
                              >
                                Approve Sandbox
                              </Button>
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => {
                                  if (includesCrm) {
                                    setPendingAction({
                                      kind: "approve_crm_request",
                                      request: req,
                                      decision: "approved_production",
                                    });
                                  } else {
                                    decideEndpointRequestAudited(
                                      req.id,
                                      "approved_production",
                                      actorName,
                                      "Headless Trader Frontend endpoints approved to production.",
                                    );
                                    toast({
                                      title: "Approved to Production",
                                      description: `${req.tenantName} upgraded to ${DELIVERY_MODE_META[req.requestedDeliveryMode].label}.`,
                                    });
                                  }
                                }}
                              >
                                {includesCrm ? "Approve Prod (Maker-Checker)" : "Approve Production"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                                onClick={() => {
                                  decideEndpointRequestAudited(
                                    req.id,
                                    "rejected",
                                    actorName,
                                    "Rejected pending compliance & CIDR verification.",
                                  );
                                  toast({
                                    title: "Request rejected",
                                    description: `${req.id} marked as rejected.`,
                                  });
                                }}
                              >
                                Reject
                              </Button>
                            </div>
                          ) : req.decidedBy ? (
                            <span className="text-[11px] text-muted-foreground">
                              Decided by {req.decidedBy}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card className="xl:col-span-5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    Mandatory API Terms &amp; Conditions Clauses
                  </CardTitle>
                  <CardDescription>
                    Contractual framework enforced before any custom frontend or CRM endpoint
                    traffic is permitted.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {API_TERMS_CLAUSES.map((clause) => (
                    <div
                      key={clause.id}
                      className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">{clause.title}</p>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px]",
                            clause.appliesTo === "crm_only"
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                          )}
                        >
                          {clause.appliesTo === "crm_only" ? "CRM Addendum" : "All APIs"}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {clause.summary}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── TAB 4: SECURITY RULES & PERIMETER POLICIES ── */}
          <TabsContent value="security" className="space-y-4">
            {secTenant && activeSecPosture ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <Card className="xl:col-span-8">
                  <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">
                        Zero-Trust API Security Rules — {secTenant.tenantName}
                      </CardTitle>
                      <CardDescription>
                        Enforce cryptographic signing, mutual TLS, strict CIDR allowlists, CORS
                        origin pinning, and PII redaction.
                      </CardDescription>
                    </div>
                    <div className="w-full sm:w-56">
                      <Select
                        value={secTenant.tenantId}
                        onValueChange={(id) => {
                          setSecTenantId(id);
                          const found = state.tenants.find((t) => t.tenantId === id);
                          setCertDraft(found?.security.mtlsCertFingerprint ?? "");
                        }}
                      >
                        <SelectTrigger aria-label="Select tenant for security rules" className="h-8 text-xs">
                          <SelectValue placeholder="Select prop firm" />
                        </SelectTrigger>
                        <SelectContent>
                          {state.tenants.map((t) => (
                            <SelectItem key={t.tenantId} value={t.tenantId}>
                              {t.tenantName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {/* Cryptographic & Replay Controls */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                        <div className="pe-3">
                          <p className="text-xs font-medium text-foreground">
                            Require mTLS on CRM Endpoints
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Enforce client certificate fingerprint pinning
                          </p>
                        </div>
                        <Switch
                          aria-label="Require mTLS on CRM endpoints"
                          checked={secTenant.security.requireMtlsForCrm}
                          disabled={!canManage}
                          onCheckedChange={(checked) =>
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { requireMtlsForCrm: checked },
                              actorName,
                            )
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                        <div className="pe-3">
                          <p className="text-xs font-medium text-foreground">
                            Require HMAC-SHA256 Signing
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Sign write payloads with anti-replay timestamp
                          </p>
                        </div>
                        <Switch
                          aria-label="Require HMAC-SHA256 signing"
                          checked={secTenant.security.requireHmacSigning}
                          disabled={!canManage}
                          onCheckedChange={(checked) =>
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { requireHmacSigning: checked },
                              actorName,
                            )
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                        <div className="pe-3">
                          <p className="text-xs font-medium text-foreground">
                            Mandatory Idempotency-Key
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Prevent duplicate provisioning &amp; double payouts
                          </p>
                        </div>
                        <Switch
                          aria-label="Mandatory Idempotency-Key"
                          checked={secTenant.security.requireIdempotencyKey}
                          disabled={!canManage}
                          onCheckedChange={(checked) =>
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { requireIdempotencyKey: checked },
                              actorName,
                            )
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                        <div className="pe-3">
                          <p className="text-xs font-medium text-foreground">
                            Anti-Resell Watermark &amp; Circuit Breaker
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Auto-lock on 401/replay spike + tenant watermark
                          </p>
                        </div>
                        <Switch
                          aria-label="Auto circuit breaker"
                          checked={secTenant.security.autoCircuitBreakerEnabled}
                          disabled={!canManage}
                          onCheckedChange={(checked) =>
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { autoCircuitBreakerEnabled: checked },
                              actorName,
                            )
                          }
                        />
                      </div>
                    </div>

                    {/* Numeric Ceilings & PII Redaction */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs">PII Masking Policy</Label>
                        <Select
                          value={secTenant.security.piiMaskingMode}
                          disabled={!canManage}
                          onValueChange={(val) => {
                            const nextMode = val as PiiMaskingMode;
                            if (nextMode === "unmasked_dpa_approved") {
                              setPendingAction({
                                kind: "unmask_pii_dpa",
                                tenant: secTenant,
                              });
                              return;
                            }
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { piiMaskingMode: nextMode },
                              actorName,
                            );
                            toast({
                              title: "PII policy saved",
                              description: `Set PII redaction to ${nextMode} for ${secTenant.tenantName}.`,
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="strict_masked">Strict Masked (Default)</SelectItem>
                            <SelectItem value="partial_last4">Partial Last-4</SelectItem>
                            <SelectItem value="unmasked_dpa_approved">
                              Unmasked (GDPR DPA · Maker-Checker)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs">Single-Call CRM Payout Cap ($)</Label>
                        <Input
                          type="number"
                          className="h-8 font-mono text-xs"
                          disabled={!canManage}
                          value={secTenant.security.maxPayoutApiSingleCallUsd}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { maxPayoutApiSingleCallUsd: n },
                              actorName,
                            );
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs">HMAC Replay Window (sec)</Label>
                        <Input
                          type="number"
                          className="h-8 font-mono text-xs"
                          disabled={!canManage}
                          value={secTenant.security.hmacReplayWindowSec}
                          onChange={(e) => {
                            const n = Math.max(5, Math.min(300, Number(e.target.value) || 30));
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { hmacReplayWindowSec: n },
                              actorName,
                            );
                          }}
                        />
                      </div>
                    </div>

                    {/* mTLS Certificate Fingerprint */}
                    <div className="space-y-1.5">
                      <Label className="text-xs">Pinned mTLS Client Certificate Fingerprint</Label>
                      <div className="flex gap-2">
                        <Input
                          className="h-8 font-mono text-xs"
                          placeholder="SHA256:9F:3A:8B:..."
                          disabled={!canManage}
                          value={certDraft || secTenant.security.mtlsCertFingerprint || ""}
                          onChange={(e) => setCertDraft(e.target.value)}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={!canManage}
                          onClick={() => {
                            saveTenantSecurityPolicyAudited(
                              secTenant.tenantId,
                              { mtlsCertFingerprint: certDraft.trim() || null },
                              actorName,
                            );
                            toast({
                              title: "mTLS fingerprint saved",
                              description: `Updated certificate pin for ${secTenant.tenantName}.`,
                            });
                          }}
                        >
                          Pin Cert
                        </Button>
                      </div>
                    </div>

                    {/* IP CIDR Allowlist & CORS Origins */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-2 rounded-lg border border-border/70 p-3">
                        <Label className="text-xs font-semibold">
                          Server IP / CIDR Allowlist (CRM Mandatory)
                        </Label>
                        <div className="flex gap-1.5">
                          <Input
                            className="h-8 font-mono text-xs"
                            placeholder="198.51.100.0/24"
                            disabled={!canManage}
                            value={newCidr}
                            onChange={(e) => setNewCidr(e.target.value)}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 text-xs"
                            disabled={!canManage}
                            onClick={handleAddCidr}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {secTenant.security.allowedIpCidrs.length === 0 ? (
                            <span className="text-[11px] text-muted-foreground">
                              No CIDRs configured (CRM calls blocked).
                            </span>
                          ) : (
                            secTenant.security.allowedIpCidrs.map((cidr) => (
                              <Badge
                                key={cidr}
                                variant="secondary"
                                className="gap-1 font-mono text-[11px]"
                              >
                                {cidr}
                                {canManage ? (
                                  <button
                                    type="button"
                                    aria-label={`Remove CIDR ${cidr}`}
                                    className="text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      saveTenantSecurityPolicyAudited(
                                        secTenant.tenantId,
                                        {
                                          allowedIpCidrs:
                                            secTenant.security.allowedIpCidrs.filter(
                                              (c) => c !== cidr,
                                            ),
                                        },
                                        actorName,
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                ) : null}
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 rounded-lg border border-border/70 p-3">
                        <Label className="text-xs font-semibold">
                          Pinned HTTPS CORS Origins (No Wildcards)
                        </Label>
                        <div className="flex gap-1.5">
                          <Input
                            className="h-8 font-mono text-xs"
                            placeholder="https://app.firm.com"
                            disabled={!canManage}
                            value={newOrigin}
                            onChange={(e) => setNewOrigin(e.target.value)}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 text-xs"
                            disabled={!canManage}
                            onClick={handleAddOrigin}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {secTenant.security.allowedCorsOrigins.length === 0 ? (
                            <span className="text-[11px] text-muted-foreground">
                              No custom frontend origins pinned.
                            </span>
                          ) : (
                            secTenant.security.allowedCorsOrigins.map((orig) => (
                              <Badge
                                key={orig}
                                variant="secondary"
                                className="gap-1 font-mono text-[11px]"
                              >
                                {orig}
                                {canManage ? (
                                  <button
                                    type="button"
                                    aria-label={`Remove origin ${orig}`}
                                    className="text-muted-foreground hover:text-destructive"
                                    onClick={() =>
                                      saveTenantSecurityPolicyAudited(
                                        secTenant.tenantId,
                                        {
                                          allowedCorsOrigins:
                                            secTenant.security.allowedCorsOrigins.filter(
                                              (o) => o !== orig,
                                            ),
                                        },
                                        actorName,
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                ) : null}
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Security Posture Audit Panel */}
                <Card className="xl:col-span-4">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      Automated Security Posture Audit
                    </CardTitle>
                    <CardDescription>
                      Live compliance score for {secTenant.tenantName}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 p-4">
                      <div>
                        <p className="text-xs text-muted-foreground">Overall Grade</p>
                        <p className="font-mono text-3xl font-bold text-foreground">
                          {activeSecPosture.grade}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-xs text-muted-foreground">Posture Score</p>
                        <p className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                          {activeSecPosture.score} / 100
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeSecPosture.findings.length === 0 ? (
                        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Zero security or T&amp;C policy gaps detected.
                        </div>
                      ) : (
                        activeSecPosture.findings.map((f, idx) => (
                          <div
                            key={idx}
                            className={cn(
                              "flex items-start gap-2 rounded-lg border p-2.5 text-xs",
                              f.severity === "critical"
                                ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300"
                                : f.severity === "warning"
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                  : "border-border bg-muted/40 text-muted-foreground",
                            )}
                          >
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{f.message}</span>
                          </div>
                        ))
                      )}
                    </div>

                    {secTenant.terms.status === "suspended_violation" && canManage ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full text-xs"
                        onClick={() => {
                          saveTenantTermsStatusAudited(
                            secTenant.tenantId,
                            { status: "signed_active", violationReason: undefined },
                            actorName,
                          );
                          toast({
                            title: "Terms reinstated",
                            description: `Reinstated API Terms for ${secTenant.tenantName}.`,
                          });
                        }}
                      >
                        Reinstate Suspended API Terms
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </TabsContent>

          {/* ── TAB 5: LIVE GATEWAY POLICY SIMULATOR ── */}
          <TabsContent value="simulator" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <Card className="xl:col-span-6">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Play className="h-4 w-4 text-primary" /> Live Zero-Trust Gateway Request
                    Simulator
                  </CardTitle>
                  <CardDescription>
                    Dry-run any prop-firm API call against live Terms &amp; Conditions, delivery
                    mode, CRM default-deny, mTLS, HMAC, CIDR, CORS, and PII rules.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tenant (Prop Firm)</Label>
                      <Select value={simTenantId} onValueChange={setSimTenantId}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {state.tenants.map((t) => (
                            <SelectItem key={t.tenantId} value={t.tenantId}>
                              {t.tenantName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Target Environment</Label>
                      <Select
                        value={simEnv}
                        onValueChange={(v) => setSimEnv(v as "sandbox" | "production")}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="production">Production</SelectItem>
                          <SelectItem value="sandbox">Sandbox</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Endpoint</Label>
                    <Select value={simEndpointId} onValueChange={setSimEndpointId}>
                      <SelectTrigger className="h-8 font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {state.catalog.map((ep) => (
                          <SelectItem key={ep.id} value={ep.id} className="font-mono text-xs">
                            {ep.method} {ep.path} {ep.surface === "crm_backoffice" ? "(CRM)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Caller Source IP</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        value={simIp}
                        onChange={(e) => setSimIp(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Origin Header (Browser/Frontend)</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        value={simOrigin}
                        onChange={(e) => setSimOrigin(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">HMAC Skew (sec)</Label>
                      <Input
                        type="number"
                        className="h-8 font-mono text-xs"
                        value={simSkew}
                        onChange={(e) => setSimSkew(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Current RPM Load</Label>
                      <Input
                        type="number"
                        className="h-8 font-mono text-xs"
                        value={simRpm}
                        onChange={(e) => setSimRpm(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Payout Amount ($)</Label>
                      <Input
                        type="number"
                        className="h-8 font-mono text-xs"
                        value={simPayoutUsd}
                        onChange={(e) => setSimPayoutUsd(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <label className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-xs">
                      <span>Valid Bearer Token</span>
                      <Switch checked={simBearer} onCheckedChange={setSimBearer} />
                    </label>
                    <label className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-xs">
                      <span>mTLS Client Cert</span>
                      <Switch checked={simMtls} onCheckedChange={setSimMtls} />
                    </label>
                    <label className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-xs">
                      <span>Valid HMAC Signature</span>
                      <Switch checked={simHmac} onCheckedChange={setSimHmac} />
                    </label>
                    <label className="flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-xs">
                      <span>Idempotency-Key</span>
                      <Switch checked={simIdempotency} onCheckedChange={setSimIdempotency} />
                    </label>
                    <label className="col-span-2 flex items-center justify-between rounded-md border border-border/70 px-3 py-2 text-xs">
                      <span>X-PFaaS-CoSign-Token (Dual Approval Header)</span>
                      <Switch checked={simDualApproval} onCheckedChange={setSimDualApproval} />
                    </label>
                  </div>
                </CardContent>
              </Card>

              <Card className="xl:col-span-6">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Gateway Enforcement Verdict</CardTitle>
                  <CardDescription>
                    Real-time zero-trust evaluation trace for{" "}
                    <code className="font-mono text-xs">
                      {simEndpoint?.method} {simEndpoint?.path}
                    </code>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {simulationResult ? (
                    <>
                      <div
                        className={cn(
                          "flex items-center justify-between rounded-lg border p-4",
                          simulationResult.decision === "DENY"
                            ? "border-rose-500/40 bg-rose-500/10"
                            : "border-emerald-500/40 bg-emerald-500/10",
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          {simulationResult.decision === "DENY" ? (
                            <XCircle className="h-6 w-6 text-rose-600 dark:text-rose-400" />
                          ) : (
                            <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <div>
                            <p className="font-mono text-lg font-bold text-foreground">
                              {simulationResult.decision.replace(/_/g, " ")}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Effective access:{" "}
                              <strong>{simulationResult.effectiveAccess.replace(/_/g, " ")}</strong>{" "}
                              · Cap: {simulationResult.effectiveRpmCap} RPM
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className="font-mono text-sm font-semibold px-2.5 py-1"
                        >
                          HTTP {simulationResult.httpStatus}
                        </Badge>
                      </div>

                      {simulationResult.failedRules.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                            Failed Policy &amp; Security Rules ({simulationResult.failedRules.length})
                          </p>
                          {simulationResult.failedRules.map((rule) => (
                            <div
                              key={rule.code}
                              className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <Badge variant="destructive" className="font-mono text-[10px]">
                                  {rule.code}
                                </Badge>
                                <span className="uppercase text-[10px] text-muted-foreground">
                                  {rule.category}
                                </span>
                              </div>
                              <p className="mt-1 text-foreground">{rule.message}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {simulationResult.passedChecks.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Passed Checks ({simulationResult.passedChecks.length})
                          </p>
                          <ul className="space-y-1 text-xs text-muted-foreground">
                            {simulationResult.passedChecks.map((chk, i) => (
                              <li key={i} className="flex items-center gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                <span>{chk}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {simulationResult.appliedTransformations.length > 0 ? (
                        <div className="space-y-1.5 border-t border-border/60 pt-3">
                          <p className="text-xs font-semibold text-foreground">
                            Response Pipeline Transformations
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {simulationResult.appliedTransformations.map((t, i) => (
                              <Badge key={i} variant="secondary" className="text-[11px]">
                                {t}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ══ Tenant Endpoint Entitlements & Delivery Mode Sheet ══ */}
      <Sheet
        open={Boolean(inspectedTenant)}
        onOpenChange={(open) => {
          if (!open) setInspectTenantId(null);
        }}
      >
        <SheetContent className="sm:max-w-2xl">
          {inspectedTenant ? (
            <>
              <SheetHeader>
                <SheetTitle>{inspectedTenant.tenantName} — Endpoint Entitlements</SheetTitle>
                <SheetDescription>
                  Configure frontend delivery mode and per-endpoint access. Promoting any restricted
                  CRM Back-Office endpoint to Production triggers Two-Operator Maker-Checker review.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-5">
                {!canManage ? <DrawerReadOnlyNotice /> : null}

                {/* Delivery Mode & Custom Domain */}
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border/70 bg-muted/20 p-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Frontend Delivery Mode</Label>
                    <Select
                      value={inspectedTenant.deliveryMode}
                      disabled={!canManage}
                      onValueChange={(val) => {
                        const mode = val as FrontendDeliveryMode;
                        changeTenantDeliveryModeAudited(
                          inspectedTenant.tenantId,
                          mode,
                          actorName,
                          domainInput.trim() || null,
                        );
                        toast({
                          title: "Delivery mode updated",
                          description: `${inspectedTenant.tenantName} set to ${DELIVERY_MODE_META[mode].label}.`,
                        });
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="white_label_hosted">White-Label Hosted</SelectItem>
                        <SelectItem value="hybrid_headless_trader">
                          Hybrid Headless (Custom Trader Frontend)
                        </SelectItem>
                        <SelectItem value="full_headless_with_crm">
                          Full Headless + CRM API
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Custom Frontend Origin</Label>
                    <div className="flex gap-1.5">
                      <Input
                        className="h-8 font-mono text-xs"
                        placeholder="https://portal.firm.com"
                        disabled={!canManage}
                        value={domainInput}
                        onChange={(e) => setDomainInput(e.target.value)}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={!canManage}
                        onClick={() => {
                          if (domainInput.trim() && !isValidCorsOrigin(domainInput.trim())) {
                            toast({
                              title: "Invalid domain",
                              description: "Must be an exact HTTPS origin without path or wildcard.",
                            });
                            return;
                          }
                          changeTenantDeliveryModeAudited(
                            inspectedTenant.tenantId,
                            inspectedTenant.deliveryMode,
                            actorName,
                            domainInput.trim() || null,
                          );
                          toast({
                            title: "Custom origin saved",
                            description: `Updated custom domain for ${inspectedTenant.tenantName}.`,
                          });
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Legal Terms Gate quick status */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground">
                      Legal Contract Gate ({inspectedTenant.terms.tosVersion})
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      T&amp;C: {inspectedTenant.terms.status.replace(/_/g, " ")} · CRM Addendum:{" "}
                      {inspectedTenant.terms.crmAddendumSigned ? "Signed" : "Not signed"} · GDPR
                      DPA: {inspectedTenant.terms.dpaGdprSigned ? "Signed" : "Not signed"}
                    </p>
                  </div>
                  {canManage && !inspectedTenant.terms.crmAddendumSigned ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        saveTenantTermsStatusAudited(
                          inspectedTenant.tenantId,
                          {
                            status: "signed_active",
                            crmAddendumSigned: true,
                            crmAddendumVersion: CURRENT_CRM_ADDENDUM_VERSION,
                            dpaGdprSigned: true,
                            noSubResellAttested: true,
                          },
                          actorName,
                        );
                        toast({
                          title: "CRM Addendum recorded",
                          description: `Marked ${CURRENT_CRM_ADDENDUM_VERSION} & GDPR DPA signed for ${inspectedTenant.tenantName}.`,
                        });
                      }}
                    >
                      Verify CRM Addendum
                    </Button>
                  ) : null}
                </div>

                {/* Per-Endpoint Matrix */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      Per-Endpoint Access Overrides
                    </p>
                    <div className="w-52">
                      <Select
                        value={drawerSurfaceFilter}
                        onValueChange={(v) =>
                          setDrawerSurfaceFilter(v as "all" | ApiSurfaceCategory)
                        }
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Surfaces</SelectItem>
                          {(Object.keys(SURFACE_LABELS) as ApiSurfaceCategory[]).map((s) => (
                            <SelectItem key={s} value={s}>
                              {SURFACE_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {state.catalog
                      .filter(
                        (ep) =>
                          drawerSurfaceFilter === "all" || ep.surface === drawerSurfaceFilter,
                      )
                      .map((ep) => {
                        const effective = resolveEffectiveEndpointAccess(inspectedTenant, ep);
                        const grantValue =
                          inspectedTenant.endpointGrants[ep.id]?.access ?? effective.access;
                        return (
                          <div
                            key={ep.id}
                            className="flex flex-col gap-2 rounded-lg border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="outline" className="font-mono text-[10px]">
                                  {ep.method}
                                </Badge>
                                <code className="font-mono text-xs font-medium text-foreground">
                                  {ep.path}
                                </code>
                                {ep.surface === "crm_backoffice" ? (
                                  <Badge
                                    variant="outline"
                                    className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-700 dark:text-rose-300"
                                  >
                                    CRM Restricted
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                Effective:{" "}
                                <strong className="text-foreground">
                                  {ACCESS_META[effective.access].label}
                                </strong>{" "}
                                — {effective.reason}
                              </p>
                            </div>
                            <div className="w-40 shrink-0">
                              <Select
                                value={grantValue}
                                disabled={!canManage}
                                onValueChange={(v) =>
                                  handleGrantChange(inspectedTenant, ep, v as EndpointAccessLevel)
                                }
                              >
                                <SelectTrigger
                                  aria-label={`Access level for ${ep.path}`}
                                  className="h-7 text-xs"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="blocked">Blocked</SelectItem>
                                  <SelectItem value="sandbox_only">Sandbox Only</SelectItem>
                                  <SelectItem value="read_only">Read-Only</SelectItem>
                                  <SelectItem value="production_allowed">
                                    {ep.surface === "crm_backoffice"
                                      ? "Production (2-Op)"
                                      : "Production Allowed"}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </SheetBody>
              <SheetFooter>
                <Button variant="outline" size="sm" onClick={() => setInspectTenantId(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Two-Operator Maker-Checker Dialog ══ */}
      {pendingAction ? (
        <SensitiveActionDialog
          open={Boolean(pendingAction)}
          onOpenChange={(open) => {
            if (!open) setPendingAction(null);
          }}
          actionKey={
            pendingAction.kind === "unlock_crm_endpoint"
              ? "headless_api.unlock_crm_endpoint"
              : pendingAction.kind === "approve_crm_request"
                ? "headless_api.approve_crm_request"
                : pendingAction.kind === "suspend_tos_breach"
                  ? "headless_api.suspend_tos_breach"
                  : "headless_api.unmask_pii_dpa"
          }
          title={
            pendingAction.kind === "unlock_crm_endpoint"
              ? `Unlock Restricted CRM Endpoint (${pendingAction.endpoint.path})`
              : pendingAction.kind === "approve_crm_request"
                ? `Approve Production CRM API Request (${pendingAction.request.id})`
                : pendingAction.kind === "suspend_tos_breach"
                  ? `Suspend API Access for T&C Violation (${pendingAction.tenant.tenantName})`
                  : `Grant Unmasked PII Access Under GDPR DPA (${pendingAction.tenant.tenantName})`
          }
          consequence={
            pendingAction.kind === "unlock_crm_endpoint"
              ? `Granting production access to provider-hosted CRM endpoint ${pendingAction.endpoint.method} ${pendingAction.endpoint.path} for ${pendingAction.tenant.tenantName} requires two-operator Maker-Checker approval.`
              : pendingAction.kind === "approve_crm_request"
                ? `Approving ${pendingAction.request.id} unlocks ${pendingAction.request.requestedEndpointIds.length} endpoints (including restricted CRM APIs) for ${pendingAction.request.tenantName}.`
                : pendingAction.kind === "suspend_tos_breach"
                  ? `Immediately blocks all Headless & CRM API calls (HTTP 451) for ${pendingAction.tenant.tenantName} due to Terms & Conditions breach.`
                  : `Disables PII field masking for ${pendingAction.tenant.tenantName}. Requires verified GDPR/CCPA DPA and secondary operator sign-off.`
          }
          blastRadius={
            pendingAction.kind === "unlock_crm_endpoint"
              ? [
                  `Tenant: ${pendingAction.tenant.tenantName}`,
                  `Endpoint: ${pendingAction.endpoint.method} ${pendingAction.endpoint.path} (${pendingAction.endpoint.riskTier} risk)`,
                  "Requires mTLS cert pinning, HMAC-SHA256 signing, and IP CIDR allowlist.",
                ]
              : pendingAction.kind === "approve_crm_request"
                ? [
                    `Tenant: ${pendingAction.request.tenantName}`,
                    "Delivery mode upgraded to Full Headless + CRM API",
                    `Endpoints: ${pendingAction.request.requestedEndpointIds.join(", ")}`,
                  ]
                : pendingAction.kind === "suspend_tos_breach"
                  ? [
                      `Tenant: ${pendingAction.tenant.tenantName}`,
                      "All custom frontend & CRM API tokens immediately return HTTP 451",
                      "Syncs incident alert to Prop Firm Admin console",
                    ]
                  : [
                      `Tenant: ${pendingAction.tenant.tenantName}`,
                      "Raw email, phone, and KYC artifacts returned on authorized CRM reads",
                      "All PII reads logged to immutable audit trail",
                    ]
          }
          requireReason
          twoOperator
          tenantId={
            pendingAction.kind === "approve_crm_request"
              ? pendingAction.request.tenantId
              : pendingAction.tenant.tenantId
          }
          approvalPayload={
            pendingAction.kind === "unlock_crm_endpoint"
              ? {
                  tenantId: pendingAction.tenant.tenantId,
                  endpointId: pendingAction.endpoint.id,
                  access: pendingAction.access,
                  requireDualApprovalHeader: pendingAction.requireDualApprovalHeader,
                }
              : pendingAction.kind === "approve_crm_request"
                ? {
                    requestId: pendingAction.request.id,
                    decision: pendingAction.decision,
                  }
                : pendingAction.kind === "suspend_tos_breach"
                  ? {
                      tenantId: pendingAction.tenant.tenantId,
                      reason: "Terms & Conditions breach (sub-reselling / security violation)",
                    }
                  : {
                      tenantId: pendingAction.tenant.tenantId,
                      piiMaskingMode: "unmasked_dpa_approved",
                    }
          }
          onExecute={() => {
            setPendingAction(null);
          }}
          onApprovalInitiated={() => {
            setPendingAction(null);
            toast({
              title: "Submitted for Maker-Checker Approval",
              description: "A second operator must approve this high-impact API governance action in Approval Center.",
            });
          }}
        />
      ) : null}
    </Page>
  );
}
