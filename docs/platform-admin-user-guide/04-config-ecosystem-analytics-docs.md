# Chapter 4 — Platform Config, Ecosystem, Analytics & Docs

> **Sidebar Groups:** **Group 6: Platform Config & Ecosystem** (28 views) · **Group 7: Analytics, Content & Docs** (13 views) · **Detail / Aliases** (`module-detail`, `whats-new`, `export-platform-report`)
> **Back to Master Index:** [README.md](./README.md)

---

## Part A — Group 6: Platform Config & Ecosystem (28 views + `module-detail`)

### `module-catalog` — Service Catalog
- **URL:** `/?view=module-catalog` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Master catalog of platform modules available for tenant provisioning and plan bundling.

![Service Catalog](./screenshots/06-platform-config-ecosystem/module-catalog.png)

### `module-detail` — Module Detail (Hidden Parameterized View)
- **URL:** `/?view=module-detail&module=trading` · **RBAC:** `"platform.config.manage"`
- **Safety:** Module kill switch uses `SensitiveActionDialog` (2FA + required reason + `confirmPhrase={activeId}` when engaging).

![Module Detail](./screenshots/08-detail-and-aliases/module-detail.png)

### `module-settings` — Module Settings
- **URL:** `/?view=module-settings&module=trading` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Global module configuration defaults and tenant override guardrails.

![Module Settings](./screenshots/06-platform-config-ecosystem/module-settings.png)

### `dashboard-manager` — Dashboard Manager
- **URL:** `/?view=dashboard-manager` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Governs widget registries and default dashboard layouts pushed to operator and trader surfaces.

![Dashboard Manager](./screenshots/06-platform-config-ecosystem/dashboard-manager.png)

### `feature-flags` — Feature Flags
- **URL:** `/?view=feature-flags` · **RBAC:** `"platform.config.manage"`
- **Safety:** Kill switches require 2FA confirmation.

![Feature Flags](./screenshots/06-platform-config-ecosystem/feature-flags.png)

### `global-defaults` — Global Defaults
- **URL:** `/?view=global-defaults` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Fleet-wide baseline defaults for locales, currencies, trading hours, and challenge rules.

![Global Defaults](./screenshots/06-platform-config-ecosystem/global-defaults.png)

### `challenge-programs` — Challenge Programs & Template Library
- **URL:** `/?view=challenge-programs` · **RBAC:** `"platform.modules.manage"`
- **Purpose:** Canonical 1-Step, 2-Step, and Instant Funding challenge templates inherited by prop firms.

![Challenge Programs](./screenshots/06-platform-config-ecosystem/challenge-programs.png)

### `battle-arena` — Bynix Battles — Modular Provisioning & Governance *(Rebranded)*
- **URL:** `/?view=battle-arena` · **RBAC:** `"platform.config.manage"`
- **Tabs:** `Prop Firm Sub-Module Matrix`, `Firm Access Requests (3)`, `Global & Anti-Abuse Baselines`, `Fleet Oversight & Integrity (2)`
- **Safety:** Global Engine pause/resume switch and Resume Globally button are gated by `SensitiveActionDialog` with 2FA OTP, required reason, and `confirmPhrase="PAUSE"` when pausing fleet-wide.
- **Purpose:** Modular provisioning plane for Bynix Battles and its 7 granular sub-modules per firm, Starter/Growth/Full bundle presets, trader portal 7-view live preview, access request approvals, 5 mandatory anti-abuse baselines, and live integrity oversight.

![Bynix Battles Governance](./screenshots/06-platform-config-ecosystem/battle-arena.png)

### `reference-data` — Master Reference Data
- **URL:** `/?view=reference-data` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Canonical instruments, currencies, countries, and regulatory code dictionaries.

![Master Reference Data](./screenshots/06-platform-config-ecosystem/reference-data.png)

### `risk-engine` — Risk & Evaluation Engine
- **URL:** `/?view=risk-engine` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Global evaluation rules, drawdown computation modes, and risk-engine thresholds.

![Risk & Evaluation Engine](./screenshots/06-platform-config-ecosystem/risk-engine.png)

### `announcements` — Announcements
- **URL:** `/?view=announcements` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Publishes platform-wide release notes, advisories, and scheduled maintenance notices to tenant admins.

![Announcements](./screenshots/06-platform-config-ecosystem/announcements.png)

### `notifications` — Notifications
- **URL:** `/?view=notifications` · **RBAC:** Open (authenticated)
- **Purpose:** Full-page notification center complementing the topbar slide-over inbox drawer.

![Notifications](./screenshots/06-platform-config-ecosystem/notifications.png)

### `notification-templates` — Notification Templates
- **URL:** `/?view=notification-templates` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Global email, SMS, and push templates with variable interpolation previews.

![Notification Templates](./screenshots/06-platform-config-ecosystem/notification-templates.png)

### `provider-registry` — Provider Registry *(35 Categories / 290 Providers)*
- **URL:** `/?view=provider-registry` · **RBAC:** `"platform.provider-registry.read"`
- **Purpose:** Expanded canonical catalog covering **35 provider categories and 290 integrations** (brokers, LPs, KYC, KYT, payments, payout rails, messaging, exchange data, clearing, MPC custody, and AI), with `"unconfigured"` credential filter chip.

![Provider Registry](./screenshots/06-platform-config-ecosystem/provider-registry.png)

### `webhooks` — Webhooks
- **URL:** `/?view=webhooks` · **RBAC:** `["platform.developer.manage", "platform.infra.manage"]`
- **Purpose:** Outbound platform webhook endpoints, delivery logs, signing secrets, and replay tools.

![Webhooks](./screenshots/06-platform-config-ecosystem/webhooks.png)

### `integrations` — Integrations & Connectors
- **URL:** `/?view=integrations` · **RBAC:** `"platform.config.manage"`
- **Tabs:** `Fleet BYOK Adoption & Webhook DLQ`, `Platform Connectors (8)`
- **Purpose:** Monitors fleet BYOK provider adoption, dead-letter webhook queues, and platform-owned connectors across the expanded 35-category catalog.

![Integrations & Connectors](./screenshots/06-platform-config-ecosystem/integrations.png)

### `marketplace-review` — Marketplace App Review Pipeline
- **URL:** `/?view=marketplace-review` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Security review, scope approval, and publishing pipeline for third-party ecosystem apps.

![Marketplace App Review](./screenshots/06-platform-config-ecosystem/marketplace-review.png)

### `api-keys` — API Keys
- **URL:** `/?view=api-keys` · **RBAC:** `["platform.developer.manage", "platform.infra.manage"]`
- **Safety:** Key creation/revocation routes through 2FA + Maker-Checker.

![API Keys](./screenshots/06-platform-config-ecosystem/api-keys.png)

### `rate-limits` — API Rate Limits
- **URL:** `/?view=rate-limits` · **RBAC:** `["platform.developer.manage", "platform.infra.manage"]`
- **Purpose:** Per-tier and per-tenant burst/sustained API throttling policies.

![API Rate Limits](./screenshots/06-platform-config-ecosystem/rate-limits.png)

### `api-analytics` — API Analytics
- **URL:** `/?view=api-analytics` · **RBAC:** `["platform.developer.manage", "platform.infra.manage"]`
- **Purpose:** Latency percentiles, endpoint utilization, status code breakdown, and top API consumers.

![API Analytics](./screenshots/06-platform-config-ecosystem/api-analytics.png)

### `marketing-api-console` — Marketing API Gateway Console
- **URL:** `/?view=marketing-api-console` · **RBAC:** `["platform.developer.manage"]`
- **Tabs:** `Keys & usage`, `Playground`, `Runs & breaches`, `Breaking changes`
- **Purpose:** Dedicated developer gateway console for programmatic marketing and messaging integrations.

![Marketing API Gateway Console](./screenshots/06-platform-config-ecosystem/marketing-api-console.png)

### `platform-roles` — Platform Roles
- **URL:** `/?view=platform-roles` · **RBAC:** `"platform.governance.manage"`
- **Safety:** Role cloning enforces 2FA + Maker-Checker (`role.clone`).

![Platform Roles](./screenshots/06-platform-config-ecosystem/platform-roles.png)

### `role-management` — Role Management
- **URL:** `/?view=role-management` · **RBAC:** `"platform.governance.manage"`
- **Safety:** Role deletion requires 2FA + Maker-Checker (`role.delete`).

![Role Management](./screenshots/06-platform-config-ecosystem/role-management.png)

### `create-role` — Create Role
- **URL:** `/?view=create-role` · **RBAC:** `"platform.governance.manage"`
- **Safety:** New role creation requires 2FA + Maker-Checker (`role.create`).

![Create Role](./screenshots/06-platform-config-ecosystem/create-role.png)

### `manage-permissions` — Manage Permissions
- **URL:** `/?view=manage-permissions` · **RBAC:** `"platform.governance.manage"`
- **Safety:** Permission matrix updates require 2FA + Maker-Checker (`role.update`).

![Manage Permissions](./screenshots/06-platform-config-ecosystem/manage-permissions.png)

### `platform-prop-firm-roles` — Prop Firm Role Governance
- **URL:** `/?view=platform-prop-firm-roles` · **RBAC:** `"platform.governance.manage"`
- **Tabs:** `Role Templates & Access (6)`, `Tenant Policies & Sub-Admins`, `Permission Matrix Comparison`
- **Purpose:** Publishes canonical RBAC templates synced to tenant `prop-admin` consoles.

![Prop Firm Role Governance](./screenshots/06-platform-config-ecosystem/platform-prop-firm-roles.png)

### `platform-certificates` — Certificate Governance
- **URL:** `/?view=platform-certificates` · **RBAC:** `"platform.config.manage"`
- **Tabs:** `Global Templates (4)`, `Cross-Tenant Registry (6)`, `Verification Lookup`, `Trust & Compliance Policy`
- **Data:** Tenant filter derives dynamically from live `useTenants()`.

![Certificate Governance](./screenshots/06-platform-config-ecosystem/platform-certificates.png)

### `operator-directory` — Platform Operator Directory
- **URL:** `/?view=operator-directory` · **RBAC:** `"platform.governance.manage"`
- **Safety:** Operator mutations require 2FA + Maker-Checker (`operator.*`).

![Platform Operator Directory](./screenshots/06-platform-config-ecosystem/operator-directory.png)

### `platform-staff` — Platform Staff
- **URL:** `/?view=platform-staff` · **RBAC:** `"platform.governance.manage"`
- **Safety:** Staff provisioning, role changes, and offboarding enforce 2FA + Maker-Checker.

![Platform Staff](./screenshots/06-platform-config-ecosystem/platform-staff.png)

---

## Part B — Group 7: Analytics, Content & Docs (13 views + 2 aliases)

### `platform-analytics` — Platform Analytics
- **URL:** `/?view=platform-analytics` (alias: `/?view=export-platform-report`) · **RBAC:** `["platform.operations.read", "platform.audit.read"]`
- **Purpose:** Fleet-wide growth, evaluation volume, funding funnel, and exportable executive reports.

![Platform Analytics](./screenshots/07-analytics-content-docs/platform-analytics.png)
![Export Platform Report Alias](./screenshots/08-detail-and-aliases/export-platform-report.png)

### `ai-usage-quota` — AI Usage Quota
- **URL:** `/?view=ai-usage-quota` · **RBAC:** `["platform.operations.read", "platform.audit.read"]`
- **Purpose:** Tracks token consumption, inference costs, and per-tenant AI quota ceilings.

![AI Usage Quota](./screenshots/07-analytics-content-docs/ai-usage-quota.png)

### `model-audit-log` — Model Audit Log
- **URL:** `/?view=model-audit-log` · **RBAC:** `["platform.audit.read", "platform.audit.*"]`
- **Purpose:** Audited record of AI Copilot prompts, model invocations, and safety classifications.

![Model Audit Log](./screenshots/07-analytics-content-docs/model-audit-log.png)

### `scheduled-reports` — Scheduled Reports
- **URL:** `/?view=scheduled-reports` · **RBAC:** `["platform.operations.read", "platform.audit.read"]`
- **Purpose:** Configures recurring CSV/PDF executive report deliveries across email/webhook channels.

![Scheduled Reports](./screenshots/07-analytics-content-docs/scheduled-reports.png)

### `content-management` — Content Management
- **URL:** `/?view=content-management` · **RBAC:** `"platform.config.manage"`
- **Purpose:** Manages shared educational content, legal terms, and help-center articles across tenants.

![Content Management](./screenshots/07-analytics-content-docs/content-management.png)

### `marketing` — Tenant Marketing Usage
- **URL:** `/?view=marketing` · **RBAC:** `["platform.marketing.manage", "platform.marketing.read"]`
- **Purpose:** Cross-tenant send metering, quota meters, and anomaly flags across email/SMS/push.

![Tenant Marketing Usage](./screenshots/07-analytics-content-docs/marketing.png)

### `template-library-admin` — Shared Templates
- **URL:** `/?view=template-library-admin` · **RBAC:** `["platform.marketing.manage", "platform.marketing.read"]`
- **Purpose:** Global campaign and lifecycle messaging templates published to tenant firms.

![Shared Templates](./screenshots/07-analytics-content-docs/template-library-admin.png)

### `provider-pool` — Provider Pool & BYOK Governance *(35 Categories)*
- **URL:** `/?view=provider-pool` · **RBAC:** `["platform.marketing.manage", "platform.marketing.read"]`
- **Tabs:** `BYOK Governance Matrix (35 Categories)`, `Shared Subaccount Pool (3)`
- **Purpose:** Governs platform-managed shared provider pools and tenant BYOK allowances across all 35 integration categories.

![Provider Pool](./screenshots/07-analytics-content-docs/provider-pool.png)

### `tenant-channel-entitlements` — Tenant Channel Entitlements
- **URL:** `/?view=tenant-channel-entitlements` · **RBAC:** `["platform.marketing.manage", "platform.marketing.read"]`
- **Purpose:** Per-tenant activation of email, SMS, WhatsApp, and push messaging channels.

![Tenant Channel Entitlements](./screenshots/07-analytics-content-docs/tenant-channel-entitlements.png)

### `knowledge-base` — Knowledge Base
- **URL:** `/?view=knowledge-base` · **RBAC:** Open (authenticated)
- **Purpose:** Internal operator runbooks, SOPs, and platform troubleshooting documentation.

![Knowledge Base](./screenshots/07-analytics-content-docs/knowledge-base.png)

### `changelog` — What's New
- **URL:** `/?view=changelog` (alias: `/?view=whats-new`) · **RBAC:** Open (authenticated)
- **Purpose:** Chronological release notes documenting new platform capabilities and governance updates.

![What's New](./screenshots/07-analytics-content-docs/changelog.png)
![What's New Alias](./screenshots/08-detail-and-aliases/whats-new.png)

### `platform-architecture` — Platform Architecture
- **URL:** `/?view=platform-architecture` · **RBAC:** Open (authenticated)
- **Purpose:** Reference diagrams explaining multi-tenant isolation, event buses, and bridge topology.

![Platform Architecture](./screenshots/07-analytics-content-docs/platform-architecture.png)

### `getting-started` — Getting Started
- **URL:** `/?view=getting-started` · **RBAC:** Open (authenticated)
- **Purpose:** Onboarding checklist for new platform super-admin operators.

![Getting Started](./screenshots/07-analytics-content-docs/getting-started.png)
