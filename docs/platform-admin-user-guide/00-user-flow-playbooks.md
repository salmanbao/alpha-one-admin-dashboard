# Platform Super-Admin — Complete Step-by-Step Operational User-Flow Playbooks

> **Generated from:** `apps/platform-admin/src/lib/platform/user-guide-flows.ts` + `user-guide-flows-extended.ts` + `user-guide-flows-deep.ts`
> **Coverage:** **39 operational flows** · **193 click-by-click steps** · **147 / 147 registered views covered (100%)** · **Shell, Auth, Keyboard Shortcuts, Sub-Tabs, Exports & 2FA ActionKeys**
> **In-App Console:** Open `/?view=user-guide` (default **User Flow Guides** tab) or click the **BookOpen** icon in the topbar from any screen.
> **Back to Master Index:** [README.md](./README.md)

---

## Quick Index (39 Operational Flows)

| # | Flow | Category | Steps | Est. Time |
|---|---|---|---|---|
| 1 | [Provision a New Prop Firm Tenant (End-to-End)](#provision-tenant-internal) | Onboarding & Provisioning | 4 | 8–12 min |
| 2 | [Approve a Self-Serve Firm Application (/apply → KYB → Live)](#approve-self-serve-apply) | Onboarding & Provisioning | 4 | 6–10 min |
| 3 | [Enable & Configure an External Integration or BYOK Provider for a Tenant](#enable-external-integration) | Integrations & Ecosystem | 4 | 5–8 min |
| 4 | [Provision Web Trading Terminal & Allocate Broker Server Shards](#enable-web-terminal-and-brokers) | Trading Infra & Terminals | 5 | 6–9 min |
| 5 | [Enable & Govern Bynix Battles for a Prop Firm](#enable-bynix-battles) | Integrations & Ecosystem | 4 | 4–6 min |
| 6 | [Execute a Two-Operator Maker-Checker Approval & 2FA Flow](#maker-checker-two-operator) | Governance & Operations | 4 | 3–5 min |
| 7 | [Resolve a Payout Compliance Hold, Exception & Trader Dispute](#resolve-payout-compliance-hold) | Billing & Payouts | 7 | 5–8 min |
| 8 | [Manage Enterprise Deals, Plan Upgrades, Disputes & Dunning](#manage-deals-plans-dunning) | Billing & Payouts | 6 | 6–9 min |
| 9 | [Support a Tenant Safely via Read-Only View-As Impersonation](#support-tenant-view-as) | Risk, Compliance & Security | 4 | 2–4 min |
| 10 | [Respond to an Incident, Broadcast Banners & Execute Emergency Halts](#incident-response-and-halt) | Governance & Operations | 8 | 4–8 min |
| 11 | [Enforce Cross-Tenant Risk, Fraud Consortium, Geo-Fence, KYT & DSAR Holds](#risk-fraud-geofence-kyt-dsar) | Risk, Compliance & Security | 7 | 6–10 min |
| 12 | [Manage Holding Groups, Resellers, Golden Blueprints & Offboarding](#holding-groups-blueprints-offboarding) | Onboarding & Provisioning | 5 | 5–8 min |
| 13 | [Configure Platform RBAC Roles, Prop Firm Templates, Staff & API Keys](#rbac-roles-staff-api) | Governance & Operations | 8 | 5–8 min |
| 14 | [Manage Tenant Sandboxes, Canary Rings, Mobile Builds & PITR Recovery](#sandboxes-releases-mobile-pitr) | Trading Infra & Terminals | 6 | 6–10 min |
| 15 | [Run Daily Command Center Triage & Cross-Tenant Support](#daily-command-center-triage) | Governance & Operations | 7 | 5–8 min |
| 16 | [Monitor, Run & Retry Background Jobs](#manage-background-jobs) | Governance & Operations | 3 | 3–5 min |
| 17 | [Oversee Tenant Migrations, Adoption, Health & Benchmarking](#tenant-migration-health-benchmarking) | Onboarding & Provisioning | 4 | 5–7 min |
| 18 | [Configure SaaS Plans, Currencies/Tax, Financials & Churn Prevention](#configure-plans-tax-financials-churn) | Billing & Payouts | 5 | 6–9 min |
| 19 | [Meter Tenant Usage, API Overages & Send-Based Billing](#meter-usage-overages-send-billing) | Billing & Payouts | 3 | 5–7 min |
| 20 | [Govern Payout Policies, Profit Splits, Anomalies & Rail Exposure](#govern-payout-policies-anomalies-exposure) | Billing & Payouts | 8 | 7–10 min |
| 21 | [Monitor VAMP/ECP Reserves, Tenant Margins, Vendor AP & Crypto Treasury](#manage-vamp-reserves-ap-crypto-treasury) | Billing & Payouts | 4 | 5–8 min |
| 22 | [Operate Futures Exchange Data, CME Audits, Corporate Actions & OPRA Clearing](#manage-futures-cme-equities-opra) | Trading Infra & Terminals | 4 | 5–8 min |
| 23 | [Manage Service Catalog, Module Kill Switches, Feature Flags & Global Defaults](#configure-service-catalog-flags-defaults) | Integrations & Ecosystem | 7 | 6–9 min |
| 24 | [Configure Challenge Program Templates, Risk Engine, Tenant Limits & Abuse Triage](#configure-challenge-templates-risk-engine) | Risk, Compliance & Security | 4 | 5–8 min |
| 25 | [Govern Trader Certificates, Public Verification & Fraud Revocations](#govern-certificates-verification-revocation) | Governance & Operations | 2 | 4–6 min |
| 26 | [Run Announcements, Messaging Templates, Marketing Quotas & e-Discovery](#run-announcements-notifications-marketing-ediscovery) | Integrations & Ecosystem | 9 | 7–10 min |
| 27 | [Review Marketplace Apps, Webhooks, Rate Limits & Marketing API Gateway](#govern-marketplace-webhooks-api-gateway) | Integrations & Ecosystem | 5 | 5–8 min |
| 28 | [Manage Security Posture, Active Sessions, Operator Profile & Data Residency](#manage-security-sessions-profile-residency) | Risk, Compliance & Security | 6 | 5–7 min |
| 29 | [Run Platform Analytics, Scheduled Reports, AI Governance & Operator Onboarding Docs](#run-analytics-reports-ai-governance-docs) | Governance & Operations | 10 | 5–8 min |
| 30 | [Sign In, Complete Mandatory 2FA OTP, Recover Password, Handle Session Expiry & Locked Accounts](#auth-2fa-session-expiry-locked) | Shell, Auth & Productivity | 5 | 3–5 min |
| 31 | [Master Global Shell Navigation, Shortcuts, Locale/RTL, Dark Mode & Demo Reset](#shell-navigation-shortcuts-locale-demo) | Shell, Auth & Productivity | 6 | 4–6 min |
| 32 | [Deep-Dive Single-Tenant Administration (All 12 Tabs & Discount Override)](#single-tenant-12-tab-admin) | Onboarding & Provisioning | 4 | 5–8 min |
| 33 | [Configure White-Label Vanity Domains, SSL Certificates, SMTP/DKIM & Portal Styling](#whitelabel-domains-ssl-smtp-styling) | Integrations & Ecosystem | 4 | 5–7 min |
| 34 | [Manage Shared ESP/SMS/WhatsApp Pool, Reputation Quarantine & Quota Approvals](#shared-provider-pool-quarantine-quota) | Integrations & Ecosystem | 4 | 5–8 min |
| 35 | [Orchestrate Rule Engine Rollouts & Live Public Status Components](#rule-engine-rollouts-status-components) | Trading Infra & Terminals | 2 | 4–6 min |
| 36 | [Bulk-Suspend Multiple Tenants, Apply Risk Freeze & Reactivate Safely](#bulk-suspend-and-risk-freeze-tenants) | Risk, Compliance & Security | 3 | 4–6 min |
| 37 | [Escalate/Resolve Incidents (2FA), Submit Custom Approvals & Roll Back Deployments](#escalate-resolve-incidents-and-rollbacks) | Governance & Operations | 3 | 4–6 min |
| 38 | [Run the Guided 5-Step Onboarding Wizard & Switch Acting Tenant Scope](#first-visit-onboarding-wizard-and-tenant-scope) | Shell, Auth & Productivity | 2 | 3–4 min |
| 39 | [Export Sealed Audit Bundles, Regulatory CSVs & Financial/Risk Ledgers](#platform-wide-exports-and-audit-evidence) | Governance & Operations | 3 | 4–6 min |

---

<a id="provision-tenant-internal"></a>
## Provision a New Prop Firm Tenant (End-to-End)

> **Category:** Onboarding & Provisioning · **Est. Time:** 8–12 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.tenants.manage`, `platform.tenants.read`
> **Guardrails:** Idempotent submit · Draft autosave · Confirmation before Go-Live · Audit logged

Create a brand-new prop firm via the 5-step Create Tenant wizard, monitor its 9-step provisioning saga, finish the 6-step Go-Live Wizard (plan, KYC, connectors, risk), and verify the live tenant profile.

**Expected Outcome:** A fully provisioned, active tenant appears in the Tenants directory with branding, modules, KYC provider, connectors, risk defaults, and primary owner configured.

### Step 1 — Create the tenant via the 5-step wizard
- **Where to click:** Sidebar → Tenants & Channels → Create Tenant
- **Deep link:** `/?view=create-tenant`
1. Optional: pick a starter template (Starter, Growth, Full, or Enterprise) or jump in directly via ?view=create-tenant&template=growth.
2. Step 1 (Basics): enter firm Name, Slug, Prop Firm Type / Archetypes (FX/CFD, Futures, Equities, Crypto), Plan tier, Currency, Timezone, Locale, and Region pin.
3. Step 2 (Branding): choose color presets, border radius, initials, and optional logo URL.
4. Step 3 (Modules): confirm core modules (pre-selected) and toggle optional modules such as Bynix Battles or SSO.
5. Step 4 (Admin): enter the primary Admin Name and Admin Email (expand 'Owner differs from admin?' if billing owner differs).
6. Step 5 (Review): optionally set Price Override / Discount %, verify the summary, and click Create Tenant.

> **Guardrail:** Create is idempotent (double-clicks blocked) and writes a tenant.create audit row before opening the live saga.

![Create Tenant Wizard Step 2](./screenshots/09-interactive-flows/flow-create-tenant-step2.png)

### Step 2 — Monitor the 9-step provisioning saga
- **Where to click:** Sidebar → Tenants & Channels → Provisioning Queue
- **Deep link:** `/?view=provisioning-saga`
1. Locate the newly created tenant saga in the Provisioning Queue table (or open directly from the redirect after Create Tenant).
2. Click the job row to inspect all 9 saga steps (completed, running, blocked, failed, skipped, or compensated).
3. If a step blocks or fails, click Retry on that specific step (idempotent) or use Compensate to roll back cleanly.
4. For orphaned/stale tenants, use the one-click Re-attach or Draft Cleanup action.

![Tenant Provisioning Queue](./screenshots/02-tenants-channels/provisioning-saga.png)

### Step 3 — Complete the 6-step Go-Live Wizard
- **Where to click:** Sidebar → Tenants & Channels → Go-Live Wizard
- **Deep link:** `/?view=go-live-wizard`
1. Step 1 (Tenant): select the newly created tenant (or deep-link with ?tenant=<id>).
2. Step 2 (Plan): confirm the live SaaS plan card from the catalog (pricing, limits, optional overrides).
3. Step 3 (KYC): assign the tenant's KYC provider (Persona / Sumsub) — writes to integrations-store and tenant.kycProvider.
4. Step 4 (Connectors): assign operational connectors (payment, email, CRM, trading bridge); non-connected providers require an explicit tenant-scoped exception checkbox.
5. Step 5 (Risk): configure baseline risk defaults shared with the Risk Engine page.
6. Step 6 (Review): review the readiness checklist and click Go Live, then confirm inside the consequence dialog to flip status from provisioning → active.

> **Guardrail:** Each step writes directly to its authoritative store (tenant-store, integrations-store, risk-defaults-store) — leaving mid-way resumes from your last saved step.

![Go-Live Wizard](./screenshots/02-tenants-channels/go-live-wizard.png)

### Step 4 — Verify branding, tabs & entitlements in Tenant Detail
- **Where to click:** Sidebar → Tenants & Channels → Tenants → click firm row
- **Deep link:** `/?view=tenant-detail&id=tenant-alpha`
1. Confirm the tenant badge reads Active across the Overview header.
2. Check the Modules, Billing, Configuration, Risk, Checkout Methods, and Web Terminal tabs to confirm inherited settings.
3. Optionally open Custom Domains & Branding (?view=tenant-branding) to configure CNAME/TXT/DKIM records and TLS 1.3.

![Tenant Detail 12-tab console](./screenshots/08-detail-and-aliases/tenant-detail.png)

**Verification & Troubleshooting:**
- If you refresh mid-wizard in Create Tenant, click 'Resume' on the autosave banner (persisted under pfaas:createTenantDraft).
- If a provisioning saga step fails or stalls, open Provisioning Queue → click the job row → use Retry on the failed step or Re-attach for stale drafts.
- Note: Go-Live Wizard does NOT kick off the 9-step saga itself — always start from Create Tenant for a brand-new firm's saga, then complete Go-Live readiness.

---

<a id="approve-self-serve-apply"></a>
## Approve a Self-Serve Firm Application (/apply → KYB → Live)

> **Category:** Onboarding & Provisioning · **Est. Time:** 6–10 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.tenants.read`, `platform.tenants.manage`
> **Guardrails:** All KYB checklist items required before Approve · Public route isolation (/apply) · Audit trail

Review an incoming founder application submitted through the public /apply intake wizard, request missing KYB docs or approve onboarding, configure custom domain DNS/DKIM/SSL, and finalize go-live.

**Expected Outcome:** Approved KYB application auto-registers the tenant in onboarding status with seeded branding, verified domain/DKIM status, and Go-Live readiness.

### Step 1 — Review the incoming /apply submission & tracker
- **Where to click:** Sidebar → Tenants & Channels → KYB, Rollouts & Status → Tenant KYB Queue tab
- **Deep link:** `/?view=platform-kyb-status`
1. Prospective founders submit applications on the public /apply route (Step 1: Firm & Plan, Step 2: Branding/Domain, Step 3: Entity/UBO/KYB Docs).
2. Inside Platform Admin, open KYB, Rollouts & Status and stay on the Tenant KYB Queue tab.
3. Locate pending cases (e.g., APP-GAMMA-2026 / KYB-9041) or docs_requested cases (e.g., APP-BETA-2026 / KYB-9038).

![Public /apply Step 3 KYB Docs](./screenshots/00-onboarding/apply-step3-kyb-docs.png)

### Step 2 — Approve KYB or request updated documents
- **Where to click:** Tenant KYB Queue → Approve KYB / Request Docs / Reject
- **Deep link:** `/?view=platform-kyb-status`
1. Open the applicant case and inspect incorporation documents, UBO records, and mock SHA-256 checksums.
2. If anything is missing, choose Request Docs with a clear reason so the founder sees the prompt on /apply?track=<APP_ID>.
3. When all compliance checks pass, click Approve KYB, verify every checklist item, and confirm — this auto-registers the tenant in onboarding status with seeded branding.

![KYB Review Decision Dialog](./screenshots/09-interactive-flows/flow-kyb-review-drawer.png)

### Step 3 — Verify custom domain DNS, DKIM & TLS 1.3 SSL
- **Where to click:** Sidebar → Tenants & Channels → Custom Domains & Branding → DNS & SSL Wizard
- **Deep link:** `/?view=tenant-branding`
1. Select the tenant and open the DNS & SSL Wizard button inside Custom Domains & White-Label Branding.
2. Inspect required CNAME, TXT verification, and DKIM email records.
3. Trigger Verify DNS Records to advance provisioning state until TLS 1.3 SSL shows active.

![Tenant Branding DNS & SSL Wizard](./screenshots/09-interactive-flows/flow-tenant-branding-dns.png)

### Step 4 — Run Go-Live Wizard to activate the firm
- **Where to click:** Sidebar → Tenants & Channels → Go-Live Wizard
- **Deep link:** `/?view=go-live-wizard`
1. Select the newly approved tenant and complete steps 2–6 (Plan, KYC, Connectors, Risk, Review).
2. Confirm Go Live so the firm switches from onboarding/provisioning → active across Prop Admin and Trader Portal.

![Go-Live Wizard](./screenshots/02-tenants-channels/go-live-wizard.png)

**Verification & Troubleshooting:**
- Applicants can track review status anytime at /apply?track=APP-BETA-2026 without logging into Platform Admin.
- If documents are incomplete, click Request Docs instead of Reject so the founder can re-upload updated proof from their tracker URL.

---

<a id="enable-external-integration"></a>
## Enable & Configure an External Integration or BYOK Provider for a Tenant

> **Category:** Integrations & Ecosystem · **Est. Time:** 5–8 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.marketing.manage`, `platform.config.manage`, `platform.tenants.manage`, `platform.provider-registry.read`
> **Guardrails:** Tenant BYOK secrets are never exposed to Super Admin · Live sync via pfaas-integrations-sync · Audit reason required on overrides

Grant SaaS-tier or per-tenant BYOK access across all 35 integration categories, assign marketplace connectors or custom REST/webhook integrations, enable tenant checkout payment rails, and verify credential health & DLQ alerts.

**Expected Outcome:** The tenant gains immediate access to the assigned external connector/BYOK category in its Prop Admin console, its checkout rails are active, and operators can monitor health/DLQ alerts without touching tenant secrets.

### Step 1 — Unlock the category tier or grant a Per-Tenant BYOK Override
- **Where to click:** Sidebar → Platform & Analytics → Provider Pool → BYOK Governance Matrix (35 Categories)
- **Deep link:** `/?view=provider-pool`
1. Search or filter the 35-category matrix (290 canonical providers across Payments, KYC, KYT, Trading Bridges, Email/SMS, Exchange Data, Clearing, MPC Custody, AI, etc.).
2. Set the SaaS tier mode (Platform Pool Only, BYOK Allowed, Pool + BYOK Failover, or Disabled) for Starter, Growth, or Enterprise.
3. To enable a category for ONE specific tenant without changing its whole tier, click Per-Tenant Override, choose the Tenant, Category, Access Mode, enter an audit Reason, and save.
4. Changes broadcast immediately via pfaas-integrations-sync and record an audit log entry.

> **Guardrail:** An explicit audit reason is required before saving any Per-Tenant BYOK Override.

![Provider Pool & BYOK Governance 35 Categories](./screenshots/07-analytics-content-docs/provider-pool.png)

### Step 2 — Assign a marketplace connector or register a custom integration
- **Where to click:** Sidebar → Platform Config & Ecosystem → Integrations → Platform Connectors (8) tab
- **Deep link:** `/?view=integrations`
1. Switch to the Platform Connectors (8) tab and click to open the Tenant-assignable marketplace catalog (Klaviyo, Meta CAPI, Persona, Stripe, MT5 Bridge).
2. On the desired integration card, click Assign to tenants (or Manage assignment), check the target prop firms, and save.
3. Need a bespoke endpoint? Click Add Custom Integration, fill Name, Category, Description, and URL, and save.
4. Click Test Connection on the card to verify live ping health before handing off to the tenant.

![Integrations & Connectors Console](./screenshots/06-platform-config-ecosystem/integrations.png)

### Step 3 — Enable checkout payment methods for the tenant
- **Where to click:** Sidebar → Tenants & Channels → Checkout Payment Methods (or Tenant Detail → Checkout Methods tab)
- **Deep link:** `/?view=tenant-checkout-methods&tenantId=tenant-alpha`
1. Select the target tenant (or navigate directly via ?view=tenant-checkout-methods&tenantId=tenant-alpha).
2. Enable the required payment rails (Card, Crypto, Bank Wire, Alternative Rails) matching the connectors unlocked in Steps 1–2.
3. Save changes — the Trader Portal storefront checkout reflects the enabled rails immediately.

![Checkout Payment Methods](./screenshots/02-tenants-channels/tenant-checkout-methods.png)

### Step 4 — Verify credential health, webhooks & BYOK DLQ telemetry
- **Where to click:** Sidebar → Platform Config & Ecosystem → Provider Registry & Integrations (Tab 1)
- **Deep link:** `/?view=provider-registry`
1. Open Provider Registry and filter by status or click Credential Issues to confirm no required platform provider is left unconfigured.
2. If outbound events are required, register signing secrets and endpoint URLs under Webhooks (?view=webhooks).
3. Return to Integrations → Fleet BYOK Adoption & Webhook DLQ to monitor Pool vs. BYOK adoption ratios; for degraded tenant keys, click Notify Tenant Admin to dispatch a DLQ replay link safely.

> **Guardrail:** Zero-trust secret boundary: Platform Super Admin dispatches alerts with error codes and DLQ counts without ever reading or storing tenant private API secrets.

![Provider Registry 35-Category Catalog](./screenshots/06-platform-config-ecosystem/provider-registry.png)

**Verification & Troubleshooting:**
- If a tenant cannot see a BYOK provider option (e.g., Sumsub, Klaviyo, Rise, Stripe), check Provider Pool → BYOK Governance Matrix for its plan tier OR add a Per-Tenant Override.
- For unconfigured platform-owned credentials, open Provider Registry and click the 'Not configured' / 'unconfigured' filter chip.
- When a tenant's BYOK key fails webhooks, use Integrations → Fleet BYOK Adoption & Webhook DLQ → Notify Tenant Admin rather than asking for raw API keys.

---

<a id="enable-web-terminal-and-brokers"></a>
## Provision Web Trading Terminal & Allocate Broker Server Shards

> **Category:** Trading Infra & Terminals · **Est. Time:** 6–9 min · **Roles:** Super Admin
> **Permissions:** `platform.infra.manage`
> **Guardrails:** 2FA + reason on Bridge Failover · Non-overlapping login blocks · Platform feature locks override tenant toggles

Validate trading server/bridge health, allocate collision-free login ID ranges for a tenant, unlock the built-in Web Trading Terminal with curated feature presets and risk ceilings, and monitor cluster telemetry.

**Expected Outcome:** The prop firm receives an isolated broker login block and live access to its entitled Web Trading Terminal features under enforceable lot/position/close-only guardrails.

### Step 1 — Verify broker server & bridge health
- **Where to click:** Sidebar → Trading Infra & Releases → Trading Servers & Bridges
- **Deep link:** `/?view=broker-servers`
1. Inspect live node health across MT4/MT5, cTrader, DXTrade, and TradeLocker servers.
2. Check heartbeat latency and active liquidity bridge routes before assigning new tenant capacity.
3. If a primary bridge degrades, trigger Commit Bridge Failover — confirm via SensitiveActionDialog with 2FA OTP and typed reason.

> **Guardrail:** Bridge failover is protected by 2FA step-up + mandatory audit reason.

![Trading Servers & Liquidity Bridges](./screenshots/05-trading-infra-releases/broker-servers.png)

### Step 2 — Allocate collision-free login range shards
- **Where to click:** Sidebar → Trading Infra & Releases → Broker Sharding & Ranges
- **Deep link:** `/?view=broker-sharding`
1. Click Allocate Login Range Block / Reserve Range Block to assign an isolated ID range to the prop firm on its target broker cluster.
2. Review existing blocks for ≥80% capacity warnings and click Expand +10K where needed.
3. Verify Manager API Vault Health and 90-day auto-rotation policy status.

![Broker Server Licensing & Login-Range Sharding](./screenshots/05-trading-infra-releases/broker-sharding.png)

### Step 3 — Enable Web Trading Terminal & provision features
- **Where to click:** Sidebar → Trading Infra & Releases → Web Terminal Governance
- **Deep link:** `/?view=trading-terminal-governance`
1. In Fleet & Firm Provisioning, toggle Terminal Access ON for the prop firm and click Configure.
2. Apply a preset (Starter / Pro / Institutional / Compliance Safe) or selectively toggle the 14 granular terminal capabilities.
3. Set hard risk ceilings (Max Lots, Max Open Positions, Close-Only Kill Switch) and click Save Ceilings & Note.
4. Check the Access Requests tab to approve or decline pending prop firm terminal requests.

![Web Trading Terminal Governance](./screenshots/05-trading-infra-releases/trading-terminal-governance.png)

### Step 4 — Confirm cluster telemetry
- **Where to click:** Sidebar → Trading Infra & Releases → Bridge Cluster Telemetry
- **Deep link:** `/?view=bridge-cluster-telemetry`
1. Open Bridge Cluster Telemetry to verify MT4/MT5 connection pools, cTrader Open API limits, and TradeLocker webhook lag.

![Multi-Bridge Cluster Health & Seat Metering](./screenshots/05-trading-infra-releases/bridge-cluster-telemetry.png)

### Step 5 — Audit live bridge synchronization events
- **Where to click:** Sidebar → Trading Infra & Releases → Bridge Sync Log
- **Deep link:** `/?view=bridge-sync-log`
1. Inspect replay, retry, and failover events with record counts and hashes.
2. Confirm zero stuck synchronization jobs for the newly provisioned firm.

![Bridge Sync Log](./screenshots/05-trading-infra-releases/bridge-sync-log.png)

**Verification & Troubleshooting:**
- Watch for ≥80% exhaustion alerts on Broker Sharding & Ranges — expand +10K slots before a tenant's challenge checkout runs out of login IDs.
- If a firm requests a locked terminal feature, review and approve/decline it from Web Trading Terminal Governance → Access Requests tab.

---

<a id="enable-bynix-battles"></a>
## Enable & Govern Bynix Battles for a Prop Firm

> **Category:** Integrations & Ecosystem · **Est. Time:** 4–6 min · **Roles:** Super Admin
> **Permissions:** `platform.config.manage`
> **Guardrails:** Global Engine pause requires reason + 'PAUSE' phrase + 2FA OTP · Live Trader Portal 7-view preview

Provision Bynix Battles and its 7 granular sub-modules per firm, approve firm unlock requests, tune the 5 mandatory anti-abuse baselines, adjudicate flagged accounts, and pause the engine globally if needed.

**Expected Outcome:** Selected Bynix Battles sub-modules and caps propagate immediately to the prop firm's Prop Admin console and Trader Portal surfaces.

### Step 1 — Provision the module & 7 sub-modules per firm
- **Where to click:** Sidebar → Platform Config & Ecosystem → Bynix Battles → Prop Firm Sub-Module Matrix tab
- **Deep link:** `/?view=battle-arena`
1. Pick a tenant from the left Prop Firm Tenants directory.
2. Toggle Module Provisioned ON or click a Quick Bundle preset: Starter (3), Growth (5), or Full Bynix Suite (All 7).
3. Fine-tune individual sub-modules (Scheduled Tournaments, PvP Arena Duels, Squad Battles, etc.) and adjust per-firm ceilings (Max Entry Fee, Max Rake %, Platform Rev-Share %, Max Host Capacity).
4. Verify status in the Trader Portal Surface Preview (7 Core Views) grid below.

![Bynix Battles Sub-Module Matrix](./screenshots/06-platform-config-ecosystem/battle-arena.png)

### Step 2 — Review pending Firm Access Requests
- **Where to click:** Bynix Battles → Firm Access Requests tab
- **Deep link:** `/?view=battle-arena`
1. Inspect each firm's justification (enable module, unlock sub-module, raise entry fee cap, or raise capacity).
2. Click Approve & Unlock or Decline, add a Super Admin Audit Note, and confirm — approved unlocks sync instantly to Prop Admin.

### Step 3 — Configure global guardrails, 5 anti-abuse baselines & global pause
- **Where to click:** Bynix Battles → Global & Anti-Abuse Baselines tab (and header Global Engine switch)
- **Deep link:** `/?view=battle-arena`
1. Update default entry fee/rake ceilings, starting balance, ELO baseline/K-factor, and confirm the 5 mandatory anti-abuse switches (Cross-Account Hedging, Sybil Guard, Tick-Scalp Guard, Min Activity, End-of-Match Auto-Flatten).
2. Click Save Global Baselines.
3. In emergencies, toggle the top-right Global Engine switch OFF — SensitiveActionDialog opens requiring an audit reason, acknowledgment, typing PAUSE, and 6-digit 2FA OTP.

> **Guardrail:** Pausing Bynix Battles globally requires typing PAUSE + 2FA OTP inside SensitiveActionDialog.

![Pause Bynix Battles Globally 2FA Dialog](./screenshots/09-interactive-flows/flow-bynix-battles-global-2fa.png)

### Step 4 — Monitor active fleet battles & resolve integrity flags
- **Where to click:** Bynix Battles → Fleet Oversight & Integrity tab
- **Deep link:** `/?view=battle-arena`
1. Review active fleet tournaments and PvP/Squad arena rooms.
2. For open anti-abuse flags, inspect the evidence summary and click Clear Account or Disqualify & Void.

**Verification & Troubleshooting:**
- Remember the two-layer switch: even after Super Admin marks a sub-module Provisioned, the firm shows 'Unlocked (Firm Off)' until the Prop Firm Admin toggles it live for traders.
- Use the Trader Portal Surface Preview grid at the bottom of Tab 1 to confirm exact live routes (/battles, /arena, /terminal/:accountId).

---

<a id="maker-checker-two-operator"></a>
## Execute a Two-Operator Maker-Checker Approval & 2FA Flow

> **Category:** Governance & Operations · **Est. Time:** 3–5 min · **Roles:** Super Admin (Operator A + Peer Operator B), Security Officer
> **Permissions:** `platform.approvals.read`, `platform.approvals.approve`
> **Guardrails:** 10-minute approval TTL · Self-approval structurally blocked · Before/After field & JSON diff · 2FA OTP on both submit & approve

Initiate a nuclear-tier action as Operator A (suspend/terminate tenant, bulk suspend, emergency halt, PITR restore, role/API-key mutation, or >20% deal discount), inspect the Before/After diff, switch to peer Operator B, and approve with 2FA.

**Expected Outcome:** ApprovalBridge executes the staged mutation exactly once after peer sign-off and records a tamper-evident audit entry.

### Step 1 — Initiate the protected action as Operator A
- **Where to click:** Any protected surface (Tenants Suspend/Bulk Suspend, Tenant Detail, Emergency Controls, Backups & DR, Deal Desk)
- **Deep link:** `/?view=tenants`
1. Trigger a two-operator action — for example, select one or more active tenants on Tenants and choose Suspend.
2. Review the impact bullets and Before vs. After field/JSON diff inside SensitiveActionDialog (MakerCheckerDiffViewer).
3. Enter a reason (≥ 8 chars), tick the acknowledgment checkbox, enter any required confirm phrase (e.g., HALT, PAUSE, RESTORE), and click Continue to 2FA.
4. Enter OTP 123456. The action enters pending_approval with a 10-minute countdown window instead of executing immediately.

> **Guardrail:** Self-approval is structurally denied: the initiating operator cannot approve their own request.

![SensitiveActionDialog Kill-Switch Review](./screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png)

### Step 2 — Inspect the queued request in Approval Center
- **Where to click:** Sidebar → Command Center → Approval Center (or topbar Approvals shield badge)
- **Deep link:** `/?view=approval-center`
1. Open Approval Center and locate the pending request card showing initiator, TTL countdown, actionKey, and diff preview.
2. Confirm the Approve button is disabled while signed in as the initiating operator.

![Approval Center](./screenshots/01-command-center/approval-center.png)

### Step 3 — Switch to peer Operator B & approve with 2FA
- **Where to click:** Topbar → Role Perspective Menu → Dana Whitfield → Approval Center → Approve
- **Deep link:** `/?view=approval-center`
1. Click the active role switcher in the topbar and pick Dana Whitfield (user-super-2, second Super Admin).
2. Return to Approval Center, inspect the Before/After diff one last time, and click Approve.
3. Complete the 6-digit TwoFactorDialog OTP (123456). ApprovalBridge immediately executes the staged payload (e.g., tenant.bulk_suspend or platform.pitr_restore).

![Demo Persona & Role Perspective Switcher](./screenshots/00-shell/demo-persona-scenario-menu.png)

### Step 4 — Confirm execution in Platform Audit Log
- **Where to click:** Sidebar → Fleet Risk & Compliance → Compliance Audit Log
- **Deep link:** `/?view=audit-log`
1. Verify the completed mutation entry lists the approver name, target entity, timestamp, and reason.
2. Also confirm the source screen reflects the new live state (e.g., tenant status updated to Suspended).

![Platform Audit Log](./screenshots/03-fleet-risk-compliance/audit-log.png)

**Verification & Troubleshooting:**
- Approve button disabled? Self-approval is blocked — switch personas in the Topbar Role Perspective menu to Dana Whitfield (dana.w@pfaas.io).
- Testing invalid OTP handling? Entering 000000 intentionally triggers a failed OTP error; enter 123456 to pass.
- If the 10-minute TTL expires before sign-off, re-initiate the request cleanly from the source screen.

---

<a id="resolve-payout-compliance-hold"></a>
## Resolve a Payout Compliance Hold, Exception & Trader Dispute

> **Category:** Billing & Payouts · **Est. Time:** 5–8 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `payout.read`, `payout.*`
> **Guardrails:** Document evidence checksum preview · Append-only ledger entries · Reason codes on reject/release

Triage cross-tenant payouts, walk a held withdrawal through the Hold → Request Docs → Proof Preview → Release Case Drawer, retry stuck/failed payouts, and export auditor evidence.

**Expected Outcome:** Held payouts are cleanly released to the settlement queue (or rejected with audit notes), exceptions retried, and auditor packets ready to export.

### Step 1 — Review fleet payout queue & liabilities
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Operations
- **Deep link:** `/?view=payout-operations`
1. Filter cross-tenant withdrawals by status, tenant, or rail and inspect per-currency liability totals.
2. Export filtered queues via Export CSV before drilling into held rows.

![Payout Operations Console](./screenshots/04-treasury-billing-payouts/payout-operations.png)

### Step 2 — Inspect the individual payout record
- **Where to click:** Payout Operations → click WD-10001
- **Deep link:** `/?view=payout-detail&payoutId=pay-tenant-alpha-1`
1. Open a held or escalated payout (e.g., WD-10001) to view its full lifecycle timeline, rail metadata, and profit split.

![Payout Detail WD-10001](./screenshots/08-detail-and-aliases/payout-detail.png)

### Step 3 — Work the Compliance Hold Case Drawer
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Compliance Holds → Resolve Case
- **Deep link:** `/?view=payout-compliance-hold`
1. Locate the on-hold payout and click Resolve Case to open the unified Case Resolution Timeline drawer.
2. If proof is needed, send a mock Document Request (Bank Proof, Source of Funds, KYC, Trade Audit).
3. Preview uploaded proof and checksum extract inline.
4. Enter a compliance sign-off note and click Release to Payout Queue (or Reject with documented reason).

![Payout Compliance Hold Case Drawer](./screenshots/09-interactive-flows/flow-payout-compliance-hold-drawer.png)

### Step 4 — Retry failed or stuck payouts
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Exceptions
- **Deep link:** `/?view=payout-exceptions`
1. Triage failed/stuck items by provider reason code and trigger retries once the rail recovers.

![Payout Exception Console](./screenshots/04-treasury-billing-payouts/payout-exceptions.png)

### Step 5 — Adjudicate escalated Trader Disputes
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Trader Disputes
- **Deep link:** `/?view=trader-disputes`
1. Review disputes escalated beyond the tenant firm (amount, split %, or non-arrival).
2. Click Record Decision with rationale and export CSV snapshots for compliance.

![Trader Disputes](./screenshots/04-treasury-billing-payouts/trader-disputes.png)

### Step 6 — Reconcile the append-only Payout Ledger
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Ledger
- **Deep link:** `/?view=payout-ledger`
1. Confirm the released or rejected payout posted cleanly to the append-only Payout Money-Movement Ledger.

![Payout Money-Movement Ledger](./screenshots/04-treasury-billing-payouts/payout-ledger.png)

### Step 7 — Export sealed Auditor Evidence Pack
- **Where to click:** Sidebar → Fleet Risk & Compliance → Auditor Evidence Pack
- **Deep link:** `/?view=auditor-evidence-pack`
1. Filter complete payout history with evidence and decision notes, then export CSV or SHA-256 sealed JSON packages.

![Auditor Evidence Pack](./screenshots/03-fleet-risk-compliance/auditor-evidence-pack.png)

**Verification & Troubleshooting:**
- Use Payout Provider Health (?view=payout-provider-health) first if multiple payouts fail on the same rail (Rise, Wise, USDT, Bank Wire).
- Seeded compliance hold IDs for testing: pay-tenant-alpha-1 (WD-10001), pay-tenant-alpha-6 (WD-10006), pay-tenant-beta-7 (WD-10007).

---

<a id="manage-deals-plans-dunning"></a>
## Manage Enterprise Deals, Plan Upgrades, Disputes & Dunning

> **Category:** Billing & Payouts · **Est. Time:** 6–9 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `platform.billing.manage`, `platform.tenants.manage`
> **Guardrails:** Deal Desk discounts >20% auto-route to Approval Center · 2FA on plan transitions · Audit log on grace periods

Quote custom enterprise terms in Deal Desk (auto-routing >20% discounts to Maker-Checker), simulate mid-cycle plan proration, resolve past-due invoice disputes, and control dunning soft-locks & rev-share margins.

**Expected Outcome:** Custom contracts, prorated plan upgrades, SLA credits, and dunning schedules are updated accurately with full margin visibility.

### Step 1 — Build an enterprise quote in Deal Desk
- **Where to click:** Sidebar → Tenants & Channels → Deal Desk & Quotes
- **Deep link:** `/?view=deal-desk`
1. Configure custom setup fees, tiered GMV rev-share, included MT5/TradeLocker servers, and KYC pass-through pricing.
2. If the discount exceeds 20%, submitting automatically calls initiateApproval() and routes to Approval Center for second-operator sign-off.

> **Guardrail:** Discounts > 20% cannot self-finalize — peer approval is enforced automatically.

![B2B Sales Deal Desk & Enterprise Quote Builder](./screenshots/02-tenants-channels/deal-desk.png)

### Step 2 — Update MSA terms & quotas in Contracts & Quotas
- **Where to click:** Sidebar → Tenants & Channels → Contracts & Quotas
- **Deep link:** `/?view=tenant-contracts`
1. Govern master service agreements, custom pricing & discounts, renewal dates, data residency pins, and API/seat quotas.
2. Click Save commercial terms — protected overrides trigger 2FA + Before/After diff confirmation.

> **Guardrail:** Contract term overrides are 2FA-protected with diff inspection.

![Contracts, Quotas & SLA Entitlements](./screenshots/02-tenants-channels/tenant-contracts.png)

### Step 3 — Simulate mid-cycle SaaS plan proration
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Plan Transition
- **Deep link:** `/?view=plan-transition&tenant=tenant-alpha&target=scale`
1. Pick the tenant and target SaaS tier (e.g., Growth → Scale).
2. Scroll to the Mid-Cycle Proration Simulator to preview seat/account overage charges, module entitlements, and effective invoice date.
3. Complete confirmation to queue the transition with 2FA.

![Plan Transition Proration Simulator](./screenshots/09-interactive-flows/flow-plan-proration-simulator.png)

### Step 4 — Locate overdue invoices in Billing & Invoices
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Billing & Invoices
- **Deep link:** `/?view=platform-billing`
1. Filter fleet invoices by status (sent, past due, draft) and click an invoice row such as INV-2026-11-002 (inv-2) to open its detail view.

![Billing & Invoices](./screenshots/04-treasury-billing-payouts/platform-billing.png)

### Step 5 — Resolve an invoice dispute & issue SLA credit
- **Where to click:** Billing & Invoices → INV-2026-11-002 → Dispute
- **Deep link:** `/?view=invoice-detail&id=inv-2`
1. Open past-due invoice INV-2026-11-002 (inv-2) and click Dispute to launch the resolution drawer.
2. Log the tenant dispute reason, pause automated dunning suspension, optionally apply a partial SLA credit, and mark the invoice settled.

![Billing Dunning & Dispute Drawer](./screenshots/09-interactive-flows/flow-billing-dispute-drawer.png)

### Step 6 — Control dunning retries & soft-locks
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Dunning & Soft-Locks
- **Deep link:** `/?view=dunning-collections`
1. Manage Day 1/3/7/14 retry schedules, toggle non-destructive checkout soft-locks, or click Grant Grace Period.

![Dunning, Collections & Soft-Locks](./screenshots/04-treasury-billing-payouts/dunning-collections.png)

**Verification & Troubleshooting:**
- Use seeded invoice inv-2 (INV-2026-11-002, past due) to test the Dunning & Dispute Resolution Drawer.
- Review Fleet VAMP & Reserves (?view=fleet-vamp-reserves) if card chargeback ratios near the 0.80% automated throttling warning.

---

<a id="support-tenant-view-as"></a>
## Support a Tenant Safely via Read-Only View-As Impersonation

> **Category:** Risk, Compliance & Security · **Est. Time:** 2–4 min · **Roles:** Super Admin, Security Officer (read audit)
> **Permissions:** `platform.tenants.impersonate`, `platform.audit.read`
> **Guardrails:** Strict 15-minute TTL · Read-only gate blocks mutations · AB-131 blocks tenant-gamma · 2FA OTP required

Start a time-boxed, 15-minute, 2FA-verified read-only View-As session for an allowed tenant, hand off into Prop Admin if needed, and verify the immutable impersonation audit entry.

**Expected Outcome:** You inspect the exact tenant perspective safely with a sticky amber banner and zero risk of accidental mutations, fully logged in Impersonation Audit.

### Step 1 — Choose tenant, user persona & support ticket reason
- **Where to click:** Sidebar → Fleet Risk & Compliance → Tenant View-As
- **Deep link:** `/?view=tenant-view-as&tenant=tenant-alpha`
1. Select an eligible tenant (Alpha Capital or Beta Trading).
2. Pick the target user persona (e.g., Sarah Chen) from the dropdown.
3. Enter a clear support justification referencing the ticket number, then click Start View-As.

> **Guardrail:** Policy AB-131 blocks impersonation into tenant-gamma during active investigation.

![Tenant View-As Setup](./screenshots/03-fleet-risk-compliance/tenant-view-as.png)

### Step 2 — Complete mandatory 2FA OTP verification
- **Where to click:** TwoFactorDialog OTP modal
- **Deep link:** `/?view=tenant-view-as&tenant=tenant-alpha`
1. Enter the 6-digit OTP (123456) to authorize the 15-minute read-only session.
2. Authorization identity stays yours — only the display persona switches.

![Tenant View-As 2FA Dialog](./screenshots/09-interactive-flows/flow-view-as-dialog.png)

### Step 3 — Troubleshoot under the sticky Read-Only Banner
- **Where to click:** Global top Impersonation Banner
- **Deep link:** `/?view=super-overview`
1. Verify the sticky amber banner displays the active tenant and live 15:00 countdown timer.
2. Notice mutation buttons outside [data-readonly-allow] are disabled by ReadOnlyGuard.
3. Use Open Tenant Console to hand off into Prop Admin, Renew to extend the timer, or End session when done.

![Active Read-Only Impersonation Banner](./screenshots/09-interactive-flows/flow-view-as-impersonation-banner.png)

### Step 4 — Verify the session log in Impersonation Audit
- **Where to click:** Sidebar → Fleet Risk & Compliance → Impersonation Audit
- **Deep link:** `/?view=impersonation-audit`
1. Confirm your actor name, target tenant, target persona, support ticket reason, start time, and end time appear immutably.

![Impersonation Audit Trail](./screenshots/03-fleet-risk-compliance/impersonation-audit.png)

**Verification & Troubleshooting:**
- tenant-gamma is intentionally blocked from View-As by active abuse investigation policy AB-131 — use tenant-alpha or tenant-beta to test.
- Always select a concrete user from the dropdown (e.g., Sarah Chen) before clicking Start View-As.

---

<a id="incident-response-and-halt"></a>
## Respond to an Incident, Broadcast Banners & Execute Emergency Halts

> **Category:** Governance & Operations · **Est. Time:** 4–8 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.incidents.read`, `platform.emergency.manage`, `platform.halt.manage`
> **Guardrails:** Confirm phrase 'HALT' + reason + 2FA + 2nd operator · Drain verification required before resume

Detect platform degradation, broadcast live status banners across Prop Admin and Trader Portals, publish maintenance windows/RCAs on the public status page, engage emergency kill switches, and verify clean in-flight drain.

**Expected Outcome:** Tenants and traders receive accurate live status advisories, affected flows are halted safely, and post-incident drain/RCA evidence is recorded.

### Step 1 — Triage degradation in System Health
- **Where to click:** Sidebar → Trading Infra & Releases → System Health
- **Deep link:** `/?view=system-health`
1. Check degraded nodes and latency spikes across platform services.

![System Health Telemetry](./screenshots/05-trading-infra-releases/system-health.png)

### Step 2 — Quantify uptime impact in SLA Monitoring
- **Where to click:** Sidebar → Trading Infra & Releases → SLA Monitoring
- **Deep link:** `/?view=sla-monitoring`
1. Check contractual uptime, API latency, and support-response commitments per tenant and export CSV if SLA credits apply.

![SLA Monitoring](./screenshots/05-trading-infra-releases/sla-monitoring.png)

### Step 3 — Broadcast live incident banner to Prop Admin & Trader Portal
- **Where to click:** Sidebar → Command Center → Incidents
- **Deep link:** `/?view=incident-center`
1. Create or open the active incident and escalate/assign ownership.
2. Publish a live status banner (LP Feed Latency, Scheduled Maintenance, or Payout Advisory) — propagates across Prop Admin and Trader Portals via pfaas:demo:global-incidents.

![Incident Control Center](./screenshots/01-command-center/incident-center.png)

### Step 4 — Execute Provider Incident Runbook (when rail/vendor outage)
- **Where to click:** Sidebar → Command Center → Provider Incident Runbook
- **Deep link:** `/?view=provider-incident-runbook`
1. Walk through rapid-response steps for payment/payout provider outages and click Confirm & Log Incident.

![Provider Incident Runbook](./screenshots/01-command-center/provider-incident-runbook.png)

### Step 5 — Publish maintenance window & RCA on Public Status Page
- **Where to click:** Sidebar → Command Center → Public Status Publisher
- **Deep link:** `/?view=public-status-publisher`
1. Update component status states on status.platform.com.
2. Click Publish Window for timezone-aware maintenance notifications, and Publish Customer RCA once mitigated.

![Public Status Page Publisher](./screenshots/01-command-center/public-status-publisher.png)

### Step 6 — Engage Emergency Controls (or Platform Halt alias)
- **Where to click:** Sidebar → Command Center → Emergency Controls → Engage
- **Deep link:** `/?view=emergency-controls`
1. Trigger the relevant control (Platform Halt, Relay Pause, or Tenant Halt) inside Emergency Controls.
2. Complete SensitiveActionDialog: reason (≥8 chars), acknowledgment, type HALT, 2FA OTP, and second-operator approval in Approval Center.

> **Guardrail:** Nuclear tier: requires exact phrase 'HALT', 2FA OTP, and peer sign-off.

![Emergency Controls Kill-Switch Dialog](./screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png)

### Step 7 — Scoped Platform Halt route alias
- **Where to click:** Sidebar → Command Center → Platform Halt
- **Deep link:** `/?view=platform-halt`
1. Use Platform Halt when granting scoped platform.halt.manage permissions separately from broader emergency controls.

![Platform Halt](./screenshots/01-command-center/platform-halt.png)

### Step 8 — Verify clean in-flight drain before resuming
- **Where to click:** Sidebar → Command Center → Kill-Switch Verification
- **Deep link:** `/?view=kill-switch-verification`
1. Click Snapshot In-Flight, run Verify Drain to confirm open payouts settle/drain cleanly, and click Export Drain Report.

![Kill-Switch Verification](./screenshots/01-command-center/kill-switch-verification.png)

**Verification & Troubleshooting:**
- Follow Provider Incident Runbook (?view=provider-incident-runbook) when the root cause is an external LP, KYC, or payout rail outage.

---

<a id="risk-fraud-geofence-kyt-dsar"></a>
## Enforce Cross-Tenant Risk, Fraud Consortium, Geo-Fence, KYT & DSAR Holds

> **Category:** Risk, Compliance & Security · **Est. Time:** 6–10 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.security.manage`, `platform.audit.read`, `platform.config.manage`
> **Guardrails:** 2FA on Halt New Evaluations · Zero raw PII in Fraud Consortium · 7-year AML/tax legal holds override erasure

Monitor systemic symbol concentration, freeze high-risk evaluations with 2FA, share zero-PII salted SHA-256 fraud signals, broadcast emergency symbol halts, enforce country geo-fences, tune KYT thresholds, and fulfill DSAR requests while protecting 7-year AML holds.

**Expected Outcome:** Systemic risk, abusive rings, restricted jurisdictions, sanctioned wallets, and GDPR/CCPA requests are all governed cleanly across the fleet.

### Step 1 — Monitor systemic symbol crowding ahead of news catalysts
- **Where to click:** Sidebar → Fleet Risk & Compliance → Systemic Symbol Radar
- **Deep link:** `/?view=systemic-symbol-radar`
1. Inspect net directional concentration across every prop firm ahead of CPI/NFP catalysts and sub-500ms syndicate detection.
2. Click Export Exposure CSV for risk-committee review.

![Systemic Symbol Radar](./screenshots/03-fleet-risk-compliance/systemic-symbol-radar.png)

### Step 2 — Throttle leverage or halt evaluations in Fleet Risk & Capital
- **Where to click:** Sidebar → Fleet Risk & Compliance → Fleet Risk & Capital
- **Deep link:** `/?view=fleet-risk-exposure`
1. Inspect utilization %, click a firm row to throttle leverage, or click Halt New Evaluations (gated by SensitiveActionDialog + 2FA + reason).

![Fleet Risk & Funded Capital](./screenshots/03-fleet-risk-compliance/fleet-risk-exposure.png)

### Step 3 — Broadcast salted SHA-256 fraud signals (Zero PII)
- **Where to click:** Sidebar → Fleet Risk & Compliance → Fraud Consortium Shield
- **Deep link:** `/?view=fraud-consortium`
1. Use the Live Salted Hash Lookup Tester (try chargeback.ring@proton.me) to verify cryptographic matching.
2. Submit confirmed abusers under Hash & Broadcast — raw identifiers are hashed locally and discarded (0 bytes raw PII stored).
3. Manage Tenant Opt-In Consent Governance toggles on the right.

![Cross-Tenant Fraud Consortium](./screenshots/03-fleet-risk-compliance/fraud-consortium.png)

### Step 4 — Broadcast market holidays & emergency symbol halts
- **Where to click:** Sidebar → Fleet Risk & Compliance → Global Market Calendar
- **Deep link:** `/?view=global-market-calendar`
1. Configure CME/FX/Indices/Crypto holidays, early closes, DST rollovers, news embargo windows, and 1-click symbol halts.
2. Click Publish & Broadcast to sync across Prop Admin and Trader portals.

![Global Market Calendar](./screenshots/03-fleet-risk-compliance/global-market-calendar.png)

### Step 5 — Publish country legality & geo-fence rules
- **Where to click:** Sidebar → Fleet Risk & Compliance → Jurisdiction Geo-Fence
- **Deep link:** `/?view=jurisdiction-matrix`
1. Update legality across CFD, Futures, Equities & Options, and Crypto per jurisdiction and click Publish Policy Version.

![Jurisdiction Geo-Fence Matrix](./screenshots/03-fleet-risk-compliance/jurisdiction-matrix.png)

### Step 6 — Tune Chainalysis / TRM Labs thresholds in Crypto KYT
- **Where to click:** Sidebar → Fleet Risk & Compliance → Crypto KYT Governance
- **Deep link:** `/?view=crypto-kyt-governance`
1. Configure KYT risk score cutoffs, mandatory new-address cooldown windows, and cross-tenant wallet quarantine enforcement.

![Crypto KYT Governance](./screenshots/03-fleet-risk-compliance/crypto-kyt-governance.png)

### Step 7 — Execute DSAR erasure while protecting 7-year AML holds
- **Where to click:** Sidebar → Fleet Risk & Compliance → DSAR & Legal Hold
- **Deep link:** `/?view=dsar-legal-hold`
1. Click Log Request to track GDPR/CCPA erasure across Postgres, S3, Sumsub, and Klaviyo while preserving mandatory 7-year AML/tax holds.

![Cross-Tenant DSAR & Legal Hold Orchestrator](./screenshots/03-fleet-risk-compliance/dsar-legal-hold.png)

**Verification & Troubleshooting:**
- Notice dsar-legal-hold enforces both route-level RBAC and an in-page can() check — switch to Super Admin or Security Officer to run erasure workflows.

---

<a id="holding-groups-blueprints-offboarding"></a>
## Manage Holding Groups, Resellers, Golden Blueprints & Offboarding

> **Category:** Onboarding & Provisioning · **Est. Time:** 5–8 min · **Roles:** Super Admin
> **Permissions:** `platform.tenants.manage`
> **Guardrails:** Two-operator approval for tenant offboarding/purge · Grace period & retention options

Organize multi-brand conglomerates, manage agency reseller tiers, clone golden prop-firm blueprints to prevent config drift, and safely offboard/purge retiring tenants with two-operator sign-off.

**Expected Outcome:** Multi-brand hierarchies stay unified, sister brands launch drift-free, and retiring firms offboard cleanly with audit compliance.

### Step 1 — Group sister brands under a Parent Holding Group
- **Where to click:** Sidebar → Tenants & Channels → Holding Groups
- **Deep link:** `/?view=holding-groups`
1. Click Create Holding Group to register a parent legal entity.
2. Click Assign to Group to link child brands for consolidated invoicing, shared SSO, and volume GMV discounts.
3. Click Export Rollup CSV for consolidated finance reporting.

![Parent Holding Groups](./screenshots/02-tenants-channels/holding-groups.png)

### Step 2 — Manage turnkey Reseller & Agency Partners
- **Where to click:** Sidebar → Tenants & Channels → Reseller Partners
- **Deep link:** `/?view=reseller-partners`
1. Click Create Partner to onboard broker tech resellers or turnkey agencies with wholesale fee/GMV tiers and co-branded /apply links.
2. Click Export Ledger CSV for recurring commission settlements.

![Reseller Partners](./screenshots/02-tenants-channels/reseller-partners.png)

### Step 3 — Clone a Golden Blueprint to eliminate sibling drift
- **Where to click:** Sidebar → Tenants & Channels → Golden Blueprints & Drift
- **Deep link:** `/?view=tenant-blueprints`
1. Select a verified reference prop-firm blueprint (challenges, drawdown rules, KYC, checkout stack, email templates, RBAC).
2. Click Clone & Provision to launch a new sister brand or reconcile drift indicators across linked tenants.

![Golden Blueprint Cloning & Drift Detector](./screenshots/02-tenants-channels/tenant-blueprints.png)

### Step 4 — Track stage transitions in Tenant Lifecycle
- **Where to click:** Sidebar → Tenants & Channels → Lifecycle
- **Deep link:** `/?view=tenant-lifecycle`
1. Inspect the tenant pipeline across Onboarding → Active → Restricted → Suspended → Offboarding → Terminated.
2. Sensitive stage changes require 2FA and Maker-Checker approval.

![Tenant Lifecycle](./screenshots/02-tenants-channels/tenant-lifecycle.png)

### Step 5 — Execute safe tenant offboarding & retention scheduling
- **Where to click:** Sidebar → Tenants & Channels → Tenant Offboarding → Offboard tenant
- **Deep link:** `/?view=tenant-offboarding&tenant=tenant-alpha`
1. Select the retiring tenant and click Offboard tenant to launch the wizard.
2. Choose data retention mode (preserve vs. purge), set gracePeriodDays, enter reason, and complete 2FA.
3. Have a second operator approve the staged request in Approval Center.

> **Guardrail:** Offboarding and purge scheduling require two-operator approval.

![Tenant Offboarding Wizard](./screenshots/09-interactive-flows/flow-offboarding-wizard.png)

**Verification & Troubleshooting:**
- Always export tenant data before choosing 'purge' retention inside the Offboarding Wizard.

---

<a id="rbac-roles-staff-api"></a>
## Configure Platform RBAC Roles, Prop Firm Templates, Staff & API Keys

> **Category:** Governance & Operations · **Est. Time:** 5–8 min · **Roles:** Super Admin
> **Permissions:** `platform.governance.manage`, `platform.developer.manage`
> **Guardrails:** 2FA + Maker-Checker on role create/clone/update/delete, staff, and API key mutations

Create/update internal platform roles with Maker-Checker approvals, push standardized RBAC templates to tenant Prop Admin consoles, manage platform operators, and issue scoped API keys & webhooks.

**Expected Outcome:** Least-privilege access is enforced across internal operators, tenant admin teams, and programmatic API gateways.

### Step 1 — Inspect built-in roles in Platform Roles
- **Where to click:** Sidebar → Platform Config & Ecosystem → Platform Roles
- **Deep link:** `/?view=platform-roles`
1. Review existing super-admin roles and clone templates via 2FA + Maker-Checker (role.clone).

![Platform Roles](./screenshots/06-platform-config-ecosystem/platform-roles.png)

### Step 2 — Create a custom least-privilege role
- **Where to click:** Sidebar → Platform Config & Ecosystem → Create Role
- **Deep link:** `/?view=create-role`
1. Define role name, scope, and initial permissions, then submit via 2FA + Maker-Checker (role.create).

![Create Role](./screenshots/06-platform-config-ecosystem/create-role.png)

### Step 3 — Edit role permissions & delete unused roles
- **Where to click:** Sidebar → Platform Config & Ecosystem → Manage Permissions
- **Deep link:** `/?view=manage-permissions`
1. Adjust exact permission grants inside Manage Permissions (role.update, 2FA + Maker-Checker).

![Manage Permissions](./screenshots/06-platform-config-ecosystem/manage-permissions.png)

### Step 4 — Review & retire roles in Role Management
- **Where to click:** Sidebar → Platform Config & Ecosystem → Role Management
- **Deep link:** `/?view=role-management`
1. Manage roles across super-admin and prop-admin apps; deletion enforces 2FA + Maker-Checker (role.delete).

![Role Management](./screenshots/06-platform-config-ecosystem/role-management.png)

### Step 5 — Publish canonical Prop Firm Role Templates
- **Where to click:** Sidebar → Platform Config & Ecosystem → Prop Firm Role Templates
- **Deep link:** `/?view=platform-prop-firm-roles`
1. Review the 6 canonical tenant role templates (Owner, Risk Officer, Payout Ops, Support Agent, Compliance, Affiliate Manager).
2. Use Tenant Policies & Sub-Admins and Permission Matrix Comparison tabs to sync updates across Prop Admin consoles.

![Prop Firm Role Governance](./screenshots/06-platform-config-ecosystem/platform-prop-firm-roles.png)

### Step 6 — Invite & manage staff in Platform Staff
- **Where to click:** Sidebar → Platform Config & Ecosystem → Platform Staff
- **Deep link:** `/?view=platform-staff`
1. Click Invite Staff, reassign roles, or offboard operators — every mutation enforces 2FA + Maker-Checker.

![Platform Staff](./screenshots/06-platform-config-ecosystem/platform-staff.png)

### Step 7 — Audit access in Operator Directory
- **Where to click:** Sidebar → Platform Config & Ecosystem → Operator Directory
- **Deep link:** `/?view=operator-directory`
1. Review MFA status, last active times, and status across all super-admin console operators (mutations require 2FA + MC).

![Operator Directory](./screenshots/06-platform-config-ecosystem/operator-directory.png)

### Step 8 — Issue & rotate scoped API Keys
- **Where to click:** Sidebar → Platform Config & Ecosystem → API Keys
- **Deep link:** `/?view=api-keys`
1. Issue scoped keys or revoke compromised keys (2FA + Maker-Checker enforced).

![API Keys Console](./screenshots/06-platform-config-ecosystem/api-keys.png)

**Verification & Troubleshooting:**
- Remember that route-level guards in super-admin-module.ts enforce access across all 147 views — verify your new role includes read permissions before assigning staff.

---

<a id="sandboxes-releases-mobile-pitr"></a>
## Manage Tenant Sandboxes, Canary Rings, Mobile Builds & PITR Recovery

> **Category:** Trading Infra & Terminals · **Est. Time:** 6–10 min · **Roles:** Super Admin
> **Permissions:** `platform.infra.manage`
> **Guardrails:** Production PITR requires confirm phrase 'RESTORE' + 2FA + two-operator approval · Rollbacks gated by 2FA + MC

Promote staging configs safely from isolated tenant sandboxes, roll updates through Canary → Early Adopter → GA → LTS cohorts, orchestrate white-label iOS/Android builds, and execute production PITR cutover restores with two-operator sign-off.

**Expected Outcome:** Releases deploy progressively with zero blast-radius surprises, mobile apps stay signed/current, and disaster recovery is tested and auditable.

### Step 1 — Clone & test changes in an isolated Tenant Sandbox
- **Where to click:** Sidebar → Trading Infra & Releases → Tenant Sandboxes
- **Deep link:** `/?view=tenant-sandbox`
1. Click Clone to spin up sandbox.<tenant> with mirrored challenge pricing, risk rules, and email templates.
2. Validate changes before clicking Execute Production Promotion.

![Tenant Sandbox & Staging Promotion](./screenshots/05-trading-infra-releases/tenant-sandbox.png)

### Step 2 — Promote versions through Canary Release Rings
- **Where to click:** Sidebar → Trading Infra & Releases → Release Rings & Pinning
- **Deep link:** `/?view=release-rings`
1. Assign firms to Canary (5%), Early Adopter (20%), GA, or Enterprise LTS Pinned cohorts.
2. Verify automated error-rate gates pass before promoting, or trigger 1-click rollback if regressions spike.

![Release Rings & Canary Pinning](./screenshots/05-trading-infra-releases/release-rings.png)

### Step 3 — Manage white-label iOS & Android app builds
- **Where to click:** Sidebar → Trading Infra & Releases → Mobile App Releases
- **Deep link:** `/?view=mobile-releases`
1. Inspect Apple Team IDs, bundle signing status, and APNs/FCM push certificate health per tenant.
2. Promote passing builds from TestFlight / Play Internal Testing to Store Production.

![White-Label Mobile Releases](./screenshots/05-trading-infra-releases/mobile-releases.png)

### Step 4 — Configure schedules & retention in Backup Policies
- **Where to click:** Sidebar → Trading Infra & Releases → Backup Policies
- **Deep link:** `/?view=backup-policies`
1. Click Create Policy to define snapshot frequency, retention windows, and per-tenant overrides, or run Start Snapshot Now.

![Backup Policies](./screenshots/05-trading-infra-releases/backup-policies.png)

### Step 5 — Execute a production PITR restore in Backups & DR
- **Where to click:** Sidebar → Trading Infra & Releases → Backups & DR
- **Deep link:** `/?view=backups-dr`
1. For production-cutover PITR restores, initiate SensitiveActionDialog, type RESTORE, enter reason + 2FA OTP (123456), and complete second-operator sign-off in Approval Center (handled by deployments-store.ts).

> **Guardrail:** Production PITR restore enforces confirmPhrase='RESTORE', 2FA OTP, and two-operator approval.

![Backups & Disaster Recovery](./screenshots/05-trading-infra-releases/backups-dr.png)

### Step 6 — Monitor versions & rollbacks in Deployments
- **Where to click:** Sidebar → Trading Infra & Releases → Deployments
- **Deep link:** `/?view=deployments`
1. Inspect active platform version, deployment history, and rollback availability.
2. Triggering a rollback routes through SensitiveActionDialog with 2FA and Maker-Checker approval.

> **Guardrail:** Deployment rollbacks require 2FA + two-operator approval.

![Deployments](./screenshots/05-trading-infra-releases/deployments.png)

**Verification & Troubleshooting:**
- Note: tenant-sandbox's 'four-eyes sign-off' checkbox is currently UI-only — route real production cutovers through Approval Center / Backups & DR.

---

<a id="daily-command-center-triage"></a>
## Run Daily Command Center Triage & Cross-Tenant Support

> **Category:** Governance & Operations · **Est. Time:** 5–8 min · **Roles:** Super Admin, Tenant Operator, Support Agent
> **Permissions:** `platform.operations.read`, `platform.queues.read`, `platform.support-assist.read`
> **Guardrails:** Read-only support ticket boundary · Permission-scoped navigation shortcuts

Start every shift with the executive overview, inspect live service availability, clear pending operator tasks, monitor SLA-aging cross-tenant queues, review read-only support escalations, and query the AI Task Copilot.

**Expected Outcome:** High-priority incidents, overdue queues, and escalated tenant tickets are triaged cleanly and routed to the right owner or action console.

### Step 1 — Review executive alerts & fleet KPIs
- **Where to click:** Sidebar → Command Center → Overview
- **Deep link:** `/?view=super-overview`
1. Scan the Priority & Triage, Fleet & Revenue, and Governance & Activity tabs for urgent alerts.
2. Check pending Maker-Checker approvals, open incidents, and live revenue/payout velocity.

![Platform Overview](./screenshots/01-command-center/super-overview.png)

### Step 2 — Confirm alias route parity (Platform Overview)
- **Where to click:** Deep link /?view=platform-overview
- **Deep link:** `/?view=platform-overview`
1. Note that legacy bookmarks pointing to ?view=platform-overview resolve seamlessly to the live super-overview dashboard.

![Platform Overview Alias](./screenshots/08-detail-and-aliases/platform-overview.png)

### Step 3 — Check live availability in Operations Home
- **Where to click:** Sidebar → Command Center → Operations Home
- **Deep link:** `/?view=platform-operations`
1. Review live service availability cards, operational alerts, and cross-tenant backlog indicators.
2. Click any degraded signal to jump directly to System Health, Incidents, or Jobs Dashboard.

![Operations Home](./screenshots/01-command-center/platform-operations.png)

### Step 4 — Process Pending Tasks & Cross-Tenant Queues
- **Where to click:** Sidebar → Command Center → Pending Tasks
- **Deep link:** `/?view=pending-tasks`
1. Work through assigned reviews, click Queue task to log follow-ups, or use Mark all reviewed once triaged.
2. Open each linked console (Approval Center, Incident Center, Jobs Dashboard) directly from the row.

![Pending Tasks](./screenshots/01-command-center/pending-tasks.png)

### Step 5 — Inspect SLA-aging backlogs across all firms
- **Where to click:** Sidebar → Trading Infra & Releases → Cross-Tenant Queues
- **Deep link:** `/?view=cross-tenant-queues`
1. Compare KYC, risk, payout, and support queue depths across every prop firm.
2. Select any tenant row to inspect SLA aging, escalate delays, or click Export CSV for standup reporting.

![Cross-Tenant Queues](./screenshots/05-trading-infra-releases/cross-tenant-queues.png)

### Step 6 — Triage read-only tenant escalations in Support Assist
- **Where to click:** Sidebar → Command Center → Support Assist
- **Deep link:** `/?view=support-assist`
1. Filter cross-tenant tickets by firm, status, or severity; click Refresh for latest updates or Clear filters to reset.
2. Use Tenant View-As when deeper read-only reproduction is needed.

> **Guardrail:** Support Assist never modifies tenant tickets directly — firm replies stay inside Prop Admin.

![Support Assist](./screenshots/01-command-center/support-assist.png)

### Step 7 — Ask the AI Task Copilot for guided lookups
- **Where to click:** Sidebar → Command Center → AI Task Copilot (or Topbar Sparkles / ⌘J)
- **Deep link:** `/?view=ai-copilot`
1. Switch across AI Chat, Fleet metrics, System alerts, and Tenant review tabs.
2. Click any recommended destination link — all 25 platform_admin user stories resolve to live views.

![Platform AI Task Copilot](./screenshots/01-command-center/ai-copilot.png)

**Verification & Troubleshooting:**
- platform-overview is an exact alias for super-overview; both render the same 3-tab executive landing console.
- Support Assist is intentionally read-only — ticket replies and resolutions stay inside each firm's Prop Admin console.

---

<a id="manage-background-jobs"></a>
## Monitor, Run & Retry Background Jobs

> **Category:** Governance & Operations · **Est. Time:** 3–5 min · **Roles:** Super Admin
> **Permissions:** `platform.jobs.read`, `platform.jobs.manage`, `platform.audit.read`
> **Guardrails:** Run Now disabled without platform.jobs.manage · 2FA OTP on pause, retry, resume, and retry-all

Inspect scheduler status, diagnose failed jobs, trigger manual runs safely under platform.jobs.manage RBAC, pause/resume/retry jobs with 2FA verification, and confirm execution inside the audit log.

**Expected Outcome:** Failed background jobs recover cleanly, manual runs execute under least-privilege RBAC, and every intervention is logged.

### Step 1 — Inspect scheduler status & trigger Run Now / Retry
- **Where to click:** Sidebar → Command Center → Jobs
- **Deep link:** `/?view=jobs-dashboard`
1. Review scheduler uptime, failed counts, and last run timestamps across cron/worker jobs.
2. Click Run Now to dispatch an immediate execution (requires platform.jobs.manage).
3. Use Pause, Resume, Retry, or Retry-all on failed queues — each confirms via 2FA OTP.

> **Guardrail:** Run Now checks can('platform.jobs.manage', user); pause/retry/resume/retry-all require 2FA.

![Jobs Dashboard](./screenshots/01-command-center/jobs-dashboard.png)

### Step 2 — Verify downstream queue recovery
- **Where to click:** Sidebar → Trading Infra & Releases → Cross-Tenant Queues
- **Deep link:** `/?view=cross-tenant-queues`
1. Confirm affected KYC, risk, or payout backlogs begin draining after the retried job finishes.

![Cross-Tenant Queues](./screenshots/05-trading-infra-releases/cross-tenant-queues.png)

### Step 3 — Confirm job interventions in Platform Audit Log
- **Where to click:** Sidebar → Trading Infra & Releases → Platform Audit
- **Deep link:** `/?view=platform-audit`
1. Filter audit events for job actions to verify actor, target job ID, and timestamp.

![Platform Audit Log](./screenshots/05-trading-infra-releases/platform-audit.png)

**Verification & Troubleshooting:**
- If the Run Now button is disabled, verify your operator role includes platform.jobs.manage.

---

<a id="tenant-migration-health-benchmarking"></a>
## Oversee Tenant Migrations, Adoption, Health & Benchmarking

> **Category:** Onboarding & Provisioning · **Est. Time:** 5–7 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.tenants.manage`, `platform.tenants.read`
> **Guardrails:** Reconciliation summaries mask trader-level PII · Health flags feed churn workflows

Track legacy prop-firm data migrations without exposing trader PII, identify adoption drop-offs, triage at-risk tenant health scores, and benchmark firms against plan-tier industry bars.

**Expected Outcome:** Migrating firms reconcile accurately, low-adoption modules get targeted enablement, and at-risk tenants are caught before churning.

### Step 1 — Verify migration readiness & reconciliation
- **Where to click:** Sidebar → Tenants & Channels → Migration Oversight
- **Deep link:** `/?view=migration-oversight`
1. Review legacy data import stages (accounts, balances, trades, payout history) per migrating tenant.
2. Inspect reconciliation variance summaries without viewing trader-level private data.

![Migration Oversight](./screenshots/02-tenants-channels/migration-oversight.png)

### Step 2 — Analyze module activation in Adoption Funnel
- **Where to click:** Sidebar → Tenants & Channels → Adoption Funnel
- **Deep link:** `/?view=adoption-funnel`
1. Inspect invited → engaged conversion percentages and enablement velocity per module.
2. Flag drop-off stages for onboarding follow-up.

![Adoption Funnel](./screenshots/02-tenants-channels/adoption-funnel.png)

### Step 3 — Triage at-risk firms in Tenant Health
- **Where to click:** Sidebar → Tenants & Channels → Tenant Health
- **Deep link:** `/?view=tenant-health`
1. Review health distribution across uptime, billing standing, payout SLA, and operational signals.
2. Click any amber/red firm to drill into Tenant Detail before issues escalate.

![Tenant Health](./screenshots/02-tenants-channels/tenant-health.png)

### Step 4 — Benchmark KPIs vs. plan tier & industry
- **Where to click:** Sidebar → Tenants & Channels → Benchmarking
- **Deep link:** `/?view=tenant-benchmarking`
1. Switch between Comparison and Trend tabs to evaluate pass rates, payout ratios, ARPU, and retention cohorts against tier bars.

![Tenant Performance Benchmarking](./screenshots/02-tenants-channels/tenant-benchmarking.png)

**Verification & Troubleshooting:**
- Pair low Tenant Health scores directly with Churn Prevention (?view=churn-prevention) to send retention outreach.

---

<a id="configure-plans-tax-financials-churn"></a>
## Configure SaaS Plans, Currencies/Tax, Financials & Churn Prevention

> **Category:** Billing & Payouts · **Est. Time:** 6–9 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `platform.billing.manage`
> **Guardrails:** Currency-separated transaction totals · Audit trail on retention outreach

Manage pricing tiers and quota proposals, maintain currencies and regional VAT/GST tax rules, review executive P&L and transaction ledgers, and run retention offers for at-risk tenants.

**Expected Outcome:** SaaS pricing, FX rates, tax rules, financial reports, and proactive churn-save interventions stay accurate and auditable.

### Step 1 — Review pricing tiers & log quota proposals
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Plans & Subscriptions
- **Deep link:** `/?view=plans`
1. Inspect Starter, Growth, Scale, and Enterprise tiers, limits, and active tenant counts.
2. Click Log Quota Proposal when proposing custom plan adjustments.

![Plans & Subscriptions](./screenshots/04-treasury-billing-payouts/plans.png)

### Step 2 — Maintain currencies, FX rates & regional tax rules
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Tax & Currency
- **Deep link:** `/?view=tax-currency`
1. Click Add Currency to register billing currencies and USD reference rates.
2. Click Add Tax Rule to define VAT/GST rates and regional exemption policies.

![Tax & Currency](./screenshots/04-treasury-billing-payouts/tax-currency.png)

### Step 3 — Review executive P&L & export Platform Financials
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Financial Overview
- **Deep link:** `/?view=platform-financials`
1. Verify MRR, ARR, plan vs. usage metering breakdown, and invoice statuses across all tenants.
2. Click Export CSV for monthly finance close.

![Platform Financials](./screenshots/04-treasury-billing-payouts/platform-financials.png)

### Step 4 — Audit the cross-tenant ledger in Platform Transactions
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Transactions
- **Deep link:** `/?view=platform-transactions`
1. Inspect currency-separated totals, subscription charges, and linked refund entries.
2. Click Export for accounting reconciliation.

![Platform Transactions](./screenshots/04-treasury-billing-payouts/platform-transactions.png)

### Step 5 — Intervene on at-risk accounts in Churn Prevention
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Churn Prevention
- **Deep link:** `/?view=churn-prevention`
1. Review flagged at-risk accounts and click Apply Retention Offer or Send & Record Audit for outreach.
2. Configure automated intervention rules with Save Rule / Publish Active Rule, and grab reports via Download CSV Report.

![Churn Prevention](./screenshots/04-treasury-billing-payouts/churn-prevention.png)

**Verification & Troubleshooting:**
- Platform Transactions separates totals by native currency so FX assumptions never silently distort reconciliation.

---

<a id="meter-usage-overages-send-billing"></a>
## Meter Tenant Usage, API Overages & Send-Based Billing

> **Category:** Billing & Payouts · **Est. Time:** 5–7 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `platform.infra.manage`, `platform.developer.manage`, `platform.billing.manage`
> **Guardrails:** Rate card updates apply transparently to future invoice lines · Anomaly flags highlight sudden send spikes

Track plan-limit utilization with 90-day forecasts, adjust custom API limits, audit per-channel messaging send billing across email/SMS/push, investigate anomaly flags, and generate overage invoices.

**Expected Outcome:** Usage overages and metered messaging sends flow cleanly into tenant invoice drafts with documented rate cards.

### Step 1 — Track plan limits & generate overage invoices
- **Where to click:** Sidebar → Trading Infra & Releases → Tenant Usage & Overage
- **Deep link:** `/?view=usage-metering`
1. Inspect API calls, storage, events, and active account utilization vs. contracted plan limits.
2. Review 90-day forecasts and click Create & Send Invoice when a firm crosses billable overage thresholds.

![Tenant Usage & Overage](./screenshots/05-trading-infra-releases/usage-metering.png)

### Step 2 — Inspect API patterns & apply custom limits
- **Where to click:** Sidebar → Trading Infra & Releases → Tenant API Usage
- **Deep link:** `/?view=tenant-api-usage`
1. Review per-tenant call volume, rate-limit hit percentages, and anomaly flags.
2. Update a tenant's custom limit override and click Apply.

![Tenant API Usage](./screenshots/05-trading-infra-releases/tenant-api-usage.png)

### Step 3 — Roll up metered messaging sends & export overages
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Send-Based Usage Billing
- **Deep link:** `/?view=send-billing`
1. Walk through all 4 tabs: Per-tenant rollup, Invoice lines, Plan-tier thresholds, and Anomaly flags.
2. Adjust channel unit pricing and click Save Rate Card, then click Export overage CSV for platform billing import.

![Send-Based Usage Billing Rollup](./screenshots/04-treasury-billing-payouts/send-billing.png)

**Verification & Troubleshooting:**
- Use the live search input inside Usage Metering to locate a tenant quickly before clicking Create & Send Invoice.

---

<a id="govern-payout-policies-anomalies-exposure"></a>
## Govern Payout Policies, Profit Splits, Anomalies & Rail Exposure

> **Category:** Billing & Payouts · **Est. Time:** 7–10 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `payout.read`, `payout.*`, `payout.policy`
> **Guardrails:** Native currency totals with zero synthetic FX · Published aggregation methodology

Tune global and per-tenant payout caps, audit profit-split outliers, investigate shared-beneficiary and velocity anomalies, monitor native currency exposure, track stage bottlenecks, rail health, payout statistics, and time-to-first-payout SLAs.

**Expected Outcome:** Payout liability, rail reliability, anomaly patterns, and split policies are fully governed across every prop firm.

### Step 1 — Configure global & per-tenant payout policies
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Policy
- **Deep link:** `/?view=payout-policy`
1. Set SLA windows, daily/monthly caps, velocity checks, and manual-review thresholds.
2. Apply firm-specific overrides and click Save Tenant Policy.

![Payout Policy Console](./screenshots/04-treasury-billing-payouts/payout-policy.png)

### Step 2 — Review Profit-Split Governance outliers
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Profit Split
- **Deep link:** `/?view=payout-profit-split`
1. Inspect split distributions across firms to flag unexpected 95%/100% outliers.
2. Click Export CSV for risk/finance sign-off.

![Profit-Split Governance](./screenshots/04-treasury-billing-payouts/payout-profit-split.png)

### Step 3 — Investigate Payout Anomaly Review Board alerts
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Anomaly Detection
- **Deep link:** `/?view=payout-anomaly`
1. Review flags for shared beneficiaries, velocity spikes, amount outliers, split outliers, and instant withdrawals.
2. Export findings via Export CSV and escalate confirmed fraud to Compliance Holds.

![Payout Anomaly Review Board](./screenshots/04-treasury-billing-payouts/payout-anomaly.png)

### Step 4 — Inspect native currency exposure & stage composition
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Currency Exposure
- **Deep link:** `/?view=payout-currency-exposure`
1. Check aggregate obligations per currency (USD, EUR, USDT, etc.) without synthetic FX conversion.
2. Export the exposure snapshot via Export CSV.

![Payout Currency Exposure](./screenshots/04-treasury-billing-payouts/payout-currency-exposure.png)

### Step 5 — Identify bottlenecks in Payout Stage Composition
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Stage Composition
- **Deep link:** `/?view=payout-stage-composition`
1. Compare intake (trader request), adjudication (firm review), and execution (settlement) volumes to spot stuck stages.

![Payout Stage Composition](./screenshots/04-treasury-billing-payouts/payout-stage-composition.png)

### Step 6 — Check Payout Provider Health rails
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Provider Health
- **Deep link:** `/?view=payout-provider-health`
1. Inspect uptime, payouts in flight, and last failure across bank transfer, crypto, PayPal, Rise, and Skrill rails.

![Payout Provider Health Board](./screenshots/04-treasury-billing-payouts/payout-provider-health.png)

### Step 7 — Verify aggregates in Payout Statistics & Time-to-First-Payout
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Statistics
- **Deep link:** `/?view=payout-statistics`
1. Validate reactive totals computed live from usePayouts() including on-hold, failed, and cancelled rows.

![Payout Statistics](./screenshots/04-treasury-billing-payouts/payout-statistics.png)

### Step 8 — Monitor trader SLA in Time-to-First-Payout
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Time-to-First Payout
- **Deep link:** `/?view=time-to-first-payout`
1. Compare median/P90 days from funding to first approved withdrawal across tenants and click Export CSV.

![Time-to-First-Payout](./screenshots/04-treasury-billing-payouts/time-to-first-payout.png)

**Verification & Troubleshooting:**
- Always check Payout Statistics tie-out notes alongside Payout Operations when reconciling executive withdrawal totals.

---

<a id="manage-vamp-reserves-ap-crypto-treasury"></a>
## Monitor VAMP/ECP Reserves, Tenant Margins, Vendor AP & Crypto Treasury

> **Category:** Billing & Payouts · **Est. Time:** 5–8 min · **Roles:** Super Admin, Billing Admin
> **Permissions:** `platform.billing.manage`
> **Guardrails:** Automated 0.80% card-checkout throttling alert before 0.90% VAMP ceiling · Pass-through COGS variance tracking

Protect card processing limits against Visa VAMP/Mastercard ECP breaches, reconcile hybrid GMV rev-share margins against wholesale vendor AP bills, and track multi-chain MPC hot/cold vault liquidity.

**Expected Outcome:** Payment acquiring risk stays below scheme ceilings, wholesale COGS reconcile against tenant billing, and crypto payout vaults stay funded.

### Step 1 — Monitor chargebacks & 90-day rolling reserves
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Fleet VAMP & Reserves
- **Deep link:** `/?view=fleet-vamp-reserves`
1. Check each tenant's Visa VAMP (0.90% ceiling) and Mastercard ECP ratio.
2. Inspect 0.80% throttling alerts and 90-day rolling security reserves; click Export VAMP CSV for acquirer reporting.

![Fleet VAMP & Reserves](./screenshots/04-treasury-billing-payouts/fleet-vamp-reserves.png)

### Step 2 — Analyze net unit economics in Rev-Share & Tenant Margin
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Rev-Share & Tenant Margin
- **Deep link:** `/?view=rev-share-margin`
1. Compare Base SaaS + GMV rev-share against Sumsub KYC, CME seats, bridge hosting, and AI inference pass-through costs.

![GMV Rev-Share & Tenant Margin](./screenshots/04-treasury-billing-payouts/rev-share-margin.png)

### Step 3 — Reconcile outbound vendor invoices (AP)
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Vendor Payables (AP)
- **Deep link:** `/?view=vendor-payables`
1. Match wholesale bills from Sumsub, MetaQuotes/TradeLocker, Riseworks, Postmark, and AWS against metered tenant billing.
2. Click Export AP Ledger CSV for accounting sign-off.

![Wholesale Vendor Payables (AP)](./screenshots/04-treasury-billing-payouts/vendor-payables.png)

### Step 4 — Check multi-chain MPC vault balances
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Crypto Treasury Monitor
- **Deep link:** `/?view=crypto-treasury-monitor`
1. Review hot/cold stablecoin liquidity across Fireblocks and BitGo on ARB, TRC20, SOL, BASE, and ERC20 before approving large payout batches.

![Crypto Treasury Monitor](./screenshots/04-treasury-billing-payouts/crypto-treasury-monitor.png)

**Verification & Troubleshooting:**
- Note: fleet-vamp-reserves, vendor-payables, and crypto-treasury-monitor currently hold state in memory; rev-share-margin persists to store.

---

<a id="manage-futures-cme-equities-opra"></a>
## Operate Futures Exchange Data, CME Audits, Corporate Actions & OPRA Clearing

> **Category:** Trading Infra & Terminals · **Est. Time:** 5–8 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.infra.manage`, `platform.security.manage`
> **Guardrails:** Monthly CME attestation exports prevent exchange audit penalties · 0DTE liquidation guards monitored

Meter sub-vendor CME seats across Rithmic/Tradovate/CQG/ProjectX, export monthly Non-Pro vs. Pro exchange redistribution audits, broadcast equity splits/dividends, and oversee clearing & OPRA options licensing.

**Expected Outcome:** Futures and equities/options firms remain accurately metered, compliant with exchange licensing, and synced on corporate actions.

### Step 1 — Meter futures sub-vendor seats
- **Where to click:** Sidebar → Trading Infra & Releases → Exchange Data Metering
- **Deep link:** `/?view=exchange-data-metering`
1. Review monthly seat counts and pass-through fees across Rithmic, Tradovate, CQG, and ProjectX for CME Group bundles.
2. Click Export Vendor Ledger for billing tie-out.

![Futures Exchange Data Vendor Metering](./screenshots/05-trading-infra-releases/exchange-data-metering.png)

### Step 2 — Export monthly CME redistribution compliance audits
- **Where to click:** Sidebar → Fleet Risk & Compliance → CME Exchange Audits
- **Deep link:** `/?view=exchange-data-compliance`
1. Audit Non-Professional vs. Professional attestations across CME, CBOT, NYMEX, and COMEX.
2. Click Export Monthly CME CSV ahead of exchange reporting deadlines.

![CME Exchange Redistribution Audits](./screenshots/03-fleet-risk-compliance/exchange-data-compliance.png)

### Step 3 — Publish equity stock splits, dividends & ticker changes
- **Where to click:** Sidebar → Trading Infra & Releases → Corporate Actions Feed
- **Deep link:** `/?view=corporate-actions-feed`
1. Fill event type (split, cash dividend, ticker migration, halt), effective date, and affected symbols.
2. Click Publish Feed Event to propagate automatically to Equities & Options firms and Trader Portals.

![Equities Corporate Actions Feed](./screenshots/05-trading-infra-releases/corporate-actions-feed.png)

### Step 4 — Oversee clearing routing & OPRA options licensing
- **Where to click:** Sidebar → Trading Infra & Releases → Clearing & OPRA Console
- **Deep link:** `/?view=clearing-opra-console`
1. Inspect routing across DAS Trader, Sterling, IBKR, and Alpaca, Polygon/OPRA feed licensing, HTB locate inventory pools, and 0DTE liquidation guards.

![Clearing & OPRA Licensing Console](./screenshots/05-trading-infra-releases/clearing-opra-console.png)

**Verification & Troubleshooting:**
- corporate-actions-feed persists published events to store; exchange-data-metering, exchange-data-compliance, and clearing-opra-console use local UI state.

---

<a id="configure-service-catalog-flags-defaults"></a>
## Manage Service Catalog, Module Kill Switches, Feature Flags & Global Defaults

> **Category:** Integrations & Ecosystem · **Est. Time:** 6–9 min · **Roles:** Super Admin
> **Permissions:** `platform.config.manage`
> **Guardrails:** Module kill switch requires 2FA + reason + exact module ID confirm phrase · Feature-flag kill switches require 2FA

Inspect the module catalog, drill into individual module settings and 2FA-protected kill switches, toggle global feature flags, customize dashboard layouts, manage locked global defaults, and maintain master reference data.

**Expected Outcome:** Global modules, feature flags, widget layouts, platform defaults, and controlled dictionaries are updated safely and consistently.

### Step 1 — Browse modules & adoption in Service Catalog
- **Where to click:** Sidebar → Platform Config & Ecosystem → Service Catalog
- **Deep link:** `/?view=module-catalog`
1. Review every platform module, adoption count, and enabled tier.
2. Click any module card to jump into Module Detail or Module Settings.

![Service Catalog](./screenshots/06-platform-config-ecosystem/module-catalog.png)

### Step 2 — Engage or inspect a module kill switch
- **Where to click:** Service Catalog → click module (/?view=module-detail&module=trading)
- **Deep link:** `/?view=module-detail&module=trading`
1. Inspect tenant adoption, health, and configuration status for the module.
2. To halt the module fleet-wide, trigger the kill switch — SensitiveActionDialog enforces 2FA, required reason, and typing the exact module ID (e.g., trading) when engaging.

> **Guardrail:** Module kill switch requires typing the exact module ID + reason + 2FA OTP.

![Module Detail](./screenshots/08-detail-and-aliases/module-detail.png)

### Step 3 — Edit defaults in Module Settings
- **Where to click:** Sidebar → Platform Config & Ecosystem → Module Settings
- **Deep link:** `/?view=module-settings&module=trading`
1. Adjust configuration flags and override rules for the selected module.
2. Click Save Changes (or Reset to Defaults to revert).

![Module Settings](./screenshots/06-platform-config-ecosystem/module-settings.png)

### Step 4 — Toggle Feature Flags & kill switches
- **Where to click:** Sidebar → Platform Config & Ecosystem → Feature Flags
- **Deep link:** `/?view=feature-flags`
1. Toggle global or environment-scoped feature rollouts.
2. Any flag marked as a kill switch prompts TwoFactorDialog/SensitiveActionDialog and logs to audit.

> **Guardrail:** Kill switches require 2FA confirmation; every change persists and is audited.

![Feature Flags](./screenshots/06-platform-config-ecosystem/feature-flags.png)

### Step 5 — Configure widget layouts in Dashboard Manager
- **Where to click:** Sidebar → Platform Config & Ecosystem → Dashboard Manager
- **Deep link:** `/?view=dashboard-manager`
1. Select target tenant and role, arrange default widgets, and click Save Layout (or Reset to defaults).

![Dashboard Manager](./screenshots/06-platform-config-ecosystem/dashboard-manager.png)

### Step 6 — Update locked Global Defaults
- **Where to click:** Sidebar → Platform Config & Ecosystem → Global Defaults
- **Deep link:** `/?view=global-defaults`
1. Edit baseline locale, currency, trading-hour, and challenge defaults; mark critical items Locked to prevent tenant overrides.
2. Use Discard changes or Factory defaults to reset cleanly.

![Global Defaults](./screenshots/06-platform-config-ecosystem/global-defaults.png)

### Step 7 — Maintain Master Reference Data dictionaries
- **Where to click:** Sidebar → Platform Config & Ecosystem → Reference Data
- **Deep link:** `/?view=reference-data`
1. Inspect currencies, countries, platforms, rule types, account types, and status definitions.
2. Click Add Entry to add standardized dictionary entries consumed across all apps.

![Master Reference Data](./screenshots/06-platform-config-ecosystem/reference-data.png)

**Verification & Troubleshooting:**
- Remember module-detail and module-settings take ?module=<id> (e.g., ?module=trading).
- Locking a Global Default prevents tenants from overriding it locally.

---

<a id="configure-challenge-templates-risk-engine"></a>
## Configure Challenge Program Templates, Risk Engine, Tenant Limits & Abuse Triage

> **Category:** Risk, Compliance & Security · **Est. Time:** 5–8 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.modules.manage`, `platform.config.manage`, `platform.security.manage`
> **Guardrails:** Tenant Risk Limits protected by 2FA · Drift checks compare challenges against platform defaults

Clone vetted challenge templates into onboarding tenants, tune real-time evaluation/drawdown thresholds, enforce 2FA-protected tenant capital limits, and triage cross-tenant abuse signals.

**Expected Outcome:** Standardized challenge rules, global drawdown parameters, firm capital ceilings, and abuse investigations stay aligned.

### Step 1 — Curate & clone canonical Challenge Programs
- **Where to click:** Sidebar → Platform Config & Ecosystem → Challenge Programs
- **Deep link:** `/?view=challenge-programs`
1. Inspect 1-Step, 2-Step, and Instant Funding phase rules and drift flags against platform risk defaults.
2. Click Clone & Publish to push vetted templates directly into onboarding tenants.

![Challenge Programs & Template Library](./screenshots/06-platform-config-ecosystem/challenge-programs.png)

### Step 2 — Tune evaluation & breach thresholds in Risk Engine
- **Where to click:** Sidebar → Platform Config & Ecosystem → Risk Engine
- **Deep link:** `/?view=risk-engine`
1. Adjust per-tenant or global drawdown rules, daily loss limits, and real-time evaluation rules.
2. Click Apply / Apply Thresholds (or Discard to cancel unsaved changes).

![Risk & Evaluation Engine](./screenshots/06-platform-config-ecosystem/risk-engine.png)

### Step 3 — Enforce firm capital limits in Tenant Risk & Limits
- **Where to click:** Sidebar → Tenants & Channels → Tenant Risk & Limits
- **Deep link:** `/?view=tenant-risk`
1. Set funded capital exposure ceilings, max leverage, and auto-liquidation parameters for the selected firm.
2. Click Save Risk Limits and complete 2FA verification.

> **Guardrail:** Saving tenant risk limit changes triggers 2FA verification.

![Tenant Risk & Capital Limits](./screenshots/02-tenants-channels/tenant-risk.png)

### Step 4 — Triage & escalate Cross-Tenant Abuse Signals
- **Where to click:** Sidebar → Fleet Risk & Compliance → Abuse Signals
- **Deep link:** `/?view=abuse-signals`
1. Review flagged copy-trading rings, latency arbitrage, and IP/device clusters (including active holds like AB-131 on tenant-gamma).
2. Record investigation findings and click Save Triage Decision.

![Cross-Tenant Abuse Signals](./screenshots/03-fleet-risk-compliance/abuse-signals.png)

**Verification & Troubleshooting:**
- Check drift badges inside Challenge Programs before cloning templates into production tenants.

---

<a id="govern-certificates-verification-revocation"></a>
## Govern Trader Certificates, Public Verification & Fraud Revocations

> **Category:** Governance & Operations · **Est. Time:** 4–6 min · **Roles:** Super Admin
> **Permissions:** `platform.config.manage`
> **Guardrails:** Cryptographic verification code lookup · Revoked codes show invalid immediately

Manage global white-label certificate templates, mint or export cross-tenant issued certificates, verify live verification codes, revoke fraudulent credentials, and configure trust & compliance issuance policies.

**Expected Outcome:** Only verified trader achievements carry active public certificate seals, and revoked credentials are immediately invalidated.

### Step 1 — Manage Global Templates & Cross-Tenant Registry
- **Where to click:** Sidebar → Platform Config & Ecosystem → Certificate Governance
- **Deep link:** `/?view=platform-certificates`
1. On Global Templates (4), preview themes, edit/clone templates, or toggle published status.
2. Switch to Cross-Tenant Registry (6) to filter by live tenants, click Mint & Issue Certificate, or export records via Export CSV.

![Certificate Governance](./screenshots/06-platform-config-ecosystem/platform-certificates.png)

### Step 2 — Verify codes, revoke fraudulent credentials & save policy
- **Where to click:** Certificate Governance → Verification Lookup & Trust & Compliance Policy tabs
- **Deep link:** `/?view=platform-certificates`
1. Open Verification Lookup and test CERT-7A9C-4F12 (valid) or CERT-5C2D-19A7 (revoked).
2. Click Revoke Credential for compromised or disputed trader awards.
3. Open Trust & Compliance Policy to adjust issuance rules and click Save Policy.

**Verification & Troubleshooting:**
- Test verification lookup using seeded codes: CERT-7A9C-4F12 (valid) and CERT-5C2D-19A7 (revoked).
- Tenant filter options populate dynamically from live useTenants() store data.

---

<a id="run-announcements-notifications-marketing-ediscovery"></a>
## Run Announcements, Messaging Templates, Marketing Quotas & e-Discovery

> **Category:** Integrations & Ecosystem · **Est. Time:** 7–10 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.config.manage`, `platform.marketing.manage`, `platform.archive.read`
> **Guardrails:** Every e-Discovery search is audit-logged · Marketing send suspensions protect shared IP reputation

Publish platform announcements, manage operator inbox alerts and multi-channel templates, audit SEO/content pages, approve tenant marketing channels & send quotas, curate shared templates, and run sealed e-Discovery archive searches.

**Expected Outcome:** Cross-tenant messaging stays deliverable, compliant with global suppression lists, and searchable for legal discovery.

### Step 1 — Publish platform-wide or tenant Announcements
- **Where to click:** Sidebar → Platform Config & Ecosystem → Announcements
- **Deep link:** `/?view=announcements`
1. Create release notes or maintenance advisories progressing through Draft → Scheduled → Visible → Expired.
2. Click Publish to push live to target tenant admins.

![Announcements](./screenshots/06-platform-config-ecosystem/announcements.png)

### Step 2 — Clear operator Notifications & edit Notification Templates
- **Where to click:** Sidebar → Platform Config & Ecosystem → Notifications
- **Deep link:** `/?view=notifications`
1. Triage platform events needing operator attention and click Mark all read once reviewed.
2. Use the topbar bell drawer for quick access from any screen.

![Notifications](./screenshots/06-platform-config-ecosystem/notifications.png)

### Step 3 — Create & test multi-channel Notification Templates
- **Where to click:** Sidebar → Platform Config & Ecosystem → Notification Templates
- **Deep link:** `/?view=notification-templates`
1. Click Create template (or Duplicate an existing one) to edit email/SMS/push copy with variable injection.
2. Click Test Send to validate rendering and Save to publish.

![Notification Templates](./screenshots/06-platform-config-ecosystem/notification-templates.png)

### Step 4 — Manage educational & legal pages in Content Management
- **Where to click:** Sidebar → Analytics, Content & Docs → Content Management
- **Deep link:** `/?view=content-management`
1. Click New Content / Create Draft for blogs, FAQs, landing pages, and legal docs.
2. Run SEO Audit and click Save Changes when ready.

![Content Management](./screenshots/07-analytics-content-docs/content-management.png)

### Step 5 — Monitor Tenant Marketing Usage & suspend abusive senders
- **Where to click:** Sidebar → Analytics, Content & Docs → Tenant Marketing Usage
- **Deep link:** `/?view=marketing`
1. Review send quota consumption, provider cost, and anomaly flags per tenant.
2. Click Submit for approval for quota increases or Suspend marketing sends to protect shared deliverability.

![Tenant Marketing Usage](./screenshots/07-analytics-content-docs/marketing.png)

### Step 6 — Configure Channel Entitlements & Shared Template Library
- **Where to click:** Sidebar → Analytics, Content & Docs → Tenant Channel Entitlements
- **Deep link:** `/?view=tenant-channel-entitlements`
1. Enable or cap email, SMS, WhatsApp, and push channels per firm with cost ceilings.

![Tenant Channel Entitlements](./screenshots/07-analytics-content-docs/tenant-channel-entitlements.png)

### Step 7 — Curate versioned Shared Templates
- **Where to click:** Sidebar → Analytics, Content & Docs → Template Library
- **Deep link:** `/?view=template-library-admin`
1. Switch locale tabs, publish new template versions, track adoption, or click Deprecate template on legacy copy.

![Shared Templates](./screenshots/07-analytics-content-docs/template-library-admin.png)

### Step 8 — Inspect Global Consent Ledger & e-Discovery Archive
- **Where to click:** Sidebar → Fleet Risk & Compliance → Global Consent & Suppression
- **Deep link:** `/?view=global-consent-ledger`
1. Verify global opt-outs, bounces, and regulator suppression receipts per contributing tenant.

![Global Consent & Suppression Ledger](./screenshots/03-fleet-risk-compliance/global-consent-ledger.png)

### Step 9 — Search & export sealed cases in Cross-Tenant Archive
- **Where to click:** Sidebar → Fleet Risk & Compliance → Cross-Tenant Archive (eDiscovery)
- **Deep link:** `/?view=cross-tenant-archive`
1. Search outbound marketing traffic across tenants and export deterministic sealed case bundles.

> **Guardrail:** Every search and open inside Cross-Tenant Archive is audit-logged.

![Cross-Tenant Message Archive](./screenshots/03-fleet-risk-compliance/cross-tenant-archive.png)

**Verification & Troubleshooting:**
- Use Global Consent & Suppression Ledger whenever a regulator or end-user asks why a message was blocked.

---

<a id="govern-marketplace-webhooks-api-gateway"></a>
## Review Marketplace Apps, Webhooks, Rate Limits & Marketing API Gateway

> **Category:** Integrations & Ecosystem · **Est. Time:** 5–8 min · **Roles:** Super Admin
> **Permissions:** `platform.config.manage`, `platform.developer.manage`, `platform.infra.manage`
> **Guardrails:** Manifest diff & security questionnaire before rollout · Versioned Marketing API scopes

Vet third-party ecosystem app submissions, register outbound webhook endpoints, tune API rate-limit tiers, inspect API performance analytics, and manage Marketing API Gateway keys & breaking changes.

**Expected Outcome:** External integrations, outbound webhooks, and programmatic developer consumers operate securely inside enforced rate tiers.

### Step 1 — Review submissions in Marketplace App Review
- **Where to click:** Sidebar → Platform Config & Ecosystem → Marketplace App Review
- **Deep link:** `/?view=marketplace-review`
1. Inspect manifest diffs, sandbox test checklists, and security questionnaires.
2. Configure staged rollout percentages or revoke compromised apps, and review the Activity tab.

![Marketplace App Review Pipeline](./screenshots/06-platform-config-ecosystem/marketplace-review.png)

### Step 2 — Register & monitor outbound Webhooks
- **Where to click:** Sidebar → Platform Config & Ecosystem → Webhooks
- **Deep link:** `/?view=webhooks`
1. Click Create endpoint, subscribe to event topics, store signing secrets, and click Save Changes.
2. Monitor delivery status codes and replay failures directly from the registry.

![Webhooks](./screenshots/06-platform-config-ecosystem/webhooks.png)

### Step 3 — Tune API Rate Limits & inspect API Analytics
- **Where to click:** Sidebar → Platform Config & Ecosystem → Rate Limits
- **Deep link:** `/?view=rate-limits`
1. Click Create Tier to add custom burst/sustained quotas or edit existing tiers and click Apply Policy.

![API Rate Limits](./screenshots/06-platform-config-ecosystem/rate-limits.png)

### Step 4 — Analyze latency & errors in API Analytics
- **Where to click:** Sidebar → Platform Config & Ecosystem → API Analytics
- **Deep link:** `/?view=api-analytics`
1. Inspect throughput, P95/P99 latency, and error spikes; click Refresh or Export.

![API Analytics](./screenshots/06-platform-config-ecosystem/api-analytics.png)

### Step 5 — Operate Marketing API Gateway Console
- **Where to click:** Sidebar → Platform Config & Ecosystem → Marketing API Console
- **Deep link:** `/?view=marketing-api-console`
1. Use Keys & usage to click Issue Key, test requests in Playground (Run request), inspect Runs & breaches, and track Breaking changes.

![Marketing API Gateway Console](./screenshots/06-platform-config-ecosystem/marketing-api-console.png)

**Verification & Troubleshooting:**
- Use the Marketing API Console Playground tab to test versioned scopes live before distributing keys.

---

<a id="manage-security-sessions-profile-residency"></a>
## Manage Security Posture, Active Sessions, Operator Profile & Data Residency

> **Category:** Risk, Compliance & Security · **Est. Time:** 5–7 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.security.manage`, `platform.audit.read`
> **Guardrails:** 2FA required to revoke tenant or personal sessions · Regional residency mapping verified

Review edge anomaly containment and MFA compliance, revoke suspicious tenant or personal sessions with 2FA, manage operator profile credentials, verify tenant data-residency pins, and schedule SOC2/GDPR compliance reports.

**Expected Outcome:** Compromised devices are evicted immediately, MFA posture stays green, and scheduled compliance packets ship automatically.

### Step 1 — Review platform Security Overview
- **Where to click:** Sidebar → Fleet Risk & Compliance → Security Overview
- **Deep link:** `/?view=security-overview`
1. Inspect edge anomaly containment, credential rotation cadence, MFA compliance %, and TLS certificate health.

![Security Overview](./screenshots/03-fleet-risk-compliance/security-overview.png)

### Step 2 — Force-revoke suspicious Tenant Sessions
- **Where to click:** Sidebar → Fleet Risk & Compliance → Tenant Sessions
- **Deep link:** `/?view=tenant-sessions`
1. Filter active firm user sessions by location or staleness and revoke flagged sessions (requires 2FA OTP).

> **Guardrail:** Force-revoking tenant sessions triggers mandatory 2FA verification.

![Tenant Sessions](./screenshots/03-fleet-risk-compliance/tenant-sessions.png)

### Step 3 — Manage your own devices in My Sessions & My Profile
- **Where to click:** Sidebar → Fleet Risk & Compliance → My Sessions
- **Deep link:** `/?view=my-sessions`
1. Sign out unrecognized console devices (requires 2FA confirmation).

![My Sessions](./screenshots/03-fleet-risk-compliance/my-sessions.png)

### Step 4 — Update operator identity & password in My Profile
- **Where to click:** Sidebar → Fleet Risk & Compliance → My Profile
- **Deep link:** `/?view=profile`
1. Update avatar, display preferences, or password using Save Changes / Update Password.

![My Profile](./screenshots/03-fleet-risk-compliance/profile.png)

### Step 5 — Verify regional Data Residency pins
- **Where to click:** Sidebar → Fleet Risk & Compliance → Data Residency
- **Deep link:** `/?view=residency-report`
1. Audit every tenant's storage region (us-east-1, eu-west-1, ap-southeast-1) against regulatory mandates.

![Data Residency](./screenshots/03-fleet-risk-compliance/residency-report.png)

### Step 6 — Generate & schedule SOC2 / GDPR Compliance Reports
- **Where to click:** Sidebar → Fleet Risk & Compliance → Compliance Reports
- **Deep link:** `/?view=compliance-reports`
1. Click Generate for ad-hoc SOC2/GDPR packets or Create Schedule for automated recurring compliance deliveries.

![Compliance Reports](./screenshots/03-fleet-risk-compliance/compliance-reports.png)

**Verification & Troubleshooting:**
- profile and my-sessions are intentionally open to every authenticated operator regardless of role.

---

<a id="run-analytics-reports-ai-governance-docs"></a>
## Run Platform Analytics, Scheduled Reports, AI Governance & Operator Onboarding Docs

> **Category:** Governance & Operations · **Est. Time:** 5–8 min · **Roles:** Super Admin, Audit Reviewer
> **Permissions:** `platform.operations.read`, `platform.audit.read`
> **Guardrails:** Cryptographic chain check on Model Audit Log · Docs & changelogs open to all operators

Review cross-tenant analytics and export reports, automate recurring deliveries, cap AI model token quotas, verify cryptographic AI model audit chains, and onboard new operators using built-in docs & changelogs.

**Expected Outcome:** Leadership reports deliver automatically, AI inference costs stay bounded and verifiable, and new operators onboard smoothly.

### Step 1 — Inspect fleet growth in Platform Analytics
- **Where to click:** Sidebar → Analytics, Content & Docs → Platform Analytics
- **Deep link:** `/?view=platform-analytics`
1. Analyze cross-tenant evaluation counts, conversion funnels, and revenue charts.
2. Legacy bookmarks to ?view=export-platform-report open the same analytics view.

![Platform Analytics](./screenshots/07-analytics-content-docs/platform-analytics.png)

### Step 2 — Export via alias & configure Scheduled Reports
- **Where to click:** Deep link /?view=export-platform-report
- **Deep link:** `/?view=export-platform-report`
1. Verify exported executive metrics match Platform Analytics before scheduling recurring distribution.

![Export Platform Report Alias](./screenshots/08-detail-and-aliases/export-platform-report.png)

### Step 3 — Automate delivery in Scheduled Reports
- **Where to click:** Sidebar → Analytics, Content & Docs → Scheduled Reports
- **Deep link:** `/?view=scheduled-reports`
1. Click New Schedule to configure cadence, recipients, and format for recurring analytics/finance digests.

![Scheduled Reports](./screenshots/07-analytics-content-docs/scheduled-reports.png)

### Step 4 — Cap inference spend in AI Usage Quota
- **Where to click:** Sidebar → Analytics, Content & Docs → AI Usage Quota
- **Deep link:** `/?view=ai-usage-quota`
1. Track monthly token usage and spend across models/tenants; click Save Override or Reset All Counters as needed.

![AI Usage Quota](./screenshots/07-analytics-content-docs/ai-usage-quota.png)

### Step 5 — Verify cryptographic proofs in Model Audit Log
- **Where to click:** Sidebar → Analytics, Content & Docs → AI Model Audit Log
- **Deep link:** `/?view=model-audit-log`
1. Click Verify Chain to validate proof hashes across AI deployment/inference logs and Download JSON for audits.

![Model Audit Log](./screenshots/07-analytics-content-docs/model-audit-log.png)

### Step 6 — Onboard new operators via Getting Started & Knowledge Base
- **Where to click:** Sidebar → Analytics, Content & Docs → Getting Started
- **Deep link:** `/?view=getting-started`
1. Complete the 5-step role checklist using Resume Checklist (or Restart to practice).

![Getting Started](./screenshots/07-analytics-content-docs/getting-started.png)

### Step 7 — Author internal SOPs in Knowledge Base
- **Where to click:** Sidebar → Analytics, Content & Docs → Knowledge Base
- **Deep link:** `/?view=knowledge-base`
1. Search existing articles (KB-001–KB-008) or click New Article → Create draft to publish markdown SOPs.

![Knowledge Base](./screenshots/07-analytics-content-docs/knowledge-base.png)

### Step 8 — Review Platform Architecture & Changelog / What's New
- **Where to click:** Sidebar → Analytics, Content & Docs → Platform Architecture
- **Deep link:** `/?view=platform-architecture`
1. Reference multi-tenant isolation, RBAC enclaves, trading bridges, and event-bus topology diagrams.

![Platform Architecture](./screenshots/07-analytics-content-docs/platform-architecture.png)

### Step 9 — Track release notes in What's New (Changelog)
- **Where to click:** Sidebar → Analytics, Content & Docs → What's New
- **Deep link:** `/?view=changelog`
1. Publish release notes via Create draft or review historical platform governance updates.

![What's New](./screenshots/07-analytics-content-docs/changelog.png)

### Step 10 — Confirm What's New alias route
- **Where to click:** Deep link /?view=whats-new
- **Deep link:** `/?view=whats-new`
1. Legacy links to ?view=whats-new resolve directly to the live changelog.

![What's New Alias](./screenshots/08-detail-and-aliases/whats-new.png)

**Verification & Troubleshooting:**
- export-platform-report is an alias for platform-analytics, and whats-new is an alias for changelog.

---

<a id="auth-2fa-session-expiry-locked"></a>
## Sign In, Complete Mandatory 2FA OTP, Recover Password, Handle Session Expiry & Locked Accounts

> **Category:** Shell, Auth & Productivity · **Est. Time:** 3–5 min · **Roles:** All Platform Operators
> **Permissions:** `Public / Auth Gate (no console permission required)`
> **Guardrails:** Mandatory 6-digit 2FA OTP (CON-01) · 000000 intentionally rejected · Deep-link preservation via /login?next=…

Walk through the complete Platform Console authentication lifecycle: credentials sign-in, password reset dialog, mandatory 6-digit 2FA OTP verification (valid vs. rejected test code), 5-minute session expiry recovery via /login?next=…, and the public /account-locked restricted operator screen.

**Expected Outcome:** Operators authenticate cleanly with MFA, recover expired sessions without losing their place, and understand how restricted accounts appeal lockouts.

### Step 1 — Sign in with credentials & test Forgot Password
- **Where to click:** Unauthenticated root / → ConsoleLogin
- **Deep link:** `/?view=super-overview`
1. Enter a demo operator email (e.g., alex@pfaas.io or dana.w@pfaas.io) and password demo-password, then click Continue.
2. Optionally click Forgot password? to inspect the password-recovery dialog before continuing.

![Console Login Credentials](./screenshots/00-auth/login-credentials.png)

### Step 2 — Verify password reset flow
- **Where to click:** ConsoleLogin → Forgot password? (or My Profile → Update Password when signed in)
- **Deep link:** `/?view=profile`
1. Inside the Forgot password? dialog, enter your operator email to trigger the mock reset flow.
2. Once authenticated, password rotation is also available inside My Profile.

![Forgot Password Dialog](./screenshots/00-auth/login-forgot-password.png)

### Step 3 — Complete mandatory 6-digit 2FA OTP step-up
- **Where to click:** ConsoleLogin Step 2 → InputOTP → Verify & enter console
- **Deep link:** `/?view=super-overview`
1. Click Fill Demo OTP (123456) or type 123456 manually; enter 000000 to verify invalid-code rejection.
2. Click Verify & enter console to establish sessionStorage['pfaas:session'] = '1'.

> **Guardrail:** Entering 000000 intentionally fails OTP validation so testers can verify error handling.

![Login 2FA OTP Verification](./screenshots/00-auth/login-2fa-otp.png)

### Step 4 — Handle Session Expiry Banner & sign-out preservation
- **Where to click:** Global SessionExpiryBanner (5 min warning) → Sign out (/login?next=…)
- **Deep link:** `/?view=my-sessions`
1. Five minutes before expiry, SessionExpiryBanner appears fixed at the top with a live countdown.
2. Clicking Sign out routes through /login?next=<current-url> (same-app path validation) so re-login returns you to the exact view.
3. Use My Sessions to inspect and 2FA-revoke any active console devices.

![My Sessions](./screenshots/03-fleet-risk-compliance/my-sessions.png)

### Step 5 — Understand Locked / Restricted Operator recovery (/account-locked)
- **Where to click:** Sign in as locked@pfaas.io or visit /account-locked directly
- **Deep link:** `/?view=security-overview`
1. Review the restriction reasons, 24-hour lockout duration, and 4-step regain-access checklist (identity check, password reset, session review, Platform Security).
2. Use Contact security (mailto pre-filled with CASE-2026-1142) to appeal or click Back to sign-in.

![Account Restricted / Locked Page](./screenshots/00-auth/account-locked.png)

**Verification & Troubleshooting:**
- Demo password for all operator accounts is demo-password; valid demo OTP is 123456 (000000 tests invalid-OTP error handling).
- Direct visits to /account-locked bypass both ConsoleLogin and AuthenticatedAppShell cleanly.
- Signing in with locked@pfaas.io lands directly on AccountLockedPage (CASE-2026-1142).

---

<a id="shell-navigation-shortcuts-locale-demo"></a>
## Master Global Shell Navigation, Shortcuts, Locale/RTL, Dark Mode & Demo Reset

> **Category:** Shell, Auth & Productivity · **Est. Time:** 4–6 min · **Roles:** All Platform Operators
> **Permissions:** `Open (authenticated shell controls)`
> **Guardrails:** RBAC filters sidebar items & redirects unauthorized views on role switch · Reset clears pfaas:* localStorage cleanly

Navigate all 147 views faster using the 6-pillar Essential/All sidebar, Command Menu (⌘K), Global Search (/), keyboard chords (G D/S/T/A/P/R, B, ?), Notification Drawer, AI Copilot Drawer (⌘J), Role Switcher, 3-Surface Scenario Launcher, EN/AR RTL locale, Dark Mode, and 1-Click Reset Mock Data.

**Expected Outcome:** Operators can jump to any screen, inspect alerts, test secondary roles or RTL layouts, and reset demo state in seconds.

### Step 1 — Use the 6-pillar sidebar (Essential vs. All), filter & collapse (B)
- **Where to click:** Left Sidebar → Filter menu… / Essential / All toggle / B key
- **Deep link:** `/?view=super-overview`
1. Toggle Essential for role-scoped daily views or All (141) to browse every platform item across the 6 collapsed pillars.
2. Type inside Filter menu… for instant nav matching, or press B on desktop to collapse/expand the sidebar rail.

![Platform Overview & Sidebar Shell](./screenshots/00-shell/super-overview-full.png)

### Step 2 — Jump anywhere with Command Menu (⌘K) & keyboard chords
- **Where to click:** Press ⌘K (or Ctrl+K) · Press ? for shortcut help
- **Deep link:** `/?view=super-overview`
1. Open Command Menu (⌘K) to search all views (including hidden detail pages), switch tenants, switch personas, launch demo scenarios, or toggle dark mode.
2. Use quick chords: G D (overview), G S (global defaults), G T (tenants), G A (analytics), G P (financials), G R (abuse signals), and ? (shortcuts help).

![Command Menu (⌘K)](./screenshots/00-shell/command-menu.png)

### Step 3 — Find tenants, payouts & views with Global Search (/)
- **Where to click:** Press / or click Topbar Search…
- **Deep link:** `/?view=super-overview`
1. Search across entities, views, and documentation items from anywhere in the console and press Esc to close.

![Global Search Dialog](./screenshots/00-shell/global-search.png)

### Step 4 — Triage alerts via Notification Inbox, Page Guide & AI Copilot (⌘J)
- **Where to click:** Topbar → Bell icon · BookOpen icon · Sparkles icon (⌘J)
- **Deep link:** `/?view=notifications`
1. Click the Bell icon to open the slide-over Notification Inbox Drawer with unread counts and quick navigation.
2. Click the BookOpen icon on any screen to open the contextual Page User Guide showing that view's screenshot, RBAC, and matching flows.
3. Click Sparkles (or press ⌘J) to open the AI Task Copilot side drawer without leaving your current page.

![Topbar Notification Inbox Drawer](./screenshots/00-shell/topbar-notification-drawer.png)

### Step 5 — Switch Roles, Launch 3-Surface Scenarios & Reset Mock Data
- **Where to click:** Topbar → Role Perspective Menu & User Menu
- **Deep link:** `/?view=super-overview`
1. Open the Role Perspective dropdown to switch across all 7 platform personas, open the Role & Access Guide Sheet, or launch 3-Surface Demo Scenarios across Platform Admin, Prop Admin, and Trader Portal.
2. Use the Locale/Currency menu (e.g., EN/AR RTL + USD/EUR/GBP) to verify directionality and formatting.
3. From Command Menu (⌘K) or Topbar Reset control, run 1-Click Reset Mock Data to restore seeded fixtures cleanly.

![Role Perspective & 3-Surface Scenario Menu](./screenshots/00-shell/demo-persona-scenario-menu.png)

### Step 6 — Toggle Dark Mode / Light Mode
- **Where to click:** Topbar → User Menu → Switch to Dark Mode / Switch to Light Mode
- **Deep link:** `/?view=super-overview`
1. Toggle theme polarity instantaneously across all charts, tables, drawers, and modals.

![Dark Mode Preview](./screenshots/00-shell/dark-mode-preview.png)

**Verification & Troubleshooting:**
- Keyboard shortcuts are ignored while focused inside inputs, textareas, or open dialogs.
- If switching to a lower-privilege persona (e.g., Audit Reviewer) while on a restricted page, the console auto-redirects to super-overview.

---

<a id="single-tenant-12-tab-admin"></a>
## Deep-Dive Single-Tenant Administration (All 12 Tabs & Discount Override)

> **Category:** Onboarding & Provisioning · **Est. Time:** 5–8 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.tenants.read`, `platform.tenants.manage`
> **Guardrails:** Suspend & terminate enforce twoOperator Maker-Checker · Commercial discount change (tenant.discount.change) requires 2FA + MC

Operate every control inside a single tenant's 12-tab console (tenant-detail): inspect health/analytics/activity/incidents, configure modules/checkout/Web Terminal, review users/risk/payouts, and execute 2FA + Maker-Checker discount overrides.

**Expected Outcome:** Operators can administer every facet of an individual prop firm from one unified 12-tab screen with full dual-control safety.

### Step 1 — Inspect Overview, Analytics, Activity & Incidents tabs
- **Where to click:** Tenants → click Alpha Capital → Overview / Analytics / Activity / Incidents
- **Deep link:** `/?view=tenant-detail&id=tenant-alpha`
1. Review tenant status badge, region pin, owner contact, and SLA metrics on Overview.
2. Inspect growth curves on Analytics, audit trail events on Activity, and open outages on Incidents.

![Tenant Detail 12-Tab Console](./screenshots/08-detail-and-aliases/tenant-detail.png)

### Step 2 — Manage Modules, Configuration, Checkout Methods & Web Terminal
- **Where to click:** Tenant Detail → Modules / Configuration / Checkout Methods / Web Terminal
- **Deep link:** `/?view=tenant-detail&id=tenant-alpha&tab=modules`
1. Review active module toggles and rollout state in Modules and firm overrides in Configuration.
2. Open Checkout Methods (?tab=checkout-methods) to inspect enabled payment rails and Web Terminal to review terminal provisioning status.

### Step 3 — Review Users, Risk & Payouts tabs (+ 2FA Login-As)
- **Where to click:** Tenant Detail → Users / Risk / Payouts
- **Deep link:** `/?view=tenant-detail&id=tenant-alpha&tab=risk`
1. Inspect tenant admin seats in Users (launch 2FA-verified Login-As / View-As when troubleshooting).
2. Review exposure and breach counts in Risk and pending disbursement liability in Payouts.

### Step 4 — Apply Commercial Discount Override (tenant.discount.change) or Lifecycle Action
- **Where to click:** Tenant Detail → Billing → Discount Override / Header Actions (Suspend / Terminate)
- **Deep link:** `/?view=tenant-detail&id=tenant-alpha&tab=billing`
1. Review SaaS invoices and plan tier inside Billing.
2. Changing the firm's commercial discount triggers SensitiveActionDialog (actionKey='tenant.discount.change') with Before/After diff, 2FA OTP, and Approval Center routing.
3. Header Suspend and Terminate buttons similarly enforce twoOperator Maker-Checker sign-off.

> **Guardrail:** tenant.discount.change, tenant.suspend, and tenant.terminate all enforce 2FA + two-operator approval.

**Verification & Troubleshooting:**
- Deep-link straight to any tab via ?view=tenant-detail&id=tenant-alpha&tab=checkout-methods (or risk, billing, modules, web-terminal).

---

<a id="whitelabel-domains-ssl-smtp-styling"></a>
## Configure White-Label Vanity Domains, SSL Certificates, SMTP/DKIM & Portal Styling

> **Category:** Integrations & Ecosystem · **Est. Time:** 5–7 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `platform.tenants.manage`
> **Guardrails:** Simulated DNS/DKIM verification before SSL active · Brand tokens propagate to Prop Admin & Trader Portal

Walk through all 4 tabs of Custom Domains & White-Label Branding: map custom FQDNs and verify DNS via the wizard, monitor TLS 1.3 SSL certificates, authenticate outbound SMTP/DKIM/SPF/DMARC records, and preview portal colors & logos.

**Expected Outcome:** The tenant operates on its own verified custom domain with active TLS 1.3 SSL, authenticated transactional email, and branded UI styling.

### Step 1 — Configure Vanity Domain & DNS via the DNS & SSL Wizard
- **Where to click:** Sidebar → Tenants & Channels → Custom Domains & Branding → Vanity Domain & DNS tab
- **Deep link:** `/?view=tenant-branding`
1. Select the target tenant and open the DNS & SSL Wizard button.
2. Copy the required CNAME and TXT ownership records, then trigger Verify DNS Records to advance validation state.

![Tenant Branding DNS & SSL Wizard](./screenshots/09-interactive-flows/flow-tenant-branding-dns.png)

### Step 2 — Verify TLS 1.3 SSL Certificate status
- **Where to click:** Custom Domains & Branding → SSL Certificates tab
- **Deep link:** `/?view=tenant-branding`
1. Confirm automated TLS 1.3 issuance status, issuer details, and renewal countdown badges.

![Custom Domains & White-Label Branding](./screenshots/02-tenants-channels/tenant-branding.png)

### Step 3 — Verify SMTP Email Auth (DKIM / SPF / DMARC)
- **Where to click:** Custom Domains & Branding → SMTP Email Auth tab
- **Deep link:** `/?view=tenant-branding`
1. Inspect required DKIM selector CNAME/TXT, SPF, and DMARC records so transactional challenge/payout emails pass inbox authentication.

### Step 4 — Customize Portal & Styling tokens
- **Where to click:** Custom Domains & Branding → Portal & Styling tab
- **Deep link:** `/?view=tenant-branding`
1. Adjust primary/accent colors, surface tokens, border radius, and logo assets, then inspect the live preview card before saving.

**Verification & Troubleshooting:**
- Always complete Vanity Domain & DNS verification before expecting SSL Certificates to transition to active TLS 1.3.

---

<a id="shared-provider-pool-quarantine-quota"></a>
## Manage Shared ESP/SMS/WhatsApp Pool, Reputation Quarantine & Quota Approvals

> **Category:** Integrations & Ecosystem · **Est. Time:** 5–8 min · **Roles:** Super Admin
> **Permissions:** `platform.marketing.manage`, `platform.approvals.approve`
> **Guardrails:** Quarantine requires selecting reason + typing exact tenant name · marketing.quota.adjust routes to Approval Center

Operate the shared messaging subaccount pool: monitor Quota Rings and Reputation Gauges, quarantine spammy tenants into isolated pools (with typed-name confirmation), reallocate subaccounts across providers with rollback safety, tune capacity settings, and approve marketing.quota.adjust requests.

**Expected Outcome:** One abusive tenant never burns shared IP deliverability for the fleet, and legitimate quota increases flow through Maker-Checker approval.

### Step 1 — Monitor Shared Subaccount Pool quotas & reputation
- **Where to click:** Sidebar → Analytics, Content & Docs → Provider Pool → Shared Subaccount Pool tab
- **Deep link:** `/?view=provider-pool`
1. Switch to the Shared Subaccount Pool tab to inspect Email (SMTP), SMS, and WhatsApp (Cloud API) shared providers.
2. Check each tenant's Quota Ring/Bar and Reputation Gauge (Poor / Fair / Good).

![Provider Pool & Shared Subaccount Pool](./screenshots/07-analytics-content-docs/provider-pool.png)

### Step 2 — Quarantine an abusive tenant subaccount (or Release)
- **Where to click:** Shared Subaccount Pool → Quarantine button on tenant row
- **Deep link:** `/?view=provider-pool`
1. Click Quarantine to open QuarantineDrawer for the offending tenant.
2. Select a quarantine reason (complaint rate, spam traps, or abuse report) and type the exact tenant name to confirm.
3. Traffic re-routes exclusively to iso-<subaccount> without affecting other firms; use Release once remediated.

> **Guardrail:** Requires typing the exact tenant name + reason code to isolate traffic.

### Step 3 — Reallocate subaccounts, add providers & tune capacity
- **Where to click:** Shared Subaccount Pool → Reallocate / Add shared provider / Capacity settings
- **Deep link:** `/?view=provider-pool`
1. Click Reallocate to move a tenant subaccount to another provider via ReallocateDialog (failure path rolls back and logs an incident).
2. Use Add shared provider to register new ESP/SMS/WhatsApp pool capacity, and Capacity settings to adjust daily cap, warmup days, and max subaccounts per provider.

### Step 4 — Submit & approve marketing quota adjustments (marketing.quota.adjust)
- **Where to click:** Sidebar → Analytics, Content & Docs → Tenant Marketing Usage → Submit for approval
- **Deep link:** `/?view=marketing`
1. Request a quota adjustment on Tenant Marketing Usage — this calls initiateApproval({ actionKey: 'marketing.quota.adjust' }).
2. Have a peer operator approve the request in Approval Center (?view=approval-center).

![Tenant Marketing Usage](./screenshots/07-analytics-content-docs/marketing.png)

**Verification & Troubleshooting:**
- Reputation gauge thresholds: Poor (<40, rose), Fair (40–69, amber), Good (≥70, emerald).
- IP pool choices include shared-us-east, shared-eu-west, warmup-pool-2, and isolated-quarantine.

---

<a id="rule-engine-rollouts-status-components"></a>
## Orchestrate Rule Engine Rollouts & Live Public Status Components

> **Category:** Trading Infra & Terminals · **Est. Time:** 4–6 min · **Roles:** Super Admin
> **Permissions:** `platform.tenants.manage`, `platform.incidents.read`
> **Guardrails:** Staged rollout visibility per tenant · Customer-facing status transparency

Promote evaluation/risk rule-engine versions across prop firms inside platform-kyb-status Tab 2, update live component states inside Tab 3, and coordinate external maintenance windows and RCAs via Public Status Publisher.

**Expected Outcome:** Rule-engine upgrades roll out cleanly across firms with synchronized public component status and post-mortem transparency.

### Step 1 — Manage Rule Engine Rollouts per firm
- **Where to click:** Sidebar → Tenants & Channels → KYB, Rollouts & Status → Rule Engine Rollouts tab
- **Deep link:** `/?view=platform-kyb-status`
1. Switch to the Rule Engine Rollouts tab to inspect engine versions and rollout status across all prop firms.
2. Promote approved releases gradually before updating the entire fleet.

![KYB, Engine Rollouts & Status Page](./screenshots/02-tenants-channels/platform-kyb-status.png)

### Step 2 — Update Public Status Page component states & publish RCAs
- **Where to click:** KYB, Rollouts & Status → Public Status Page tab & Command Center → Public Status Publisher
- **Deep link:** `/?view=public-status-publisher`
1. Verify component health entries inside Tab 3 of KYB, Rollouts & Status.
2. Switch to Public Status Publisher to bridge internal incidents into customer-facing banners, click Publish Window for maintenance notices, or Publish Customer RCA after recovery.

![Public Status Page Publisher](./screenshots/01-command-center/public-status-publisher.png)

**Verification & Troubleshooting:**
- Use Release Rings (?view=release-rings) alongside Rule Engine Rollouts when pinning Enterprise LTS tenants to a fixed UI/API cohort.

---

<a id="bulk-suspend-and-risk-freeze-tenants"></a>
## Bulk-Suspend Multiple Tenants, Apply Risk Freeze & Reactivate Safely

> **Category:** Risk, Compliance & Security · **Est. Time:** 4–6 min · **Roles:** Super Admin (Operator A + Peer Operator B)
> **Permissions:** `platform.tenants.manage`, `platform.approvals.approve`
> **Guardrails:** tenant.bulk_suspend enforces twoOperator + Before/After diff + 2FA · tenant.risk_freeze requires 2FA OTP

Execute fleet-wide compliance actions: multi-select active firms on Tenants for two-operator bulk suspension (tenant.bulk_suspend), apply a targeted 2FA risk freeze (tenant.risk_freeze), approve via peer operator, and manage reactivation in Tenant Lifecycle.

**Expected Outcome:** Suspensions only execute after peer approval (skipping already suspended/terminated tenants safely) and risk freezes log to audit immediately.

### Step 1 — Trigger Bulk Suspend (tenant.bulk_suspend) on Tenants
- **Where to click:** Sidebar → Tenants & Channels → Tenants → select checkboxes → Bulk Suspend
- **Deep link:** `/?view=tenants`
1. Select multiple active firms in the Tenants table and trigger Suspend / Bulk Suspend.
2. Review blast-radius bullets and Before/After diff inside SensitiveActionDialog, enter reason, and complete 2FA OTP.
3. The staged payload enters Approval Center as pending_approval.

> **Guardrail:** Both single row tenant.suspend and bulk tenant.bulk_suspend enforce twoOperator dual control.

![Tenants Directory](./screenshots/02-tenants-channels/tenants.png)

### Step 2 — Apply a targeted Risk Freeze (tenant.risk_freeze)
- **Where to click:** Sidebar → Tenants & Channels → Tenant Risk & Limits → Save Risk Limits / Freeze
- **Deep link:** `/?view=tenant-risk`
1. Open Tenant Risk & Capital Limits, select the breaching firm, and engage a risk freeze or tighten leverage/drawdown caps.
2. Complete 2FA verification inside SensitiveActionDialog (actionKey='tenant.risk_freeze').

![Tenant Risk & Capital Limits](./screenshots/02-tenants-channels/tenant-risk.png)

### Step 3 — Approve staged suspensions & manage reactivation
- **Where to click:** Approval Center (as Dana Whitfield) → Tenant Lifecycle
- **Deep link:** `/?view=tenant-lifecycle`
1. Switch to peer operator Dana Whitfield, approve the tenant.bulk_suspend request in Approval Center with 2FA OTP.
2. Open Tenant Lifecycle to confirm suspended status and manage future restoration transitions once cleared.

![Tenant Lifecycle](./screenshots/02-tenants-channels/tenant-lifecycle.png)

**Verification & Troubleshooting:**
- The tenant.bulk_suspend handler in tenant-approvals.ts automatically skips ineligible targets (already suspended or terminated) and records one audit row per affected tenant.

---

<a id="escalate-resolve-incidents-and-rollbacks"></a>
## Escalate/Resolve Incidents (2FA), Submit Custom Approvals & Roll Back Deployments

> **Category:** Governance & Operations · **Est. Time:** 4–6 min · **Roles:** Super Admin, Security Officer
> **Permissions:** `platform.incidents.read`, `platform.approvals.read`, `platform.infra.manage`
> **Guardrails:** 2FA OTP on escalate/resolve incident & new approval request · Two-operator approval on production rollback

Cover the remaining high-privilege operational actionKeys: console.escalate_incident, console.resolve_incident, manual control.custom_escalation requests inside Approval Center, and two-operator platform.rollback inside Deployments.

**Expected Outcome:** Incident state changes, ad-hoc escalations, and production rollbacks all execute cleanly through audited dual-control paths.

### Step 1 — Escalate or Resolve an incident with 2FA
- **Where to click:** Sidebar → Command Center → Incidents → Escalate / Resolve
- **Deep link:** `/?view=incident-center`
1. Open an active incident inside Incident Control Center.
2. Click Escalate (actionKey='console.escalate_incident') or Resolve (actionKey='console.resolve_incident') and confirm via SensitiveActionDialog + 2FA OTP.

![Incident Control Center](./screenshots/01-command-center/incident-center.png)

### Step 2 — Submit a custom New Approval Request (2FA-gated)
- **Where to click:** Sidebar → Command Center → Approval Center → New Request
- **Deep link:** `/?view=approval-center`
1. Click New Request to log an ad-hoc Maker-Checker escalation (e.g., policy exception or emergency intervention).
2. Submission opens TwoFactorDialog — enter 6-digit OTP 123456 to queue it with a 10-minute TTL.

> **Guardrail:** New Approval Request submission is gated by TwoFactorDialog.

![Approval Center](./screenshots/01-command-center/approval-center.png)

### Step 3 — Initiate a two-operator Production Rollback
- **Where to click:** Sidebar → Trading Infra & Releases → Deployments → Rollback
- **Deep link:** `/?view=deployments`
1. Locate the target previous release in deployment history and click Rollback.
2. Complete SensitiveActionDialog (actionKey='platform.rollback') with reason, 2FA OTP, and peer sign-off in Approval Center.

> **Guardrail:** platform.rollback requires 2FA + two-operator approval.

![Deployments](./screenshots/05-trading-infra-releases/deployments.png)

**Verification & Troubleshooting:**
- Manual New Approval Requests created in Approval Center run through applyControlApproval() and record a console.control_escalation_executed audit event.

---

<a id="first-visit-onboarding-wizard-and-tenant-scope"></a>
## Run the Guided 5-Step Onboarding Wizard & Switch Acting Tenant Scope

> **Category:** Shell, Auth & Productivity · **Est. Time:** 3–4 min · **Roles:** Super Admin, Tenant Operator
> **Permissions:** `Open (authenticated)`
> **Guardrails:** Authorization identity never changes when switching acting tenant · pfaas:onboarded persists wizard completion

Understand the first-visit 5-step modal Onboarding Wizard (Welcome, Modules, Branding, Team invites, Finish) and how the Topbar Acting Tenant context switcher scopes views without altering operator RBAC permissions.

**Expected Outcome:** New tenants or operators finish initial orientation quickly and understand the difference between acting tenant context and View-As impersonation.

### Step 1 — Complete the 5-step Onboarding Wizard & Getting Started checklist
- **Where to click:** First-visit Onboarding Wizard modal · Sidebar → Analytics, Content & Docs → Getting Started
- **Deep link:** `/?view=getting-started`
1. Step through Welcome → Modules → Branding (color presets) → Team (invite emails) → Finish inside the modal wizard (skipped tenants won't see it again).
2. Continue operator orientation inside Getting Started using the 5-step persistent checklist and permission-filtered Quick Directory.

![Getting Started](./screenshots/07-analytics-content-docs/getting-started.png)

### Step 2 — Switch Topbar Acting Tenant context safely
- **Where to click:** Topbar → Platform / Tenant context dropdown
- **Deep link:** `/?view=super-overview`
1. Switch between Platform (fleet-wide view) and an individual prop firm (e.g., Alpha Capital or Beta Trading).
2. Use Tenant View-As (?view=tenant-view-as) instead whenever you need a true 15-minute read-only impersonation session with audit logging.

![Topbar Acting Tenant Switcher](./screenshots/00-shell/super-overview-full.png)

**Verification & Troubleshooting:**
- Use 1-Click Reset Mock Data to clear pfaas:onboarded and replay the first-visit Onboarding Wizard modal.

---

<a id="platform-wide-exports-and-audit-evidence"></a>
## Export Sealed Audit Bundles, Regulatory CSVs & Financial/Risk Ledgers

> **Category:** Governance & Operations · **Est. Time:** 4–6 min · **Roles:** Super Admin, Audit Reviewer, Billing Admin, Security Officer
> **Permissions:** `platform.audit.read`, `payout.read`, `platform.billing.manage`, `platform.archive.read`
> **Guardrails:** Every e-Discovery open/export is audit-logged · Sealed JSON bundles include SHA-256 checksums

Single quick-reference playbook covering every exportable compliance bundle, SHA-256 sealed JSON/e-Discovery package, regulatory exchange report, risk snapshot, and financial CSV ledger across Platform Admin.

**Expected Outcome:** External auditors, regulators, acquirers, and finance teams receive deterministic, verifiable export packages directly from the console.

### Step 1 — Export sealed cryptographic & legal discovery bundles
- **Where to click:** Auditor Evidence Pack · Cross-Tenant Archive · Model Audit Log
- **Deep link:** `/?view=auditor-evidence-pack`
1. Auditor Evidence Pack (?view=auditor-evidence-pack): filter payouts and export CSV or SHA-256 sealed JSON packages.
2. Cross-Tenant Archive (?view=cross-tenant-archive): search sent messaging traffic and export sealed deterministic case bundles.
3. Model Audit Log (?view=model-audit-log): click Verify Chain to confirm hash integrity, then click Download JSON.

![Auditor Evidence Pack](./screenshots/03-fleet-risk-compliance/auditor-evidence-pack.png)

### Step 2 — Export regulatory, exchange, risk & drain reports
- **Where to click:** CME Exchange Audits · Exchange Data Metering · Systemic Radar · Kill-Switch Verification · Compliance Reports
- **Deep link:** `/?view=exchange-data-compliance`
1. CME Exchange Audits: click Export Monthly CME CSV for Non-Pro vs. Pro redistribution reporting.
2. Exchange Data Metering: click Export Vendor Ledger for sub-vendor seat fee reconciliation.
3. Systemic Symbol Radar: click Export Exposure CSV; Kill-Switch Verification: click Export Drain Report; Compliance Reports: generate SOC2/GDPR packets.

![CME Exchange Redistribution Audits](./screenshots/03-fleet-risk-compliance/exchange-data-compliance.png)

### Step 3 — Export finance, treasury, VAMP, AP, channel & certificate CSVs
- **Where to click:** Vendor Payables · Fleet VAMP · Send Billing · Financials · Holding Groups · Resellers · Certificates
- **Deep link:** `/?view=vendor-payables`
1. Finance & Acquiring: Export VAMP CSV (fleet-vamp-reserves), Export AP Ledger CSV (vendor-payables), Export overage CSV (send-billing), Export CSV (platform-financials / platform-transactions / payout-operations / payout-anomaly / payout-profit-split / payout-currency-exposure / time-to-first-payout).
2. Channels & Trust: Export Rollup CSV (holding-groups), Export Ledger CSV (reseller-partners), Export CSV (platform-certificates, cross-tenant-queues, sla-monitoring, churn-prevention).

![Wholesale Vendor Payables (AP)](./screenshots/04-treasury-billing-payouts/vendor-payables.png)

**Verification & Troubleshooting:**
- Always click Verify Chain in Model Audit Log before handing AI proof bundles to external compliance reviewers.

---
