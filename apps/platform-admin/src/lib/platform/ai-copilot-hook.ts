"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  BYOK_PROVIDER_CATALOG,
  INTEGRATION_CATEGORY_MAP,
  TIER_ACCESS_LABELS,
  buildTenantConnectorSetupUrl,
  computeFleetByokSummary,
  decideArenaAccessRequest,
  decideCheckoutMethodAccessRequest,
  generateHmacSigningSecret,
  getBattleArenaSnapshot,
  getCanonicalProviderById,
  getFleetByokTelemetryVersion,
  getMasterVaultVersion,
  getPropAdminBaseUrl,
  getTenantDelegatedConnectorsVersion,
  maskSecretFingerprint,
  notifyTenantAdminOfIssue,
  readByokEntitlementPolicy,
  readCheckoutAccessRequests,
  readExternalProviders,
  readFailoverChains,
  readFleetByokIssues,
  readMasterVaultMap,
  readTenantDelegatedConnectors,
  readWebhookDiagnostics,
  removeTenantDelegatedConnector,
  replayAllQuarantinedWebhooks,
  rotateMasterVaultKey,
  setCategoryFailoverOrder,
  setTenantByokOverride,
  subscribeFleetByokTelemetry,
  subscribeMasterVault,
  subscribeTenantDelegatedConnectors,
  toggleMasterCircuitBreaker,
  updatePlatformMethodConfig,
  updatePlatformPoolGovernance,
  updatePlatformTenantArenaConfig,
  updateTierByokPolicy,
  upsertTenantDelegatedConnector,
  type CheckoutMethodId,
  type CopilotModeId,
  type CopilotPlan,
  type CopilotPlanningContext,
  type IntegrationCategoryId,
  type SaasPlanTier,
  type TierAccessMode,
} from "@pfaas/platform-core";
import type {
  AiCopilotSurfaceProps,
  CopilotBriefingView,
  CopilotContextSelector,
  CopilotExecutionOutcome,
  CopilotLiveSnapshot,
} from "@pfaas/ui";
import { usePlatform } from "./platform-context";
import { can } from "./permission-engine";
import { getRoleWorkspaceProfile } from "./role-workspace";
import { useBattleArenaState } from "./battle-arena-hook";
import {
  decideApproval,
  isEligibleApprover,
  recordAudit,
  revokeSession,
  startImpersonation,
  useConsoleStore,
} from "./console-store";
import { readKillSwitches, toggleKillSwitch, useKillSwitches } from "./module-kill-switch-store";
import {
  createPendingTask,
  listOpenTasks,
  reviewAllTasks,
  usePendingTasksVersion,
} from "./pending-tasks-store";
import { dataLocationFor, readTenants, updateTenant, useTenants } from "./tenant-store";
import {
  acknowledgeCorrelation,
  correlationsFor,
  effectiveSeverity,
  readIncidentCenter,
  readIncidents,
  setIncidentOverride,
  useIncidentCenter,
} from "./incident-center-store";
import { effectiveJobs, markJobStatus, readJobOverrides, useJobOverrides } from "./jobs-store";
import { readBackupsDr, restorePITR, startDrill, verifyBackup } from "./backups-dr-store";
import {
  advanceRollout,
  blastRadiusFor,
  readFeatureFlags,
  rollbackRollout,
  setFlagEnabled,
} from "./feature-flags-store";
import {
  computeClusterUtilization,
  computeFleetRiskExposure,
  computeInvoiceFinancialBreakdown,
  DEFAULT_BROKER_CLUSTERS,
} from "./fleet-governance";
import { breaches, positions, tradingAccounts } from "./mock-data";
import {
  readTenantRiskProfiles,
  updateTenantRiskProfile,
  type RiskTier,
} from "./tenant-risk-store";
import { applyThresholds, readRules, readThresholds, toggleRule } from "./risk-engine-store";
import {
  approvePayout,
  getAgingBuckets,
  getPendingLiability,
  holdPayout,
  readPayouts,
  readTenantPayouts,
  releasePayout,
  retryPayout,
  usePayouts,
} from "./payout-store";
import { createInvoice, readInvoices, useInvoices } from "./invoice-store";
import { escalateDunning, readDunningRecords, sendReminder, useDunningRecords } from "./dunning-store";
import {
  effectiveEntitlements,
  effectiveMonthlyPrice,
  renewalStatus,
  summarizeTenantContracts,
} from "./tenant-contracts";
import {
  isStaleProvisioning,
  readProvisioningState,
  reattachProvisioning,
  resumeJob,
  useProvisioningStore,
} from "./provisioning-saga";
import { readApiKeys } from "./api-key-store";
import {
  listDeliveries,
  listWebhooks,
  pauseWebhook,
  resumeWebhook,
  retryWebhook,
  sendTestEvent,
} from "./webhooks-store";
import {
  expireAnnouncement,
  listAnnouncements,
  publishAnnouncement,
} from "./announcements-store";
import { applyQuotaOverride, readAiQuotas, resetCounters } from "./ai-quota-store";
import {
  generateReport,
  listComplianceSchedules,
  listReports,
} from "./compliance-reports-store";
import {
  quarantineAllocation,
  readProviderPool,
  releaseAllocation,
} from "./provider-pool-store";
import { applySandboxRerunMarketplaceApp, readMarketplace } from "./marketplace-store";
import { PROVIDERS, providerName } from "./provider-catalog";
import {
  getPlatformPropFirmRoles,
  savePlatformPropFirmRoles,
  PLATFORM_PROP_MODULES,
  type PropFirmRoleType,
} from "@/lib/platform-prop-firm-roles-store";
import { toast } from "@/hooks/use-toast";

let drawerOpenState = false;
const drawerListeners = new Set<() => void>();

export function setPlatformCopilotOpen(next: boolean): void {
  drawerOpenState = next;
  for (const l of drawerListeners) l();
}

export function usePlatformCopilotOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    (cb) => {
      drawerListeners.add(cb);
      return () => drawerListeners.delete(cb);
    },
    () => drawerOpenState,
    () => false,
  );
  return [open, setPlatformCopilotOpen];
}

export function usePlatformCopilotSurfaceProps(): Omit<
  AiCopilotSurfaceProps,
  "compact" | "onCloseAfterNavigate"
> {
  const { tenant, user, navigate } = usePlatform();
  const tenantsList = useTenants();
  const arena = useBattleArenaState();
  const consoleState = useConsoleStore();
  const killSwitches = useKillSwitches();
  const pendingVersion = usePendingTasksVersion();
  const incidentState = useIncidentCenter();
  const jobOverrides = useJobOverrides();
  const payoutsList = usePayouts();
  const invoicesList = useInvoices();
  const dunningList = useDunningRecords();
  const provisioningState = useProvisioningStore();

  const roleProfile = useMemo(() => getRoleWorkspaceProfile(user), [user]);

  const byokTelemetryVersion = useSyncExternalStore(
    subscribeFleetByokTelemetry,
    getFleetByokTelemetryVersion,
    () => 0,
  );
  const masterVaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );
  const delegatedVersion = useSyncExternalStore(
    subscribeTenantDelegatedConnectors,
    getTenantDelegatedConnectorsVersion,
    () => 0,
  );
  const byokIssues = useMemo(() => {
    void byokTelemetryVersion;
    return readFleetByokIssues();
  }, [byokTelemetryVersion]);
  const byokSummary = useMemo(() => computeFleetByokSummary(byokIssues), [byokIssues]);
  const delegatedConnectors = useMemo(() => {
    void delegatedVersion;
    return readTenantDelegatedConnectors();
  }, [delegatedVersion]);
  const trippedBreakers = useMemo(() => {
    void masterVaultVersion;
    return Object.values(readMasterVaultMap()).filter((v) => v.circuitBreakerTripped).length;
  }, [masterVaultVersion]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    tenant.id === "platform" ? "tenant-alpha" : tenant.id,
  );

  const selectedTenantObj = useMemo(
    () => tenantsList.find((t) => t.id === selectedTenantId) ?? tenantsList[0],
    [tenantsList, selectedTenantId],
  );

  const openTasks = useMemo(() => {
    void pendingVersion;
    return listOpenTasks();
  }, [pendingVersion]);

  const liveIncidents = useMemo(() => {
    const seed = readIncidents();
    return seed.map((inc) => ({
      ...inc,
      currentSeverity: effectiveSeverity(inc, incidentState.overrides),
    }));
  }, [incidentState]);

  const openIncidents = useMemo(
    () => liveIncidents.filter((i) => i.currentSeverity !== "resolved"),
    [liveIncidents],
  );

  const liveJobs = useMemo(() => effectiveJobs(jobOverrides), [jobOverrides]);
  const failedJobsCount = useMemo(
    () => liveJobs.filter((j) => j.status === "failed").length,
    [liveJobs],
  );

  const openPendingCount = openTasks.length;
  const activeKillSwitches = killSwitches.filter((k) => k.disabled).length;
  const openApprovals = consoleState.approvals.filter(
    (a) => a.status === "pending_approval",
  ).length;
  const pendingArenaRequests = arena.accessRequests.filter(
    (r) => r.status === "pending",
  ).length;

  const billingBreakdown = useMemo(
    () => computeInvoiceFinancialBreakdown(invoicesList),
    [invoicesList],
  );
  const fleetRisk = useMemo(
    () => computeFleetRiskExposure(tenantsList, tradingAccounts, breaches, positions),
    [tenantsList],
  );

  const payoutExceptionsCount = useMemo(
    () => payoutsList.filter((p) => p.status === "failed" || p.status === "on-hold").length,
    [payoutsList],
  );

  const planningContext: CopilotPlanningContext = useMemo(
    () => ({
      tenantId: selectedTenantObj?.id ?? selectedTenantId,
      tenantName: selectedTenantObj?.name ?? "Alpha Capital",
    }),
    [selectedTenantObj, selectedTenantId],
  );

  const onExecutePlan = useCallback(
    (
      plan: CopilotPlan,
      vals: Record<string, string | number | boolean>,
    ): CopilotExecutionOutcome => {
      const targetTenantId = String(vals.tenantId ?? "tenant-alpha");
      const allTenants = readTenants();
      const targetTenant =
        allTenants.find((t) => t.id === targetTenantId) ??
        allTenants[0];
      const targetTenantName = targetTenant?.name ?? targetTenantId;

      switch (plan.intentId) {
        case "platform_manage_prop_roles": {
          const roleName = String(vals.roleName ?? "Operational Sub-Admin").trim();
          const roleType = (String(vals.roleType ?? "sub-admin")) as PropFirmRoleType;
          const targetTenant = String(vals.targetTenant ?? "all-tenants");
          const readCount = Number(vals.readModulesCount) || 12;
          const writeCount = Number(vals.writeModulesCount) || (roleType === "super-admin" ? 12 : 8);

          const existing = getPlatformPropFirmRoles();
          const roleId = "prop-role-" + Math.random().toString(36).substring(2, 8);

          const newRole = {
            id: roleId,
            name: roleName,
            description: `Configured via AI Copilot for ${targetTenant === "all-tenants" ? "all tenants" : targetTenant}. Full read coverage with ${writeCount} writable modules.`,
            roleType,
            color: roleType === "super-admin" ? "#b83230" : roleType === "risk-manager" ? "#7c3aed" : "#0f766e",
            isSystem: false,
            permissions: PLATFORM_PROP_MODULES.map((m, idx) => ({
              moduleId: m.id,
              moduleName: m.name,
              canRead: idx < readCount,
              canWrite: idx < writeCount,
            })),
            assignedTenantsCount: targetTenant === "all-tenants" ? 14 : 1,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

          savePlatformPropFirmRoles([newRole, ...existing]);

          recordAudit({
            actor: user.name,
            action: "prop_roles.copilot_create",
            target: roleName,
            severity: "info",
            tenantId: targetTenant === "all-tenants" ? undefined : targetTenant,
            detail: `Created Prop Firm role template "${roleName}" (${roleType}) with ${readCount} read / ${writeCount} write modules.`,
          });

          toast({
            title: "Prop Firm Role Template Configured",
            description: `Successfully provisioned role "${roleName}" (${roleType}) across ${targetTenant === "all-tenants" ? "all connected tenants" : targetTenant}.`,
          });

          return {
            ok: true,
            headline: `Created Prop Firm Role: ${roleName}`,
            detail: `Provisioned ${roleType} role with ${readCount} readable and ${writeCount} writable module resources for ${targetTenant === "all-tenants" ? "all prop firm tenants" : targetTenant}.`,
            metrics: [
              { label: "Role Type", value: roleType },
              { label: "Deployment Scope", value: targetTenant === "all-tenants" ? "Global (14 Tenants)" : targetTenant },
              { label: "Readable Modules", value: `${readCount} / 12` },
              { label: "Writable Modules", value: `${writeCount} / 12` },
            ],
            destinationLabel: "Open Prop Firm Roles & Governance",
            destinationTarget: "platform-prop-firm-roles",
          };
        }

        case "platform_configure_arena_tenant": {
          const allowCross = Boolean(vals.allowCrossChallenge);
          const maxStake = Math.max(25, Number(vals.maxStakeUsd) || 500);
          const approveReq = Boolean(vals.approvePendingRequest);
          const updated = updatePlatformTenantArenaConfig(
            targetTenantId,
            {
              platformProvisioned: true,
              allowSameChallenge: true,
              allowCrossChallenge: allowCross,
              maxEntryFeeUsd: maxStake,
            },
            targetTenantName,
          );
          let approvedCount = 0;
          if (approveReq) {
            const pendingReqs = getBattleArenaSnapshot().accessRequests.filter(
              (r) => r.tenantId === targetTenantId && r.status === "pending",
            );
            for (const req of pendingReqs) {
              decideArenaAccessRequest(
                req.id,
                "approved",
                user.name,
                `Approved by ${user.name}`,
              );
              approvedCount += 1;
            }
          }
          recordAudit({
            actor: user.name,
            action: "battle_arena.copilot_configure",
            target: targetTenantId,
            severity: "info",
            tenantId: targetTenantId,
            detail: `Configured Battle Arena via AI Copilot (crossChallenge=${allowCross}, maxStake=$${maxStake}, approvedRequests=${approvedCount}).`,
          });
          toast({
            title: "Battle Arena entitlement updated",
            description: `${targetTenantName} updated (${allowCross ? "Cross + Same-Challenge" : "Same-Challenge only"}, max $${maxStake}).`,
          });
          return {
            ok: true,
            headline: `Updated ${targetTenantName} Battle Arena policy`,
            detail: `${allowCross ? "Cross-Challenge Open + Same-Challenge" : "Same-Challenge Mirror only"} provisioned · ${approvedCount} pending access request(s) approved.`,
            metrics: [
              { label: "Max Stake Cap", value: `$${updated.maxEntryFeeUsd}` },
              { label: "Cross-Challenge", value: updated.allowCrossChallenge ? "Enabled" : "Restricted" },
              { label: "Requests Approved", value: String(approvedCount) },
            ],
            destinationLabel: "Open Battle Arena Governance",
            destinationTarget: "battle-arena",
          };
        }

        case "platform_toggle_kill_switch": {
          if (!can("platform.emergency.manage", user)) {
            return {
              ok: false,
              headline: "Permission required",
              detail: "Emergency kill-switches require platform.emergency.manage permission.",
            };
          }
          const moduleId = String(vals.moduleId ?? "battle-arena");
          const engage = String(vals.action ?? "engage") === "engage";
          const reason = String(vals.reason ?? "Emergency control via Copilot").trim();
          const moduleNames: Record<string, string> = {
            "battle-arena": "Battle Arena",
            payouts: "Payouts Engine",
            trading: "Trading Bridge",
            risk: "Risk Engine",
            ai: "AI / Insights",
          };
          const modName = moduleNames[moduleId] ?? moduleId;
          const res = toggleKillSwitch(moduleId, modName, engage, {
            id: user.id,
            name: user.name,
          });
          recordAudit({
            actor: user.name,
            action: "emergency.copilot_kill_switch",
            target: moduleId,
            severity: "critical",
            detail: `${res.title}: ${reason}`,
          });
          toast({
            title: res.title,
            description: `${res.description} (${reason})`,
            variant: engage ? "destructive" : "default",
          });
          return {
            ok: true,
            headline: `${res.title}: ${modName}`,
            detail: `${res.description} Reason recorded: "${reason}".`,
            metrics: [
              { label: "Module", value: modName },
              { label: "Status", value: engage ? "Halted Fleet-Wide" : "Active" },
              { label: "Active Kill Switches", value: String(readKillSwitches().filter((k) => k.disabled).length) },
            ],
            destinationLabel: "Open Emergency Controls",
            destinationTarget: "emergency-controls",
          };
        }

        case "platform_checkout_rail_approval": {
          const methodId = String(vals.methodId ?? "cards") as CheckoutMethodId;
          const provisioned = Boolean(vals.provisioned);
          updatePlatformMethodConfig(targetTenantId, methodId, {
            platformProvisioned: provisioned,
            platformLocked: false,
            firmEnabledForTraders: provisioned,
          });
          let decidedCount = 0;
          const matchingRequests = readCheckoutAccessRequests().filter(
            (r) => r.tenantId === targetTenantId && r.methodId === methodId && r.status === "pending",
          );
          for (const req of matchingRequests) {
            decideCheckoutMethodAccessRequest(
              req.id,
              provisioned ? "approved" : "declined",
              user.name,
              "Processed via Platform AI Copilot",
              provisioned,
            );
            decidedCount += 1;
          }
          recordAudit({
            actor: user.name,
            action: "checkout.copilot_rail_update",
            target: `${targetTenantId}:${methodId}`,
            severity: "info",
            tenantId: targetTenantId,
            detail: `Checkout rail ${methodId} set provisioned=${provisioned} for ${targetTenantName}.`,
          });
          toast({
            title: provisioned ? "Checkout rail provisioned" : "Checkout rail disabled",
            description: `${methodId} for ${targetTenantName} updated (${decidedCount} request(s) resolved).`,
          });
          return {
            ok: true,
            headline: `${methodId} ${provisioned ? "provisioned" : "disabled"} for ${targetTenantName}`,
            detail: `Updated tenant checkout permissions and resolved ${decidedCount} pending access request(s).`,
            metrics: [
              { label: "Tenant", value: targetTenantName },
              { label: "Rail", value: methodId },
              { label: "Provisioned", value: provisioned ? "Yes" : "No" },
            ],
            destinationLabel: "Open Checkout Payment Methods",
            destinationTarget: "tenant-checkout-methods",
          };
        }

        case "platform_triage_pending_inbox": {
          const mode = String(vals.mode ?? "create_task");
          if (mode === "review_all") {
            const cleared = reviewAllTasks(user.name);
            toast({
              title: "Pending ops inbox cleared",
              description: `Marked ${cleared} open task(s) as reviewed.`,
            });
            return {
              ok: true,
              headline: `Reviewed ${cleared} pending task(s)`,
              detail: "Operations inbox cleared and audit rows persisted.",
              metrics: [
                { label: "Cleared", value: String(cleared) },
                { label: "Remaining Open", value: String(listOpenTasks().length) },
              ],
              destinationLabel: "Open Pending Tasks",
              destinationTarget: "pending-tasks",
            };
          }
          const priority = (vals.priority as "low" | "medium" | "high" | "urgent") ?? "high";
          const title = String(vals.title ?? "Audit payout exceptions before settlement").trim();
          const created = createPendingTask({
            title,
            description: `Queued from AI Copilot by ${user.name}.`,
            category: "operations",
            priority,
            route: "payout-exceptions",
            actor: user.name,
          });
          toast({
            title: created.created ? "Ops task created" : "Matching task already open",
            description: `${created.task.title} (${created.task.priority})`,
          });
          return {
            ok: true,
            headline: created.created
              ? `Created ${priority} ops task: ${created.task.title}`
              : `Open task already tracked: ${created.task.title}`,
            detail: `Routed to ${created.task.route} · Due ${created.task.dueDate}.`,
            metrics: [
              { label: "Priority", value: priority.toUpperCase() },
              { label: "Open Tasks", value: String(listOpenTasks().length) },
            ],
            destinationLabel: "Open Pending Tasks",
            destinationTarget: "pending-tasks",
          };
        }

        case "platform_inspect_tenant_health": {
          const modulesCount = targetTenant?.enabledModules.length ?? 0;
          const activeKs = readKillSwitches().filter((k) => k.disabled).length;
          const liveDuels = getBattleArenaSnapshot().matches.filter(
            (m) => m.tenantId === targetTenantId && (m.status === "live" || m.status === "open"),
          ).length;
          const exposureRow = computeFleetRiskExposure(
            allTenants,
            tradingAccounts,
            breaches,
            positions,
          ).rows.find((r) => r.tenantId === targetTenantId);
          return {
            ok: true,
            headline: `${targetTenantName} (${targetTenant?.plan.toUpperCase() ?? "GROWTH"}) is ${targetTenant?.status ?? "active"}`,
            detail: `${modulesCount} modules entitled · ${liveDuels} active Battle Arena matches · ${exposureRow?.openBreaches ?? 0} open breach(es) · ${activeKs} fleet kill-switch engagement(s).`,
            metrics: [
              { label: "Entitled Modules", value: String(modulesCount) },
              { label: "Risk Tier", value: (exposureRow?.riskTier ?? "healthy").toUpperCase() },
              { label: "Open Breaches", value: String(exposureRow?.openBreaches ?? 0) },
            ],
            destinationLabel: "Open Tenant Health",
            destinationTarget: "tenant-health",
          };
        }

        case "platform_payout_exception_audit": {
          const minUsd = Number(vals.minAmountUsd) || 1000;
          const railFilter = String(vals.railFilter ?? "all");
          const matchingExceptions = readPayouts().filter(
            (p) =>
              (p.status === "failed" || p.status === "on-hold" || p.status === "pending") &&
              p.amount >= minUsd,
          );
          return {
            ok: true,
            headline: `Cross-tenant payout exception triage: ${matchingExceptions.length} item(s) >= $${minUsd.toLocaleString()}`,
            detail: `Scoped settlement rail "${railFilter}" across ${allTenants.length} active prop firms (${matchingExceptions.filter((p) => p.status === "failed").length} failed, ${matchingExceptions.filter((p) => p.status === "on-hold").length} on hold).`,
            metrics: [
              { label: "Matching Rows", value: String(matchingExceptions.length) },
              { label: "Min Threshold", value: `$${minUsd.toLocaleString()}` },
              { label: "Rail Scope", value: railFilter },
            ],
            destinationLabel: "Open Payout Exceptions",
            destinationTarget: "payout-exceptions",
          };
        }

        case "platform_launch_tenant_wizard": {
          const firmName = String(vals.firmName ?? "Zenith Markets").trim();
          const plan = String(vals.plan ?? "scale").toUpperCase();
          const currency = String(vals.currency ?? "USD");
          recordAudit({
            actor: user.name,
            action: "tenant.copilot_provision_staged",
            target: firmName,
            severity: "info",
            detail: `Staged provisioning parameters for ${firmName} (${plan} plan, ${currency}).`,
          });
          return {
            ok: true,
            headline: `Provisioning pre-check ready for ${firmName}`,
            detail: `${plan} commercial tier · ${currency} settlement currency. Click "Open Create Tenant" to finalize domain, branding & module entitlements.`,
            metrics: [
              { label: "Firm Name", value: firmName },
              { label: "Plan Tier", value: plan },
              { label: "Currency", value: currency },
            ],
            destinationLabel: "Open Create Tenant",
            destinationTarget: "create-tenant",
          };
        }

        case "platform_auditor_evidence_digest": {
          const flaggedMatches = getBattleArenaSnapshot().matches.filter(
            (m) => m.status === "flagged",
          ).length;
          if (vals.logCheckpoint) {
            recordAudit({
              actor: user.name,
              action: "compliance.copilot_digest",
              target: "auditor-evidence",
              severity: "info",
              detail: `Compliance checkpoint logged (${openApprovals} approvals pending, ${flaggedMatches} arena disputes).`,
            });
          }
          return {
            ok: true,
            headline: "Compliance & Maker-Checker digest stamped",
            detail: `${openApprovals} two-operator approval(s) awaiting review · ${pendingArenaRequests} Arena unlock request(s) · ${flaggedMatches} Battle Arena dispute(s).`,
            metrics: [
              { label: "Open Approvals", value: String(openApprovals) },
              { label: "Arena Requests", value: String(pendingArenaRequests) },
              { label: "Flagged Duels", value: String(flaggedMatches) },
            ],
            destinationLabel: "Open Approval Center",
            destinationTarget: "approval-center",
          };
        }

        case "platform_triage_incidents": {
          const action = String(vals.action ?? "inspect");
          const providerId = String(vals.providerId ?? "metaapi");
          const incidentId = String(vals.incidentId ?? "INC-001");
          const incCenter = readIncidentCenter();
          const allInc = readIncidents();
          const corrGroups = correlationsFor(allInc, incCenter);

          if (action === "ack_correlation") {
            const grp =
              corrGroups.find((g) => g.providerId === providerId) ?? corrGroups[0];
            if (!grp) {
              return {
                ok: false,
                headline: "No active root-cause correlation group found",
                detail: "All multi-incident provider correlations are currently resolved or acknowledged.",
                destinationLabel: "Open Incident Center",
                destinationTarget: "incident-center",
              };
            }
            acknowledgeCorrelation(
              {
                providerId: grp.providerId,
                providerName: grp.providerName,
                incidentIds: grp.incidents.map((i) => i.id),
                tenantCount: grp.tenantIds.length,
              },
              user.name,
            );
            toast({
              title: "Correlation acknowledged",
              description: `${grp.providerName}: ${grp.incidents.length} incident(s) grouped across ${grp.tenantIds.length} tenant(s).`,
            });
            return {
              ok: true,
              headline: `Acknowledged ${grp.providerName} root-cause correlation`,
              detail: `Grouped ${grp.incidents.map((i) => i.id).join(", ")} across ${grp.tenantIds.length} tenant(s) and recorded console.correlate_incidents audit row.`,
              metrics: [
                { label: "Provider", value: grp.providerName },
                { label: "Grouped Incidents", value: String(grp.incidents.length) },
                { label: "Affected Tenants", value: String(grp.tenantIds.length) },
              ],
              destinationLabel: "Open Incident Center",
              destinationTarget: "incident-center",
            };
          }

          if (action === "escalate" || action === "resolve") {
            const targetInc = allInc.find((i) => i.id === incidentId) ?? allInc[0];
            const nextSeverity = action === "resolve" ? "resolved" : "critical";
            setIncidentOverride(targetInc.id, {
              severity: nextSeverity,
              owner: user.name,
            });
            recordAudit({
              actor: user.name,
              action: action === "resolve" ? "incident.resolved" : "incident.escalated",
              target: targetInc.id,
              severity: action === "resolve" ? "info" : "critical",
              detail: `${targetInc.id} (${targetInc.title}) marked ${nextSeverity} via AI Copilot.`,
            });
            toast({
              title: action === "resolve" ? "Incident resolved" : "Incident escalated to critical",
              description: `${targetInc.id} updated by ${user.name}.`,
              variant: action === "resolve" ? "default" : "destructive",
            });
            return {
              ok: true,
              headline: `${targetInc.id} set to ${nextSeverity.toUpperCase()}`,
              detail: `${targetInc.title} assigned to ${user.name} and persisted to Incident Center.`,
              metrics: [
                { label: "Incident", value: targetInc.id },
                { label: "New Severity", value: nextSeverity.toUpperCase() },
                { label: "Open Correlations", value: String(corrGroups.length) },
              ],
              destinationLabel: "Open Incident Center",
              destinationTarget: "incident-center",
            };
          }

          const openList = allInc.filter(
            (i) => effectiveSeverity(i, incCenter.overrides) !== "resolved",
          );
          const critCount = openList.filter(
            (i) => effectiveSeverity(i, incCenter.overrides) === "critical",
          ).length;
          return {
            ok: true,
            headline: `${openList.length} open platform incident(s) across ${corrGroups.length} correlated provider group(s)`,
            detail: `Critical: ${critCount} · Unacknowledged correlations: ${corrGroups.filter((g) => !g.ack).length}.`,
            metrics: [
              { label: "Open Incidents", value: String(openList.length) },
              { label: "Critical", value: String(critCount) },
              { label: "Correlations", value: String(corrGroups.length) },
            ],
            destinationLabel: "Open Incident Center",
            destinationTarget: "incident-center",
          };
        }

        case "platform_manage_jobs": {
          const action = String(vals.action ?? "inspect");
          const jobId = String(vals.jobId ?? "sync-accounts");
          const allJobs = effectiveJobs(readJobOverrides());
          const targetJob = allJobs.find((j) => j.id === jobId) ?? allJobs[0];

          if (action === "retry_failed" || action === "run_now") {
            markJobStatus(
              targetJob.id,
              targetJob.name,
              {
                status: "succeeded",
                lastRunAt: Date.now(),
                lastFailure: "—",
                failureCount: 0,
              },
              {
                action: action === "retry_failed" ? "job.retry" : "job.run_now",
                detail: `Executed ${targetJob.name} immediately via AI Copilot`,
                severity: "info",
              },
              user.name,
            );
            toast({
              title: "Background job succeeded",
              description: `${targetJob.name} executed cleanly (${targetJob.schedule}).`,
            });
            return {
              ok: true,
              headline: `${targetJob.name} executed & marked SUCCEEDED`,
              detail: `Schedule ${targetJob.schedule} healthy · Failure counter reset cleanly.`,
              metrics: [
                { label: "Job", value: targetJob.name },
                { label: "Status", value: "Succeeded" },
                {
                  label: "Failed Queue",
                  value: String(effectiveJobs(readJobOverrides()).filter((j) => j.status === "failed").length),
                },
              ],
              destinationLabel: "Open Background Jobs",
              destinationTarget: "jobs-dashboard",
            };
          }

          if (action === "pause" || action === "resume") {
            const nextStatus = action === "pause" ? "paused" : "succeeded";
            markJobStatus(
              targetJob.id,
              targetJob.name,
              {
                status: nextStatus,
                nextRunAt: Date.now() + 60_000,
              },
              {
                action: action === "pause" ? "job.pause" : "job.resume",
                detail: `${action === "pause" ? "Paused" : "Resumed"} schedule via AI Copilot`,
                severity: action === "pause" ? "warning" : "info",
              },
              user.name,
            );
            toast({
              title: action === "pause" ? "Job paused" : "Job resumed",
              description: `${targetJob.name} status is now ${nextStatus}.`,
            });
            return {
              ok: true,
              headline: `${targetJob.name} is now ${nextStatus.toUpperCase()}`,
              detail: `Cron ${targetJob.schedule} persisted and logged to Console Audit.`,
              metrics: [
                { label: "Job", value: targetJob.name },
                { label: "Schedule", value: targetJob.schedule ?? "on-demand" },
                { label: "Status", value: nextStatus },
              ],
              destinationLabel: "Open Background Jobs",
              destinationTarget: "jobs-dashboard",
            };
          }

          const failedCount = allJobs.filter((j) => j.status === "failed").length;
          const pausedCount = allJobs.filter((j) => j.status === "paused").length;
          const runningCount = allJobs.filter((j) => j.status === "running").length;
          return {
            ok: true,
            headline: `Scheduler status: ${allJobs.length} jobs (${failedCount} failed, ${pausedCount} paused)`,
            detail: `${runningCount} active lock(s) running · ${allJobs.filter((j) => j.status === "failed").map((j) => j.name).join(", ") || "No failures"}.`,
            metrics: [
              { label: "Total Jobs", value: String(allJobs.length) },
              { label: "Failed", value: String(failedCount) },
              { label: "Paused", value: String(pausedCount) },
            ],
            destinationLabel: "Open Background Jobs",
            destinationTarget: "jobs-dashboard",
          };
        }

        case "platform_backups_dr": {
          const action = String(vals.action ?? "verify");
          const artifactId = String(vals.artifactId ?? "WAL-2026-10-26-18h").trim();

          if (action === "verify") {
            const res = verifyBackup(user.name);
            toast({ title: res.title, description: res.description });
            const drState = readBackupsDr();
            return {
              ok: true,
              headline: "Backup SHA-256 checksums verified",
              detail: res.description,
              metrics: [
                { label: "Verification", value: "Passed" },
                { label: "DR History Events", value: String(drState.events.length) },
              ],
              destinationLabel: "Open Backups & DR",
              destinationTarget: "backups-dr",
            };
          }

          if (action === "drill") {
            const res = startDrill(user.name);
            toast({ title: res.title, description: res.description });
            const drState = readBackupsDr();
            return {
              ok: true,
              headline: "Isolated DR restore drill started",
              detail: res.description,
              metrics: [
                { label: "Environment", value: "Isolated Staging" },
                { label: "DR Events", value: String(drState.events.length) },
              ],
              destinationLabel: "Open Backups & DR",
              destinationTarget: "backups-dr",
            };
          }

          if (action === "restore_pitr") {
            const res = restorePITR(artifactId, user.name);
            toast({ title: res.title, description: res.description });
            const drState = readBackupsDr();
            return {
              ok: true,
              headline: `Point-in-Time Restore queued (${artifactId})`,
              detail: res.description,
              metrics: [
                { label: "WAL Target", value: artifactId },
                { label: "DR Events", value: String(drState.events.length) },
              ],
              destinationLabel: "Open Backups & DR",
              destinationTarget: "backups-dr",
            };
          }

          const drState = readBackupsDr();
          const last = drState.events[0];
          return {
            ok: true,
            headline: `Backups & DR posture healthy (${drState.events.length} logged events)`,
            detail: `Latest action: ${last?.action ?? "verify"} (${last?.status ?? "completed"}) — ${last?.detail ?? "RPO nominal"}.`,
            metrics: [
              { label: "Logged Events", value: String(drState.events.length) },
              { label: "Last Verification", value: drState.lastVerify ? "Verified" : "Pending" },
            ],
            destinationLabel: "Open Backups & DR",
            destinationTarget: "backups-dr",
          };
        }

        case "platform_manage_feature_flags": {
          const flagId = String(vals.flagId ?? "ai-insights-beta");
          const action = String(vals.action ?? "inspect");
          const criterion = String(vals.criterion ?? "Error rate > 5% or p95 latency > 3s");
          const flags = readFeatureFlags();
          const targetFlag = flags.find((f) => f.id === flagId) ?? flags[0];
          const radius = blastRadiusFor(targetFlag);

          if (action === "advance_100") {
            const updated = targetFlag.rollout
              ? advanceRollout(targetFlag.id, 100, { actor: user.name, criterion, reason: "Promoted via AI Copilot" })
              : setFlagEnabled(targetFlag.id, true, { actor: user.name, stage: 100, criterion, reason: "Enabled via AI Copilot" });
            toast({
              title: "Rollout advanced to 100%",
              description: `${targetFlag.name} promoted (${radius.tenants.length} tenants, ${radius.accounts} accounts).`,
            });
            return {
              ok: true,
              headline: `${targetFlag.name} rolled out to 100%`,
              detail: `Blast radius: ${radius.tenants.length} tenant(s), ${radius.accounts} account(s). Rollback guard: ${criterion}.`,
              metrics: [
                { label: "Flag", value: targetFlag.name },
                { label: "Stage", value: `${updated?.rollout?.stage ?? 100}%` },
                { label: "Affected Accounts", value: String(radius.accounts) },
              ],
              destinationLabel: "Open Feature Flags",
              destinationTarget: "feature-flags",
            };
          }

          if (action === "rollback") {
            const updated = targetFlag.rollout
              ? rollbackRollout(targetFlag.id, { actor: user.name, reason: "Rolled back via AI Copilot" })
              : setFlagEnabled(targetFlag.id, false, { actor: user.name, reason: "Disabled via AI Copilot" });
            toast({
              title: "Feature rollout rolled back",
              description: `${targetFlag.name} pulled back (${updated?.rollout?.stage ?? 0}%).`,
              variant: "destructive",
            });
            return {
              ok: true,
              headline: `Rolled back ${targetFlag.name} to ${updated?.rollout?.stage ?? 0}%`,
              detail: `Blast radius protected across ${radius.tenants.length} tenant(s) and ${radius.accounts} account(s).`,
              metrics: [
                { label: "Flag", value: targetFlag.name },
                { label: "New Stage", value: `${updated?.rollout?.stage ?? 0}%` },
                { label: "Status", value: updated?.enabled ? "Enabled" : "Disabled" },
              ],
              destinationLabel: "Open Feature Flags",
              destinationTarget: "feature-flags",
            };
          }

          if (action === "enable" || action === "disable") {
            const enable = action === "enable";
            const updated = setFlagEnabled(targetFlag.id, enable, {
              actor: user.name,
              stage: enable ? 100 : undefined,
              criterion,
              reason: "Updated via AI Copilot",
            });
            toast({
              title: `Feature flag ${enable ? "enabled" : "disabled"}`,
              description: `${targetFlag.name} (${targetFlag.scope}) updated.`,
            });
            return {
              ok: true,
              headline: `${targetFlag.name} ${enable ? "ENABLED" : "DISABLED"}`,
              detail: `Scope: ${targetFlag.scope} · Blast radius: ${radius.tenants.length} tenant(s), ${radius.accounts} account(s).`,
              metrics: [
                { label: "Scope", value: targetFlag.scope },
                { label: "Enabled", value: updated?.enabled ? "Yes" : "No" },
                { label: "Accounts", value: String(radius.accounts) },
              ],
              destinationLabel: "Open Feature Flags",
              destinationTarget: "feature-flags",
            };
          }

          return {
            ok: true,
            headline: `${targetFlag.name} (${targetFlag.enabled ? "Enabled" : "Disabled"} · ${targetFlag.rollout?.stage ?? (targetFlag.enabled ? 100 : 0)}%)`,
            detail: `Scope: ${targetFlag.scope} · Blast radius: ${radius.tenants.length} firm(s), ${radius.accounts} account(s).`,
            metrics: [
              { label: "Enabled", value: targetFlag.enabled ? "Yes" : "No" },
              { label: "Stage", value: `${targetFlag.rollout?.stage ?? (targetFlag.enabled ? 100 : 0)}%` },
              { label: "Affected Firms", value: String(radius.tenants.length) },
            ],
            destinationLabel: "Open Feature Flags",
            destinationTarget: "feature-flags",
          };
        }

        case "platform_fleet_risk_exposure": {
          const action = String(vals.action ?? "inspect");
          const riskTier = String(vals.riskTier ?? "Balanced") as RiskTier;
          const maxLeverage = Math.max(10, Math.min(500, Number(vals.maxLeverage) || 100));
          const summary = computeFleetRiskExposure(
            allTenants,
            tradingAccounts,
            breaches,
            positions,
          );

          if (action === "update_risk") {
            const res = updateTenantRiskProfile(targetTenantId, {
              riskTier,
              maxLeverage,
            });
            if (!res.ok) {
              return {
                ok: false,
                headline: res.title,
                detail: res.description,
                destinationLabel: "Open Fleet Risk Exposure",
                destinationTarget: "fleet-risk-exposure",
              };
            }
            recordAudit({
              actor: user.name,
              action: "risk.tenant_profile_updated",
              target: targetTenantId,
              tenantId: targetTenantId,
              severity: "warning",
              detail: `${targetTenantName} risk tier set to ${riskTier}, max leverage 1:${maxLeverage} via AI Copilot.`,
            });
            toast({ title: res.title, description: res.description });
            return {
              ok: true,
              headline: `Updated ${targetTenantName} risk tier to ${riskTier} (1:${maxLeverage})`,
              detail: `${res.description} Fleet funded exposure across all firms: $${summary.totalFundedCapital.toLocaleString()}.`,
              metrics: [
                { label: "Tenant Tier", value: riskTier },
                { label: "Max Leverage", value: `1:${maxLeverage}` },
                { label: "Fleet Funded Cap", value: `$${summary.totalFundedCapital.toLocaleString()}` },
              ],
              destinationLabel: "Open Fleet Risk Exposure",
              destinationTarget: "fleet-risk-exposure",
            };
          }

          const tenantProfile = readTenantRiskProfiles().find(
            (p) => p.tenantId === targetTenantId,
          );
          return {
            ok: true,
            headline: `Fleet Funded Capital: $${summary.totalFundedCapital.toLocaleString()} (${summary.criticalFirms} critical firm)`,
            detail: `${summary.totalFundedAccounts} funded / ${summary.totalChallengeAccounts} challenge accounts · ${summary.totalOpenBreaches} open breach(es) · ${targetTenantName} tier: ${tenantProfile?.riskTier ?? "Balanced"} (1:${tenantProfile?.maxLeverage ?? 100}).`,
            metrics: [
              { label: "Funded Capital", value: `$${summary.totalFundedCapital.toLocaleString()}` },
              { label: "Open Breaches", value: String(summary.totalOpenBreaches) },
              { label: "Critical Firms", value: String(summary.criticalFirms) },
            ],
            destinationLabel: "Open Fleet Risk Exposure",
            destinationTarget: "fleet-risk-exposure",
          };
        }

        case "platform_manage_risk_engine": {
          const action = String(vals.action ?? "inspect");
          const ruleId = String(vals.ruleId ?? "intraday-dd");
          const enableRule = Boolean(vals.enableRule);
          const nearMissPct = Math.max(50, Math.min(95, Number(vals.nearMissPct) || 80));
          const criticalDdPct = Math.max(60, Math.min(99, Number(vals.criticalDdPct) || 90));

          if (action === "toggle_rule") {
            const rules = readRules();
            const rule = rules.find((r) => r.id === ruleId) ?? rules[0];
            toggleRule(rule, enableRule);
            toast({
              title: `Risk rule ${enableRule ? "enabled" : "disabled"}`,
              description: `${rule.name} (${rule.scope})`,
            });
            const enabledCount = readRules().filter((r) => r.enabled).length;
            return {
              ok: true,
              headline: `${rule.name} ${enableRule ? "ENABLED" : "DISABLED"}`,
              detail: `${enabledCount}/${rules.length} global surveillance rules active across prop firms.`,
              metrics: [
                { label: "Rule", value: rule.name },
                { label: "Enabled", value: enableRule ? "Yes" : "No" },
                { label: "Active Rules", value: `${enabledCount}/${rules.length}` },
              ],
              destinationLabel: "Open Risk Engine",
              destinationTarget: "risk-engine",
            };
          }

          if (action === "tune_thresholds") {
            const cur = readThresholds();
            const res = applyThresholds({
              ...cur,
              nearMiss: String(nearMissPct),
              criticalDd: String(criticalDdPct),
            });
            toast({ title: res.title, description: res.description });
            return {
              ok: true,
              headline: `Updated fleet thresholds (Near-Miss ${nearMissPct}%, Critical DD ${criticalDdPct}%)`,
              detail: res.description,
              metrics: [
                { label: "Near-Miss Alert", value: `${nearMissPct}%` },
                { label: "Critical Drawdown", value: `${criticalDdPct}%` },
                { label: "Rapid Velocity", value: `${cur.rapid}%/min` },
              ],
              destinationLabel: "Open Risk Engine",
              destinationTarget: "risk-engine",
            };
          }

          const rules = readRules();
          const thr = readThresholds();
          const enabledCount = rules.filter((r) => r.enabled).length;
          return {
            ok: true,
            headline: `Risk Engine enforcing ${enabledCount}/${rules.length} automated rules`,
            detail: `Near-miss alert at ${thr.nearMiss}% · Critical DD at ${thr.criticalDd}% · Equity drop alert at ${thr.equityDrop}%.`,
            metrics: [
              { label: "Active Rules", value: `${enabledCount}/${rules.length}` },
              { label: "Near-Miss", value: `${thr.nearMiss}%` },
              { label: "Critical DD", value: `${thr.criticalDd}%` },
            ],
            destinationLabel: "Open Risk Engine",
            destinationTarget: "risk-engine",
          };
        }

        case "platform_intervene_payout": {
          const action = String(vals.action ?? "inspect");
          const scopeId = String(vals.tenantId ?? "all");
          const reason = String(vals.reason ?? "Verified via Platform AI Copilot settlement review").trim();
          const scopedTenant = scopeId === "all" ? undefined : scopeId;
          const rows = scopedTenant ? readTenantPayouts(scopedTenant) : readPayouts();
          const liability = getPendingLiability(scopedTenant);
          const buckets = getAgingBuckets(scopedTenant);

          if (action === "approve_oldest") {
            const target = rows.find((p) => p.status === "pending");
            if (!target) {
              return {
                ok: false,
                headline: "No pending payouts matched this scope",
                detail: "Open Payout Operations to inspect completed, processing, or held batches.",
                destinationLabel: "Open Payout Operations",
                destinationTarget: "payout-operations",
              };
            }
            const res = approvePayout(target.id, user.name, reason);
            if (!res.ok) {
              return { ok: false, headline: "Approval blocked", detail: res.error ?? "Could not approve payout." };
            }
            toast({ title: "Payout approved", description: `${target.id} ($${target.amount.toLocaleString()}) queued for settlement.` });
            return {
              ok: true,
              headline: `Approved payout ${target.id} ($${target.amount.toLocaleString()})`,
              detail: `${target.traderName} (${target.method}) moved to approved queue. Reason: ${reason}.`,
              metrics: [
                { label: "Payout ID", value: target.id },
                { label: "Amount", value: `$${target.amount.toLocaleString()}` },
                { label: "Remaining Pending", value: String(readPayouts().filter((p) => p.status === "pending").length) },
              ],
              destinationLabel: "Open Payout Operations",
              destinationTarget: "payout-operations",
            };
          }

          if (action === "retry_failed") {
            const target = rows.find((p) => p.status === "failed");
            if (!target) {
              return {
                ok: false,
                headline: "No failed payouts awaiting retry",
                detail: "All settlement rails are clean in this scope.",
                destinationLabel: "Open Payout Operations",
                destinationTarget: "payout-operations",
              };
            }
            const res = retryPayout(target.id, user.name, reason);
            if (!res.ok) {
              return { ok: false, headline: "Retry blocked", detail: res.error ?? "Could not retry payout." };
            }
            toast({ title: "Payout retry dispatched", description: `${target.id} re-queued for settlement.` });
            return {
              ok: true,
              headline: `Retried failed payout ${target.id} ($${target.amount.toLocaleString()})`,
              detail: `Failure reason (${target.failureReason ?? "provider timeout"}) cleared and re-queued.`,
              metrics: [
                { label: "Payout ID", value: target.id },
                { label: "Amount", value: `$${target.amount.toLocaleString()}` },
                { label: "New Status", value: "Processing" },
              ],
              destinationLabel: "Open Payout Operations",
              destinationTarget: "payout-operations",
            };
          }

          if (action === "release_hold") {
            const target = rows.find((p) => p.status === "on-hold");
            if (!target) {
              return {
                ok: false,
                headline: "No held payouts to release",
                detail: "No payouts are currently in compliance hold.",
                destinationLabel: "Open Payout Operations",
                destinationTarget: "payout-operations",
              };
            }
            const res = releasePayout(target.id, user.name, reason);
            if (!res.ok) {
              return { ok: false, headline: "Release blocked", detail: res.error ?? "Could not release hold." };
            }
            toast({ title: "Compliance hold released", description: `${target.id} returned to active payout queue.` });
            return {
              ok: true,
              headline: `Released compliance hold on ${target.id}`,
              detail: `${target.traderName} ($${target.amount.toLocaleString()}) restored to active queue.`,
              metrics: [
                { label: "Payout ID", value: target.id },
                { label: "Amount", value: `$${target.amount.toLocaleString()}` },
                { label: "Still Held", value: String(readPayouts().filter((p) => p.status === "on-hold").length) },
              ],
              destinationLabel: "Open Payout Operations",
              destinationTarget: "payout-operations",
            };
          }

          if (action === "hold_oldest") {
            const target = rows.find((p) => p.status === "pending");
            if (!target) {
              return {
                ok: false,
                headline: "No pending payout available to hold",
                detail: "Zero pending requests in this scope.",
                destinationLabel: "Open Payout Operations",
                destinationTarget: "payout-operations",
              };
            }
            const res = holdPayout(target.id, user.name, reason);
            if (!res.ok) {
              return { ok: false, headline: "Hold failed", detail: res.error ?? "Could not place hold." };
            }
            toast({ title: "Payout placed on hold", description: `${target.id} frozen for manual review.` });
            return {
              ok: true,
              headline: `Placed hold on ${target.id} ($${target.amount.toLocaleString()})`,
              detail: `${target.traderName} held under "${reason}".`,
              metrics: [
                { label: "Payout ID", value: target.id },
                { label: "Amount", value: `$${target.amount.toLocaleString()}` },
                { label: "On Hold Total", value: String(readPayouts().filter((p) => p.status === "on-hold").length) },
              ],
              destinationLabel: "Open Payout Operations",
              destinationTarget: "payout-operations",
            };
          }

          const totalUsd = liability.byCurrency.USD ?? 0;
          const agedGt24 = buckets["24-72h"] + buckets["72h-7d"] + buckets["7d+"];
          return {
            ok: true,
            headline: `Cross-tenant pending liability: $${totalUsd.toLocaleString()} across ${liability.rows} payout(s)`,
            detail: `Aging >24h: ${agedGt24} item(s) · Failed: ${rows.filter((p) => p.status === "failed").length} · On hold: ${rows.filter((p) => p.status === "on-hold").length}.`,
            metrics: [
              { label: "USD Liability", value: `$${totalUsd.toLocaleString()}` },
              { label: "Active Queue", value: String(liability.rows) },
              { label: "Failed / Hold", value: `${rows.filter((p) => p.status === "failed").length} / ${rows.filter((p) => p.status === "on-hold").length}` },
            ],
            destinationLabel: "Open Payout Operations",
            destinationTarget: "payout-operations",
          };
        }

        case "platform_billing_dunning": {
          const action = String(vals.action ?? "inspect");

          if (action === "create_invoice") {
            const res = createInvoice(targetTenantId);
            toast({ title: res.title, description: res.description });
            const breakdown = computeInvoiceFinancialBreakdown(readInvoices());
            return {
              ok: true,
              headline: `Created draft invoice ${res.invoice.invoiceNumber} for ${targetTenantName}`,
              detail: `${res.description} Updated platform MRR: $${breakdown.mrr.toLocaleString()}.`,
              metrics: [
                { label: "Invoice", value: res.invoice.invoiceNumber ?? "Draft" },
                { label: "Total w/ Tax", value: `$${res.invoice.total?.toLocaleString() ?? "0"}` },
                { label: "Platform MRR", value: `$${breakdown.mrr.toLocaleString()}` },
              ],
              destinationLabel: "Open Platform Billing",
              destinationTarget: "platform-billing",
            };
          }

          const records = readDunningRecords();
          const targetRec =
            records.find((r) => r.tenantId === targetTenantId && r.status !== "normal" && r.status !== "cancelled") ??
            records.find((r) => r.status !== "normal" && r.status !== "cancelled") ??
            records[0];

          if (action === "escalate_dunning") {
            if (!targetRec) {
              return { ok: false, headline: "No active dunning records", detail: "All tenant accounts are current." };
            }
            const res = escalateDunning(targetRec.id);
            toast({ title: res.title, description: res.description, variant: "destructive" });
            return {
              ok: true,
              headline: `Escalated dunning for ${targetRec.tenantName} ($${targetRec.amount.toLocaleString()})`,
              detail: res.description,
              metrics: [
                { label: "Tenant", value: targetRec.tenantName },
                { label: "Overdue Balance", value: `$${targetRec.amount.toLocaleString()}` },
                { label: "Days Past Due", value: `${targetRec.daysOverdue}d` },
              ],
              destinationLabel: "Open Send Billing & Dunning",
              destinationTarget: "send-billing",
            };
          }

          if (action === "send_reminder") {
            if (!targetRec) {
              return { ok: false, headline: "No active dunning records", detail: "All tenant accounts are current." };
            }
            const res = sendReminder(targetRec.id);
            toast({ title: res.title, description: res.description });
            return {
              ok: true,
              headline: `Dispatched payment reminder to ${targetRec.tenantName}`,
              detail: res.description,
              metrics: [
                { label: "Tenant", value: targetRec.tenantName },
                { label: "Balance", value: `$${targetRec.amount.toLocaleString()}` },
                { label: "Next Action", value: targetRec.nextAction },
              ],
              destinationLabel: "Open Send Billing & Dunning",
              destinationTarget: "send-billing",
            };
          }

          const breakdown = computeInvoiceFinancialBreakdown(readInvoices());
          return {
            ok: true,
            headline: `Platform MRR: $${breakdown.mrr.toLocaleString()} (ARR $${breakdown.arr.toLocaleString()})`,
            detail: `Outstanding invoices: $${breakdown.outstandingTotal.toLocaleString()} · Past due: ${breakdown.pastDueCount} · Active dunning queue: ${records.length} firm(s).`,
            metrics: [
              { label: "MRR", value: `$${breakdown.mrr.toLocaleString()}` },
              { label: "Outstanding", value: `$${breakdown.outstandingTotal.toLocaleString()}` },
              { label: "Dunning Records", value: String(records.length) },
            ],
            destinationLabel: "Open Platform Billing",
            destinationTarget: "platform-billing",
          };
        }

        case "platform_tenant_lifecycle_action": {
          const action = String(vals.action ?? "inspect");
          const reason = String(vals.reason ?? "Contract & residency review via Platform AI Copilot").trim();

          if (action === "activate" || action === "trial" || action === "suspend") {
            const nextStatus = action === "activate" ? "active" : action === "trial" ? "trial" : "suspended";
            updateTenant(targetTenantId, { status: nextStatus });
            recordAudit({
              actor: user.name,
              action: `tenant.lifecycle_${nextStatus}`,
              target: targetTenantId,
              tenantId: targetTenantId,
              severity: nextStatus === "suspended" ? "critical" : "info",
              detail: `${targetTenantName} lifecycle status set to "${nextStatus}" via AI Copilot. Reason: ${reason}.`,
            });
            toast({
              title: `Tenant status → ${nextStatus}`,
              description: `${targetTenantName} updated by ${user.name}.`,
              variant: nextStatus === "suspended" ? "destructive" : "default",
            });
            return {
              ok: true,
              headline: `${targetTenantName} transitioned to ${nextStatus.toUpperCase()}`,
              detail: `Reason logged: "${reason}". Status change persisted across firm workspace and billing checks.`,
              metrics: [
                { label: "Tenant", value: targetTenantName },
                { label: "Lifecycle", value: nextStatus.toUpperCase() },
                { label: "Contracted Price", value: targetTenant ? `$${effectiveMonthlyPrice(targetTenant).toLocaleString()}/mo` : "—" },
              ],
              destinationLabel: "Open Tenant Lifecycle",
              destinationTarget: "tenant-lifecycle",
            };
          }

          const contractSummary = summarizeTenantContracts(allTenants);
          const mrr = targetTenant ? effectiveMonthlyPrice(targetTenant) : 0;
          const renew = targetTenant ? renewalStatus(targetTenant.contract?.renewsAt) : "unconfigured";
          const entitlements = targetTenant ? effectiveEntitlements(targetTenant) : null;
          const kycLoc = targetTenant ? dataLocationFor(targetTenant, "kyc") : { location: "eu-central", pinned: false };

          return {
            ok: true,
            headline: `${targetTenantName} · $${mrr.toLocaleString()}/mo (${renew.replace("_", " ")})`,
            detail: `KYC data residency: ${kycLoc.location} (${kycLoc.pinned ? "pinned" : "default"}) · Entitlements: ${entitlements?.seats ?? 0} seats, ${entitlements?.storageGb ?? 0}GB · Fleet contracted MRR: $${contractSummary.contractedMrr.toLocaleString()}.`,
            metrics: [
              { label: "Tenant MRR", value: `$${mrr.toLocaleString()}` },
              { label: "KYC Residency", value: kycLoc.location },
              { label: "Expiring Soon", value: String(contractSummary.expiringSoonCount) },
            ],
            destinationLabel: "Open Contracts & Residency",
            destinationTarget: "tenant-contracts",
          };
        }

        case "platform_manage_provisioning_saga": {
          const action = String(vals.action ?? "inspect");
          const provState = readProvisioningState();
          const staleTenants = allTenants.filter((t) => isStaleProvisioning(t));

          if (action === "resume_blocked") {
            const blockedJob = provState.jobs.find((j) => j.state === "blocked" || j.state === "running");
            if (!blockedJob) {
              return {
                ok: false,
                headline: "No blocked or stalled provisioning jobs found",
                detail: "Launch a new tenant wizard in Create Tenant to run the 9-step saga pipeline.",
                destinationLabel: "Open Provisioning Saga",
                destinationTarget: "provisioning-saga",
              };
            }
            const resumed = resumeJob(blockedJob.id);
            recordAudit({
              actor: user.name,
              action: "provisioning.copilot_resume",
              target: blockedJob.id,
              tenantId: blockedJob.tenantId,
              severity: "info",
              detail: `Retried failed step on provisioning job ${blockedJob.id} (${blockedJob.tenantName}) via AI Copilot.`,
            });
            toast({
              title: resumed ? "Provisioning saga resumed" : "Saga runner already active",
              description: `${blockedJob.tenantName} (${blockedJob.id}) advancing.`,
            });
            return {
              ok: true,
              headline: resumed
                ? `Resumed provisioning saga for ${blockedJob.tenantName}`
                : `${blockedJob.tenantName} saga worker already active`,
              detail: `Failed step retried cleanly (${blockedJob.blocker?.message ?? "runner re-armed"}).`,
              metrics: [
                { label: "Job ID", value: blockedJob.id },
                { label: "Tenant", value: blockedJob.tenantName },
                { label: "Pipeline State", value: resumed ? "Running" : blockedJob.state },
              ],
              destinationLabel: "Open Provisioning Saga",
              destinationTarget: "provisioning-saga",
            };
          }

          if (action === "reattach_stale") {
            const stale = staleTenants[0];
            if (!stale) {
              return {
                ok: false,
                headline: "Zero orphaned provisioning tenants detected",
                detail: "All onboarding tenants have healthy active or completed saga workers.",
                destinationLabel: "Open Provisioning Saga",
                destinationTarget: "provisioning-saga",
              };
            }
            const job = reattachProvisioning({
              tenantId: stale.id,
              tenantName: stale.name,
              slug: stale.slug,
              plan: stale.plan,
              createdBy: user.name,
            });
            toast({ title: "Stale tenant re-attached", description: `Started fresh saga ${job.id} for ${stale.name}.` });
            return {
              ok: true,
              headline: `Re-attached stale tenant ${stale.name} (${job.id})`,
              detail: "9-step saga runner started and tenant status restored to provisioning.",
              metrics: [
                { label: "Tenant", value: stale.name },
                { label: "New Saga", value: job.id },
                { label: "Remaining Stale", value: String(Math.max(0, staleTenants.length - 1)) },
              ],
              destinationLabel: "Open Provisioning Saga",
              destinationTarget: "provisioning-saga",
            };
          }

          const blockedCount = provState.jobs.filter((j) => j.state === "blocked").length;
          return {
            ok: true,
            headline: `${provState.jobs.length} saga job(s) · ${blockedCount} blocked · ${staleTenants.length} stale tenant(s)`,
            detail: `Completed jobs: ${provState.jobs.filter((j) => j.state === "completed").length} · Running: ${provState.jobs.filter((j) => j.state === "running").length}.`,
            metrics: [
              { label: "Total Sagas", value: String(provState.jobs.length) },
              { label: "Blocked", value: String(blockedCount) },
              { label: "Stale Drafts", value: String(staleTenants.length) },
            ],
            destinationLabel: "Open Provisioning Saga",
            destinationTarget: "provisioning-saga",
          };
        }

        case "platform_security_sessions_impersonation": {
          const action = String(vals.action ?? "inspect");

          if (action === "start_view_as") {
            const session = startImpersonation({
              tenantId: targetTenantId,
              tenantName: targetTenantName,
              operator: { id: user.id, name: user.name },
              persona: { id: `${targetTenantId}-admin`, name: `${targetTenantName} Admin` },
            });
            toast({
              title: "Read-only View-As session started",
              description: `Scoped to ${targetTenantName} for 15 minutes (audit logged).`,
            });
            return {
              ok: true,
              headline: `Started 15m audited View-As session on ${targetTenantName}`,
              detail: `Session ${session.id} opened read-only by ${user.name}. Console authorization remains locked to platform operator identity.`,
              metrics: [
                { label: "Target Firm", value: targetTenantName },
                { label: "Window", value: "15 minutes" },
                { label: "Access Mode", value: "Read-Only" },
              ],
              destinationLabel: "Open Impersonation Audit",
              destinationTarget: "impersonation-audit",
            };
          }

          if (action === "revoke_stale_sessions") {
            const nonCurrent = consoleState.sessions.filter((s) => !s.current);
            for (const s of nonCurrent) {
              revokeSession(s.id, { id: user.id, name: user.name });
            }
            toast({
              title: "Non-current console sessions revoked",
              description: `Cleared ${nonCurrent.length} secondary session(s).`,
            });
            return {
              ok: true,
              headline: `Revoked ${nonCurrent.length} non-current console session(s)`,
              detail: "Current operator session preserved; revocation audit rows written.",
              metrics: [
                { label: "Revoked", value: String(nonCurrent.length) },
                { label: "Active Sessions", value: "1 (Current)" },
              ],
              destinationLabel: "Open Console Sessions",
              destinationTarget: "my-sessions",
            };
          }

          const activeImps = consoleState.impersonations.filter((i) => !i.endedAt).length;
          return {
            ok: true,
            headline: `${consoleState.sessions.length} active console session(s) · ${activeImps} active View-As session(s)`,
            detail: "15-minute session TTL & four-eyes View-As audit controls active.",
            metrics: [
              { label: "Console Sessions", value: String(consoleState.sessions.length) },
              { label: "Active View-As", value: String(activeImps) },
            ],
            destinationLabel: "Open Security Overview",
            destinationTarget: "security-overview",
          };
        }

        case "platform_decide_approval": {
          const action = String(vals.action ?? "approve");
          const reqId = String(vals.requestId ?? "NEXT_ELIGIBLE").trim();
          const pending = consoleState.approvals.filter(
            (a) => a.status === "pending_approval",
          );

          if (action === "inspect") {
            return {
              ok: true,
              headline: `${pending.length} pending Maker-Checker approval request(s)`,
              detail: `${pending.filter((a) => isEligibleApprover(user, a.initiator)).length} eligible for immediate sign-off by ${user.name}.`,
              metrics: [
                { label: "Pending Queue", value: String(pending.length) },
                { label: "Total Tracked", value: String(consoleState.approvals.length) },
              ],
              destinationLabel: "Open Approval Center",
              destinationTarget: "approval-center",
            };
          }

          const operatorRef = { id: user.id, name: user.name };
          const target =
            reqId && reqId !== "NEXT_ELIGIBLE"
              ? consoleState.approvals.find((a) => a.id === reqId)
              : pending.find((a) => a.origin !== "demo" && isEligibleApprover(user, a.initiator)) ??
                pending[0];

          if (!target) {
            return {
              ok: false,
              headline: "No pending approval requests to decide",
              detail: "Maker-Checker queue is empty.",
              destinationLabel: "Open Approval Center",
              destinationTarget: "approval-center",
            };
          }

          const result = decideApproval(target.id, operatorRef, action === "reject" ? "reject" : "approve");
          if (!result.ok) {
            return {
              ok: false,
              headline: `Maker-Checker check blocked (${result.code})`,
              detail: result.message,
              destinationLabel: "Open Approval Center",
              destinationTarget: "approval-center",
            };
          }

          toast({
            title: `Request ${action === "reject" ? "rejected" : "approved"}`,
            description: `${result.request.actionLabel} (initiated by ${result.request.initiator.name}).`,
          });
          return {
            ok: true,
            headline: `${action === "reject" ? "Rejected" : "Approved"} "${result.request.actionLabel}"`,
            detail: `Two-operator separation verified (${result.request.initiator.name} ≠ ${user.name}).`,
            metrics: [
              { label: "Request ID", value: result.request.id },
              { label: "Decision", value: result.request.status.replace("_", " ") },
              { label: "Remaining Pending", value: String(Math.max(0, pending.length - 1)) },
            ],
            destinationLabel: "Open Approval Center",
            destinationTarget: "approval-center",
          };
        }

        case "platform_manage_webhooks_apikeys": {
          const action = String(vals.action ?? "inspect");
          const webhookId = String(vals.webhookId ?? "wh-001");
          const hooks = listWebhooks();
          const keys = readApiKeys();
          const deliveries = listDeliveries();
          const targetWh = hooks.find((w) => w.id === webhookId) ?? hooks[0];

          if (action === "send_test") {
            const dlv = sendTestEvent(targetWh.id, user.name);
            toast({
              title: "Webhook test ping sent",
              description: `${targetWh.name}: HTTP ${dlv?.responseCode ?? 200} (${dlv?.status ?? "success"}).`,
            });
            return {
              ok: true,
              headline: `Dispatched test ping to ${targetWh.name} (${dlv?.responseCode ?? 200})`,
              detail: `Endpoint URL: ${targetWh.url} · Delivery latency ${dlv?.duration ?? 140}ms logged.`,
              metrics: [
                { label: "Endpoint", value: targetWh.name },
                { label: "Response", value: String(dlv?.responseCode ?? 200) },
                { label: "Total Deliveries", value: String(listDeliveries().length) },
              ],
              destinationLabel: "Open Webhooks",
              destinationTarget: "webhooks",
            };
          }

          if (action === "retry_failing") {
            const failing = hooks.find((w) => w.status === "failing") ?? targetWh;
            const res = retryWebhook(failing.id, user.name);
            toast({ title: "Webhook re-drive queued", description: `${failing.name} restored to active delivery.` });
            return {
              ok: true,
              headline: `Re-drove ${res?.name ?? failing.name} to ACTIVE`,
              detail: "Retry queued and endpoint health restored.",
              metrics: [
                { label: "Endpoint", value: failing.name },
                { label: "Status", value: "Active" },
                { label: "Success Rate", value: `${res?.successRate ?? 99}%` },
              ],
              destinationLabel: "Open Webhooks",
              destinationTarget: "webhooks",
            };
          }

          if (action === "pause_active") {
            const active = hooks.find((w) => w.id === webhookId && w.status === "active") ?? hooks.find((w) => w.status === "active");
            if (!active) {
              return { ok: false, headline: "No active webhook to pause", detail: "Select an active endpoint." };
            }
            pauseWebhook(active.id, user.name);
            toast({ title: "Webhook paused", description: `${active.name} deliveries suspended.` });
            return {
              ok: true,
              headline: `Paused webhook ${active.name}`,
              detail: `Deliveries to ${active.url} suspended by ${user.name}.`,
              metrics: [
                { label: "Endpoint", value: active.name },
                { label: "Status", value: "Paused" },
              ],
              destinationLabel: "Open Webhooks",
              destinationTarget: "webhooks",
            };
          }

          if (action === "resume_paused") {
            const paused = hooks.find((w) => w.id === webhookId && w.status === "paused") ?? hooks.find((w) => w.status === "paused");
            if (!paused) {
              return { ok: false, headline: "No paused webhook found", detail: "All endpoints are currently active or failing." };
            }
            resumeWebhook(paused.id, user.name);
            toast({ title: "Webhook resumed", description: `${paused.name} deliveries restarted.` });
            return {
              ok: true,
              headline: `Resumed webhook ${paused.name}`,
              detail: `Deliveries to ${paused.url} restarted.`,
              metrics: [
                { label: "Endpoint", value: paused.name },
                { label: "Status", value: "Active" },
              ],
              destinationLabel: "Open Webhooks",
              destinationTarget: "webhooks",
            };
          }

          const activeKeys = keys.filter((k) => k.status === "active").length;
          const badHooks = hooks.filter((w) => w.status === "failing" || w.status === "paused").length;
          return {
            ok: true,
            headline: `${activeKeys} active API keys · ${hooks.length} webhook endpoints (${badHooks} failing/paused)`,
            detail: `${deliveries.length} recent delivery attempt(s) logged across ${allTenants.length} firms.`,
            metrics: [
              { label: "Active API Keys", value: String(activeKeys) },
              { label: "Webhooks", value: String(hooks.length) },
              { label: "Failing / Paused", value: String(badHooks) },
            ],
            destinationLabel: "Open Webhooks",
            destinationTarget: "webhooks",
          };
        }

        case "platform_broadcast_announcement": {
          const action = String(vals.action ?? "publish");
          const title = String(vals.title ?? "Platform Operational Update").trim();
          const scope = String(vals.scope ?? "All tenants");
          const severity = String(vals.severity ?? "info") as "info" | "warning" | "critical";
          const message = String(vals.message ?? "All trading bridges remain active during scheduled telemetry maintenance.").trim();

          if (action === "expire_latest") {
            const visible = listAnnouncements().find((a) => a.status === "visible");
            if (!visible) {
              return { ok: false, headline: "No visible announcement to expire", detail: "All notices are already expired or scheduled." };
            }
            expireAnnouncement(visible.id, user.name);
            toast({ title: "Announcement expired", description: `"${visible.title}" removed from portals.` });
            return {
              ok: true,
              headline: `Expired announcement "${visible.title}"`,
              detail: `No longer shown to ${visible.scope}.`,
              metrics: [
                { label: "Expired ID", value: visible.id },
                { label: "Remaining Visible", value: String(listAnnouncements().filter((a) => a.status === "visible").length) },
              ],
              destinationLabel: "Open Announcements",
              destinationTarget: "announcements",
            };
          }

          if (action === "inspect") {
            const all = listAnnouncements();
            const visible = all.filter((a) => a.status === "visible").length;
            return {
              ok: true,
              headline: `${visible} visible announcement(s) (${all.length} total)`,
              detail: `Latest: "${all[0]?.title ?? "None"}" (${all[0]?.scope ?? "—"}).`,
              metrics: [
                { label: "Visible", value: String(visible) },
                { label: "Total", value: String(all.length) },
              ],
              destinationLabel: "Open Announcements",
              destinationTarget: "announcements",
            };
          }

          const created = publishAnnouncement({ title, message, scope, severity }, user.name);
          toast({ title: "Announcement published", description: `"${created.title}" → ${created.scope}.` });
          return {
            ok: true,
            headline: `Broadcast "${created.title}" to ${created.scope}`,
            detail: `Severity: ${created.severity.toUpperCase()} · Visible immediately in target firm portals.`,
            metrics: [
              { label: "Notice ID", value: created.id },
              { label: "Scope", value: created.scope },
              { label: "Severity", value: created.severity.toUpperCase() },
            ],
            destinationLabel: "Open Announcements",
            destinationTarget: "announcements",
          };
        }

        case "platform_ai_quota_compliance": {
          const action = String(vals.action ?? "inspect");
          const monthlyQuota = Math.max(10000, Number(vals.monthlyQuota) || 75000);
          const reportType = String(vals.reportType ?? "soc2") as "soc2" | "gdpr" | "pci";

          if (action === "increase_quota") {
            const quotas = readAiQuotas();
            const match = quotas.find((q) => q.tenant === targetTenantName) ?? quotas[0];
            const res = applyQuotaOverride(match.tenant, match.model, monthlyQuota);
            toast({ title: res.title, description: res.description });
            return {
              ok: true,
              headline: `Updated ${match.tenant} AI quota to ${monthlyQuota.toLocaleString()} tokens/mo`,
              detail: res.description,
              metrics: [
                { label: "Tenant", value: match.tenant },
                { label: "Model", value: match.model },
                { label: "New Quota", value: monthlyQuota.toLocaleString() },
              ],
              destinationLabel: "Open AI Usage & Quota",
              destinationTarget: "ai-usage-quota",
            };
          }

          if (action === "generate_compliance_report") {
            const report = generateReport(
              {
                type: reportType,
                period: "2026-10-01 to 2026-12-10",
                sections: ["Access Control", "Audit Trail", "Encryption", "Data Residency"],
              },
              user.name,
            );
            toast({ title: "Compliance report queued", description: `${report.name} generating (${report.sections.length} sections).` });
            return {
              ok: true,
              headline: `Queued ${reportType.toUpperCase()} compliance export (${report.id})`,
              detail: `${report.sections.length} audit sections staged · Track completion in Compliance Reports.`,
              metrics: [
                { label: "Report ID", value: report.id },
                { label: "Framework", value: reportType.toUpperCase() },
                { label: "Total Reports", value: String(listReports().length) },
              ],
              destinationLabel: "Open Compliance Reports",
              destinationTarget: "compliance-reports",
            };
          }

          if (action === "reset_counters") {
            const res = resetCounters();
            toast({ title: res.title, description: res.description });
            return {
              ok: true,
              headline: "Reset monthly AI token usage counters",
              detail: res.description,
              metrics: [
                { label: "Tenants Reset", value: String(readAiQuotas().length) },
                { label: "Overages", value: "0" },
              ],
              destinationLabel: "Open AI Usage & Quota",
              destinationTarget: "ai-usage-quota",
            };
          }

          const quotas = readAiQuotas();
          const flagged = quotas.filter((q) => q.status !== "normal").length;
          const reports = listReports();
          const schedules = listComplianceSchedules();
          return {
            ok: true,
            headline: `AI Quotas: ${flagged} warning/exceeded · ${reports.length} compliance report(s)`,
            detail: `${schedules.length} automated compliance schedules active.`,
            metrics: [
              { label: "Quota Warnings", value: String(flagged) },
              { label: "Reports", value: String(reports.length) },
              { label: "Schedules", value: String(schedules.length) },
            ],
            destinationLabel: "Open AI Usage & Quota",
            destinationTarget: "ai-usage-quota",
          };
        }

        case "platform_manage_marketplace_providers": {
          const action = String(vals.action ?? "inspect");
          const appId = String(vals.appId ?? "s1");
          const pool = readProviderPool();

          if (action === "release_quarantine") {
            releaseAllocation(targetTenantName, user.name);
            toast({ title: "Pool quarantine released", description: `${targetTenantName} returned to shared US delivery pool.` });
            return {
              ok: true,
              headline: `Released ${targetTenantName} from messaging pool quarantine`,
              detail: "Traffic returned to shared-us-east pool and audit row written.",
              metrics: [
                { label: "Tenant", value: targetTenantName },
                { label: "Pool", value: "shared-us-east" },
                {
                  label: "Quarantined Count",
                  value: String(readProviderPool().allocations.filter((a) => a.status === "quarantined").length),
                },
              ],
              destinationLabel: "Open Provider Pool",
              destinationTarget: "provider-pool",
            };
          }

          if (action === "quarantine_tenant") {
            quarantineAllocation(targetTenantName, "abuse report", user.name);
            toast({ title: "Tenant pool isolated", description: `${targetTenantName} routed to isolated-quarantine.`, variant: "destructive" });
            return {
              ok: true,
              headline: `Isolated ${targetTenantName} into quarantine pool`,
              detail: "Protects shared IP sender reputation across active prop firms.",
              metrics: [
                { label: "Tenant", value: targetTenantName },
                { label: "Pool", value: "isolated-quarantine" },
              ],
              destinationLabel: "Open Provider Pool",
              destinationTarget: "provider-pool",
            };
          }

          if (action === "rerun_sandbox") {
            applySandboxRerunMarketplaceApp(appId);
            const sub = readMarketplace().find((s) => s.id === appId);
            toast({ title: "Marketplace sandbox re-run", description: `${sub?.app ?? appId} checks executed cleanly.` });
            return {
              ok: true,
              headline: `Re-ran sandbox checks for ${sub?.app ?? appId}`,
              detail: "Security & webhook verification suite refreshed in App Marketplace.",
              metrics: [
                { label: "Submission", value: sub?.app ?? appId },
                { label: "Status", value: sub?.state ?? "in_review" },
              ],
              destinationLabel: "Open Marketplace Review",
              destinationTarget: "marketplace-review",
            };
          }

          const clusters = computeClusterUtilization(DEFAULT_BROKER_CLUSTERS, tradingAccounts);
          const quarantined = pool.allocations.filter((a) => a.status === "quarantined").length;
          const pendingApps = readMarketplace().filter(
            (s) => s.state === "submitted" || s.state === "in_review",
          ).length;
          const degradedProviders = PROVIDERS.filter((p) => p.status !== "operational").map((p) => providerName(p.id));
          return {
            ok: true,
            headline: `${clusters.length} broker clusters · ${quarantined} pool quarantine · ${pendingApps} app review(s)`,
            detail: `Degraded catalog providers: ${degradedProviders.join(", ") || "All operational"}.`,
            metrics: [
              { label: "Broker Clusters", value: String(clusters.length) },
              { label: "Pool Quarantined", value: String(quarantined) },
              { label: "App Reviews", value: String(pendingApps) },
            ],
            destinationLabel: "Open Provider Pool",
            destinationTarget: "provider-pool",
          };
        }

        case "platform_configure_tenant_integration": {
          const action = String(vals.action ?? "configure_and_sync");
          const rawProvId = String(vals.providerId ?? "sendgrid").trim();
          const prov = getCanonicalProviderById(rawProvId);
          if (!prov) {
            return {
              ok: false,
              headline: `Unknown provider "${rawProvId}"`,
              detail: `Provide any valid canonical or legacy ID across the ${BYOK_PROVIDER_CATALOG.length}-provider catalog (e.g., sendgrid, stripe, sumsub, onezero-ecosystem).`,
            };
          }
          const provId = prov.legacyRegistryId ?? prov.id;
          const tenantSlug = targetTenant?.slug ?? targetTenantId;
          const setupUrl = buildTenantConnectorSetupUrl(
            getPropAdminBaseUrl(),
            tenantSlug,
            provId,
          );

          if (action === "copy_setup_link") {
            if (typeof navigator !== "undefined" && navigator.clipboard) {
              void navigator.clipboard.writeText(setupUrl);
            }
            toast({
              title: "Self-service setup link copied",
              description: `Opens ${prov.name} directly on Step 2 in ${targetTenantName}'s Prop Admin.`,
            });
            return {
              ok: true,
              headline: `Generated setup link for ${prov.name} (${targetTenantName})`,
              detail: setupUrl,
              metrics: [
                { label: "Provider", value: prov.name },
                { label: "Tenant", value: targetTenantName },
                { label: "Landing Step", value: "Step 2 (Credentials)" },
              ],
              destinationLabel: "Open Integrations Tenant Setup",
              destinationTarget: "integrations",
              copyableValue: {
                label: "Tenant 1-Click Setup Link",
                value: setupUrl,
              },
            };
          }

          if (action === "disconnect_provider") {
            removeTenantDelegatedConnector(targetTenantId, provId);
            recordAudit({
              actor: user.name,
              action: "Disconnected tenant external integration via AI Copilot",
              target: `integration_connector:${targetTenantId}:${provId}`,
              tenantId: targetTenantId,
              severity: "warning",
              detail: `Disconnected ${prov.name} for ${targetTenantName} and synced via pfaas-integrations-sync.`,
            });
            toast({
              title: `${prov.name} disconnected`,
              description: `Removed delegated setup for ${targetTenantName}.`,
              variant: "destructive",
            });
            return {
              ok: true,
              headline: `Disconnected ${prov.name} for ${targetTenantName}`,
              detail: "Broadcasted removal over pfaas-integrations-sync and logged audit entry.",
              metrics: [
                { label: "Provider", value: prov.name },
                { label: "Status", value: "Disconnected" },
              ],
              destinationLabel: "Open Integrations Tenant Setup",
              destinationTarget: "integrations",
              copyableValue: {
                label: "Tenant 1-Click Setup Link",
                value: setupUrl,
              },
            };
          }

          const ownershipMode =
            String(vals.ownershipMode ?? "tenant_byok") === "platform_pool" &&
            prov.ownershipPolicy !== "pure_byok"
              ? "platform_pool"
              : "tenant_byok";
          const environment = String(vals.environment ?? "live") === "sandbox" ? "sandbox" : "live";
          const rawApiKey = String(vals.apiKey ?? "").trim();
          const primaryVal = String(vals.primaryConfigValue ?? "").trim();
          const secondaryVal = String(vals.secondaryConfigValue ?? "").trim();

          const builtConfig: Record<string, string> = {};
          const secretField = prov.fields.find((f) => f.secret || f.type === "secret");
          const nonSecretFields = prov.fields.filter(
            (f) => !f.secret && f.type !== "secret" && f.type !== "readonly_copy" && f.type !== "boolean",
          );
          if (secretField && rawApiKey) {
            builtConfig[secretField.key] = rawApiKey;
          }
          if (nonSecretFields[0] && primaryVal) {
            builtConfig[nonSecretFields[0].key] = primaryVal;
          }
          if (nonSecretFields[1] && secondaryVal) {
            builtConfig[nonSecretFields[1].key] = secondaryVal;
          }

          const saved = upsertTenantDelegatedConnector({
            tenantId: targetTenantId,
            tenantName: targetTenantName,
            providerId: provId,
            category: prov.category,
            ownershipMode,
            environment,
            config: builtConfig,
            webhookSecretFingerprint: maskSecretFingerprint(
              generateHmacSigningSecret(`${tenantSlug}:${provId}`),
            ),
            configuredBy: "platform_super_admin",
            configuredByName: user.name,
            dryRunPassed: true,
            dryRunLatencyMs: 118,
            status: "connected",
          });
          const keyFp = secretField && saved.config[secretField.key]
            ? saved.config[secretField.key]
            : ownershipMode === "platform_pool"
              ? "PFaaS Pooled KMS"
              : "No key supplied";

          recordAudit({
            actor: user.name,
            action: "Configured tenant external integration via AI Copilot",
            target: `integration_connector:${targetTenantId}:${provId}`,
            tenantId: targetTenantId,
            severity: "info",
            detail: `Enabled ${prov.name} for ${targetTenantName} (${ownershipMode}, ${environment}, fingerprint: ${keyFp}). Synced via pfaas-integrations-sync.`,
          });
          toast({
            title: `${prov.name} synced to ${targetTenantName}`,
            description: `${environment.toUpperCase()} · ${keyFp}`,
          });

          return {
            ok: true,
            headline: `Enabled ${prov.name} for ${targetTenantName} (${environment.toUpperCase()})`,
            detail: `Masked fingerprint: ${keyFp} · Synced live to Prop Admin via pfaas-integrations-sync.`,
            metrics: [
              { label: "Provider", value: prov.name },
              { label: "Mode", value: ownershipMode === "platform_pool" ? "Platform Pool" : "Tenant BYOK" },
              { label: "Fingerprint", value: keyFp },
              { label: "Synced Count", value: String(readTenantDelegatedConnectors().length) },
            ],
            destinationLabel: "Open Integrations Tenant Setup",
            destinationTarget: "integrations",
          };
        }

        case "platform_govern_byok_tier_matrix": {
          const action = String(vals.action ?? "update_tier_policy");
          const catId = String(vals.categoryId ?? "payment_gateways_apms") as IntegrationCategoryId;
          const planTier = String(vals.planTier ?? "growth") as SaasPlanTier;
          const accessMode = String(vals.accessMode ?? "byok_allowed") as TierAccessMode;
          const reason = String(vals.reason ?? "").trim();
          const catLabel = INTEGRATION_CATEGORY_MAP[catId]?.label ?? catId;

          if (action === "inspect_matrix") {
            const pol = readByokEntitlementPolicy();
            return {
              ok: true,
              headline: `35-category BYOK matrix · ${pol.tenantOverrides.length} per-tenant override(s)`,
              detail: `${catLabel}: Starter=${TIER_ACCESS_LABELS[pol.tierMatrix[catId].starter]}, Growth=${TIER_ACCESS_LABELS[pol.tierMatrix[catId].growth]}, Enterprise=${TIER_ACCESS_LABELS[pol.tierMatrix[catId].enterprise]}.`,
              metrics: [
                { label: "Categories", value: String(Object.keys(pol.tierMatrix).length) },
                { label: "Overrides", value: String(pol.tenantOverrides.length) },
                { label: "Growth Mode", value: TIER_ACCESS_LABELS[pol.tierMatrix[catId].growth] },
              ],
              destinationLabel: "Open Provider Pool & BYOK Matrix",
              destinationTarget: "provider-pool",
            };
          }

          if (action === "set_tenant_override") {
            if (!reason) {
              return {
                ok: false,
                headline: "Audit justification required",
                detail: "Enter a reason before saving a per-tenant BYOK override.",
              };
            }
            setTenantByokOverride({
              tenantId: targetTenantId,
              tenantName: targetTenantName,
              tenantTier: (targetTenant?.plan?.toLowerCase().includes("enterprise")
                ? "enterprise"
                : targetTenant?.plan?.toLowerCase().includes("starter")
                  ? "starter"
                  : "growth") as SaasPlanTier,
              category: catId,
              accessMode,
              reason,
              updatedBy: user.name,
            });
            recordAudit({
              actor: user.name,
              action: "Updated per-tenant BYOK override via AI Copilot",
              target: `integration_connector:${targetTenantId}:${catId}`,
              tenantId: targetTenantId,
              severity: "warning",
              detail: `${catLabel} for ${targetTenantName} → ${TIER_ACCESS_LABELS[accessMode]} (${reason})`,
            });
            toast({ title: "BYOK override saved", description: `${targetTenantName} · ${catLabel} → ${TIER_ACCESS_LABELS[accessMode]}` });
            return {
              ok: true,
              headline: `Overrode ${catLabel} for ${targetTenantName}`,
              detail: `Set to ${TIER_ACCESS_LABELS[accessMode]} and synced via pfaas-integrations-sync.`,
              metrics: [
                { label: "Tenant", value: targetTenantName },
                { label: "Access Mode", value: TIER_ACCESS_LABELS[accessMode] },
              ],
              destinationLabel: "Open Provider Pool & BYOK Matrix",
              destinationTarget: "provider-pool",
            };
          }

          updateTierByokPolicy(catId, planTier, accessMode);
          recordAudit({
            actor: user.name,
            action: "Updated BYOK tier policy via AI Copilot",
            target: `integration_connector:${catId}`,
            severity: "info",
            detail: `${catLabel} (${planTier}) → ${TIER_ACCESS_LABELS[accessMode]}`,
          });
          toast({ title: "Tier policy updated", description: `${catLabel} (${planTier}) → ${TIER_ACCESS_LABELS[accessMode]}` });
          return {
            ok: true,
            headline: `Updated ${catLabel} on ${planTier.toUpperCase()}`,
            detail: `Access mode set to ${TIER_ACCESS_LABELS[accessMode]} and broadcast to Prop Admin.`,
            metrics: [
              { label: "Plan Tier", value: planTier.toUpperCase() },
              { label: "Access Mode", value: TIER_ACCESS_LABELS[accessMode] },
            ],
            destinationLabel: "Open Provider Pool & BYOK Matrix",
            destinationTarget: "provider-pool",
          };
        }

        case "platform_master_vault_rotation_breaker": {
          const action = String(vals.action ?? "rotate_key");
          const provId = String(vals.providerId ?? "stripe").trim();
          const newSecret = String(vals.newMasterSecret ?? "").trim();
          const graceHours = Number(vals.graceHours ?? 24) as 0 | 24 | 72;

          if (action === "inspect_vault") {
            const map = readMasterVaultMap();
            const entries = Object.values(map);
            const tripped = entries.filter((e) => e.circuitBreakerTripped).length;
            return {
              ok: true,
              headline: `Master Vault · ${entries.length} pooled providers · ${tripped} breaker(s) open`,
              detail: tripped > 0 ? "Review open circuit breakers in Provider Registry before restoring traffic." : "All pooled rails operational.",
              metrics: [
                { label: "Vault Entries", value: String(entries.length) },
                { label: "Breakers Open", value: String(tripped) },
              ],
              destinationLabel: "Open Master Pooled Vault",
              destinationTarget: "provider-registry",
            };
          }

          if (action === "trip_breaker" || action === "restore_breaker") {
            if (
              !can("platform.config.manage", user) &&
              !can("platform.emergency.manage", user)
            ) {
              return {
                ok: false,
                headline: "Permission required",
                detail:
                  "Master circuit breakers require platform.config.manage or platform.emergency.manage permission.",
              };
            }
            const tripped = action === "trip_breaker";
            const updated = toggleMasterCircuitBreaker(provId, tripped, user.name);
            updatePlatformPoolGovernance(provId, { circuitBreakerTripped: tripped });
            recordAudit({
              actor: user.name,
              action: tripped ? "Tripped master circuit breaker via AI Copilot" : "Restored master circuit breaker via AI Copilot",
              target: `master_vault:${provId}`,
              severity: tripped ? "critical" : "info",
              detail: `${provId} breaker ${tripped ? "OPEN (failover active)" : "CLOSED (traffic restored)"}.`,
            });
            toast({
              title: tripped ? `Breaker tripped: ${provId}` : `Breaker restored: ${provId}`,
              description: tripped ? "Dependent prop firms shifted to failover chain." : "Primary pooled traffic resumed.",
              variant: tripped ? "destructive" : "default",
            });
            return {
              ok: true,
              headline: `${tripped ? "Tripped" : "Restored"} circuit breaker on ${provId}`,
              detail: `Status: ${updated.status} · Dependent tenants updated live via pfaas-integrations-sync.`,
              metrics: [
                { label: "Provider", value: provId },
                { label: "Breaker", value: tripped ? "OPEN" : "CLOSED" },
                { label: "Status", value: updated.status },
              ],
              destinationLabel: "Open Master Pooled Vault",
              destinationTarget: "provider-registry",
            };
          }

          if (
            !can("platform.config.manage", user) &&
            !can("platform.emergency.manage", user)
          ) {
            return {
              ok: false,
              headline: "Permission required",
              detail:
                "Master key rotation requires platform.config.manage or platform.emergency.manage permission.",
            };
          }
          if (newSecret.length < 10) {
            return {
              ok: false,
              headline: "Master secret key too short",
              detail: "Enter at least 10 characters in New Write-Only Master Secret Key to perform dual-key rotation.",
            };
          }
          const rotated = rotateMasterVaultKey(provId, newSecret, user.name, graceHours);
          recordAudit({
            actor: user.name,
            action: "Rotated master pooled key via AI Copilot",
            target: `master_vault:${provId}`,
            severity: "warning",
            detail: `Rotated ${provId} to ${rotated.fingerprint} (${graceHours}h dual-key grace period).`,
          });
          toast({ title: `Master key rotated: ${provId}`, description: `Fingerprint: ${rotated.fingerprint}` });
          return {
            ok: true,
            headline: `Rotated master key for ${provId} (${graceHours}h grace)`,
            detail: `New active fingerprint: ${rotated.fingerprint}${rotated.graceFingerprint ? ` · Grace: ${rotated.graceFingerprint}` : ""}.`,
            metrics: [
              { label: "New Fingerprint", value: rotated.fingerprint },
              { label: "Grace Window", value: `${graceHours}h` },
            ],
            destinationLabel: "Open Master Pooled Vault",
            destinationTarget: "provider-registry",
          };
        }

        case "platform_manage_failover_chains": {
          const action = String(vals.action ?? "set_order");
          const catId = String(vals.categoryId ?? "transactional_email") as IntegrationCategoryId;
          const catLabel = INTEGRATION_CATEGORY_MAP[catId]?.shortLabel ?? catId;

          if (action === "inspect_chains") {
            const chains = readFailoverChains();
            return {
              ok: true,
              headline: `${Object.keys(chains).length} failover chains active`,
              detail: `${catLabel}: ${(chains[catId] ?? []).join(" → ") || "none configured"}.`,
              metrics: [
                { label: "Active Chains", value: String(Object.keys(chains).length) },
                { label: "Primary", value: (chains[catId] ?? [])[0] ?? "—" },
              ],
              destinationLabel: "Open Provider Pool & Failover",
              destinationTarget: "provider-pool",
            };
          }

          const order = String(vals.orderedProviderIds ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (order.length === 0) {
            return {
              ok: false,
              headline: "No provider IDs provided",
              detail: "Enter at least one comma-separated canonical provider ID.",
            };
          }
          const updated = setCategoryFailoverOrder(catId, order);
          recordAudit({
            actor: user.name,
            action: "Updated failover chain via AI Copilot",
            target: `failover_chain:${catId}`,
            severity: "info",
            detail: `${catLabel} cascade → ${order.join(" → ")}`,
          });
          toast({ title: "Failover chain updated", description: `${catLabel}: ${order.join(" → ")}` });
          return {
            ok: true,
            headline: `Updated ${catLabel} failover cascade`,
            detail: `New priority order: ${(updated[catId] ?? order).join(" → ")}.`,
            metrics: [
              { label: "Primary", value: order[0] },
              { label: "Fallbacks", value: String(Math.max(0, order.length - 1)) },
            ],
            destinationLabel: "Open Provider Pool & Failover",
            destinationTarget: "provider-pool",
          };
        }

        case "platform_triage_byok_fleet_dlq": {
          const action = String(vals.action ?? "inspect_fleet");
          const severity = String(vals.severityFilter ?? "all");
          const issues = readFleetByokIssues().filter((i) => severity === "all" || i.status === severity);
          const summary = computeFleetByokSummary(readFleetByokIssues());
          const quarantinedDlq = readWebhookDiagnostics().filter((e) => e.status === "quarantined_dlq").length;

          if (action === "notify_degraded_tenants") {
            for (const item of issues) {
              notifyTenantAdminOfIssue(item.id);
            }
            recordAudit({
              actor: user.name,
              action: "Dispatched zero-knowledge BYOK alerts via AI Copilot",
              target: "fleet_byok_telemetry",
              severity: "warning",
              detail: `Notified ${issues.length} tenant admin(s) of degraded/error connectors without accessing tenant secrets.`,
            });
            toast({ title: `Notified ${issues.length} tenant admin(s)`, description: "Zero-knowledge alerts sent with DLQ replay links." });
            return {
              ok: true,
              headline: `Dispatched ${issues.length} zero-knowledge BYOK alert(s)`,
              detail: "Tenant admins received error codes and self-service rotation guidance without exposing raw secrets.",
              metrics: [
                { label: "Alerts Sent", value: String(issues.length) },
                { label: "Open DLQ Items", value: String(summary.openDlqItems) },
              ],
              destinationLabel: "Open Integrations Fleet Telemetry",
              destinationTarget: "integrations",
            };
          }

          if (action === "replay_all_dlq") {
            replayAllQuarantinedWebhooks();
            recordAudit({
              actor: user.name,
              action: "Replayed quarantined provider webhook DLQ via AI Copilot",
              target: "provider_webhook_dlq",
              severity: "info",
              detail: `Chronologically replayed ${quarantinedDlq} quarantined external webhook event(s).`,
            });
            toast({ title: "Chronological DLQ replay complete", description: `Replayed ${quarantinedDlq} quarantined event(s).` });
            return {
              ok: true,
              headline: `Replayed ${quarantinedDlq} quarantined webhook DLQ event(s)`,
              detail: "External provider failure contracts reconciled chronologically.",
              metrics: [
                { label: "Events Replayed", value: String(quarantinedDlq) },
                { label: "24h Success", value: `${summary.webhookSuccessRatePct}%` },
              ],
              destinationLabel: "Open Webhooks Diagnostics",
              destinationTarget: "webhooks",
            };
          }

          return {
            ok: true,
            headline: `${summary.totalActiveConnectors.toLocaleString()} active connectors · ${summary.byokSharePct}% BYOK · ${quarantinedDlq} quarantined DLQ`,
            detail: `${issues.length} matching degraded/error tenant rail(s) across 35 categories.`,
            metrics: [
              { label: "Active Connectors", value: summary.totalActiveConnectors.toLocaleString() },
              { label: "BYOK Share", value: `${summary.byokSharePct}%` },
              { label: "Quarantined DLQ", value: String(quarantinedDlq) },
              { label: "Degraded Rails", value: String(issues.length) },
            ],
            destinationLabel: "Open Integrations Fleet Telemetry",
            destinationTarget: "integrations",
          };
        }

        case "platform_two_tier_pool_pricing": {
          const action = String(vals.action ?? "update_pricing");
          const provId = String(vals.providerId ?? "sumsub");
          const poolEnabled = Boolean(vals.poolEnabled);
          const wholesale = Math.max(0, Number(vals.wholesaleUnitCostUsd) || 0);
          const billed = Math.max(0, Number(vals.tenantBilledPriceUsd) || 0);

          if (action === "inspect_margins") {
            const list = readExternalProviders().filter((p) => p.poolSupported);
            const avgMargin = list.length
              ? (
                  list.reduce(
                    (s, p) =>
                      s +
                      (p.tenantBilledPriceUsd > 0
                        ? ((p.tenantBilledPriceUsd - p.wholesaleUnitCostUsd) / p.tenantBilledPriceUsd) * 100
                        : 0),
                    0,
                  ) / list.length
                ).toFixed(1)
              : "0.0";
            return {
              ok: true,
              headline: `${list.length} pool-eligible enterprise providers · avg margin ${avgMargin}%`,
              detail: "Edit COGS or tenant-billed markup inline here or inside Provider Registry.",
              metrics: [
                { label: "Pooled Providers", value: String(list.length) },
                { label: "Avg Margin", value: `${avgMargin}%` },
              ],
              destinationLabel: "Open Two-Tier Control Plane",
              destinationTarget: "provider-registry",
            };
          }

          const marginPct = billed > 0 ? (((billed - wholesale) / billed) * 100).toFixed(0) : "0";
          updatePlatformPoolGovernance(
            provId,
            action === "toggle_pool"
              ? { poolEnabled }
              : { wholesaleUnitCostUsd: wholesale, tenantBilledPriceUsd: billed, poolEnabled },
          );
          recordAudit({
            actor: user.name,
            action: "Updated Two-Tier pool pricing via AI Copilot",
            target: `two_tier_pool:${provId}`,
            severity: "info",
            detail: `${provId}: pool=${poolEnabled ? "enabled" : "byok_only"}, COGS=$${wholesale.toFixed(2)}, Billed=$${billed.toFixed(2)} (${marginPct}% margin).`,
          });
          toast({ title: `Updated ${provId} pricing`, description: `Margin: ${marginPct}% · synced live.` });
          return {
            ok: true,
            headline: `Updated ${provId} Two-Tier pool governance`,
            detail: `Pool: ${poolEnabled ? "Enabled" : "BYOK Only"} · COGS $${wholesale.toFixed(2)} vs. Billed $${billed.toFixed(2)} (${marginPct}% margin).`,
            metrics: [
              { label: "Wholesale COGS", value: `$${wholesale.toFixed(2)}` },
              { label: "Tenant Billed", value: `$${billed.toFixed(2)}` },
              { label: "Gross Margin", value: `${marginPct}%` },
            ],
            destinationLabel: "Open Two-Tier Control Plane",
            destinationTarget: "provider-registry",
          };
        }

        default:
          return {
            ok: false,
            headline: "Unhandled workflow",
            detail: "Pick a supported Platform Admin prompt workflow.",
          };
      }
    },
    [
      user,
      openApprovals,
      pendingArenaRequests,
      consoleState.approvals,
      consoleState.sessions,
      consoleState.impersonations,
    ],
  );

  const onNavigateDestination = useCallback(
    (target: string) => {
      if (!target) return;
      const [viewId, qs] = target.split("?");
      if (!viewId) return;
      const params = qs ? Object.fromEntries(new URLSearchParams(qs).entries()) : undefined;
      navigate(viewId, params);
    },
    [navigate],
  );

  const contextSelectors: CopilotContextSelector[] = useMemo(
    () => [
      {
        id: "platform-target-tenant",
        label: "Review tenant",
        value: selectedTenantObj?.id ?? selectedTenantId,
        options: tenantsList.map((t) => ({
          value: t.id,
          label: `${t.name} · ${t.plan.toUpperCase()}`,
        })),
        onChange: (val) => setSelectedTenantId(val),
        modes: ["chat", "analyze", "review"],
      },
    ],
    [selectedTenantObj, selectedTenantId, tenantsList],
  );

  const selectedArenaPolicy = useMemo(
    () => arena.tenantConfigs[selectedTenantId],
    [arena.tenantConfigs, selectedTenantId],
  );

  const liveSnapshots: Partial<Record<CopilotModeId, CopilotLiveSnapshot>> = useMemo(
    () => ({
      analyze: {
        title: `Fleet Telemetry · Focus: ${selectedTenantObj?.name ?? "Alpha Capital"}`,
        subtitle: `${tenantsList.length} prop firms · MRR $${billingBreakdown.mrr.toLocaleString()} · Funded $${(fleetRisk.totalFundedCapital / 1_000_000).toFixed(2)}M`,
        freshnessLabel: openIncidents.length > 0 ? `${openIncidents.length} Open Incidents` : "Fleet Nominal",
        metrics: [
          { label: "Open Incidents", value: String(openIncidents.length), tone: openIncidents.length > 0 ? "warning" : "positive" },
          { label: "Failed Jobs", value: String(failedJobsCount), tone: failedJobsCount > 0 ? "danger" : "positive" },
          { label: "Payout Exceptions", value: String(payoutExceptionsCount), tone: payoutExceptionsCount > 0 ? "warning" : "positive" },
          { label: "Platform MRR", value: `$${billingBreakdown.mrr.toLocaleString()}` },
        ],
      },
      briefing: {
        title: "Platform Operations & Incident Monitor",
        subtitle: `Incidents, scheduler, payouts, BYOK DLQ (${byokSummary.openDlqItems}) & kill switches`,
        freshnessLabel:
          activeKillSwitches > 0 || openIncidents.length > 0 || trippedBreakers > 0
            ? "Attention Required"
            : "Fleet Nominal",
        metrics: [
          { label: "Open Incidents", value: String(openIncidents.length), tone: openIncidents.length > 0 ? "warning" : "positive" },
          { label: "Failed Cron Jobs", value: String(failedJobsCount), tone: failedJobsCount > 0 ? "danger" : "positive" },
          { label: "BYOK / DLQ", value: `${byokSummary.openDlqItems} DLQ`, tone: byokSummary.openDlqItems > 25 ? "warning" : "positive" },
          { label: "Engaged Switches", value: String(activeKillSwitches), tone: activeKillSwitches > 0 ? "danger" : "positive" },
        ],
      },
      review: {
        title: `${selectedTenantObj?.name ?? "Alpha Capital"} · Entitlements & Risk`,
        subtitle: `${(selectedTenantObj?.plan ?? "growth").toUpperCase()} tier · ${selectedTenantObj?.currency ?? "USD"} · Contract $${selectedTenantObj ? effectiveMonthlyPrice(selectedTenantObj).toLocaleString() : "1,900"}/mo`,
        freshnessLabel: "Fresh snapshot checked",
        metrics: [
          { label: "Enabled Modules", value: String(selectedTenantObj?.enabledModules.length ?? 0) },
          {
            label: "Delegated Integrations",
            value: String(
              delegatedConnectors.filter((c) => c.tenantId === selectedTenantId).length,
            ),
          },
          { label: "Max Arena Stake", value: `$${selectedArenaPolicy?.maxEntryFeeUsd ?? 500}` },
          { label: "Open Approvals", value: String(openApprovals) },
        ],
      },
    }),
    [
      tenantsList.length,
      billingBreakdown.mrr,
      fleetRisk.totalFundedCapital,
      openIncidents.length,
      failedJobsCount,
      payoutExceptionsCount,
      activeKillSwitches,
      openApprovals,
      selectedTenantObj,
      selectedTenantId,
      selectedArenaPolicy,
      byokSummary.openDlqItems,
      delegatedConnectors,
      trippedBreakers,
    ],
  );

  const briefingView: CopilotBriefingView = useMemo(
    () => ({
      title: "Platform incidents, scheduler & governance queue",
      subtitle: "Inspect live provider incidents, failed background jobs, overdue dunning, approvals, and kill switches.",
      searchPlaceholder: "Search incidents, jobs, firms, approvals or kill switches...",
      sourceLabel: "Platform Super Admin telemetry, billing & governance stores",
      categories: ["All", "Incidents", "External Integrations", "Jobs", "Approvals", "Kill Switches", "Ops Tasks"],
      externalLabel: "Open Incident Center",
      externalTarget: "incident-center",
      items: [
        ...byokIssues.slice(0, 3).map((issue) => ({
          id: `byok-${issue.id}`,
          timeLabel: issue.status.toUpperCase(),
          dateLabel: issue.tenantName,
          category: "External Integrations",
          badgeText: `${issue.dlqCount} DLQ`,
          badgeTone: (issue.status === "error" ? "high" : "medium") as "high" | "medium",
          title: `${issue.providerName} · ${issue.errorCode}`,
          meta: issue.errorSummary,
          actionLabel: "Triage in Copilot",
          actionPrompt: "Triage degraded tenant BYOK connectors, notify tenant admins and replay quarantined provider webhook DLQ",
        })),
        ...openIncidents.slice(0, 4).map((inc) => ({
          id: `inc-${inc.id}`,
          timeLabel: inc.currentSeverity.toUpperCase(),
          dateLabel: inc.providerId ? providerName(inc.providerId) : inc.affectedTenantIds.join(", ") || "Platform",
          category: "Incidents",
          badgeText: inc.currentSeverity === "critical" ? "Critical Incident" : "Active Incident",
          badgeTone: (inc.currentSeverity === "critical" || inc.currentSeverity === "high" ? "high" : "medium") as "high" | "medium",
          title: `${inc.id} · ${inc.title}`,
          meta: `${inc.currentImpact} · Owner: ${inc.owner}`,
          actionLabel: "Triage in Copilot",
          actionPrompt: inc.providerId
            ? `Acknowledge ${inc.providerId} provider correlation and triage ${inc.id}`
            : `Escalate incident ${inc.id}`,
        })),
        ...liveJobs
          .filter((j) => j.status === "failed" || j.status === "paused")
          .map((job) => ({
            id: `job-${job.id}`,
            timeLabel: job.status.toUpperCase(),
            dateLabel: job.schedule ?? "on-demand",
            category: "Jobs",
            badgeText: job.status === "failed" ? `${job.failureCount} Failure(s)` : "Paused Schedule",
            badgeTone: (job.status === "failed" ? "high" : "medium") as "high" | "medium",
            title: `${job.name} (${job.id})`,
            meta: job.status === "failed" ? `Last error: ${job.lastFailure}` : "Schedule paused awaiting operator resume",
            actionLabel: job.status === "failed" ? "Retry in Copilot" : "Resume job",
            actionPrompt:
              job.status === "failed"
                ? `Retry failed background job ${job.id} now`
                : `Resume paused background job ${job.id}`,
          })),
        ...dunningList.slice(0, 2).map((dun) => ({
          id: `dun-${dun.id}`,
          timeLabel: `${dun.daysOverdue}d PAST DUE`,
          dateLabel: dun.tenantName,
          category: "Ops Tasks",
          badgeText: `$${dun.amount.toLocaleString()} Overdue`,
          badgeTone: "high" as const,
          title: `Dunning follow-up: ${dun.tenantName}`,
          meta: `Last reminder: ${dun.lastReminderAt} · Next: ${dun.nextAction} · Status: ${dun.status}`,
          actionLabel: "Manage dunning",
          actionPrompt: `Escalate overdue dunning record for ${dun.tenantName}`,
        })),
        ...arena.accessRequests
          .filter((r) => r.status === "pending")
          .map((req) => ({
            id: `ar-${req.id}`,
            timeLabel: "ARENA REQ",
            dateLabel: req.tenantName,
            category: "Approvals",
            badgeText: "Cross-Challenge Request",
            badgeTone: "medium" as const,
            title: `${req.tenantName} requested Cross-Challenge Arena unlock ($${req.requestedCapUsd ?? 500} cap)`,
            meta: req.justification,
            actionLabel: "Approve in Copilot",
            actionPrompt: `Enable Cross-Challenge Battle Arena for ${req.tenantName} with $${req.requestedCapUsd ?? 500} max wager`,
          })),
        ...killSwitches.map((ks) => ({
          id: `ks-${ks.moduleId}`,
          timeLabel: ks.disabled ? "HALTED" : "NOMINAL",
          dateLabel: ks.moduleId,
          category: "Kill Switches",
          badgeText: ks.disabled ? "Kill-Switch Engaged" : "Healthy Module",
          badgeTone: (ks.disabled ? "high" : "low") as "high" | "low",
          title: `${ks.moduleName} (${ks.moduleId})`,
          meta: ks.disabled ? `Disabled by ${ks.disabledBy ?? "Operator"}` : "Operating normally across all tenants",
          actionLabel: ks.disabled ? "Release switch" : "Manage switch",
          actionPrompt: `${ks.disabled ? "Release" : "Engage"} fleet kill switch for ${ks.moduleId}`,
        })),
        ...openTasks.slice(0, 3).map((task) => ({
          id: `task-${task.id}`,
          timeLabel: task.priority.toUpperCase(),
          dateLabel: task.dueDate,
          category: "Ops Tasks",
          badgeText: `${task.category} · ${task.priority}`,
          badgeTone: (task.priority === "urgent" || task.priority === "high" ? "high" : "medium") as "high" | "medium",
          title: task.title,
          meta: task.description,
          actionLabel: "Triage task",
          actionPrompt: `Review pending ops task: ${task.title}`,
        })),
      ],
    }),
    [byokIssues, openIncidents, liveJobs, dunningList, arena.accessRequests, killSwitches, openTasks],
  );

  return {
    role: "platform_admin",
    roleLabel: `Platform ${roleProfile.title}`,
    headline: "Platform AI Task Copilot",
    description:
      "Operate 290+ external integrations, incidents, cron jobs, backups, feature flags, fleet risk, payouts, billing, tenant lifecycles, security sessions, webhooks, and compliance from one command.",
    contextChips: [
      { label: "Tenants", value: String(tenantsList.length) },
      { label: "Incidents", value: String(openIncidents.length) },
      { label: "Failed Jobs", value: String(failedJobsCount) },
      { label: "Approvals", value: String(openApprovals) },
      { label: "BYOK / DLQ", value: `${byokSummary.openDlqItems} DLQ` },
      { label: "Blocked Sagas", value: String(provisioningState.jobs.filter((j) => j.state === "blocked").length) },
    ],
    planningContext,
    contextSelectors,
    liveSnapshots,
    briefingView,
    onExecutePlan,
    onNavigateDestination,
  };
}
