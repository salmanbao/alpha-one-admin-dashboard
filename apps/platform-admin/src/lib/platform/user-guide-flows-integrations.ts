import type { UserFlowGuide } from "./user-guide-flows";

/**
 * Deep-Dive External Integrations User-Flow Guides (9 playbooks).
 *
 * Covers every external-integration surface in Platform Super-Admin:
 *   1. Master Pooled Credential Vault (dual-key rotation, dry-run ping, kill switch)
 *   2. Two-Tier Control Plane (10 domains, Pool vs. BYOK, wholesale COGS/markup, breakers)
 *   3. 35-Category / 290-Provider BYOK Matrix (7 pillars, 3 ownership models, waves, overrides)
 *   4. Fleet BYOK Telemetry, Degraded Tenant Connectors & Zero-Knowledge Alerts
 *   5. Inbound Provider Webhook Diagnostics, HMAC-SHA256 Verifier & DLQ Replay
 *   6. Platform Connectors Lifecycle, Marketplace Catalog, Custom REST & App Review Pipeline
 *   7. Pillar 1 — Payments, Payout Rails, Checkout Presets, Fraud/RDR & Crypto Treasury (56 providers)
 *   8. Pillar 5 — KYC/AML, On-Chain Crypto KYT, E-Sign/Tax & Privacy/Sanctions (30 providers)
 *   9. Pillars 2, 3, 4, 6 & 7 — Trading Bridges, Prime A-Book, Comms/AI, CRM, Cloud/SSO/SIEM & Storefronts (204 providers)
 */

export const INTEGRATIONS_USER_FLOW_GUIDES: UserFlowGuide[] = [
  {
    id: "master-vault-key-rotation-circuit-breakers",
    category: "Integrations & Ecosystem",
    title: "Rotate Master Pooled Credentials (Dual-Key Grace + Dry-Run Ping) & Trip Circuit Breakers",
    summary:
      "Manage platform-owned master API keys in the Master Pooled Credential Vault using zero-secret fingerprints, zero-downtime dual-key rotation (24h/72h/immediate), mandatory live dry-run probes, emergency Kill Switches, and correlated provider incident runbooks.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.provider-registry.read", "platform.providers.manage"],
    guardrails: [
      "Zero-secret fingerprints only (raw master keys are never readable)",
      "Mandatory dry-run ping before Confirm Dual-Key Master Swap activates",
      "Kill Switch writes a critical audit event and auto-fails over pooled tenants",
    ],
    outcome:
      "Master pooled credentials are rotated with zero downtime (or revoked immediately during incidents), compromised rails are isolated behind an open circuit breaker, and correlated outages are escalated cleanly into Incident Center via RB-PAY-001.",
    troubleshooting: [
      "If Confirm Dual-Key Master Swap remains disabled, verify your new secret is at least 10 characters and click Run Dry-Run Ping — changing the secret clears the previous ping result.",
      "Choose Immediate cutover (Incident revocation) (0h grace) only when a master key is suspected compromised; routine rotations should use 24h or 72h so in-flight webhooks finish verifying.",
      "The table caps visible rows at 24 — use Search Master Pooled Credential Vault or the pooled category pills to locate a specific vendor among all hybrid and brokered providers.",
      "Note: Clicking the Credential Issues MetricCard filters Provider Registry status to 'down'; review degraded/unconfigured vendors explicitly using the status chips if investigating partial outages.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Locate the pooled provider & inspect zero-secret telemetry",
        viewId: "provider-registry",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Provider Registry → Master Pooled Credential Vault card",
        instructions: [
          "Scroll to Master Pooled Credential Vault (Hybrid & Brokered Providers) covering all POOLED_CATEGORY_IDS.",
          "Use Search Master Pooled Credential Vault ('Search pooled vault…') or click a category pill (e.g., All Pooled, or a specific hybrid/brokered shortLabel pill) to narrow the table.",
          "Inspect each row's Master Fingerprint (pk_pool_••••0000), any active Grace: fingerprint readout from an ongoing rotation, Last Rotated date, Wave badge, Tenants (Pool / BYOK), and Latency / Error (%).",
        ],
        guardrailNote: "Only non-reversible fingerprints are rendered; raw platform API credentials are never exposed in the UI or browser storage.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Provider Registry & Master Pooled Credential Vault",
        },
      },
      {
        stepNumber: 2,
        title: "Execute dual-key rotation with mandatory dry-run ping",
        viewId: "provider-registry",
        whereToClick: "Master Pooled Credential Vault row → Rotate Key button (opens right-hand drawer)",
        instructions: [
          "Click Rotate Key on the target provider row to open the Rotate Master Key drawer and review the Active Fingerprint and affected pooled firm count.",
          "Paste the replacement secret into New Write-Only Master Secret Key (min 10 chars, type=password, autoComplete=off) and confirm the live 'Saved fingerprint preview' matches expectations.",
          "Select Dual-Key Grace Period: '24 hours (Recommended zero-downtime)', '72 hours (Long webhook retry window)', or 'Immediate cutover (Incident revocation)' (0 hours).",
          "Click Run Dry-Run Ping to run the provider-specific probe (dryRunProbeLabel) and verify the green latency + fingerprint confirmation banner.",
          "Click Confirm Dual-Key Master Swap — this button stays disabled until the dry-run ping succeeds — to promote the new fingerprint and record an audit entry.",
        ],
        guardrailNote: "Confirm Dual-Key Master Swap is hard-blocked until the live dry-run ping returns ok=true. Editing the key input clears any prior ping result.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Rotate Master Key Drawer with Dry-Run Ping",
        },
      },
      {
        stepNumber: 3,
        title: "Trip or restore the Master Circuit Breaker & open Provider Detail Sheet",
        viewId: "provider-registry",
        whereToClick: "Master Pooled Credential Vault row → Kill Switch / Restore · Provider status table row → Detail Sheet",
        instructions: [
          "During a live upstream outage or key leak, click Kill Switch on the provider row to trip the Master Circuit Breaker (displays Breaker Open badge and shifts dependent prop firms to their failover chain).",
          "Once upstream health recovers, click Restore to clear the breaker and resume primary pooled traffic.",
          "In the upper Provider Registry table, click any provider row to open its URL-synced Provider Detail Sheet (?provider=<id>&status=<status>), which records a read-audit event (console.provider_detail_open).",
          "Review the Payout Slice (Capability, In flight count, Last failure code) and correlated open-incident banner (e.g., metaapi, postmark, skrill-payouts), then click Start incident response →.",
        ],
        guardrailNote: "Kill Switch logs a critical audit event immediately and impacts all prop firms sharing the pooled rail.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Provider Detail Sheet & Master Kill Switch",
        },
      },
      {
        stepNumber: 4,
        title: "Log the correlated RB-PAY-001 incident runbook",
        viewId: "provider-incident-runbook",
        whereToClick: "Auto-routed via Start incident response → (/?view=provider-incident-runbook&provider=<id>)",
        instructions: [
          "Confirm the affected Provider is pre-selected from the query parameter and review calculated impact (affected in-flight payouts, total exposure USD, tenants affected).",
          "Choose Incident Type (rail-declined, invalid-beneficiary, insufficient-float, timeout, compliance-hold, fraud-suspected, duplicate, cancelled-by-operator, or other).",
          "Enter incident details, check the confirmation checkbox, submit the form, and confirm the modal dialog.",
          "Verify the new incident ID is logged under Incident Center (runbook RB-PAY-001), local runbook history, and the platform audit trail (console.incident_created).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/provider-incident-runbook.png",
          alt: "Provider Incident Runbook RB-PAY-001",
        },
      },
    ],
  },
  {
    id: "two-tier-pool-pricing-and-domain-governance",
    category: "Integrations & Ecosystem",
    title: "Govern Two-Tier Pool vs. BYOK Domains, Wholesale COGS/Markup Margins & Domain Breakers",
    summary:
      "Control wholesale platform-managed vendor pools, inline unit COGS vs. tenant-billed markup pricing, gross margin thresholds, and domain-level emergency circuit breakers across all 10 integration domains — then reconcile margins and vendor payables.",
    estimatedTime: "5–7 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["platform.provider-registry.read", "platform.billing.manage"],
    guardrails: [
      "BYOK-only domains cannot be switched into Shared Pool mode",
      "Gross Margin % recalculates live on blur (≥30% emerald, <30% amber, Pass-through when $0)",
      "All pool toggles and breaker flips sync live to Prop Firm Admin hubs",
    ],
    outcome:
      "Each integration domain enforces the intended Pool vs. BYOK posture, unit economics maintain healthy gross margins, unhealthy vendors are isolated behind domain breakers, and supplier costs reconcile against tenant billing.",
    troubleshooting: [
      "If Wholesale COGS or Tenant Billed inputs display '—', that provider is either in a BYOK-only domain or has zero wholesale unit pricing configured.",
      "The quick domain pill bar renders All 10 Domains plus the first 6 domain shortcuts; select 'All 10 Domains' to scroll and govern the remaining 4 domains inline.",
      "Changes persist and broadcast live to Prop Firm Admin; always cross-check unexpected margin dips in Rev-Share & Margin before closing the billing cycle.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Filter the Two-Tier Control Plane & toggle Pool vs. BYOK mode",
        viewId: "provider-registry",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Provider Registry → Two-Tier Control Plane card",
        instructions: [
          "Locate 'Two-Tier Control Plane — Shared Pool vs. BYOK Governance', which spans all 10 integration domains: kyc_aml, payout_rails, checkout_psp, chargeback_rdr, trading_bridges, esign_tax, comms_channels, crm_community, attribution_capi, and sso_vault_siem.",
          "Click 'All 10 Domains' or a domain filter pill to inspect each provider's Active Tenant Mode badge (Platform Pool vs. Tenant BYOK).",
          "For pool-supported vendors, click the Shared Pool toggle button ('Pool Enabled' vs. 'BYOK Only') to enable or retire wholesale pool access for prop firms. Note that non-pooled categories display 'BYOK-only domain'.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Two-Tier Control Plane Shared Pool vs. BYOK",
        },
      },
      {
        stepNumber: 2,
        title: "Edit Wholesale COGS & Tenant Billed pricing and test domain breakers",
        viewId: "provider-registry",
        whereToClick: "Two-Tier Control Plane table → Wholesale COGS / Tenant Billed inputs & Circuit Breaker button",
        instructions: [
          "Click into a pool-supported provider's Wholesale COGS input (step 0.05 USD) and Tenant Billed input, enter updated unit prices, and blur/tab out to save.",
          "Check the auto-calculated Gross Margin column: emerald indicates ≥30% margin, amber indicates <30%, and 'Pass-through' indicates zero tenant markup.",
          "During domain-scoped vendor degradation, click Trip Breaker to mark the row 'BREAKER OPEN' and shift traffic to fallback vendors across every tenant Prop Admin hub.",
          "Click Restore Traffic once the vendor recovers.",
        ],
        guardrailNote: "Tripping a domain breaker immediately affects every tenant consuming that provider via the shared platform pool.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "Inline Wholesale COGS, Gross Margin & Circuit Breaker",
        },
      },
      {
        stepNumber: 3,
        title: "Reconcile unit margins in Rev-Share & Margin",
        viewId: "rev-share-margin",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Rev-Share & Margin",
        instructions: [
          "Inspect per-tenant contribution margin combining SaaS subscriptions, usage markups, and wholesale pooled integration COGS.",
          "Flag any tenant whose pooled KYC, payout, or messaging usage drags gross margin below your target threshold.",
          "If needed, shift high-volume tenants onto BYOK Allowed or renegotiate wholesale tiers.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/rev-share-margin.png",
          alt: "Rev-Share & Tenant Contribution Margin",
        },
      },
      {
        stepNumber: 4,
        title: "Match supplier invoices in Vendor Payables (AP)",
        viewId: "vendor-payables",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Vendor Payables",
        instructions: [
          "Compare incoming vendor invoices (Sumsub, Riseworks, PSPs, ESPs, liquidity bridges) against tracked wholesale pool volume and unit COGS.",
          "Approve reconciled payables, dispute mismatches, and export AP ledgers for finance close.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/vendor-payables.png",
          alt: "Vendor Payables & Supplier AP",
        },
      },
    ],
  },
  {
    id: "byok-35-category-matrix-pillars-waves-overrides",
    category: "Integrations & Ecosystem",
    title: "Configure the 35-Category / 290-Provider BYOK Matrix (7 Pillars, Ownership Models, Waves & Exceptions)",
    summary:
      "Navigate the complete 35-category, 290-provider canonical governance matrix across 7 Operational Pillars, 3 Ownership Models (Pure BYOK, Hybrid, Platform Brokered), and 3 Rollout Waves, set Starter/Growth/Enterprise access modes, and manage audited per-tenant BYOK exceptions.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.manage", "platform.providers.manage"],
    guardrails: [
      "Mandatory audit justification required for every Per-Tenant BYOK Override",
      "Every tier change broadcasts live via pfaas-integrations-sync to Prop Admin",
      "Revoking an override restores the tenant to its plan default immediately",
    ],
    outcome:
      "SaaS plan entitlements accurately govern all 35 integration categories and 290 canonical providers, with audited exceptions strictly limited to approved prop firms.",
    troubleshooting: [
      "If a category appears empty after clicking a pillar button, reset both the Ownership Model filter ('All (35)') and the Rollout Wave selector ('All Waves').",
      "The table shows each category's failover group ID (e.g., checkout_cascade, payout_disbursement, kyc_waterfall) directly beneath the provider count.",
      "Always verify 'Showing X of 35' matches your expectation before bulk-editing plan tiers.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Filter by Operational Pillar, Ownership Model & Rollout Wave",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Analytics, Content & Docs → Provider Pool → SaaS Tier BYOK Governance Matrix tab",
        instructions: [
          "Click any of the 7 Operational Pillar pills: All 7 Pillars (35), Payments/Payouts/Fraud (4), CRM/Ads/Affiliates/Reviews (7), Trading/Feeds/Journaling (4), Comms/Support/AI/Voice (5), KYC/KYT/Tax/Privacy (4), Cloud/DNS/ERP/SSO/FX (7), or Storefronts/LMS/Loyalty (4).",
          "Narrow further using the 3 Ownership Model pills: Pure BYOK (24 categories — tenant always owns keys), Hybrid Pool/BYOK (8 categories — pool or BYOK/failover), and Platform Brokered (3 categories — trading platforms, market data/news, prime A-book liquidity).",
          "Use the Rollout Wave dropdown (All Waves, Wave 1, Wave 2, Wave 3) and keyword search ('Filter 35 categories…') to isolate exact categories.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "35-Category BYOK Governance Matrix Filters",
        },
      },
      {
        stepNumber: 2,
        title: "Configure Starter, Growth & Enterprise tier access modes",
        viewId: "provider-pool",
        whereToClick: "SaaS Tier BYOK Governance Matrix table → Starter / Growth / Enterprise dropdowns",
        instructions: [
          "For each target category row, inspect its order index, wave badges (W1 / W2 / W3), provider count, failover group ID, and Ownership Model badge.",
          "Select the appropriate Tier Access Mode for Starter, Growth, and Enterprise: 'Disabled', 'Platform Pool Only', 'BYOK Allowed', or 'Pool + BYOK Failover'.",
          "Confirm the confirmation toast ('BYOK Tier Policy Updated') fires — each change immediately logs 'Updated BYOK tier policy' to the audit trail and broadcasts via pfaas-integrations-sync.",
        ],
        guardrailNote: "Use color cues to scan posture quickly: red=Disabled, amber=Platform Pool Only, blue=BYOK Allowed, green=Pool + BYOK Failover.",
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Tier Access Mode Controls per Category",
        },
      },
      {
        stepNumber: 3,
        title: "Grant an audited Per-Tenant BYOK Override",
        viewId: "provider-pool",
        whereToClick: "Overrides (N) button or Active Per-Tenant BYOK Exceptions → + Add Override",
        instructions: [
          "Click Overrides (N) in the matrix header (or + Add Override below the matrix) to open the override drawer.",
          "Select the target Tenant, choose the Category, and pick the overridden Access Mode (e.g., Pool + BYOK Failover for a Growth tenant needing custom PSP failover).",
          "Enter a clear justification in the Reason field — saving is blocked without an explicit audit reason.",
          "Submit to apply the exception instantly for that tenant without changing global plan defaults.",
        ],
        guardrailNote: "An empty audit justification triggers a destructive validation toast and blocks persistence.",
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Per-Tenant BYOK Override Drawer",
        },
      },
      {
        stepNumber: 4,
        title: "Review & revoke Active Per-Tenant BYOK Exceptions",
        viewId: "provider-pool",
        whereToClick: "Active Per-Tenant BYOK Exceptions card (below the 35-category matrix)",
        instructions: [
          "Audit the Active Per-Tenant BYOK Exceptions list regularly to spot expired enterprise trials or temporary waivers.",
          "Click the revoke/delete button on any exception that is no longer justified.",
          "Confirm the tenant reverts automatically to its SaaS tier matrix default and an audit entry is recorded.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Active Per-Tenant BYOK Exceptions",
        },
      },
    ],
  },
  {
    id: "fleet-byok-telemetry-dlq-zero-knowledge",
    category: "Integrations & Ecosystem",
    title: "Triage Fleet BYOK Adoption, Degraded Tenant Connectors & Zero-Knowledge Alerts",
    summary:
      "Monitor fleet-wide Pool vs. BYOK adoption across all 35 categories, track 24h HMAC-SHA256 webhook success rates and open DLQ counts, triage degraded tenant BYOK rails without ever accessing tenant secrets, and hand off platform webhook failures.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin", "Tenant Operator", "Support Agent"],
    requiredPermissions: ["platform.integrations.read", "platform.tenants.read"],
    guardrails: [
      "Zero-knowledge isolation: Super Admin staff never view, read, or request raw tenant API keys",
      "Notify Tenant Admin sends error codes, DLQ counts, and self-service rotation guidance only",
    ],
    outcome:
      "Degraded tenant BYOK integrations are triaged and escalated cleanly while maintaining strict cryptographic tenant isolation, and platform-level webhook issues are routed to Webhooks Diagnostics.",
    troubleshooting: [
      "If a degraded connector shows 'No failover active', prioritize alerting the tenant admin immediately because live trader checkouts, KYC checks, or emails on that rail are failing outright.",
      "If Notify Tenant Admin has already been sent, the button reads 'Notified · Re-Send' so operators can follow up without losing awareness of prior outreach.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review Fleet BYOK Telemetry KPIs",
        viewId: "integrations",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Integrations → Fleet BYOK Adoption & Webhook DLQ tab",
        instructions: [
          "Inspect the 4 top KPI cards on the default tab: Total Active Tenant Connectors (across 35 categories), Pool vs. BYOK Split % (with exact Pool/BYOK counts), 24h Webhook Success Rate (HMAC-SHA256 verified), and Open DLQ Items (plus count of degraded tenant rails).",
          "Flag any drop in 24h Webhook Success Rate or sudden spike in Open DLQ Items for immediate triage.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Fleet BYOK Adoption & Webhook DLQ KPIs",
        },
      },
      {
        stepNumber: 2,
        title: "Filter degraded tenant connectors & dispatch zero-knowledge alerts",
        viewId: "integrations",
        whereToClick: "Degraded & Failing Tenant BYOK Connectors table",
        instructions: [
          "Search by tenant name or error code ('Filter tenant or error…') and toggle severity pills: all, degraded, or error.",
          "Inspect each row's Tenant Tier, Provider & Mode (Tenant BYOK vs. Platform Pool), Diagnostic Error badge & summary, queued DLQ count, and Failover status ('Failover → <Target>' vs. 'No failover active').",
          "Click Notify Tenant Admin to dispatch a self-service remediation alert containing the error code and DLQ count (subsequent clicks show 'Notified · Re-Send').",
        ],
        guardrailNote: "Zero-knowledge secret boundary: NEVER ask a prop firm to paste raw API secrets or webhook signing keys into support tickets.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Degraded Tenant BYOK Connectors Table",
        },
      },
      {
        stepNumber: 3,
        title: "Analyze the 35-Category Pool vs. BYOK Adoption Breakdown",
        viewId: "integrations",
        whereToClick: "35-Category Pool vs. BYOK Fleet Adoption Breakdown grid (below the issues table)",
        instructions: [
          "Scan each category card showing catalog provider count, % BYOK badge, dual-color progress bar (emerald=Pool, sky=BYOK), and exact Pool vs. BYOK tenant counts.",
          "Identify high-BYOK categories where tenants need stronger webhook documentation or high-Pool categories approaching wholesale rate limits.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "35-Category Pool vs. BYOK Adoption Grid",
        },
      },
      {
        stepNumber: 4,
        title: "Hand off platform-level webhook anomalies to Webhooks",
        viewId: "webhooks",
        whereToClick: "Integrations header → Webhooks button",
        instructions: [
          "Click Webhooks in the top-right action bar to open the outbound registry and External Provider Webhook Diagnostics & DLQ Replay table.",
          "Verify whether the degraded tenant rail corresponds to an upstream provider HMAC mismatch or quarantined DLQ failure contract.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "Webhooks Registry & DLQ Replay Handoff",
        },
      },
    ],
  },
  {
    id: "provider-webhook-dlq-hmac-replay",
    category: "Integrations & Ecosystem",
    title: "Diagnose Inbound Provider Webhooks, Verify HMAC-SHA256 Secrets & Replay Quarantined DLQ Events",
    summary:
      "Manage outbound webhook subscriptions and signing secrets, triage the 6 inbound external provider webhook failure contracts (Sumsub, Riseworks, BridgerPay, Ethoca RDR, MT5 Bridge, DocuSign), test rotated HMAC-SHA256 signatures, and replay quarantined DLQ events chronologically.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.integrations.manage", "platform.security.read"],
    guardrails: [
      "Signing secrets remain masked (whsec_••••) until explicitly toggled with Reveal",
      "Delete Endpoint requires AlertDialog confirmation and stops deliveries permanently",
      "Replay reconciles events chronologically after HMAC signature verification",
    ],
    outcome:
      "Outbound webhook endpoints remain healthy with verified signing secrets, inbound HMAC mismatches are diagnosed safely, and quarantined DLQ events are replayed in strict chronological sequence.",
    troubleshooting: [
      "If Replay All Quarantined is disabled, verify that Quarantined DLQ count is > 0 (events already marked 'replayed' are skipped automatically).",
      "When diagnosing an HMAC FAIL (401) event, paste the newly rotated secret into the Live HMAC-SHA256 Secret Rotation & Signature Verifier before replaying.",
      "Always inspect the Normalized PFaaS State Diff prior to replaying payment or KYC callbacks to confirm downstream tenant state matches expectations.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Register, inspect & manage outbound webhook endpoints",
        viewId: "webhooks",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Webhooks",
        instructions: [
          "Review the 4 KPIs (Endpoints, Active, Failing, Avg Success Rate) and filter the table using search plus All / Active / Paused / Failing buttons.",
          "Click + Add Endpoint to register a new endpoint (Name, Endpoint URL, comma-separated Events, Tenant) — a signing secret is auto-generated on creation.",
          "Click any row (or Inspect) to open the Endpoint Inspector sheet: toggle Reveal/Hide or Copy on the Signing secret (whsec_••••), edit URL/events, click Send Test, review recent Endpoint Deliveries, Save Changes, or remove via Delete Endpoint (AlertDialog confirm).",
          "Use inline Test, Pause, Resume, Retry, and Show/Hide Delivery Log buttons for rapid operations.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "Webhook Endpoint Registry & Inspector",
        },
      },
      {
        stepNumber: 2,
        title: "Triage the 6 inbound provider failure contracts",
        viewId: "webhooks",
        whereToClick: "External Provider Webhook Diagnostics & DLQ Replay card (lower section of Webhooks)",
        instructions: [
          "Scan the header badges showing live counts of Quarantined DLQ events and HMAC Mismatch events.",
          "Review each row covering the 6 external provider contracts: Sumsub, Riseworks, BridgerPay, Ethoca RDR, MT5 Bridge, and DocuSign.",
          "Inspect Failure Contract label, eventType, HMAC-SHA256 status pill (HMAC PASS vs. HMAC FAIL), HTTP code / latency (ms), and DLQ State (quarantined_dlq, replayed, etc.).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "External Provider Webhook Diagnostics & DLQ Table",
        },
      },
      {
        stepNumber: 3,
        title: "Inspect payloads & verify rotated HMAC-SHA256 secrets",
        viewId: "webhooks",
        whereToClick: "Diagnostics row → Inspect Payload button",
        instructions: [
          "Open the DLQ Payload & HMAC Inspector dialog to review Cross-App UI Surface Impact and Recommended Recovery notes.",
          "Compare the Raw Inbound JSON Payload side-by-side with the Normalized PFaaS State Diff.",
          "Under Live HMAC-SHA256 Secret Rotation & Signature Verifier, paste the rotated signing secret to compute and confirm the live HMAC seal (computeWebhookHmacSeal / verifyWebhookHmacSignature).",
        ],
        guardrailNote: "Never replay an HMAC FAIL (401) event until you have confirmed the sender's rotated signing secret matches the expected signature seal.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "DLQ Payload & Live HMAC-SHA256 Verifier Dialog",
        },
      },
      {
        stepNumber: 4,
        title: "Replay single or all quarantined DLQ events chronologically",
        viewId: "webhooks",
        whereToClick: "Inspect Payload dialog → Replay Event Chronologically · OR header → Replay All Quarantined (N)",
        instructions: [
          "For targeted recovery, click Replay inside the row (or Replay Event Chronologically in the inspector dialog) to re-verify HMAC and reconcile state in order.",
          "For multi-event outages, click Replay All Quarantined (N) in the card header to drain every quarantined event sequentially.",
          "Confirm the Quarantined DLQ badge clears to 0 and affected rows update to 'replayed'.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "Chronological DLQ Replay Complete",
        },
      },
    ],
  },
  {
    id: "platform-connectors-marketplace-custom-rest",
    category: "Integrations & Ecosystem",
    title: "Manage Platform Connectors, Marketplace Catalog Assignments, App Review Pipeline & Custom REST Integrations",
    summary:
      "Configure, connect/disconnect, ping-test, and retry sync on platform connectors, assign Marketplace catalog apps (Klaviyo, Meta CAPI, Persona, Stripe, MT5 Bridge) to tenants, register custom REST/webhook integrations, and vet third-party app submissions across manifest diffs, sandbox checks, security questionnaires, and staged rollouts.",
    estimatedTime: "7–10 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.integrations.manage", "platform.marketplace.manage"],
    guardrails: [
      "Disconnect requires AlertDialog confirmation and logs a warning audit event",
      "Publish requires review gate clearance (manifest diff, sandbox tests, security verdict)",
      "Staged rollout ramps safely across 5% → 10% → 25% → 50% → 100%",
    ],
    outcome:
      "Platform connectors are verified healthy via HTTP 200 latency pings, marketplace apps are assigned strictly to eligible tenants, custom REST integrations are registered, and third-party submissions pass security/sandbox gates before rollout.",
    troubleshooting: [
      "If Test Connection shows spinning status longer than expected, wait for the 600ms mock latency check to return HTTP 200 and update lastSync.",
      "In Marketplace App Review Pipeline, check the 'Review gate' column before clicking Publish — blocked submissions display the first failing gate reason and require sandbox/security clearance first.",
      "Use Rollback on any published app row to revert cleanly to the previous publishedVersion if a regression surfaces mid-ramp.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Configure, connect, ping-test & retry platform connectors",
        viewId: "integrations",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Integrations → Platform Connectors (N) tab",
        instructions: [
          "Switch to the Platform Connectors tab to inspect KPIs (Total Integrations, Connected, Errors / Degraded, Categories).",
          "Click Configure on a connector card to edit its config key-value pairs and click Save to persist and audit-log.",
          "Use Connect to activate a disconnected connector, or Disconnect (confirmed via AlertDialog) to pause it cleanly.",
          "Click Test Connection to run a live ping (logs HTTP 200 latency ms and updates lastSync), or click Retry Sync on errored connectors to restore healthy status.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Platform Connectors Lifecycle Controls",
        },
      },
      {
        stepNumber: 2,
        title: "Assign Marketplace catalog apps to eligible prop firms",
        viewId: "integrations",
        whereToClick: "Integrations header → Marketplace catalog toggle button",
        instructions: [
          "Click Marketplace catalog in the page header to expand tenant-assignable catalog apps (Klaviyo, Meta CAPI, Persona, Stripe, MT5 Bridge).",
          "Review requested scopes and eligible SaaS plans for each app card.",
          "Click Assign to tenants (or Manage assignment), check the target prop firms, and confirm to persist and log integration.assigned.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Marketplace Catalog Tenant Assignment",
        },
      },
      {
        stepNumber: 3,
        title: "Register a custom REST / webhook integration",
        viewId: "integrations",
        whereToClick: "Integrations header → + Add custom button",
        instructions: [
          "Click + Add custom in the page header to open the registration dialog.",
          "Enter Name, select Category, provide a concise Description, and paste the Endpoint URL.",
          "Submit to register the custom connector (logs integration.custom_added) and immediately run Test Connection from its card.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Add Custom REST/Webhook Integration",
        },
      },
      {
        stepNumber: 4,
        title: "Vet third-party submissions in Marketplace App Review Pipeline",
        viewId: "marketplace-review",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Marketplace Review → click app name or Detail",
        instructions: [
          "Review the 4 queue metrics (submitted, in review, needs info, published) and click any app row (or Detail) to open the submission detail drawer.",
          "Tab 1 (Manifest diff): inspect added, removed, and changed keys between incoming version and publishedVersion.",
          "Tab 2 (Sandbox): verify pass/fail/pending statuses across the sandbox test checklist and trigger re-runs if needed.",
          "Tab 3 (Security): review answered security questionnaire items and record the reviewer verdict.",
          "Tab 4 (Rollout) & Tab 5 (Activity): configure staged rollout % (5%, 10%, 25%, 50%, 100%) and inspect history.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/marketplace-review.png",
          alt: "Marketplace App Review Pipeline Detail Drawer",
        },
      },
      {
        stepNumber: 5,
        title: "Publish, request info, suspend, revoke or roll back",
        viewId: "marketplace-review",
        whereToClick: "Marketplace Review row actions (Publish / Needs info / Suspend / Revoke / Rollback)",
        instructions: [
          "Confirm the Review gate column reads 'clear' before clicking Publish and picking the initial rollout % (e.g., 25%).",
          "Use Needs info on submitted apps missing manifest justification or security answers.",
          "For live issues on published apps, use Suspend (temporary pause), Revoke (permanent removal), or Rollback (revert to last known good version).",
        ],
        guardrailNote: "Revoke and Rollback actions persist immediately in pfaas:platform-admin:marketplace and write audit records.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/marketplace-review.png",
          alt: "Marketplace Publish, Revoke & Rollback Actions",
        },
      },
    ],
  },
  {
    id: "payments-payouts-fraud-treasury-integrations",
    category: "Billing & Payouts",
    title: "Configure Payments, Payout Rails, Checkout Presets, Fraud/RDR & Crypto Treasury Integrations (Pillar 1 — 56 Providers)",
    summary:
      "End-to-end guide for Pillar 1 (Payments, Payouts, Treasury & Fraud — 56 canonical Hybrid Pool/BYOK providers): unlock categories and failover cascades, provision 7 checkout payment rails and presets per tenant, govern PSP locks and access requests, and monitor payout rail health, VAMP/ECP reserves, and Fireblocks/MPC crypto treasury.",
    estimatedTime: "7–10 min",
    requiredRoles: ["Super Admin", "Billing Admin", "Risk Officer"],
    requiredPermissions: ["platform.billing.manage", "payout.read", "platform.tenants.manage"],
    guardrails: [
      "Platform Lock overrides tenant checkout toggles for compliance-mandated rails",
      "All 4 Pillar 1 categories are Hybrid Pool/BYOK supporting seamless failover cascades",
      "Every preset apply, lock, and request decision writes an audit trail record",
    ],
    outcome:
      "Prop firms accept trader challenge payments across approved PSP/APM rails, payout disbursements remain monitored across failover groups, chargeback ratios stay under VAMP thresholds, and MPC stablecoin treasury float is verified.",
    troubleshooting: [
      "If a tenant reports a provisioned payment rail is still hidden from traders, check both columns in Checkout Payment Methods: Platform Provisioned AND Firm Enabled for Traders.",
      "Applying a regional checkout preset replaces a tenant's rail configuration in bulk — review the confirmation toast and audit severity ('warning') before proceeding on live tenants.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Govern Pillar 1 Hybrid Pool/BYOK categories & failover groups",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Analytics, Content & Docs → Provider Pool → Payments/Payouts/Fraud (4) pillar pill",
        instructions: [
          "Click the Payments, Payouts, Treasury & Fraud pillar pill to isolate all 4 Hybrid Pool/BYOK categories (56 canonical providers):",
          "• payment_gateways_apms (24 providers · Failover: checkout_cascade)\n• payout_rails_treasury (20 providers · Failover: payout_disbursement)\n• fraud_chargeback (7 providers · Failover: fraud_screening)\n• corporate_treasury_etl (5 providers · Failover: treasury_fx_hedge)",
          "Set each category's tier mode (typically Pool + BYOK Failover for Growth/Enterprise) and grant per-tenant exceptions only with audit reasons.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Pillar 1 Payments, Payouts & Fraud Categories",
        },
      },
      {
        stepNumber: 2,
        title: "Provision 7 checkout rails & apply regional presets",
        viewId: "tenant-checkout-methods",
        queryParams: { tenantId: "tenant-alpha" },
        whereToClick: "Sidebar → Tenants & Channels → Checkout Payment Methods",
        instructions: [
          "Select the target prop firm and review KPIs (Provisioned, Firm Active, Firm Disabled, Locked).",
          "Inspect all 7 supported rails: CARD, CRYPTO, PAYPAL, SKRILL, WALLET (Apple/Google Pay), WIRE (Bank Transfer), and APM (Local APM).",
          "To configure quickly for a region/profile, pick a preset (e.g., global-standard) and click Apply Preset (logs checkout_method.preset_applied).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-checkout-methods.png",
          alt: "Tenant Checkout Payment Methods & Presets",
        },
      },
      {
        stepNumber: 3,
        title: "Edit PSP fees/limits, lock rails & decide access requests",
        viewId: "tenant-checkout-methods",
        queryParams: { tenantId: "tenant-alpha" },
        whereToClick: "Checkout rail row → Edit / Lock · Access Requests queue",
        instructions: [
          "Open any rail's configuration dialog to assign PSP processor, live/sandbox environment, fee %, fixed fee, USD min/max limits, supported currencies, and mandatory KYC gate.",
          "Toggle Platform Lock to freeze a rail either active (policy-mandated) or disabled (compliance block) so the tenant cannot override it.",
          "Review incoming prop firm payment method access requests and click Approve or Decline with audit logging.",
        ],
        guardrailNote: "Locking a rail prevents the tenant admin from toggling it inside Prop Firm Admin until unlocked.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-checkout-methods.png",
          alt: "PSP Config Dialog, Lock Overrides & Requests",
        },
      },
      {
        stepNumber: 4,
        title: "Monitor payout rail uptime & latency",
        viewId: "payout-provider-health",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Provider Health",
        instructions: [
          "Check real-time health, success rate, settlement latency, and error spikes across Riseworks, Wise, Crypto Rails, Skrill, and bank wire corridors.",
          "If a rail degrades, trip its breaker in Provider Registry so payouts cascade automatically to secondary disbursement rails.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-provider-health.png",
          alt: "Payout Provider Health Dashboard",
        },
      },
      {
        stepNumber: 5,
        title: "Audit Visa VAMP, Ethoca/Verifi RDR & reserve holds",
        viewId: "fleet-vamp-reserves",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → VAMP & Reserves",
        instructions: [
          "Monitor fleet chargeback/fraud ratios against Visa VAMP/ECP thresholds and confirm Ethoca/Verifi RDR alert integrations are catching disputes pre-chargeback.",
          "Inspect rolling reserve balances held per tenant/PSP to cover elevated dispute exposure.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/fleet-vamp-reserves.png",
          alt: "Fleet VAMP, RDR & Reserve Monitoring",
        },
      },
      {
        stepNumber: 6,
        title: "Verify MPC / Fireblocks stablecoin treasury float",
        viewId: "crypto-treasury-monitor",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Crypto Treasury Monitor",
        instructions: [
          "Verify hot/warm MPC wallet float, stablecoin liquidity across chains, and pending settlement commitments covering approved crypto payouts.",
          "Escalate low-float alerts before batch payout windows open to prevent insufficient-float payout failures.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/crypto-treasury-monitor.png",
          alt: "Crypto Treasury & MPC Float Monitor",
        },
      },
    ],
  },
  {
    id: "kyc-kyt-esign-tax-privacy-integrations",
    category: "Risk, Compliance & Security",
    title: "Configure KYC/AML, On-Chain Crypto KYT, E-Sign/Tax & Privacy/Sanctions Integrations (Pillar 5 — 30 Providers)",
    summary:
      "Configure all 4 Pillar 5 compliance categories (30 canonical providers): assign KYC waterfall vendors during tenant Go-Live, tune Chainalysis/TRM Labs KYT auto-quarantine scores and cooldown windows, quarantine risky wallets, enforce DSAR legal holds, and audit zero-secret compliance credentials.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin", "Security Officer", "Compliance Reviewer"],
    requiredPermissions: ["platform.tenants.manage", "platform.audit.read", "platform.provider-registry.read"],
    guardrails: [
      "KYT risk scores ≥ threshold auto-quarantine destination wallets before Fireblocks signing",
      "Mandatory cooldown locks newly whitelisted stablecoin addresses before withdrawal",
      "esign_tax is Pure BYOK so legal agreements always execute under the tenant's own account",
    ],
    outcome:
      "Every tenant enforces automated KYC waterfalls, on-chain KYT sanctions checks, tenant-owned e-signature/tax workflows, and GDPR/CCPA DSAR deletion holds with auditable provider fingerprints.",
    troubleshooting: [
      "If a tenant cannot switch e-sign providers into the shared platform pool, confirm esign_tax is correctly flagged as Pure BYOK in the 35-category matrix.",
      "When clearing a quarantined wallet in Crypto KYT Governance, its risk score drops to ≤12 — verify offline Chainalysis/TRM compliance clearance notes first.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review Pillar 5 ownership models & failover chains",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Analytics, Content & Docs → Provider Pool → KYC/KYT/Tax/Privacy (4) pillar pill",
        instructions: [
          "Click the KYC, KYT, Tax & Privacy pillar pill to view all 4 categories (30 providers):",
          "• kyc_kyb_aml (13 providers · Hybrid Pool/BYOK · Failover: kyc_waterfall)\n• crypto_kyt (4 providers · Hybrid Pool/BYOK · Failover: kyt_screening)\n• esign_tax (7 providers · Pure BYOK)\n• privacy_sanctions_compliance (6 providers · Hybrid Pool/BYOK · Failover: sanctions_continuous)",
          "Confirm Starter/Growth/Enterprise tier modes match compliance policy and grant BYOK exceptions where enterprise firms bring Sumsub/Veriff/DocuSign contracts.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Pillar 5 KYC, KYT, Tax & Privacy Matrix",
        },
      },
      {
        stepNumber: 2,
        title: "Assign KYC waterfall provider in Go-Live Wizard Step 3",
        viewId: "go-live-wizard",
        whereToClick: "Sidebar → Tenants & Channels → Go-Live Wizard → Step 3 (KYC & Verification)",
        instructions: [
          "Select the onboarding tenant and advance to Step 3 to assign its primary KYC/KYB verification provider (e.g., Sumsub, Persona, Veriff, Onfido).",
          "Verify document checks, sanctions screening, and fallback waterfall posture before advancing to connectors and Go-Live activation.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/go-live-wizard.png",
          alt: "Go-Live Wizard Step 3 KYC Provider Selection",
        },
      },
      {
        stepNumber: 3,
        title: "Configure Chainalysis & TRM Labs KYT thresholds",
        viewId: "crypto-kyt-governance",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Crypto KYT Governance → Thresholds card",
        instructions: [
          "Review the 3 KPIs: Whitelisted Addresses, 24h Cooldown Active, and Quarantined / Blocked.",
          "Set Auto-Quarantine KYT Score (≥) (default 35) — any destination wallet scoring at or above this threshold blocks automatically prior to Fireblocks signing.",
          "Set Whitelist Cooldown (Hours) (default 24h) for newly added stablecoin withdrawal addresses and click Save KYT Governance Policy.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/crypto-kyt-governance.png",
          alt: "Crypto KYT Governance Thresholds",
        },
      },
      {
        stepNumber: 4,
        title: "Quarantine or clear monitored stablecoin destination wallets",
        viewId: "crypto-kyt-governance",
        whereToClick: "Monitored Stablecoin Destination Wallets table",
        instructions: [
          "Inspect each wallet's Label & Chain, Address, KYT Risk Score, and Status (active, cooldown, blocked).",
          "Click Quarantine on any address showing OFAC, mixer, or elevated illicit exposure to block all stablecoin payout dispatches immediately.",
          "Only after documented compliance review, click Approve/Clear to restore an address to active whitelisted status.",
        ],
        guardrailNote: "Every wallet quarantine/clear logs an audit record via writeArchetypeOpsState naming the operator.",
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/crypto-kyt-governance.png",
          alt: "Monitored Stablecoin Wallet Quarantine Controls",
        },
      },
      {
        stepNumber: 5,
        title: "Sync GDPR/CCPA DSAR deletion & legal hold workflows",
        viewId: "dsar-legal-hold",
        whereToClick: "Sidebar → Fleet Risk & Compliance → DSAR & Legal Hold",
        instructions: [
          "Track active Data Subject Access Requests and Legal Holds across connected KYC, e-sign, CRM, and archival providers.",
          "Confirm legal holds suspend automated deletion jobs across external processors until compliance releases the case.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/dsar-legal-hold.png",
          alt: "DSAR & Legal Hold External Sync",
        },
      },
      {
        stepNumber: 6,
        title: "Audit KYC/e-sign credential fingerprints & breaker posture",
        viewId: "provider-registry",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Provider Registry",
        instructions: [
          "Filter by kyc_aml or esign_tax in the Two-Tier Control Plane and Master Pooled Credential Vault.",
          "Verify healthy latency, zero unexpected error spikes, current key fingerprints, and healthy circuit breakers across all compliance vendors.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/provider-registry.png",
          alt: "KYC & E-Sign Credential Fingerprint Audit",
        },
      },
    ],
  },
  {
    id: "trading-bridges-prime-comms-crm-sso-storefront-integrations",
    category: "Trading Infra & Terminals",
    title: "Configure Trading Bridges/Prime A-Book, Comms/AI/Voice, CRM/Ads/Affiliates, Cloud/SSO/SIEM & Storefronts/LMS Integrations (Pillars 2, 3, 4, 6 & 7 — 204 Providers)",
    summary:
      "Operational map and setup guide spanning the remaining 5 pillars (27 categories, 204 canonical providers): Platform-Brokered trading bridges/feeds/prime A-book (Pillar 3), Pure BYOK comms/AI/voice (Pillar 4), CRM/ads/affiliates/community/NPS (Pillar 2), cloud/ERP/SSO/KMS/SIEM/DNS/FX/status/wikis (Pillar 6), and storefronts/LMS/gamification/mobile IAP (Pillar 7).",
    estimatedTime: "7–10 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.infra.manage", "platform.integrations.read", "platform.tenants.manage"],
    guardrails: [
      "Trading Platforms, Market Data/News, and Prime A-Book are Platform Brokered (no tenant raw manager keys)",
      "All 24 Pure BYOK categories isolate tenant credentials under zero-knowledge boundaries",
      "Bridge failover changes require 2FA + audit reason",
    ],
    outcome:
      "All 204 infrastructure, communications, growth, cloud/security, and storefront providers are governed under the correct ownership model, bridge clusters stay healthy, channel quotas align with entitlements, and tenant connectors pass health checks.",
    troubleshooting: [
      "For Pillar 3 trading_platforms, market_data_news, and prime_liquidity_abook, prop firms cannot bypass the Platform Brokered layer with raw manager credentials — configure routing inside Trading Servers & Bridges instead.",
      "If a tenant reports blocked outbound email/SMS/WhatsApp despite healthy BYOK keys, verify their send quotas and channel flags in Tenant Channel Entitlements.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Govern Pillar 3: Trading Bridges, Market Data, Prime A-Book & Journaling (45 providers)",
        viewId: "provider-pool",
        whereToClick: "Sidebar → Analytics, Content & Docs → Provider Pool → Trading/Feeds/Journaling (4) pillar pill",
        instructions: [
          "Click the Trading Bridges, Prime A-Book & Feeds pillar pill to govern its 4 categories (45 providers):",
          "• trading_platforms (23 providers · Platform Brokered)\n• market_data_news (10 providers · Platform Brokered · Failover: market_data_primary)\n• prime_liquidity_abook (6 providers · Platform Brokered · Failover: abook_liquidity_router)\n• journaling_copy_trading (6 providers · Hybrid Pool/BYOK)",
          "Confirm Platform Brokered tiers remain restricted from raw tenant key entry while Hybrid journaling/copy-trading follows plan rules.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Pillar 3 Trading Bridges & Prime A-Book Categories",
        },
      },
      {
        stepNumber: 2,
        title: "Verify live Trading Servers, Liquidity Bridges & Cluster Telemetry",
        viewId: "broker-servers",
        whereToClick: "Sidebar → Trading Infra & Releases → Trading Servers & Bridges",
        instructions: [
          "Validate heartbeat latency, order routing health, and active LP routes across MT4/MT5, cTrader, DXTrade, and TradeLocker servers.",
          "Execute failover only through SensitiveActionDialog (2FA OTP + typed reason) when primary bridges degrade.",
        ],
        guardrailNote: "Bridge failover enforces 2FA step-up and records an immutable audit reason.",
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/broker-servers.png",
          alt: "Trading Servers & Liquidity Bridges",
        },
      },
      {
        stepNumber: 3,
        title: "Inspect Bridge Cluster Telemetry & sync health",
        viewId: "bridge-cluster-telemetry",
        whereToClick: "Sidebar → Trading Infra & Releases → Bridge Cluster Telemetry",
        instructions: [
          "Monitor cluster throughput, queue lag, symbol feed drops, and node saturation across regional bridge clusters.",
          "Confirm zero sustained lag spikes after onboarding a new firm or altering market_data_primary routing.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/bridge-cluster-telemetry.png",
          alt: "Bridge Cluster Telemetry",
        },
      },
      {
        stepNumber: 4,
        title: "Govern Pillars 2, 4, 6 & 7 Pure BYOK Categories (159 providers)",
        viewId: "provider-pool",
        whereToClick: "Provider Pool → Pure BYOK (24) filter pill + Pillar pills",
        instructions: [
          "Filter by Pure BYOK (24) and step through the remaining 4 operational pillars (all tenant-owned credentials):",
          "• Pillar 4 — Comms, Support, AI & Voice (43): transactional_email [13], sms_whatsapp_push [9], helpdesk_live_chat [7], ai_support_voice [8], telephony_video_interviews [6] (failover groups: email_outbound, messaging_alerts, ai_llm_failover, video_interview_rooms).",
          "• Pillar 2 — CRM, Ads, Creators, NPS & Community (48): crm_automation [11], ads_analytics [9], affiliate_tracking [7], reviews_social_proof [4], community_bots [6], creators_payout_cards [6], surveys_nps_heatmaps [5].",
          "• Pillar 6 — Cloud, DNS, Status, Ops, ERP & FX (44): accounting_erp_bi [6], sso_kms_siem [11], dns_waf_links [6], cloud_storage_media [6], localization_fx_rates [5], status_pages_uptime [5], internal_ops_wikis [5] (failover groups: edge_dns_failover, archival_vault, fx_rate_feed, uptime_incident_bus).",
          "• Pillar 7 — Storefronts, Mobile IAP, LMS & Loyalty (24): storefronts_subscriptions [7], trader_lms_coaching [6], gamification_referrals [5], mobile_attribution_iap [6].",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/provider-pool.png",
          alt: "Pure BYOK Categories Across Pillars 2, 4, 6 & 7",
        },
      },
      {
        stepNumber: 5,
        title: "Align outbound messaging quotas in Tenant Channel Entitlements",
        viewId: "tenant-channel-entitlements",
        whereToClick: "Sidebar → Analytics, Content & Docs → Tenant Channel Entitlements",
        instructions: [
          "Confirm each tenant's enabled email, SMS, WhatsApp, push, and voice entitlements align with Pillar 4 BYOK policies and shared-pool caps.",
          "Resolve quota exhaustion blocks before advising tenants to rotate ESP/SMS provider keys.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/tenant-channel-entitlements.png",
          alt: "Tenant Channel Entitlements & Quotas",
        },
      },
      {
        stepNumber: 6,
        title: "Confirm fleet connector adoption & zero-knowledge health",
        viewId: "integrations",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Integrations → Fleet BYOK Adoption & Webhook DLQ",
        instructions: [
          "Verify healthy connector ratios across all 35 categories in the Adoption Breakdown grid and zero unacknowledged degraded alerts in the issues table.",
          "Switch to Platform Connectors to confirm shared platform connectors (Klaviyo, Meta CAPI, Stripe, MT5 Bridge) pass Test Connection pings.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/integrations.png",
          alt: "Fleet BYOK Adoption & Connector Health Check",
        },
      },
    ],
  },
];
