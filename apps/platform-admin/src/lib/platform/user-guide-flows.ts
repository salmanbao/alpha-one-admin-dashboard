import { EXTENDED_USER_FLOW_GUIDES } from "./user-guide-flows-extended";
import { DEEP_USER_FLOW_GUIDES } from "./user-guide-flows-deep";
import { INTEGRATIONS_USER_FLOW_GUIDES } from "./user-guide-flows-integrations";

/**
 * Step-by-Step Operational User-Flow Guides for Platform Super-Admin.
 *
 * Each flow documents exact sidebar navigation, tabs, buttons, form controls,
 * RBAC requirements, 2FA/Maker-Checker guardrails, and verification steps,
 * deep-linked directly to the live console views and verified screenshots.
 */

export type UserFlowCategory =
  | "All"
  | "Shell, Auth & Productivity"
  | "Onboarding & Provisioning"
  | "Integrations & Ecosystem"
  | "Trading Infra & Terminals"
  | "Billing & Payouts"
  | "Risk, Compliance & Security"
  | "Governance & Operations";

export interface UserFlowStep {
  stepNumber: number;
  title: string;
  viewId: string;
  queryParams?: Record<string, string>;
  whereToClick: string;
  instructions: string[];
  guardrailNote?: string;
  screenshot?: {
    src: string;
    alt: string;
  };
}

export interface UserFlowGuide {
  id: string;
  category: Exclude<UserFlowCategory, "All">;
  title: string;
  summary: string;
  estimatedTime: string;
  requiredRoles: string[];
  requiredPermissions: string[];
  guardrails: string[];
  outcome: string;
  troubleshooting: string[];
  steps: UserFlowStep[];
}

export const USER_FLOW_CATEGORIES: UserFlowCategory[] = [
  "All",
  "Shell, Auth & Productivity",
  "Onboarding & Provisioning",
  "Integrations & Ecosystem",
  "Trading Infra & Terminals",
  "Billing & Payouts",
  "Risk, Compliance & Security",
  "Governance & Operations",
];

const BASE_USER_FLOW_GUIDES: UserFlowGuide[] = [
  {
    id: "provision-tenant-internal",
    category: "Onboarding & Provisioning",
    title: "Provision a New Prop Firm Tenant (End-to-End)",
    summary:
      "Create a brand-new prop firm via the 5-step Create Tenant wizard, monitor its 9-step provisioning saga, finish the 6-step Go-Live Wizard (plan, KYC, connectors, risk), and verify the live tenant profile.",
    estimatedTime: "8–12 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.manage", "platform.tenants.read"],
    guardrails: ["Idempotent submit", "Draft autosave", "Confirmation before Go-Live", "Audit logged"],
    outcome:
      "A fully provisioned, active tenant appears in the Tenants directory with branding, modules, KYC provider, connectors, risk defaults, and primary owner configured.",
    troubleshooting: [
      "If you refresh mid-wizard in Create Tenant, click 'Resume' on the autosave banner (persisted under pfaas:createTenantDraft).",
      "If a provisioning saga step fails or stalls, open Provisioning Queue → click the job row → use Retry on the failed step or Re-attach for stale drafts.",
      "Note: Go-Live Wizard does NOT kick off the 9-step saga itself — always start from Create Tenant for a brand-new firm's saga, then complete Go-Live readiness.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Create the tenant via the 5-step wizard",
        viewId: "create-tenant",
        whereToClick: "Sidebar → Tenants & Channels → Create Tenant",
        instructions: [
          "Optional: pick a starter template (Starter, Growth, Full, or Enterprise) or jump in directly via ?view=create-tenant&template=growth.",
          "Step 1 (Basics): enter firm Name, Slug, Prop Firm Type / Archetypes (FX/CFD, Futures, Equities, Crypto), Plan tier, Currency, Timezone, Locale, and Region pin.",
          "Step 2 (Branding): choose color presets, border radius, initials, and optional logo URL.",
          "Step 3 (Modules): confirm core modules (pre-selected) and toggle optional modules such as Bynix Battles or SSO.",
          "Step 4 (Admin): enter the primary Admin Name and Admin Email (expand 'Owner differs from admin?' if billing owner differs).",
          "Step 5 (Review): optionally set Price Override / Discount %, verify the summary, and click Create Tenant.",
        ],
        guardrailNote: "Create is idempotent (double-clicks blocked) and writes a tenant.create audit row before opening the live saga.",
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-create-tenant-step2.png",
          alt: "Create Tenant Wizard Step 2",
        },
      },
      {
        stepNumber: 2,
        title: "Monitor the 9-step provisioning saga",
        viewId: "provisioning-saga",
        whereToClick: "Sidebar → Tenants & Channels → Provisioning Queue",
        instructions: [
          "Locate the newly created tenant saga in the Provisioning Queue table (or open directly from the redirect after Create Tenant).",
          "Click the job row to inspect all 9 saga steps (completed, running, blocked, failed, skipped, or compensated).",
          "If a step blocks or fails, click Retry on that specific step (idempotent) or use Compensate to roll back cleanly.",
          "For orphaned/stale tenants, use the one-click Re-attach or Draft Cleanup action.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/provisioning-saga.png",
          alt: "Tenant Provisioning Queue",
        },
      },
      {
        stepNumber: 3,
        title: "Complete the 6-step Go-Live Wizard",
        viewId: "go-live-wizard",
        whereToClick: "Sidebar → Tenants & Channels → Go-Live Wizard",
        instructions: [
          "Step 1 (Tenant): select the newly created tenant (or deep-link with ?tenant=<id>).",
          "Step 2 (Plan): confirm the live SaaS plan card from the catalog (pricing, limits, optional overrides).",
          "Step 3 (KYC): assign the tenant's KYC provider (Persona / Sumsub) — writes to integrations-store and tenant.kycProvider.",
          "Step 4 (Connectors): assign operational connectors (payment, email, CRM, trading bridge); non-connected providers require an explicit tenant-scoped exception checkbox.",
          "Step 5 (Risk): configure baseline risk defaults shared with the Risk Engine page.",
          "Step 6 (Review): review the readiness checklist and click Go Live, then confirm inside the consequence dialog to flip status from provisioning → active.",
        ],
        guardrailNote: "Each step writes directly to its authoritative store (tenant-store, integrations-store, risk-defaults-store) — leaving mid-way resumes from your last saved step.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/go-live-wizard.png",
          alt: "Go-Live Wizard",
        },
      },
      {
        stepNumber: 4,
        title: "Verify branding, tabs & entitlements in Tenant Detail",
        viewId: "tenant-detail",
        queryParams: { id: "tenant-alpha" },
        whereToClick: "Sidebar → Tenants & Channels → Tenants → click firm row",
        instructions: [
          "Confirm the tenant badge reads Active across the Overview header.",
          "Check the Modules, Billing, Configuration, Risk, Checkout Methods, and Web Terminal tabs to confirm inherited settings.",
          "Optionally open Custom Domains & Branding (?view=tenant-branding) to configure CNAME/TXT/DKIM records and TLS 1.3.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/tenant-detail.png",
          alt: "Tenant Detail 12-tab console",
        },
      },
    ],
  },
  {
    id: "approve-self-serve-apply",
    category: "Onboarding & Provisioning",
    title: "Approve a Self-Serve Firm Application (/apply → KYB → Live)",
    summary:
      "Review an incoming founder application submitted through the public /apply intake wizard, request missing KYB docs or approve onboarding, configure custom domain DNS/DKIM/SSL, and finalize go-live.",
    estimatedTime: "6–10 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.read", "platform.tenants.manage"],
    guardrails: ["All KYB checklist items required before Approve", "Public route isolation (/apply)", "Audit trail"],
    outcome:
      "Approved KYB application auto-registers the tenant in onboarding status with seeded branding, verified domain/DKIM status, and Go-Live readiness.",
    troubleshooting: [
      "Applicants can track review status anytime at /apply?track=APP-BETA-2026 without logging into Platform Admin.",
      "If documents are incomplete, click Request Docs instead of Reject so the founder can re-upload updated proof from their tracker URL.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review the incoming /apply submission & tracker",
        viewId: "platform-kyb-status",
        whereToClick: "Sidebar → Tenants & Channels → KYB, Rollouts & Status → Tenant KYB Queue tab",
        instructions: [
          "Prospective founders submit applications on the public /apply route (Step 1: Firm & Plan, Step 2: Branding/Domain, Step 3: Entity/UBO/KYB Docs).",
          "Inside Platform Admin, open KYB, Rollouts & Status and stay on the Tenant KYB Queue tab.",
          "Locate pending cases (e.g., APP-GAMMA-2026 / KYB-9041) or docs_requested cases (e.g., APP-BETA-2026 / KYB-9038).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-onboarding/apply-step3-kyb-docs.png",
          alt: "Public /apply Step 3 KYB Docs",
        },
      },
      {
        stepNumber: 2,
        title: "Approve KYB or request updated documents",
        viewId: "platform-kyb-status",
        whereToClick: "Tenant KYB Queue → Approve KYB / Request Docs / Reject",
        instructions: [
          "Open the applicant case and inspect incorporation documents, UBO records, and mock SHA-256 checksums.",
          "If anything is missing, choose Request Docs with a clear reason so the founder sees the prompt on /apply?track=<APP_ID>.",
          "When all compliance checks pass, click Approve KYB, verify every checklist item, and confirm — this auto-registers the tenant in onboarding status with seeded branding.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-kyb-review-drawer.png",
          alt: "KYB Review Decision Dialog",
        },
      },
      {
        stepNumber: 3,
        title: "Verify custom domain DNS, DKIM & TLS 1.3 SSL",
        viewId: "tenant-branding",
        whereToClick: "Sidebar → Tenants & Channels → Custom Domains & Branding → DNS & SSL Wizard",
        instructions: [
          "Select the tenant and open the DNS & SSL Wizard button inside Custom Domains & White-Label Branding.",
          "Inspect required CNAME, TXT verification, and DKIM email records.",
          "Trigger Verify DNS Records to advance provisioning state until TLS 1.3 SSL shows active.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-tenant-branding-dns.png",
          alt: "Tenant Branding DNS & SSL Wizard",
        },
      },
      {
        stepNumber: 4,
        title: "Run Go-Live Wizard to activate the firm",
        viewId: "go-live-wizard",
        whereToClick: "Sidebar → Tenants & Channels → Go-Live Wizard",
        instructions: [
          "Select the newly approved tenant and complete steps 2–6 (Plan, KYC, Connectors, Risk, Review).",
          "Confirm Go Live so the firm switches from onboarding/provisioning → active across Prop Admin and Trader Portal.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/go-live-wizard.png",
          alt: "Go-Live Wizard",
        },
      },
    ],
  },
  {
    id: "enable-external-integration",
    category: "Integrations & Ecosystem",
    title: "Enable & Configure an External Integration or BYOK Provider for a Tenant",
    summary:
      "Grant SaaS-tier or per-tenant BYOK access across all 35 integration categories, assign marketplace connectors or custom REST/webhook integrations, enable tenant checkout payment rails, and verify credential health & DLQ alerts.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: [
      "platform.marketing.manage",
      "platform.config.manage",
      "platform.tenants.manage",
      "platform.provider-registry.read",
    ],
    guardrails: ["Tenant BYOK secrets are never exposed to Super Admin", "Live sync via pfaas-integrations-sync", "Audit reason required on overrides"],
    outcome:
      "The tenant gains immediate access to the assigned external connector/BYOK category in its Prop Admin console, its checkout rails are active, and operators can monitor health/DLQ alerts without touching tenant secrets.",
    troubleshooting: [
      "If a tenant cannot see a BYOK provider option (e.g., Sumsub, Klaviyo, Rise, Stripe), check Provider Pool → BYOK Governance Matrix for its plan tier OR add a Per-Tenant Override.",
      "For unconfigured platform-owned credentials, open Provider Registry and click the 'Not configured' / 'unconfigured' filter chip.",
      "When a tenant's BYOK key fails webhooks, use Integrations → Fleet BYOK Adoption & Webhook DLQ → Notify Tenant Admin rather than asking for raw API keys.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Unlock the category tier or grant a Per-Tenant BYOK Override",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Platform & Analytics → Provider Pool → BYOK Governance Matrix (35 Categories)",
        instructions: [
          "Search or filter the 35-category matrix (290 canonical providers across Payments, KYC, KYT, Trading Bridges, Email/SMS, Exchange Data, Clearing, MPC Custody, AI, etc.).",
          "Set the SaaS tier mode (Platform Pool Only, BYOK Allowed, Pool + BYOK Failover, or Disabled) for Starter, Growth, or Enterprise.",
          "To enable a category for ONE specific tenant without changing its whole tier, click Per-Tenant Override, choose the Tenant, Category, Access Mode, enter an audit Reason, and save.",
          "Changes broadcast immediately via pfaas-integrations-sync and record an audit log entry.",
        ],
        guardrailNote: "An explicit audit reason is required before saving any Per-Tenant BYOK Override.",
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Provider Pool & BYOK Governance 35 Categories",
        },
      },
      {
        stepNumber: 2,
        title: "Assign a marketplace connector or register a custom integration",
        viewId: "integrations",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Integrations → Platform Connectors (8) tab",
        instructions: [
          "Switch to the Platform Connectors (8) tab and click to open the Tenant-assignable marketplace catalog (Klaviyo, Meta CAPI, Persona, Stripe, MT5 Bridge).",
          "On the desired integration card, click Assign to tenants (or Manage assignment), check the target prop firms, and save.",
          "Need a bespoke endpoint? Click Add Custom Integration, fill Name, Category, Description, and URL, and save.",
          "Click Test Connection on the card to verify live ping health before handing off to the tenant.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Integrations & Connectors Console",
        },
      },
      {
        stepNumber: 3,
        title: "Enable checkout payment methods for the tenant",
        viewId: "tenant-checkout-methods",
        queryParams: { tenantId: "tenant-alpha" },
        whereToClick: "Sidebar → Tenants & Channels → Checkout Payment Methods (or Tenant Detail → Checkout Methods tab)",
        instructions: [
          "Select the target tenant (or navigate directly via ?view=tenant-checkout-methods&tenantId=tenant-alpha).",
          "Enable the required payment rails (Card, Crypto, Bank Wire, Alternative Rails) matching the connectors unlocked in Steps 1–2.",
          "Save changes — the Trader Portal storefront checkout reflects the enabled rails immediately.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-checkout-methods.png",
          alt: "Checkout Payment Methods",
        },
      },
      {
        stepNumber: 4,
        title: "Verify credential health, webhooks & BYOK DLQ telemetry",
        viewId: "provider-registry",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Provider Registry & Integrations (Tab 1)",
        instructions: [
          "Open Provider Registry and filter by status or click Credential Issues to confirm no required platform provider is left unconfigured.",
          "If outbound events are required, register signing secrets and endpoint URLs under Webhooks (?view=webhooks).",
          "Return to Integrations → Fleet BYOK Adoption & Webhook DLQ to monitor Pool vs. BYOK adoption ratios; for degraded tenant keys, click Notify Tenant Admin to dispatch a DLQ replay link safely.",
        ],
        guardrailNote: "Zero-trust secret boundary: Platform Super Admin dispatches alerts with error codes and DLQ counts without ever reading or storing tenant private API secrets.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Provider Registry 35-Category Catalog",
        },
      },
    ],
  },
  {
    id: "enable-web-terminal-and-brokers",
    category: "Trading Infra & Terminals",
    title: "Provision Web Trading Terminal & Allocate Broker Server Shards",
    summary:
      "Validate trading server/bridge health, allocate collision-free login ID ranges for a tenant, unlock the built-in Web Trading Terminal with curated feature presets and risk ceilings, and monitor cluster telemetry.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.infra.manage"],
    guardrails: ["2FA + reason on Bridge Failover", "Non-overlapping login blocks", "Platform feature locks override tenant toggles"],
    outcome:
      "The prop firm receives an isolated broker login block and live access to its entitled Web Trading Terminal features under enforceable lot/position/close-only guardrails.",
    troubleshooting: [
      "Watch for ≥80% exhaustion alerts on Broker Sharding & Ranges — expand +10K slots before a tenant's challenge checkout runs out of login IDs.",
      "If a firm requests a locked terminal feature, review and approve/decline it from Web Trading Terminal Governance → Access Requests tab.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Verify broker server & bridge health",
        viewId: "broker-servers",
        whereToClick: "Sidebar → Trading Infra & Releases → Trading Servers & Bridges",
        instructions: [
          "Inspect live node health across MT4/MT5, cTrader, DXTrade, and TradeLocker servers.",
          "Check heartbeat latency and active liquidity bridge routes before assigning new tenant capacity.",
          "If a primary bridge degrades, trigger Commit Bridge Failover — confirm via SensitiveActionDialog with 2FA OTP and typed reason.",
        ],
        guardrailNote: "Bridge failover is protected by 2FA step-up + mandatory audit reason.",
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/broker-servers.png",
          alt: "Trading Servers & Liquidity Bridges",
        },
      },
      {
        stepNumber: 2,
        title: "Allocate collision-free login range shards",
        viewId: "broker-sharding",
        whereToClick: "Sidebar → Trading Infra & Releases → Broker Sharding & Ranges",
        instructions: [
          "Click Allocate Login Range Block / Reserve Range Block to assign an isolated ID range to the prop firm on its target broker cluster.",
          "Review existing blocks for ≥80% capacity warnings and click Expand +10K where needed.",
          "Verify Manager API Vault Health and 90-day auto-rotation policy status.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/broker-sharding.png",
          alt: "Broker Server Licensing & Login-Range Sharding",
        },
      },
      {
        stepNumber: 3,
        title: "Enable Web Trading Terminal & provision features",
        viewId: "trading-terminal-governance",
        whereToClick: "Sidebar → Trading Infra & Releases → Web Terminal Governance",
        instructions: [
          "In Fleet & Firm Provisioning, toggle Terminal Access ON for the prop firm and click Configure.",
          "Apply a preset (Starter / Pro / Institutional / Compliance Safe) or selectively toggle the 14 granular terminal capabilities.",
          "Set hard risk ceilings (Max Lots, Max Open Positions, Close-Only Kill Switch) and click Save Ceilings & Note.",
          "Check the Access Requests tab to approve or decline pending prop firm terminal requests.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/trading-terminal-governance.png",
          alt: "Web Trading Terminal Governance",
        },
      },
      {
        stepNumber: 4,
        title: "Confirm cluster telemetry",
        viewId: "bridge-cluster-telemetry",
        whereToClick: "Sidebar → Trading Infra & Releases → Bridge Cluster Telemetry",
        instructions: [
          "Open Bridge Cluster Telemetry to verify MT4/MT5 connection pools, cTrader Open API limits, and TradeLocker webhook lag.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/bridge-cluster-telemetry.png",
          alt: "Multi-Bridge Cluster Health & Seat Metering",
        },
      },
      {
        stepNumber: 5,
        title: "Audit live bridge synchronization events",
        viewId: "bridge-sync-log",
        whereToClick: "Sidebar → Trading Infra & Releases → Bridge Sync Log",
        instructions: [
          "Inspect replay, retry, and failover events with record counts and hashes.",
          "Confirm zero stuck synchronization jobs for the newly provisioned firm.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/bridge-sync-log.png",
          alt: "Bridge Sync Log",
        },
      },
    ],
  },
  {
    id: "enable-bynix-battles",
    category: "Integrations & Ecosystem",
    title: "Enable & Govern Bynix Battles for a Prop Firm",
    summary:
      "Provision Bynix Battles and its 7 granular sub-modules per firm, approve firm unlock requests, tune the 5 mandatory anti-abuse baselines, adjudicate flagged accounts, and pause the engine globally if needed.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.config.manage"],
    guardrails: ["Global Engine pause requires reason + 'PAUSE' phrase + 2FA OTP", "Live Trader Portal 7-view preview"],
    outcome:
      "Selected Bynix Battles sub-modules and caps propagate immediately to the prop firm's Prop Admin console and Trader Portal surfaces.",
    troubleshooting: [
      "Remember the two-layer switch: even after Super Admin marks a sub-module Provisioned, the firm shows 'Unlocked (Firm Off)' until the Prop Firm Admin toggles it live for traders.",
      "Use the Trader Portal Surface Preview grid at the bottom of Tab 1 to confirm exact live routes (/battles, /arena, /terminal/:accountId).",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Provision the module & 7 sub-modules per firm",
        viewId: "battle-arena",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Bynix Battles → Prop Firm Sub-Module Matrix tab",
        instructions: [
          "Pick a tenant from the left Prop Firm Tenants directory.",
          "Toggle Module Provisioned ON or click a Quick Bundle preset: Starter (3), Growth (5), or Full Bynix Suite (All 7).",
          "Fine-tune individual sub-modules (Scheduled Tournaments, PvP Arena Duels, Squad Battles, etc.) and adjust per-firm ceilings (Max Entry Fee, Max Rake %, Platform Rev-Share %, Max Host Capacity).",
          "Verify status in the Trader Portal Surface Preview (7 Core Views) grid below.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/battle-arena.png",
          alt: "Bynix Battles Sub-Module Matrix",
        },
      },
      {
        stepNumber: 2,
        title: "Review pending Firm Access Requests",
        viewId: "battle-arena",
        whereToClick: "Bynix Battles → Firm Access Requests tab",
        instructions: [
          "Inspect each firm's justification (enable module, unlock sub-module, raise entry fee cap, or raise capacity).",
          "Click Approve & Unlock or Decline, add a Super Admin Audit Note, and confirm — approved unlocks sync instantly to Prop Admin.",
        ],
      },
      {
        stepNumber: 3,
        title: "Configure global guardrails, 5 anti-abuse baselines & global pause",
        viewId: "battle-arena",
        whereToClick: "Bynix Battles → Global & Anti-Abuse Baselines tab (and header Global Engine switch)",
        instructions: [
          "Update default entry fee/rake ceilings, starting balance, ELO baseline/K-factor, and confirm the 5 mandatory anti-abuse switches (Cross-Account Hedging, Sybil Guard, Tick-Scalp Guard, Min Activity, End-of-Match Auto-Flatten).",
          "Click Save Global Baselines.",
          "In emergencies, toggle the top-right Global Engine switch OFF — SensitiveActionDialog opens requiring an audit reason, acknowledgment, typing PAUSE, and 6-digit 2FA OTP.",
        ],
        guardrailNote: "Pausing Bynix Battles globally requires typing PAUSE + 2FA OTP inside SensitiveActionDialog.",
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-bynix-battles-global-2fa.png",
          alt: "Pause Bynix Battles Globally 2FA Dialog",
        },
      },
      {
        stepNumber: 4,
        title: "Monitor active fleet battles & resolve integrity flags",
        viewId: "battle-arena",
        whereToClick: "Bynix Battles → Fleet Oversight & Integrity tab",
        instructions: [
          "Review active fleet tournaments and PvP/Squad arena rooms.",
          "For open anti-abuse flags, inspect the evidence summary and click Clear Account or Disqualify & Void.",
        ],
      },
    ],
  },
  {
    id: "maker-checker-two-operator",
    category: "Governance & Operations",
    title: "Execute a Two-Operator Maker-Checker Approval & 2FA Flow",
    summary:
      "Initiate a nuclear-tier action as Operator A (suspend/terminate tenant, bulk suspend, emergency halt, PITR restore, role/API-key mutation, or >20% deal discount), inspect the Before/After diff, switch to peer Operator B, and approve with 2FA.",
    estimatedTime: "3–5 min",
    requiredRoles: ["Super Admin (Operator A + Peer Operator B)", "Security Officer"],
    requiredPermissions: ["platform.approvals.read", "platform.approvals.approve"],
    guardrails: ["10-minute approval TTL", "Self-approval structurally blocked", "Before/After field & JSON diff", "2FA OTP on both submit & approve"],
    outcome:
      "ApprovalBridge executes the staged mutation exactly once after peer sign-off and records a tamper-evident audit entry.",
    troubleshooting: [
      "Approve button disabled? Self-approval is blocked — switch personas in the Topbar Role Perspective menu to Dana Whitfield (dana.w@pfaas.io).",
      "Testing invalid OTP handling? Entering 000000 intentionally triggers a failed OTP error; enter 123456 to pass.",
      "If the 10-minute TTL expires before sign-off, re-initiate the request cleanly from the source screen.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Initiate the protected action as Operator A",
        viewId: "tenants",
        whereToClick: "Any protected surface (Tenants Suspend/Bulk Suspend, Tenant Detail, Emergency Controls, Backups & DR, Deal Desk)",
        instructions: [
          "Trigger a two-operator action — for example, select one or more active tenants on Tenants and choose Suspend.",
          "Review the impact bullets and Before vs. After field/JSON diff inside SensitiveActionDialog (MakerCheckerDiffViewer).",
          "Enter a reason (≥ 8 chars), tick the acknowledgment checkbox, enter any required confirm phrase (e.g., HALT, PAUSE, RESTORE), and click Continue to 2FA.",
          "Enter OTP 123456. The action enters pending_approval with a 10-minute countdown window instead of executing immediately.",
        ],
        guardrailNote: "Self-approval is structurally denied: the initiating operator cannot approve their own request.",
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png",
          alt: "SensitiveActionDialog Kill-Switch Review",
        },
      },
      {
        stepNumber: 2,
        title: "Inspect the queued request in Approval Center",
        viewId: "approval-center",
        whereToClick: "Sidebar → Command Center → Approval Center (or topbar Approvals shield badge)",
        instructions: [
          "Open Approval Center and locate the pending request card showing initiator, TTL countdown, actionKey, and diff preview.",
          "Confirm the Approve button is disabled while signed in as the initiating operator.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/approval-center.png",
          alt: "Approval Center",
        },
      },
      {
        stepNumber: 3,
        title: "Switch to peer Operator B & approve with 2FA",
        viewId: "approval-center",
        whereToClick: "Topbar → Role Perspective Menu → Dana Whitfield → Approval Center → Approve",
        instructions: [
          "Click the active role switcher in the topbar and pick Dana Whitfield (user-super-2, second Super Admin).",
          "Return to Approval Center, inspect the Before/After diff one last time, and click Approve.",
          "Complete the 6-digit TwoFactorDialog OTP (123456). ApprovalBridge immediately executes the staged payload (e.g., tenant.bulk_suspend or platform.pitr_restore).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/00-shell/demo-persona-scenario-menu.png",
          alt: "Demo Persona & Role Perspective Switcher",
        },
      },
      {
        stepNumber: 4,
        title: "Confirm execution in Platform Audit Log",
        viewId: "audit-log",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Compliance Audit Log",
        instructions: [
          "Verify the completed mutation entry lists the approver name, target entity, timestamp, and reason.",
          "Also confirm the source screen reflects the new live state (e.g., tenant status updated to Suspended).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/audit-log.png",
          alt: "Platform Audit Log",
        },
      },
    ],
  },
  {
    id: "resolve-payout-compliance-hold",
    category: "Billing & Payouts",
    title: "Resolve a Payout Compliance Hold, Exception & Trader Dispute",
    summary:
      "Triage cross-tenant payouts, walk a held withdrawal through the Hold → Request Docs → Proof Preview → Release Case Drawer, retry stuck/failed payouts, and export auditor evidence.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["payout.read", "payout.*"],
    guardrails: ["Document evidence checksum preview", "Append-only ledger entries", "Reason codes on reject/release"],
    outcome:
      "Held payouts are cleanly released to the settlement queue (or rejected with audit notes), exceptions retried, and auditor packets ready to export.",
    troubleshooting: [
      "Use Payout Provider Health (?view=payout-provider-health) first if multiple payouts fail on the same rail (Rise, Wise, USDT, Bank Wire).",
      "Seeded compliance hold IDs for testing: pay-tenant-alpha-1 (WD-10001), pay-tenant-alpha-6 (WD-10006), pay-tenant-beta-7 (WD-10007).",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review fleet payout queue & liabilities",
        viewId: "payout-operations",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Operations",
        instructions: [
          "Filter cross-tenant withdrawals by status, tenant, or rail and inspect per-currency liability totals.",
          "Export filtered queues via Export CSV before drilling into held rows.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-operations.png",
          alt: "Payout Operations Console",
        },
      },
      {
        stepNumber: 2,
        title: "Inspect the individual payout record",
        viewId: "payout-detail",
        queryParams: { payoutId: "pay-tenant-alpha-1" },
        whereToClick: "Payout Operations → click WD-10001",
        instructions: [
          "Open a held or escalated payout (e.g., WD-10001) to view its full lifecycle timeline, rail metadata, and profit split.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/payout-detail.png",
          alt: "Payout Detail WD-10001",
        },
      },
      {
        stepNumber: 3,
        title: "Work the Compliance Hold Case Drawer",
        viewId: "payout-compliance-hold",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Compliance Holds → Resolve Case",
        instructions: [
          "Locate the on-hold payout and click Resolve Case to open the unified Case Resolution Timeline drawer.",
          "If proof is needed, send a mock Document Request (Bank Proof, Source of Funds, KYC, Trade Audit).",
          "Preview uploaded proof and checksum extract inline.",
          "Enter a compliance sign-off note and click Release to Payout Queue (or Reject with documented reason).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-payout-compliance-hold-drawer.png",
          alt: "Payout Compliance Hold Case Drawer",
        },
      },
      {
        stepNumber: 4,
        title: "Retry failed or stuck payouts",
        viewId: "payout-exceptions",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Exceptions",
        instructions: [
          "Triage failed/stuck items by provider reason code and trigger retries once the rail recovers.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-exceptions.png",
          alt: "Payout Exception Console",
        },
      },
      {
        stepNumber: 5,
        title: "Adjudicate escalated Trader Disputes",
        viewId: "trader-disputes",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Trader Disputes",
        instructions: [
          "Review disputes escalated beyond the tenant firm (amount, split %, or non-arrival).",
          "Click Record Decision with rationale and export CSV snapshots for compliance.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/trader-disputes.png",
          alt: "Trader Disputes",
        },
      },
      {
        stepNumber: 6,
        title: "Reconcile the append-only Payout Ledger",
        viewId: "payout-ledger",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Ledger",
        instructions: [
          "Confirm the released or rejected payout posted cleanly to the append-only Payout Money-Movement Ledger.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-ledger.png",
          alt: "Payout Money-Movement Ledger",
        },
      },
      {
        stepNumber: 7,
        title: "Export sealed Auditor Evidence Pack",
        viewId: "auditor-evidence-pack",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Auditor Evidence Pack",
        instructions: [
          "Filter complete payout history with evidence and decision notes, then export CSV or SHA-256 sealed JSON packages.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/auditor-evidence-pack.png",
          alt: "Auditor Evidence Pack",
        },
      },
    ],
  },
  {
    id: "manage-deals-plans-dunning",
    category: "Billing & Payouts",
    title: "Manage Enterprise Deals, Plan Upgrades, Disputes & Dunning",
    summary:
      "Quote custom enterprise terms in Deal Desk (auto-routing >20% discounts to Maker-Checker), simulate mid-cycle plan proration, resolve past-due invoice disputes, and control dunning soft-locks & rev-share margins.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["platform.billing.manage", "platform.tenants.manage"],
    guardrails: ["Deal Desk discounts >20% auto-route to Approval Center", "2FA on plan transitions", "Audit log on grace periods"],
    outcome:
      "Custom contracts, prorated plan upgrades, SLA credits, and dunning schedules are updated accurately with full margin visibility.",
    troubleshooting: [
      "Use seeded invoice inv-2 (INV-2026-11-002, past due) to test the Dunning & Dispute Resolution Drawer.",
      "Review Fleet VAMP & Reserves (?view=fleet-vamp-reserves) if card chargeback ratios near the 0.80% automated throttling warning.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Build an enterprise quote in Deal Desk",
        viewId: "deal-desk",
        whereToClick: "Sidebar → Tenants & Channels → Deal Desk & Quotes",
        instructions: [
          "Configure custom setup fees, tiered GMV rev-share, included MT5/TradeLocker servers, and KYC pass-through pricing.",
          "If the discount exceeds 20%, submitting automatically calls initiateApproval() and routes to Approval Center for second-operator sign-off.",
        ],
        guardrailNote: "Discounts > 20% cannot self-finalize — peer approval is enforced automatically.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/deal-desk.png",
          alt: "B2B Sales Deal Desk & Enterprise Quote Builder",
        },
      },
      {
        stepNumber: 2,
        title: "Update MSA terms & quotas in Contracts & Quotas",
        viewId: "tenant-contracts",
        whereToClick: "Sidebar → Tenants & Channels → Contracts & Quotas",
        instructions: [
          "Govern master service agreements, custom pricing & discounts, renewal dates, data residency pins, and API/seat quotas.",
          "Click Save commercial terms — protected overrides trigger 2FA + Before/After diff confirmation.",
        ],
        guardrailNote: "Contract term overrides are 2FA-protected with diff inspection.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-contracts.png",
          alt: "Contracts, Quotas & SLA Entitlements",
        },
      },
      {
        stepNumber: 3,
        title: "Simulate mid-cycle SaaS plan proration",
        viewId: "plan-transition",
        queryParams: { tenant: "tenant-alpha", target: "scale" },
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Plan Transition",
        instructions: [
          "Pick the tenant and target SaaS tier (e.g., Growth → Scale).",
          "Scroll to the Mid-Cycle Proration Simulator to preview seat/account overage charges, module entitlements, and effective invoice date.",
          "Complete confirmation to queue the transition with 2FA.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-plan-proration-simulator.png",
          alt: "Plan Transition Proration Simulator",
        },
      },
      {
        stepNumber: 4,
        title: "Locate overdue invoices in Billing & Invoices",
        viewId: "platform-billing",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Billing & Invoices",
        instructions: [
          "Filter fleet invoices by status (sent, past due, draft) and click an invoice row such as INV-2026-11-002 (inv-2) to open its detail view.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/platform-billing.png",
          alt: "Billing & Invoices",
        },
      },
      {
        stepNumber: 5,
        title: "Resolve an invoice dispute & issue SLA credit",
        viewId: "invoice-detail",
        queryParams: { id: "inv-2" },
        whereToClick: "Billing & Invoices → INV-2026-11-002 → Dispute",
        instructions: [
          "Open past-due invoice INV-2026-11-002 (inv-2) and click Dispute to launch the resolution drawer.",
          "Log the tenant dispute reason, pause automated dunning suspension, optionally apply a partial SLA credit, and mark the invoice settled.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-billing-dispute-drawer.png",
          alt: "Billing Dunning & Dispute Drawer",
        },
      },
      {
        stepNumber: 6,
        title: "Control dunning retries & soft-locks",
        viewId: "dunning-collections",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Dunning & Soft-Locks",
        instructions: [
          "Manage Day 1/3/7/14 retry schedules, toggle non-destructive checkout soft-locks, or click Grant Grace Period.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/dunning-collections.png",
          alt: "Dunning, Collections & Soft-Locks",
        },
      },
    ],
  },
  {
    id: "support-tenant-view-as",
    category: "Risk, Compliance & Security",
    title: "Support a Tenant Safely via Read-Only View-As Impersonation",
    summary:
      "Start a time-boxed, 15-minute, 2FA-verified read-only View-As session for an allowed tenant, hand off into Prop Admin if needed, and verify the immutable impersonation audit entry.",
    estimatedTime: "2–4 min",
    requiredRoles: ["Super Admin", "Security Officer (read audit)"],
    requiredPermissions: ["platform.tenants.impersonate", "platform.audit.read"],
    guardrails: ["Strict 15-minute TTL", "Read-only gate blocks mutations", "AB-131 blocks tenant-gamma", "2FA OTP required"],
    outcome:
      "You inspect the exact tenant perspective safely with a sticky amber banner and zero risk of accidental mutations, fully logged in Impersonation Audit.",
    troubleshooting: [
      "tenant-gamma is intentionally blocked from View-As by active abuse investigation policy AB-131 — use tenant-alpha or tenant-beta to test.",
      "Always select a concrete user from the dropdown (e.g., Sarah Chen) before clicking Start View-As.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Choose tenant, user persona & support ticket reason",
        viewId: "tenant-view-as",
        queryParams: { tenant: "tenant-alpha" },
        whereToClick: "Sidebar → Fleet Risk & Compliance → Tenant View-As",
        instructions: [
          "Select an eligible tenant (Alpha Capital or Beta Trading).",
          "Pick the target user persona (e.g., Sarah Chen) from the dropdown.",
          "Enter a clear support justification referencing the ticket number, then click Start View-As.",
        ],
        guardrailNote: "Policy AB-131 blocks impersonation into tenant-gamma during active investigation.",
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/tenant-view-as.png",
          alt: "Tenant View-As Setup",
        },
      },
      {
        stepNumber: 2,
        title: "Complete mandatory 2FA OTP verification",
        viewId: "tenant-view-as",
        queryParams: { tenant: "tenant-alpha" },
        whereToClick: "TwoFactorDialog OTP modal",
        instructions: [
          "Enter the 6-digit OTP (123456) to authorize the 15-minute read-only session.",
          "Authorization identity stays yours — only the display persona switches.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-view-as-dialog.png",
          alt: "Tenant View-As 2FA Dialog",
        },
      },
      {
        stepNumber: 3,
        title: "Troubleshoot under the sticky Read-Only Banner",
        viewId: "super-overview",
        whereToClick: "Global top Impersonation Banner",
        instructions: [
          "Verify the sticky amber banner displays the active tenant and live 15:00 countdown timer.",
          "Notice mutation buttons outside [data-readonly-allow] are disabled by ReadOnlyGuard.",
          "Use Open Tenant Console to hand off into Prop Admin, Renew to extend the timer, or End session when done.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-view-as-impersonation-banner.png",
          alt: "Active Read-Only Impersonation Banner",
        },
      },
      {
        stepNumber: 4,
        title: "Verify the session log in Impersonation Audit",
        viewId: "impersonation-audit",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Impersonation Audit",
        instructions: [
          "Confirm your actor name, target tenant, target persona, support ticket reason, start time, and end time appear immutably.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/impersonation-audit.png",
          alt: "Impersonation Audit Trail",
        },
      },
    ],
  },
  {
    id: "incident-response-and-halt",
    category: "Governance & Operations",
    title: "Respond to an Incident, Broadcast Banners & Execute Emergency Halts",
    summary:
      "Detect platform degradation, broadcast live status banners across Prop Admin and Trader Portals, publish maintenance windows/RCAs on the public status page, engage emergency kill switches, and verify clean in-flight drain.",
    estimatedTime: "4–8 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.incidents.read", "platform.emergency.manage", "platform.halt.manage"],
    guardrails: ["Confirm phrase 'HALT' + reason + 2FA + 2nd operator", "Drain verification required before resume"],
    outcome:
      "Tenants and traders receive accurate live status advisories, affected flows are halted safely, and post-incident drain/RCA evidence is recorded.",
    troubleshooting: [
      "Follow Provider Incident Runbook (?view=provider-incident-runbook) when the root cause is an external LP, KYC, or payout rail outage.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Triage degradation in System Health",
        viewId: "system-health",
        whereToClick: "Sidebar → Trading Infra & Releases → System Health",
        instructions: [
          "Check degraded nodes and latency spikes across platform services.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/system-health.png",
          alt: "System Health Telemetry",
        },
      },
      {
        stepNumber: 2,
        title: "Quantify uptime impact in SLA Monitoring",
        viewId: "sla-monitoring",
        whereToClick: "Sidebar → Trading Infra & Releases → SLA Monitoring",
        instructions: [
          "Check contractual uptime, API latency, and support-response commitments per tenant and export CSV if SLA credits apply.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/sla-monitoring.png",
          alt: "SLA Monitoring",
        },
      },
      {
        stepNumber: 3,
        title: "Broadcast live incident banner to Prop Admin & Trader Portal",
        viewId: "incident-center",
        whereToClick: "Sidebar → Command Center → Incidents",
        instructions: [
          "Create or open the active incident and escalate/assign ownership.",
          "Publish a live status banner (LP Feed Latency, Scheduled Maintenance, or Payout Advisory) — propagates across Prop Admin and Trader Portals via pfaas:demo:global-incidents.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/incident-center.png",
          alt: "Incident Control Center",
        },
      },
      {
        stepNumber: 4,
        title: "Execute Provider Incident Runbook (when rail/vendor outage)",
        viewId: "provider-incident-runbook",
        whereToClick: "Sidebar → Command Center → Provider Incident Runbook",
        instructions: [
          "Walk through rapid-response steps for payment/payout provider outages and click Confirm & Log Incident.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/provider-incident-runbook.png",
          alt: "Provider Incident Runbook",
        },
      },
      {
        stepNumber: 5,
        title: "Publish maintenance window & RCA on Public Status Page",
        viewId: "public-status-publisher",
        whereToClick: "Sidebar → Command Center → Public Status Publisher",
        instructions: [
          "Update component status states on status.platform.com.",
          "Click Publish Window for timezone-aware maintenance notifications, and Publish Customer RCA once mitigated.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/public-status-publisher.png",
          alt: "Public Status Page Publisher",
        },
      },
      {
        stepNumber: 6,
        title: "Engage Emergency Controls (or Platform Halt alias)",
        viewId: "emergency-controls",
        whereToClick: "Sidebar → Command Center → Emergency Controls → Engage",
        instructions: [
          "Trigger the relevant control (Platform Halt, Relay Pause, or Tenant Halt) inside Emergency Controls.",
          "Complete SensitiveActionDialog: reason (≥8 chars), acknowledgment, type HALT, 2FA OTP, and second-operator approval in Approval Center.",
        ],
        guardrailNote: "Nuclear tier: requires exact phrase 'HALT', 2FA OTP, and peer sign-off.",
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-emergency-kill-switch-modal.png",
          alt: "Emergency Controls Kill-Switch Dialog",
        },
      },
      {
        stepNumber: 7,
        title: "Scoped Platform Halt route alias",
        viewId: "platform-halt",
        whereToClick: "Sidebar → Command Center → Platform Halt",
        instructions: [
          "Use Platform Halt when granting scoped platform.halt.manage permissions separately from broader emergency controls.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/platform-halt.png",
          alt: "Platform Halt",
        },
      },
      {
        stepNumber: 8,
        title: "Verify clean in-flight drain before resuming",
        viewId: "kill-switch-verification",
        whereToClick: "Sidebar → Command Center → Kill-Switch Verification",
        instructions: [
          "Click Snapshot In-Flight, run Verify Drain to confirm open payouts settle/drain cleanly, and click Export Drain Report.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/kill-switch-verification.png",
          alt: "Kill-Switch Verification",
        },
      },
    ],
  },
  {
    id: "risk-fraud-geofence-kyt-dsar",
    category: "Risk, Compliance & Security",
    title: "Enforce Cross-Tenant Risk, Fraud Consortium, Geo-Fence, KYT & DSAR Holds",
    summary:
      "Monitor systemic symbol concentration, freeze high-risk evaluations with 2FA, share zero-PII salted SHA-256 fraud signals, broadcast emergency symbol halts, enforce country geo-fences, tune KYT thresholds, and fulfill DSAR requests while protecting 7-year AML holds.",
    estimatedTime: "6–10 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.security.manage", "platform.audit.read", "platform.config.manage"],
    guardrails: ["2FA on Halt New Evaluations", "Zero raw PII in Fraud Consortium", "7-year AML/tax legal holds override erasure"],
    outcome:
      "Systemic risk, abusive rings, restricted jurisdictions, sanctioned wallets, and GDPR/CCPA requests are all governed cleanly across the fleet.",
    troubleshooting: [
      "Notice dsar-legal-hold enforces both route-level RBAC and an in-page can() check — switch to Super Admin or Security Officer to run erasure workflows.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Monitor systemic symbol crowding ahead of news catalysts",
        viewId: "systemic-symbol-radar",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Systemic Symbol Radar",
        instructions: [
          "Inspect net directional concentration across every prop firm ahead of CPI/NFP catalysts and sub-500ms syndicate detection.",
          "Click Export Exposure CSV for risk-committee review.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/systemic-symbol-radar.png",
          alt: "Systemic Symbol Radar",
        },
      },
      {
        stepNumber: 2,
        title: "Throttle leverage or halt evaluations in Fleet Risk & Capital",
        viewId: "fleet-risk-exposure",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Fleet Risk & Capital",
        instructions: [
          "Inspect utilization %, click a firm row to throttle leverage, or click Halt New Evaluations (gated by SensitiveActionDialog + 2FA + reason).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/fleet-risk-exposure.png",
          alt: "Fleet Risk & Funded Capital",
        },
      },
      {
        stepNumber: 3,
        title: "Broadcast salted SHA-256 fraud signals (Zero PII)",
        viewId: "fraud-consortium",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Fraud Consortium Shield",
        instructions: [
          "Use the Live Salted Hash Lookup Tester (try chargeback.ring@proton.me) to verify cryptographic matching.",
          "Submit confirmed abusers under Hash & Broadcast — raw identifiers are hashed locally and discarded (0 bytes raw PII stored).",
          "Manage Tenant Opt-In Consent Governance toggles on the right.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/fraud-consortium.png",
          alt: "Cross-Tenant Fraud Consortium",
        },
      },
      {
        stepNumber: 4,
        title: "Broadcast market holidays & emergency symbol halts",
        viewId: "global-market-calendar",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Global Market Calendar",
        instructions: [
          "Configure CME/FX/Indices/Crypto holidays, early closes, DST rollovers, news embargo windows, and 1-click symbol halts.",
          "Click Publish & Broadcast to sync across Prop Admin and Trader portals.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/global-market-calendar.png",
          alt: "Global Market Calendar",
        },
      },
      {
        stepNumber: 5,
        title: "Publish country legality & geo-fence rules",
        viewId: "jurisdiction-matrix",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Jurisdiction Geo-Fence",
        instructions: [
          "Update legality across CFD, Futures, Equities & Options, and Crypto per jurisdiction and click Publish Policy Version.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/jurisdiction-matrix.png",
          alt: "Jurisdiction Geo-Fence Matrix",
        },
      },
      {
        stepNumber: 6,
        title: "Tune Chainalysis / TRM Labs thresholds in Crypto KYT",
        viewId: "crypto-kyt-governance",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Crypto KYT Governance",
        instructions: [
          "Configure KYT risk score cutoffs, mandatory new-address cooldown windows, and cross-tenant wallet quarantine enforcement.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/crypto-kyt-governance.png",
          alt: "Crypto KYT Governance",
        },
      },
      {
        stepNumber: 7,
        title: "Execute DSAR erasure while protecting 7-year AML holds",
        viewId: "dsar-legal-hold",
        whereToClick: "Sidebar → Fleet Risk & Compliance → DSAR & Legal Hold",
        instructions: [
          "Click Log Request to track GDPR/CCPA erasure across Postgres, S3, Sumsub, and Klaviyo while preserving mandatory 7-year AML/tax holds.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/dsar-legal-hold.png",
          alt: "Cross-Tenant DSAR & Legal Hold Orchestrator",
        },
      },
    ],
  },
  {
    id: "holding-groups-blueprints-offboarding",
    category: "Onboarding & Provisioning",
    title: "Manage Holding Groups, Resellers, Golden Blueprints & Offboarding",
    summary:
      "Organize multi-brand conglomerates, manage agency reseller tiers, clone golden prop-firm blueprints to prevent config drift, and safely offboard/purge retiring tenants with two-operator sign-off.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.tenants.manage"],
    guardrails: ["Two-operator approval for tenant offboarding/purge", "Grace period & retention options"],
    outcome:
      "Multi-brand hierarchies stay unified, sister brands launch drift-free, and retiring firms offboard cleanly with audit compliance.",
    troubleshooting: [
      "Always export tenant data before choosing 'purge' retention inside the Offboarding Wizard.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Group sister brands under a Parent Holding Group",
        viewId: "holding-groups",
        whereToClick: "Sidebar → Tenants & Channels → Holding Groups",
        instructions: [
          "Click Create Holding Group to register a parent legal entity.",
          "Click Assign to Group to link child brands for consolidated invoicing, shared SSO, and volume GMV discounts.",
          "Click Export Rollup CSV for consolidated finance reporting.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/holding-groups.png",
          alt: "Parent Holding Groups",
        },
      },
      {
        stepNumber: 2,
        title: "Manage turnkey Reseller & Agency Partners",
        viewId: "reseller-partners",
        whereToClick: "Sidebar → Tenants & Channels → Reseller Partners",
        instructions: [
          "Click Create Partner to onboard broker tech resellers or turnkey agencies with wholesale fee/GMV tiers and co-branded /apply links.",
          "Click Export Ledger CSV for recurring commission settlements.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/reseller-partners.png",
          alt: "Reseller Partners",
        },
      },
      {
        stepNumber: 3,
        title: "Clone a Golden Blueprint to eliminate sibling drift",
        viewId: "tenant-blueprints",
        whereToClick: "Sidebar → Tenants & Channels → Golden Blueprints & Drift",
        instructions: [
          "Select a verified reference prop-firm blueprint (challenges, drawdown rules, KYC, checkout stack, email templates, RBAC).",
          "Click Clone & Provision to launch a new sister brand or reconcile drift indicators across linked tenants.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-blueprints.png",
          alt: "Golden Blueprint Cloning & Drift Detector",
        },
      },
      {
        stepNumber: 4,
        title: "Track stage transitions in Tenant Lifecycle",
        viewId: "tenant-lifecycle",
        whereToClick: "Sidebar → Tenants & Channels → Lifecycle",
        instructions: [
          "Inspect the tenant pipeline across Onboarding → Active → Restricted → Suspended → Offboarding → Terminated.",
          "Sensitive stage changes require 2FA and Maker-Checker approval.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-lifecycle.png",
          alt: "Tenant Lifecycle",
        },
      },
      {
        stepNumber: 5,
        title: "Execute safe tenant offboarding & retention scheduling",
        viewId: "tenant-offboarding",
        queryParams: { tenant: "tenant-alpha" },
        whereToClick: "Sidebar → Tenants & Channels → Tenant Offboarding → Offboard tenant",
        instructions: [
          "Select the retiring tenant and click Offboard tenant to launch the wizard.",
          "Choose data retention mode (preserve vs. purge), set gracePeriodDays, enter reason, and complete 2FA.",
          "Have a second operator approve the staged request in Approval Center.",
        ],
        guardrailNote: "Offboarding and purge scheduling require two-operator approval.",
        screenshot: {
          src: "/user-guide/screenshots/09-interactive-flows/flow-offboarding-wizard.png",
          alt: "Tenant Offboarding Wizard",
        },
      },
    ],
  },
  {
    id: "rbac-roles-staff-api",
    category: "Governance & Operations",
    title: "Configure Platform RBAC Roles, Prop Firm Templates, Staff & API Keys",
    summary:
      "Create/update internal platform roles with Maker-Checker approvals, push standardized RBAC templates to tenant Prop Admin consoles, manage platform operators, and issue scoped API keys & webhooks.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.governance.manage", "platform.developer.manage"],
    guardrails: ["2FA + Maker-Checker on role create/clone/update/delete, staff, and API key mutations"],
    outcome:
      "Least-privilege access is enforced across internal operators, tenant admin teams, and programmatic API gateways.",
    troubleshooting: [
      "Remember that route-level guards in super-admin-module.ts enforce access across all 147 views — verify your new role includes read permissions before assigning staff.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Inspect built-in roles in Platform Roles",
        viewId: "platform-roles",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Platform Roles",
        instructions: [
          "Review existing super-admin roles and clone templates via 2FA + Maker-Checker (role.clone).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/platform-roles.png",
          alt: "Platform Roles",
        },
      },
      {
        stepNumber: 2,
        title: "Create a custom least-privilege role",
        viewId: "create-role",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Create Role",
        instructions: [
          "Define role name, scope, and initial permissions, then submit via 2FA + Maker-Checker (role.create).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/create-role.png",
          alt: "Create Role",
        },
      },
      {
        stepNumber: 3,
        title: "Edit role permissions & delete unused roles",
        viewId: "manage-permissions",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Manage Permissions",
        instructions: [
          "Adjust exact permission grants inside Manage Permissions (role.update, 2FA + Maker-Checker).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/manage-permissions.png",
          alt: "Manage Permissions",
        },
      },
      {
        stepNumber: 4,
        title: "Review & retire roles in Role Management",
        viewId: "role-management",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Role Management",
        instructions: [
          "Manage roles across super-admin and prop-admin apps; deletion enforces 2FA + Maker-Checker (role.delete).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/role-management.png",
          alt: "Role Management",
        },
      },
      {
        stepNumber: 5,
        title: "Publish canonical Prop Firm Role Templates",
        viewId: "platform-prop-firm-roles",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Prop Firm Role Templates",
        instructions: [
          "Review the 6 canonical tenant role templates (Owner, Risk Officer, Payout Ops, Support Agent, Compliance, Affiliate Manager).",
          "Use Tenant Policies & Sub-Admins and Permission Matrix Comparison tabs to sync updates across Prop Admin consoles.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/platform-prop-firm-roles.png",
          alt: "Prop Firm Role Governance",
        },
      },
      {
        stepNumber: 6,
        title: "Invite & manage staff in Platform Staff",
        viewId: "platform-staff",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Platform Staff",
        instructions: [
          "Click Invite Staff, reassign roles, or offboard operators — every mutation enforces 2FA + Maker-Checker.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/platform-staff.png",
          alt: "Platform Staff",
        },
      },
      {
        stepNumber: 7,
        title: "Audit access in Operator Directory",
        viewId: "operator-directory",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Operator Directory",
        instructions: [
          "Review MFA status, last active times, and status across all super-admin console operators (mutations require 2FA + MC).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/operator-directory.png",
          alt: "Operator Directory",
        },
      },
      {
        stepNumber: 8,
        title: "Issue & rotate scoped API Keys",
        viewId: "api-keys",
        whereToClick: "Sidebar → Platform Config & Ecosystem → API Keys",
        instructions: [
          "Issue scoped keys or revoke compromised keys (2FA + Maker-Checker enforced).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/api-keys.png",
          alt: "API Keys Console",
        },
      },
    ],
  },
  {
    id: "sandboxes-releases-mobile-pitr",
    category: "Trading Infra & Terminals",
    title: "Manage Tenant Sandboxes, Canary Rings, Mobile Builds & PITR Recovery",
    summary:
      "Promote staging configs safely from isolated tenant sandboxes, roll updates through Canary → Early Adopter → GA → LTS cohorts, orchestrate white-label iOS/Android builds, and execute production PITR cutover restores with two-operator sign-off.",
    estimatedTime: "6–10 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.infra.manage"],
    guardrails: ["Production PITR requires confirm phrase 'RESTORE' + 2FA + two-operator approval", "Rollbacks gated by 2FA + MC"],
    outcome:
      "Releases deploy progressively with zero blast-radius surprises, mobile apps stay signed/current, and disaster recovery is tested and auditable.",
    troubleshooting: [
      "Note: tenant-sandbox's 'four-eyes sign-off' checkbox is currently UI-only — route real production cutovers through Approval Center / Backups & DR.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Clone & test changes in an isolated Tenant Sandbox",
        viewId: "tenant-sandbox",
        whereToClick: "Sidebar → Trading Infra & Releases → Tenant Sandboxes",
        instructions: [
          "Click Clone to spin up sandbox.<tenant> with mirrored challenge pricing, risk rules, and email templates.",
          "Validate changes before clicking Execute Production Promotion.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/tenant-sandbox.png",
          alt: "Tenant Sandbox & Staging Promotion",
        },
      },
      {
        stepNumber: 2,
        title: "Promote versions through Canary Release Rings",
        viewId: "release-rings",
        whereToClick: "Sidebar → Trading Infra & Releases → Release Rings & Pinning",
        instructions: [
          "Assign firms to Canary (5%), Early Adopter (20%), GA, or Enterprise LTS Pinned cohorts.",
          "Verify automated error-rate gates pass before promoting, or trigger 1-click rollback if regressions spike.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/release-rings.png",
          alt: "Release Rings & Canary Pinning",
        },
      },
      {
        stepNumber: 3,
        title: "Manage white-label iOS & Android app builds",
        viewId: "mobile-releases",
        whereToClick: "Sidebar → Trading Infra & Releases → Mobile App Releases",
        instructions: [
          "Inspect Apple Team IDs, bundle signing status, and APNs/FCM push certificate health per tenant.",
          "Promote passing builds from TestFlight / Play Internal Testing to Store Production.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/mobile-releases.png",
          alt: "White-Label Mobile Releases",
        },
      },
      {
        stepNumber: 4,
        title: "Configure schedules & retention in Backup Policies",
        viewId: "backup-policies",
        whereToClick: "Sidebar → Trading Infra & Releases → Backup Policies",
        instructions: [
          "Click Create Policy to define snapshot frequency, retention windows, and per-tenant overrides, or run Start Snapshot Now.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/backup-policies.png",
          alt: "Backup Policies",
        },
      },
      {
        stepNumber: 5,
        title: "Execute a production PITR restore in Backups & DR",
        viewId: "backups-dr",
        whereToClick: "Sidebar → Trading Infra & Releases → Backups & DR",
        instructions: [
          "For production-cutover PITR restores, initiate SensitiveActionDialog, type RESTORE, enter reason + 2FA OTP (123456), and complete second-operator sign-off in Approval Center (handled by deployments-store.ts).",
        ],
        guardrailNote: "Production PITR restore enforces confirmPhrase='RESTORE', 2FA OTP, and two-operator approval.",
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/backups-dr.png",
          alt: "Backups & Disaster Recovery",
        },
      },
      {
        stepNumber: 6,
        title: "Monitor versions & rollbacks in Deployments",
        viewId: "deployments",
        whereToClick: "Sidebar → Trading Infra & Releases → Deployments",
        instructions: [
          "Inspect active platform version, deployment history, and rollback availability.",
          "Triggering a rollback routes through SensitiveActionDialog with 2FA and Maker-Checker approval.",
        ],
        guardrailNote: "Deployment rollbacks require 2FA + two-operator approval.",
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/deployments.png",
          alt: "Deployments",
        },
      },
    ],
  },
];

export const USER_FLOW_GUIDES: UserFlowGuide[] = [
  ...BASE_USER_FLOW_GUIDES,
  ...EXTENDED_USER_FLOW_GUIDES,
  ...DEEP_USER_FLOW_GUIDES,
  ...INTEGRATIONS_USER_FLOW_GUIDES,
];

export function getUserFlowById(id: string): UserFlowGuide | undefined {
  return USER_FLOW_GUIDES.find((f) => f.id === id);
}

export function getUserFlowsForView(
  viewId: string,
): Array<{ flow: UserFlowGuide; stepNumbers: number[] }> {
  const cleanId = (viewId ?? "").split("?")[0];
  if (!cleanId) return [];
  const matches: Array<{ flow: UserFlowGuide; stepNumbers: number[] }> = [];
  for (const flow of USER_FLOW_GUIDES) {
    const nums = flow.steps
      .filter((s) => s.viewId === cleanId)
      .map((s) => s.stepNumber);
    if (nums.length > 0) {
      matches.push({ flow, stepNumbers: nums });
    }
  }
  return matches;
}
