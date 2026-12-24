import type { UserFlowGuide } from "./user-guide-flows";

/**
 * Extended Operational User-Flow Guides (15 additional runbooks)
 * bringing total coverage to 29 flows and 147 / 147 registered views.
 */
export const EXTENDED_USER_FLOW_GUIDES: UserFlowGuide[] = [
  {
    id: "daily-command-center-triage",
    category: "Governance & Operations",
    title: "Run Daily Command Center Triage & Cross-Tenant Support",
    summary:
      "Start every shift with the executive overview, inspect live service availability, clear pending operator tasks, monitor SLA-aging cross-tenant queues, review read-only support escalations, and query the AI Task Copilot.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Tenant Operator", "Support Agent"],
    requiredPermissions: [
      "platform.operations.read",
      "platform.queues.read",
      "platform.support-assist.read",
    ],
    guardrails: ["Read-only support ticket boundary", "Permission-scoped navigation shortcuts"],
    outcome:
      "High-priority incidents, overdue queues, and escalated tenant tickets are triaged cleanly and routed to the right owner or action console.",
    troubleshooting: [
      "platform-overview is an exact alias for super-overview; both render the same 3-tab executive landing console.",
      "Support Assist is intentionally read-only — ticket replies and resolutions stay inside each firm's Prop Admin console.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review executive alerts & fleet KPIs",
        viewId: "super-overview",
        whereToClick: "Sidebar → Command Center → Overview",
        instructions: [
          "Scan the Priority & Triage, Fleet & Revenue, and Governance & Activity tabs for urgent alerts.",
          "Check pending Maker-Checker approvals, open incidents, and live revenue/payout velocity.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/super-overview.png",
          alt: "Platform Overview",
        },
      },
      {
        stepNumber: 2,
        title: "Confirm alias route parity (Platform Overview)",
        viewId: "platform-overview",
        whereToClick: "Deep link /?view=platform-overview",
        instructions: [
          "Note that legacy bookmarks pointing to ?view=platform-overview resolve seamlessly to the live super-overview dashboard.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/platform-overview.png",
          alt: "Platform Overview Alias",
        },
      },
      {
        stepNumber: 3,
        title: "Check live availability in Operations Home",
        viewId: "platform-operations",
        whereToClick: "Sidebar → Command Center → Operations Home",
        instructions: [
          "Review live service availability cards, operational alerts, and cross-tenant backlog indicators.",
          "Click any degraded signal to jump directly to System Health, Incidents, or Jobs Dashboard.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/platform-operations.png",
          alt: "Operations Home",
        },
      },
      {
        stepNumber: 4,
        title: "Process Pending Tasks & Cross-Tenant Queues",
        viewId: "pending-tasks",
        whereToClick: "Sidebar → Command Center → Pending Tasks",
        instructions: [
          "Work through assigned reviews, click Queue task to log follow-ups, or use Mark all reviewed once triaged.",
          "Open each linked console (Approval Center, Incident Center, Jobs Dashboard) directly from the row.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/pending-tasks.png",
          alt: "Pending Tasks",
        },
      },
      {
        stepNumber: 5,
        title: "Inspect SLA-aging backlogs across all firms",
        viewId: "cross-tenant-queues",
        whereToClick: "Sidebar → Trading Infra & Releases → Cross-Tenant Queues",
        instructions: [
          "Compare KYC, risk, payout, and support queue depths across every prop firm.",
          "Select any tenant row to inspect SLA aging, escalate delays, or click Export CSV for standup reporting.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/cross-tenant-queues.png",
          alt: "Cross-Tenant Queues",
        },
      },
      {
        stepNumber: 6,
        title: "Triage read-only tenant escalations in Support Assist",
        viewId: "support-assist",
        whereToClick: "Sidebar → Command Center → Support Assist",
        instructions: [
          "Filter cross-tenant tickets by firm, status, or severity; click Refresh for latest updates or Clear filters to reset.",
          "Use Tenant View-As when deeper read-only reproduction is needed.",
        ],
        guardrailNote: "Support Assist never modifies tenant tickets directly — firm replies stay inside Prop Admin.",
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/support-assist.png",
          alt: "Support Assist",
        },
      },
      {
        stepNumber: 7,
        title: "Ask the AI Task Copilot for guided lookups",
        viewId: "ai-copilot",
        whereToClick: "Sidebar → Command Center → AI Task Copilot (or Topbar Sparkles / ⌘J)",
        instructions: [
          "Switch across AI Chat, Fleet metrics, System alerts, and Tenant review tabs.",
          "Click any recommended destination link — all 25 platform_admin user stories resolve to live views.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/ai-copilot.png",
          alt: "Platform AI Task Copilot",
        },
      },
    ],
  },
  {
    id: "manage-background-jobs",
    category: "Governance & Operations",
    title: "Monitor, Run & Retry Background Jobs",
    summary:
      "Inspect scheduler status, diagnose failed jobs, trigger manual runs safely under platform.jobs.manage RBAC, pause/resume/retry jobs with 2FA verification, and confirm execution inside the audit log.",
    estimatedTime: "3–5 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.jobs.read", "platform.jobs.manage", "platform.audit.read"],
    guardrails: ["Run Now disabled without platform.jobs.manage", "2FA OTP on pause, retry, resume, and retry-all"],
    outcome:
      "Failed background jobs recover cleanly, manual runs execute under least-privilege RBAC, and every intervention is logged.",
    troubleshooting: [
      "If the Run Now button is disabled, verify your operator role includes platform.jobs.manage.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Inspect scheduler status & trigger Run Now / Retry",
        viewId: "jobs-dashboard",
        whereToClick: "Sidebar → Command Center → Jobs",
        instructions: [
          "Review scheduler uptime, failed counts, and last run timestamps across cron/worker jobs.",
          "Click Run Now to dispatch an immediate execution (requires platform.jobs.manage).",
          "Use Pause, Resume, Retry, or Retry-all on failed queues — each confirms via 2FA OTP.",
        ],
        guardrailNote: "Run Now checks can('platform.jobs.manage', user); pause/retry/resume/retry-all require 2FA.",
        screenshot: {
          src: "/user-guide/screenshots/01-command-center/jobs-dashboard.png",
          alt: "Jobs Dashboard",
        },
      },
      {
        stepNumber: 2,
        title: "Verify downstream queue recovery",
        viewId: "cross-tenant-queues",
        whereToClick: "Sidebar → Trading Infra & Releases → Cross-Tenant Queues",
        instructions: [
          "Confirm affected KYC, risk, or payout backlogs begin draining after the retried job finishes.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/cross-tenant-queues.png",
          alt: "Cross-Tenant Queues",
        },
      },
      {
        stepNumber: 3,
        title: "Confirm job interventions in Platform Audit Log",
        viewId: "platform-audit",
        whereToClick: "Sidebar → Trading Infra & Releases → Platform Audit",
        instructions: [
          "Filter audit events for job actions to verify actor, target job ID, and timestamp.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/platform-audit.png",
          alt: "Platform Audit Log",
        },
      },
    ],
  },
  {
    id: "tenant-migration-health-benchmarking",
    category: "Onboarding & Provisioning",
    title: "Oversee Tenant Migrations, Adoption, Health & Benchmarking",
    summary:
      "Track legacy prop-firm data migrations without exposing trader PII, identify adoption drop-offs, triage at-risk tenant health scores, and benchmark firms against plan-tier industry bars.",
    estimatedTime: "5–7 min",
    requiredRoles: ["Super Admin", "Tenant Operator"],
    requiredPermissions: ["platform.tenants.manage", "platform.tenants.read"],
    guardrails: ["Reconciliation summaries mask trader-level PII", "Health flags feed churn workflows"],
    outcome:
      "Migrating firms reconcile accurately, low-adoption modules get targeted enablement, and at-risk tenants are caught before churning.",
    troubleshooting: [
      "Pair low Tenant Health scores directly with Churn Prevention (?view=churn-prevention) to send retention outreach.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Verify migration readiness & reconciliation",
        viewId: "migration-oversight",
        whereToClick: "Sidebar → Tenants & Channels → Migration Oversight",
        instructions: [
          "Review legacy data import stages (accounts, balances, trades, payout history) per migrating tenant.",
          "Inspect reconciliation variance summaries without viewing trader-level private data.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/migration-oversight.png",
          alt: "Migration Oversight",
        },
      },
      {
        stepNumber: 2,
        title: "Analyze module activation in Adoption Funnel",
        viewId: "adoption-funnel",
        whereToClick: "Sidebar → Tenants & Channels → Adoption Funnel",
        instructions: [
          "Inspect invited → engaged conversion percentages and enablement velocity per module.",
          "Flag drop-off stages for onboarding follow-up.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/adoption-funnel.png",
          alt: "Adoption Funnel",
        },
      },
      {
        stepNumber: 3,
        title: "Triage at-risk firms in Tenant Health",
        viewId: "tenant-health",
        whereToClick: "Sidebar → Tenants & Channels → Tenant Health",
        instructions: [
          "Review health distribution across uptime, billing standing, payout SLA, and operational signals.",
          "Click any amber/red firm to drill into Tenant Detail before issues escalate.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-health.png",
          alt: "Tenant Health",
        },
      },
      {
        stepNumber: 4,
        title: "Benchmark KPIs vs. plan tier & industry",
        viewId: "tenant-benchmarking",
        whereToClick: "Sidebar → Tenants & Channels → Benchmarking",
        instructions: [
          "Switch between Comparison and Trend tabs to evaluate pass rates, payout ratios, ARPU, and retention cohorts against tier bars.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-benchmarking.png",
          alt: "Tenant Performance Benchmarking",
        },
      },
    ],
  },
  {
    id: "configure-plans-tax-financials-churn",
    category: "Billing & Payouts",
    title: "Configure SaaS Plans, Currencies/Tax, Financials & Churn Prevention",
    summary:
      "Manage pricing tiers and quota proposals, maintain currencies and regional VAT/GST tax rules, review executive P&L and transaction ledgers, and run retention offers for at-risk tenants.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["platform.billing.manage"],
    guardrails: ["Currency-separated transaction totals", "Audit trail on retention outreach"],
    outcome:
      "SaaS pricing, FX rates, tax rules, financial reports, and proactive churn-save interventions stay accurate and auditable.",
    troubleshooting: [
      "Platform Transactions separates totals by native currency so FX assumptions never silently distort reconciliation.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review pricing tiers & log quota proposals",
        viewId: "plans",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Plans & Subscriptions",
        instructions: [
          "Inspect Starter, Growth, Scale, and Enterprise tiers, limits, and active tenant counts.",
          "Click Log Quota Proposal when proposing custom plan adjustments.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/plans.png",
          alt: "Plans & Subscriptions",
        },
      },
      {
        stepNumber: 2,
        title: "Maintain currencies, FX rates & regional tax rules",
        viewId: "tax-currency",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Tax & Currency",
        instructions: [
          "Click Add Currency to register billing currencies and USD reference rates.",
          "Click Add Tax Rule to define VAT/GST rates and regional exemption policies.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/tax-currency.png",
          alt: "Tax & Currency",
        },
      },
      {
        stepNumber: 3,
        title: "Review executive P&L & export Platform Financials",
        viewId: "platform-financials",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Financial Overview",
        instructions: [
          "Verify MRR, ARR, plan vs. usage metering breakdown, and invoice statuses across all tenants.",
          "Click Export CSV for monthly finance close.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/platform-financials.png",
          alt: "Platform Financials",
        },
      },
      {
        stepNumber: 4,
        title: "Audit the cross-tenant ledger in Platform Transactions",
        viewId: "platform-transactions",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Transactions",
        instructions: [
          "Inspect currency-separated totals, subscription charges, and linked refund entries.",
          "Click Export for accounting reconciliation.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/platform-transactions.png",
          alt: "Platform Transactions",
        },
      },
      {
        stepNumber: 5,
        title: "Intervene on at-risk accounts in Churn Prevention",
        viewId: "churn-prevention",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Churn Prevention",
        instructions: [
          "Review flagged at-risk accounts and click Apply Retention Offer or Send & Record Audit for outreach.",
          "Configure automated intervention rules with Save Rule / Publish Active Rule, and grab reports via Download CSV Report.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/churn-prevention.png",
          alt: "Churn Prevention",
        },
      },
    ],
  },
  {
    id: "meter-usage-overages-send-billing",
    category: "Billing & Payouts",
    title: "Meter Tenant Usage, API Overages & Send-Based Billing",
    summary:
      "Track plan-limit utilization with 90-day forecasts, adjust custom API limits, audit per-channel messaging send billing across email/SMS/push, investigate anomaly flags, and generate overage invoices.",
    estimatedTime: "5–7 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["platform.infra.manage", "platform.developer.manage", "platform.billing.manage"],
    guardrails: ["Rate card updates apply transparently to future invoice lines", "Anomaly flags highlight sudden send spikes"],
    outcome:
      "Usage overages and metered messaging sends flow cleanly into tenant invoice drafts with documented rate cards.",
    troubleshooting: [
      "Use the live search input inside Usage Metering to locate a tenant quickly before clicking Create & Send Invoice.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Track plan limits & generate overage invoices",
        viewId: "usage-metering",
        whereToClick: "Sidebar → Trading Infra & Releases → Tenant Usage & Overage",
        instructions: [
          "Inspect API calls, storage, events, and active account utilization vs. contracted plan limits.",
          "Review 90-day forecasts and click Create & Send Invoice when a firm crosses billable overage thresholds.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/usage-metering.png",
          alt: "Tenant Usage & Overage",
        },
      },
      {
        stepNumber: 2,
        title: "Inspect API patterns & apply custom limits",
        viewId: "tenant-api-usage",
        whereToClick: "Sidebar → Trading Infra & Releases → Tenant API Usage",
        instructions: [
          "Review per-tenant call volume, rate-limit hit percentages, and anomaly flags.",
          "Update a tenant's custom limit override and click Apply.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/tenant-api-usage.png",
          alt: "Tenant API Usage",
        },
      },
      {
        stepNumber: 3,
        title: "Roll up metered messaging sends & export overages",
        viewId: "send-billing",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Send-Based Usage Billing",
        instructions: [
          "Walk through all 4 tabs: Per-tenant rollup, Invoice lines, Plan-tier thresholds, and Anomaly flags.",
          "Adjust channel unit pricing and click Save Rate Card, then click Export overage CSV for platform billing import.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/send-billing.png",
          alt: "Send-Based Usage Billing Rollup",
        },
      },
    ],
  },
  {
    id: "govern-payout-policies-anomalies-exposure",
    category: "Billing & Payouts",
    title: "Govern Payout Policies, Profit Splits, Anomalies & Rail Exposure",
    summary:
      "Tune global and per-tenant payout caps, audit profit-split outliers, investigate shared-beneficiary and velocity anomalies, monitor native currency exposure, track stage bottlenecks, rail health, payout statistics, and time-to-first-payout SLAs.",
    estimatedTime: "7–10 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["payout.read", "payout.*", "payout.policy"],
    guardrails: ["Native currency totals with zero synthetic FX", "Published aggregation methodology"],
    outcome:
      "Payout liability, rail reliability, anomaly patterns, and split policies are fully governed across every prop firm.",
    troubleshooting: [
      "Always check Payout Statistics tie-out notes alongside Payout Operations when reconciling executive withdrawal totals.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Configure global & per-tenant payout policies",
        viewId: "payout-policy",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Policy",
        instructions: [
          "Set SLA windows, daily/monthly caps, velocity checks, and manual-review thresholds.",
          "Apply firm-specific overrides and click Save Tenant Policy.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-policy.png",
          alt: "Payout Policy Console",
        },
      },
      {
        stepNumber: 2,
        title: "Review Profit-Split Governance outliers",
        viewId: "payout-profit-split",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Profit Split",
        instructions: [
          "Inspect split distributions across firms to flag unexpected 95%/100% outliers.",
          "Click Export CSV for risk/finance sign-off.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-profit-split.png",
          alt: "Profit-Split Governance",
        },
      },
      {
        stepNumber: 3,
        title: "Investigate Payout Anomaly Review Board alerts",
        viewId: "payout-anomaly",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Anomaly Detection",
        instructions: [
          "Review flags for shared beneficiaries, velocity spikes, amount outliers, split outliers, and instant withdrawals.",
          "Export findings via Export CSV and escalate confirmed fraud to Compliance Holds.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-anomaly.png",
          alt: "Payout Anomaly Review Board",
        },
      },
      {
        stepNumber: 4,
        title: "Inspect native currency exposure & stage composition",
        viewId: "payout-currency-exposure",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Currency Exposure",
        instructions: [
          "Check aggregate obligations per currency (USD, EUR, USDT, etc.) without synthetic FX conversion.",
          "Export the exposure snapshot via Export CSV.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-currency-exposure.png",
          alt: "Payout Currency Exposure",
        },
      },
      {
        stepNumber: 5,
        title: "Identify bottlenecks in Payout Stage Composition",
        viewId: "payout-stage-composition",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Stage Composition",
        instructions: [
          "Compare intake (trader request), adjudication (firm review), and execution (settlement) volumes to spot stuck stages.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-stage-composition.png",
          alt: "Payout Stage Composition",
        },
      },
      {
        stepNumber: 6,
        title: "Check Payout Provider Health rails",
        viewId: "payout-provider-health",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Provider Health",
        instructions: [
          "Inspect uptime, payouts in flight, and last failure across bank transfer, crypto, PayPal, Rise, and Skrill rails.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-provider-health.png",
          alt: "Payout Provider Health Board",
        },
      },
      {
        stepNumber: 7,
        title: "Verify aggregates in Payout Statistics & Time-to-First-Payout",
        viewId: "payout-statistics",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Payout Statistics",
        instructions: [
          "Validate reactive totals computed live from usePayouts() including on-hold, failed, and cancelled rows.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/payout-statistics.png",
          alt: "Payout Statistics",
        },
      },
      {
        stepNumber: 8,
        title: "Monitor trader SLA in Time-to-First-Payout",
        viewId: "time-to-first-payout",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Time-to-First Payout",
        instructions: [
          "Compare median/P90 days from funding to first approved withdrawal across tenants and click Export CSV.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/time-to-first-payout.png",
          alt: "Time-to-First-Payout",
        },
      },
    ],
  },
  {
    id: "manage-vamp-reserves-ap-crypto-treasury",
    category: "Billing & Payouts",
    title: "Monitor VAMP/ECP Reserves, Tenant Margins, Vendor AP & Crypto Treasury",
    summary:
      "Protect card processing limits against Visa VAMP/Mastercard ECP breaches, reconcile hybrid GMV rev-share margins against wholesale vendor AP bills, and track multi-chain MPC hot/cold vault liquidity.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Billing Admin"],
    requiredPermissions: ["platform.billing.manage"],
    guardrails: ["Automated 0.80% card-checkout throttling alert before 0.90% VAMP ceiling", "Pass-through COGS variance tracking"],
    outcome:
      "Payment acquiring risk stays below scheme ceilings, wholesale COGS reconcile against tenant billing, and crypto payout vaults stay funded.",
    troubleshooting: [
      "Note: fleet-vamp-reserves, vendor-payables, and crypto-treasury-monitor currently hold state in memory; rev-share-margin persists to store.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Monitor chargebacks & 90-day rolling reserves",
        viewId: "fleet-vamp-reserves",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Fleet VAMP & Reserves",
        instructions: [
          "Check each tenant's Visa VAMP (0.90% ceiling) and Mastercard ECP ratio.",
          "Inspect 0.80% throttling alerts and 90-day rolling security reserves; click Export VAMP CSV for acquirer reporting.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/fleet-vamp-reserves.png",
          alt: "Fleet VAMP & Reserves",
        },
      },
      {
        stepNumber: 2,
        title: "Analyze net unit economics in Rev-Share & Tenant Margin",
        viewId: "rev-share-margin",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Rev-Share & Tenant Margin",
        instructions: [
          "Compare Base SaaS + GMV rev-share against Sumsub KYC, CME seats, bridge hosting, and AI inference pass-through costs.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/rev-share-margin.png",
          alt: "GMV Rev-Share & Tenant Margin",
        },
      },
      {
        stepNumber: 3,
        title: "Reconcile outbound vendor invoices (AP)",
        viewId: "vendor-payables",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Vendor Payables (AP)",
        instructions: [
          "Match wholesale bills from Sumsub, MetaQuotes/TradeLocker, Riseworks, Postmark, and AWS against metered tenant billing.",
          "Click Export AP Ledger CSV for accounting sign-off.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/vendor-payables.png",
          alt: "Wholesale Vendor Payables (AP)",
        },
      },
      {
        stepNumber: 4,
        title: "Check multi-chain MPC vault balances",
        viewId: "crypto-treasury-monitor",
        whereToClick: "Sidebar → Treasury, Billing & Payouts → Crypto Treasury Monitor",
        instructions: [
          "Review hot/cold stablecoin liquidity across Fireblocks and BitGo on ARB, TRC20, SOL, BASE, and ERC20 before approving large payout batches.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/04-treasury-billing-payouts/crypto-treasury-monitor.png",
          alt: "Crypto Treasury Monitor",
        },
      },
    ],
  },
  {
    id: "manage-futures-cme-equities-opra",
    category: "Trading Infra & Terminals",
    title: "Operate Futures Exchange Data, CME Audits, Corporate Actions & OPRA Clearing",
    summary:
      "Meter sub-vendor CME seats across Rithmic/Tradovate/CQG/ProjectX, export monthly Non-Pro vs. Pro exchange redistribution audits, broadcast equity splits/dividends, and oversee clearing & OPRA options licensing.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.infra.manage", "platform.security.manage"],
    guardrails: ["Monthly CME attestation exports prevent exchange audit penalties", "0DTE liquidation guards monitored"],
    outcome:
      "Futures and equities/options firms remain accurately metered, compliant with exchange licensing, and synced on corporate actions.",
    troubleshooting: [
      "corporate-actions-feed persists published events to store; exchange-data-metering, exchange-data-compliance, and clearing-opra-console use local UI state.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Meter futures sub-vendor seats",
        viewId: "exchange-data-metering",
        whereToClick: "Sidebar → Trading Infra & Releases → Exchange Data Metering",
        instructions: [
          "Review monthly seat counts and pass-through fees across Rithmic, Tradovate, CQG, and ProjectX for CME Group bundles.",
          "Click Export Vendor Ledger for billing tie-out.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/exchange-data-metering.png",
          alt: "Futures Exchange Data Vendor Metering",
        },
      },
      {
        stepNumber: 2,
        title: "Export monthly CME redistribution compliance audits",
        viewId: "exchange-data-compliance",
        whereToClick: "Sidebar → Fleet Risk & Compliance → CME Exchange Audits",
        instructions: [
          "Audit Non-Professional vs. Professional attestations across CME, CBOT, NYMEX, and COMEX.",
          "Click Export Monthly CME CSV ahead of exchange reporting deadlines.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/exchange-data-compliance.png",
          alt: "CME Exchange Redistribution Audits",
        },
      },
      {
        stepNumber: 3,
        title: "Publish equity stock splits, dividends & ticker changes",
        viewId: "corporate-actions-feed",
        whereToClick: "Sidebar → Trading Infra & Releases → Corporate Actions Feed",
        instructions: [
          "Fill event type (split, cash dividend, ticker migration, halt), effective date, and affected symbols.",
          "Click Publish Feed Event to propagate automatically to Equities & Options firms and Trader Portals.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/corporate-actions-feed.png",
          alt: "Equities Corporate Actions Feed",
        },
      },
      {
        stepNumber: 4,
        title: "Oversee clearing routing & OPRA options licensing",
        viewId: "clearing-opra-console",
        whereToClick: "Sidebar → Trading Infra & Releases → Clearing & OPRA Console",
        instructions: [
          "Inspect routing across DAS Trader, Sterling, IBKR, and Alpaca, Polygon/OPRA feed licensing, HTB locate inventory pools, and 0DTE liquidation guards.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/05-trading-infra-releases/clearing-opra-console.png",
          alt: "Clearing & OPRA Licensing Console",
        },
      },
    ],
  },
  {
    id: "configure-service-catalog-flags-defaults",
    category: "Integrations & Ecosystem",
    title: "Manage Service Catalog, Module Kill Switches, Feature Flags & Global Defaults",
    summary:
      "Inspect the module catalog, drill into individual module settings and 2FA-protected kill switches, toggle global feature flags, customize dashboard layouts, manage locked global defaults, and maintain master reference data.",
    estimatedTime: "6–9 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.config.manage"],
    guardrails: ["Module kill switch requires 2FA + reason + exact module ID confirm phrase", "Feature-flag kill switches require 2FA"],
    outcome:
      "Global modules, feature flags, widget layouts, platform defaults, and controlled dictionaries are updated safely and consistently.",
    troubleshooting: [
      "Remember module-detail and module-settings take ?module=<id> (e.g., ?module=trading).",
      "Locking a Global Default prevents tenants from overriding it locally.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Browse modules & adoption in Service Catalog",
        viewId: "module-catalog",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Service Catalog",
        instructions: [
          "Review every platform module, adoption count, and enabled tier.",
          "Click any module card to jump into Module Detail or Module Settings.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/module-catalog.png",
          alt: "Service Catalog",
        },
      },
      {
        stepNumber: 2,
        title: "Engage or inspect a module kill switch",
        viewId: "module-detail",
        queryParams: { module: "trading" },
        whereToClick: "Service Catalog → click module (/?view=module-detail&module=trading)",
        instructions: [
          "Inspect tenant adoption, health, and configuration status for the module.",
          "To halt the module fleet-wide, trigger the kill switch — SensitiveActionDialog enforces 2FA, required reason, and typing the exact module ID (e.g., trading) when engaging.",
        ],
        guardrailNote: "Module kill switch requires typing the exact module ID + reason + 2FA OTP.",
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/module-detail.png",
          alt: "Module Detail",
        },
      },
      {
        stepNumber: 3,
        title: "Edit defaults in Module Settings",
        viewId: "module-settings",
        queryParams: { module: "trading" },
        whereToClick: "Sidebar → Platform Config & Ecosystem → Module Settings",
        instructions: [
          "Adjust configuration flags and override rules for the selected module.",
          "Click Save Changes (or Reset to Defaults to revert).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/module-settings.png",
          alt: "Module Settings",
        },
      },
      {
        stepNumber: 4,
        title: "Toggle Feature Flags & kill switches",
        viewId: "feature-flags",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Feature Flags",
        instructions: [
          "Toggle global or environment-scoped feature rollouts.",
          "Any flag marked as a kill switch prompts TwoFactorDialog/SensitiveActionDialog and logs to audit.",
        ],
        guardrailNote: "Kill switches require 2FA confirmation; every change persists and is audited.",
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/feature-flags.png",
          alt: "Feature Flags",
        },
      },
      {
        stepNumber: 5,
        title: "Configure widget layouts in Dashboard Manager",
        viewId: "dashboard-manager",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Dashboard Manager",
        instructions: [
          "Select target tenant and role, arrange default widgets, and click Save Layout (or Reset to defaults).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/dashboard-manager.png",
          alt: "Dashboard Manager",
        },
      },
      {
        stepNumber: 6,
        title: "Update locked Global Defaults",
        viewId: "global-defaults",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Global Defaults",
        instructions: [
          "Edit baseline locale, currency, trading-hour, and challenge defaults; mark critical items Locked to prevent tenant overrides.",
          "Use Discard changes or Factory defaults to reset cleanly.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/global-defaults.png",
          alt: "Global Defaults",
        },
      },
      {
        stepNumber: 7,
        title: "Maintain Master Reference Data dictionaries",
        viewId: "reference-data",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Reference Data",
        instructions: [
          "Inspect currencies, countries, platforms, rule types, account types, and status definitions.",
          "Click Add Entry to add standardized dictionary entries consumed across all apps.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/reference-data.png",
          alt: "Master Reference Data",
        },
      },
    ],
  },
  {
    id: "configure-challenge-templates-risk-engine",
    category: "Risk, Compliance & Security",
    title: "Configure Challenge Program Templates, Risk Engine, Tenant Limits & Abuse Triage",
    summary:
      "Clone vetted challenge templates into onboarding tenants, tune real-time evaluation/drawdown thresholds, enforce 2FA-protected tenant capital limits, and triage cross-tenant abuse signals.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.modules.manage", "platform.config.manage", "platform.security.manage"],
    guardrails: ["Tenant Risk Limits protected by 2FA", "Drift checks compare challenges against platform defaults"],
    outcome:
      "Standardized challenge rules, global drawdown parameters, firm capital ceilings, and abuse investigations stay aligned.",
    troubleshooting: [
      "Check drift badges inside Challenge Programs before cloning templates into production tenants.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Curate & clone canonical Challenge Programs",
        viewId: "challenge-programs",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Challenge Programs",
        instructions: [
          "Inspect 1-Step, 2-Step, and Instant Funding phase rules and drift flags against platform risk defaults.",
          "Click Clone & Publish to push vetted templates directly into onboarding tenants.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/challenge-programs.png",
          alt: "Challenge Programs & Template Library",
        },
      },
      {
        stepNumber: 2,
        title: "Tune evaluation & breach thresholds in Risk Engine",
        viewId: "risk-engine",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Risk Engine",
        instructions: [
          "Adjust per-tenant or global drawdown rules, daily loss limits, and real-time evaluation rules.",
          "Click Apply / Apply Thresholds (or Discard to cancel unsaved changes).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/risk-engine.png",
          alt: "Risk & Evaluation Engine",
        },
      },
      {
        stepNumber: 3,
        title: "Enforce firm capital limits in Tenant Risk & Limits",
        viewId: "tenant-risk",
        whereToClick: "Sidebar → Tenants & Channels → Tenant Risk & Limits",
        instructions: [
          "Set funded capital exposure ceilings, max leverage, and auto-liquidation parameters for the selected firm.",
          "Click Save Risk Limits and complete 2FA verification.",
        ],
        guardrailNote: "Saving tenant risk limit changes triggers 2FA verification.",
        screenshot: {
          src: "/user-guide/screenshots/02-tenants-channels/tenant-risk.png",
          alt: "Tenant Risk & Capital Limits",
        },
      },
      {
        stepNumber: 4,
        title: "Triage & escalate Cross-Tenant Abuse Signals",
        viewId: "abuse-signals",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Abuse Signals",
        instructions: [
          "Review flagged copy-trading rings, latency arbitrage, and IP/device clusters (including active holds like AB-131 on tenant-gamma).",
          "Record investigation findings and click Save Triage Decision.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/abuse-signals.png",
          alt: "Cross-Tenant Abuse Signals",
        },
      },
    ],
  },
  {
    id: "govern-certificates-verification-revocation",
    category: "Governance & Operations",
    title: "Govern Trader Certificates, Public Verification & Fraud Revocations",
    summary:
      "Manage global white-label certificate templates, mint or export cross-tenant issued certificates, verify live verification codes, revoke fraudulent credentials, and configure trust & compliance issuance policies.",
    estimatedTime: "4–6 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.config.manage"],
    guardrails: ["Cryptographic verification code lookup", "Revoked codes show invalid immediately"],
    outcome:
      "Only verified trader achievements carry active public certificate seals, and revoked credentials are immediately invalidated.",
    troubleshooting: [
      "Test verification lookup using seeded codes: CERT-7A9C-4F12 (valid) and CERT-5C2D-19A7 (revoked).",
      "Tenant filter options populate dynamically from live useTenants() store data.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Manage Global Templates & Cross-Tenant Registry",
        viewId: "platform-certificates",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Certificate Governance",
        instructions: [
          "On Global Templates (4), preview themes, edit/clone templates, or toggle published status.",
          "Switch to Cross-Tenant Registry (6) to filter by live tenants, click Mint & Issue Certificate, or export records via Export CSV.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/platform-certificates.png",
          alt: "Certificate Governance",
        },
      },
      {
        stepNumber: 2,
        title: "Verify codes, revoke fraudulent credentials & save policy",
        viewId: "platform-certificates",
        whereToClick: "Certificate Governance → Verification Lookup & Trust & Compliance Policy tabs",
        instructions: [
          "Open Verification Lookup and test CERT-7A9C-4F12 (valid) or CERT-5C2D-19A7 (revoked).",
          "Click Revoke Credential for compromised or disputed trader awards.",
          "Open Trust & Compliance Policy to adjust issuance rules and click Save Policy.",
        ],
      },
    ],
  },
  {
    id: "run-announcements-notifications-marketing-ediscovery",
    category: "Integrations & Ecosystem",
    title: "Run Announcements, Messaging Templates, Marketing Quotas & e-Discovery",
    summary:
      "Publish platform announcements, manage operator inbox alerts and multi-channel templates, audit SEO/content pages, approve tenant marketing channels & send quotas, curate shared templates, and run sealed e-Discovery archive searches.",
    estimatedTime: "7–10 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: [
      "platform.config.manage",
      "platform.marketing.manage",
      "platform.archive.read",
    ],
    guardrails: ["Every e-Discovery search is audit-logged", "Marketing send suspensions protect shared IP reputation"],
    outcome:
      "Cross-tenant messaging stays deliverable, compliant with global suppression lists, and searchable for legal discovery.",
    troubleshooting: [
      "Use Global Consent & Suppression Ledger whenever a regulator or end-user asks why a message was blocked.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Publish platform-wide or tenant Announcements",
        viewId: "announcements",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Announcements",
        instructions: [
          "Create release notes or maintenance advisories progressing through Draft → Scheduled → Visible → Expired.",
          "Click Publish to push live to target tenant admins.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/announcements.png",
          alt: "Announcements",
        },
      },
      {
        stepNumber: 2,
        title: "Clear operator Notifications & edit Notification Templates",
        viewId: "notifications",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Notifications",
        instructions: [
          "Triage platform events needing operator attention and click Mark all read once reviewed.",
          "Use the topbar bell drawer for quick access from any screen.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/notifications.png",
          alt: "Notifications",
        },
      },
      {
        stepNumber: 3,
        title: "Create & test multi-channel Notification Templates",
        viewId: "notification-templates",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Notification Templates",
        instructions: [
          "Click Create template (or Duplicate an existing one) to edit email/SMS/push copy with variable injection.",
          "Click Test Send to validate rendering and Save to publish.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/notification-templates.png",
          alt: "Notification Templates",
        },
      },
      {
        stepNumber: 4,
        title: "Manage educational & legal pages in Content Management",
        viewId: "content-management",
        whereToClick: "Sidebar → Analytics, Content & Docs → Content Management",
        instructions: [
          "Click New Content / Create Draft for blogs, FAQs, landing pages, and legal docs.",
          "Run SEO Audit and click Save Changes when ready.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/content-management.png",
          alt: "Content Management",
        },
      },
      {
        stepNumber: 5,
        title: "Monitor Tenant Marketing Usage & suspend abusive senders",
        viewId: "marketing",
        whereToClick: "Sidebar → Analytics, Content & Docs → Tenant Marketing Usage",
        instructions: [
          "Review send quota consumption, provider cost, and anomaly flags per tenant.",
          "Click Submit for approval for quota increases or Suspend marketing sends to protect shared deliverability.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/marketing.png",
          alt: "Tenant Marketing Usage",
        },
      },
      {
        stepNumber: 6,
        title: "Configure Channel Entitlements & Shared Template Library",
        viewId: "tenant-channel-entitlements",
        whereToClick: "Sidebar → Analytics, Content & Docs → Tenant Channel Entitlements",
        instructions: [
          "Enable or cap email, SMS, WhatsApp, and push channels per firm with cost ceilings.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/tenant-channel-entitlements.png",
          alt: "Tenant Channel Entitlements",
        },
      },
      {
        stepNumber: 7,
        title: "Curate versioned Shared Templates",
        viewId: "template-library-admin",
        whereToClick: "Sidebar → Analytics, Content & Docs → Template Library",
        instructions: [
          "Switch locale tabs, publish new template versions, track adoption, or click Deprecate template on legacy copy.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/template-library-admin.png",
          alt: "Shared Templates",
        },
      },
      {
        stepNumber: 8,
        title: "Inspect Global Consent Ledger & e-Discovery Archive",
        viewId: "global-consent-ledger",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Global Consent & Suppression",
        instructions: [
          "Verify global opt-outs, bounces, and regulator suppression receipts per contributing tenant.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/global-consent-ledger.png",
          alt: "Global Consent & Suppression Ledger",
        },
      },
      {
        stepNumber: 9,
        title: "Search & export sealed cases in Cross-Tenant Archive",
        viewId: "cross-tenant-archive",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Cross-Tenant Archive (eDiscovery)",
        instructions: [
          "Search outbound marketing traffic across tenants and export deterministic sealed case bundles.",
        ],
        guardrailNote: "Every search and open inside Cross-Tenant Archive is audit-logged.",
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/cross-tenant-archive.png",
          alt: "Cross-Tenant Message Archive",
        },
      },
    ],
  },
  {
    id: "govern-marketplace-webhooks-api-gateway",
    category: "Integrations & Ecosystem",
    title: "Review Marketplace Apps, Webhooks, Rate Limits & Marketing API Gateway",
    summary:
      "Vet third-party ecosystem app submissions, register outbound webhook endpoints, tune API rate-limit tiers, inspect API performance analytics, and manage Marketing API Gateway keys & breaking changes.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin"],
    requiredPermissions: ["platform.config.manage", "platform.developer.manage", "platform.infra.manage"],
    guardrails: ["Manifest diff & security questionnaire before rollout", "Versioned Marketing API scopes"],
    outcome:
      "External integrations, outbound webhooks, and programmatic developer consumers operate securely inside enforced rate tiers.",
    troubleshooting: [
      "Use the Marketing API Console Playground tab to test versioned scopes live before distributing keys.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review submissions in Marketplace App Review",
        viewId: "marketplace-review",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Marketplace App Review",
        instructions: [
          "Inspect manifest diffs, sandbox test checklists, and security questionnaires.",
          "Configure staged rollout percentages or revoke compromised apps, and review the Activity tab.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/marketplace-review.png",
          alt: "Marketplace App Review Pipeline",
        },
      },
      {
        stepNumber: 2,
        title: "Register & monitor outbound Webhooks",
        viewId: "webhooks",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Webhooks",
        instructions: [
          "Click Create endpoint, subscribe to event topics, store signing secrets, and click Save Changes.",
          "Monitor delivery status codes and replay failures directly from the registry.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/webhooks.png",
          alt: "Webhooks",
        },
      },
      {
        stepNumber: 3,
        title: "Tune API Rate Limits & inspect API Analytics",
        viewId: "rate-limits",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Rate Limits",
        instructions: [
          "Click Create Tier to add custom burst/sustained quotas or edit existing tiers and click Apply Policy.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/rate-limits.png",
          alt: "API Rate Limits",
        },
      },
      {
        stepNumber: 4,
        title: "Analyze latency & errors in API Analytics",
        viewId: "api-analytics",
        whereToClick: "Sidebar → Platform Config & Ecosystem → API Analytics",
        instructions: [
          "Inspect throughput, P95/P99 latency, and error spikes; click Refresh or Export.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/api-analytics.png",
          alt: "API Analytics",
        },
      },
      {
        stepNumber: 5,
        title: "Operate Marketing API Gateway Console",
        viewId: "marketing-api-console",
        whereToClick: "Sidebar → Platform Config & Ecosystem → Marketing API Console",
        instructions: [
          "Use Keys & usage to click Issue Key, test requests in Playground (Run request), inspect Runs & breaches, and track Breaking changes.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/06-platform-config-ecosystem/marketing-api-console.png",
          alt: "Marketing API Gateway Console",
        },
      },
    ],
  },
  {
    id: "manage-security-sessions-profile-residency",
    category: "Risk, Compliance & Security",
    title: "Manage Security Posture, Active Sessions, Operator Profile & Data Residency",
    summary:
      "Review edge anomaly containment and MFA compliance, revoke suspicious tenant or personal sessions with 2FA, manage operator profile credentials, verify tenant data-residency pins, and schedule SOC2/GDPR compliance reports.",
    estimatedTime: "5–7 min",
    requiredRoles: ["Super Admin", "Security Officer"],
    requiredPermissions: ["platform.security.manage", "platform.audit.read"],
    guardrails: ["2FA required to revoke tenant or personal sessions", "Regional residency mapping verified"],
    outcome:
      "Compromised devices are evicted immediately, MFA posture stays green, and scheduled compliance packets ship automatically.",
    troubleshooting: [
      "profile and my-sessions are intentionally open to every authenticated operator regardless of role.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review platform Security Overview",
        viewId: "security-overview",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Security Overview",
        instructions: [
          "Inspect edge anomaly containment, credential rotation cadence, MFA compliance %, and TLS certificate health.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/security-overview.png",
          alt: "Security Overview",
        },
      },
      {
        stepNumber: 2,
        title: "Force-revoke suspicious Tenant Sessions",
        viewId: "tenant-sessions",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Tenant Sessions",
        instructions: [
          "Filter active firm user sessions by location or staleness and revoke flagged sessions (requires 2FA OTP).",
        ],
        guardrailNote: "Force-revoking tenant sessions triggers mandatory 2FA verification.",
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/tenant-sessions.png",
          alt: "Tenant Sessions",
        },
      },
      {
        stepNumber: 3,
        title: "Manage your own devices in My Sessions & My Profile",
        viewId: "my-sessions",
        whereToClick: "Sidebar → Fleet Risk & Compliance → My Sessions",
        instructions: [
          "Sign out unrecognized console devices (requires 2FA confirmation).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/my-sessions.png",
          alt: "My Sessions",
        },
      },
      {
        stepNumber: 4,
        title: "Update operator identity & password in My Profile",
        viewId: "profile",
        whereToClick: "Sidebar → Fleet Risk & Compliance → My Profile",
        instructions: [
          "Update avatar, display preferences, or password using Save Changes / Update Password.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/profile.png",
          alt: "My Profile",
        },
      },
      {
        stepNumber: 5,
        title: "Verify regional Data Residency pins",
        viewId: "residency-report",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Data Residency",
        instructions: [
          "Audit every tenant's storage region (us-east-1, eu-west-1, ap-southeast-1) against regulatory mandates.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/residency-report.png",
          alt: "Data Residency",
        },
      },
      {
        stepNumber: 6,
        title: "Generate & schedule SOC2 / GDPR Compliance Reports",
        viewId: "compliance-reports",
        whereToClick: "Sidebar → Fleet Risk & Compliance → Compliance Reports",
        instructions: [
          "Click Generate for ad-hoc SOC2/GDPR packets or Create Schedule for automated recurring compliance deliveries.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/03-fleet-risk-compliance/compliance-reports.png",
          alt: "Compliance Reports",
        },
      },
    ],
  },
  {
    id: "run-analytics-reports-ai-governance-docs",
    category: "Governance & Operations",
    title: "Run Platform Analytics, Scheduled Reports, AI Governance & Operator Onboarding Docs",
    summary:
      "Review cross-tenant analytics and export reports, automate recurring deliveries, cap AI model token quotas, verify cryptographic AI model audit chains, and onboard new operators using built-in docs & changelogs.",
    estimatedTime: "5–8 min",
    requiredRoles: ["Super Admin", "Audit Reviewer"],
    requiredPermissions: ["platform.operations.read", "platform.audit.read"],
    guardrails: ["Cryptographic chain check on Model Audit Log", "Docs & changelogs open to all operators"],
    outcome:
      "Leadership reports deliver automatically, AI inference costs stay bounded and verifiable, and new operators onboard smoothly.",
    troubleshooting: [
      "export-platform-report is an alias for platform-analytics, and whats-new is an alias for changelog.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Inspect fleet growth in Platform Analytics",
        viewId: "platform-analytics",
        whereToClick: "Sidebar → Analytics, Content & Docs → Platform Analytics",
        instructions: [
          "Analyze cross-tenant evaluation counts, conversion funnels, and revenue charts.",
          "Legacy bookmarks to ?view=export-platform-report open the same analytics view.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/platform-analytics.png",
          alt: "Platform Analytics",
        },
      },
      {
        stepNumber: 2,
        title: "Export via alias & configure Scheduled Reports",
        viewId: "export-platform-report",
        whereToClick: "Deep link /?view=export-platform-report",
        instructions: [
          "Verify exported executive metrics match Platform Analytics before scheduling recurring distribution.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/export-platform-report.png",
          alt: "Export Platform Report Alias",
        },
      },
      {
        stepNumber: 3,
        title: "Automate delivery in Scheduled Reports",
        viewId: "scheduled-reports",
        whereToClick: "Sidebar → Analytics, Content & Docs → Scheduled Reports",
        instructions: [
          "Click New Schedule to configure cadence, recipients, and format for recurring analytics/finance digests.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/scheduled-reports.png",
          alt: "Scheduled Reports",
        },
      },
      {
        stepNumber: 4,
        title: "Cap inference spend in AI Usage Quota",
        viewId: "ai-usage-quota",
        whereToClick: "Sidebar → Analytics, Content & Docs → AI Usage Quota",
        instructions: [
          "Track monthly token usage and spend across models/tenants; click Save Override or Reset All Counters as needed.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/ai-usage-quota.png",
          alt: "AI Usage Quota",
        },
      },
      {
        stepNumber: 5,
        title: "Verify cryptographic proofs in Model Audit Log",
        viewId: "model-audit-log",
        whereToClick: "Sidebar → Analytics, Content & Docs → AI Model Audit Log",
        instructions: [
          "Click Verify Chain to validate proof hashes across AI deployment/inference logs and Download JSON for audits.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/model-audit-log.png",
          alt: "Model Audit Log",
        },
      },
      {
        stepNumber: 6,
        title: "Onboard new operators via Getting Started & Knowledge Base",
        viewId: "getting-started",
        whereToClick: "Sidebar → Analytics, Content & Docs → Getting Started",
        instructions: [
          "Complete the 5-step role checklist using Resume Checklist (or Restart to practice).",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/getting-started.png",
          alt: "Getting Started",
        },
      },
      {
        stepNumber: 7,
        title: "Author internal SOPs in Knowledge Base",
        viewId: "knowledge-base",
        whereToClick: "Sidebar → Analytics, Content & Docs → Knowledge Base",
        instructions: [
          "Search existing articles (KB-001–KB-008) or click New Article → Create draft to publish markdown SOPs.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/knowledge-base.png",
          alt: "Knowledge Base",
        },
      },
      {
        stepNumber: 8,
        title: "Review Platform Architecture & Changelog / What's New",
        viewId: "platform-architecture",
        whereToClick: "Sidebar → Analytics, Content & Docs → Platform Architecture",
        instructions: [
          "Reference multi-tenant isolation, RBAC enclaves, trading bridges, and event-bus topology diagrams.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/platform-architecture.png",
          alt: "Platform Architecture",
        },
      },
      {
        stepNumber: 9,
        title: "Track release notes in What's New (Changelog)",
        viewId: "changelog",
        whereToClick: "Sidebar → Analytics, Content & Docs → What's New",
        instructions: [
          "Publish release notes via Create draft or review historical platform governance updates.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/07-analytics-content-docs/changelog.png",
          alt: "What's New",
        },
      },
      {
        stepNumber: 10,
        title: "Confirm What's New alias route",
        viewId: "whats-new",
        whereToClick: "Deep link /?view=whats-new",
        instructions: [
          "Legacy links to ?view=whats-new resolve directly to the live changelog.",
        ],
        screenshot: {
          src: "/user-guide/screenshots/08-detail-and-aliases/whats-new.png",
          alt: "What's New Alias",
        },
      },
    ],
  },
];
