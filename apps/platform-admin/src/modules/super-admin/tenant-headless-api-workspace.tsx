"use client";

/**
 * Reusable per-tenant Headless Frontend & CRM API Entitlements Workspace.
 *
 * Embedded directly inside Tenant Detail (`?tab=api-access`) so Platform Super
 * Admins can configure delivery mode, custom frontend origin, CRM prerequisites,
 * one-click headless bundles, and endpoint-level grants without leaving the tenant.
 */

import { useEffect, useMemo, useState } from "react";
import {
  CURRENT_API_TOS_VERSION,
  CURRENT_CRM_ADDENDUM_VERSION,
  computeSecurityPostureScore,
  isValidCorsOrigin,
  resolveEffectiveEndpointAccess,
  type ApiEndpointSpec,
  type ApiSurfaceCategory,
  type EndpointAccessLevel,
  type FrontendDeliveryMode,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  applyHeadlessFrontendBundleAudited,
  changeTenantDeliveryModeAudited,
  lockAllTenantCrmEndpointsAudited,
  saveTenantTermsStatusAudited,
  setTenantEndpointGrantAudited,
  useHeadlessApiGovernance,
} from "@/lib/platform/headless-api-store";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Code2,
  Globe,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";

const SURFACE_LABELS: Record<ApiSurfaceCategory, string> = {
  trader_frontend: "Trader Frontend",
  storefront_checkout: "Storefront & Checkout",
  risk_telemetry: "Risk Telemetry",
  webhooks_events: "Webhooks & Events",
  crm_backoffice: "CRM Back-Office (Restricted)",
};

const DELIVERY_LABELS: Record<FrontendDeliveryMode, string> = {
  white_label_hosted: "White-Label Hosted",
  hybrid_headless_trader: "Hybrid Headless Frontend",
  full_headless_with_crm: "Full Headless + CRM API",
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

interface TenantHeadlessApiWorkspaceProps {
  tenantId: string;
  tenantName: string;
  compact?: boolean;
}

export function TenantHeadlessApiWorkspace({
  tenantId,
  tenantName,
  compact = false,
}: TenantHeadlessApiWorkspaceProps) {
  const { user, navigate } = usePlatform();
  const actorName = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const canManage =
    (can("platform.developer.manage", user) ||
      can("platform.infra.manage", user) ||
      can("platform.security.manage", user)) &&
    roleProfile.accessLevel !== "Read-only review";

  const state = useHeadlessApiGovernance();
  const profile = useMemo(() => {
    const found = state.tenants.find((t) => t.tenantId === tenantId);
    if (found) return found;
    return {
      tenantId,
      tenantName,
      plan: "growth" as const,
      deliveryMode: "white_label_hosted" as const,
      customFrontendDomain: null,
      terms: {
        status: "not_signed" as const,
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
        piiMaskingMode: "strict_masked" as const,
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
  }, [state.tenants, tenantId, tenantName]);

  const posture = useMemo(() => computeSecurityPostureScore(profile), [profile]);
  const [surfaceFilter, setSurfaceFilter] = useState<"all" | ApiSurfaceCategory>("all");
  const [domainDraft, setDomainDraft] = useState(profile.customFrontendDomain ?? "");
  const [pendingCrmUnlock, setPendingCrmUnlock] = useState<{
    endpoint: ApiEndpointSpec;
    access: EndpointAccessLevel;
  } | null>(null);

  useEffect(() => {
    setDomainDraft(profile.customFrontendDomain ?? "");
  }, [profile.tenantId, profile.customFrontendDomain]);

  const crmChecklist = useMemo(
    () => [
      {
        label: "Delivery Mode: Full Headless + CRM",
        ok: profile.deliveryMode === "full_headless_with_crm",
      },
      {
        label: `API T&C (${CURRENT_API_TOS_VERSION}) Active`,
        ok: profile.terms.status === "signed_active",
      },
      {
        label: `CRM Addendum (${CURRENT_CRM_ADDENDUM_VERSION})`,
        ok: profile.terms.crmAddendumSigned,
      },
      {
        label: "GDPR / CCPA DPA Signed",
        ok: profile.terms.dpaGdprSigned,
      },
      {
        label: "mTLS Certificate Pinned",
        ok: Boolean(profile.security.mtlsCertFingerprint),
      },
      {
        label: `Static IP CIDR (${profile.security.allowedIpCidrs.length})`,
        ok: profile.security.allowedIpCidrs.length > 0,
      },
    ],
    [profile],
  );

  const counts = useMemo(() => {
    let active = 0;
    let activeCrm = 0;
    let totalCrm = 0;
    for (const ep of state.catalog) {
      const eff = resolveEffectiveEndpointAccess(profile, ep);
      if (eff.access !== "blocked") active += 1;
      if (ep.surface === "crm_backoffice") {
        totalCrm += 1;
        if (eff.access !== "blocked") activeCrm += 1;
      }
    }
    return { active, activeCrm, totalCrm };
  }, [state.catalog, profile]);

  const filteredCatalog = useMemo(
    () =>
      state.catalog.filter(
        (ep) => surfaceFilter === "all" || ep.surface === surfaceFilter,
      ),
    [state.catalog, surfaceFilter],
  );

  const handleAccessChange = (ep: ApiEndpointSpec, nextAccess: EndpointAccessLevel) => {
    if (!canManage) return;
    if (ep.surface === "crm_backoffice" && nextAccess === "production_allowed") {
      setPendingCrmUnlock({ endpoint: ep, access: nextAccess });
      return;
    }
    setTenantEndpointGrantAudited(
      tenantId,
      ep.id,
      {
        access: nextAccess,
        note: `Updated from Tenant Detail workspace by ${actorName}`,
      },
      actorName,
      tenantName,
    );
    toast({
      title: "Endpoint updated",
      description: `${ep.path} set to ${ACCESS_META[nextAccess].label} for ${tenantName}.`,
    });
  };

  return (
    <div className={cn("space-y-4", compact ? "pt-1" : "")}>
      {/* Summary Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Delivery Mode</span>
              <Globe className="h-3.5 w-3.5 text-sky-600" />
            </div>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {DELIVERY_LABELS[profile.deliveryMode]}
            </p>
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              {profile.customFrontendDomain ?? "Provider white-label UI"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Endpoints Active</span>
              <Code2 className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
              {counts.active}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                / {state.catalog.length}
              </span>
            </p>
            <p className="text-[10px] text-muted-foreground">
              CRM Restricted: {counts.activeCrm} / {counts.totalCrm} unlocked
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Legal Terms Gate</span>
              <Lock className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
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
            <p className="mt-1 text-[10px] text-muted-foreground">
              {profile.terms.crmAddendumSigned ? "CRM Addendum Signed" : "CRM Hosted-Only"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Security Posture</span>
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
              Grade {posture.grade}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({posture.score}/100)
              </span>
            </p>
            <p className="text-[10px] text-muted-foreground">
              {profile.security.allowedIpCidrs.length} CIDR ·{" "}
              {profile.security.allowedCorsOrigins.length} CORS
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Mode Controls & CRM Precondition Checklist */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-sm font-semibold">
              Headless Delivery Mode &amp; CRM Unlock Readiness
            </CardTitle>
            <CardDescription className="text-xs">
              Configure whether {tenantName} uses provider white-label portals or consumes APIs for
              custom frontends. CRM endpoints stay locked until all 6 prerequisites pass.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs shrink-0"
            onClick={() => navigate("headless-api-governance")}
          >
            Full Governance Console <ArrowUpRight className="h-3 w-3" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="space-y-1 md:col-span-4">
              <Label className="text-xs">Delivery Mode</Label>
              <Select
                value={profile.deliveryMode}
                disabled={!canManage}
                onValueChange={(v) => {
                  changeTenantDeliveryModeAudited(
                    tenantId,
                    v as FrontendDeliveryMode,
                    actorName,
                    domainDraft.trim() || null,
                    tenantName,
                  );
                  toast({
                    title: "Delivery mode updated",
                    description: `${tenantName} set to ${DELIVERY_LABELS[v as FrontendDeliveryMode]}.`,
                  });
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="white_label_hosted">White-Label Hosted</SelectItem>
                  <SelectItem value="hybrid_headless_trader">Hybrid Headless Frontend</SelectItem>
                  <SelectItem value="full_headless_with_crm">Full Headless + CRM API</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1 md:col-span-5">
              <Label className="text-xs">Custom Frontend HTTPS Origin</Label>
              <div className="flex gap-1.5">
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="https://portal.firm.com"
                  disabled={!canManage}
                  value={domainDraft}
                  onChange={(e) => setDomainDraft(e.target.value)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={!canManage}
                  onClick={() => {
                    if (domainDraft.trim() && !isValidCorsOrigin(domainDraft.trim())) {
                      toast({
                        title: "Invalid HTTPS origin",
                        description: "Use an exact HTTPS origin without path or wildcard.",
                      });
                      return;
                    }
                    changeTenantDeliveryModeAudited(
                      tenantId,
                      profile.deliveryMode,
                      actorName,
                      domainDraft.trim() || null,
                      tenantName,
                    );
                    toast({ title: "Custom origin saved", description: `Saved for ${tenantName}.` });
                  }}
                >
                  Save
                </Button>
              </div>
            </div>

            <div className="flex items-end gap-1.5 md:col-span-3">
              <Button
                size="sm"
                variant="secondary"
                className="h-8 flex-1 text-[11px]"
                disabled={!canManage}
                onClick={() => {
                  applyHeadlessFrontendBundleAudited(tenantId, actorName, tenantName);
                  toast({
                    title: "Headless bundle applied",
                    description: `Enabled non-CRM Headless APIs for ${tenantName}. CRM stays locked.`,
                  });
                }}
              >
                Enable Headless
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-[11px] text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                disabled={!canManage}
                onClick={() => {
                  lockAllTenantCrmEndpointsAudited(tenantId, actorName, undefined, tenantName);
                  toast({
                    title: "CRM endpoints locked",
                    description: `All CRM routes blocked for ${tenantName}.`,
                  });
                }}
              >
                Lock CRM
              </Button>
            </div>
          </div>

          {/* 6-Point CRM Prerequisite Checklist */}
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {crmChecklist.map((item) => (
              <div key={item.label} className="flex items-center gap-2 text-xs">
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

          {canManage && !profile.terms.crmAddendumSigned ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                CRM APIs require signed {CURRENT_CRM_ADDENDUM_VERSION} &amp; GDPR DPA.
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-6 text-[11px]"
                onClick={() => {
                  saveTenantTermsStatusAudited(
                    tenantId,
                    {
                      status: "signed_active",
                      crmAddendumSigned: true,
                      crmAddendumVersion: CURRENT_CRM_ADDENDUM_VERSION,
                      dpaGdprSigned: true,
                      noSubResellAttested: true,
                    },
                    actorName,
                    tenantName,
                  );
                  toast({
                    title: "CRM Addendum recorded",
                    description: `Marked ${CURRENT_CRM_ADDENDUM_VERSION} signed for ${tenantName}.`,
                  });
                }}
              >
                Verify Addendum
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Endpoint Overrides List */}
      <Card>
        <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-sm font-semibold">
            Per-Endpoint Policy Overrides ({filteredCatalog.length})
          </CardTitle>
          <div className="w-52">
            <Select
              value={surfaceFilter}
              onValueChange={(v) => setSurfaceFilter(v as "all" | ApiSurfaceCategory)}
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
        </CardHeader>
        <CardContent className="space-y-2">
          {filteredCatalog.map((ep) => {
            const eff = resolveEffectiveEndpointAccess(profile, ep);
            const grant = profile.endpointGrants[ep.id];
            const val = grant?.access ?? eff.access;
            return (
              <div
                key={ep.id}
                className="flex flex-col gap-2 rounded-lg border border-border/70 p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {ep.method}
                    </Badge>
                    <code className="font-mono text-xs font-medium text-foreground">{ep.path}</code>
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
                    {grant?.requireDualApprovalHeader ? (
                      <Badge variant="secondary" className="text-[10px]">
                        CoSign Header
                      </Badge>
                    ) : null}
                    {grant?.customRpmCap ? (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {grant.customRpmCap} RPM
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Effective:{" "}
                    <strong className="text-foreground">{ACCESS_META[eff.access].label}</strong> —{" "}
                    {eff.reason}
                  </p>
                </div>
                <div className="w-40 shrink-0">
                  <Select
                    value={val}
                    disabled={!canManage}
                    onValueChange={(v) => handleAccessChange(ep, v as EndpointAccessLevel)}
                  >
                    <SelectTrigger
                      aria-label={`Endpoint access for ${ep.path}`}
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
        </CardContent>
      </Card>

      {pendingCrmUnlock ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setPendingCrmUnlock(null);
          }}
          actionKey="headless_api.unlock_crm_endpoint"
          title={`Unlock Restricted CRM Endpoint (${pendingCrmUnlock.endpoint.path})`}
          consequence={`Promotes provider-hosted CRM endpoint ${pendingCrmUnlock.endpoint.method} ${pendingCrmUnlock.endpoint.path} to Production for ${tenantName}.`}
          blastRadius={[
            `Tenant: ${tenantName}`,
            `Risk Tier: ${pendingCrmUnlock.endpoint.riskTier}`,
            "Requires mTLS cert pinning, HMAC-SHA256 signing, and IP CIDR allowlist.",
          ]}
          beforeState={{
            tenant: tenantName,
            endpoint: pendingCrmUnlock.endpoint.path,
            access: resolveEffectiveEndpointAccess(profile, pendingCrmUnlock.endpoint).access,
          }}
          afterState={{
            tenant: tenantName,
            endpoint: pendingCrmUnlock.endpoint.path,
            access: pendingCrmUnlock.access,
            requireDualApprovalHeader: pendingCrmUnlock.endpoint.riskTier === "critical",
          }}
          detail={`Headless/CRM API Governance · ${tenantName}`}
          requireReason
          twoOperator
          tenantId={tenantId}
          approvalPayload={{
            tenantId,
            endpointId: pendingCrmUnlock.endpoint.id,
            access: pendingCrmUnlock.access,
            requireDualApprovalHeader: pendingCrmUnlock.endpoint.riskTier === "critical",
          }}
          onExecute={() => setPendingCrmUnlock(null)}
          onApprovalInitiated={() => {
            setPendingCrmUnlock(null);
            toast({
              title: "Submitted for Maker-Checker Approval",
              description: "A peer operator must approve this CRM endpoint unlock in Approval Center.",
            });
          }}
        />
      ) : null}
    </div>
  );
}
