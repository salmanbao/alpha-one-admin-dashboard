"use client";

/**
 * Platform Super-Admin React hook & Maker-Checker approval applier for
 * Headless Frontend & Provider-Governed CRM API Governance.
 */

import { useMemo, useSyncExternalStore } from "react";
import {
  readHeadlessApiGovernance,
  subscribeHeadlessApiGovernance,
  getHeadlessApiGovernanceVersion,
  setTenantEndpointGrant,
  updateTenantDeliveryMode,
  updateTenantSecurityPolicy,
  updateTenantTermsStatus,
  suspendTenantApiForViolation,
  addCatalogEndpoint,
  updateCatalogEndpointSpec,
  updateCatalogEndpointDefault,
  applyHeadlessFrontendBundle,
  lockAllTenantCrmEndpoints,
  recordGatewayEnforcementEvent,
  decideEndpointAccessRequest,
  getTenantHeadlessApiProfile,
  type ApiEndpointSpec,
  type EndpointAccessLevel,
  type FrontendDeliveryMode,
  type GatewayEnforcementEvent,
  type HeadlessApiGovernanceState,
  type PiiMaskingMode,
  type TenantApiSecurityPolicy,
  type TenantApiTermsRecord,
  type TenantEndpointGrant,
} from "@pfaas/platform-core";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import { requestReason, type AppliedOutcome } from "@/lib/platform/approval-apply";

export function useHeadlessApiGovernance(): HeadlessApiGovernanceState {
  const version = useSyncExternalStore(
    subscribeHeadlessApiGovernance,
    getHeadlessApiGovernanceVersion,
    () => 0,
  );
  return useMemo(() => {
    void version;
    return readHeadlessApiGovernance();
  }, [version]);
}

export function changeTenantDeliveryModeAudited(
  tenantId: string,
  deliveryMode: FrontendDeliveryMode,
  actor: string,
  customFrontendDomain?: string | null,
  tenantNameFallback?: string,
): void {
  updateTenantDeliveryMode(tenantId, deliveryMode, actor, customFrontendDomain, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.delivery_mode_updated",
    target: tenantId,
    severity: deliveryMode === "full_headless_with_crm" ? "warning" : "info",
    detail: `Set tenant ${tenantId} delivery mode to ${deliveryMode}${customFrontendDomain ? ` (domain: ${customFrontendDomain})` : ""}.`,
  });
}

export function setTenantEndpointGrantAudited(
  tenantId: string,
  endpointId: string,
  grant: TenantEndpointGrant,
  actor: string,
  tenantNameFallback?: string,
): void {
  setTenantEndpointGrant(tenantId, endpointId, grant, actor, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.endpoint_grant_updated",
    target: `${tenantId}:${endpointId}`,
    severity: grant.access === "production_allowed" ? "warning" : "info",
    detail: `Updated endpoint ${endpointId} for ${tenantId} to ${grant.access}${grant.customRpmCap ? ` (${grant.customRpmCap} RPM)` : ""}${grant.expiresAt ? ` · expires ${grant.expiresAt.slice(0, 10)}` : ""}${grant.note ? ` · ${grant.note}` : ""}.`,
  });
}

export function saveTenantSecurityPolicyAudited(
  tenantId: string,
  patch: Partial<TenantApiSecurityPolicy>,
  actor: string,
  tenantNameFallback?: string,
): void {
  updateTenantSecurityPolicy(tenantId, patch, actor, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.security_policy_saved",
    target: tenantId,
    severity: "info",
    detail: `Updated zero-trust API security policy for ${tenantId} (${Object.keys(patch).join(", ")}).`,
  });
}

export function saveTenantTermsStatusAudited(
  tenantId: string,
  patch: Partial<TenantApiTermsRecord>,
  actor: string,
  tenantNameFallback?: string,
): void {
  updateTenantTermsStatus(tenantId, patch, actor, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.terms_updated",
    target: tenantId,
    severity: patch.status === "suspended_violation" ? "critical" : "info",
    detail: `Updated API Terms & Conditions for ${tenantId} (${patch.status ?? "addendum update"}).`,
  });
}

export function addCatalogEndpointAudited(
  spec: Omit<ApiEndpointSpec, "id"> & { id?: string },
  actor: string,
): ApiEndpointSpec {
  const created = addCatalogEndpoint(spec);
  recordAudit({
    actor,
    action: "headless_api.catalog_endpoint_added",
    target: created.id,
    severity: created.surface === "crm_backoffice" ? "warning" : "info",
    detail: `Registered ${created.method} ${created.path} (${created.surface}, default: ${created.defaultAccess}).`,
  });
  return created;
}

export function updateCatalogEndpointSpecAudited(
  endpointId: string,
  patch: Partial<Omit<ApiEndpointSpec, "id">>,
  actor: string,
): void {
  updateCatalogEndpointSpec(endpointId, patch);
  recordAudit({
    actor,
    action: patch.globallyDisabled ? "headless_api.catalog_global_lock" : "headless_api.catalog_spec_updated",
    target: endpointId,
    severity: patch.globallyDisabled ? "critical" : "warning",
    detail: `Updated master catalog spec for ${endpointId} (${Object.keys(patch).join(", ")})${patch.disabledReason ? ` · ${patch.disabledReason}` : ""}.`,
  });
}

export function updateCatalogEndpointDefaultAudited(
  endpointId: string,
  patch: Partial<
    Pick<
      ApiEndpointSpec,
      | "defaultAccess"
      | "requiresMtls"
      | "requiresHmac"
      | "requiresIdempotency"
      | "requiresIpAllowlist"
      | "defaultRpmCap"
    >
  >,
  actor: string,
): void {
  updateCatalogEndpointDefault(endpointId, patch);
  recordAudit({
    actor,
    action: "headless_api.catalog_default_updated",
    target: endpointId,
    severity: "warning",
    detail: `Updated master catalog defaults for ${endpointId} (${Object.keys(patch).join(", ")}).`,
  });
}

export function applyHeadlessFrontendBundleAudited(
  tenantId: string,
  actor: string,
  tenantNameFallback?: string,
): void {
  applyHeadlessFrontendBundle(tenantId, actor, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.bundle_applied",
    target: tenantId,
    severity: "info",
    detail: `Applied Standard Headless Frontend bundle to ${tenantId} (all non-CRM APIs enabled, CRM locked).`,
  });
}

export function lockAllTenantCrmEndpointsAudited(
  tenantId: string,
  actor: string,
  reason?: string,
  tenantNameFallback?: string,
): void {
  lockAllTenantCrmEndpoints(tenantId, actor, reason, tenantNameFallback);
  recordAudit({
    actor,
    action: "headless_api.crm_endpoints_locked",
    target: tenantId,
    severity: "warning",
    detail: `Locked all provider-hosted CRM endpoints for ${tenantId}${reason ? ` · ${reason}` : ""}.`,
  });
}

export function recordGatewayEnforcementEventAudited(
  event: Omit<GatewayEnforcementEvent, "id" | "timestamp">,
  actor: string,
): GatewayEnforcementEvent {
  const created = recordGatewayEnforcementEvent(event);
  recordAudit({
    actor,
    action: "headless_api.gateway_event_logged",
    target: `${event.tenantId}:${event.endpointId}`,
    severity: event.decision === "DENY" ? "warning" : "info",
    detail: `${event.source} ${event.decision} (HTTP ${event.httpStatus}) on ${event.method} ${event.path}: ${event.summary}`,
  });
  return created;
}

export function decideEndpointRequestAudited(
  requestId: string,
  decision: "approved_sandbox" | "approved_production" | "rejected",
  actor: string,
  note?: string,
  approvedEndpointIds?: string[],
): void {
  const decided = decideEndpointAccessRequest(requestId, decision, actor, note, approvedEndpointIds);
  if (!decided) return;
  recordAudit({
    actor,
    action: `headless_api.request_${decision}`,
    target: requestId,
    severity: decision === "approved_production" ? "warning" : "info",
    detail: `${decision.replace("_", " ")} Headless/CRM API request ${requestId} for ${decided.tenantName}${approvedEndpointIds ? ` (${approvedEndpointIds.length} endpoint(s))` : ""}${note ? ` · ${note}` : ""}.`,
  });
}

/* ------------------------------------------------------------------ */
/* Two-Operator Maker-Checker Approval Applier (`headless_api.*`)      */
/* ------------------------------------------------------------------ */

export function applyHeadlessApiApproval(
  request: ApprovalRequest,
): AppliedOutcome | void {
  const actor = request.approver?.name ?? request.initiator?.name ?? "Second Operator";
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const operatorReason = requestReason(request);

  if (request.actionKey === "headless_api.unlock_crm_endpoint") {
    const tenantId = String(payload.tenantId ?? "");
    const endpointId = String(payload.endpointId ?? "");
    const access = (payload.access as EndpointAccessLevel) ?? "production_allowed";
    const customRpmCap =
      typeof payload.customRpmCap === "number" ? payload.customRpmCap : undefined;
    const requireDualApprovalHeader = Boolean(payload.requireDualApprovalHeader ?? false);
    const expiresAt = typeof payload.expiresAt === "string" ? payload.expiresAt : undefined;
    const note = operatorReason
      ? `Two-operator CRM unlock (${request.id}): ${operatorReason}`
      : `Two-operator CRM unlock approved (${request.id})`;
    setTenantEndpointGrantAudited(
      tenantId,
      endpointId,
      { access, customRpmCap, requireDualApprovalHeader, expiresAt, note },
      actor,
    );
    return {
      title: "Restricted CRM Endpoint Unlocked",
      description: `Granted ${access.replace("_", " ")} on ${endpointId} for ${tenantId} (${request.id}).`,
    };
  }

  if (request.actionKey === "headless_api.approve_crm_request") {
    const requestId = String(payload.requestId ?? "");
    const decision =
      (payload.decision as "approved_sandbox" | "approved_production") ?? "approved_production";
    const approvedEndpointIds = Array.isArray(payload.approvedEndpointIds)
      ? payload.approvedEndpointIds.map((x) => String(x))
      : undefined;
    const note = operatorReason
      ? `${operatorReason} (Maker-Checker ${request.id})`
      : String(payload.note ?? `Approved via Maker-Checker ${request.id}`);
    decideEndpointRequestAudited(requestId, decision, actor, note, approvedEndpointIds);
    return {
      title: "CRM API Access Request Approved",
      description: `Executed ${decision.replace("_", " ")} for request ${requestId} with CRM Addendum active.`,
    };
  }

  if (request.actionKey === "headless_api.suspend_tos_breach") {
    const tenantId = String(payload.tenantId ?? "");
    const reason =
      operatorReason ??
      String(payload.reason ?? "Terms & Conditions breach (sub-reselling / security violation)");
    const profile = getTenantHeadlessApiProfile(tenantId);
    suspendTenantApiForViolation(tenantId, actor, reason, profile.tenantName);
    recordGatewayEnforcementEvent({
      tenantId,
      tenantName: profile.tenantName,
      endpointId: "all",
      method: "POST",
      path: "/v2/*",
      environment: "production",
      sourceIp: "0.0.0.0",
      origin: profile.customFrontendDomain ?? "",
      decision: "DENY",
      httpStatus: 451,
      ruleCodes: ["TOS_SUSPENDED_VIOLATION"],
      summary: `API access suspended via Maker-Checker ${request.id}: ${reason}`,
      source: "gateway_live",
    });
    recordAudit({
      actor,
      action: "headless_api.suspended_tos_violation",
      target: tenantId,
      severity: "critical",
      detail: `Two-operator API lockout applied to ${tenantId}: ${reason} (${request.id}).`,
    });
    return {
      title: "Tenant API Access Suspended",
      description: `Immediate lockout enforced across all headless & CRM endpoints for ${tenantId}.`,
    };
  }

  if (request.actionKey === "headless_api.unmask_pii_dpa") {
    const tenantId = String(payload.tenantId ?? "");
    const piiMaskingMode = (payload.piiMaskingMode as PiiMaskingMode) ?? "unmasked_dpa_approved";
    saveTenantSecurityPolicyAudited(tenantId, { piiMaskingMode }, actor);
    recordAudit({
      actor,
      action: "headless_api.pii_unmask_approved",
      target: tenantId,
      severity: "warning",
      detail: `PII policy changed to ${piiMaskingMode} for ${tenantId} (${request.id})${operatorReason ? ` · reason: ${operatorReason}` : ""}.`,
    });
    return {
      title: "PII Redaction Policy Updated",
      description: `Set PII policy to ${piiMaskingMode} for ${tenantId} under signed GDPR DPA (${request.id}).`,
    };
  }

  if (request.actionKey === "headless_api.global_endpoint_lock") {
    const endpointId = String(payload.endpointId ?? "");
    const disabledReason =
      operatorReason ??
      String(payload.reason ?? "Global provider emergency lock via Maker-Checker");
    updateCatalogEndpointSpecAudited(
      endpointId,
      { globallyDisabled: true, disabledReason },
      actor,
    );
    return {
      title: "Endpoint Globally Locked",
      description: `Locked ${endpointId} across all tenants (${request.id}).`,
    };
  }
}
