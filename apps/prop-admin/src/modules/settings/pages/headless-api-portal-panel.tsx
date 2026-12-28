"use client";

/**
 * Prop Firm Admin — Headless Frontend & Provider-Governed CRM API Portal.
 *
 * Synced live with Platform Super Admin's Headless & CRM API Governance
 * via `@pfaas/platform-core`. Lets prop firms inspect which custom-frontend
 * endpoints are granted, see why CRM endpoints are blocked by provider
 * default, inspect active security perimeter & posture findings, review
 * signed Terms & Conditions clauses, view copyable curl/TypeScript integration
 * snippets per endpoint, and submit formal unlock requests.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  API_TERMS_CLAUSES,
  CURRENT_API_TOS_VERSION,
  CURRENT_CRM_ADDENDUM_VERSION,
  computeSecurityPostureScore,
  getHeadlessApiGovernanceVersion,
  getTenantHeadlessApiProfile,
  isValidCorsOrigin,
  isValidIpv4Cidr,
  readHeadlessApiGovernance,
  resolveEffectiveEndpointAccess,
  submitEndpointAccessRequest,
  subscribeHeadlessApiGovernance,
  type ApiEndpointSpec,
  type ApiSurfaceCategory,
  type FrontendDeliveryMode,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Copy,
  FileCheck2,
  Globe,
  Lock,
  Send,
  ShieldCheck,
} from "lucide-react";

const SURFACE_LABELS: Record<ApiSurfaceCategory, string> = {
  trader_frontend: "Trader Frontend (Headless)",
  storefront_checkout: "Storefront & Checkout",
  risk_telemetry: "Risk Telemetry",
  webhooks_events: "Webhooks & Events",
  crm_backoffice: "CRM Back-Office (Provider Restricted)",
};

const DELIVERY_LABELS: Record<FrontendDeliveryMode, string> = {
  white_label_hosted: "White-Label Hosted",
  hybrid_headless_trader: "Hybrid Headless Frontend",
  full_headless_with_crm: "Full Headless + CRM API",
};

function buildCurlSnippet(
  ep: ApiEndpointSpec,
  origin: string,
  requireDualApproval: boolean,
): string {
  const path = ep.path.replace(":id", "acct_1024").replace(":traderId", "tr_8821");
  const lines = [`curl -X ${ep.method} "https://api.pfaas-gateway.net${path}"`];
  if (ep.requiresMtls) lines.push(`  --cert client-mtls.pem --key client-mtls.key`);
  lines.push(`  -H "Authorization: Bearer $PFAAS_API_TOKEN"`);
  if (origin && (ep.surface === "trader_frontend" || ep.surface === "storefront_checkout")) {
    lines.push(`  -H "Origin: ${origin}"`);
  }
  if (ep.requiresHmac) {
    lines.push(`  -H "X-PFaaS-Timestamp: $(date +%s)"`);
    lines.push(`  -H "X-PFaaS-Signature: sha256=$HMAC_SIG"`);
  }
  if (ep.requiresIdempotency) {
    lines.push(`  -H "Idempotency-Key: $(uuidgen)"`);
  }
  if (requireDualApproval) {
    lines.push(`  -H "X-PFaaS-CoSign-Token: $COSIGN_TOKEN"`);
  }
  if (ep.isWriteOperation) {
    lines.push(`  -H "Content-Type: application/json" \\`);
    lines.push(`  -d '{}'`);
  }
  return lines.join(" \\\n").replace("\\\n  -d '{}'", "\n  -d '{}'");
}

function buildFetchSnippet(
  ep: ApiEndpointSpec,
  requireDualApproval: boolean,
): string {
  const path = ep.path.replace(":id", "acct_1024").replace(":traderId", "tr_8821");
  const headers: string[] = [`  Authorization: \`Bearer \${process.env.PFAAS_API_TOKEN}\`,`];
  if (ep.requiresHmac) {
    headers.push(`  "X-PFaaS-Timestamp": String(Math.floor(Date.now() / 1000)),`);
    headers.push(`  "X-PFaaS-Signature": signPayload(body),`);
  }
  if (ep.requiresIdempotency) {
    headers.push(`  "Idempotency-Key": crypto.randomUUID(),`);
  }
  if (requireDualApproval) {
    headers.push(`  "X-PFaaS-CoSign-Token": coSignToken,`);
  }
  if (ep.isWriteOperation) {
    headers.push(`  "Content-Type": "application/json",`);
  }
  return [
    `const res = await fetch("https://api.pfaas-gateway.net${path}", {`,
    `  method: "${ep.method}",`,
    `  headers: {`,
    ...headers.map((h) => `  ${h}`),
    `  },`,
    ...(ep.isWriteOperation ? [`  body: JSON.stringify(payload),`] : []),
    `});`,
    `const data = await res.json();`,
  ].join("\n");
}

export function HeadlessApiPortalPanel() {
  const { tenant, user } = usePlatform();
  const tenantId = tenant?.id ?? "tenant-alpha";
  const tenantName = tenant?.name ?? "Alpha Capital";
  const actorName = user?.name ?? "Prop Firm Admin";

  const version = useSyncExternalStore(
    subscribeHeadlessApiGovernance,
    getHeadlessApiGovernanceVersion,
    () => 0,
  );

  const state = useMemo(() => {
    void version;
    return readHeadlessApiGovernance();
  }, [version]);

  const profile = useMemo(
    () => getTenantHeadlessApiProfile(tenantId, tenantName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tenantId, tenantName, version],
  );

  const posture = useMemo(() => computeSecurityPostureScore(profile), [profile]);
  const myRequests = useMemo(
    () => state.requests.filter((r) => r.tenantId === tenantId),
    [state.requests, tenantId],
  );

  const [surfaceFilter, setSurfaceFilter] = useState<"all" | ApiSurfaceCategory>("all");
  const [inspectEndpoint, setInspectEndpoint] = useState<ApiEndpointSpec | null>(null);
  const [showClauses, setShowClauses] = useState(false);

  // Request Access Dialog
  const [reqOpen, setReqOpen] = useState(false);
  const [reqMode, setReqMode] = useState<FrontendDeliveryMode>("hybrid_headless_trader");
  const [reqEndpoints, setReqEndpoints] = useState<string[]>([
    "ep-trader-auth",
    "ep-trader-accounts",
    "ep-trader-objectives",
  ]);
  const [reqOrigin, setReqOrigin] = useState(
    profile.customFrontendDomain ?? "https://portal.mypropfirm.com",
  );
  const [reqCidrsText, setReqCidrsText] = useState(
    profile.security.allowedIpCidrs.join(", ") || "198.51.100.10/32",
  );
  const [reqJustification, setReqJustification] = useState("");
  const [reqSignatory, setReqSignatory] = useState(actorName);
  const [reqTitle, setReqTitle] = useState("Chief Technology Officer");
  const [acceptedClauses, setAcceptedClauses] = useState<string[]>([
    "clause-no-resell",
    "clause-disclosures",
    "clause-security-posture",
  ]);

  const filteredEndpoints = useMemo(
    () =>
      state.catalog.filter(
        (ep) => surfaceFilter === "all" || ep.surface === surfaceFilter,
      ),
    [state.catalog, surfaceFilter],
  );

  const counts = useMemo(() => {
    let activeTotal = 0;
    let activeCrm = 0;
    let totalCrm = 0;
    for (const ep of state.catalog) {
      const res = resolveEffectiveEndpointAccess(profile, ep);
      if (res.access !== "blocked") activeTotal += 1;
      if (ep.surface === "crm_backoffice") {
        totalCrm += 1;
        if (res.access !== "blocked") activeCrm += 1;
      }
    }
    return { activeTotal, activeCrm, totalCrm };
  }, [state.catalog, profile]);

  const toggleEndpointSelection = (id: string) => {
    setReqEndpoints((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleClause = (id: string) => {
    setAcceptedClauses((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmitRequest = () => {
    const cidrs = reqCidrsText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (reqEndpoints.length === 0) {
      toast({
        title: "Select at least one endpoint",
        description: "Choose the Headless or CRM endpoints your frontend/backend requires.",
        variant: "destructive",
      });
      return;
    }
    if (!isValidCorsOrigin(reqOrigin)) {
      toast({
        title: "Invalid HTTPS Origin",
        description:
          'Enter an exact HTTPS origin without path or wildcard (e.g. "https://portal.firm.com").',
        variant: "destructive",
      });
      return;
    }
    const wantsCrm =
      reqMode === "full_headless_with_crm" ||
      reqEndpoints.some((id) => id.startsWith("ep-crm-"));

    if (wantsCrm && (cidrs.length === 0 || cidrs.some((c) => !isValidIpv4Cidr(c)))) {
      toast({
        title: "Valid static IPv4 CIDR required for CRM APIs",
        description:
          'Provide valid CIDR ranges (e.g. "198.51.100.10/32") to request CRM endpoints.',
        variant: "destructive",
      });
      return;
    }
    const requiredClauses = API_TERMS_CLAUSES.filter(
      (c) => c.appliesTo === "all_api" || wantsCrm,
    );
    const missingClause = requiredClauses.find((c) => !acceptedClauses.includes(c.id));
    if (missingClause) {
      toast({
        title: "Terms & Conditions acceptance required",
        description: `Accept "${missingClause.title}" before submitting your API request.`,
        variant: "destructive",
      });
      return;
    }
    if (reqJustification.trim().length < 12 || !reqSignatory.trim()) {
      toast({
        title: "Missing business justification or signatory",
        description: "Provide a concise architectural justification and legal signatory name.",
        variant: "destructive",
      });
      return;
    }

    const created = submitEndpointAccessRequest({
      tenantId,
      tenantName,
      requestedDeliveryMode: wantsCrm ? "full_headless_with_crm" : reqMode,
      requestedEndpointIds: reqEndpoints,
      requestedOrigin: reqOrigin,
      requestedCidrs: cidrs,
      businessJustification: reqJustification,
      acceptedClauseIds: acceptedClauses,
      signatoryName: reqSignatory,
      signatoryTitle: reqTitle || "Authorized Officer",
      submittedBy: actorName,
    });

    recordAudit({
      action: "headless_api.access_requested",
      entity: "api-entitlement",
      entityId: created.id,
      summary: `Requested ${created.requestedDeliveryMode} with ${created.requestedEndpointIds.length} endpoint(s).`,
      severity: wantsCrm ? "warning" : "info",
      module: "settings",
    });

    toast({
      title: `API Access Request Submitted (${created.id})`,
      description:
        "Sent to the Platform Provider for Terms & Conditions and security verification.",
    });
    setReqOpen(false);
    setReqJustification("");
  };

  const columns: Column<ApiEndpointSpec>[] = [
    {
      key: "endpoint",
      header: "Endpoint",
      sortValue: (e) => e.path,
      cell: (e) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px]">
              {e.method}
            </Badge>
            <code className="font-mono text-xs font-medium text-foreground">{e.path}</code>
            {e.globallyDisabled ? (
              <Badge variant="destructive" className="text-[9px]">
                LOCKED
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{e.title}</p>
        </div>
      ),
    },
    {
      key: "surface",
      header: "Surface",
      sortValue: (e) => e.surface,
      cell: (e) => (
        <Badge
          variant="outline"
          className={cn(
            "text-[10px]",
            e.surface === "crm_backoffice"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "border-border bg-muted/40",
          )}
        >
          {SURFACE_LABELS[e.surface]}
        </Badge>
      ),
    },
    {
      key: "access",
      header: "Effective Status",
      sortValue: (e) => resolveEffectiveEndpointAccess(profile, e).access,
      cell: (e) => {
        const res = resolveEffectiveEndpointAccess(profile, e);
        const tone =
          res.access === "production_allowed"
            ? "success"
            : res.access === "sandbox_only"
              ? "warning"
              : res.access === "read_only"
                ? "info"
                : "danger";
        return (
          <div className="space-y-0.5">
            <StatusBadge tone={tone}>{res.access.replace(/_/g, " ")}</StatusBadge>
            <p className="max-w-xs truncate text-[10px] text-muted-foreground" title={res.reason}>
              {res.reason}
            </p>
          </div>
        );
      },
    },
    {
      key: "security",
      header: "Required Security Headers",
      cell: (e) => (
        <div className="flex flex-wrap gap-1">
          {e.requiresMtls ? (
            <Badge variant="outline" className="text-[10px]">
              mTLS
            </Badge>
          ) : null}
          {e.requiresHmac ? (
            <Badge variant="outline" className="text-[10px]">
              HMAC-SHA256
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
              className="border-amber-500/30 text-[10px] text-amber-800 dark:text-amber-300"
            >
              PII ({profile.security.piiMaskingMode.replace(/_/g, " ")})
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "rpm",
      header: "RPM Cap",
      sortValue: (e) => resolveEffectiveEndpointAccess(profile, e).effectiveRpm,
      cell: (e) => {
        const rpm = resolveEffectiveEndpointAccess(profile, e).effectiveRpm;
        return (
          <span className="font-mono text-xs tabular-nums">
            {rpm > 0 ? `${rpm}/m` : "—"}
          </span>
        );
      },
    },
  ];

  const inspectedAccess = inspectEndpoint
    ? resolveEffectiveEndpointAccess(profile, inspectEndpoint)
    : null;
  const inspectedGrant = inspectEndpoint
    ? profile.endpointGrants[inspectEndpoint.id]
    : undefined;

  return (
    <div className="space-y-4">
      {/* White-Label -> Headless Migration Banner */}
      {profile.deliveryMode === "white_label_hosted" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-sky-900 dark:text-sky-200">
            <p className="font-semibold">
              Building your own custom Trader Portal or Checkout?
            </p>
            <p className="text-sky-800/90 dark:text-sky-300/90">
              Your firm is currently on White-Label Hosted delivery. Request Hybrid Headless API
              access to build a fully custom frontend while keeping Provider-Hosted CRM security.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 shrink-0 gap-1 border-sky-600/40 bg-background text-xs"
            onClick={() => {
              setReqMode("hybrid_headless_trader");
              setReqOpen(true);
            }}
          >
            Request Headless Mode <ArrowRight className="h-3 w-3" />
          </Button>
        </div>
      ) : null}

      {/* Summary & Action Header */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Delivery Mode</span>
              <Globe className="h-3.5 w-3.5 text-sky-600" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-foreground">
              {DELIVERY_LABELS[profile.deliveryMode]}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
              {profile.customFrontendDomain ?? "Provider white-label UI"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Allowed Endpoints</span>
              <Code2 className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-foreground">
              {counts.activeTotal}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                / {state.catalog.length}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              CRM Back-Office: {counts.activeCrm} / {counts.totalCrm} unlocked
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>API Terms &amp; Addendum</span>
              <FileCheck2 className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge
                tone={
                  profile.terms.status === "signed_active"
                    ? "success"
                    : profile.terms.status === "suspended_violation"
                      ? "danger"
                      : "warning"
                }
              >
                {profile.terms.status.replace(/_/g, " ")}
              </StatusBadge>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {profile.terms.crmAddendumSigned
                ? `${CURRENT_CRM_ADDENDUM_VERSION} active`
                : "CRM Addendum not signed"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Security Posture</span>
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-foreground">
              Grade {posture.grade}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({posture.score}/100)
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {profile.security.allowedIpCidrs.length} CIDRs ·{" "}
              {profile.security.allowedCorsOrigins.length} CORS origins
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Suspended Notice if violated */}
      {profile.terms.status === "suspended_violation" ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-800 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">API Access Suspended by Platform Provider (HTTP 451)</p>
            <p className="mt-0.5">
              {profile.terms.violationReason ??
                "Terms & Conditions breach detected. Contact Platform Compliance to remediate."}
            </p>
          </div>
        </div>
      ) : null}

      {/* Active Security Perimeter & Posture Findings */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Active Security Perimeter (Read-Only)</CardTitle>
            <CardDescription className="text-xs">
              Provider-enforced gateway rules applied to all API calls from your custom frontends
              and servers.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            <div className="rounded-md border border-border/60 p-2.5">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Pinned CORS Origins
              </p>
              <p className="mt-1 font-mono text-[11px] break-all">
                {profile.security.allowedCorsOrigins.length > 0
                  ? profile.security.allowedCorsOrigins.join(", ")
                  : "None pinned"}
              </p>
            </div>
            <div className="rounded-md border border-border/60 p-2.5">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Allowlisted Server CIDRs
              </p>
              <p className="mt-1 font-mono text-[11px] break-all">
                {profile.security.allowedIpCidrs.length > 0
                  ? profile.security.allowedIpCidrs.join(", ")
                  : "None (CRM blocked)"}
              </p>
            </div>
            <div className="rounded-md border border-border/60 p-2.5">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                mTLS Client Cert Pin
              </p>
              <p className="mt-1 truncate font-mono text-[11px]">
                {profile.security.mtlsCertFingerprint ?? "Not enrolled"}
              </p>
            </div>
            <div className="rounded-md border border-border/60 p-2.5">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                HMAC Window · Payout Cap · PII
              </p>
              <p className="mt-1 font-mono text-[11px]">
                {profile.security.hmacReplayWindowSec}s · $
                {profile.security.maxPayoutApiSingleCallUsd.toLocaleString()} ·{" "}
                {profile.security.piiMaskingMode.replace(/_/g, " ")}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Security Remediation Checklist</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {posture.findings.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Your API perimeter meets all zero-trust requirements.
              </div>
            ) : (
              posture.findings.map((f, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "flex items-start gap-2 rounded-md border p-2 text-[11px]",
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
          </CardContent>
        </Card>
      </div>

      {/* Provider-Governed Endpoint Matrix */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Headless Frontend &amp; Restricted CRM Endpoint Entitlements
            </CardTitle>
            <CardDescription>
              Click any row to inspect required security headers and copy curl / TypeScript
              integration snippets. Provider-hosted CRM endpoints remain locked until approved
              under {CURRENT_CRM_ADDENDUM_VERSION}.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-52">
              <Select
                value={surfaceFilter}
                onValueChange={(v) => setSurfaceFilter(v as "all" | ApiSurfaceCategory)}
              >
                <SelectTrigger aria-label="Filter endpoint surface" className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Surfaces ({state.catalog.length})</SelectItem>
                  {(Object.keys(SURFACE_LABELS) as ApiSurfaceCategory[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {SURFACE_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setReqOpen(true)}>
              <Send className="h-3.5 w-3.5" /> Request Headless / CRM Access
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={filteredEndpoints}
            rowKey={(e) => e.id}
            searchableText={(e) => `${e.method} ${e.path} ${e.title} ${e.description}`}
            pageSize={10}
            emptyTitle="No endpoints match filter"
            onRowClick={(e) => setInspectEndpoint(e)}
          />
        </CardContent>
      </Card>

      {/* Signed Legal Terms & Clauses Summary */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-sm">
              Legal Terms &amp; Conditions ({profile.terms.tosVersion})
            </CardTitle>
            <CardDescription className="text-xs">
              {profile.terms.signatoryName
                ? `Signed by ${profile.terms.signatoryName} (${profile.terms.signatoryTitle ?? "Officer"})`
                : "No authorized signatory recorded"}{" "}
              · GDPR DPA: {profile.terms.dpaGdprSigned ? "Signed" : "Pending"} · CRM Addendum:{" "}
              {profile.terms.crmAddendumSigned ? "Signed" : "Not signed"}
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={() => setShowClauses((v) => !v)}
          >
            {showClauses ? "Hide Clauses" : `View Clauses (${profile.terms.acceptedClauseIds.length}/${API_TERMS_CLAUSES.length})`}
          </Button>
        </CardHeader>
        {showClauses ? (
          <CardContent className="space-y-2">
            {API_TERMS_CLAUSES.map((clause) => {
              const accepted = profile.terms.acceptedClauseIds.includes(clause.id);
              return (
                <div
                  key={clause.id}
                  className="flex items-start justify-between gap-2 rounded-md border border-border/60 p-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-foreground">{clause.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{clause.summary}</p>
                  </div>
                  <Badge
                    variant={accepted ? "secondary" : "outline"}
                    className="shrink-0 text-[10px]"
                  >
                    {accepted ? "Accepted" : "Pending"}
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        ) : null}
      </Card>

      {/* Firm's Submitted Requests */}
      {myRequests.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Your Endpoint Access Requests</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {myRequests.map((r) => (
              <div
                key={r.id}
                className="space-y-2 rounded-md border border-border/70 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{r.id}</span>
                      <span className="font-medium">
                        {DELIVERY_LABELS[r.requestedDeliveryMode]}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {r.requestedEndpointIds.length} endpoints
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{r.businessJustification}</p>
                  </div>
                  <StatusBadge
                    tone={
                      r.status === "pending"
                        ? "warning"
                        : r.status === "rejected"
                          ? "danger"
                          : "success"
                    }
                  >
                    {r.status.replace(/_/g, " ")}
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap gap-1">
                  {r.requestedEndpointIds.map((id) => {
                    const ep = state.catalog.find((e) => e.id === id);
                    return (
                      <Badge key={id} variant="outline" className="font-mono text-[9px]">
                        {ep ? `${ep.method} ${ep.path}` : id}
                      </Badge>
                    );
                  })}
                </div>
                {r.decidedBy ? (
                  <p className="border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                    Decided by <strong className="text-foreground">{r.decidedBy}</strong>
                    {r.decidedAt ? ` on ${r.decidedAt.slice(0, 10)}` : ""}
                    {r.decisionNote ? ` · Note: ${r.decisionNote}` : ""}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Endpoint Integration & Wire-Contract Sheet */}
      <Sheet
        open={Boolean(inspectEndpoint)}
        onOpenChange={(open) => {
          if (!open) setInspectEndpoint(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {inspectEndpoint && inspectedAccess ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-mono text-sm">
                  <Badge variant="outline">{inspectEndpoint.method}</Badge>
                  <span>{inspectEndpoint.path}</span>
                </SheetTitle>
                <SheetDescription>{inspectEndpoint.description}</SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Effective Access</p>
                    <p className="font-semibold text-foreground">
                      {inspectedAccess.access.replace(/_/g, " ")}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{inspectedAccess.reason}</p>
                  </div>
                  <Badge variant="outline" className="font-mono">
                    {inspectedAccess.effectiveRpm > 0
                      ? `${inspectedAccess.effectiveRpm} RPM`
                      : "Blocked"}
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">cURL Quickstart</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 gap-1 px-2 text-[11px]"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          buildCurlSnippet(
                            inspectEndpoint,
                            profile.customFrontendDomain ?? "",
                            Boolean(inspectedGrant?.requireDualApprovalHeader),
                          ),
                        );
                        toast({ title: "Copied cURL snippet" });
                      }}
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[10px] leading-relaxed">
                    {buildCurlSnippet(
                      inspectEndpoint,
                      profile.customFrontendDomain ?? "",
                      Boolean(inspectedGrant?.requireDualApprovalHeader),
                    )}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">TypeScript fetch() Quickstart</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 gap-1 px-2 text-[11px]"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          buildFetchSnippet(
                            inspectEndpoint,
                            Boolean(inspectedGrant?.requireDualApprovalHeader),
                          ),
                        );
                        toast({ title: "Copied TypeScript snippet" });
                      }}
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[10px] leading-relaxed">
                    {buildFetchSnippet(
                      inspectEndpoint,
                      Boolean(inspectedGrant?.requireDualApprovalHeader),
                    )}
                  </pre>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Request Headless / CRM API Access Modal */}
      <Dialog open={reqOpen} onOpenChange={setReqOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Request Custom Frontend / CRM API Endpoints</DialogTitle>
            <DialogDescription>
              Submit your custom frontend origin, server IP CIDRs, required endpoints, and legal
              Terms &amp; Conditions acceptance ({CURRENT_API_TOS_VERSION}) to the Platform Provider.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Target Delivery Mode</Label>
                <Select
                  value={reqMode}
                  onValueChange={(v) => setReqMode(v as FrontendDeliveryMode)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hybrid_headless_trader">
                      Hybrid Headless (Custom Trader Frontend)
                    </SelectItem>
                    <SelectItem value="full_headless_with_crm">
                      Full Headless + Restricted CRM APIs
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Custom Frontend HTTPS Origin</Label>
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="https://portal.yourfirm.com"
                  value={reqOrigin}
                  onChange={(e) => setReqOrigin(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Static Server IPv4 CIDRs (Mandatory for CRM APIs)</Label>
              <Input
                className="h-8 font-mono text-xs"
                placeholder="198.51.100.10/32, 203.0.113.0/24"
                value={reqCidrsText}
                onChange={(e) => setReqCidrsText(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Select Requested Endpoints ({reqEndpoints.length})</Label>
              <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-md border border-border/70 p-2.5 sm:grid-cols-2">
                {state.catalog.map((ep) => {
                  const checked = reqEndpoints.includes(ep.id);
                  return (
                    <label
                      key={ep.id}
                      className="flex cursor-pointer items-start gap-2 rounded p-1.5 text-xs hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleEndpointSelection(ep.id)}
                      />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate font-mono text-[11px] font-medium">
                          {ep.method} {ep.path}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {ep.surface === "crm_backoffice" ? (
                            <span className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-400">
                              <Lock className="h-2.5 w-2.5" /> CRM Restricted
                            </span>
                          ) : (
                            ep.title
                          )}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Business &amp; Architecture Justification</Label>
              <Textarea
                rows={2}
                className="text-xs"
                placeholder="Describe your custom frontend stack, security posture, and why these endpoints are required..."
                value={reqJustification}
                onChange={(e) => setReqJustification(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Authorized Legal Signatory</Label>
                <Input
                  className="h-8 text-xs"
                  value={reqSignatory}
                  onChange={(e) => setReqSignatory(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Title</Label>
                <Input
                  className="h-8 text-xs"
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Mandatory Terms &amp; Conditions Acceptance ({CURRENT_API_TOS_VERSION})
              </p>
              {API_TERMS_CLAUSES.map((clause) => (
                <label key={clause.id} className="flex cursor-pointer items-start gap-2 text-xs">
                  <Checkbox
                    checked={acceptedClauses.includes(clause.id)}
                    onCheckedChange={() => toggleClause(clause.id)}
                  />
                  <span>
                    <strong className="text-foreground">{clause.title}</strong>
                    {clause.appliesTo === "crm_only" ? " (Required for CRM APIs)" : ""}:{" "}
                    <span className="text-muted-foreground">{clause.summary}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReqOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmitRequest}>
              <Send className="me-1.5 h-3.5 w-3.5" /> Submit for Provider Approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
