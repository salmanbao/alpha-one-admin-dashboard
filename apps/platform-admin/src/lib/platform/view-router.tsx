/**
 * PFaaS Platform — Dashboard View Router
 *
 * Resolves a view id (from router state) to a React component.
 * Only super-admin views for platform-admin app. Every view is loaded
 * lazily on first open so the initial route ships only the shell.
 */

import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "@pfaas/ui";

const ViewSkeleton = () => (
  <div className="flex min-h-[60vh] w-full items-center justify-center p-8">
    <Skeleton className="h-48 w-full max-w-xl" />
  </div>
);

export type ViewComponent = ComponentType<{ params: Record<string, string> }>;

export const viewRegistry: Record<string, ViewComponent> = {
  /* super-admin — pages defined inside the barrel; the rest are deep imports */
  "super-overview": dynamic(
    () =>
      import("@/modules/super-admin/super-overview").then((m) => ({
        default: m.SuperAdminOverviewPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-overview": dynamic(
    () =>
      import("@/modules/super-admin/super-overview").then((m) => ({
        default: m.SuperAdminOverviewPage,
      })),
    { loading: ViewSkeleton },
  ),
  "invoice-detail": dynamic(
    () =>
      import("@/modules/super-admin/invoice-detail-page").then((m) => ({
        default: m.InvoiceDetailPage,
      })),
    { loading: ViewSkeleton },
  ),
  /* R4-03 — role surfaces registered alongside the restored registry */
  "create-role": dynamic(
    () =>
      import("@/modules/super-admin/create-role-page").then((m) => ({
        default: m.CreateRolePage,
      })),
    { loading: ViewSkeleton },
  ),
  "manage-permissions": dynamic(
    () =>
      import("@/modules/super-admin/manage-permissions-page").then((m) => ({
        default: m.ManagePermissionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  tenants: dynamic(
    () =>
      import("@/modules/super-admin/super-admin-pages").then((m) => ({
        default: m.TenantsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "module-catalog": dynamic(
    () =>
      import("@/modules/super-admin/super-admin-pages").then((m) => ({
        default: m.ModuleCatalogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-operations": dynamic(
    () =>
      import("@/modules/super-admin/platform-operations-page").then((m) => ({
        default: m.PlatformOperationsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "emergency-controls": dynamic(
    () =>
      import("@/modules/super-admin/emergency-controls-page").then((m) => ({
        default: m.EmergencyControlsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "cross-tenant-queues": dynamic(
    () =>
      import("@/modules/super-admin/cross-tenant-queues-page").then((m) => ({
        default: m.CrossTenantQueuesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "provider-registry": dynamic(
    () =>
      import("@/modules/super-admin/provider-registry-page").then((m) => ({
        default: m.ProviderRegistryPage,
      })),
    { loading: ViewSkeleton },
  ),
  "jobs-dashboard": dynamic(
    () =>
      import("@/modules/super-admin/jobs-dashboard-page").then((m) => ({
        default: m.JobsDashboardPage,
      })),
    { loading: ViewSkeleton },
  ),
  deployments: dynamic(
    () =>
      import("@/modules/super-admin/deployments-page").then((m) => ({
        default: m.DeploymentsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "backups-dr": dynamic(
    () =>
      import("@/modules/super-admin/backups-dr-page").then((m) => ({
        default: m.BackupsDrPage,
      })),
    { loading: ViewSkeleton },
  ),
  "approval-center": dynamic(
    () =>
      import("@/modules/super-admin/approval-center-page").then((m) => ({
        default: m.ApprovalCenterPage,
      })),
    { loading: ViewSkeleton },
  ),
  "incident-center": dynamic(
    () =>
      import("@/modules/super-admin/incident-center-page").then((m) => ({
        default: m.IncidentCenterPage,
      })),
    { loading: ViewSkeleton },
  ),
  "feature-flags": dynamic(
    () =>
      import("@/modules/super-admin/feature-flags-page").then((m) => ({
        default: m.FeatureFlagsPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R9 W6 UC-P2 — payout statistics (declare + register parity)
  "payout-statistics": dynamic(
    () =>
      import("@/modules/super-admin/payout-statistics-page").then((m) => ({
        default: m.PayoutStatisticsPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PS-01/PF-01/PW-01 — cross-tenant payout operations console
  "payout-operations": dynamic(
    () =>
      import("@/modules/super-admin/payout-operations-page").then((m) => ({
        default: m.PayoutOperationsPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PS-02 — payout detail view (full record for one payout)
  "payout-detail": dynamic(
    () =>
      import("@/modules/super-admin/payout-detail-page").then((m) => ({
        default: m.PayoutDetailPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PS-06 — payout compliance hold queue
  "payout-compliance-hold": dynamic(
    () =>
      import("@/modules/super-admin/payout-compliance-hold-page").then((m) => ({
        default: m.PayoutComplianceHoldPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PS-07 — payout anomaly review board
  "payout-anomaly": dynamic(
    () =>
      import("@/modules/super-admin/payout-anomaly-page").then((m) => ({
        default: m.PayoutAnomalyPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PS-03/PW-03 — payout exception console (failed + stuck)
  "payout-exceptions": dynamic(
    () =>
      import("@/modules/super-admin/payout-exceptions-page").then((m) => ({
        default: m.PayoutExceptionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PF-04 — payout provider health board (per rail + per provider)
  "payout-provider-health": dynamic(
    () =>
      import("@/modules/super-admin/payout-provider-health-board").then((m) => ({
        default: m.PayoutProviderHealthBoard,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PF-07/PS-05 — payout policy console (SLA, caps, velocity, thresholds)
  "payout-policy": dynamic(
    () =>
      import("@/modules/super-admin/payout-policy-console-page").then((m) => ({
        default: m.PayoutPolicyConsolePage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PF-06 — profit-split governance (review split configurations)
  "payout-profit-split": dynamic(
    () =>
      import("@/modules/super-admin/payout-profit-split-page").then((m) => ({
        default: m.PayoutProfitSplitPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PF-08 — payout currency exposure (per-currency totals, no FX conversion)
  "payout-currency-exposure": dynamic(
    () =>
      import("@/modules/super-admin/payout-currency-exposure-page").then((m) => ({
        default: m.PayoutCurrencyExposurePage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PW-10 — request-vs-execution split
  "payout-stage-composition": dynamic(
    () =>
      import("@/modules/super-admin/payout-stage-composition-page").then((m) => ({
        default: m.PayoutStageCompositionPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PW-08 — kill-switch verification loop (in-flight snapshot + drain report)
  "kill-switch-verification": dynamic(
    () =>
      import("@/modules/super-admin/kill-switch-verification-page").then((m) => ({
        default: m.KillSwitchVerificationPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PU-03 — auditor evidence pack (filtered export with evidence)
  "auditor-evidence-pack": dynamic(
    () =>
      import("@/modules/super-admin/auditor-evidence-pack-page").then((m) => ({
        default: m.PayoutAuditorEvidencePackPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R10 PU-02 — provider incident runbook (provider outage response workflow)
  "provider-incident-runbook": dynamic(
    () =>
      import("@/modules/super-admin/provider-incident-runbook-page").then((m) => ({
        default: m.ProviderIncidentRunbookPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R9 W6 UC-P6 — data-residency report (declare + register parity)
  "residency-report": dynamic(
    () =>
      import("@/modules/super-admin/residency-report-page").then((m) => ({
        default: m.ResidencyReportPage,
      })),
    { loading: ViewSkeleton },
  ),
  "profile": dynamic(
    () =>
      import("@/modules/super-admin/profile-page").then((m) => ({
        default: m.ProfilePage,
      })),
    { loading: ViewSkeleton },
  ),
  "my-sessions": dynamic(
    () =>
      import("@/modules/super-admin/my-sessions-page").then((m) => ({
        default: m.MySessionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-sessions": dynamic(
    () =>
      import("@/modules/super-admin/tenant-sessions-page").then((m) => ({
        default: m.TenantSessionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "security-overview": dynamic(
    () =>
      import("@/modules/super-admin/security-overview-page").then((m) => ({
        default: m.SecurityOverviewPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-financials": dynamic(
    () =>
      import("@/modules/super-admin/platform-financials-page").then((m) => ({
        default: m.PlatformFinancialsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "global-defaults": dynamic(
    () =>
      import("@/modules/super-admin/global-defaults-page").then((m) => ({
        default: m.GlobalDefaultsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "reference-data": dynamic(
    () =>
      import("@/modules/super-admin/reference-data-page").then((m) => ({
        default: m.ReferenceDataPage,
      })),
    { loading: ViewSkeleton },
  ),
  "risk-engine": dynamic(
    () =>
      import("@/modules/super-admin/risk-engine-page").then((m) => ({
        default: m.RiskEnginePage,
      })),
    { loading: ViewSkeleton },
  ),
  "operator-directory": dynamic(
    () =>
      import("@/modules/super-admin/operator-directory-page").then((m) => ({
        default: m.OperatorDirectoryPage,
      })),
    { loading: ViewSkeleton },
  ),
  "role-management": dynamic(
    () =>
      import("@/modules/super-admin/role-management-page").then((m) => ({
        default: m.RoleManagementPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-view-as": dynamic(
    () =>
      import("@/modules/super-admin/tenant-view-as-page").then((m) => ({
        default: m.TenantViewAsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "abuse-signals": dynamic(
    () =>
      import("@/modules/super-admin/abuse-signals-page").then((m) => ({
        default: m.AbuseSignalsPage,
      })),
    { loading: ViewSkeleton },
  ),
  announcements: dynamic(
    () =>
      import("@/modules/super-admin/announcements-page").then((m) => ({
        default: m.AnnouncementsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "plan-transition": dynamic(
    () =>
      import("@/modules/super-admin/plan-transition-page").then((m) => ({
        default: m.PlanTransitionPage,
      })),
    { loading: ViewSkeleton },
  ),
  plans: dynamic(
    () =>
      import("@/modules/super-admin/plans-page").then((m) => ({
        default: m.PlansPage,
      })),
    { loading: ViewSkeleton },
  ),
  notifications: dynamic(
    () =>
      import("@/modules/super-admin/notifications-page").then((m) => ({
        default: m.NotificationsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-analytics": dynamic(
    () =>
      import("@/modules/super-admin/platform-analytics-page").then((m) => ({
        default: m.PlatformAnalyticsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-benchmarking": dynamic(
    () =>
      import("@/modules/super-admin/tenant-benchmarking-page").then((m) => ({
        default: m.TenantBenchmarkingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-detail": dynamic(
    () =>
      import("@/modules/super-admin/tenant-detail-page").then((m) => ({
        default: m.TenantDetailPage,
      })),
    { loading: ViewSkeleton },
  ),
  "create-tenant": dynamic(
    () =>
      import("@/modules/super-admin/create-tenant-page").then((m) => ({
        default: m.CreateTenantPage,
      })),
    { loading: ViewSkeleton },
  ),
  "go-live-wizard": dynamic(
    () =>
      import("@/modules/super-admin/go-live-wizard-page").then((m) => ({
        default: m.GoLiveWizardPage,
      })),
    { loading: ViewSkeleton },
  ),
  "migration-oversight": dynamic(
    () =>
      import("@/modules/super-admin/migration-oversight-page").then((m) => ({
        default: m.MigrationOversightPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-lifecycle": dynamic(
    () =>
      import("@/modules/super-admin/tenant-lifecycle-page").then((m) => ({
        default: m.TenantLifecyclePage,
      })),
    { loading: ViewSkeleton },
  ),
  "adoption-funnel": dynamic(
    () =>
      import("@/modules/super-admin/adoption-funnel-page").then((m) => ({
        default: m.AdoptionFunnelPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-health": dynamic(
    () =>
      import("@/modules/super-admin/tenant-health-page").then((m) => ({
        default: m.TenantHealthPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-risk": dynamic(
    () =>
      import("@/modules/super-admin/tenant-risk-page").then((m) => ({
        default: m.TenantRiskPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-branding": dynamic(
    () =>
      import("@/modules/super-admin/tenant-branding-page").then((m) => ({
        default: m.TenantBrandingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-checkout-methods": dynamic(
    () =>
      import("@/modules/super-admin/tenant-checkout-methods-page").then((m) => ({
        default: m.TenantCheckoutMethodsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-offboarding": dynamic(
    () =>
      import("@/modules/super-admin/tenant-offboarding-page").then((m) => ({
        default: m.TenantOffboardingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "sla-monitoring": dynamic(
    () =>
      import("@/modules/super-admin/sla-monitoring-page").then((m) => ({
        default: m.SlaMonitoringPage,
      })),
    { loading: ViewSkeleton },
  ),
  "provisioning-saga": dynamic(
    () =>
      import("@/modules/super-admin/provisioning-saga-page").then((m) => ({
        default: m.ProvisioningSagaPage,
      })),
    { loading: ViewSkeleton },
  ),
  "usage-metering": dynamic(
    () =>
      import("@/modules/super-admin/usage-metering-page").then((m) => ({
        default: m.UsageMeteringPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-api-usage": dynamic(
    () =>
      import("@/modules/super-admin/tenant-api-usage-page").then((m) => ({
        default: m.TenantApiUsagePage,
      })),
    { loading: ViewSkeleton },
  ),
  "support-assist": dynamic(
    () =>
      import("@/modules/super-admin/support-assist-page").then((m) => ({
        default: m.SupportAssistPage,
      })),
    { loading: ViewSkeleton },
  ),
  "dashboard-manager": dynamic(
    () =>
      import("@/modules/super-admin/dashboard-manager-page").then((m) => ({
        default: m.DashboardManagerPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-audit": dynamic(
    () =>
      import("@/modules/super-admin/platform-audit-page").then((m) => ({
        default: m.PlatformAuditPage,
      })),
    { loading: ViewSkeleton },
  ),
  "knowledge-base": dynamic(
    () =>
      import("@/modules/super-admin/knowledge-base-page").then((m) => ({
        default: m.KnowledgeBasePage,
      })),
    { loading: ViewSkeleton },
  ),
  "changelog": dynamic(
    () =>
      import("@/modules/super-admin/changelog-page").then((m) => ({
        default: m.ChangelogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "module-detail": dynamic(
    () =>
      import("@/modules/super-admin/module-detail-page").then((m) => ({
        default: m.ModuleDetailPage,
      })),
    { loading: ViewSkeleton },
  ),
  "module-settings": dynamic(
    () =>
      import("@/modules/super-admin/module-settings-page").then((m) => ({
        default: m.ModuleSettingsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "model-audit-log": dynamic(
    () =>
      import("@/modules/super-admin/model-audit-log-page").then((m) => ({
        default: m.ModelAuditLogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "impersonation-audit": dynamic(
    () =>
      import("@/modules/super-admin/impersonation-audit-page").then((m) => ({
        default: m.ImpersonationAuditPage,
      })),
    { loading: ViewSkeleton },
  ),
  "ai-usage-quota": dynamic(
    () =>
      import("@/modules/super-admin/ai-usage-quota-page").then((m) => ({
        default: m.AiUsageQuotaPage,
      })),
    { loading: ViewSkeleton },
  ),
  "bridge-sync-log": dynamic(
    () =>
      import("@/modules/super-admin/bridge-sync-log-page").then((m) => ({
        default: m.BridgeSyncLogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "getting-started": dynamic(
    () =>
      import("@/modules/super-admin/getting-started-page").then((m) => ({
        default: m.GettingStartedPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-architecture": dynamic(
    () =>
      import("@/modules/super-admin/platform-architecture-page").then((m) => ({
        default: m.PlatformArchitecturePage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-roles": dynamic(
    () =>
      import("@/modules/super-admin/platform-roles-page").then((m) => ({
        default: m.PlatformRolesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-prop-firm-roles": dynamic(
    () =>
      import("@/modules/super-admin/platform-prop-firm-roles-page").then((m) => ({
        default: m.PlatformPropFirmRolesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-staff": dynamic(
    () =>
      import("@/modules/super-admin/platform-staff-page").then((m) => ({
        default: m.PlatformStaffPage,
      })),
    { loading: ViewSkeleton },
  ),
  "pending-tasks": dynamic(
    () =>
      import("@/modules/super-admin/pending-tasks-page").then((m) => ({
        default: m.PendingTasksPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-transactions": dynamic(
    () =>
      import("@/modules/super-admin/platform-transactions-page").then((m) => ({
        default: m.PlatformTransactionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "system-health": dynamic(
    () =>
      import("@/modules/super-admin/system-health-page").then((m) => ({
        default: m.SystemHealthPage,
      })),
    { loading: ViewSkeleton },
  ),
  "audit-log": dynamic(
    () =>
      import("@/modules/super-admin/audit-log-page").then((m) => ({
        default: m.AuditLogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "api-keys": dynamic(
    () =>
      import("@/modules/super-admin/api-keys-page").then((m) => ({
        default: m.ApiKeysPage,
      })),
    { loading: ViewSkeleton },
  ),
  "headless-api-governance": dynamic(
    () =>
      import("@/modules/super-admin/headless-api-governance-page").then((m) => ({
        default: m.HeadlessApiGovernancePage,
      })),
    { loading: ViewSkeleton },
  ),
  "rate-limits": dynamic(
    () =>
      import("@/modules/super-admin/rate-limits-page").then((m) => ({
        default: m.RateLimitsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "api-analytics": dynamic(
    () =>
      import("@/modules/super-admin/api-analytics-page").then((m) => ({
        default: m.ApiAnalyticsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "webhooks": dynamic(
    () =>
      import("@/modules/super-admin/webhooks-page").then((m) => ({
        default: m.WebhooksPage,
      })),
    { loading: ViewSkeleton },
  ),
  "marketing-api-console": dynamic(
    () =>
      import("@/modules/super-admin/marketing-api-console-page").then((m) => ({
        default: m.MarketingApiConsolePage,
      })),
    { loading: ViewSkeleton },
  ),
  "global-consent-ledger": dynamic(
    () =>
      import("@/modules/super-admin/global-consent-ledger-page").then((m) => ({
        default: m.GlobalConsentLedgerPage,
      })),
    { loading: ViewSkeleton },
  ),
  "cross-tenant-archive": dynamic(
    () =>
      import("@/modules/super-admin/cross-tenant-archive-page").then((m) => ({
        default: m.CrossTenantArchivePage,
      })),
    { loading: ViewSkeleton },
  ),
  "tax-currency": dynamic(
    () =>
      import("@/modules/super-admin/tax-currency-page").then((m) => ({
        default: m.TaxCurrencyPage,
      })),
    { loading: ViewSkeleton },
  ),
  "marketplace-review": dynamic(
    () =>
      import("@/modules/super-admin/marketplace-review-page").then((m) => ({
        default: m.MarketplaceReviewPage,
      })),
    { loading: ViewSkeleton },
  ),
  /* F1 restore — commit 98b88420 (TM-18) accidentally deleted these 14
   * entries while adding tenant-offboarding, so every route/nav/search
   * reference below rendered the "View not found — module disabled for
   * this tenant" fallback. Restored verbatim from 98b88420^; the S7
   * parity gate (scripts/nav-census.ts R9 + tests/platform-admin-view-parity.mjs)
   * fails CI if this class of deletion recurs. */
  "integrations": dynamic(
    () =>
      import("@/modules/super-admin/integrations-page").then((m) => ({
        default: m.IntegrationsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "compliance-reports": dynamic(
    () =>
      import("@/modules/super-admin/compliance-reports-page").then((m) => ({
        default: m.ComplianceReportsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "notification-templates": dynamic(
    () =>
      import("@/modules/super-admin/notification-templates-page").then((m) => ({
        default: m.NotificationTemplatesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "backup-policies": dynamic(
    () =>
      import("@/modules/super-admin/backup-policies-page").then((m) => ({
        default: m.BackupPoliciesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "content-management": dynamic(
    () =>
      import("@/modules/super-admin/content-management-page").then((m) => ({
        default: m.ContentManagementPage,
      })),
    { loading: ViewSkeleton },
  ),
  marketing: dynamic(
    () =>
      import("@/modules/super-admin/marketing-page").then((m) => ({
        default: m.MarketingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "template-library-admin": dynamic(
    () =>
      import("@/modules/super-admin/template-library-admin-page").then((m) => ({
        default: m.TemplateLibraryAdminPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-channel-entitlements": dynamic(
    () =>
      import("@/modules/super-admin/tenant-channel-entitlements-page").then((m) => ({
        default: m.TenantChannelEntitlementsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "send-billing": dynamic(
    () =>
      import("@/modules/super-admin/send-billing-page").then((m) => ({
        default: m.SendBillingPage,
      })),
    { loading: ViewSkeleton },
  ),
  // R4-F02 — was unreachable: nav + route existed but no view-router registration.
  "platform-billing": dynamic(
    () =>
      import("@/modules/super-admin/platform-billing-page").then((m) => ({
        default: m.PlatformBillingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "provider-pool": dynamic(
    () =>
      import("@/modules/super-admin/provider-pool-page").then((m) => ({
        default: m.ProviderPoolPage,
      })),
    { loading: ViewSkeleton },
  ),
  "challenge-programs": dynamic(
    () =>
      import("@/modules/super-admin/challenge-programs-page").then((m) => ({
        default: m.ChallengeProgramsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "churn-prevention": dynamic(
    () =>
      import("@/modules/super-admin/churn-prevention-page").then((m) => ({
        default: m.ChurnPreventionPage,
      })),
    { loading: ViewSkeleton },
  ),
  "scheduled-reports": dynamic(
    () =>
      import("@/modules/super-admin/scheduled-reports-page").then((m) => ({
        default: m.ScheduledReportsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-halt": dynamic(
    () =>
      import("@/modules/super-admin/emergency-controls-page").then((m) => ({
        default: m.EmergencyControlsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "whats-new": dynamic(
    () =>
      import("@/modules/super-admin/changelog-page").then((m) => ({
        default: m.ChangelogPage,
      })),
    { loading: ViewSkeleton },
  ),
  "export-platform-report": dynamic(
    () =>
      import("@/modules/super-admin/platform-analytics-page").then((m) => ({
        default: m.PlatformAnalyticsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "payout-ledger": dynamic(
    () =>
      import("@/modules/super-admin/payout-ledger-page").then((m) => ({
        default: m.PayoutLedgerPage,
      })),
    { loading: ViewSkeleton },
  ),
  "time-to-first-payout": dynamic(
    () =>
      import("@/modules/super-admin/time-to-first-payout-page").then((m) => ({
        default: m.TimeToFirstPayoutPage,
      })),
    { loading: ViewSkeleton },
  ),
  "trader-disputes": dynamic(
    () =>
      import("@/modules/super-admin/trader-disputes-page").then((m) => ({
        default: m.TraderDisputesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "fleet-risk-exposure": dynamic(
    () =>
      import("@/modules/super-admin/fleet-risk-exposure-page").then((m) => ({
        default: m.FleetRiskExposurePage,
      })),
    { loading: ViewSkeleton },
  ),
  "broker-servers": dynamic(
    () =>
      import("@/modules/super-admin/broker-servers-page").then((m) => ({
        default: m.BrokerServersPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-contracts": dynamic(
    () =>
      import("@/modules/super-admin/tenant-contracts-page").then((m) => ({
        default: m.TenantContractsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "battle-arena": dynamic(
    () =>
      import("@/modules/super-admin/battle-arena-page").then((m) => ({
        default: m.BattleArenaModulePage,
      })),
    { loading: ViewSkeleton },
  ),
  "ai-copilot": dynamic(
    () =>
      import("@/modules/super-admin/ai-copilot-page").then((m) => ({
        default: m.AiCopilotPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-certificates": dynamic(
    () =>
      import("@/modules/super-admin/platform-certificates-page").then((m) => ({
        default: m.PlatformCertificatesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "platform-kyb-status": dynamic(
    () =>
      import("@/modules/super-admin/platform-kyb-status-page").then((m) => ({
        default: m.PlatformKybStatusPage,
      })),
    { loading: ViewSkeleton },
  ),
  "rev-share-margin": dynamic(
    () =>
      import("@/modules/super-admin/rev-share-margin-page").then((m) => ({
        default: m.RevShareMarginPage,
      })),
    { loading: ViewSkeleton },
  ),
  "broker-sharding": dynamic(
    () =>
      import("@/modules/super-admin/broker-sharding-page").then((m) => ({
        default: m.BrokerShardingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "fraud-consortium": dynamic(
    () =>
      import("@/modules/super-admin/fraud-consortium-page").then((m) => ({
        default: m.FraudConsortiumPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-sandbox": dynamic(
    () =>
      import("@/modules/super-admin/tenant-sandbox-page").then((m) => ({
        default: m.TenantSandboxPage,
      })),
    { loading: ViewSkeleton },
  ),
  "mobile-releases": dynamic(
    () =>
      import("@/modules/super-admin/mobile-releases-page").then((m) => ({
        default: m.MobileReleasesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "holding-groups": dynamic(
    () =>
      import("@/modules/super-admin/holding-groups-page").then((m) => ({
        default: m.HoldingGroupsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "reseller-partners": dynamic(
    () =>
      import("@/modules/super-admin/reseller-partners-page").then((m) => ({
        default: m.ResellerPartnersPage,
      })),
    { loading: ViewSkeleton },
  ),
  "deal-desk": dynamic(
    () =>
      import("@/modules/super-admin/deal-desk-page").then((m) => ({
        default: m.DealDeskPage,
      })),
    { loading: ViewSkeleton },
  ),
  "tenant-blueprints": dynamic(
    () =>
      import("@/modules/super-admin/tenant-blueprints-page").then((m) => ({
        default: m.TenantBlueprintsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "systemic-symbol-radar": dynamic(
    () =>
      import("@/modules/super-admin/systemic-symbol-radar-page").then((m) => ({
        default: m.SystemicSymbolRadarPage,
      })),
    { loading: ViewSkeleton },
  ),
  "global-market-calendar": dynamic(
    () =>
      import("@/modules/super-admin/global-market-calendar-page").then((m) => ({
        default: m.GlobalMarketCalendarPage,
      })),
    { loading: ViewSkeleton },
  ),
  "exchange-data-compliance": dynamic(
    () =>
      import("@/modules/super-admin/exchange-data-compliance-page").then((m) => ({
        default: m.ExchangeDataCompliancePage,
      })),
    { loading: ViewSkeleton },
  ),
  "jurisdiction-matrix": dynamic(
    () =>
      import("@/modules/super-admin/jurisdiction-matrix-page").then((m) => ({
        default: m.JurisdictionMatrixPage,
      })),
    { loading: ViewSkeleton },
  ),
  "fleet-vamp-reserves": dynamic(
    () =>
      import("@/modules/super-admin/fleet-vamp-reserves-page").then((m) => ({
        default: m.FleetVampReservesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "vendor-payables": dynamic(
    () =>
      import("@/modules/super-admin/vendor-payables-page").then((m) => ({
        default: m.VendorPayablesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "dunning-collections": dynamic(
    () =>
      import("@/modules/super-admin/dunning-collections-page").then((m) => ({
        default: m.DunningCollectionsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "public-status-publisher": dynamic(
    () =>
      import("@/modules/super-admin/public-status-publisher-page").then((m) => ({
        default: m.PublicStatusPublisherPage,
      })),
    { loading: ViewSkeleton },
  ),
  "dsar-legal-hold": dynamic(
    () =>
      import("@/modules/super-admin/dsar-legal-hold-page").then((m) => ({
        default: m.DsarLegalHoldPage,
      })),
    { loading: ViewSkeleton },
  ),
  "release-rings": dynamic(
    () =>
      import("@/modules/super-admin/release-rings-page").then((m) => ({
        default: m.ReleaseRingsPage,
      })),
    { loading: ViewSkeleton },
  ),
  "bridge-cluster-telemetry": dynamic(
    () =>
      import("@/modules/super-admin/bridge-cluster-telemetry-page").then((m) => ({
        default: m.BridgeClusterTelemetryPage,
      })),
    { loading: ViewSkeleton },
  ),
  "exchange-data-metering": dynamic(
    () =>
      import("@/modules/super-admin/exchange-data-metering-page").then((m) => ({
        default: m.ExchangeDataMeteringPage,
      })),
    { loading: ViewSkeleton },
  ),
  "corporate-actions-feed": dynamic(
    () =>
      import("@/modules/super-admin/corporate-actions-feed-page").then((m) => ({
        default: m.CorporateActionsFeedPage,
      })),
    { loading: ViewSkeleton },
  ),
  "clearing-opra-console": dynamic(
    () =>
      import("@/modules/super-admin/clearing-opra-console-page").then((m) => ({
        default: m.ClearingOpraConsolePage,
      })),
    { loading: ViewSkeleton },
  ),
  "crypto-treasury-monitor": dynamic(
    () =>
      import("@/modules/super-admin/crypto-treasury-monitor-page").then((m) => ({
        default: m.CryptoTreasuryMonitorPage,
      })),
    { loading: ViewSkeleton },
  ),
  "crypto-kyt-governance": dynamic(
    () =>
      import("@/modules/super-admin/crypto-kyt-governance-page").then((m) => ({
        default: m.CryptoKytGovernancePage,
      })),
    { loading: ViewSkeleton },
  ),
  "trading-terminal-governance": dynamic(
    () =>
      import("@/modules/super-admin/trading-terminal-governance-page").then((m) => ({
        default: m.TradingTerminalGovernancePage,
      })),
    { loading: ViewSkeleton },
  ),
  "user-guide": dynamic(
    () =>
      import("@/modules/super-admin/user-guide-page").then((m) => ({
        default: m.UserGuidePage,
      })),
    { loading: ViewSkeleton },
  ),
  "execution-book-routing": dynamic(
    () =>
      import("@/modules/super-admin/execution-book-routing-page").then((m) => ({
        default: m.ExecutionBookRoutingPage,
      })),
    { loading: ViewSkeleton },
  ),
  "payout-solvency-reserves": dynamic(
    () =>
      import("@/modules/super-admin/payout-solvency-reserves-page").then((m) => ({
        default: m.PayoutSolvencyReservesPage,
      })),
    { loading: ViewSkeleton },
  ),
  "marketing-rule-compliance": dynamic(
    () =>
      import("@/modules/super-admin/marketing-rule-compliance-page").then((m) => ({
        default: m.MarketingRuleCompliancePage,
      })),
    { loading: ViewSkeleton },
  ),
  "mid-representment-console": dynamic(
    () =>
      import("@/modules/super-admin/mid-representment-console-page").then((m) => ({
        default: m.MidRepresentmentConsolePage,
      })),
    { loading: ViewSkeleton },
  ),
  "affiliate-ib-governance": dynamic(
    () =>
      import("@/modules/super-admin/affiliate-ib-governance-page").then((m) => ({
        default: m.AffiliateIbGovernancePage,
      })),
    { loading: ViewSkeleton },
  ),
};

export function resolveView(viewId: string): ViewComponent | null {
  const cleanId = viewId.split("?")[0] ?? viewId;
  return viewRegistry[cleanId] ?? null;
}
