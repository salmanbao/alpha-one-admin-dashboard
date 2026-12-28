"use client";

/**
 * Headless Frontend & Provider-Governed CRM API Governance Console.
 *
 * Allows Platform Super Admins to control which prop firms run White-Label
 * vs. Hybrid Headless (custom Trader Frontend) vs. Full Headless + CRM API,
 * enforce default-deny on provider-hosted CRM endpoints, require signed
 * API Terms & Conditions + CRM Addendum, configure zero-trust security rules
 * (mTLS, HMAC-SHA256, Idempotency, CIDR allowlists, CORS origin pinning,
 * PII redaction, anti-resell watermarks, circuit breakers), manage the master
 * endpoint registry (including global kill-switches), inspect gateway
 * enforcement telemetry, approve Prop Firm access requests selectively, and
 * dry-run requests through the Live Gateway Policy Simulator with curl export.
 */

import { useEffect, useMemo, useState } from "react";
import {
  API_TERMS_CLAUSES,
  CURRENT_API_TOS_VERSION,
  CURRENT_CRM_ADDENDUM_VERSION,
  computeSecurityPostureScore,
  evaluateApiGatewayRequest,
  isValidCorsOrigin,
  isValidIpv4Cidr,
  isValidMtlsFingerprint,
  resolveEffectiveEndpointAccess,
  type ApiEndpointSpec,
  type ApiSurfaceCategory,
  type ApiTermsStatus,
  type EndpointAccessLevel,
  type EndpointAccessRequest,
  type FrontendDeliveryMode,
  type GatewayEnforcementEvent,
  type PiiMaskingMode,
  type TenantHeadlessApiProfile,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  addCatalogEndpointAudited,
  applyHeadlessFrontendBundleAudited,
  changeTenantDeliveryModeAudited,
  decideEndpointRequestAudited,
  lockAllTenantCrmEndpointsAudited,
  recordGatewayEnforcementEventAudited,
  saveTenantSecurityPolicyAudited,
  saveTenantTermsStatusAudited,
  setTenantEndpointGrantAudited,
  updateCatalogEndpointDefaultAudited,
  updateCatalogEndpointSpecAudited,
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCheck2,
  Gauge,
  Globe,
  KeyRound,
  Lock,
  Play,
  Plus,
  RotateCcw,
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

type MatrixFilter =
  | "all"
  | "white_label_hosted"
  | "hybrid_headless_trader"
  | "full_headless_with_crm"
  | "needs_terms";

type PendingSensitiveAction =
  | {
      kind: "unlock_crm_endpoint";
      tenant: TenantHeadlessApiProfile;
      endpoint: ApiEndpointSpec;
      access: EndpointAccessLevel;
      customRpmCap?: number;
      requireDualApprovalHeader?: boolean;
      expiresAt?: string | null;
    }
  | {
      kind: "approve_crm_request";
      request: EndpointAccessRequest;
      decision: "approved_production";
      approvedEndpointIds: string[];
      note?: string;
    }
  | {
      kind: "suspend_tos_breach";
      tenant: TenantHeadlessApiProfile;
    }
  | {
      kind: "unmask_pii_dpa";
      tenant: TenantHeadlessApiProfile;
    }
  | {
      kind: "global_endpoint_lock";
      endpoint: ApiEndpointSpec;
      reason: string;
    }
  | null;

function formatCompactCalls(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function buildFallbackProfile(
  tenantId: string,
  tenantName: string,
  planRaw?: string,
): TenantHeadlessApiProfile {
  const plan: TenantHeadlessApiProfile["plan"] =
    planRaw === "starter" || planRaw === "growth" || planRaw === "enterprise" || planRaw === "institutional"
      ? planRaw
      : "growth";
  return {
    tenantId,
    tenantName,
    plan,
    deliveryMode: "white_label_hosted",
    customFrontendDomain: null,
    terms: {
      status: "not_signed",
      tosVersion: CURRENT_API_TOS_VERSION,
      crmAddendumSigned: false,
      crmAddendumVersion: null,
      dpaGdprSigned: false,
      noSubResellAttested: false,
      acceptedClauseIds: [],
      signatoryName: null,
      signatoryTitle: null,
      signedAt: null,
    },
    security: {
      requireMtlsForCrm: true,
      mtlsCertFingerprint: null,
      requireHmacSigning: true,
      hmacReplayWindowSec: 30,
      requireIdempotencyKey: true,
      allowedIpCidrs: [],
      allowedCorsOrigins: [],
      piiMaskingMode: "strict_masked",
      maxRpmGlobal: 500,
      maxRpmCrm: 0,
      maxPayoutApiSingleCallUsd: 0,
      autoCircuitBreakerEnabled: true,
      max401PerMinuteBeforeLock: 50,
      noResellWatermarkEnforced: true,
    },
    endpointGrants: {},
    monthlyApiCalls: 0,
    crmApiCalls30d: 0,
    blockedCalls30d: 0,
    lastAuditAt: new Date().toISOString(),
  };
}

function generateMockMtlsPin(): string {
  const bytes: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    bytes.push(
      Math.floor(Math.random() * 256)
        .toString(16)
        .toUpperCase()
        .padStart(2, "0"),
    );
  }
  return `SHA256:${bytes.join(":")}`;
}

export function HeadlessApiGovernancePage() {
  const { user, navigate } = usePlatform();
  const rosterTenants = useTenants();
  const actorName = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const canManage =
    (can("platform.developer.manage", user) ||
      can("platform.infra.manage", user) ||
      can("platform.security.manage", user)) &&
    roleProfile.accessLevel !== "Read-only review";

  const state = useHeadlessApiGovernance();

  // Merge live tenant roster purely in memory (never write localStorage in render)
  const mergedTenants = useMemo<TenantHeadlessApiProfile[]>(() => {
    const byId = new Map<string, TenantHeadlessApiProfile>();
    for (const t of state.tenants) byId.set(t.tenantId, t);
    const out: TenantHeadlessApiProfile[] = [];
    const seen = new Set<string>();
    for (const rt of rosterTenants) {
      if (rt.id === "platform") continue;
      seen.add(rt.id);
      out.push(byId.get(rt.id) ?? buildFallbackProfile(rt.id, rt.name, rt.plan));
    }
    for (const t of state.tenants) {
      if (!seen.has(t.tenantId)) out.push(t);
    }
    return out;
  }, [rosterTenants, state.tenants]);

  const [activeTab, setActiveTab] = useState("matrix");
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>("all");

  // Tenant Entitlements Drawer state
  const [inspectTenantId, setInspectTenantId] = useState<string | null>(null);
  const [drawerSurfaceFilter, setDrawerSurfaceFilter] = useState<"all" | ApiSurfaceCategory>("all");
  const [domainInput, setDomainInput] = useState("");
  const [expandedEndpointId, setExpandedEndpointId] = useState<string | null>(null);
  const [ruleRpmDraft, setRuleRpmDraft] = useState("");
  const [ruleCoSignDraft, setRuleCoSignDraft] = useState(false);
  const [ruleExpiryDraft, setRuleExpiryDraft] = useState("");
  const [ruleNoteDraft, setRuleNoteDraft] = useState("");

  // Catalog filter, Register Dialog & Edit Endpoint Sheet
  const [catalogSurface, setCatalogSurface] = useState<"all" | ApiSurfaceCategory>("all");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regMethod, setRegMethod] = useState<ApiEndpointSpec["method"]>("GET");
  const [regPath, setRegPath] = useState("/v2/");
  const [regTitle, setRegTitle] = useState("");
  const [regSurface, setRegSurface] = useState<ApiSurfaceCategory>("trader_frontend");
  const [regRisk, setRegRisk] = useState<ApiEndpointSpec["riskTier"]>("medium");
  const [regDefaultAccess, setRegDefaultAccess] =
    useState<EndpointAccessLevel>("sandbox_only");
  const [regHostedDefault, setRegHostedDefault] = useState(false);
  const [regRpm, setRegRpm] = useState("300");
  const [regCrmAddendum, setRegCrmAddendum] = useState(false);
  const [regMtls, setRegMtls] = useState(false);
  const [regHmac, setRegHmac] = useState(true);
  const [regIdempotency, setRegIdempotency] = useState(false);
  const [regIpAllowlist, setRegIpAllowlist] = useState(false);
  const [regExposesPii, setRegExposesPii] = useState(false);
  const [regIsPayout, setRegIsPayout] = useState(false);
  const [regDesc, setRegDesc] = useState("");

  const [editEndpointId, setEditEndpointId] = useState<string | null>(null);
  const [epLockReasonDraft, setEpLockReasonDraft] = useState("");

  // Terms Registry Dialog & Request selective approval state
  const [termsDialogTenantId, setTermsDialogTenantId] = useState<string | null>(null);
  const [termsStatusDraft, setTermsStatusDraft] = useState<ApiTermsStatus>("signed_active");
  const [termsCrmAddendumDraft, setTermsCrmAddendumDraft] = useState(false);
  const [termsDpaDraft, setTermsDpaDraft] = useState(false);
  const [termsNoResellDraft, setTermsNoResellDraft] = useState(true);
  const [termsSignatoryDraft, setTermsSignatoryDraft] = useState("");
  const [termsTitleDraft, setTermsTitleDraft] = useState("");
  const [termsClausesDraft, setTermsClausesDraft] = useState<string[]>([]);
  const [reqSelections, setReqSelections] = useState<Record<string, string[]>>({});
  const [reqNotes, setReqNotes] = useState<Record<string, string>>({});

  // Security Policy tab & Telemetry state
  const [secTenantId, setSecTenantId] = useState<string>(
    mergedTenants[0]?.tenantId ?? "tenant-alpha",
  );
  const [newCidr, setNewCidr] = useState("");
  const [newOrigin, setNewOrigin] = useState("");
  const [certDraft, setCertDraft] = useState("");
  const [telemetryFilter, setTelemetryFilter] = useState<"all" | "denied" | "tenant">("all");

  // Live Gateway Policy Simulator state
  const [simTenantId, setSimTenantId] = useState<string>(
    mergedTenants[0]?.tenantId ?? "tenant-alpha",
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
    () => mergedTenants.find((t) => t.tenantId === inspectTenantId) ?? null,
    [mergedTenants, inspectTenantId],
  );

  const editedEndpoint = useMemo(
    () => state.catalog.find((e) => e.id === editEndpointId) ?? null,
    [state.catalog, editEndpointId],
  );

  const termsDialogTenant = useMemo(
    () => mergedTenants.find((t) => t.tenantId === termsDialogTenantId) ?? null,
    [mergedTenants, termsDialogTenantId],
  );

  const secTenant = useMemo(
    () => mergedTenants.find((t) => t.tenantId === secTenantId) ?? mergedTenants[0],
    [mergedTenants, secTenantId],
  );

  const simTenant = useMemo(
    () => mergedTenants.find((t) => t.tenantId === simTenantId) ?? mergedTenants[0],
    [mergedTenants, simTenantId],
  );

  const simEndpoint = useMemo(
    () => state.catalog.find((e) => e.id === simEndpointId) ?? state.catalog[0],
    [state.catalog, simEndpointId],
  );

  // Keep certDraft accurately synced to selected tenant (fixes stale draft bug)
  useEffect(() => {
    setCertDraft(secTenant?.security.mtlsCertFingerprint ?? "");
  }, [secTenant?.tenantId, secTenant?.security.mtlsCertFingerprint]);

  // Keep endpoint lock reason synced when opening Edit Endpoint Sheet
  useEffect(() => {
    setEpLockReasonDraft(editedEndpoint?.disabledReason ?? "");
  }, [editedEndpoint?.id, editedEndpoint?.disabledReason]);

  const crmEndpoints = useMemo(
    () => state.catalog.filter((e) => e.surface === "crm_backoffice"),
    [state.catalog],
  );

  const globallyLockedCount = useMemo(
    () => state.catalog.filter((e) => e.globallyDisabled).length,
    [state.catalog],
  );

  const kpis = useMemo(() => {
    const headlessCount = mergedTenants.filter(
      (t) => t.deliveryMode !== "white_label_hosted",
    ).length;
    const crmUnlockedFirms = mergedTenants.filter(
      (t) => t.deliveryMode === "full_headless_with_crm" && t.terms.crmAddendumSigned,
    ).length;
    const pendingRequests = state.requests.filter((r) => r.status === "pending").length;
    const avgScore =
      mergedTenants.length > 0
        ? Math.round(
            mergedTenants.reduce(
              (sum, t) => sum + computeSecurityPostureScore(t).score,
              0,
            ) / mergedTenants.length,
          )
        : 0;
    const totalBlocked30d = mergedTenants.reduce((sum, t) => sum + t.blockedCalls30d, 0);

    return {
      headlessCount,
      crmUnlockedFirms,
      pendingRequests,
      avgScore,
      totalBlocked30d,
    };
  }, [mergedTenants, state.requests]);

  const filteredTenants = useMemo(() => {
    if (matrixFilter === "all") return mergedTenants;
    if (matrixFilter === "needs_terms") {
      return mergedTenants.filter((t) => t.terms.status !== "signed_active");
    }
    return mergedTenants.filter((t) => t.deliveryMode === matrixFilter);
  }, [mergedTenants, matrixFilter]);

  const filteredTelemetry = useMemo(() => {
    const events = state.enforcementEvents ?? [];
    if (telemetryFilter === "denied") {
      return events.filter((e) => e.decision === "DENY");
    }
    if (telemetryFilter === "tenant" && secTenant) {
      return events.filter((e) => e.tenantId === secTenant.tenantId);
    }
    return events;
  }, [state.enforcementEvents, telemetryFilter, secTenant]);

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

  const curlSnippet = useMemo(() => {
    if (!simEndpoint) return "";
    const base =
      simEnv === "production"
        ? "https://api.pfaas-gateway.net"
        : "https://sandbox-api.pfaas-gateway.net";
    const lines: string[] = [
      `curl -X ${simEndpoint.method} "${base}${simEndpoint.path.replace(":id", "acct_1024").replace(":traderId", "tr_8821")}"`,
    ];
    if (simMtls) {
      lines.push(`  --cert client-mtls.pem --key client-mtls.key`);
    }
    if (simBearer) {
      lines.push(`  -H "Authorization: Bearer sk_${simEnv === "production" ? "live" : "test"}_••••••••"`);
    }
    if (simOrigin.trim()) {
      lines.push(`  -H "Origin: ${simOrigin.trim()}"`);
    }
    if (simHmac) {
      const ts = Math.floor(Date.now() / 1000) - (Number(simSkew) || 0);
      lines.push(`  -H "X-PFaaS-Timestamp: ${ts}"`);
      lines.push(`  -H "X-PFaaS-Signature: sha256=<hmac_digest>"`);
    }
    if (simIdempotency) {
      lines.push(`  -H "Idempotency-Key: idem-9f3a8b44-2026"`);
    }
    if (simDualApproval) {
      lines.push(`  -H "X-PFaaS-CoSign-Token: cosign_2op_verified"`);
    }
    lines.push(`  -H "X-Forwarded-For: ${simIp || "0.0.0.0"}"`);
    if (simEndpoint.isWriteOperation) {
      lines.push(`  -H "Content-Type: application/json"`);
      const body = simEndpoint.isPayoutExecution
        ? `{"amountUsd": ${Number(simPayoutUsd) || 0}}`
        : `{"tenantId": "${simTenant?.tenantId ?? "tenant-alpha"}"}`;
      lines.push(`  -d '${body}'`);
    }
    return lines.join(" \\\n");
  }, [
    simEndpoint,
    simEnv,
    simMtls,
    simBearer,
    simOrigin,
    simHmac,
    simSkew,
    simIdempotency,
    simDualApproval,
    simIp,
    simPayoutUsd,
    simTenant,
  ]);

  const countUnlockedCrm = (tenant: TenantHeadlessApiProfile): number =>
    crmEndpoints.filter((ep) => resolveEffectiveEndpointAccess(tenant, ep).access !== "blocked")
      .length;

  const openTenantDrawer = (tenant: TenantHeadlessApiProfile) => {
    setInspectTenantId(tenant.tenantId);
    setDomainInput(tenant.customFrontendDomain ?? "");
    setDrawerSurfaceFilter("all");
    setExpandedEndpointId(null);
  };

  const openTermsDialog = (tenant: TenantHeadlessApiProfile) => {
    setTermsDialogTenantId(tenant.tenantId);
    setTermsStatusDraft(tenant.terms.status);
    setTermsCrmAddendumDraft(tenant.terms.crmAddendumSigned);
    setTermsDpaDraft(tenant.terms.dpaGdprSigned);
    setTermsNoResellDraft(tenant.terms.noSubResellAttested);
    setTermsSignatoryDraft(tenant.terms.signatoryName ?? "");
    setTermsTitleDraft(tenant.terms.signatoryTitle ?? "");
    setTermsClausesDraft([...tenant.terms.acceptedClauseIds]);
  };

  const openRuleEditor = (tenant: TenantHeadlessApiProfile, ep: ApiEndpointSpec) => {
    if (expandedEndpointId === ep.id) {
      setExpandedEndpointId(null);
      return;
    }
    const existing = tenant.endpointGrants[ep.id];
    setExpandedEndpointId(ep.id);
    setRuleRpmDraft(existing?.customRpmCap ? String(existing.customRpmCap) : "");
    setRuleCoSignDraft(Boolean(existing?.requireDualApprovalHeader));
    setRuleExpiryDraft(existing?.expiresAt ? existing.expiresAt.slice(0, 10) : "");
    setRuleNoteDraft(existing?.note ?? "");
  };

  const handleSaveRuleDetails = (tenant: TenantHeadlessApiProfile, ep: ApiEndpointSpec) => {
    if (!canManage) return;
    const effective = resolveEffectiveEndpointAccess(tenant, ep);
    const currentAccess = tenant.endpointGrants[ep.id]?.access ?? effective.access;
    const rpmNum = ruleRpmDraft.trim() ? Number(ruleRpmDraft.trim()) : undefined;
    if (rpmNum !== undefined && (!Number.isFinite(rpmNum) || rpmNum <= 0)) {
      toast({
        title: "Invalid RPM cap",
        description: "Enter a positive number or leave blank for default.",
      });
      return;
    }
    setTenantEndpointGrantAudited(
      tenant.tenantId,
      ep.id,
      {
        access: currentAccess,
        customRpmCap: rpmNum,
        requireDualApprovalHeader: ruleCoSignDraft,
        expiresAt: ruleExpiryDraft.trim() ? `${ruleExpiryDraft.trim()}T23:59:59Z` : null,
        note: ruleNoteDraft.trim() || undefined,
      },
      actorName,
      tenant.tenantName,
    );
    setExpandedEndpointId(null);
    toast({
      title: "Endpoint rules saved",
      description: `Updated RPM, co-sign, and expiry guardrails on ${ep.path} for ${tenant.tenantName}.`,
    });
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "headless_api.exported",
      target: "headless-api-governance",
      severity: "info",
      detail: `Exported Headless & CRM API Governance matrix for ${mergedTenants.length} tenants.`,
    });
    exportToCsv(
      mergedTenants,
      [
        { key: "tenant", header: "Prop Firm", value: (t) => t.tenantName },
        { key: "mode", header: "Delivery Mode", value: (t) => t.deliveryMode },
        {
          key: "domain",
          header: "Custom Frontend Domain",
          value: (t) => t.customFrontendDomain ?? "Provider Hosted",
        },
        { key: "tos", header: "API T&C Status", value: (t) => t.terms.status },
        {
          key: "crmAddendum",
          header: "CRM Addendum Signed",
          value: (t) => (t.terms.crmAddendumSigned ? "Yes" : "No"),
        },
        {
          key: "crmUnlocked",
          header: "CRM Endpoints Unlocked",
          value: (t) => `${countUnlockedCrm(t)} / ${crmEndpoints.length}`,
        },
        {
          key: "posture",
          header: "Security Posture Score",
          value: (t) => computeSecurityPostureScore(t).score,
        },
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
    const existing = tenant.endpointGrants[ep.id];
    setTenantEndpointGrantAudited(
      tenant.tenantId,
      ep.id,
      {
        ...existing,
        access: nextAccess,
        note: `Updated via Tenant Entitlement Matrix by ${actorName}`,
      },
      actorName,
      tenant.tenantName,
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
      secTenant.tenantName,
    );
    setNewCidr("");
    toast({
      title: "CIDR added",
      description: `Allowlisted ${trimmed} for ${secTenant.tenantName}.`,
    });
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
      secTenant.tenantName,
    );
    setNewOrigin("");
    toast({
      title: "CORS origin pinned",
      description: `Pinned ${trimmed} for ${secTenant.tenantName}.`,
    });
  };

  const handleRegisterEndpoint = () => {
    if (!canManage) return;
    const trimmedPath = regPath.trim();
    if (!trimmedPath.startsWith("/") || trimmedPath.length < 4 || !regTitle.trim()) {
      toast({
        title: "Missing required fields",
        description: 'Provide a valid path starting with "/" and a descriptive title.',
      });
      return;
    }
    try {
      const created = addCatalogEndpointAudited(
        {
          method: regMethod,
          path: trimmedPath,
          title: regTitle,
          surface: regSurface,
          riskTier: regRisk,
          isWriteOperation: regMethod !== "GET",
          providerHostedByDefault: regHostedDefault || regSurface === "crm_backoffice",
          defaultAccess:
            regSurface === "crm_backoffice" ? "blocked" : regDefaultAccess,
          requiresCrmAddendum: regCrmAddendum || regSurface === "crm_backoffice",
          requiresMtls: regMtls || regSurface === "crm_backoffice",
          requiresHmac: regHmac,
          requiresIdempotency: regIdempotency,
          requiresIpAllowlist: regIpAllowlist || regSurface === "crm_backoffice",
          exposesPii: regExposesPii,
          isPayoutExecution: regIsPayout,
          defaultRpmCap: Math.max(1, Number(regRpm) || 120),
          description: regDesc || `${regTitle} managed by Platform API Governance.`,
          version: regSurface === "crm_backoffice" ? "v2.4-crm" : "v2.4",
        },
        actorName,
      );
      toast({
        title: "Endpoint registered",
        description: `Added ${created.method} ${created.path} to the master provider catalog.`,
      });
      setRegisterOpen(false);
      setRegPath("/v2/");
      setRegTitle("");
      setRegDesc("");
    } catch (err) {
      toast({
        title: "Cannot register endpoint",
        description: err instanceof Error ? err.message : "Duplicate endpoint path.",
      });
    }
  };

  const replayEventInSimulator = (evt: GatewayEnforcementEvent) => {
    setSimTenantId(evt.tenantId);
    if (evt.endpointId !== "all" && state.catalog.some((e) => e.id === evt.endpointId)) {
      setSimEndpointId(evt.endpointId);
    }
    setSimEnv(evt.environment);
    setSimIp(evt.sourceIp);
    setSimOrigin(evt.origin);
    setSimMtls(!evt.ruleCodes.includes("MTLS_CLIENT_CERT_REQUIRED"));
    setSimHmac(!evt.ruleCodes.includes("HMAC_SIGNATURE_INVALID"));
    setSimSkew(evt.ruleCodes.includes("HMAC_REPLAY_WINDOW_EXCEEDED") ? "95" : "8");
    setSimIdempotency(!evt.ruleCodes.includes("IDEMPOTENCY_KEY_MISSING"));
    setSimDualApproval(!evt.ruleCodes.includes("DUAL_APPROVAL_TOKEN_REQUIRED"));
    setSimPayoutUsd(evt.ruleCodes.includes("PAYOUT_API_CEILING_EXCEEDED") ? "50000" : "10000");
    setActiveTab("simulator");
    toast({
      title: `Replaying ${evt.id}`,
      description: `Loaded ${evt.method} ${evt.path} for ${evt.tenantName} into Simulator.`,
    });
  };

  const applySimPreset = (preset: string) => {
    if (preset === "valid_trader") {
      setSimTenantId("tenant-alpha");
      setSimEndpointId("ep-trader-accounts");
      setSimEnv("production");
      setSimIp("185.214.12.44");
      setSimOrigin("https://portal.alphacapital.io");
      setSimBearer(true);
      setSimMtls(false);
      setSimHmac(false);
      setSimSkew("4");
      setSimIdempotency(false);
      setSimDualApproval(false);
      setSimRpm("120");
    } else if (preset === "blocked_crm") {
      setSimTenantId("tenant-alpha");
      setSimEndpointId("ep-crm-provision");
      setSimEnv("production");
      setSimIp("185.214.12.44");
      setSimOrigin("");
      setSimBearer(true);
      setSimMtls(false);
      setSimHmac(true);
      setSimSkew("5");
      setSimIdempotency(true);
      setSimDualApproval(false);
      setSimRpm("20");
    } else if (preset === "cors_spoof") {
      setSimTenantId("tenant-gamma");
      setSimEndpointId("ep-trader-accounts");
      setSimEnv("production");
      setSimIp("203.0.113.42");
      setSimOrigin("https://rival-reseller.example.com");
      setSimBearer(true);
      setSimMtls(false);
      setSimHmac(false);
      setSimSkew("2");
      setSimIdempotency(false);
      setSimDualApproval(false);
      setSimRpm("80");
    } else if (preset === "missing_mtls_ip") {
      setSimTenantId("tenant-gamma");
      setSimEndpointId("ep-crm-provision");
      setSimEnv("production");
      setSimIp("1.2.3.4");
      setSimOrigin("");
      setSimBearer(true);
      setSimMtls(false);
      setSimHmac(true);
      setSimSkew("4");
      setSimIdempotency(true);
      setSimDualApproval(false);
      setSimRpm("15");
    } else if (preset === "payout_ceiling") {
      setSimTenantId("tenant-gamma");
      setSimEndpointId("ep-crm-payout-approve");
      setSimEnv("sandbox");
      setSimIp("203.0.113.42");
      setSimOrigin("");
      setSimBearer(true);
      setSimMtls(true);
      setSimHmac(true);
      setSimSkew("3");
      setSimIdempotency(true);
      setSimDualApproval(false);
      setSimRpm("5");
      setSimPayoutUsd("48000");
    } else if (preset === "hmac_replay") {
      setSimTenantId("tenant-gamma");
      setSimEndpointId("ep-crm-reset");
      setSimEnv("production");
      setSimIp("203.0.113.42");
      setSimOrigin("");
      setSimBearer(true);
      setSimMtls(true);
      setSimHmac(true);
      setSimSkew("120");
      setSimIdempotency(true);
      setSimDualApproval(false);
      setSimRpm("10");
    }
  };

  const loadSimTenantDefaults = () => {
    if (!simTenant) return;
    setSimIp(simTenant.security.allowedIpCidrs[0]?.split("/")[0] ?? "198.51.100.10");
    setSimOrigin(
      simTenant.security.allowedCorsOrigins[0] ?? simTenant.customFrontendDomain ?? "",
    );
    setSimMtls(Boolean(simTenant.security.mtlsCertFingerprint));
    setSimHmac(true);
    setSimSkew("4");
    setSimIdempotency(true);
    setSimBearer(true);
    setSimRpm("25");
  };

  const handleLogDryRun = () => {
    if (!simTenant || !simEndpoint || !simulationResult) return;
    recordGatewayEnforcementEventAudited(
      {
        tenantId: simTenant.tenantId,
        tenantName: simTenant.tenantName,
        endpointId: simEndpoint.id,
        method: simEndpoint.method,
        path: simEndpoint.path,
        environment: simEnv,
        sourceIp: simIp,
        origin: simOrigin,
        decision: simulationResult.decision,
        httpStatus: simulationResult.httpStatus,
        ruleCodes: simulationResult.failedRules.map((r) => r.code),
        summary:
          simulationResult.failedRules.length > 0
            ? simulationResult.failedRules.map((r) => r.message).join(" | ")
            : `Allowed (${simulationResult.effectiveAccess}) within ${simulationResult.effectiveRpmCap} RPM.`,
        source: "simulator_dry_run",
      },
      actorName,
    );
    toast({
      title: "Dry-run logged to telemetry",
      description: `Recorded HTTP ${simulationResult.httpStatus} (${simulationResult.decision}) in Enforcement Telemetry.`,
    });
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
          <StatusBadge tone={tone}>
            Grade {report.grade} · {report.score}
          </StatusBadge>
        );
      },
    },
    {
      key: "traffic",
      header: "30d Calls / Blocked",
      sortValue: (t) => t.monthlyApiCalls,
      cell: (t) => (
        <div className="text-xs tabular-nums">
          <span className="font-medium text-foreground">
            {formatCompactCalls(t.monthlyApiCalls)}
          </span>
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
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => openTenantDrawer(t)}
          >
            <SlidersHorizontal className="h-3 w-3" />
            {canManage ? "Manage" : "Inspect"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-1.5 text-xs"
            aria-label={`Open ${t.tenantName} API & Headless tab`}
            onClick={() =>
              navigate("tenant-detail", { id: t.tenantId, tab: "api-access" })
            }
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
          {canManage && t.terms.status !== "suspended_violation" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-xs text-rose-700 hover:bg-rose-500/10 hover:text-rose-800 dark:text-rose-400"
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
          <div className="flex flex-wrap items-center gap-1.5">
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
            {e.globallyDisabled ? (
              <Badge variant="destructive" className="text-[9px]">
                GLOBALLY LOCKED
              </Badge>
            ) : null}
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
            <Badge
              variant="outline"
              className="border-amber-500/40 text-[10px] text-amber-800 dark:text-amber-300"
            >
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
            <Badge
              variant="outline"
              className="border-rose-500/30 text-[10px] text-rose-700 dark:text-rose-300"
            >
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
        <div onClick={(ev) => ev.stopPropagation()}>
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
        </div>
      ),
    },
    {
      key: "configure",
      header: "Policy",
      cell: (e) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          onClick={(ev) => {
            ev.stopPropagation();
            setEditEndpointId(e.id);
          }}
        >
          <SlidersHorizontal className="h-3 w-3" />
          Configure
        </Button>
      ),
    },
  ];

  const activeSecPosture = useMemo(
    () => (secTenant ? computeSecurityPostureScore(secTenant) : null),
    [secTenant],
  );

  const inspectedCrmChecklist = useMemo(() => {
    if (!inspectedTenant) return [];
    return [
      {
        label: "Delivery Mode: Full Headless + CRM",
        ok: inspectedTenant.deliveryMode === "full_headless_with_crm",
      },
      {
        label: `API T&C (${CURRENT_API_TOS_VERSION}) Active`,
        ok: inspectedTenant.terms.status === "signed_active",
      },
      {
        label: `CRM Addendum (${CURRENT_CRM_ADDENDUM_VERSION})`,
        ok: inspectedTenant.terms.crmAddendumSigned,
      },
      {
        label: "GDPR / CCPA DPA Signed",
        ok: inspectedTenant.terms.dpaGdprSigned,
      },
      {
        label: "mTLS Certificate Pinned",
        ok: Boolean(inspectedTenant.security.mtlsCertFingerprint),
      },
      {
        label: `Static IP CIDR (${inspectedTenant.security.allowedIpCidrs.length})`,
        ok: inspectedTenant.security.allowedIpCidrs.length > 0,
      },
    ];
  }, [inspectedTenant]);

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
                  kpis.pendingRequests > 0 || globallyLockedCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    kpis.pendingRequests > 0 || globallyLockedCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {kpis.pendingRequests > 0
                  ? `${kpis.pendingRequests} Headless / CRM API access request${kpis.pendingRequests === 1 ? "" : "s"} awaiting review`
                  : "All Headless & CRM API policies reconciled"}
              </span>
              {globallyLockedCount > 0 ? (
                <Badge variant="destructive" className="text-[10px]">
                  {globallyLockedCount} endpoint{globallyLockedCount === 1 ? "" : "s"} globally locked
                </Badge>
              ) : null}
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
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => navigate("tenant-api-usage")}
            >
              <Activity className="h-3.5 w-3.5" /> Tenant API Usage
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={() => navigate("approval-center")}
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Approval Center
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
                  / {mergedTenants.length}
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
              <CardHeader className="space-y-3 pb-3">
                <div>
                  <CardTitle className="text-base">
                    Prop Firm Delivery Modes &amp; CRM Endpoint Entitlements
                  </CardTitle>
                  <CardDescription>
                    Prop firms building custom frontends consume Headless Trader &amp; Storefront
                    endpoints. Provider-hosted CRM Back-Office endpoints stay locked by default
                    unless explicitly unlocked under a signed CRM Addendum and zero-trust security
                    perimeter.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "all", label: `All Firms (${mergedTenants.length})` },
                      {
                        id: "white_label_hosted",
                        label: "White-Label Hosted",
                      },
                      {
                        id: "hybrid_headless_trader",
                        label: "Hybrid Headless",
                      },
                      {
                        id: "full_headless_with_crm",
                        label: "Full Headless + CRM",
                      },
                      {
                        id: "needs_terms",
                        label: "Needs T&C Action",
                      },
                    ] as const
                  ).map((pill) => (
                    <Button
                      key={pill.id}
                      size="sm"
                      variant={matrixFilter === pill.id ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setMatrixFilter(pill.id)}
                    >
                      {pill.label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={filteredTenants}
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
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-56">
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
                  {canManage ? (
                    <Button
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setRegisterOpen(true)}
                    >
                      <Plus className="h-3.5 w-3.5" /> Register Endpoint
                    </Button>
                  ) : null}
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

          {/* ── TAB 3: TERMS & CONDITIONS, LEGAL REGISTRY & ACCESS REQUESTS ── */}
          <TabsContent value="terms" className="space-y-4">
            {/* Per-Tenant Legal & T&C Registry */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Per-Tenant Legal &amp; T&amp;C Compliance Registry
                </CardTitle>
                <CardDescription>
                  Verify pending API Terms, record signed CRM Addenda &amp; GDPR DPAs, or trigger
                  breach suspensions per prop firm.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {mergedTenants.map((t) => (
                  <div
                    key={t.tenantId}
                    className="flex flex-col justify-between gap-2.5 rounded-lg border border-border/80 bg-card p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-foreground">{t.tenantName}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {t.terms.tosVersion}
                          {t.terms.signatoryName
                            ? ` · Signed by ${t.terms.signatoryName}`
                            : " · No signatory on file"}
                        </p>
                      </div>
                      <StatusBadge tone={TERMS_TONE[t.terms.status] ?? "muted"}>
                        {t.terms.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      <Badge variant={t.terms.crmAddendumSigned ? "secondary" : "outline"}>
                        CRM Addendum: {t.terms.crmAddendumSigned ? "Signed" : "Missing"}
                      </Badge>
                      <Badge variant={t.terms.dpaGdprSigned ? "secondary" : "outline"}>
                        GDPR DPA: {t.terms.dpaGdprSigned ? "Signed" : "Missing"}
                      </Badge>
                      <Badge variant={t.terms.noSubResellAttested ? "secondary" : "outline"}>
                        No-Resell: {t.terms.noSubResellAttested ? "Attested" : "Pending"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={!canManage}
                        onClick={() => openTermsDialog(t)}
                      >
                        Verify / Manage T&amp;C
                      </Button>
                      {canManage && t.terms.status === "suspended_violation" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-7 text-xs"
                          onClick={() => {
                            saveTenantTermsStatusAudited(
                              t.tenantId,
                              { status: "signed_active", violationReason: undefined },
                              actorName,
                              t.tenantName,
                            );
                            toast({
                              title: "Terms reinstated",
                              description: `Reinstated API access for ${t.tenantName}.`,
                            });
                          }}
                        >
                          Reinstate
                        </Button>
                      ) : canManage ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                          onClick={() => setPendingAction({ kind: "suspend_tos_breach", tenant: t })}
                        >
                          Suspend (Breach)
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <Card className="xl:col-span-7">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    Prop Firm Headless &amp; CRM Endpoint Access Requests
                  </CardTitle>
                  <CardDescription>
                    Selectively approve or exclude requested endpoints. Approving Production CRM
                    endpoints requires Two-Operator Maker-Checker authorization.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {state.requests.map((req) => {
                    const selectedIds = reqSelections[req.id] ?? req.requestedEndpointIds;
                    const includesCrmSelected = selectedIds.some((id) =>
                      id.startsWith("ep-crm-"),
                    );
                    const originOk = isValidCorsOrigin(req.requestedOrigin);
                    const cidrsOk =
                      !includesCrmSelected ||
                      (req.requestedCidrs.length > 0 &&
                        req.requestedCidrs.every((c) => isValidIpv4Cidr(c)));
                    const clausesOk = API_TERMS_CLAUSES.filter(
                      (c) => c.appliesTo === "all_api" || includesCrmSelected,
                    ).every((c) => req.acceptedClauseIds.includes(c.id));
                    const signatoryOk = Boolean(req.signatoryName.trim());
                    const noteDraft = reqNotes[req.id] ?? "";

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
                              {includesCrmSelected ? (
                                <Badge
                                  variant="outline"
                                  className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-700 dark:text-rose-300"
                                >
                                  Includes Restricted CRM APIs
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Signatory:{" "}
                              <strong className="text-foreground">{req.signatoryName}</strong> (
                              {req.signatoryTitle}) · Origin:{" "}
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

                        {/* Pre-Flight Compliance Verification Strip */}
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {[
                            { label: "Mandatory Clauses", ok: clausesOk },
                            { label: "Valid HTTPS Origin", ok: originOk },
                            { label: "Static IPv4 CIDRs", ok: cidrsOk },
                            { label: "Legal Signatory", ok: signatoryOk },
                          ].map((chk) => (
                            <Badge
                              key={chk.label}
                              variant="outline"
                              className={cn(
                                "gap-1",
                                chk.ok
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                              )}
                            >
                              {chk.ok ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {chk.label}
                            </Badge>
                          ))}
                        </div>

                        {/* Selective Endpoint Checkboxes */}
                        <div className="space-y-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Requested Endpoints ({selectedIds.length} /{" "}
                            {req.requestedEndpointIds.length} selected for approval):
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {req.requestedEndpointIds.map((epId) => {
                              const ep = state.catalog.find((e) => e.id === epId);
                              const isChecked = selectedIds.includes(epId);
                              return (
                                <label
                                  key={epId}
                                  className={cn(
                                    "flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px]",
                                    isChecked
                                      ? "border-primary/40 bg-primary/5 text-foreground"
                                      : "border-border bg-muted/30 text-muted-foreground",
                                  )}
                                >
                                  {req.status === "pending" && canManage ? (
                                    <Checkbox
                                      checked={isChecked}
                                      onCheckedChange={() => {
                                        setReqSelections((prev) => {
                                          const current =
                                            prev[req.id] ?? req.requestedEndpointIds;
                                          const next = current.includes(epId)
                                            ? current.filter((x) => x !== epId)
                                            : [...current, epId];
                                          return { ...prev, [req.id]: next };
                                        });
                                      }}
                                    />
                                  ) : null}
                                  <span>{ep ? `${ep.method} ${ep.path}` : epId}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        {req.status === "pending" && canManage ? (
                          <div className="space-y-2 border-t border-border/60 pt-3">
                            <Input
                              className="h-8 text-xs"
                              placeholder="Optional decision note (required if rejecting)..."
                              value={noteDraft}
                              onChange={(e) =>
                                setReqNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] text-muted-foreground">
                                CIDRs:{" "}
                                <code className="font-mono">
                                  {req.requestedCidrs.join(", ") || "None"}
                                </code>
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  disabled={selectedIds.length === 0}
                                  onClick={() => {
                                    decideEndpointRequestAudited(
                                      req.id,
                                      "approved_sandbox",
                                      actorName,
                                      noteDraft.trim() ||
                                        "Staged in Sandbox pending mTLS & load verification.",
                                      selectedIds,
                                    );
                                    toast({
                                      title: "Approved for Sandbox",
                                      description: `${req.tenantName} granted Sandbox access on ${selectedIds.length} endpoint(s).`,
                                    });
                                  }}
                                >
                                  Approve Sandbox
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  disabled={selectedIds.length === 0}
                                  onClick={() => {
                                    if (includesCrmSelected) {
                                      setPendingAction({
                                        kind: "approve_crm_request",
                                        request: req,
                                        decision: "approved_production",
                                        approvedEndpointIds: selectedIds,
                                        note: noteDraft.trim() || undefined,
                                      });
                                    } else {
                                      decideEndpointRequestAudited(
                                        req.id,
                                        "approved_production",
                                        actorName,
                                        noteDraft.trim() ||
                                          "Headless Trader Frontend endpoints approved to production.",
                                        selectedIds,
                                      );
                                      toast({
                                        title: "Approved to Production",
                                        description: `${req.tenantName} granted ${selectedIds.length} endpoint(s).`,
                                      });
                                    }
                                  }}
                                >
                                  {includesCrmSelected
                                    ? "Approve Prod (Maker-Checker)"
                                    : "Approve Production"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                                  onClick={() => {
                                    if (!noteDraft.trim()) {
                                      toast({
                                        title: "Rejection reason required",
                                        description:
                                          "Enter a decision note explaining why this request is rejected.",
                                      });
                                      return;
                                    }
                                    decideEndpointRequestAudited(
                                      req.id,
                                      "rejected",
                                      actorName,
                                      noteDraft.trim(),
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
                            </div>
                          </div>
                        ) : req.decidedBy ? (
                          <p className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                            Decided by <strong className="text-foreground">{req.decidedBy}</strong>
                            {req.decisionNote ? ` · ${req.decisionNote}` : ""}
                          </p>
                        ) : null}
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

          {/* ── TAB 4: SECURITY RULES, PERIMETER & VIOLATION TELEMETRY ── */}
          <TabsContent value="security" className="space-y-4">
            {secTenant && activeSecPosture ? (
              <>
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                  <Card className="xl:col-span-8">
                    <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-base">
                          Zero-Trust API Security Rules — {secTenant.tenantName}
                        </CardTitle>
                        <CardDescription>
                          Enforce cryptographic signing, mutual TLS, strict CIDR allowlists, CORS
                          origin pinning, rate ceilings, watermarks, and PII redaction.
                        </CardDescription>
                      </div>
                      <div className="w-full sm:w-56">
                        <Select
                          value={secTenant.tenantId}
                          onValueChange={(id) => setSecTenantId(id)}
                        >
                          <SelectTrigger
                            aria-label="Select tenant for security rules"
                            className="h-8 text-xs"
                          >
                            <SelectValue placeholder="Select prop firm" />
                          </SelectTrigger>
                          <SelectContent>
                            {mergedTenants.map((t) => (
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
                                secTenant.tenantName,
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
                                secTenant.tenantName,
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
                                secTenant.tenantName,
                              )
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                          <div className="pe-3">
                            <p className="text-xs font-medium text-foreground">
                              Auto 401/Replay Circuit Breaker
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Auto-lock token pool on auth anomaly spike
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
                                secTenant.tenantName,
                              )
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border/70 p-3 sm:col-span-2">
                          <div className="pe-3">
                            <p className="text-xs font-medium text-foreground">
                              Anti-Resell Tenant Watermark Header
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Injects cryptographic X-PFaaS-Tenant-Watermark header on every API
                              response to deter unauthorized sub-reselling
                            </p>
                          </div>
                          <Switch
                            aria-label="Anti-resell watermark header"
                            checked={secTenant.security.noResellWatermarkEnforced}
                            disabled={!canManage}
                            onCheckedChange={(checked) =>
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { noResellWatermarkEnforced: checked },
                                actorName,
                                secTenant.tenantName,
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
                                secTenant.tenantName,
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
                              <SelectItem value="strict_masked">
                                Strict Masked (Default)
                              </SelectItem>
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
                                secTenant.tenantName,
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
                              const n = Math.max(
                                5,
                                Math.min(300, Number(e.target.value) || 30),
                              );
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { hmacReplayWindowSec: n },
                                actorName,
                                secTenant.tenantName,
                              );
                            }}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs">Global RPM Cap</Label>
                          <Input
                            type="number"
                            className="h-8 font-mono text-xs"
                            disabled={!canManage}
                            value={secTenant.security.maxRpmGlobal}
                            onChange={(e) => {
                              const n = Math.max(0, Number(e.target.value) || 0);
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { maxRpmGlobal: n },
                                actorName,
                                secTenant.tenantName,
                              );
                            }}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs">CRM Surface RPM Cap</Label>
                          <Input
                            type="number"
                            className="h-8 font-mono text-xs"
                            disabled={!canManage}
                            value={secTenant.security.maxRpmCrm}
                            onChange={(e) => {
                              const n = Math.max(0, Number(e.target.value) || 0);
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { maxRpmCrm: n },
                                actorName,
                                secTenant.tenantName,
                              );
                            }}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs">401/min Circuit Breaker</Label>
                          <Input
                            type="number"
                            className="h-8 font-mono text-xs"
                            disabled={!canManage}
                            value={secTenant.security.max401PerMinuteBeforeLock}
                            onChange={(e) => {
                              const n = Math.max(5, Number(e.target.value) || 30);
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { max401PerMinuteBeforeLock: n },
                                actorName,
                                secTenant.tenantName,
                              );
                            }}
                          />
                        </div>
                      </div>

                      {/* mTLS Certificate Fingerprint */}
                      <div className="space-y-1.5">
                        <Label className="text-xs">
                          Pinned mTLS Client Certificate Fingerprint
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            className="h-8 flex-1 min-w-[240px] font-mono text-xs"
                            placeholder="SHA256:9F:3A:8B:44:C1:0E:7D:21"
                            disabled={!canManage}
                            value={certDraft}
                            onChange={(e) => setCertDraft(e.target.value)}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={!canManage}
                            onClick={() => {
                              const next = certDraft.trim();
                              if (next && !isValidMtlsFingerprint(next)) {
                                toast({
                                  title: "Invalid mTLS fingerprint",
                                  description:
                                    "Use SHA256: followed by at least 8 colon-separated hex pairs.",
                                });
                                return;
                              }
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { mtlsCertFingerprint: next || null },
                                actorName,
                                secTenant.tenantName,
                              );
                              toast({
                                title: next ? "mTLS fingerprint pinned" : "mTLS pin cleared",
                                description: `Updated certificate pin for ${secTenant.tenantName}.`,
                              });
                            }}
                          >
                            Pin Cert
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-8 text-xs"
                            disabled={!canManage}
                            onClick={() => setCertDraft(generateMockMtlsPin())}
                          >
                            Generate Pin
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs"
                            disabled={!canManage || (!certDraft && !secTenant.security.mtlsCertFingerprint)}
                            onClick={() => {
                              setCertDraft("");
                              saveTenantSecurityPolicyAudited(
                                secTenant.tenantId,
                                { mtlsCertFingerprint: null },
                                actorName,
                                secTenant.tenantName,
                              );
                              toast({
                                title: "mTLS pin cleared",
                                description: `Cleared client certificate pin for ${secTenant.tenantName}.`,
                              });
                            }}
                          >
                            Clear Pin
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
                                          secTenant.tenantName,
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
                                          secTenant.tenantName,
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
                              secTenant.tenantName,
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

                {/* Gateway Enforcement & Violation Telemetry Log */}
                <Card>
                  <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">
                        Gateway Enforcement &amp; Violation Telemetry
                      </CardTitle>
                      <CardDescription>
                        Recent policy denials, security violations, and logged simulator dry-runs.
                        Replay any event directly in the Live Policy Simulator.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "all", label: "All Events" },
                          { id: "denied", label: "Denied Only" },
                          { id: "tenant", label: `${secTenant.tenantName}` },
                        ] as const
                      ).map((f) => (
                        <Button
                          key={f.id}
                          size="sm"
                          variant={telemetryFilter === f.id ? "default" : "outline"}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setTelemetryFilter(f.id)}
                        >
                          {f.label}
                        </Button>
                      ))}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {filteredTelemetry.length === 0 ? (
                      <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                        No enforcement events match this filter.
                      </p>
                    ) : (
                      filteredTelemetry.map((evt) => (
                        <div
                          key={evt.id}
                          className="flex flex-col gap-2 rounded-lg border border-border/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant={evt.decision === "DENY" ? "destructive" : "secondary"}
                                className="font-mono text-[10px]"
                              >
                                HTTP {evt.httpStatus}
                              </Badge>
                              <span className="font-mono text-[11px] font-semibold">
                                {evt.method} {evt.path}
                              </span>
                              <span className="text-muted-foreground">· {evt.tenantName}</span>
                              <Badge variant="outline" className="text-[10px]">
                                {evt.source === "simulator_dry_run" ? "Dry-Run" : "Live Gateway"}
                              </Badge>
                            </div>
                            <p className="text-foreground">{evt.summary}</p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                              <span className="font-mono">IP: {evt.sourceIp || "—"}</span>
                              {evt.origin ? (
                                <span className="font-mono">· Origin: {evt.origin}</span>
                              ) : null}
                              {evt.ruleCodes.map((code) => (
                                <Badge key={code} variant="outline" className="font-mono text-[9px]">
                                  {code}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 gap-1 text-xs"
                            onClick={() => replayEventInSimulator(evt)}
                          >
                            <RotateCcw className="h-3 w-3" /> Replay in Simulator
                          </Button>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </TabsContent>

          {/* ── TAB 5: LIVE GATEWAY POLICY SIMULATOR ── */}
          <TabsContent value="simulator" className="space-y-4">
            {/* One-Click Scenario Presets */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/20 p-2.5">
              <span className="me-1 text-[11px] font-semibold text-muted-foreground">
                Quick Scenarios:
              </span>
              {[
                { id: "valid_trader", label: "Valid Headless Trader" },
                { id: "blocked_crm", label: "Blocked Hosted-Only CRM" },
                { id: "cors_spoof", label: "Rival Reseller CORS Spoof" },
                { id: "missing_mtls_ip", label: "Missing mTLS + Rogue IP" },
                { id: "payout_ceiling", label: "Payout Ceiling Breach" },
                { id: "hmac_replay", label: "HMAC Replay Attack" },
              ].map((s) => (
                <Button
                  key={s.id}
                  size="sm"
                  variant="outline"
                  className="h-7 bg-card text-[11px]"
                  onClick={() => applySimPreset(s.id)}
                >
                  {s.label}
                </Button>
              ))}
              <Button
                size="sm"
                variant="secondary"
                className="h-7 text-[11px]"
                onClick={loadSimTenantDefaults}
              >
                Load Tenant Defaults
              </Button>
            </div>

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
                          {mergedTenants.map((t) => (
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
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                  <div>
                    <CardTitle className="text-base">Gateway Enforcement Verdict</CardTitle>
                    <CardDescription>
                      Real-time zero-trust evaluation trace for{" "}
                      <code className="font-mono text-xs">
                        {simEndpoint?.method} {simEndpoint?.path}
                      </code>
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 text-xs"
                    disabled={!canManage}
                    onClick={handleLogDryRun}
                  >
                    Log Dry-Run
                  </Button>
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
                              <strong>
                                {simulationResult.effectiveAccess.replace(/_/g, " ")}
                              </strong>{" "}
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
                            Failed Policy &amp; Security Rules (
                            {simulationResult.failedRules.length})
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

                      {/* Wire-Contract curl Preview */}
                      <div className="space-y-1.5 border-t border-border/60 pt-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-foreground">
                            Wire-Contract Request Preview (curl)
                          </p>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 gap-1 px-2 text-[11px]"
                            onClick={() => {
                              void navigator.clipboard?.writeText(curlSnippet);
                              toast({
                                title: "Copied curl snippet",
                                description: "Includes all active simulator security headers.",
                              });
                            }}
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </Button>
                        </div>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-2.5 font-mono text-[10px] leading-relaxed text-foreground">
                          {curlSnippet}
                        </pre>
                      </div>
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
                  Configure frontend delivery mode, bundle presets, and per-endpoint access rules.
                  Promoting any restricted CRM Back-Office endpoint to Production triggers
                  Two-Operator Maker-Checker review.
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
                          inspectedTenant.tenantName,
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
                              description:
                                "Must be an exact HTTPS origin without path or wildcard.",
                            });
                            return;
                          }
                          changeTenantDeliveryModeAudited(
                            inspectedTenant.tenantId,
                            inspectedTenant.deliveryMode,
                            actorName,
                            domainInput.trim() || null,
                            inspectedTenant.tenantName,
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

                {/* One-Click Bundle Presets */}
                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 text-xs"
                      onClick={() => {
                        applyHeadlessFrontendBundleAudited(
                          inspectedTenant.tenantId,
                          actorName,
                          inspectedTenant.tenantName,
                        );
                        toast({
                          title: "Standard Headless bundle applied",
                          description: `Enabled non-CRM Headless APIs for ${inspectedTenant.tenantName}. CRM stays blocked.`,
                        });
                      }}
                    >
                      Apply Standard Headless Frontend Bundle
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                      onClick={() => {
                        lockAllTenantCrmEndpointsAudited(
                          inspectedTenant.tenantId,
                          actorName,
                          "Manually locked from Tenant Entitlements Drawer.",
                          inspectedTenant.tenantName,
                        );
                        toast({
                          title: "All CRM endpoints locked",
                          description: `Reverted CRM routes to hosted-only for ${inspectedTenant.tenantName}.`,
                        });
                      }}
                    >
                      <Lock className="me-1 h-3.5 w-3.5" /> Lock All CRM Endpoints
                    </Button>
                  </div>
                ) : null}

                {/* 6-Point CRM Unlock Precondition Checklist */}
                <div className="space-y-2 rounded-lg border border-border/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      CRM Unlock Precondition Checklist
                    </p>
                    {canManage && !inspectedTenant.terms.crmAddendumSigned ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px]"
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
                            inspectedTenant.tenantName,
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
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {inspectedCrmChecklist.map((item) => (
                      <div key={item.label} className="flex items-center gap-1.5 text-[11px]">
                        {item.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                        )}
                        <span className={item.ok ? "text-foreground" : "text-muted-foreground"}>
                          {item.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Per-Endpoint Matrix with Expandable Rules Editor */}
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
                        const grant = inspectedTenant.endpointGrants[ep.id];
                        const grantValue = grant?.access ?? effective.access;
                        const isExpanded = expandedEndpointId === ep.id;
                        return (
                          <div
                            key={ep.id}
                            className="space-y-2 rounded-lg border border-border/70 p-3"
                          >
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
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
                                  {ep.globallyDisabled ? (
                                    <Badge variant="destructive" className="text-[10px]">
                                      GLOBALLY LOCKED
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
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => openRuleEditor(inspectedTenant, ep)}
                                >
                                  Rules
                                </Button>
                                <div className="w-36">
                                  <Select
                                    value={grantValue}
                                    disabled={!canManage}
                                    onValueChange={(v) =>
                                      handleGrantChange(
                                        inspectedTenant,
                                        ep,
                                        v as EndpointAccessLevel,
                                      )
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
                            </div>

                            {isExpanded ? (
                              <div className="grid grid-cols-1 gap-2.5 rounded-md border border-border/60 bg-muted/20 p-2.5 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label className="text-[11px]">Custom RPM Cap</Label>
                                  <Input
                                    type="number"
                                    className="h-7 font-mono text-xs"
                                    placeholder={`Default (${ep.defaultRpmCap})`}
                                    disabled={!canManage}
                                    value={ruleRpmDraft}
                                    onChange={(e) => setRuleRpmDraft(e.target.value)}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[11px]">Time-Boxed Expiry Date</Label>
                                  <Input
                                    type="date"
                                    className="h-7 text-xs"
                                    disabled={!canManage}
                                    value={ruleExpiryDraft}
                                    onChange={(e) => setRuleExpiryDraft(e.target.value)}
                                  />
                                </div>
                                <div className="flex items-center justify-between rounded border bg-background px-2.5 py-1.5 sm:col-span-2">
                                  <span className="text-[11px]">
                                    Require X-PFaaS-CoSign-Token Dual-Approval Header
                                  </span>
                                  <Switch
                                    checked={ruleCoSignDraft}
                                    disabled={!canManage}
                                    onCheckedChange={setRuleCoSignDraft}
                                  />
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                  <Label className="text-[11px]">Entitlement Note</Label>
                                  <Input
                                    className="h-7 text-xs"
                                    placeholder="Audit justification or rollout note..."
                                    disabled={!canManage}
                                    value={ruleNoteDraft}
                                    onChange={(e) => setRuleNoteDraft(e.target.value)}
                                  />
                                </div>
                                <div className="flex justify-end gap-1.5 sm:col-span-2">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-xs"
                                    onClick={() => setExpandedEndpointId(null)}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 text-xs"
                                    disabled={!canManage}
                                    onClick={() => handleSaveRuleDetails(inspectedTenant, ep)}
                                  >
                                    Save Rules
                                  </Button>
                                </div>
                              </div>
                            ) : null}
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

      {/* ══ Register New Endpoint Dialog ══ */}
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Register Provider-Managed Endpoint</DialogTitle>
            <DialogDescription>
              Add a new API route to the master catalog. CRM Back-Office endpoints automatically
              default to Blocked (Hosted-Only) with mTLS and CIDR guards enabled.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Method</Label>
                <Select
                  value={regMethod}
                  onValueChange={(v) => setRegMethod(v as ApiEndpointSpec["method"])}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GET">GET</SelectItem>
                    <SelectItem value="POST">POST</SelectItem>
                    <SelectItem value="PATCH">PATCH</SelectItem>
                    <SelectItem value="DELETE">DELETE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-1">
                <Label className="text-xs">Path</Label>
                <Input
                  className="h-8 font-mono text-xs"
                  value={regPath}
                  onChange={(e) => setRegPath(e.target.value)}
                  placeholder="/v2/trader/positions"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Endpoint Title</Label>
              <Input
                className="h-8 text-xs"
                value={regTitle}
                onChange={(e) => setRegTitle(e.target.value)}
                placeholder="Open Positions & Margin Snapshot"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Surface</Label>
                <Select
                  value={regSurface}
                  onValueChange={(v) => {
                    const s = v as ApiSurfaceCategory;
                    setRegSurface(s);
                    if (s === "crm_backoffice") {
                      setRegHostedDefault(true);
                      setRegDefaultAccess("blocked");
                      setRegCrmAddendum(true);
                      setRegMtls(true);
                      setRegIpAllowlist(true);
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SURFACE_LABELS) as ApiSurfaceCategory[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {SURFACE_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Risk Tier</Label>
                <Select
                  value={regRisk}
                  onValueChange={(v) => setRegRisk(v as ApiEndpointSpec["riskTier"])}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="critical">Critical</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Default RPM</Label>
                <Input
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={regRpm}
                  onChange={(e) => setRegRpm(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Default Access Level</Label>
              <Select
                value={regSurface === "crm_backoffice" ? "blocked" : regDefaultAccess}
                disabled={regSurface === "crm_backoffice"}
                onValueChange={(v) => setRegDefaultAccess(v as EndpointAccessLevel)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="blocked">Blocked (Default-Deny)</SelectItem>
                  <SelectItem value="sandbox_only">Sandbox Only</SelectItem>
                  <SelectItem value="read_only">Read-Only</SelectItem>
                  <SelectItem value="production_allowed">Production Allowed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Provider Hosted Default</span>
                <Switch checked={regHostedDefault} onCheckedChange={setRegHostedDefault} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Requires CRM Addendum</span>
                <Switch checked={regCrmAddendum} onCheckedChange={setRegCrmAddendum} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Requires mTLS</span>
                <Switch checked={regMtls} onCheckedChange={setRegMtls} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Requires HMAC</span>
                <Switch checked={regHmac} onCheckedChange={setRegHmac} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Requires Idempotency</span>
                <Switch checked={regIdempotency} onCheckedChange={setRegIdempotency} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Requires IP CIDR</span>
                <Switch checked={regIpAllowlist} onCheckedChange={setRegIpAllowlist} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Exposes PII</span>
                <Switch checked={regExposesPii} onCheckedChange={setRegExposesPii} />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Payout Execution Cap</span>
                <Switch checked={regIsPayout} onCheckedChange={setRegIsPayout} />
              </label>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Textarea
                rows={2}
                className="text-xs"
                value={regDesc}
                onChange={(e) => setRegDesc(e.target.value)}
                placeholder="Describe what this endpoint exposes or mutates..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleRegisterEndpoint}>
              Register Endpoint
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ Edit Endpoint Policy & Global Kill-Switch Sheet ══ */}
      <Sheet
        open={Boolean(editedEndpoint)}
        onOpenChange={(open) => {
          if (!open) setEditEndpointId(null);
        }}
      >
        <SheetContent className="sm:max-w-lg">
          {editedEndpoint ? (
            <>
              <SheetHeader>
                <SheetTitle>
                  {editedEndpoint.method} {editedEndpoint.path}
                </SheetTitle>
                <SheetDescription>{editedEndpoint.title}</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
                {!canManage ? <DrawerReadOnlyNotice /> : null}

                {/* Global Emergency Kill-Switch */}
                <div className="space-y-2.5 rounded-lg border border-rose-500/40 bg-rose-500/5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                        Global Emergency Kill-Switch
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Overrides every tenant grant and returns HTTP 403 immediately.
                      </p>
                    </div>
                    <Switch
                      aria-label="Global endpoint kill switch"
                      checked={Boolean(editedEndpoint.globallyDisabled)}
                      disabled={!canManage}
                      onCheckedChange={(checked) => {
                        updateCatalogEndpointSpecAudited(
                          editedEndpoint.id,
                          {
                            globallyDisabled: checked,
                            disabledReason: checked
                              ? epLockReasonDraft.trim() || "Emergency maintenance lock"
                              : undefined,
                          },
                          actorName,
                        );
                        toast({
                          title: checked
                            ? "Endpoint globally locked"
                            : "Global lock lifted",
                          description: `${editedEndpoint.path} ${checked ? "blocked" : "re-enabled"} across all tenants.`,
                        });
                      }}
                    />
                  </div>
                  <Input
                    className="h-8 text-xs"
                    placeholder="Advisory / maintenance reason..."
                    disabled={!canManage}
                    value={epLockReasonDraft}
                    onChange={(e) => setEpLockReasonDraft(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Provider Default Access</Label>
                    <Select
                      value={editedEndpoint.defaultAccess}
                      disabled={!canManage}
                      onValueChange={(v) =>
                        updateCatalogEndpointSpecAudited(
                          editedEndpoint.id,
                          { defaultAccess: v as EndpointAccessLevel },
                          actorName,
                        )
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="blocked">Blocked</SelectItem>
                        <SelectItem value="sandbox_only">Sandbox Only</SelectItem>
                        <SelectItem value="read_only">Read-Only</SelectItem>
                        <SelectItem value="production_allowed">Production</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Default RPM Cap</Label>
                    <Input
                      type="number"
                      className="h-8 font-mono text-xs"
                      disabled={!canManage}
                      value={editedEndpoint.defaultRpmCap}
                      onChange={(e) =>
                        updateCatalogEndpointSpecAudited(
                          editedEndpoint.id,
                          { defaultRpmCap: Math.max(1, Number(e.target.value) || 60) },
                          actorName,
                        )
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      ["providerHostedByDefault", "Hosted CRM Default"],
                      ["requiresCrmAddendum", "CRM Addendum"],
                      ["requiresMtls", "Require mTLS"],
                      ["requiresHmac", "Require HMAC"],
                      ["requiresIdempotency", "Require Idempotency"],
                      ["requiresIpAllowlist", "Require IP CIDR"],
                      ["exposesPii", "Exposes PII"],
                      ["isPayoutExecution", "Payout Execution Cap"],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between rounded border px-2.5 py-2"
                    >
                      <span>{label}</span>
                      <Switch
                        checked={Boolean(editedEndpoint[key])}
                        disabled={!canManage}
                        onCheckedChange={(checked) =>
                          updateCatalogEndpointSpecAudited(
                            editedEndpoint.id,
                            { [key]: checked },
                            actorName,
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              </SheetBody>
              <SheetFooter>
                <Button variant="outline" size="sm" onClick={() => setEditEndpointId(null)}>
                  Done
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Verify / Manage Tenant T&C Dialog ══ */}
      <Dialog
        open={Boolean(termsDialogTenant)}
        onOpenChange={(open) => {
          if (!open) setTermsDialogTenantId(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {termsDialogTenant ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Manage Legal Terms — {termsDialogTenant.tenantName}
                </DialogTitle>
                <DialogDescription>
                  Verify API Terms &amp; Conditions ({CURRENT_API_TOS_VERSION}) and record signed
                  CRM / GDPR addenda.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-1">
                <div className="space-y-1">
                  <Label className="text-xs">API Terms Status</Label>
                  <Select
                    value={termsStatusDraft}
                    onValueChange={(v) => setTermsStatusDraft(v as ApiTermsStatus)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_signed">Not Signed</SelectItem>
                      <SelectItem value="pending_verification">Pending Verification</SelectItem>
                      <SelectItem value="signed_active">Signed Active</SelectItem>
                      <SelectItem value="expired">Expired</SelectItem>
                      <SelectItem value="suspended_violation">Suspended (Violation)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <label className="flex items-center justify-between rounded border px-3 py-2">
                    <span>CRM Addendum Signed ({CURRENT_CRM_ADDENDUM_VERSION})</span>
                    <Switch
                      checked={termsCrmAddendumDraft}
                      onCheckedChange={setTermsCrmAddendumDraft}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded border px-3 py-2">
                    <span>GDPR / CCPA DPA Signed</span>
                    <Switch checked={termsDpaDraft} onCheckedChange={setTermsDpaDraft} />
                  </label>
                  <label className="flex items-center justify-between rounded border px-3 py-2">
                    <span>Anti-Resell / Rival White-Label Attested</span>
                    <Switch
                      checked={termsNoResellDraft}
                      onCheckedChange={setTermsNoResellDraft}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory Name</Label>
                    <Input
                      className="h-8 text-xs"
                      value={termsSignatoryDraft}
                      onChange={(e) => setTermsSignatoryDraft(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory Title</Label>
                    <Input
                      className="h-8 text-xs"
                      value={termsTitleDraft}
                      onChange={(e) => setTermsTitleDraft(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5">
                  <p className="text-[11px] font-semibold">Accepted Legal Clauses</p>
                  {API_TERMS_CLAUSES.map((clause) => (
                    <label
                      key={clause.id}
                      className="flex cursor-pointer items-center gap-2 text-xs"
                    >
                      <Checkbox
                        checked={termsClausesDraft.includes(clause.id)}
                        onCheckedChange={() =>
                          setTermsClausesDraft((prev) =>
                            prev.includes(clause.id)
                              ? prev.filter((x) => x !== clause.id)
                              : [...prev, clause.id],
                          )
                        }
                      />
                      <span>{clause.title}</span>
                    </label>
                  ))}
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setTermsDialogTenantId(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    saveTenantTermsStatusAudited(
                      termsDialogTenant.tenantId,
                      {
                        status: termsStatusDraft,
                        tosVersion: CURRENT_API_TOS_VERSION,
                        crmAddendumSigned: termsCrmAddendumDraft,
                        crmAddendumVersion: termsCrmAddendumDraft
                          ? CURRENT_CRM_ADDENDUM_VERSION
                          : null,
                        dpaGdprSigned: termsDpaDraft,
                        noSubResellAttested: termsNoResellDraft,
                        signatoryName: termsSignatoryDraft.trim() || null,
                        signatoryTitle: termsTitleDraft.trim() || null,
                        acceptedClauseIds: termsClausesDraft,
                        signedAt:
                          termsStatusDraft === "signed_active"
                            ? new Date().toISOString()
                            : termsDialogTenant.terms.signedAt,
                        violationReason:
                          termsStatusDraft === "suspended_violation"
                            ? termsDialogTenant.terms.violationReason ?? "Compliance suspension"
                            : undefined,
                      },
                      actorName,
                      termsDialogTenant.tenantName,
                    );
                    toast({
                      title: "Legal record updated",
                      description: `Saved T&C & Addendum state for ${termsDialogTenant.tenantName}.`,
                    });
                    setTermsDialogTenantId(null);
                  }}
                >
                  Save Legal Record
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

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
                  : pendingAction.kind === "global_endpoint_lock"
                    ? "headless_api.global_endpoint_lock"
                    : "headless_api.unmask_pii_dpa"
          }
          title={
            pendingAction.kind === "unlock_crm_endpoint"
              ? `Unlock Restricted CRM Endpoint (${pendingAction.endpoint.path})`
              : pendingAction.kind === "approve_crm_request"
                ? `Approve Production CRM API Request (${pendingAction.request.id})`
                : pendingAction.kind === "suspend_tos_breach"
                  ? `Suspend API Access for T&C Violation (${pendingAction.tenant.tenantName})`
                  : pendingAction.kind === "global_endpoint_lock"
                    ? `Globally Lock Endpoint (${pendingAction.endpoint.path})`
                    : `Grant Unmasked PII Access Under GDPR DPA (${pendingAction.tenant.tenantName})`
          }
          consequence={
            pendingAction.kind === "unlock_crm_endpoint"
              ? `Granting production access to provider-hosted CRM endpoint ${pendingAction.endpoint.method} ${pendingAction.endpoint.path} for ${pendingAction.tenant.tenantName} requires two-operator Maker-Checker approval.`
              : pendingAction.kind === "approve_crm_request"
                ? `Approving ${pendingAction.request.id} unlocks ${pendingAction.approvedEndpointIds.length} endpoint(s) (including restricted CRM APIs) for ${pendingAction.request.tenantName}.`
                : pendingAction.kind === "suspend_tos_breach"
                  ? `Immediately blocks all Headless & CRM API calls (HTTP 451) for ${pendingAction.tenant.tenantName} due to Terms & Conditions breach.`
                  : pendingAction.kind === "global_endpoint_lock"
                    ? `Locks ${pendingAction.endpoint.path} globally across every tenant.`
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
                    `Endpoints: ${pendingAction.approvedEndpointIds.join(", ")}`,
                  ]
                : pendingAction.kind === "suspend_tos_breach"
                  ? [
                      `Tenant: ${pendingAction.tenant.tenantName}`,
                      "All custom frontend & CRM API tokens immediately return HTTP 451",
                      "Syncs incident alert to Prop Firm Admin console",
                    ]
                  : pendingAction.kind === "global_endpoint_lock"
                    ? [`Endpoint: ${pendingAction.endpoint.path}`, pendingAction.reason]
                    : [
                        `Tenant: ${pendingAction.tenant.tenantName}`,
                        "Raw email, phone, and KYC artifacts returned on authorized CRM reads",
                        "All PII reads logged to immutable audit trail",
                      ]
          }
          confirmPhrase={
            pendingAction.kind === "suspend_tos_breach"
              ? pendingAction.tenant.tenantName
              : undefined
          }
          beforeState={
            pendingAction.kind === "unlock_crm_endpoint"
              ? {
                  tenant: pendingAction.tenant.tenantName,
                  endpoint: pendingAction.endpoint.path,
                  access: resolveEffectiveEndpointAccess(
                    pendingAction.tenant,
                    pendingAction.endpoint,
                  ).access,
                }
              : pendingAction.kind === "approve_crm_request"
                ? {
                    requestId: pendingAction.request.id,
                    status: pendingAction.request.status,
                    requestedCount: pendingAction.request.requestedEndpointIds.length,
                  }
                : pendingAction.kind === "suspend_tos_breach"
                  ? {
                      tenant: pendingAction.tenant.tenantName,
                      termsStatus: pendingAction.tenant.terms.status,
                    }
                  : pendingAction.kind === "global_endpoint_lock"
                    ? {
                        endpoint: pendingAction.endpoint.path,
                        globallyDisabled: Boolean(pendingAction.endpoint.globallyDisabled),
                      }
                    : {
                        tenant: pendingAction.tenant.tenantName,
                        piiMaskingMode: pendingAction.tenant.security.piiMaskingMode,
                      }
          }
          afterState={
            pendingAction.kind === "unlock_crm_endpoint"
              ? {
                  tenant: pendingAction.tenant.tenantName,
                  endpoint: pendingAction.endpoint.path,
                  access: pendingAction.access,
                  requireDualApprovalHeader: Boolean(pendingAction.requireDualApprovalHeader),
                }
              : pendingAction.kind === "approve_crm_request"
                ? {
                    requestId: pendingAction.request.id,
                    status: pendingAction.decision,
                    approvedCount: pendingAction.approvedEndpointIds.length,
                  }
                : pendingAction.kind === "suspend_tos_breach"
                  ? {
                      tenant: pendingAction.tenant.tenantName,
                      termsStatus: "suspended_violation",
                      httpResponse: 451,
                    }
                  : pendingAction.kind === "global_endpoint_lock"
                    ? {
                        endpoint: pendingAction.endpoint.path,
                        globallyDisabled: true,
                      }
                    : {
                        tenant: pendingAction.tenant.tenantName,
                        piiMaskingMode: "unmasked_dpa_approved",
                      }
          }
          detail={`Headless & CRM API Governance · ${
            pendingAction.kind === "approve_crm_request"
              ? pendingAction.request.tenantName
              : pendingAction.kind === "global_endpoint_lock"
                ? pendingAction.endpoint.path
                : pendingAction.tenant.tenantName
          }`}
          requireReason
          twoOperator
          tenantId={
            pendingAction.kind === "approve_crm_request"
              ? pendingAction.request.tenantId
              : pendingAction.kind === "global_endpoint_lock"
                ? undefined
                : pendingAction.tenant.tenantId
          }
          approvalPayload={
            pendingAction.kind === "unlock_crm_endpoint"
              ? {
                  tenantId: pendingAction.tenant.tenantId,
                  endpointId: pendingAction.endpoint.id,
                  access: pendingAction.access,
                  customRpmCap: pendingAction.customRpmCap,
                  requireDualApprovalHeader: pendingAction.requireDualApprovalHeader,
                  expiresAt: pendingAction.expiresAt,
                }
              : pendingAction.kind === "approve_crm_request"
                ? {
                    requestId: pendingAction.request.id,
                    decision: pendingAction.decision,
                    approvedEndpointIds: pendingAction.approvedEndpointIds,
                    note: pendingAction.note,
                  }
                : pendingAction.kind === "suspend_tos_breach"
                  ? {
                      tenantId: pendingAction.tenant.tenantId,
                      reason: "Terms & Conditions breach (sub-reselling / security violation)",
                    }
                  : pendingAction.kind === "global_endpoint_lock"
                    ? {
                        endpointId: pendingAction.endpoint.id,
                        reason: pendingAction.reason,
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
              description:
                "A second operator must approve this high-impact API governance action in Approval Center.",
            });
          }}
        />
      ) : null}
    </Page>
  );
}
