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
  updateCatalogEndpointDefault,
  decideEndpointAccessRequest,
  type ApiEndpointSpec,
  type EndpointAccessLevel,
  type FrontendDeliveryMode,
  type HeadlessApiGovernanceState,
  type PiiMaskingMode,
  type TenantApiSecurityPolicy,
  type TenantApiTermsRecord,
  type TenantEndpointGrant,
} from "@pfaas/platform-core";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import type { AppliedOutcome } from "@/lib/platform/approval-apply";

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
): void {
  updateTenantDeliveryMode(tenantId, deliveryMode, actor, customFrontendDomain);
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
): void {
  setTenantEndpointGrant(tenantId, endpointId, grant, actor);
  recordAudit({
    actor,
    action: "headless_api.endpoint_grant_updated",
    target: `${tenantId}:${endpointId}`,
    severity: grant.access === "production_allowed" ? "warning" : "info",
    detail: `Updated endpoint ${endpointId} for ${tenantId} to ${grant.access}${grant.customRpmCap ? ` (${grant.customRpmCap} RPM)` : ""}${grant.note ? ` · ${grant.note}` : ""}.`,
  });
}

export function saveTenantSecurityPolicyAudited(
  tenantId: string,
  patch: Partial<TenantApiSecurityPolicy>,
  actor: string,
): void {
  updateTenantSecurityPolicy(tenantId, patch, actor);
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
): void {
  updateTenantTermsStatus(tenantId, patch, actor);
  recordAudit({
    actor,
    action: "headless_api.terms_updated",
    target: tenantId,
    severity: patch.status === "suspended_violation" ? "critical" : "info",
    detail: `Updated API Terms & Conditions for ${tenantId} (${patch.status ?? "addendum update"}).`,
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

export function decideEndpointRequestAudited(
  requestId: string,
  decision: "approved_sandbox" | "approved_production" | "rejected",
  actor: string,
  note?: string,
): void {
  const decided = decideEndpointAccessRequest(requestId, decision, actor, note);
  if (!decided) return;
  recordAudit({
    actor,
    action: `headless_api.request_${decision}`,
    target: requestId,
    severity: decision === "approved_production" ? "warning" : "info",
    detail: `${decision.replace("_", " ")} Headless/CRM API request ${requestId} for ${decided.tenantName}${note ? ` · ${note}` : ""}.`,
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

  if (request.actionKey === "headless_api.unlock_crm_endpoint") {
    const tenantId = String(payload.tenantId ?? "");
    const endpointId = String(payload.endpointId ?? "");
    const access = (payload.access as EndpointAccessLevel) ?? "production_allowed";
    const customRpmCap =
      typeof payload.customRpmCap === "number" ? payload.customRpmCap : undefined;
    const requireDualApprovalHeader = Boolean(payload.requireDualApprovalHeader ?? false);
    const note = `Two-operator CRM unlock approved (${request.id})`;
    setTenantEndpointGrantAudited(
      tenantId,
      endpointId,
      { access, customRpmCap, requireDualApprovalHeader, note },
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
    const note = String(payload.note ?? `Approved via Maker-Checker ${request.id}`);
    decideEndpointRequestAudited(requestId, decision, actor, note);
    return {
      title: "CRM API Access Request Approved",
      description: `Executed ${decision.replace("_", " ")} for request ${requestId} with CRM Addendum active.`,
    };
  }

  if (request.actionKey === "headless_api.suspend_tos_breach") {
    const tenantId = String(payload.tenantId ?? "");
    const reason = String(
      payload.reason ?? "Terms & Conditions breach (sub-reselling / security violation)",
    );
    suspendTenantApiForViolation(tenantId, actor, reason);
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
    return {
      title: "PII Redaction Policy Updated",
      description: `Set PII policy to ${piiMaskingMode} for ${tenantId} under signed GDPR DPA (${request.id}).`,
    };
  }
}
