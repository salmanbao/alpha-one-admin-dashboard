# PFaaS Platform Super-Admin Console — Complete User & Operations Guide

> **Application:** `apps/platform-admin` (Next.js 16 · Port `3001` · Super-Admin Realm)
> **Baseline Commit:** `origin/main` (`8328f483`) + RBAC, 2FA, reactivity & `/account-locked` hardening
> **Coverage:** **147 registered views** across the **7-group sidebar IA** + **7 detail/alias routes** + **3 standalone routes** (`/login`, `/apply`, `/account-locked`) + global shell controls
> **Verification:** Headless Playwright walkthrough (**169 screenshots**, 147/147 views rendered cleanly, 0 console errors, 0 page errors after `app-shell.tsx` fix) + Vitest parity/approval tests (11/11 passed) + Next.js production build.

---

## Guide Chapters

| Chapter | Sidebar Groups & Scope | Views Covered | Document |
|---|---|---|---|
| **User-Flow Playbooks** | **48 step-by-step operational guides** (**236 steps**) covering **147/147 registered views**, every shell/auth/shortcut flow, every sub-tab, every 2FA/Maker-Checker `actionKey`, and the **9-playbook External Integrations suite** (Master Pooled Credential Vault dual-key rotation & dry-run ping, Two-Tier Control Plane across 10 domains & unit COGS/markup, 35-category/290-provider BYOK matrix across 7 pillars & 3 waves, Fleet BYOK zero-knowledge DLQ alerts, Inbound Webhook HMAC-SHA256 verifier & DLQ replay, Marketplace App Review Pipeline, and Pillar 1–7 domain guides) | 48 end-to-end flows (147/147 views) | [00-user-flow-playbooks.md](./00-user-flow-playbooks.md) |
| **Master Index & Playbooks** | Architecture, Auth/Onboarding, Global Shell, 147-View Matrix, Interactive Flows, Section 5 Hardening & Upstream Observations | Overview + 147-View Matrix | This document |
| **Chapter 1** | **Group 1: Command Center** (13 views) + **Group 2: Tenants & Channels** (19 views) + `platform-overview`, `tenant-detail` | 34 views | [01-command-center-and-tenants.md](./01-command-center-and-tenants.md) |
| **Chapter 2** | **Group 3: Fleet Risk & Compliance** (21 views) | 21 views | [02-fleet-risk-and-compliance.md](./02-fleet-risk-and-compliance.md) |
| **Chapter 3** | **Group 4: Treasury, Billing & Payouts** (26 views) + **Group 5: Trading Infra & Releases** (20 views) + `invoice-detail`, `payout-detail` | 48 views | [03-treasury-billing-and-infra.md](./03-treasury-billing-and-infra.md) |
| **Chapter 4** | **Group 6: Platform Config & Ecosystem** (28 views, incl. **Bynix Battles** & **35-category Provider Catalog**) + **Group 7: Analytics, Content & Docs** (13 views) + `module-detail`, `whats-new`, `export-platform-report` | 44 views | [04-config-ecosystem-analytics-docs.md](./04-config-ecosystem-analytics-docs.md) |

---

## 1. Platform Control-Plane Architecture

The **Platform Super-Admin Console** (`apps/platform-admin`) governs the entire multi-tenant Prop Firm as a Service (PFaaS) fleet. Configuration, governance, incident, branding, checkout, Battles provisioning, and emergency controls operate over client-side stores and cross-app event buses feeding both **Prop Firm Operator Console** (`apps/prop-admin`) and the **Trader Portal & Web Terminal**.

```mermaid
flowchart LR
    Founder["Prospective Prop Firm Founder"] -->|Public Route| Apply["/apply Intake & KYB Tracker"]
    Apply -->|submits KYB case| PA["Platform Super-Admin Console (apps/platform-admin :3001)"]
    Operator["Platform Super-Admin Operator"] -->|Credentials + Mandatory 2FA| PA

    PA -->|pfaas:demo:platform-governance| Gov["Governance Bus (Halt, Maintenance, Sanctions, Defaults)"]
    PA -->|pfaas:demo:global-incidents| Inc["Global Incident Banner Bus"]
    PA -->|pfaas:battle-arena:v1| Arena["Bynix Battles Governance Bus"]
    PA -->|pfaas:demo:prop-firm-roles:v1| Roles["Prop Firm Role Templates"]
    PA -->|buildCrossAppHandoffUrl| Handoff["Read-Only View-As Handoff"]

    Gov --> PropAdmin["Prop Firm Operator Console (apps/prop-admin)"]
    Inc --> PropAdmin
    Arena --> PropAdmin
    Roles --> PropAdmin
    Handoff --> PropAdmin

    Gov --> Trader["Trader Portal & Web Terminal"]
    Inc --> Trader
    Arena --> Trader
```

![Platform Overview Landing Workspace](./screenshots/00-shell/super-overview-full.png)

### How Routing, Auth & Public Bypasses Work
- **Primary URL Scheme:** Single-page client router mounted at `/` using `?view=<viewId>` plus optional deep-link parameters (`&id=`, `&tenant=`, `&tenantId=`, `&payoutId=`, `&module=`, `&tab=`, `&role=`, `&config=`, `&job=`, `&control=`, `&request=`).
- **Session Gate (CON-01):** `Providers` (`src/components/platform/providers.tsx`) checks `sessionStorage["pfaas:session"] === "1"`. Unauthenticated visits to `/` present `ConsoleLogin` until credentials + mandatory 6-digit 2FA OTP succeed.
- **Public Route Bypasses:** Both `/apply` and `/account-locked` bypass both the operator login gate (`providers.tsx`) **and** `AuthenticatedAppShell` (`src/components/shell/app-shell.tsx`), allowing unauthenticated prospective founders and restricted operators to load them directly without triggering `usePlatform must be used within PlatformProvider`.
- **Demo Reset:** Use **Topbar → Role Perspective Menu** or `⌘K → Reset mock data` to clear `pfaas:*` / `pfaas.*` / `pfaas_*` keys and reload cleanly from seeded fixtures.

### Demo Operator Accounts
Password: `demo-password` · OTP: `123456` (`000000` intentionally fails to test invalid-OTP handling).

| Email | Name | Role | Access Scope |
|---|---|---|---|
| `alex@pfaas.io` | Alex Morgan | `super-admin` | Unrestricted wildcard (`*`) |
| `dana.w@pfaas.io` | Dana Whitfield | `super-admin` | Unrestricted wildcard (`*`) — second operator for Maker-Checker |
| `rachel.billing@pfaas.io` | Rachel Ortiz | `billing-admin` | `platform.billing.*`, `platform.tenants.read`, `payout.read`, `payout.approve` |
| `marcus.sec@pfaas.io` | Marcus Vance | `security-officer` | `platform.audit.*`, `platform.health.read`, `platform.system-health.read`, `platform.emergency.read`, `platform.incidents.read`, `platform.approvals.*`, `platform.sla.read` |
| `priya.ops@pfaas.io` | Priya Shah | `tenant-operator` | `platform.tenants.read/manage`, `platform.operations.read`, `platform.queues.read`, `platform.support-assist.read`, `platform.provider-registry.read` |
| `hannah.audit@pfaas.io` | Hannah Lindqvist | `audit-reviewer` | `platform.audit.read`, `platform.system-health.read`, `platform.sla.read` |
| `devon.support@pfaas.io` | Devon Brooks | `platform-support-agent` | `platform.tenants.read`, `platform.support-assist.read`, `platform.queues.read`, `support.*` |
| `locked@pfaas.io` | Locked fixture | Restricted | Displays `AccountLockedPage` (`CASE-2026-1142`) |

---

## 2. Standalone Auth, Onboarding & Global Shell Chrome

### 2.1 Authentication & Account Restriction
| Flow | Screenshot |
|---|---|
| Credentials Sign-In (`ConsoleLogin`) | ![Login Credentials](./screenshots/00-auth/login-credentials.png) |
| Forgot Password Dialog | ![Forgot Password](./screenshots/00-auth/login-forgot-password.png) |
| Mandatory 6-Digit 2FA OTP Step | ![2FA OTP](./screenshots/00-auth/login-2fa-otp.png) |
| Restricted / Locked Operator (`/account-locked` direct & `locked@pfaas.io`) | ![Account Locked](./screenshots/00-auth/account-locked.png) |

### 2.2 Public Self-Serve Prop Firm Intake (`/apply`)
| Step | Screenshot |
|---|---|
| Step 1 — Firm Details & SaaS Plan Tier | ![Apply Step 1](./screenshots/00-onboarding/apply-step1-firm-plan.png) |
| Step 2 — Branding, Colors & Custom FQDN | ![Apply Step 2](./screenshots/00-onboarding/apply-step2-branding.png) |
| Step 3 — Entity, UBO & KYB Documents | ![Apply Step 3](./screenshots/00-onboarding/apply-step3-kyb-docs.png) |
| Application Status & KYB Tracker (`/apply?track=APP-BETA-2026`) | ![Apply Tracker](./screenshots/00-onboarding/apply-status-tracker.png) |

### 2.3 Global Shell Controls (Sidebar, Topbar, Drawers & Theme)
The sidebar consolidates all navigation into **7 domain groups**: `Command Center`, `Tenants & Channels`, `Fleet Risk & Compliance`, `Treasury, Billing & Payouts`, `Trading Infra & Releases`, `Platform Config & Ecosystem`, and `Analytics, Content & Docs`.

| Control | Description | Screenshot |
|---|---|---|
| **Notification Inbox** | Slide-over unread alerts feed (`button[title="Notifications"]`) with category filters and deep links. | ![Notifications](./screenshots/00-shell/topbar-notification-drawer.png) |
| **Command Menu (`⌘K`)** | Quick navigation, view jump, and demo utility actions. | ![Command Menu](./screenshots/00-shell/command-menu.png) |
| **Global Search (`/`)** | Cross-entity search across tenants, payouts, views, and docs. | ![Global Search](./screenshots/00-shell/global-search.png) |
| **Role Perspective & Demo Scenario Switcher** | Switch active operator persona, open the interactive Role Guide, launch 3-surface demo scenarios, or reset mock state. | ![Demo Persona Menu](./screenshots/00-shell/demo-persona-scenario-menu.png) |
| **AI Task Copilot Drawer** | Persistent side drawer for guided super-admin queries and destination jumps. | ![AI Copilot Drawer](./screenshots/00-shell/ai-copilot-drawer.png) |
| **Dark Mode Preview** | Instant theme switching via User Menu (`Switch to Dark Mode` / `Switch to Light Mode`). | ![Dark Mode](./screenshots/00-shell/dark-mode-preview.png) |

---

## 3. Shared Safety Controls & Critical Interactive Flows

High-risk operations enforce three shared guardrails:
1. **`TwoFactorDialog`** — 6-digit `InputOTP` step-up (`000000` rejected; any other 6 digits verified).
2. **`SensitiveActionDialog`** — Consequence-first review with blast-radius bullets, optional `MakerCheckerDiffViewer` (Before vs. After field diff + raw JSON), required reason (`≥ 8` chars), acknowledgment checkbox, exact confirm phrase (e.g., `"HALT"`, `"PAUSE"`, `"RESTORE"`), and optional `twoOperator` routing to `approval-center` (10-minute TTL; self-approval blocked).
3. **`ReadOnlyGuard` + `ImpersonationBanner`** — 15-minute read-only View-As mode with sticky amber banner, countdown timer, **Open Tenant Console**, **Renew**, and **End session**.

| Interactive Flow | Trigger & Guardrail | Screenshot |
|---|---|---|
| **Compliance Hold Case Drawer** | `payout-compliance-hold` → Resolve Case (Hold → Doc Request → Proof → Release) | ![Compliance Hold Drawer](./screenshots/09-interactive-flows/flow-payout-compliance-hold-drawer.png) |
| **Billing Dunning & Dispute Drawer** | `invoice-detail?id=inv-2` → Dispute (pause dunning, SLA credit, settle) | ![Billing Dispute Drawer](./screenshots/09-interactive-flows/flow-billing-dispute-drawer.png) |
| **DNS & SSL Verification Wizard** | `tenant-branding` → DNS & SSL Wizard (CNAME/TXT/DKIM + TLS 1.3) | ![DNS Wizard](./screenshots/09-interactive-flows/flow-tenant-branding-dns.png) |
| **Emergency Kill-Switch Dialog** | `emergency-controls` → Engage (`SensitiveActionDialog` + 2FA + MC) | ![Emergency Kill-Switch](./screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png) |
| **Bynix Battles Global Pause (2FA)** | `battle-arena` → Global Engine switch (`SensitiveActionDialog` + reason + `"PAUSE"` + 2FA) | ![Bynix Battles Global 2FA](./screenshots/09-interactive-flows/flow-bynix-battles-global-2fa.png) |
| **KYB Review Decision Dialog** | `platform-kyb-status` → Approve KYB (checklist + auto-provisioning) | ![KYB Review](./screenshots/09-interactive-flows/flow-kyb-review-drawer.png) |
| **Tenant Offboarding Wizard** | `tenant-offboarding?tenant=tenant-alpha` → Offboard tenant (two-operator) | ![Offboarding Wizard](./screenshots/09-interactive-flows/flow-offboarding-wizard.png) |
| **Plan Transition Proration Simulator** | `plan-transition?tenant=tenant-alpha&target=scale` → Mid-cycle proration preview | ![Proration Simulator](./screenshots/09-interactive-flows/flow-plan-proration-simulator.png) |
| **Tenant View-As 2FA Dialog** | `tenant-view-as?tenant=tenant-alpha` → Start View-As (2FA OTP required) | ![View-As Dialog](./screenshots/09-interactive-flows/flow-view-as-dialog.png) |
| **Active Impersonation Banner** | Sticky read-only banner across shell after OTP verification | ![Impersonation Banner](./screenshots/09-interactive-flows/flow-view-as-impersonation-banner.png) |
| **Create Tenant Wizard Step 2** | `create-tenant` → Step 2 after selecting Growth tier & firm name | ![Create Tenant Step 2](./screenshots/09-interactive-flows/flow-create-tenant-step2.png) |

---

## 4. Complete 147-View Master Index

Every view registered in `src/lib/platform/view-router.tsx` (147 total) mapped to its live 7-group sidebar category, route-level RBAC permission guard (`super-admin-module.ts`), and chapter guide.

### Group 1 — Command Center (13 views · [Ch 1](./01-command-center-and-tenants.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 1 | `super-overview` | Platform Overview | Open (authenticated) |
| 2 | `platform-operations` | Operations Home | `"platform.operations.read"` |
| 3 | `ai-copilot` | Platform AI Task Copilot | Open (authenticated) |
| 4 | `pending-tasks` | Pending Tasks | Open (authenticated) |
| 5 | `approval-center` | Approval Center | `"platform.approvals.read"` |
| 6 | `public-status-publisher` *(new)* | Public Status Page, Maintenance & RCA Publisher | `["platform.operations.read", "platform.incidents.read"]` |
| 7 | `incident-center` | Incident Control Center | `"platform.incidents.read"` |
| 8 | `emergency-controls` | Emergency Controls | `"platform.emergency.manage"` |
| 9 | `platform-halt` | Emergency Controls (alias) | `"platform.halt.manage"` |
| 10 | `kill-switch-verification` | Kill-Switch Verification | `["payout.read", "payout.*"]` |
| 11 | `support-assist` | Support Assist | `"platform.support-assist.read"` |
| 12 | `jobs-dashboard` | Jobs Dashboard | `"platform.jobs.read"` |
| 13 | `provider-incident-runbook` | Provider Incident Runbook | `["payout.read", "payout.*"]` |

### Group 2 — Tenants & Channels (19 views · [Ch 1](./01-command-center-and-tenants.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 14 | `deal-desk` *(new)* | B2B Sales Deal Desk & Enterprise Quote Builder | `"platform.tenants.manage"` |
| 15 | `tenants` | Tenants | `["platform.tenants.read", "platform.tenants.manage"]` |
| 16 | `create-tenant` | Create Tenant | `"platform.tenants.manage"` |
| 17 | `holding-groups` *(new)* | Parent Holding Groups & Multi-Brand Hierarchy | `"platform.tenants.manage"` |
| 18 | `reseller-partners` *(new)* | White-Label Reseller & Agency Partner Console | `"platform.tenants.manage"` |
| 19 | `tenant-blueprints` *(new)* | Golden Blueprint Cloning & Config Drift Detector | `"platform.tenants.manage"` |
| 20 | `platform-kyb-status` | Tenant KYB, Engine Rollouts & Status Page | `["platform.tenants.read", "platform.tenants.manage"]` |
| 21 | `provisioning-saga` | Tenant Provisioning Queue | `"platform.tenants.manage"` |
| 22 | `go-live-wizard` | Go-Live Wizard | `"platform.tenants.manage"` |
| 23 | `migration-oversight` | Migration oversight | `"platform.tenants.manage"` |
| 24 | `tenant-lifecycle` | Tenant Lifecycle | `"platform.tenants.manage"` |
| 25 | `tenant-contracts` | Contracts, Quotas & SLA Entitlements | `["platform.tenants.read", "platform.tenants.manage"]` |
| 26 | `adoption-funnel` | Adoption Funnel | `["platform.tenants.read", "platform.tenants.manage"]` |
| 27 | `tenant-offboarding` | Tenant Offboarding | `"platform.tenants.manage"` |
| 28 | `tenant-health` | Tenant Health | `["platform.tenants.read", "platform.tenants.manage"]` |
| 29 | `tenant-risk` | Tenant Risk & Capital Limits | `["platform.tenants.read", "platform.tenants.manage"]` |
| 30 | `tenant-branding` | Custom Domains & White-Label Branding | `"platform.tenants.manage"` |
| 31 | `tenant-checkout-methods` | Checkout Payment Methods (`?tenantId=`) | `"platform.tenants.manage"` |
| 32 | `tenant-benchmarking` | Tenant Performance Benchmarking | `["platform.tenants.read", "platform.tenants.manage"]` |

### Group 3 — Fleet Risk & Compliance (21 views · [Ch 2](./02-fleet-risk-and-compliance.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 33 | `systemic-symbol-radar` *(new)* | Cross-Tenant Systemic Symbol & Toxic-Flow Radar | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 34 | `fleet-risk-exposure` | Fleet Risk & Funded Capital | `["platform.security.manage", "platform.audit.read", "platform.operations.read"]` |
| 35 | `fraud-consortium` *(new)* | Cross-Tenant Fraud & Abuse Consortium | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 36 | `abuse-signals` | Cross-Tenant Abuse Signals | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 37 | `global-market-calendar` *(new)* | Global Market Hours, Holiday & Symbol-Halt Broadcaster | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 38 | `jurisdiction-matrix` *(new)* | Global Regulatory & Jurisdiction Geo-Fence Matrix | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 39 | `exchange-data-compliance` *(new)* | Futures Exchange (CME) Redistribution Audit Console | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 40 | `dsar-legal-hold` *(new)* | Cross-Tenant DSAR (Right-to-Erasure) & Legal Hold Orchestrator | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 41 | `compliance-reports` | Compliance Reports | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 42 | `auditor-evidence-pack` | Auditor Evidence Pack | `["payout.read", "payout.*"]` |
| 43 | `audit-log` | Platform Audit Log | `"platform.audit.read"` |
| 44 | `crypto-kyt-governance` *(new)* | Crypto KYT Screening & Sanctions Governance | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 45 | `residency-report` | Data Residency | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 46 | `global-consent-ledger` | Global Consent & Suppression Ledger | `["platform.marketing.manage", "platform.marketing.read"]` |
| 47 | `cross-tenant-archive` | Cross-Tenant Message Archive (e-Discovery) | `["platform.archive.read", "platform.marketing.manage"]` |
| 48 | `security-overview` | Security Overview | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 49 | `tenant-view-as` | Tenant View-As (`?tenant=`) | `"platform.tenants.impersonate"` |
| 50 | `impersonation-audit` | Impersonation Audit Trail | `["platform.audit.read", "platform.audit.*"]` |
| 51 | `tenant-sessions` | Tenant Sessions | `["platform.security.manage", "platform.audit.read", "platform.config.manage"]` |
| 52 | `my-sessions` | My Sessions | Open (authenticated) |
| 53 | `profile` | My Profile | Open (authenticated) |

### Group 4 — Treasury, Billing & Payouts (26 views · [Ch 3](./03-treasury-billing-and-infra.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 54 | `plans` | Plans & Subscriptions | `["platform.billing.manage", "platform.billing.*"]` |
| 55 | `plan-transition` | Plan Transition | `["platform.billing.manage", "platform.billing.*"]` |
| 56 | `platform-billing` | Billing & Invoices | `["platform.billing.manage", "platform.billing.*"]` |
| 57 | `dunning-collections` *(new)* | Dunning, Collections & Soft-Locks | `["platform.billing.manage", "platform.billing.*"]` |
| 58 | `rev-share-margin` *(new)* | GMV Rev-Share, Pass-Through COGS & Tenant Margin | `["platform.billing.manage", "platform.billing.*"]` |
| 59 | `fleet-vamp-reserves` *(new)* | Fleet Chargeback (VAMP/ECP) & Rolling Reserve Console | `["platform.billing.manage", "platform.billing.*"]` |
| 60 | `vendor-payables` *(new)* | Wholesale Vendor Payables (AP) & COGS Reconciliation | `["platform.billing.manage", "platform.billing.*"]` |
| 61 | `platform-financials` | Platform Financials | `["platform.billing.manage", "platform.billing.*"]` |
| 62 | `platform-transactions` | Platform Transactions | `["platform.billing.manage", "platform.billing.*"]` |
| 63 | `payout-operations` | Payout Operations Console | `["payout.read", "payout.*"]` |
| 64 | `payout-statistics` | Payout Statistics | `["payout.read", "payout.*", "platform.billing.*"]` |
| 65 | `payout-ledger` | Payout Money-Movement Ledger | `["payout.read", "payout.*"]` |
| 66 | `payout-exceptions` | Payout Exception Console | `["payout.read", "payout.*"]` |
| 67 | `payout-compliance-hold` | Payout Compliance Hold Queue | `["payout.read", "payout.*"]` |
| 68 | `payout-anomaly` | Payout Anomaly Review Board | `["payout.read", "payout.*"]` |
| 69 | `payout-profit-split` | Profit-Split Governance | `["payout.read", "payout.*"]` |
| 70 | `payout-currency-exposure` | Payout Currency Exposure | `["payout.read", "payout.*"]` |
| 71 | `payout-stage-composition` | Payout Stage Composition | `["payout.read", "payout.*"]` |
| 72 | `payout-provider-health` | Payout Provider Health Board | `["payout.read", "payout.*"]` |
| 73 | `payout-policy` | Payout Policy Console | `["payout.read", "payout.*", "payout.policy"]` |
| 74 | `crypto-treasury-monitor` *(new)* | Multi-Chain Crypto Treasury & MPC Custody Monitor | `["platform.billing.manage", "platform.billing.*"]` |
| 75 | `trader-disputes` | Trader Disputes | `["payout.read", "payout.*"]` |
| 76 | `time-to-first-payout` | Time-to-First-Payout | `["payout.read", "payout.*"]` |
| 77 | `tax-currency` | Tax & Currency | `["platform.billing.manage", "platform.billing.*"]` |
| 78 | `churn-prevention` | Churn Prevention | `["platform.billing.manage", "platform.billing.*"]` |
| 79 | `send-billing` | Send-Based Usage Billing Rollup | `["platform.developer.manage", "platform.billing.manage"]` |

### Group 5 — Trading Infra & Releases (20 views · [Ch 3](./03-treasury-billing-and-infra.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 80 | `trading-terminal-governance` *(new)* | Web Trading Terminal Governance | `"platform.infra.manage"` |
| 81 | `broker-servers` | Trading Servers & Liquidity Bridges | `"platform.infra.manage"` |
| 82 | `broker-sharding` *(new)* | Broker Server Licensing & Login-Range Sharding | `"platform.infra.manage"` |
| 83 | `tenant-sandbox` *(new)* | Tenant Sandbox & Staging Promotion Manager | `"platform.infra.manage"` |
| 84 | `release-rings` *(new)* | Tenant UI/API Version Pinning & Canary Rollout Rings | `"platform.infra.manage"` |
| 85 | `mobile-releases` *(new)* | White-Label Mobile App Release Pipeline | `"platform.infra.manage"` |
| 86 | `deployments` | Deployments | `"platform.infra.manage"` |
| 87 | `backups-dr` | Backups & Disaster Recovery | `"platform.infra.manage"` |
| 88 | `backup-policies` | Backup Policies | `"platform.infra.manage"` |
| 89 | `system-health` | System Health | `"platform.system-health.read"` |
| 90 | `sla-monitoring` | SLA Monitoring | `"platform.sla.read"` |
| 91 | `cross-tenant-queues` | Cross-Tenant Queues | `"platform.queues.read"` |
| 92 | `bridge-sync-log` | Bridge Sync Log | `"platform.infra.manage"` |
| 93 | `bridge-cluster-telemetry` *(new)* | Multi-Bridge Cluster Health & Seat Metering | `"platform.infra.manage"` |
| 94 | `exchange-data-metering` *(new)* | Futures Exchange Data Vendor Metering | `"platform.infra.manage"` |
| 95 | `corporate-actions-feed` *(new)* | Equities Corporate Actions & Split/Dividend Feed | `"platform.infra.manage"` |
| 96 | `clearing-opra-console` *(new)* | Equities Clearing & OPRA Options Licensing Console | `"platform.infra.manage"` |
| 97 | `platform-audit` | Platform Audit Log | `"platform.audit.read"` |
| 98 | `usage-metering` | Tenant Usage & Overage | `"platform.infra.manage"` |
| 99 | `tenant-api-usage` | Tenant API Usage | `"platform.infra.manage"` |

### Group 6 — Platform Config & Ecosystem (28 views · [Ch 4](./04-config-ecosystem-analytics-docs.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 100 | `module-catalog` | Service Catalog | `"platform.config.manage"` |
| 101 | `module-settings` | Module Settings (`?module=`) | `"platform.config.manage"` |
| 102 | `dashboard-manager` | Dashboard Manager | `"platform.config.manage"` |
| 103 | `feature-flags` | Feature Flags | `"platform.config.manage"` |
| 104 | `global-defaults` | Global Defaults | `"platform.config.manage"` |
| 105 | `challenge-programs` | Challenge Programs & Template Library | `"platform.modules.manage"` |
| 106 | `battle-arena` | Bynix Battles — Modular Provisioning & Governance | `"platform.config.manage"` |
| 107 | `reference-data` | Master Reference Data | `"platform.config.manage"` |
| 108 | `risk-engine` | Risk & Evaluation Engine | `"platform.config.manage"` |
| 109 | `announcements` | Announcements | `"platform.config.manage"` |
| 110 | `notifications` | Notifications | Open (authenticated) |
| 111 | `notification-templates` | Notification Templates | `"platform.config.manage"` |
| 112 | `provider-registry` | Provider Registry (35 categories / 290 providers) | `"platform.provider-registry.read"` |
| 113 | `webhooks` | Webhooks | `["platform.developer.manage", "platform.infra.manage"]` |
| 114 | `integrations` | Integrations & Connectors | `"platform.config.manage"` |
| 115 | `marketplace-review` | Marketplace App Review Pipeline | `"platform.config.manage"` |
| 116 | `api-keys` | API Keys | `["platform.developer.manage", "platform.infra.manage"]` |
| 117 | `rate-limits` | API Rate Limits | `["platform.developer.manage", "platform.infra.manage"]` |
| 118 | `api-analytics` | API Analytics | `["platform.developer.manage", "platform.infra.manage"]` |
| 119 | `marketing-api-console` | Marketing API Gateway Console | `["platform.developer.manage"]` |
| 120 | `platform-roles` | Platform Roles | `"platform.governance.manage"` |
| 121 | `role-management` | Role Management | `"platform.governance.manage"` |
| 122 | `create-role` | Create Role | `"platform.governance.manage"` |
| 123 | `manage-permissions` | Manage Permissions | `"platform.governance.manage"` |
| 124 | `platform-prop-firm-roles` | Prop Firm Role Governance | `"platform.governance.manage"` |
| 125 | `platform-certificates` | Certificate Governance | `"platform.config.manage"` |
| 126 | `operator-directory` | Platform Operator Directory | `"platform.governance.manage"` |
| 127 | `platform-staff` | Platform Staff | `"platform.governance.manage"` |

### Group 7 — Analytics, Content & Docs (13 views · [Ch 4](./04-config-ecosystem-analytics-docs.md))
| # | View ID | Heading | Route RBAC Guard |
|---|---|---|---|
| 128 | `platform-analytics` | Platform Analytics | `["platform.operations.read", "platform.audit.read"]` |
| 129 | `ai-usage-quota` | AI Usage Quota | `["platform.operations.read", "platform.audit.read"]` |
| 130 | `model-audit-log` | Model Audit Log | `["platform.audit.read", "platform.audit.*"]` |
| 131 | `scheduled-reports` | Scheduled Reports | `["platform.operations.read", "platform.audit.read"]` |
| 132 | `content-management` | Content Management | `"platform.config.manage"` |
| 133 | `marketing` | Tenant Marketing Usage | `["platform.marketing.manage", "platform.marketing.read"]` |
| 134 | `template-library-admin` | Shared Templates | `["platform.marketing.manage", "platform.marketing.read"]` |
| 135 | `provider-pool` | Provider Pool & BYOK Governance (35 categories) | `["platform.marketing.manage", "platform.marketing.read"]` |
| 136 | `tenant-channel-entitlements` | Tenant Channel Entitlements | `["platform.marketing.manage", "platform.marketing.read"]` |
| 137 | `knowledge-base` | Knowledge Base | Open (authenticated) |
| 138 | `changelog` | What's New | Open (authenticated) |
| 139 | `platform-architecture` | Platform Architecture | Open (authenticated) |
| 140 | `getting-started` | Getting Started | Open (authenticated) |

### Parameterized Detail Views & Aliases (7 views)
| # | View ID | Query Param | Heading | Chapter |
|---|---|---|---|---|
| 141 | `platform-overview` | — | Platform Overview (alias → `super-overview`) | [Ch 1](./01-command-center-and-tenants.md) |
| 142 | `tenant-detail` | `?id=tenant-alpha` | Tenant Detail (12 tabs) | [Ch 1](./01-command-center-and-tenants.md) |
| 143 | `invoice-detail` | `?id=inv-1` | Invoice Detail (Dunning & Dispute Drawer) | [Ch 3](./03-treasury-billing-and-infra.md) |
| 144 | `payout-detail` | `?payoutId=pay-tenant-alpha-1` | Payout Detail | [Ch 3](./03-treasury-billing-and-infra.md) |
| 145 | `module-detail` | `?module=trading` | Module Detail (Kill-Switch 2FA) | [Ch 4](./04-config-ecosystem-analytics-docs.md) |
| 146 | `whats-new` | — | What's New (alias → `changelog`) | [Ch 4](./04-config-ecosystem-analytics-docs.md) |
| 147 | `export-platform-report` | — | Platform Analytics (alias → `platform-analytics`) | [Ch 4](./04-config-ecosystem-analytics-docs.md) |

---

## 5. Audit Findings, Hardening Status & Upstream Observations

### 5.1 Resolved Fixes Applied on Top of `origin/main` (`8328f483`)
| Area | Fix Applied | Status |
|---|---|---|
| **Auth & Shell Bypass (`/account-locked`)** | Added `/account-locked` to `isPublicRoute` in `providers.tsx` **and** to the shell bypass in `app-shell.tsx` (discovered during live Playwright check: `usePlatform must be used within PlatformProvider`). Direct visits now render `AccountLockedPage` with 0 page errors. | **Fixed & Verified** |
| **Tenant Suspend Dual Control** | Enabled `twoOperator` Maker-Checker on `tenant-detail-page.tsx` (`suspend`, `terminate`) and `tenants-page.tsx` (`tenant.suspend`, `tenant.bulk_suspend`). Added full `tenant.bulk_suspend` handler in `tenant-approvals.ts` + unit tests (`tenant-approvals.test.ts`). | **Fixed & Verified** |
| **Permission Key Mismatches** | `approval-flow.tsx` Approve checks `platform.approvals.approve` OR `platform.approve`; `jobs-dashboard-page.tsx` enforces `can("platform.jobs.manage", user)` in `handleRunNow` and disables Run Now when unauthorized. | **Fixed & Verified** |
| **Route-Level RBAC Coverage** | Declared 13 missing permissions in `super-admin-module.ts` manifest and added consistent route-level `permission` guards across all operational, tenant, risk, compliance, billing, infra, config, governance, and all 26 new views. (`super-overview`, `platform-overview`, `pending-tasks`, `ai-copilot`, `notifications`, `profile`, `my-sessions`, and Platform Docs stay open to authenticated operators.) | **Fixed & Verified** |
| **2FA & Maker-Checker on High-Risk Actions** | Added `TwoFactorDialog` to `approval-center-page.tsx` New Request; `SensitiveActionDialog` (`twoOperator`, `confirmPhrase="RESTORE"`) to `backups-dr-page.tsx` production PITR restore (handled in `deployments-store.ts`); `SensitiveActionDialog` (2FA + reason) to `broker-servers-page.tsx` bridge failover, `module-detail-page.tsx` kill switch, `fleet-risk-exposure-page.tsx` halt evaluations, and `battle-arena-page.tsx` global pause/resume (`confirmPhrase="PAUSE"` on pause). | **Fixed & Verified** |
| **Reactive Data Stores** | `platform-certificates-page.tsx` derives tenants from live `useTenants()`; `payout-statistics-page.tsx` reads reactive `usePayouts()` (`PlatformPayout`) & `useTenants()`, including `on-hold`/`failed`/`cancelled`. | **Fixed & Verified** |
| **Dead Legacy File** | Deleted unmounted `modules/super-admin/platform-overview-page.tsx` (active alias `platform-overview` renders `super-overview.tsx`). | **Fixed & Verified** |
| **Already Fixed Upstream (`8328f483`)** | `tenant-detail-page.tsx` `"checkout-methods"` tab allowlist; `provider-registry-page.tsx` `"unconfigured"` filter chip; `usage-metering-page.tsx` search input wired to `setQuery(`. | **Verified Upstream** |

### 5.2 Upstream Observations in the 26 Newly Added Views (Follow-Up Backlog)
These items were found during the code audit of `origin/main` (`8328f483`) and intentionally left documented rather than refactored beyond scope:
- **Ephemeral `useState` persistence (changes lost on reload):** 18 of the 26 new pages store mutations only in React `useState` rather than a `localStorage`/`useSyncExternalStore` module — notably `bridge-cluster-telemetry`, `broker-sharding`, `clearing-opra-console`, `crypto-treasury-monitor`, `exchange-data-metering`, `mobile-releases`, `tenant-sandbox`, `deal-desk`, `reseller-partners`, `tenant-blueprints`, `dsar-legal-hold`, `exchange-data-compliance`, `global-market-calendar`, `jurisdiction-matrix`, `systemic-symbol-radar`, `dunning-collections`, `fleet-vamp-reserves`, `vendor-payables`, `public-status-publisher`, and `release-rings`. By contrast, `holding-groups`, `crypto-kyt-governance`, `fraud-consortium`, `rev-share-margin`, `corporate-actions-feed`, and `trading-terminal-governance` bind to store hooks.
- **In-page RBAC checks:** Only `dsar-legal-hold` checks `can()` inside the component itself; the other 25 new views rely on the route-level `permission` guards added in `super-admin-module.ts`.
- **Maker-Checker wiring:** Among the 26 new views, only `deal-desk` calls `initiateApproval()` (for discounts > 20%). `tenant-sandbox`'s "four-eyes sign-off" is currently a local UI checkbox rather than an `approval-center` request.
