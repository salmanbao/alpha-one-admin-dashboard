# Platform Super-Admin — Step-by-Step Operational User-Flow Playbooks

> **Generated from:** `apps/platform-admin/src/lib/platform/user-guide-flows.ts`
> **In-App Console:** Open `/?view=user-guide` (default **User Flow Guides** tab) or click the **BookOpen** icon in the topbar from any screen.
> **Back to Master Index:** [README.md](./README.md)

---

## Quick Index (14 Operational Flows)

| # | Flow | Category | Steps | Est. Time |
|---|---|---|---|---|
| 1 | [Provision a New Prop Firm Tenant (End-to-End)](#provision-tenant-internal) | Onboarding & Provisioning | 4 | 8–12 min |
| 2 | [Approve a Self-Serve Firm Application (/apply → KYB → Live)](#approve-self-serve-apply) | Onboarding & Provisioning | 4 | 6–10 min |
| 3 | [Enable & Configure an External Integration or BYOK Provider for a Tenant](#enable-external-integration) | Integrations & Ecosystem | 4 | 5–8 min |
| 4 | [Provision Web Trading Terminal & Allocate Broker Server Shards](#enable-web-terminal-and-brokers) | Trading Infra & Terminals | 4 | 6–9 min |
| 5 | [Enable & Govern Bynix Battles for a Prop Firm](#enable-bynix-battles) | Integrations & Ecosystem | 4 | 4–6 min |
| 6 | [Execute a Two-Operator Maker-Checker Approval & 2FA Flow](#maker-checker-two-operator) | Governance & Operations | 4 | 3–5 min |
| 7 | [Resolve a Payout Compliance Hold, Exception & Trader Dispute](#resolve-payout-compliance-hold) | Billing & Payouts | 4 | 5–8 min |
| 8 | [Manage Enterprise Deals, Plan Upgrades, Disputes & Dunning](#manage-deals-plans-dunning) | Billing & Payouts | 4 | 6–9 min |
| 9 | [Support a Tenant Safely via Read-Only View-As Impersonation](#support-tenant-view-as) | Risk, Compliance & Security | 4 | 2–4 min |
| 10 | [Respond to an Incident, Broadcast Banners & Execute Emergency Halts](#incident-response-and-halt) | Governance & Operations | 4 | 4–8 min |
| 11 | [Enforce Cross-Tenant Risk, Fraud Consortium, Geo-Fence, KYT & DSAR Holds](#risk-fraud-geofence-kyt-dsar) | Risk, Compliance & Security | 4 | 6–10 min |
| 12 | [Manage Holding Groups, Resellers, Golden Blueprints & Offboarding](#holding-groups-blueprints-offboarding) | Onboarding & Provisioning | 3 | 5–8 min |
| 13 | [Configure Platform RBAC Roles, Prop Firm Templates, Staff & API Keys](#rbac-roles-staff-api) | Governance & Operations | 3 | 5–8 min |
| 14 | [Manage Tenant Sandboxes, Canary Rings, Mobile Builds & PITR Recovery](#sandboxes-releases-mobile-pitr) | Trading Infra & Terminals | 4 | 6–10 min |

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

### Step 4 — Confirm cluster telemetry & bridge sync events
- **Where to click:** Sidebar → Trading Infra & Releases → Bridge Cluster Telemetry / Bridge Sync Log
- **Deep link:** `/?view=bridge-cluster-telemetry`
1. Open Bridge Cluster Telemetry to verify MT4/MT5 connection pools, cTrader Open API limits, and TradeLocker webhook lag.
2. Spot-check Bridge Sync Log (?view=bridge-sync-log) to confirm zero stuck synchronization jobs for the newly provisioned firm.

![Multi-Bridge Cluster Health & Seat Metering](./screenshots/05-trading-infra-releases/bridge-cluster-telemetry.png)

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

### Step 1 — Inspect the payout queue & individual record
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Operations → click WD-10001
- **Deep link:** `/?view=payout-detail&payoutId=pay-tenant-alpha-1`
1. Open Payout Operations (?view=payout-operations) to review fleet liability and flagged rows.
2. Click a held or escalated payout (e.g., WD-10001) to view its full lifecycle timeline, rail metadata, and profit split.

![Payout Detail WD-10001](./screenshots/08-detail-and-aliases/payout-detail.png)

### Step 2 — Work the Compliance Hold Case Drawer
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Compliance Holds → Resolve Case
- **Deep link:** `/?view=payout-compliance-hold`
1. Locate the on-hold payout and click Resolve Case to open the unified Case Resolution Timeline drawer.
2. If proof is needed, send a mock Document Request (Bank Proof, Source of Funds, KYC, Trade Audit).
3. Preview uploaded proof and checksum extract inline.
4. Enter a compliance sign-off note and click Release to Payout Queue (or Reject with documented reason).

![Payout Compliance Hold Case Drawer](./screenshots/09-interactive-flows/flow-payout-compliance-hold-drawer.png)

### Step 3 — Retry failed/stuck payouts & close trader disputes
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Exceptions & Trader Disputes
- **Deep link:** `/?view=payout-exceptions`
1. Open Payout Exceptions to triage failed/stuck items by provider reason code and trigger retries once the rail recovers.
2. Check Trader Disputes (?view=trader-disputes) for chargeback or escalated payout tickets linked to the same trader.

![Payout Exception Console](./screenshots/04-treasury-billing-payouts/payout-exceptions.png)

### Step 4 — Reconcile the ledger & export auditor evidence
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Payout Ledger & Auditor Evidence Pack
- **Deep link:** `/?view=payout-ledger`
1. Confirm the released or rejected payout posted cleanly to the append-only Payout Money-Movement Ledger.
2. Optionally open Auditor Evidence Pack (?view=auditor-evidence-pack) to export a filtered compliance bundle.

![Payout Money-Movement Ledger](./screenshots/04-treasury-billing-payouts/payout-ledger.png)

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

### Step 2 — Simulate mid-cycle SaaS plan proration
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Plan Transition
- **Deep link:** `/?view=plan-transition&tenant=tenant-alpha&target=scale`
1. Pick the tenant and target SaaS tier (e.g., Growth → Scale).
2. Scroll to the Mid-Cycle Proration Simulator to preview seat/account overage charges, module entitlements, and effective invoice date.
3. Complete confirmation to queue the transition with 2FA.

![Plan Transition Proration Simulator](./screenshots/09-interactive-flows/flow-plan-proration-simulator.png)

### Step 3 — Resolve an invoice dispute & issue SLA credit
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Billing & Invoices → INV-2026-11-002 → Dispute
- **Deep link:** `/?view=invoice-detail&id=inv-2`
1. Open past-due invoice INV-2026-11-002 (inv-2) and click Dispute to launch the resolution drawer.
2. Log the tenant dispute reason, pause automated dunning suspension, optionally apply a partial SLA credit, and mark the invoice settled.

![Billing Dunning & Dispute Drawer](./screenshots/09-interactive-flows/flow-billing-dispute-drawer.png)

### Step 4 — Control dunning retries, soft-locks & net tenant margin
- **Where to click:** Sidebar → Treasury, Billing & Payouts → Dunning & Soft-Locks & Rev-Share & Tenant Margin
- **Deep link:** `/?view=dunning-collections`
1. Manage Day 1/3/7/14 retry schedules, toggle non-destructive checkout soft-locks, or click Grant Grace Period.
2. Check Rev-Share & Tenant Margin (?view=rev-share-margin) and Vendor Payables (?view=vendor-payables) to verify pass-through COGS never leaks silently.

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

### Step 1 — Triage degradation in System Health & SLA Monitoring
- **Where to click:** Sidebar → Trading Infra & Releases → System Health & SLA Monitoring
- **Deep link:** `/?view=system-health`
1. Check degraded nodes, latency spikes, and SLA budget burn across services.
2. Jump directly into Incident Center if customer impact is confirmed.

![System Health Telemetry](./screenshots/05-trading-infra-releases/system-health.png)

### Step 2 — Broadcast live incident banner to Prop Admin & Trader Portal
- **Where to click:** Sidebar → Command Center → Incidents
- **Deep link:** `/?view=incident-center`
1. Create or open the active incident and escalate/assign ownership.
2. Publish a live status banner (LP Feed Latency, Scheduled Maintenance, or Payout Advisory) — propagates across Prop Admin and Trader Portals via pfaas:demo:global-incidents.

![Incident Control Center](./screenshots/01-command-center/incident-center.png)

### Step 3 — Publish maintenance window & RCA on Public Status Page
- **Where to click:** Sidebar → Command Center → Public Status Publisher
- **Deep link:** `/?view=public-status-publisher`
1. Update component status states on status.platform.com.
2. Click Publish Window for timezone-aware maintenance notifications, and Publish Customer RCA once mitigated.

![Public Status Page Publisher](./screenshots/01-command-center/public-status-publisher.png)

### Step 4 — Engage Emergency Kill Switch & verify drain
- **Where to click:** Sidebar → Command Center → Emergency Controls → Engage
- **Deep link:** `/?view=emergency-controls`
1. Trigger the relevant control (Platform Halt, Relay Pause, or Tenant Halt) inside Emergency Controls.
2. Complete SensitiveActionDialog: reason (≥8 chars), acknowledgment, type HALT, 2FA OTP, and second-operator approval in Approval Center.
3. Open Kill-Switch Verification (?view=kill-switch-verification) to confirm in-flight payouts/orders drained cleanly before lifting the halt.

> **Guardrail:** Nuclear tier: requires exact phrase 'HALT', 2FA OTP, and peer sign-off.

![Emergency Controls Kill-Switch Dialog](./screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png)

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

### Step 1 — Monitor systemic symbol concentration & halt evaluations
- **Where to click:** Sidebar → Fleet Risk & Compliance → Systemic Symbol Radar → Fleet Risk & Capital
- **Deep link:** `/?view=fleet-risk-exposure`
1. Check Systemic Symbol Radar (?view=systemic-symbol-radar) ahead of CPI/NFP news for net directional crowding and syndicate alerts.
2. Open Fleet Risk & Capital, inspect utilization %, and click a firm row to throttle leverage or click Halt New Evaluations (gated by SensitiveActionDialog + 2FA + reason).

![Fleet Risk & Funded Capital](./screenshots/03-fleet-risk-compliance/fleet-risk-exposure.png)

### Step 2 — Broadcast salted SHA-256 fraud signals (Zero PII)
- **Where to click:** Sidebar → Fleet Risk & Compliance → Fraud Consortium Shield
- **Deep link:** `/?view=fraud-consortium`
1. Use the Live Salted Hash Lookup Tester (try chargeback.ring@proton.me) to verify cryptographic matching.
2. Submit confirmed abusers under Hash & Broadcast — raw identifiers are hashed locally and discarded (0 bytes raw PII stored).
3. Manage Tenant Opt-In Consent Governance toggles on the right.

![Cross-Tenant Fraud Consortium](./screenshots/03-fleet-risk-compliance/fraud-consortium.png)

### Step 3 — Publish market halts & jurisdiction geo-fence rules
- **Where to click:** Sidebar → Fleet Risk & Compliance → Global Market Calendar & Jurisdiction Geo-Fence
- **Deep link:** `/?view=jurisdiction-matrix`
1. Use Global Market Calendar (?view=global-market-calendar) to publish holiday hours, news embargoes, and emergency symbol halts.
2. In Jurisdiction Geo-Fence Matrix, update legality across CFD, Futures, Equities & Options, and Crypto per country and click Publish Policy Version.

![Jurisdiction Geo-Fence Matrix](./screenshots/03-fleet-risk-compliance/jurisdiction-matrix.png)

### Step 4 — Enforce Crypto KYT & execute DSAR with legal hold guards
- **Where to click:** Sidebar → Fleet Risk & Compliance → Crypto KYT Governance & DSAR & Legal Hold
- **Deep link:** `/?view=dsar-legal-hold`
1. Set Chainalysis / TRM Labs risk score thresholds and new-wallet cooldown windows inside Crypto KYT Governance (?view=crypto-kyt-governance).
2. In DSAR & Legal Hold, click Log Request to track GDPR/CCPA erasure across Postgres, S3, Sumsub, and Klaviyo while preserving mandatory 7-year AML/tax holds.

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

### Step 2 — Clone a Golden Blueprint to eliminate sibling drift
- **Where to click:** Sidebar → Tenants & Channels → Golden Blueprints & Drift
- **Deep link:** `/?view=tenant-blueprints`
1. Select a verified reference prop-firm blueprint (challenges, drawdown rules, KYC, checkout stack, email templates, RBAC).
2. Click Clone & Provision to launch a new sister brand or reconcile drift indicators across linked tenants.

![Golden Blueprint Cloning & Drift Detector](./screenshots/02-tenants-channels/tenant-blueprints.png)

### Step 3 — Execute safe tenant offboarding & retention scheduling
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

### Step 1 — Create or customize internal platform roles
- **Where to click:** Sidebar → Platform Config & Ecosystem → Platform Roles / Create Role / Manage Permissions
- **Deep link:** `/?view=platform-roles`
1. Inspect built-in roles in Platform Roles or click Create Role (?view=create-role) to define a new least-privilege role.
2. Adjust exact permission matrices inside Manage Permissions (?view=manage-permissions).
3. All create, clone, update, and delete mutations queue into Approval Center for two-operator sign-off.

![Platform Roles](./screenshots/06-platform-config-ecosystem/platform-roles.png)

### Step 2 — Publish canonical Prop Firm Role Templates
- **Where to click:** Sidebar → Platform Config & Ecosystem → Prop Firm Role Templates
- **Deep link:** `/?view=platform-prop-firm-roles`
1. Review the 6 canonical tenant role templates (Owner, Risk Officer, Payout Ops, Support Agent, Compliance, Affiliate Manager).
2. Use Tenant Policies & Sub-Admins and Permission Matrix Comparison tabs to sync updates across Prop Admin consoles.

![Prop Firm Role Governance](./screenshots/06-platform-config-ecosystem/platform-prop-firm-roles.png)

### Step 3 — Provision staff & rotate scoped API keys / rate limits
- **Where to click:** Sidebar → Platform Config & Ecosystem → Platform Staff & API Keys / Rate Limits
- **Deep link:** `/?view=api-keys`
1. Invite, suspend, or reassign operators in Platform Staff (?view=platform-staff) and Operator Directory.
2. Issue scoped keys in API Keys (2FA + Maker-Checker), configure burst/sustained caps in Rate Limits (?view=rate-limits), and test endpoints inside Marketing API Console (?view=marketing-api-console).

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

### Step 4 — Execute a production PITR restore in Backups & DR
- **Where to click:** Sidebar → Trading Infra & Releases → Backups & DR
- **Deep link:** `/?view=backups-dr`
1. Confirm schedule retention and RPO/RTO targets under Backup Policies (?view=backup-policies).
2. For production-cutover PITR restores, initiate SensitiveActionDialog, type RESTORE, enter reason + 2FA OTP (123456), and complete second-operator sign-off in Approval Center (handled by deployments-store.ts).

> **Guardrail:** Production PITR restore enforces confirmPhrase='RESTORE', 2FA OTP, and two-operator approval.

![Backups & Disaster Recovery](./screenshots/05-trading-infra-releases/backups-dr.png)

**Verification & Troubleshooting:**
- Note: tenant-sandbox's 'four-eyes sign-off' checkbox is currently UI-only — route real production cutovers through Approval Center / Backups & DR.

---
