"use client";

/**
 * Approval-bridge appliers for Pillar 6 maker-checker flows:
 * `feature_flag.`, `module_settings.`, `global_defaults.`, `dashboard_layout.`,
 * `challenge_catalog.`, `battles.`, `reference_data.`, `risk_engine.`,
 * `provider_vault.`, `provider_pool.`, `webhook.`, `integration.`,
 * `marketplace.`, `rate_limit.`, `marketing_api.`, `prop_role.`, `cert.`,
 * `ai_quota.`, `content.`, `template.`, `entitlement.`, `changelog.`
 */

import type { ApprovalRequest } from "@/lib/platform/console-store";
import { recordAudit } from "@/lib/platform/console-store";
import { setFlagEnabled, advanceRollout, rollbackRollout, type RolloutStage } from "@/lib/platform/feature-flags-store";
import {
  saveBattleFirmCap,
  saveBattleGlobalCaps,
  saveChallengePhaseOverride,
  saveDashboardLayoutMirrored,
  saveModuleSettingsOverride,
  updateFxReferenceRate,
} from "@/lib/platform/config-ecosystem-store";
import { applyThresholds, toggleRule, readRules, type Thresholds } from "@/lib/platform/risk-engine-store";
import { quarantineAllocation, releaseAllocation, type QuarantineReason } from "@/lib/platform/provider-pool-store";
import { rotateWebhookSecret, deleteWebhook } from "@/lib/platform/webhooks-store";
import { setIntegrationOverride } from "@/lib/platform/integrations-store";
import { revokeMarketplaceApp, suspendMarketplaceApp } from "@/lib/platform/marketplace-store";
import { changeTierPolicy, updateTier, type RateLimitTier } from "@/lib/platform/rate-limits-store";
import { revokeMarketingKey, rotateMarketingKey } from "@/modules/super-admin/marketing-api-console-store";
import { deletePlatformPropFirmRole } from "@/lib/platform-prop-firm-roles-store";
import { revokeCrossTenantCertificate } from "@/lib/platform-certificates-store";
import { applyQuotaOverride, resetCounters } from "@/lib/platform/ai-quota-store";
import { publishContent } from "@/lib/platform/content-store";
import { setSharedTemplateStatus } from "@/lib/platform/template-library-store";
import { approveChannelOverage } from "@/lib/platform/channel-entitlements-store";
import { publishChangelogRelease } from "@/lib/platform/docs-ops-store";

export function applyPillar6Approval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const actor = request.approver?.name ?? "Two-operator approval";
  const reason = (request.detail || "Approved via Approval Center").trim();
  const p = (request.payload ?? {}) as Record<string, unknown>;

  switch (request.actionKey) {
    case "feature_flag.toggle": {
      if (typeof p.flagId !== "string") return;
      const res = setFlagEnabled(p.flagId, Boolean(p.enabled), {
        actor,
        reason,
        stage: typeof p.stage === "number" ? (p.stage as RolloutStage) : undefined,
        criterion: typeof p.criterion === "string" ? p.criterion : undefined,
        tenantIds: Array.isArray(p.tenantIds) ? (p.tenantIds as string[]) : undefined,
      });
      if (!res) return;
      return { title: "Feature flag updated", description: `${res.name} is now ${res.enabled ? "enabled" : "disabled"}.` };
    }
    case "feature_flag.advance": {
      if (typeof p.flagId !== "string" || typeof p.pct !== "number") return;
      advanceRollout(p.flagId, p.pct as RolloutStage, { actor, reason });
      return { title: "Rollout advanced", description: `Flag ${p.flagId} moved to ${p.pct}%.` };
    }
    case "feature_flag.rollback": {
      if (typeof p.flagId !== "string") return;
      rollbackRollout(p.flagId, { actor, reason });
      return { title: "Rollout rolled back", description: `Flag ${p.flagId} pulled back to previous stage.` };
    }
    case "module_settings.save": {
      if (typeof p.moduleId !== "string" || typeof p.tenantId !== "string") return;
      saveModuleSettingsOverride(p.moduleId, p.tenantId, (p.values as Record<string, string | number | boolean>) ?? {}, actor, reason);
      return { title: "Module settings saved", description: `${p.moduleId} (${p.tenantId}) updated.` };
    }
    case "global_defaults.update": {
      if (typeof window !== "undefined" && p.nextDefaults && typeof p.nextDefaults === "object") {
        try {
          window.localStorage.setItem("pfaas:platform-admin:global-defaults", JSON.stringify(p.nextDefaults));
        } catch { /* ignore */ }
      }
      recordAudit({ actor, action: "global_defaults.updated", target: "global-defaults", severity: "warning", detail: reason });
      return { title: "Global defaults updated", description: "Changes persisted across platform defaults." };
    }
    case "dashboard_layout.save": {
      if (typeof p.tenantId !== "string" || typeof p.roleId !== "string") return;
      saveDashboardLayoutMirrored(p.tenantId, p.roleId, p.layout ?? [], actor, reason);
      return { title: "Layout published", description: `Mirrored to v2 key for ${p.tenantId}/${p.roleId}.` };
    }
    case "challenge_catalog.update": {
      if (typeof p.phaseId !== "string") return;
      saveChallengePhaseOverride(p.phaseId, p.patch as Record<string, number>, actor, reason);
      return { title: "Challenge phase updated", description: `Saved override for ${p.phaseId}.` };
    }
    case "battles.global_update": {
      saveBattleGlobalCaps((p.patch as Record<string, unknown>) ?? {}, actor, reason);
      return { title: "Bynix Battles caps updated", description: "Global battle arena policy applied." };
    }
    case "battles.firm_cap": {
      if (typeof p.tenantId !== "string" || typeof p.cap !== "number") return;
      saveBattleFirmCap(p.tenantId, p.cap, actor, reason);
      return { title: "Firm battle cap updated", description: `Cap set to ${p.cap} for ${p.tenantId}.` };
    }
    case "reference_data.fx_update": {
      if (typeof p.code !== "string" || typeof p.rate !== "number") return;
      updateFxReferenceRate(p.code, p.rate, actor, reason);
      return { title: "FX rate updated", description: `1 USD = ${p.rate} ${p.code}.` };
    }
    case "risk_engine.toggle": {
      if (typeof p.ruleId !== "string") return;
      const rule = readRules().find((r) => r.id === p.ruleId);
      if (!rule) return;
      toggleRule(rule, Boolean(p.enabled), actor, reason);
      return { title: "Risk rule updated", description: `${rule.name} ${p.enabled ? "enabled" : "disabled"}.` };
    }
    case "risk_engine.thresholds": {
      if (!p.thresholds) return;
      return applyThresholds(p.thresholds as Thresholds, actor, reason);
    }
    case "provider_vault.rotate": {
      recordAudit({ actor, action: "provider_vault.key_rotated", target: String(p.providerId ?? "provider"), severity: "critical", detail: `Master credential rotated via maker-checker. ${reason}` });
      return { title: "Master key rotated", description: `Credential rotation audited for ${String(p.providerId ?? "provider")}.` };
    }
    case "provider_pool.release": {
      if (typeof p.tenant !== "string") return;
      releaseAllocation(p.tenant, actor, reason);
      return { title: "Tenant released from quarantine", description: `${p.tenant} returned to shared pool.` };
    }
    case "provider_pool.quarantine": {
      if (typeof p.tenant !== "string") return;
      quarantineAllocation(p.tenant, (p.reasonCode as QuarantineReason) ?? "abuse report", actor, reason);
      return { title: "Tenant quarantined", description: `${p.tenant} moved to isolated pool.` };
    }
    case "webhook.rotate_secret": {
      if (typeof p.webhookId !== "string") return;
      rotateWebhookSecret(p.webhookId, actor, reason);
      return { title: "Webhook secret rotated", description: "New HMAC signing secret issued." };
    }
    case "webhook.delete": {
      if (typeof p.webhookId !== "string") return;
      deleteWebhook(p.webhookId, actor);
      return { title: "Webhook deleted", description: "Endpoint and delivery log removed." };
    }
    case "integration.override": {
      if (typeof p.integrationId !== "string" || !p.patch) return;
      setIntegrationOverride(p.integrationId, p.patch as Record<string, unknown>);
      recordAudit({ actor, action: "integration.override_applied", target: p.integrationId, severity: "info", detail: reason });
      return { title: "Integration updated", description: `Applied override for ${p.integrationId}.` };
    }
    case "marketplace.revoke": {
      if (typeof p.appId !== "string") return;
      revokeMarketplaceApp(p.appId, actor, reason);
      return { title: "Marketplace app revoked", description: "App uninstalled across all tenants." };
    }
    case "marketplace.suspend": {
      if (typeof p.appId !== "string") return;
      suspendMarketplaceApp(p.appId, reason, actor);
      return { title: "Marketplace app suspended", description: "App disabled pending review." };
    }
    case "rate_limit.update": {
      if (!p.tier) return;
      updateTier(p.tier as RateLimitTier, actor, reason);
      return { title: "Rate limit tier updated", description: "New limits applied immediately." };
    }
    case "rate_limit.policy": {
      if (typeof p.tierId !== "string" || typeof p.overagePolicy !== "string") return;
      changeTierPolicy(p.tierId, p.overagePolicy as "throttle" | "bill" | "hard_stop", actor, reason);
      return { title: "Overage policy updated", description: `Policy set to ${p.overagePolicy}.` };
    }
    case "marketing_api.revoke": {
      if (typeof p.keyId !== "string") return;
      revokeMarketingKey(p.keyId, actor, reason);
      return { title: "Marketing API key revoked", description: "Key disabled immediately." };
    }
    case "marketing_api.rotate": {
      if (typeof p.keyId !== "string") return;
      rotateMarketingKey(p.keyId, actor, reason);
      return { title: "Marketing API key rotated", description: "New prefix issued." };
    }
    case "prop_role.delete": {
      if (typeof p.roleId !== "string") return;
      deletePlatformPropFirmRole(p.roleId, Number(p.assignedOperatorsCount ?? 0));
      recordAudit({ actor, action: "prop_role.deleted", target: p.roleId, severity: "warning", detail: reason });
      return { title: "Role template deleted", description: `Removed ${p.roleId} template.` };
    }
    case "cert.revoke": {
      if (typeof p.certId !== "string") return;
      revokeCrossTenantCertificate(p.certId, reason, actor);
      return { title: "Certificate revoked", description: `Revoked ${p.certId} cross-tenant.` };
    }
    case "ai_quota.override": {
      if (typeof p.tenant !== "string" || typeof p.model !== "string") return;
      return applyQuotaOverride(
        p.tenant,
        p.model,
        typeof p.monthlyQuota === "number" ? p.monthlyQuota : undefined,
        typeof p.rateLimit === "number" ? p.rateLimit : undefined,
        actor,
        reason,
      );
    }
    case "ai_quota.reset": {
      return resetCounters(actor, reason);
    }
    case "content.legal_publish": {
      if (typeof p.contentId !== "string") return;
      publishContent(p.contentId, actor, { legalApproved: true, reason });
      return { title: "Legal content published", description: "Published with counsel approval." };
    }
    case "template.deprecate": {
      if (typeof p.templateId !== "string") return;
      setSharedTemplateStatus(p.templateId, "Deprecated", actor, typeof p.successor === "string" ? p.successor : undefined);
      return { title: "Template deprecated", description: "Marked deprecated with migration hint." };
    }
    case "entitlement.approve": {
      if (typeof p.tenantId !== "string") return;
      approveChannelOverage(p.tenantId, actor, reason);
      return { title: "Overage approved", description: `Channel entitlement cleared for ${p.tenantId}.` };
    }
    case "changelog.publish": {
      if (typeof p.releaseId !== "string") return;
      publishChangelogRelease(p.releaseId, actor);
      return { title: "Release published", description: "Changelog entry is now live." };
    }
    default:
      return;
  }
}
