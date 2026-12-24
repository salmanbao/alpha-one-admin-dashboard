# Chapter 1 — Command Center & Tenants / Channels

> **Sidebar Groups:** **Group 1: Command Center** (13 views) · **Group 2: Tenants & Channels** (19 views) · **Detail / Alias** (`platform-overview`, `tenant-detail`)
> **Back to Master Index:** [README.md](./README.md)

---

## Part A — Group 1: Command Center (13 views + `platform-overview`)

### `super-overview` — Platform Overview
- **URL:** `/?view=super-overview` (alias: `/?view=platform-overview`)
- **RBAC:** Open to all authenticated platform operators
- **Tabs:** `Priority & Triage`, `Fleet & Revenue`, `Governance & Activity`
- **Purpose:** Primary executive landing console surfacing cross-tenant alerts, fleet ARR/GMV KPIs, pending approvals, open incidents, and live activity.

![Platform Overview](./screenshots/01-command-center/super-overview.png)
![Platform Overview Alias](./screenshots/08-detail-and-aliases/platform-overview.png)

### `platform-operations` — Operations Home
- **URL:** `/?view=platform-operations` · **RBAC:** `"platform.operations.read"`
- **Purpose:** Operational triage board aggregating degraded services, SLA warnings, open incidents, and queue backlogs with direct action links.

![Operations Home](./screenshots/01-command-center/platform-operations.png)

### `ai-copilot` — Platform AI Task Copilot
- **URL:** `/?view=ai-copilot` · **RBAC:** Open (authenticated)
- **Tabs:** `AI Chat`, `Fleet metrics`, `System alerts`, `Tenant review`
- **Purpose:** Interactive multi-tab AI assistant wired to 25 `platform_admin` user stories whose destination targets are verified by `view-parity.test.ts`.

![Platform AI Task Copilot](./screenshots/01-command-center/ai-copilot.png)

### `pending-tasks` — Pending Tasks
- **URL:** `/?view=pending-tasks` · **RBAC:** Open (authenticated)
- **Purpose:** Actionable cross-tenant task queue linking pending reviews directly to `approval-center`, `incident-center`, `cross-tenant-queues`, and `jobs-dashboard`.

![Pending Tasks](./screenshots/01-command-center/pending-tasks.png)

### `approval-center` — Approval Center
- **URL:** `/?view=approval-center` · **RBAC:** `"platform.approvals.read"`
- **Safety:** Maker-Checker queue (10-minute TTL). Self-approval structurally blocked. **Approve** requires `platform.approvals.approve` or `platform.approve` + 2FA OTP. **New Request** submission is gated by `TwoFactorDialog`.

![Approval Center](./screenshots/01-command-center/approval-center.png)

### `public-status-publisher` *(new)* — Public Status Page, Maintenance & RCA Publisher
- **URL:** `/?view=public-status-publisher` · **RBAC:** `["platform.operations.read", "platform.incidents.read"]`
- **Actions:** `Publish Window`, `Publish Customer RCA`
- **Purpose:** Controls customer-facing `status.platform.com` component states, bridges internal incidents into public status banners, schedules timezone-aware maintenance windows, and publishes RCA post-mortems. *(Note: local `useState` store.)*

![Public Status Publisher](./screenshots/01-command-center/public-status-publisher.png)

### `incident-center` — Incident Control Center
- **URL:** `/?view=incident-center` · **RBAC:** `"platform.incidents.read"`
- **Purpose:** Incident triage, escalation, resolution, and live global banner broadcasting across `prop-admin` and Trader Portals via `pfaas:demo:global-incidents`.

![Incident Control Center](./screenshots/01-command-center/incident-center.png)

### `emergency-controls` — Emergency Controls
- **URL:** `/?view=emergency-controls` · **RBAC:** `"platform.emergency.manage"`
- **Safety:** All destructive controls route through `SensitiveActionDialog` with required reason, exact phrase (`"HALT"`), 2FA OTP, and two-operator approval where configured.

![Emergency Controls](./screenshots/01-command-center/emergency-controls.png)

### `platform-halt` — Platform Halt (Alias)
- **URL:** `/?view=platform-halt` · **RBAC:** `"platform.halt.manage"`
- **Purpose:** Dedicated route alias into `EmergencyControlsPage` scoped for per-control halt permissions.

![Platform Halt](./screenshots/01-command-center/platform-halt.png)

### `kill-switch-verification` — Kill-Switch Verification
- **URL:** `/?view=kill-switch-verification` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Verifies post-halt in-flight payout/order snapshot and drain completion reports before resuming traffic.

![Kill-Switch Verification](./screenshots/01-command-center/kill-switch-verification.png)

### `support-assist` — Support Assist
- **URL:** `/?view=support-assist` · **RBAC:** `"platform.support-assist.read"`
- **Purpose:** Read-only diagnostic helper for platform support agents assisting tenants with escalated tickets.

![Support Assist](./screenshots/01-command-center/support-assist.png)

### `jobs-dashboard` — Jobs Dashboard
- **URL:** `/?view=jobs-dashboard` · **RBAC:** `"platform.jobs.read"` (mutations require `platform.jobs.manage`)
- **Safety:** **Run Now** checks `can("platform.jobs.manage", user)` and disables when unauthorized; pause/retry/resume/retry-all require 2FA.

![Jobs Dashboard](./screenshots/01-command-center/jobs-dashboard.png)

### `provider-incident-runbook` — Provider Incident Runbook
- **URL:** `/?view=provider-incident-runbook` · **RBAC:** `["payout.read", "payout.*"]`
- **Purpose:** Guided incident response checklist for payout/LP/KYC provider outages.

![Provider Incident Runbook](./screenshots/01-command-center/provider-incident-runbook.png)

---

## Part B — Group 2: Tenants & Channels (19 views + `tenant-detail`)

### `deal-desk` *(new)* — B2B Sales Deal Desk & Enterprise Quote Builder
- **URL:** `/?view=deal-desk` · **RBAC:** `"platform.tenants.manage"`
- **Safety:** Discounts above **20%** automatically invoke `initiateApproval()` and route to the Approval Center.
- **Purpose:** Configures custom setup fees, tiered GMV rev-share, included MT5/TradeLocker servers, and KYC pass-through pricing for enterprise quotes.

![Deal Desk](./screenshots/02-tenants-channels/deal-desk.png)

### `tenants` — Tenants
- **URL:** `/?view=tenants` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Safety:** Row `tenant.suspend` and bulk `tenant.bulk_suspend` both use `SensitiveActionDialog` with `twoOperator`, diff snapshots, and staged `approvalPayload` handled by `tenant-approvals.ts`.

![Tenants](./screenshots/02-tenants-channels/tenants.png)

### `tenant-detail` — Tenant Detail (Hidden Parameterized View)
- **URL:** `/?view=tenant-detail&id=tenant-alpha` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Tabs (12):** `Overview`, `Analytics`, `Modules`, `Users`, `Billing`, `Activity`, `Incidents`, `Configuration`, `Risk`, `Payouts`, `Checkout Methods`, `Web Terminal`
- **Safety:** `suspend` and `terminate` enforce `twoOperator` Maker-Checker approval.

![Tenant Detail](./screenshots/08-detail-and-aliases/tenant-detail.png)

### `create-tenant` — Create Tenant
- **URL:** `/?view=create-tenant` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Internal multi-step tenant provisioning wizard (plan tier, branding, region, modules, and initial admin).

![Create Tenant](./screenshots/02-tenants-channels/create-tenant.png)

### `holding-groups` *(new)* — Parent Holding Groups & Multi-Brand Hierarchy
- **URL:** `/?view=holding-groups` · **RBAC:** `"platform.tenants.manage"`
- **Actions:** `Export Rollup CSV`, `Create Holding Group`, `Assign to Group`
- **Purpose:** Groups multi-brand prop conglomerates under a parent legal entity for consolidated invoicing, shared operator SSO, and aggregate GMV volume discounts.

![Holding Groups](./screenshots/02-tenants-channels/holding-groups.png)

### `reseller-partners` *(new)* — White-Label Reseller & Agency Partner Console
- **URL:** `/?view=reseller-partners` · **RBAC:** `"platform.tenants.manage"`
- **Actions:** `Export Ledger CSV`, `Create Partner`
- **Purpose:** Manages turnkey prop-firm agencies, broker tech resellers, wholesale fee/GMV tiers, co-branded `/apply` intake links, and recurring commission settlements.

![Reseller Partners](./screenshots/02-tenants-channels/reseller-partners.png)

### `tenant-blueprints` *(new)* — Golden Blueprint Cloning & Config Drift Detector
- **URL:** `/?view=tenant-blueprints` · **RBAC:** `"platform.tenants.manage"`
- **Actions:** `Clone & Provision`
- **Purpose:** Clones verified prop-firm templates (challenge catalog, drawdown caps, KYC, checkout stack, email templates, RBAC) to launch sister brands and detect configuration drift.

![Tenant Blueprints](./screenshots/02-tenants-channels/tenant-blueprints.png)

### `platform-kyb-status` — Tenant KYB, Engine Rollouts & Status Page
- **URL:** `/?view=platform-kyb-status` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Tabs:** `Tenant KYB Queue (4)`, `Rule Engine Rollouts (3)`, `Public Status Page (5)`
- **Purpose:** Reviews submitted `/apply` KYB packets (Approve, Request Docs, Reject), monitors engine rollouts, and oversees public status entries.

![Tenant KYB, Engine Rollouts & Status Page](./screenshots/02-tenants-channels/platform-kyb-status.png)

### `provisioning-saga` — Tenant Provisioning Queue
- **URL:** `/?view=provisioning-saga` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Tracks multi-step provisioning sagas (database schema, DNS, bridge binding, starter challenges) with retry controls.

![Provisioning Queue](./screenshots/02-tenants-channels/provisioning-saga.png)

### `go-live-wizard` — Go-Live Wizard
- **URL:** `/?view=go-live-wizard` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** 6-step pre-launch readiness checklist before promoting an onboarding tenant to active production.

![Go-Live Wizard](./screenshots/02-tenants-channels/go-live-wizard.png)

### `migration-oversight` — Migration Oversight
- **URL:** `/?view=migration-oversight` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Tracks legacy prop-firm data imports (accounts, trades, balances, payout history) and cutover verification.

![Migration Oversight](./screenshots/02-tenants-channels/migration-oversight.png)

### `tenant-lifecycle` — Tenant Lifecycle
- **URL:** `/?view=tenant-lifecycle` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Governs state transitions across Onboarding → Active → Restricted → Suspended → Offboarding → Terminated with 2FA / Maker-Checker enforcement.

![Tenant Lifecycle](./screenshots/02-tenants-channels/tenant-lifecycle.png)

### `tenant-contracts` — Contracts, Quotas & SLA Entitlements
- **URL:** `/?view=tenant-contracts` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Purpose:** Manages MSA terms, price overrides, discounts, quota ceilings, and renewal windows with 2FA + diff preview.

![Contracts, Quotas & SLA Entitlements](./screenshots/02-tenants-channels/tenant-contracts.png)

### `adoption-funnel` — Adoption Funnel
- **URL:** `/?view=adoption-funnel` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Purpose:** Tracks tenant activation progression from signup and KYB through first challenge sale and first payout.

![Adoption Funnel](./screenshots/02-tenants-channels/adoption-funnel.png)

### `tenant-offboarding` — Tenant Offboarding
- **URL:** `/?view=tenant-offboarding` · **RBAC:** `"platform.tenants.manage"`
- **Safety:** Offboarding, purge scheduling, and restoration run through `SensitiveActionDialog` with two-operator sign-off.

![Tenant Offboarding](./screenshots/02-tenants-channels/tenant-offboarding.png)

### `tenant-health` — Tenant Health
- **URL:** `/?view=tenant-health` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Purpose:** Composite operational health scoring across uptime, billing standing, payout SLA, and breach velocity.

![Tenant Health](./screenshots/02-tenants-channels/tenant-health.png)

### `tenant-risk` — Tenant Risk & Capital Limits
- **URL:** `/?view=tenant-risk` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Purpose:** Sets tenant-level exposure caps, evaluation freezes, and breach thresholds.

![Tenant Risk & Capital Limits](./screenshots/02-tenants-channels/tenant-risk.png)

### `tenant-branding` — Custom Domains & White-Label Branding
- **URL:** `/?view=tenant-branding` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Configures brand palette, logos, email domains, custom FQDNs, CNAME/TXT/DKIM verification, and TLS 1.3 SSL provisioning via the DNS & SSL Wizard.

![Custom Domains & White-Label Branding](./screenshots/02-tenants-channels/tenant-branding.png)

### `tenant-checkout-methods` — Checkout Payment Methods
- **URL:** `/?view=tenant-checkout-methods&tenantId=tenant-alpha` · **RBAC:** `"platform.tenants.manage"`
- **Purpose:** Enables/disables card, crypto, bank wire, and alternative payment rails per tenant.

![Checkout Payment Methods](./screenshots/02-tenants-channels/tenant-checkout-methods.png)

### `tenant-benchmarking` — Tenant Performance Benchmarking
- **URL:** `/?view=tenant-benchmarking` · **RBAC:** `["platform.tenants.read", "platform.tenants.manage"]`
- **Tabs:** `Comparison`, `Trend`
- **Purpose:** Cross-firm KPI benchmarking across pass rates, payout ratios, ARPU, and retention cohorts.

![Tenant Performance Benchmarking](./screenshots/02-tenants-channels/tenant-benchmarking.png)
