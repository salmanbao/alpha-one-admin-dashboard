"use client";

/**
 * Approval bridge (gap S-09 / P0-2).
 *
 * The one place that names every maker-checker-covered domain: role,
 * API-key and staff mutations register here, and the applier hook
 * (mounted once in AppShell) applies each approved request exactly
 * once — from any page, surviving reloads, because the mutation payload
 * travels on the approval request itself.
 */

import { registerApprovalHandler, useApprovalApplier } from "@/lib/platform/approval-apply";
import { applyRoleApproval } from "@/lib/platform/role-store";
import { applyApiKeyApproval } from "@/lib/platform/api-key-store";
import { applyStaffApproval } from "@/lib/platform/staff-store";
import { applyOperatorApproval } from "@/lib/platform/platform-context";
import { applyPlatformApproval } from "@/lib/platform/deployments-store";
import { applyTenantApproval, applyControlApproval, applyRiskApproval } from "@/lib/platform/tenant-approvals";
import { applyMarketingApproval } from "@/lib/platform/marketing-approvals";
import { applyDealDeskApproval, applyFleetGovernanceApproval } from "@/lib/platform/enterprise-fleet-store";
import { applySecurityApproval } from "@/lib/platform/security-store";
import { applyPayoutPolicyApproval } from "@/lib/platform/payout-policy-store";
import { applyTreasuryApproval } from "@/lib/platform/crypto-treasury-store";
import { applyRevShareApproval } from "@/lib/platform/rev-share-store";
import { applyChurnApproval } from "@/lib/platform/churn-rules-store";
import {
  applyPlansApproval,
  applyDunningApproval,
  applyVampApproval,
  applyVendorApApproval,
  applyPayoutApproval,
} from "@/lib/platform/treasury-approvals";
import { applyInfraApproval } from "@/lib/platform/infra-approvals";
import { applyPillar6Approval } from "@/lib/platform/pillar6-approvals";
import { applyPropOpsApproval } from "@/lib/platform/prop-ops-store";
import { applyHeadlessApiApproval } from "@/lib/platform/headless-api-store";

registerApprovalHandler("role.", applyRoleApproval);
registerApprovalHandler("apikey.", applyApiKeyApproval);
registerApprovalHandler("staff.", applyStaffApproval);
// Directory lifecycle + profile edits (gap S-01/S-02 — P0-3).
registerApprovalHandler("operator.", applyOperatorApproval);
// P0-4: deployment rollback via two-operator approval.
registerApprovalHandler("platform.", applyPlatformApproval);
// P0-2 (offboarding & contract overrides): tenant-domain two-operator mutations
registerApprovalHandler("tenant.", applyTenantApproval);
// Control-domain escalations (e.g. control.custom_escalation)
registerApprovalHandler("control.", applyControlApproval);
// P0-1: marketing quota adjustments (tenant-scoped).
registerApprovalHandler("marketing.", applyMarketingApproval);
// Deal Desk >20% discount overrides -> auto-advance quote to sent_for_esign.
registerApprovalHandler("deal_desk.", applyDealDeskApproval);
// Pillar 3: fleet risk, market calendar halts, jurisdiction overrides, DSAR erasures, security rotations.
registerApprovalHandler("risk.", applyRiskApproval);
registerApprovalHandler("market_calendar.", applyFleetGovernanceApproval);
registerApprovalHandler("jurisdiction.", applyFleetGovernanceApproval);
registerApprovalHandler("dsar.", applyFleetGovernanceApproval);
registerApprovalHandler("security.", applySecurityApproval);
// Pillar 4: Treasury, Billing & Payouts maker-checker handlers.
registerApprovalHandler("plans.", applyPlansApproval);
registerApprovalHandler("dunning.", applyDunningApproval);
registerApprovalHandler("vamp.", applyVampApproval);
registerApprovalHandler("vendor_ap.", applyVendorApApproval);
registerApprovalHandler("payout_policy.", applyPayoutPolicyApproval);
registerApprovalHandler("payout.", applyPayoutApproval);
registerApprovalHandler("treasury.", applyTreasuryApproval);
registerApprovalHandler("rev_share.", applyRevShareApproval);
registerApprovalHandler("churn.", applyChurnApproval);
// Pillar 5: Trading Infra, Releases, DR, Telemetry & Metering maker-checker handlers.
registerApprovalHandler("infra.", applyInfraApproval);
registerApprovalHandler("sandbox.", applyInfraApproval);
registerApprovalHandler("release_ring.", applyInfraApproval);
registerApprovalHandler("mobile_release.", applyInfraApproval);
registerApprovalHandler("bridge.", applyInfraApproval);
registerApprovalHandler("queue.", applyInfraApproval);
registerApprovalHandler("clearing.", applyInfraApproval);
registerApprovalHandler("corp_action.", applyInfraApproval);
registerApprovalHandler("trading_terminal.", applyInfraApproval);
// Pillar 6: Platform Config, Ecosystem, Roles, Analytics, Content & Docs maker-checker handlers.
registerApprovalHandler("feature_flag.", applyPillar6Approval);
registerApprovalHandler("module_settings.", applyPillar6Approval);
registerApprovalHandler("global_defaults.", applyPillar6Approval);
registerApprovalHandler("dashboard_layout.", applyPillar6Approval);
registerApprovalHandler("challenge_catalog.", applyPillar6Approval);
registerApprovalHandler("battles.", applyPillar6Approval);
registerApprovalHandler("reference_data.", applyPillar6Approval);
registerApprovalHandler("risk_engine.", applyPillar6Approval);
registerApprovalHandler("provider_vault.", applyPillar6Approval);
registerApprovalHandler("provider_pool.", applyPillar6Approval);
registerApprovalHandler("webhook.", applyPillar6Approval);
registerApprovalHandler("integration.", applyPillar6Approval);
registerApprovalHandler("marketplace.", applyPillar6Approval);
registerApprovalHandler("rate_limit.", applyPillar6Approval);
registerApprovalHandler("marketing_api.", applyPillar6Approval);
registerApprovalHandler("prop_role.", applyPillar6Approval);
registerApprovalHandler("cert.", applyPillar6Approval);
registerApprovalHandler("ai_quota.", applyPillar6Approval);
registerApprovalHandler("content.", applyPillar6Approval);
registerApprovalHandler("template.", applyPillar6Approval);
registerApprovalHandler("entitlement.", applyPillar6Approval);
registerApprovalHandler("changelog.", applyPillar6Approval);
// Institutional Prop-Firm Governance Control Planes (A-Book/B-Book, Solvency, Marketing Claims, MID Failover, Affiliate Ban)
registerApprovalHandler("prop_ops.", applyPropOpsApproval);
// Headless Frontend & Provider-Governed CRM API Control Plane (CRM unlocks, T&C suspensions, DPA PII unmasking)
registerApprovalHandler("headless_api.", applyHeadlessApiApproval);

export function ApprovalBridge() {
  useApprovalApplier();
  return null;
}
