/**
 * Deterministic Role-Scoped AI Task Copilot Engine & Run History Store.
 *
 * Parses natural-language operator/trader prompts and slash commands into
 * structured, editable execution plans across Platform Admin, Prop Firm Admin,
 * and Trader Portal — without calling any external LLM API.
 */

import {
  BYOK_PROVIDER_CATALOG,
  DEFAULT_FAILOVER_CHAINS,
  INTEGRATION_CATEGORIES,
  INTEGRATION_CATEGORY_MAP,
  TIER_ACCESS_LABELS,
  getCanonicalProviderById,
  maskSecretFingerprint,
  type CanonicalProviderDefinition,
  type IntegrationCategoryId,
  type SaasPlanTier,
  type TierAccessMode,
} from "./byok-integrations-catalog";

export type CopilotRole = "platform_admin" | "prop_admin" | "trader";

export type CopilotModeId = "chat" | "analyze" | "briefing" | "review";

export type CopilotImpactLevel = "read_only" | "operational" | "high_impact";

export type CopilotParamType = "text" | "number" | "select" | "boolean" | "secret";

export interface CopilotModeDefinition {
  id: CopilotModeId;
  label: string;
  placeholder: string;
  footerStatus: string;
  freshnessNote?: string;
  guardrail: string;
  defaultPrompt: string;
  briefingActionLabel?: string;
}

export interface CopilotParameterOption {
  value: string;
  label: string;
}

export interface CopilotParameterPreset {
  label: string;
  value: string | number | boolean;
}

export interface CopilotQuickAction {
  id: string;
  label: string;
  hint: string;
  prompt: string;
  impact: CopilotImpactLevel;
  autoRunIfSafe?: boolean;
}

export interface CopilotParameter {
  key: string;
  label: string;
  type: CopilotParamType;
  value: string | number | boolean;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: CopilotParameterOption[];
  presets?: CopilotParameterPreset[];
  hint?: string;
}

export interface CopilotExecutionStep {
  id: string;
  title: string;
  detail: string;
  status: "pending" | "ready" | "completed" | "blocked";
}

export interface CopilotUserStory {
  id: string;
  intentId: string;
  role: CopilotRole;
  category: string;
  slashCommand: string;
  title: string;
  summary: string;
  samplePrompt: string;
  impact: CopilotImpactLevel;
  destinationLabel: string;
  destinationTarget: string;
}

export interface CopilotSuggestion {
  intentId: string;
  title: string;
  slashCommand: string;
  samplePrompt: string;
  reason: string;
}

export interface CopilotPlan {
  id: string;
  role: CopilotRole;
  mode?: CopilotModeId;
  rawPrompt: string;
  matched: boolean;
  confidence: number;
  intentId: string;
  title: string;
  summary: string;
  category: string;
  slashCommand: string;
  impact: CopilotImpactLevel;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  destinationLabel: string;
  destinationTarget: string;
  parameters: CopilotParameter[];
  steps: CopilotExecutionStep[];
  suggestions: CopilotSuggestion[];
  sourcesChecked: string[];
  followUpPrompts: Array<{ label: string; prompt: string }>;
}

export interface CopilotRunRecord {
  id: string;
  role: CopilotRole;
  mode?: CopilotModeId;
  prompt: string;
  intentId: string;
  title: string;
  status: "completed" | "blocked";
  impact: CopilotImpactLevel;
  resultHeadline: string;
  resultDetail: string;
  metrics?: Array<{ label: string; value: string }>;
  sourcesChecked?: string[];
  feedback?: "up" | "down";
  destinationLabel?: string;
  destinationTarget?: string;
  executedAt: string;
}

export interface CopilotPlanningContext {
  mode?: CopilotModeId;
  tenantId?: string;
  tenantName?: string;
  activeAccountId?: string;
  activeAccountLabel?: string;
  activeAccountBalance?: number;
  defaultSymbol?: string;
  selectedTimeframe?: string;
}

export interface CopilotHistoryState {
  runs: CopilotRunRecord[];
  pinnedPrompts: Array<{
    id: string;
    role: CopilotRole;
    label: string;
    prompt: string;
    createdAt: string;
  }>;
}

export function getCopilotModesForRole(role: CopilotRole): CopilotModeDefinition[] {
  if (role === "trader") {
    return [
      {
        id: "chat",
        label: "AI Chat",
        placeholder: "Ask what you need, or type @ to browse trader tasks...",
        footerStatus: "Uses live account rules",
        guardrail: "Orders, payouts, and other high-impact actions always ask for confirmation first.",
        defaultPrompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
      },
      {
        id: "analyze",
        label: "Market Check",
        placeholder: "Ask about the selected market, or type @ to insert a task...",
        footerStatus: "Uses live quote feed",
        freshnessNote: "Live quotes synced",
        guardrail: "Checks spread, volatility, and position sizing. No trades are placed without your confirmation.",
        defaultPrompt: "Analyze XAUUSD 15m setup, spread safety and key R:R levels",
      },
      {
        id: "briefing",
        label: "Market News",
        placeholder: "Ask about CPI, NFP, rate decisions, or type @ for tasks...",
        footerStatus: "Economic calendar synced",
        guardrail: "Check restricted news windows before entering positions near major releases.",
        defaultPrompt: "Check high-impact USD & CAD economic news windows impacting my account",
        briefingActionLabel: "Browse Economic Calendar",
      },
      {
        id: "review",
        label: "Account Check",
        placeholder: "Ask about balance, loss limits, payout eligibility, or type @ for tasks...",
        footerStatus: "Checks live account snapshot",
        freshnessNote: "Updated automatically when you send",
        guardrail: "Reviews your live equity, daily loss cushion, max drawdown floor, and payout readiness.",
        defaultPrompt: "Check my remaining daily drawdown headroom and promotion progress",
      },
    ];
  }

  if (role === "prop_admin") {
    return [
      {
        id: "chat",
        label: "AI Chat",
        placeholder: "Ask AI Copilot or type @ to pick any prop firm command (payouts, fraud, duels, guardrails)...",
        footerStatus: "Prop Desk · Tenant verified",
        guardrail: "Actions write to your firm audit trail and enforce Platform Super Admin ceilings.",
        defaultPrompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h",
      },
      {
        id: "analyze",
        label: "Arena & Economics",
        placeholder: "Analyze firm margin, exposure, Challenge targets or type @ for commands...",
        footerStatus: "Your firm ledger, exposure & Arena telemetry",
        freshnessNote: "Live firm metrics synced",
        guardrail: "Figures reflect live challenge ledger, open notional exposure, and Battle Arena rake pools.",
        defaultPrompt: "Show firm revenue margin and funded account exposure digest",
      },
      {
        id: "briefing",
        label: "Risk & queue",
        placeholder: "Triage open breaches, fraud flags, appeals, KYC/AML or type @ for commands...",
        footerStatus: "Live firm risk, fraud, appeals & KYC queues",
        guardrail: "Inspect open breach severity, fraud holds, and AML/KYC readiness before moving funds.",
        defaultPrompt: "Scan open daily drawdown breaches and inspect risk rules",
        briefingActionLabel: "Browse Risk & Payout Queues",
      },
      {
        id: "review",
        label: "Firm review",
        placeholder: "Approve queued payouts, release holds, audit competitions or type @ for commands...",
        footerStatus: "Fresh firm snapshot required",
        freshnessNote: "Fresh snapshot checked when you send",
        guardrail: "Deterministic firm check against live breach counts, AML chokepoints, and Challenge rules.",
        defaultPrompt: "Show pending trader payouts over $2,000 and open payout review queue",
      },
    ];
  }

  return [
    {
      id: "chat",
      label: "AI Chat",
      placeholder: "Ask AI Copilot or type @ to pick any super-admin command (incidents, jobs, payouts, kill switches)...",
      footerStatus: "Super Admin · Audit-logged",
      guardrail: "Cross-tenant changes log operator identity, timestamp, and impact to the immutable audit log.",
      defaultPrompt: "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
    },
    {
      id: "analyze",
      label: "Fleet metrics",
      placeholder: "Analyze funded exposure, billing MRR/dunning, AI quotas or type @ for commands...",
      footerStatus: "Platform fleet telemetry",
      freshnessNote: "Cross-tenant ledger synced",
      guardrail: "Telemetry aggregates funded exposure, payout liabilities, billing dunning, and maker-checker queues.",
      defaultPrompt: "Audit cross-tenant funded capital exposure and update Gamma Futures risk tier",
    },
    {
      id: "briefing",
      label: "System alerts",
      placeholder: "Triage open incidents, failed jobs, kill switches or type @ for commands...",
      footerStatus: "Platform incident, job & approval feeds",
      guardrail: "Kill switches, Maker-Checker approvals, and PITR restores require explicit confirmation.",
      defaultPrompt: "Triage open incidents and acknowledge MetaApi provider correlation",
      briefingActionLabel: "Browse Alerts & Incidents",
    },
    {
      id: "review",
      label: "Tenant review",
      placeholder: "Check tenant health, contracts, provisioning sagas or type @ for commands...",
      footerStatus: "Fresh tenant snapshot required",
      freshnessNote: "Fresh snapshot checked when you send",
      guardrail: "Verifies real-time tenant entitlements, SLA standing, contract renewals, and platform overrides.",
      defaultPrompt: "Check tenant health and active modules for Alpha Capital",
    },
  ];
}

export function getQuickActionsForMode(
  role: CopilotRole,
  mode: CopilotModeId,
): CopilotQuickAction[] {
  if (role === "trader") {
    if (mode === "analyze") {
      return [
        {
          id: "tr-qa-xau",
          label: "Analyze XAUUSD 15m",
          hint: "Live spread, blackout check & 1% sizing",
          prompt: "Analyze XAUUSD 15m setup, spread safety and key R:R levels",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-nas",
          label: "Analyze NAS100 1H",
          hint: "Index volatility & risk levels",
          prompt: "Analyze NAS100 1H setup, spread safety and key R:R levels",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-eur",
          label: "Analyze EURUSD 15m",
          hint: "FX spread & session liquidity check",
          prompt: "Analyze EURUSD 15m setup, spread safety and key R:R levels",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-size",
          label: "Calculate 1% Lot Size",
          hint: "Exact lots for 35 pip SL",
          prompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
          impact: "read_only",
          autoRunIfSafe: true,
        },
      ];
    }
    if (mode === "briefing") {
      return [
        {
          id: "tr-qa-usd-news",
          label: "Check USD High-Impact",
          hint: "NFP, CPI & FOMC blackout windows",
          prompt: "Check high-impact USD economic news windows impacting my account",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-cad-news",
          label: "Check CAD Rate Events",
          hint: "BOC rate statement & press conference",
          prompt: "Check high-impact CAD economic news windows impacting my account",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-all-news",
          label: "Full Blackout Check",
          hint: "Check all upcoming restricted releases",
          prompt: "Check high-impact USD & CAD economic news windows impacting my account",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-drawdown-news",
          label: "Check Account Cushion",
          hint: "Verify daily loss room before news",
          prompt: "Check my remaining daily drawdown headroom and promotion progress",
          impact: "read_only",
          autoRunIfSafe: true,
        },
      ];
    }
    if (mode === "review") {
      return [
        {
          id: "tr-qa-dd",
          label: "Check Drawdown Cushion",
          hint: "Daily & max floor room on active account",
          prompt: "Check my remaining daily drawdown headroom and promotion progress",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "tr-qa-payout",
          label: "Prepare Payout Request",
          hint: "Checks KYC, flat positions & profit split",
          prompt: "Request $1,500 payout on my funded account via default method",
          impact: "high_impact",
        },
        {
          id: "tr-qa-switch",
          label: "Switch Active Account",
          hint: "Move focus to Funded or Phase 1/2",
          prompt: "Switch active workspace to my $200K Funded account",
          impact: "operational",
        },
        {
          id: "tr-qa-journal",
          label: "Save Trade Lesson",
          hint: "Record mindset & setup note",
          prompt: "Log a calm XAUUSD London Breakout note in my trading journal",
          impact: "operational",
        },
      ];
    }
    return [
      {
        id: "tr-qa-lot",
        label: "Calculate Lot Size",
        hint: "Solve safe lots for your risk %",
        prompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "tr-qa-dd-chat",
        label: "Check Drawdown Room",
        hint: "Daily & trailing safety check",
        prompt: "Check my remaining daily drawdown headroom and promotion progress",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "tr-qa-duel",
        label: "Start Battle Duel",
        hint: "Same or Cross-Challenge 1v1 match",
        prompt: "Create a $100 Cross-Challenge battle duel for 72h",
        impact: "operational",
      },
      {
        id: "tr-qa-trade",
        label: "Prepare Trade Ticket",
        hint: "Stage BUY/SELL order safely",
        prompt: "Stage BUY 0.5 lots XAUUSD with 30 pip SL in Web Terminal",
        impact: "high_impact",
      },
    ];
  }

  if (role === "prop_admin") {
    if (mode === "analyze") {
      return [
        {
          id: "pf-qa-econ",
          label: "Firm Revenue & Margin",
          hint: "Challenge sales, payouts & net profit",
          prompt: "Show firm revenue margin and funded account exposure digest",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-exposure",
          label: "Notional & Hedged Pairs",
          hint: "Live symbol concentration & liabilities",
          prompt: "Inspect live gross vs net notional exposure, hedged pairs and symbol concentration",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-rules",
          label: "Check Challenge Splits",
          hint: "Audit 2-Step targets & split tiers",
          prompt: "Configure 2-Step evaluation profit split tiers and drawdown limits",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-arena-policy",
          label: "Update Arena Limits",
          hint: "Adjust max wager cap & house rake",
          prompt: "Set firm Battle Arena max stake to $300 and request Cross-Challenge unlock",
          impact: "operational",
        },
      ];
    }
    if (mode === "briefing") {
      return [
        {
          id: "pf-qa-breach",
          label: "Scan Risk Breaches",
          hint: "Count open daily & max drawdown alerts",
          prompt: "Scan open daily drawdown breaches and inspect risk rules",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-fraud-q",
          label: "Review Fraud Queue",
          hint: "Structuring, rapid-cycle & method-reuse",
          prompt: "Review payout fraud queue for structuring and rapid-cycle abuse flags",
          impact: "high_impact",
        },
        {
          id: "pf-qa-appeals-br",
          label: "Triage Open Appeals",
          hint: "Outage claims & breach reversals",
          prompt: "Review open outage claims and breach-dispute appeals in queue",
          impact: "high_impact",
        },
        {
          id: "pf-qa-clusters-br",
          label: "Collusion Clusters",
          hint: "IP-overlap & mirrored-fills ring check",
          prompt: "Inspect IP-overlap and mirrored-fills collusion clusters in risk desk",
          impact: "high_impact",
        },
      ];
    }
    if (mode === "review") {
      return [
        {
          id: "pf-qa-payout-rev",
          label: "Check Payouts > $2K",
          hint: "Surface large pending withdrawals",
          prompt: "Show pending trader payouts over $2,000 and open payout review queue",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-payout-approve",
          label: "Decide Queued Payout",
          hint: "Approve, reject or escalate settlement",
          prompt: "Approve oldest pending payout with verified transaction reference",
          impact: "high_impact",
        },
        {
          id: "pf-qa-split-holds",
          label: "First-Payout Holds",
          hint: "Audit & release eligible tier holds",
          prompt: "Check first-payout holds and release eligible split hold on ACC-10008",
          impact: "high_impact",
        },
        {
          id: "pf-qa-aml-sweep",
          label: "Portfolio AML Sweep",
          hint: "Run rescreening & expiry KYC check",
          prompt: "Run portfolio AML rescreening sweep and check expiring KYC document alerts",
          impact: "operational",
        },
      ];
    }
    return [
      {
        id: "pf-qa-sponsor",
        label: "Publish Sponsored Duel",
        hint: "Launch a $100 + $250 bonus duel",
        prompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h",
        impact: "operational",
      },
      {
        id: "pf-qa-payouts",
        label: "Check Pending Payouts",
        hint: "Review trader withdrawal liability",
        prompt: "Show pending trader payouts over $2,000 and open payout review queue",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pf-qa-coupons",
        label: "Launch Promo Coupon",
        hint: "Create discount code & audit retries",
        prompt: "Create 20% promo coupon LAUNCH20 and audit free-retry commercial policy",
        impact: "operational",
      },
      {
        id: "pf-qa-security-aud",
        label: "Security & Audit Check",
        hint: "Transactions, audit log & 2FA posture",
        prompt: "Audit accounting ledger reconciliation, operator security policies and 2FA",
        impact: "operational",
      },
    ];
  }

  // Platform Super Admin
  if (mode === "analyze") {
    return [
      {
        id: "pa-qa-fleet-risk",
        label: "Fleet Risk & Exposure",
        hint: "Funded capital, floating P&L & caps",
        prompt: "Audit cross-tenant funded capital exposure and update Gamma Futures risk tier",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-billing",
        label: "Billing MRR & Dunning",
        hint: "MRR/ARR, overdue invoices & escalations",
        prompt: "Audit platform MRR, overdue tenant invoices and escalate dunning",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-providers",
        label: "Bridges & Provider Pool",
        hint: "Broker clusters, quarantines & app review",
        prompt: "Inspect broker server clusters, provider pool quarantines and Marketplace app review",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-ai-quota",
        label: "AI Quotas & SOC2",
        hint: "Token usage, rate limits & compliance",
        prompt: "Audit per-tenant AI token quotas, adjust rate limits or generate SOC2 compliance report",
        impact: "read_only",
        autoRunIfSafe: true,
      },
    ];
  }
  if (mode === "briefing") {
    return [
      {
        id: "pa-qa-incidents",
        label: "Triage Open Incidents",
        hint: "Acknowledge MetaApi/Postmark correlations",
        prompt: "Triage open incidents and acknowledge MetaApi provider correlation",
        impact: "operational",
      },
      {
        id: "pa-qa-jobs",
        label: "Retry Failed Jobs",
        hint: "Recover MT5 Account Sync & scheduler",
        prompt: "Inspect scheduler queue and retry failed MT5 Account Sync job",
        impact: "operational",
      },
      {
        id: "pa-qa-webhooks",
        label: "Webhooks & API Keys",
        hint: "Test endpoints or retry failing deliveries",
        prompt: "Audit tenant API keys, send test webhook event or retry failing webhook",
        impact: "operational",
      },
      {
        id: "pa-qa-kill",
        label: "Manage Kill Switch",
        hint: "Halt or restore a fleet module safely",
        prompt: "Engage fleet kill switch for Battle Arena due to feed latency",
        impact: "high_impact",
      },
    ];
  }
  if (mode === "review") {
    return [
      {
        id: "pa-qa-rev-alpha",
        label: "Check Tenant Health",
        hint: "Modules, SLA & Battle Arena limits",
        prompt: "Check tenant health and active modules for Alpha Capital",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-payout-ops",
        label: "Payout Liability Queue",
        hint: "Per-currency exposure, approve or retry",
        prompt: "Inspect per-currency pending payout liability and approve or retry payout queue",
        impact: "high_impact",
      },
      {
        id: "pa-qa-approvals",
        label: "Maker-Checker Queue",
        hint: "Approve or reject eligible escalation",
        prompt: "Approve or reject eligible pending two-operator Maker-Checker request",
        impact: "high_impact",
      },
      {
        id: "pa-qa-view-as",
        label: "View-As & Sessions",
        hint: "Start 15m read-only session or revoke stale",
        prompt: "Start 15m read-only View-As support session for Alpha Capital or revoke stale sessions",
        impact: "high_impact",
      },
    ];
  }
  return [
    {
      id: "pa-qa-connect-integration",
      label: "Configure Tenant Integration (290+)",
      hint: "SendGrid, Stripe, Sumsub, keys & live sync",
      prompt: "Configure SendGrid for Alpha Capital with sender noreply@alphacapital.io in live BYOK mode",
      impact: "operational",
    },
    {
      id: "pa-qa-arena",
      label: "Configure Battle Arena",
      hint: "Allow Cross-Challenge & set stake cap",
      prompt: "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
      impact: "operational",
    },
    {
      id: "pa-qa-flags",
      label: "Manage Feature Flags",
      hint: "Check blast radius & staged rollouts",
      prompt: "Inspect feature flag blast radius or advance AI Insights Beta rollout to 100%",
      impact: "operational",
    },
    {
      id: "pa-qa-rail",
      label: "Approve Checkout Rail",
      hint: "Provision Apple / Google Pay or Crypto",
      prompt: "Approve Apple / Google Pay checkout request for Alpha Capital",
      impact: "operational",
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Role User Stories Catalog                                           */
/* ------------------------------------------------------------------ */

export const COPILOT_USER_STORIES: CopilotUserStory[] = [
  // ── Platform Admin User Stories ──
  {
    id: "pa-story-enable-arena",
    intentId: "platform_configure_arena_tenant",
    role: "platform_admin",
    category: "Battle Arena",
    slashCommand: "/arena-tenant",
    title: "Configure Battle Arena Entitlement for a Firm",
    summary:
      "Provision Battle Arena, allow Cross-Challenge Open duels, or approve a pending firm unlock request directly.",
    samplePrompt:
      "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
    impact: "operational",
    destinationLabel: "Open Battle Arena Governance",
    destinationTarget: "battle-arena",
  },
  {
    id: "pa-story-kill-switch",
    intentId: "platform_toggle_kill_switch",
    role: "platform_admin",
    category: "Emergency Ops",
    slashCommand: "/kill-switch",
    title: "Engage or Release Fleet Module Kill Switch",
    summary:
      "Safely halt or restore a fleet module across all tenants with mandatory audit trail and two-step confirm.",
    samplePrompt:
      "Engage fleet kill switch for Battle Arena due to feed latency",
    impact: "high_impact",
    destinationLabel: "Open Emergency Controls",
    destinationTarget: "emergency-controls",
  },
  {
    id: "pa-story-approve-checkout",
    intentId: "platform_checkout_rail_approval",
    role: "platform_admin",
    category: "Payments",
    slashCommand: "/checkout-rail",
    title: "Provision or Approve Tenant Checkout Rail",
    summary:
      "Approve pending checkout payment rail access requests or update a firm's permitted payment methods.",
    samplePrompt:
      "Approve Apple / Google Pay checkout request for Alpha Capital",
    impact: "operational",
    destinationLabel: "Open Checkout Payment Methods",
    destinationTarget: "tenant-checkout-methods",
  },
  {
    id: "pa-story-pending-task",
    intentId: "platform_triage_pending_inbox",
    role: "platform_admin",
    category: "Operations",
    slashCommand: "/ops-task",
    title: "Queue or Clear Platform Pending Ops Task",
    summary:
      "Log a prioritized cross-tenant ops task in the Operations Inbox or mark open compliance items reviewed.",
    samplePrompt:
      "Create high priority ops task to audit payout exceptions before settlement",
    impact: "operational",
    destinationLabel: "Open Pending Tasks",
    destinationTarget: "pending-tasks",
  },
  {
    id: "pa-story-tenant-health",
    intentId: "platform_inspect_tenant_health",
    role: "platform_admin",
    category: "Tenants",
    slashCommand: "/tenant-health",
    title: "Run Tenant Health & Entitlement Diagnostic",
    summary:
      "Inspect a tenant's enabled modules, plan tier, kill-switch status, and SLA standing without hunting menus.",
    samplePrompt:
      "Check tenant health and active modules for Alpha Capital",
    impact: "read_only",
    destinationLabel: "Open Tenant Health",
    destinationTarget: "tenant-health",
  },
  {
    id: "pa-story-payout-exceptions",
    intentId: "platform_payout_exception_audit",
    role: "platform_admin",
    category: "Finance",
    slashCommand: "/payout-exceptions",
    title: "Triage Cross-Tenant Payout Exceptions",
    summary:
      "Inspect stuck/failed settlement rails, compliance holds, and jump directly into the payout operations queue.",
    samplePrompt:
      "Inspect cross-tenant payout exceptions and compliance holds",
    impact: "read_only",
    destinationLabel: "Open Payout Exceptions",
    destinationTarget: "payout-exceptions",
  },
  {
    id: "pa-story-provision-tenant",
    intentId: "platform_launch_tenant_wizard",
    role: "platform_admin",
    category: "Tenants",
    slashCommand: "/new-tenant",
    title: "Prepare New Prop Firm Provisioning",
    summary:
      "Stage firm name, plan tier, and currency parameters, then jump straight into the tenant creation flow.",
    samplePrompt:
      "Provision new scale plan prop firm named Zenith Markets in USD",
    impact: "operational",
    destinationLabel: "Open Create Tenant",
    destinationTarget: "create-tenant",
  },
  {
    id: "pa-story-audit-bundle",
    intentId: "platform_auditor_evidence_digest",
    role: "platform_admin",
    category: "Governance",
    slashCommand: "/audit-pack",
    title: "Generate Compliance & Maker-Checker Digest",
    summary:
      "Review pending maker-checker approvals and record an audit checkpoint before exporting auditor evidence.",
    samplePrompt:
      "Summarize pending approvals and open auditor evidence pack",
    impact: "read_only",
    destinationLabel: "Open Approval Center",
    destinationTarget: "approval-center",
  },
  {
    id: "pa-story-incidents",
    intentId: "platform_triage_incidents",
    role: "platform_admin",
    category: "Emergency Ops",
    slashCommand: "/incidents",
    title: "Triage Incidents & Provider Correlations",
    summary:
      "Inspect cross-tenant incidents, acknowledge MetaApi/Postmark root-cause correlations, or escalate/resolve open outages.",
    samplePrompt:
      "Triage open incidents and acknowledge MetaApi provider correlation",
    impact: "operational",
    destinationLabel: "Open Incident Center",
    destinationTarget: "incident-center",
  },
  {
    id: "pa-story-jobs",
    intentId: "platform_manage_jobs",
    role: "platform_admin",
    category: "Infrastructure",
    slashCommand: "/jobs",
    title: "Manage Background Jobs & Failed Syncs",
    summary:
      "Inspect scheduled platform jobs, retry failed MT5 Account Sync runs, or pause/resume background workers.",
    samplePrompt:
      "Inspect scheduler queue and retry failed MT5 Account Sync job",
    impact: "operational",
    destinationLabel: "Open Jobs Dashboard",
    destinationTarget: "jobs-dashboard",
  },
  {
    id: "pa-story-backups-dr",
    intentId: "platform_backups_dr",
    role: "platform_admin",
    category: "Infrastructure",
    slashCommand: "/backups",
    title: "Verify Backups, Restore Drills & PITR",
    summary:
      "Run checksum verification on WAL backups, spin up an isolated DR restore drill, or queue a point-in-time recovery.",
    samplePrompt:
      "Verify database backup checksums or start isolated DR restore drill",
    impact: "high_impact",
    destinationLabel: "Open Backups & DR",
    destinationTarget: "backups-dr",
  },
  {
    id: "pa-story-feature-flags",
    intentId: "platform_manage_feature_flags",
    role: "platform_admin",
    category: "Platform Config",
    slashCommand: "/flags",
    title: "Manage Feature Flags & Staged Rollouts",
    summary:
      "Check tenant/account blast radius, advance or roll back staged percentage rollouts, or flip platform flags.",
    samplePrompt:
      "Inspect feature flag blast radius or advance AI Insights Beta rollout to 100%",
    impact: "operational",
    destinationLabel: "Open Feature Flags",
    destinationTarget: "feature-flags",
  },
  {
    id: "pa-story-fleet-risk",
    intentId: "platform_fleet_risk_exposure",
    role: "platform_admin",
    category: "Risk & Security",
    slashCommand: "/fleet-risk",
    title: "Audit Fleet Risk & Funded Exposure Caps",
    summary:
      "Aggregate cross-tenant funded capital, floating P&L, drawdown utilization, and tune tenant risk tier or leverage caps.",
    samplePrompt:
      "Audit cross-tenant funded capital exposure and update Gamma Futures risk tier",
    impact: "operational",
    destinationLabel: "Open Fleet Risk Exposure",
    destinationTarget: "fleet-risk-exposure",
  },
  {
    id: "pa-story-risk-engine",
    intentId: "platform_manage_risk_engine",
    role: "platform_admin",
    category: "Risk & Security",
    slashCommand: "/risk-engine",
    title: "Configure Global Risk Engine & Thresholds",
    summary:
      "Audit or toggle global automated risk rules (intraday DD, consistency, copy-detect) and tune breach warning thresholds.",
    samplePrompt:
      "Inspect global risk engine rules and tune breach near-miss thresholds",
    impact: "operational",
    destinationLabel: "Open Risk Engine",
    destinationTarget: "risk-engine",
  },
  {
    id: "pa-story-payout-ops",
    intentId: "platform_intervene_payout",
    role: "platform_admin",
    category: "Finance",
    slashCommand: "/payout-ops",
    title: "Intervene on Cross-Tenant Payout Queue",
    summary:
      "Compute per-currency pending payout liability & aging buckets and approve, hold, release, or retry queued settlements.",
    samplePrompt:
      "Inspect per-currency pending payout liability and approve or retry payout queue",
    impact: "high_impact",
    destinationLabel: "Open Payout Operations",
    destinationTarget: "payout-operations",
  },
  {
    id: "pa-story-billing-dunning",
    intentId: "platform_billing_dunning",
    role: "platform_admin",
    category: "Finance",
    slashCommand: "/billing",
    title: "Audit Platform MRR, Invoices & Dunning",
    summary:
      "Inspect SaaS MRR/ARR breakdown, past-due tenant invoices, create a billing statement, or escalate dunning steps.",
    samplePrompt:
      "Audit platform MRR, overdue tenant invoices and escalate dunning",
    impact: "operational",
    destinationLabel: "Open Platform Billing",
    destinationTarget: "platform-billing",
  },
  {
    id: "pa-story-tenant-lifecycle",
    intentId: "platform_tenant_lifecycle_action",
    role: "platform_admin",
    category: "Tenants",
    slashCommand: "/lifecycle",
    title: "Manage Tenant Lifecycle, Contracts & Residency",
    summary:
      "Inspect tenant commercial contracts, renewal status, data-residency pins, or transition lifecycle status.",
    samplePrompt:
      "Inspect tenant contracts, renewal status and lifecycle stage for Beta Trading",
    impact: "high_impact",
    destinationLabel: "Open Tenant Lifecycle",
    destinationTarget: "tenant-lifecycle",
  },
  {
    id: "pa-story-provisioning-saga",
    intentId: "platform_manage_provisioning_saga",
    role: "platform_admin",
    category: "Tenants",
    slashCommand: "/provisioning",
    title: "Recover Blocked Tenant Provisioning Sagas",
    summary:
      "Inspect tenant onboarding saga jobs and retry blocked DNS/IdP steps or re-attach stale provisioning flows.",
    samplePrompt:
      "Inspect provisioning saga pipeline and resume blocked tenant DNS steps",
    impact: "operational",
    destinationLabel: "Open Provisioning Saga",
    destinationTarget: "provisioning-saga",
  },
  {
    id: "pa-story-security-sessions",
    intentId: "platform_security_sessions_impersonation",
    role: "platform_admin",
    category: "Risk & Security",
    slashCommand: "/security",
    title: "Manage View-As Impersonation & Sessions",
    summary:
      "Start an audited 15-minute read-only View-As support session for a prop firm or revoke stale operator sessions.",
    samplePrompt:
      "Start 15m read-only View-As support session for Alpha Capital or revoke stale sessions",
    impact: "high_impact",
    destinationLabel: "Open Security Overview",
    destinationTarget: "security-overview",
  },
  {
    id: "pa-story-decide-approval",
    intentId: "platform_decide_approval",
    role: "platform_admin",
    category: "Governance",
    slashCommand: "/approve",
    title: "Decide Two-Operator Maker-Checker Request",
    summary:
      "Inspect open two-operator escalation requests, enforce self-approval protection, and approve or reject eligible changes.",
    samplePrompt:
      "Approve or reject eligible pending two-operator Maker-Checker request",
    impact: "high_impact",
    destinationLabel: "Open Approval Center",
    destinationTarget: "approval-center",
  },
  {
    id: "pa-story-webhooks-apikeys",
    intentId: "platform_manage_webhooks_apikeys",
    role: "platform_admin",
    category: "Developer",
    slashCommand: "/developer",
    title: "Operate Tenant Webhooks & API Keys",
    summary:
      "Audit tenant API keys, dispatch live test webhook events, pause/resume endpoints, or re-drive failing webhooks.",
    samplePrompt:
      "Audit tenant API keys, send test webhook event or retry failing webhook",
    impact: "operational",
    destinationLabel: "Open Webhooks Console",
    destinationTarget: "webhooks",
  },
  {
    id: "pa-story-announcements",
    intentId: "platform_broadcast_announcement",
    role: "platform_admin",
    category: "Content & Comms",
    slashCommand: "/announce",
    title: "Broadcast or Expire Platform Announcements",
    summary:
      "Publish fleet-wide or tenant-scoped operational banners and maintenance notices or expire stale announcements.",
    samplePrompt:
      "Publish fleet-wide platform announcement or maintenance notice to all prop firms",
    impact: "operational",
    destinationLabel: "Open Announcements",
    destinationTarget: "announcements",
  },
  {
    id: "pa-story-ai-quota-compliance",
    intentId: "platform_ai_quota_compliance",
    role: "platform_admin",
    category: "Platform Config",
    slashCommand: "/ai-quota",
    title: "Manage AI Token Quotas & Compliance Reports",
    summary:
      "Audit per-tenant AI spend and quota warnings, override monthly limits, or generate SOC2/GDPR compliance reports.",
    samplePrompt:
      "Audit per-tenant AI token quotas, adjust rate limits or generate SOC2 compliance report",
    impact: "operational",
    destinationLabel: "Open AI Usage & Quotas",
    destinationTarget: "ai-usage-quota",
  },
  {
    id: "pa-story-marketplace-providers",
    intentId: "platform_manage_marketplace_providers",
    role: "platform_admin",
    category: "Infrastructure",
    slashCommand: "/providers",
    title: "Manage Provider Pool, Bridges & Marketplace",
    summary:
      "Inspect degraded broker clusters, quarantine/release messaging pool allocations, and re-run Marketplace app sandboxes.",
    samplePrompt:
      "Inspect broker server clusters, provider pool quarantines and Marketplace app review",
    impact: "operational",
    destinationLabel: "Open Provider Pool",
    destinationTarget: "provider-pool",
  },
  {
    id: "pa-story-prop-roles",
    intentId: "platform_manage_prop_roles",
    role: "platform_admin",
    category: "Governance",
    slashCommand: "/prop-roles",
    title: "Govern Prop Firm Role Templates & Module Access",
    summary:
      "Create or configure prop firm Super Admin, Sub-Admin, and specialized roles with granular Read/Write access across all 12 modules.",
    samplePrompt:
      "Create a prop firm sub-admin role with read access to trading and write access to risk and payouts",
    impact: "operational",
    destinationLabel: "Open Prop Firm Roles & Governance",
    destinationTarget: "platform-prop-firm-roles",
  },
  {
    id: "pa-story-configure-tenant-integration",
    intentId: "platform_configure_tenant_integration",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/connect-provider",
    title: "Configure External Integration for a Tenant (290+ Providers)",
    summary:
      "Write-only assisted setup for any of the 290 canonical providers (SendGrid, Stripe, Sumsub, Twilio, OneZero, OpenAI, etc.) — validates credentials, masks secrets to fingerprints, and syncs live to Prop Admin.",
    samplePrompt:
      "Configure SendGrid for Alpha Capital with sender noreply@alphacapital.io in live BYOK mode",
    impact: "operational",
    destinationLabel: "Open Integrations Tenant Setup",
    destinationTarget: "integrations",
  },
  {
    id: "pa-story-byok-tier-matrix",
    intentId: "platform_govern_byok_tier_matrix",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/byok-matrix",
    title: "Govern 35-Category BYOK Tier Matrix & Per-Tenant Overrides",
    summary:
      "Update Starter, Growth, or Enterprise BYOK entitlements (Disabled, Pool Only, BYOK Allowed, Pool + BYOK Failover) across all 35 categories or issue audited per-tenant overrides.",
    samplePrompt:
      "Set Payment Gateways & Local APMs BYOK tier matrix on Growth tier to Pool + BYOK Failover",
    impact: "operational",
    destinationLabel: "Open Provider Pool & BYOK Matrix",
    destinationTarget: "provider-pool",
  },
  {
    id: "pa-story-master-vault",
    intentId: "platform_master_vault_rotation_breaker",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/vault-rotate",
    title: "Rotate Master Pooled Vault Keys & Trip Circuit Breakers",
    summary:
      "Perform zero-downtime dual-key rotation (24h/72h/0h grace) with fingerprint masking across Hybrid and Platform-Brokered master credentials, or trip/restore circuit breakers.",
    samplePrompt:
      "Rotate master pooled vault key for Stripe with 24h dual-key grace period",
    impact: "high_impact",
    destinationLabel: "Open Master Pooled Vault",
    destinationTarget: "provider-registry",
  },
  {
    id: "pa-story-failover-chains",
    intentId: "platform_manage_failover_chains",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/failover-chain",
    title: "Configure Multi-Provider Failover Chains (18 Failover Groups)",
    summary:
      "Reorder primary, secondary, and tertiary fallback providers across all 18 failover-enabled categories so critical emails, checkouts, payouts, and KYC checks never drop.",
    samplePrompt:
      "Update failover chain for Transactional Email to postmark, resend, aws-ses",
    impact: "operational",
    destinationLabel: "Open Provider Pool & Failover",
    destinationTarget: "provider-pool",
  },
  {
    id: "pa-story-byok-fleet-dlq",
    intentId: "platform_triage_byok_fleet_dlq",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/byok-dlq",
    title: "Triage Fleet BYOK Health, Zero-Knowledge Alerts & Provider Webhook DLQ",
    summary:
      "Inspect 35-category Pool vs. BYOK fleet health, dispatch zero-knowledge alerts to tenant admins on degraded rails, and replay quarantined provider webhook DLQ events chronologically.",
    samplePrompt:
      "Triage degraded tenant BYOK connectors, notify tenant admins and replay quarantined provider webhook DLQ",
    impact: "operational",
    destinationLabel: "Open Integrations Fleet Telemetry",
    destinationTarget: "integrations",
  },
  {
    id: "pa-story-pool-pricing",
    intentId: "platform_two_tier_pool_pricing",
    role: "platform_admin",
    category: "External Integrations",
    slashCommand: "/pool-pricing",
    title: "Configure Two-Tier Pool vs. BYOK Mode & Wholesale COGS/Markup Pricing",
    summary:
      "Toggle Shared Pool availability and adjust inline wholesale COGS vs. tenant-billed markup unit pricing across the 10 enterprise integration domains.",
    samplePrompt:
      "Update Two-Tier wholesale COGS and tenant billed markup pricing for Sumsub in shared pool",
    impact: "operational",
    destinationLabel: "Open Two-Tier Control Plane",
    destinationTarget: "provider-registry",
  },

  // ── Prop Firm Admin User Stories ──
  {
    id: "pf-story-sponsor-duel",
    intentId: "prop_launch_sponsored_duel",
    role: "prop_admin",
    category: "Battle Arena",
    slashCommand: "/sponsor-duel",
    title: "Publish a Sponsored Battle Arena Duel",
    summary:
      "Create an open Same-Challenge or Cross-Challenge duel in your firm's Battle Arena with custom stake and duration.",
    samplePrompt:
      "Create a $100 Cross-Challenge Battle Arena duel for 72h",
    impact: "operational",
    destinationLabel: "Open Battle Arena",
    destinationTarget: "battle-arena",
  },
  {
    id: "pf-story-arena-policy",
    intentId: "prop_update_arena_mode",
    role: "prop_admin",
    category: "Battle Arena",
    slashCommand: "/arena-policy",
    title: "Configure Firm Battle Rules or Request Unlock",
    summary:
      "Adjust firm stake caps/rake split or submit a Cross-Challenge unlock request to the Platform Super Admin.",
    samplePrompt:
      "Set firm Battle Arena max stake to $300 and request Cross-Challenge unlock",
    impact: "operational",
    destinationLabel: "Open Battle Arena",
    destinationTarget: "battle-arena",
  },
  {
    id: "pf-story-payout-triage",
    intentId: "prop_triage_pending_payouts",
    role: "prop_admin",
    category: "Payouts",
    slashCommand: "/payout-queue",
    title: "Review Pending Trader Withdrawals",
    summary:
      "Scan pending payouts, total liability, and KYC readiness across your firm, then jump directly into Pending Payouts.",
    samplePrompt:
      "Show pending trader payouts over $2,000 and open payout review queue",
    impact: "read_only",
    destinationLabel: "Open Pending Payouts",
    destinationTarget: "payouts-pending",
  },
  {
    id: "pf-story-payout-decide",
    intentId: "prop_process_payout_decision",
    role: "prop_admin",
    category: "Payouts",
    slashCommand: "/payout-decide",
    title: "Approve, Reject or Escalate Queued Payout",
    summary:
      "Execute a live settlement decision with AML & fraud chokepoint enforcement and automatic provider TX tracking.",
    samplePrompt:
      "Approve oldest pending payout with verified transaction reference",
    impact: "high_impact",
    destinationLabel: "Open Pending Payouts",
    destinationTarget: "payouts-pending",
  },
  {
    id: "pf-story-split-holds",
    intentId: "prop_manage_profit_split_holds",
    role: "prop_admin",
    category: "Payouts",
    slashCommand: "/split-holds",
    title: "Manage Profit Split First-Payout Holds",
    summary:
      "Inspect trader profit split tiers, trading-day gates, and release verified first-payout holds on eligible accounts.",
    samplePrompt:
      "Check first-payout holds and release eligible split hold on ACC-10008",
    impact: "high_impact",
    destinationLabel: "Open Profit Split Tiers",
    destinationTarget: "profit-split-tiers",
  },
  {
    id: "pf-story-checkout-methods",
    intentId: "prop_toggle_checkout_method",
    role: "prop_admin",
    category: "Checkout",
    slashCommand: "/checkout",
    title: "Toggle Trader Checkout Payment Method",
    summary:
      "Enable or disable a provisioned trader payment method (Cards, Crypto USDC, Bank Wire) for challenge purchases.",
    samplePrompt:
      "Enable Crypto checkout method for challenge buyers",
    impact: "operational",
    destinationLabel: "Open Checkout Methods",
    destinationTarget: "checkout-payment-methods",
  },
  {
    id: "pf-story-risk-breaches",
    intentId: "prop_scan_breaches_risk",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/risk-scan",
    title: "Scan Open Breaches & High-Risk Accounts",
    summary:
      "Aggregate open daily/max drawdown breaches and critical risk signals in your tenant, then open Breaches.",
    samplePrompt:
      "Scan open daily drawdown breaches and inspect risk rules",
    impact: "read_only",
    destinationLabel: "Open Breaches Queue",
    destinationTarget: "breaches",
  },
  {
    id: "pf-story-payout-fraud",
    intentId: "prop_review_payout_fraud_queue",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/fraud-queue",
    title: "Review & Verdict Payout Fraud Queue",
    summary:
      "Inspect structuring, rapid-cycle, and method-reuse fraud flags and clear, block, or escalate flagged withdrawals.",
    samplePrompt:
      "Review payout fraud queue for structuring and rapid-cycle abuse flags",
    impact: "high_impact",
    destinationLabel: "Open Payout Fraud Queue",
    destinationTarget: "payout-fraud-queue",
  },
  {
    id: "pf-story-collusion-clusters",
    intentId: "prop_triage_collusion_clusters",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/clusters",
    title: "Triage Collusion & Correlation Clusters",
    summary:
      "Detect IP-overlap, method-reuse, mirrored-fills, and shared-referral clusters and escalate multi-signal rings.",
    samplePrompt:
      "Inspect IP-overlap and mirrored-fills collusion clusters in risk desk",
    impact: "high_impact",
    destinationLabel: "Open Correlation Clusters",
    destinationTarget: "correlation-clusters",
  },
  {
    id: "pf-story-pre-trade-guardrails",
    intentId: "prop_manage_pre_trade_guardrails",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/restrictions",
    title: "Manage Pre-Trade News & Symbol Guardrails",
    summary:
      "Inspect active news blackout windows, symbol deny-lists, leverage caps, or publish a new execution guardrail.",
    samplePrompt:
      "Audit pre-trade news blackout windows, symbol deny-lists and leverage caps",
    impact: "operational",
    destinationLabel: "Open Pre-Trade Restrictions",
    destinationTarget: "pre-trade-restrictions",
  },
  {
    id: "pf-story-drawdown-risk-rules",
    intentId: "prop_audit_drawdown_risk_rules",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/risk-rules",
    title: "Audit Drawdown Models & Risk Rule Engine",
    summary:
      "Inspect trailing vs static drawdown watermarks, toggle automated risk rules, or acknowledge open risk alerts.",
    samplePrompt:
      "Audit trailing vs static drawdown models and automated risk engine rules",
    impact: "operational",
    destinationLabel: "Open Risk Rule Engine",
    destinationTarget: "risk-rule-engine",
  },
  {
    id: "pf-story-kyc-queue",
    intentId: "prop_inspect_kyc_backlog",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/kyc-backlog",
    title: "Inspect Pending KYC Verification Backlog",
    summary:
      "Summarize pending and high-risk identity reviews blocking trader payouts and open the KYC review queue.",
    samplePrompt:
      "Check pending KYC verifications holding funded payouts",
    impact: "read_only",
    destinationLabel: "Open KYC Reviews",
    destinationTarget: "kyc-reviews",
  },
  {
    id: "pf-story-portfolio-aml-screening",
    intentId: "prop_audit_portfolio_aml_screening",
    role: "prop_admin",
    category: "Risk & Compliance",
    slashCommand: "/screening",
    title: "Run Portfolio AML Rescreening & KYC Alerts",
    summary:
      "Audit ongoing PEP/sanctions screening coverage, trigger manual portfolio rescreening, and acknowledge expiry alerts.",
    samplePrompt:
      "Run portfolio AML rescreening sweep and check expiring KYC document alerts",
    impact: "operational",
    destinationLabel: "Open Portfolio Screening",
    destinationTarget: "portfolio-screening",
  },
  {
    id: "pf-story-economics",
    intentId: "prop_firm_economics_digest",
    role: "prop_admin",
    category: "Economics",
    slashCommand: "/economics",
    title: "Firm Revenue, Payout Ratio & Cohort Digest",
    summary:
      "Calculate current challenge revenue, total payouts, profit margin, and funded trader counts with a link to Economics.",
    samplePrompt:
      "Show firm revenue margin and funded account exposure digest",
    impact: "read_only",
    destinationLabel: "Open Economics Cockpit",
    destinationTarget: "economics-cockpit",
  },
  {
    id: "pf-story-firm-exposure",
    intentId: "prop_monitor_firm_exposure",
    role: "prop_admin",
    category: "Economics",
    slashCommand: "/exposure",
    title: "Monitor Gross/Net Notional & Hedged Pairs",
    summary:
      "Inspect real-time net vs gross exposure across top symbols, hedged account pairs, and per-program liabilities.",
    samplePrompt:
      "Inspect live gross vs net notional exposure, hedged pairs and symbol concentration",
    impact: "read_only",
    destinationLabel: "Open Firm Exposure",
    destinationTarget: "firm-exposure",
  },
  {
    id: "pf-story-challenge-rules",
    intentId: "prop_configure_challenge_plan",
    role: "prop_admin",
    category: "Challenges & Growth",
    slashCommand: "/challenge-rules",
    title: "Review Challenge Rules & Profit Split Tiers",
    summary:
      "Audit evaluation profit targets, drawdown thresholds, and jump straight into challenge plan configuration.",
    samplePrompt:
      "Configure 2-Step evaluation profit split tiers and drawdown limits",
    impact: "read_only",
    destinationLabel: "Open Profit Split Tiers",
    destinationTarget: "profit-split-tiers",
  },
  {
    id: "pf-story-scaling-milestones",
    intentId: "prop_manage_scaling_milestones",
    role: "prop_admin",
    category: "Challenges & Growth",
    slashCommand: "/scaling-ops",
    title: "Manage Scaling Plan Milestones & Upgrades",
    summary:
      "Audit funded trader capital scaling progress, milestone thresholds, and tune profit-target criteria.",
    samplePrompt:
      "Review funded scaling plan milestones and capital upgrade targets",
    impact: "operational",
    destinationLabel: "Open Scaling Plan",
    destinationTarget: "scaling-plan",
  },
  {
    id: "pf-story-commercial-coupons",
    intentId: "prop_manage_commercial_coupons",
    role: "prop_admin",
    category: "Challenges & Growth",
    slashCommand: "/coupons",
    title: "Create Promo Coupons & Audit Retry Policy",
    summary:
      "Inspect free-retry, fee-credit, and refund commercial policies or launch a new challenge discount coupon code.",
    samplePrompt:
      "Create 20% promo coupon LAUNCH20 and audit free-retry commercial policy",
    impact: "operational",
    destinationLabel: "Open Commercial Policy",
    destinationTarget: "challenge-commercial-policy",
  },
  {
    id: "pf-story-competitions-ops",
    intentId: "prop_operate_competitions",
    role: "prop_admin",
    category: "Challenges & Growth",
    slashCommand: "/competitions",
    title: "Operate Monthly Firm Trading Competitions",
    summary:
      "Track active/upcoming tournaments, entrant counts, prize pools, or start, pause, or toggle registration.",
    samplePrompt:
      "Inspect monthly firm trading competitions, entrants and prize pools",
    impact: "operational",
    destinationLabel: "Open Competitions",
    destinationTarget: "competitions",
  },
  {
    id: "pf-story-accounts-traders",
    intentId: "prop_review_accounts_traders",
    role: "prop_admin",
    category: "Trading & Support",
    slashCommand: "/accounts",
    title: "Review Trader Cohorts, Accounts & Positions",
    summary:
      "Summarize Phase 1, Phase 2, Funded, and Breached accounts plus live floating exposure across your trader book.",
    samplePrompt:
      "Review Phase 1, Phase 2 and Funded trading accounts and open positions",
    impact: "read_only",
    destinationLabel: "Open Trading Accounts",
    destinationTarget: "trading-accounts",
  },
  {
    id: "pf-story-trader-appeals",
    intentId: "prop_resolve_trader_appeals",
    role: "prop_admin",
    category: "Trading & Support",
    slashCommand: "/appeals",
    title: "Resolve Trader Outage & Breach Appeals",
    summary:
      "Inspect open outage claims and breach-dispute appeals and accept (with breach reversal) or reject queued cases.",
    samplePrompt:
      "Review open outage claims and breach-dispute appeals in queue",
    impact: "high_impact",
    destinationLabel: "Open Appeals Queue",
    destinationTarget: "appeals-queue",
  },
  {
    id: "pf-story-support-crm-growth",
    intentId: "prop_triage_support_crm_growth",
    role: "prop_admin",
    category: "Trading & Support",
    slashCommand: "/support-crm",
    title: "Triage Support SLA, CRM Pipeline & Affiliates",
    summary:
      "Inspect urgent/open support tickets, CRM qualified pipeline, marketing campaign ROI, and top affiliate commissions.",
    samplePrompt:
      "Triage urgent support tickets, CRM pipeline deals, campaigns and affiliate ROI",
    impact: "read_only",
    destinationLabel: "Open Support Tickets",
    destinationTarget: "support-tickets",
  },
  {
    id: "pf-story-accounting-security",
    intentId: "prop_audit_accounting_security",
    role: "prop_admin",
    category: "Security & Audit",
    slashCommand: "/audit-security",
    title: "Audit Ledger Reconciliation & Operator 2FA",
    summary:
      "Inspect posted/pending accounting entries, recent audit trail events, and enforce 2FA or IP allowlist policies.",
    samplePrompt:
      "Audit accounting ledger reconciliation, operator security policies and 2FA",
    impact: "operational",
    destinationLabel: "Open Operator Security",
    destinationTarget: "operator-security",
  },
  {
    id: "pf-story-team-roles",
    intentId: "prop_manage_team_roles",
    role: "prop_admin",
    category: "Security & Audit",
    slashCommand: "/team",
    title: "Manage Prop Firm Staff Roles & Granular Resource Access",
    summary:
      "Invite staff operators, create sub-admin/super-admin roles, and configure read/write permissions across modules.",
    samplePrompt:
      "Manage prop firm staff roles and granular resource read/write access",
    impact: "operational",
    destinationLabel: "Open Team & Access",
    destinationTarget: "team-roles",
  },

  // ── Trader Portal User Stories ──
  {
    id: "tr-story-position-size",
    intentId: "trader_calculate_lot_size",
    role: "trader",
    category: "Risk & Sizing",
    slashCommand: "/size",
    title: "Calculate Optimal Lot Size & Risk",
    summary:
      "Compute exact lot size, dollar risk, 1R/2R/3R targets, and daily-loss safety on your active funded or challenge account.",
    samplePrompt:
      "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
    impact: "read_only",
    destinationLabel: "Open Risk Calculator",
    destinationTarget: "/risk-calculator",
  },
  {
    id: "tr-story-market-analysis",
    intentId: "trader_market_analysis",
    role: "trader",
    category: "Market Analysis",
    slashCommand: "/analyze",
    title: "Analyze Market Spread, Blackouts & R:R Levels",
    summary:
      "Inspect live broker Bid/Ask spread, session liquidity, active news windows, and risk-normalized R:R sizing on the selected symbol.",
    samplePrompt:
      "Analyze XAUUSD 15m setup, spread safety and key R:R levels",
    impact: "read_only",
    destinationLabel: "Open Web Terminal",
    destinationTarget: "/web-terminal",
  },
  {
    id: "tr-story-news-brief",
    intentId: "trader_economic_calendar_brief",
    role: "trader",
    category: "Market News",
    slashCommand: "/news",
    title: "Brief Upcoming High-Impact Economic Releases",
    summary:
      "Check upcoming high-impact macro releases, forecast vs previous values, and trading blackout conflicts on your active account.",
    samplePrompt:
      "Check high-impact USD & CAD economic news windows impacting my account",
    impact: "read_only",
    destinationLabel: "Open Economic Calendar",
    destinationTarget: "/economic-calendar",
  },
  {
    id: "tr-story-battle-duel",
    intentId: "trader_create_battle_duel",
    role: "trader",
    category: "Battle Arena",
    slashCommand: "/battle",
    title: "Create a Same or Cross-Challenge Duel",
    summary:
      "Challenge another trader in Battle Arena with Same-Challenge mirror rules or Cross-Challenge normalized % scoring.",
    samplePrompt:
      "Create a $100 Cross-Challenge battle duel for 72h",
    impact: "operational",
    destinationLabel: "Open Battle Arena",
    destinationTarget: "/battle-arena",
  },
  {
    id: "tr-story-request-payout",
    intentId: "trader_request_payout",
    role: "trader",
    category: "Payouts",
    slashCommand: "/payout",
    title: "Check Eligibility & Request Payout",
    summary:
      "Verify KYC, flat open positions, and withdrawable profit on your funded account, then submit a withdrawal safely.",
    samplePrompt:
      "Request $1,500 payout on my funded account via default method",
    impact: "high_impact",
    destinationLabel: "Open Payout Request",
    destinationTarget: "/payout-request",
  },
  {
    id: "tr-story-drawdown-check",
    intentId: "trader_diagnose_drawdown",
    role: "trader",
    category: "Risk & Sizing",
    slashCommand: "/drawdown",
    title: "Diagnose Drawdown Headroom & Phase Target",
    summary:
      "Check remaining daily loss room, trailing floor cushion, trading days completed, and promotion readiness.",
    samplePrompt:
      "Check my remaining daily drawdown headroom and promotion progress",
    impact: "read_only",
    destinationLabel: "Open Objectives",
    destinationTarget: "/objectives",
  },
  {
    id: "tr-story-stage-trade",
    intentId: "trader_stage_terminal_order",
    role: "trader",
    category: "Execution",
    slashCommand: "/trade",
    title: "Stage or Place Trade Ticket in Terminal",
    summary:
      "Check active news blackout rules and stage a BUY/SELL order with preset lots & SL directly into Web Terminal.",
    samplePrompt:
      "Stage BUY 0.5 lots XAUUSD with 30 pip SL in Web Terminal",
    impact: "high_impact",
    destinationLabel: "Open Web Terminal",
    destinationTarget: "/web-terminal",
  },
  {
    id: "tr-story-switch-account",
    intentId: "trader_switch_account",
    role: "trader",
    category: "Accounts",
    slashCommand: "/switch",
    title: "Switch Active Account or Compare Plans",
    summary:
      "Switch workspace focus to another funded/evaluation account immediately or compare challenge tiers.",
    samplePrompt:
      "Switch active workspace to my $200K Funded account",
    impact: "operational",
    destinationLabel: "Open My Accounts",
    destinationTarget: "/my-accounts",
  },
  {
    id: "tr-story-log-journal",
    intentId: "trader_log_journal",
    role: "trader",
    category: "Analytics",
    slashCommand: "/journal",
    title: "Log a Trade Lesson to My Journal",
    summary:
      "Save a structured post-trade journal note with setup tag, emotion state, and discipline adherence.",
    samplePrompt:
      "Log a calm XAUUSD London Breakout note in my trading journal",
    impact: "operational",
    destinationLabel: "Open Trading Journal",
    destinationTarget: "/trading-journal",
  },
  {
    id: "tr-story-support-ticket",
    intentId: "trader_create_support_ticket",
    role: "trader",
    category: "Support",
    slashCommand: "/support",
    title: "Draft & Submit a Support Desk Ticket",
    summary:
      "Open a pre-populated priority support ticket attached to your active account ID without filling out blank forms.",
    samplePrompt:
      "Open high priority payout support ticket about settlement ETA",
    impact: "operational",
    destinationLabel: "Open Support Tickets",
    destinationTarget: "/support",
  },
  {
    id: "tr-story-open-positions",
    intentId: "trader_manage_open_positions",
    role: "trader",
    category: "Execution",
    slashCommand: "/positions",
    title: "Audit, Breakeven or Flatten Open Positions",
    summary:
      "Review floating P&L and pending orders on your active account, move winning stops to breakeven, or flatten all positions before news/payouts.",
    samplePrompt:
      "Review my open positions and move profitable trades to breakeven",
    impact: "high_impact",
    destinationLabel: "Open Positions",
    destinationTarget: "/trading-positions",
  },
  {
    id: "tr-story-performance-digest",
    intentId: "trader_performance_digest",
    role: "trader",
    category: "Analytics",
    slashCommand: "/performance",
    title: "Summarize Win Rate, Consistency & Setup Edge",
    summary:
      "Compute net P&L, profit factor, consistency rule score, top performing setup tag, and best trading session from your closed trade history.",
    samplePrompt:
      "Summarize my performance analytics, consistency rule score and best setup",
    impact: "read_only",
    destinationLabel: "Open Performance Analytics",
    destinationTarget: "/performance-analytics",
  },
  {
    id: "tr-story-simulator",
    intentId: "trader_simulate_pass_odds",
    role: "trader",
    category: "Risk & Sizing",
    slashCommand: "/simulate",
    title: "Simulate Challenge Pass Odds & Losing Streak Buffer",
    summary:
      "Run a forward pass-probability projection using custom win rate, R:R multiple, and risk per trade against your evaluation target.",
    samplePrompt:
      "Simulate challenge pass odds at 55% win rate, 2R target and 0.75% risk",
    impact: "read_only",
    destinationLabel: "Open Challenge Simulator",
    destinationTarget: "/simulator",
  },
  {
    id: "tr-story-scaling-promotion",
    intentId: "trader_check_scaling_promotion",
    role: "trader",
    category: "Accounts",
    slashCommand: "/scaling",
    title: "Check Scaling Plan Tier or Promote Phase",
    summary:
      "Track funded capital scaling milestones (+25% to 2.0x allocation) or check Phase 1/2 upgrade eligibility and issue certificates.",
    samplePrompt:
      "Check my scaling plan progress and phase promotion status",
    impact: "operational",
    destinationLabel: "Open Scaling Plan",
    destinationTarget: "/scaling-tracker",
  },
  {
    id: "tr-story-trading-plan-rules",
    intentId: "trader_trading_plan_rules",
    role: "trader",
    category: "Accounts",
    slashCommand: "/rules",
    title: "Audit Trading Rules & Add Plan Guardrail",
    summary:
      "Inspect rule adherence across active checklist guardrails or add a new personal execution rule to your Trading Plan.",
    samplePrompt:
      "Audit my trading rules adherence and active plan guardrails",
    impact: "operational",
    destinationLabel: "Open Trading Plan",
    destinationTarget: "/trading-plan-builder",
  },
  {
    id: "tr-story-competitions",
    intentId: "trader_competitions_leaderboard",
    role: "trader",
    category: "Community",
    slashCommand: "/compete",
    title: "Check Competition Rank or Join Tournament",
    summary:
      "Review live monthly tournament percentile, gap to Top-10 cash prize zone, or register a demo competition account in one step.",
    samplePrompt:
      "Check my December competition rank and prize cutoff gap",
    impact: "operational",
    destinationLabel: "Open Competitions",
    destinationTarget: "/competitions",
  },
  {
    id: "tr-story-marketplace-challenge",
    intentId: "trader_marketplace_challenge",
    role: "trader",
    category: "Marketplace",
    slashCommand: "/marketplace",
    title: "Compare Challenge Plans or Start New Account",
    summary:
      "Compare 2-Step, 1-Step Express, and Instant Funded specs (fee, split, trailing vs static DD) and optionally provision a new account.",
    samplePrompt:
      "Compare $100K 2-Step Pro challenge specs on cTrader in Marketplace",
    impact: "high_impact",
    destinationLabel: "Open Marketplace",
    destinationTarget: "/marketplace",
  },
  {
    id: "tr-story-payout-eligibility",
    intentId: "trader_payout_eligibility_docs",
    role: "trader",
    category: "Payouts",
    slashCommand: "/payout-check",
    title: "Verify Payout Eligibility, Statements & Tax Docs",
    summary:
      "Inspect all withdrawal readiness checks alongside signed agreements, payout certificates, monthly statements, and YTD tax records.",
    samplePrompt:
      "Check my payout eligibility checklist, certificates and tax statement",
    impact: "read_only",
    destinationLabel: "Open Payout Eligibility",
    destinationTarget: "/payout-eligibility",
  },
  {
    id: "tr-story-referral-rewards",
    intentId: "trader_referral_rewards",
    role: "trader",
    category: "Community",
    slashCommand: "/referrals",
    title: "Check Partner Tier & Claim Referral Rewards",
    summary:
      "View partner commission tier, active trader referrals, and claim available affiliate earnings to your default withdrawal method.",
    samplePrompt:
      "Check my referral partner tier and available commission rewards",
    impact: "operational",
    destinationLabel: "Open Referrals",
    destinationTarget: "/referrals",
  },
  {
    id: "tr-story-security-kyc",
    intentId: "trader_account_security_kyc",
    role: "trader",
    category: "Security & KYC",
    slashCommand: "/security",
    title: "Audit KYC, Security Sessions, Alerts & API Keys",
    summary:
      "Inspect KYC verification, 2FA, active device sessions, and unread alerts, or clear notifications and issue a read-only API token.",
    samplePrompt:
      "Audit my KYC verification status, active security sessions and unread alerts",
    impact: "operational",
    destinationLabel: "Open Profile & Security",
    destinationTarget: "/profile-security",
  },
];

/* ------------------------------------------------------------------ */
/* Entity & Parameter Extraction Helpers                               */
/* ------------------------------------------------------------------ */

function extractNumber(
  text: string,
  patterns: RegExp[],
  fallback: number,
  min?: number,
  max?: number,
): number {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const cleaned = m[1].replace(/,/g, "");
      const n = Number(cleaned);
      if (Number.isFinite(n)) {
        if (min !== undefined && n < min) return min;
        if (max !== undefined && n > max) return max;
        return n;
      }
    }
  }
  return fallback;
}

function extractTenantMatch(
  text: string,
  context?: CopilotPlanningContext,
): string {
  const lower = text.toLowerCase();
  if (lower.includes("beta")) return "tenant-beta";
  if (lower.includes("gamma")) return "tenant-gamma";
  if (lower.includes("alpha")) return "tenant-alpha";
  if (context?.tenantId && context.tenantId !== "platform") {
    return context.tenantId;
  }
  return "tenant-alpha";
}

function extractSymbol(text: string, defaultSymbol = "XAUUSD"): string {
  const upper = text.toUpperCase();
  const candidates = ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "NAS100", "SP500", "BTCUSD"];
  for (const sym of candidates) {
    if (upper.includes(sym)) return sym;
  }
  if (upper.includes("GOLD")) return "XAUUSD";
  if (upper.includes("NASDAQ") || upper.includes("NAS")) return "NAS100";
  if (upper.includes("BITCOIN") || upper.includes("BTC")) return "BTCUSD";
  if (upper.includes("EURO") || upper.includes("EUR")) return "EURUSD";
  if (upper.includes("CABLE") || upper.includes("GBP")) return "GBPUSD";
  return defaultSymbol;
}

function extractDuration(text: string): "1h" | "24h" | "72h" | "7d" {
  const lower = text.toLowerCase();
  if (/\b1\s*h|sprint|60\s*min/.test(lower)) return "1h";
  if (/\b24\s*h|1\s*day|daily/.test(lower)) return "24h";
  if (/\b7\s*d|1\s*week|weekly/.test(lower)) return "7d";
  return "72h";
}

function extractBattleCompatibility(
  text: string,
): "same_challenge" | "cross_challenge" {
  const lower = text.toLowerCase();
  if (lower.includes("same") || lower.includes("mirror")) {
    return "same_challenge";
  }
  return "cross_challenge";
}

function extractPaymentMethodId(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("apple") || lower.includes("google") || lower.includes("wallet")) {
    return "apple_google_pay";
  }
  if (lower.includes("crypto") || lower.includes("usdc") || lower.includes("usdt")) {
    return "crypto";
  }
  if (lower.includes("wire") || lower.includes("bank") || lower.includes("sepa")) {
    return "bank_wire";
  }
  if (lower.includes("paypal")) return "paypal";
  if (lower.includes("skrill") || lower.includes("neteller")) return "skrill_neteller";
  if (lower.includes("local") || lower.includes("apm") || lower.includes("pix")) {
    return "local_apm";
  }
  return "cards";
}

function extractKillSwitchModule(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("payout")) return "payouts";
  if (lower.includes("risk")) return "risk";
  if (lower.includes("trading")) return "trading";
  if (lower.includes("ai")) return "ai";
  return "battle-arena";
}

/* ------------------------------------------------------------------ */
/* Intent Scoring & Planning                                           */
/* ------------------------------------------------------------------ */

interface IntentMatcherRule {
  intentId: string;
  role: CopilotRole;
  primaryKeywords: string[];
  contextKeywords: string[];
  slash: string;
}

const INTENT_RULES: IntentMatcherRule[] = [
  // Platform Admin
  {
    intentId: "platform_toggle_kill_switch",
    role: "platform_admin",
    slash: "/kill-switch",
    primaryKeywords: ["kill switch", "killswitch", "halt", "disable module", "engage", "release switch", "emergency"],
    contextKeywords: ["latency", "outage"],
  },
  {
    intentId: "platform_configure_arena_tenant",
    role: "platform_admin",
    slash: "/arena-tenant",
    primaryKeywords: ["battle arena", "cross-challenge", "cross challenge", "same-challenge", "wager", "duel", "arena"],
    contextKeywords: ["enable", "cap", "max"],
  },
  {
    intentId: "platform_checkout_rail_approval",
    role: "platform_admin",
    slash: "/checkout-rail",
    primaryKeywords: ["checkout", "payment rail", "apple", "google pay", "crypto", "stripe", "cards", "rail"],
    contextKeywords: ["approve", "method", "request"],
  },
  {
    intentId: "platform_triage_pending_inbox",
    role: "platform_admin",
    slash: "/ops-task",
    primaryKeywords: ["ops task", "pending task", "pending ops", "high priority ops", "inbox", "todo", "review all", "clear"],
    contextKeywords: ["task", "queue", "priority", "audit"],
  },
  {
    intentId: "platform_inspect_tenant_health",
    role: "platform_admin",
    slash: "/tenant-health",
    primaryKeywords: ["tenant health", "diagnostic", "active modules", "sla standing"],
    contextKeywords: ["health", "inspect", "alpha", "beta", "gamma", "modules"],
  },
  {
    intentId: "platform_payout_exception_audit",
    role: "platform_admin",
    slash: "/payout-exceptions",
    primaryKeywords: ["payout exception", "stuck payout", "failed payout", "compliance hold"],
    contextKeywords: ["payout", "hold", "settlement", "exceptions"],
  },
  {
    intentId: "platform_launch_tenant_wizard",
    role: "platform_admin",
    slash: "/new-tenant",
    primaryKeywords: ["new tenant", "create tenant", "onboard", "prop firm named", "provision new", "launch tenant"],
    contextKeywords: ["firm", "wizard", "scale", "enterprise"],
  },
  {
    intentId: "platform_auditor_evidence_digest",
    role: "platform_admin",
    slash: "/audit-pack",
    primaryKeywords: ["auditor", "evidence pack", "pending approvals", "compliance digest", "audit bundle"],
    contextKeywords: ["audit", "compliance", "export", "summarize"],
  },
  {
    intentId: "platform_triage_incidents",
    role: "platform_admin",
    slash: "/incidents",
    primaryKeywords: ["incident", "incidents", "incident center", "provider correlation", "correlate", "outage"],
    contextKeywords: ["metaapi", "postmark", "acknowledge", "triage", "resolve", "escalate"],
  },
  {
    intentId: "platform_manage_jobs",
    role: "platform_admin",
    slash: "/jobs",
    primaryKeywords: ["scheduler", "background job", "background jobs", "sync job", "account sync", "retry failed", "cron", "jobs"],
    contextKeywords: ["mt5", "pause", "resume", "worker"],
  },
  {
    intentId: "platform_backups_dr",
    role: "platform_admin",
    slash: "/backups",
    primaryKeywords: ["backup", "backups", "checksum", "checksums", "restore drill", "pitr", "disaster recovery", "point-in-time"],
    contextKeywords: ["wal", "verify", "dr", "isolated"],
  },
  {
    intentId: "platform_manage_feature_flags",
    role: "platform_admin",
    slash: "/flags",
    primaryKeywords: ["feature flag", "feature flags", "blast radius", "staged rollout", "rollout", "ai insights beta"],
    contextKeywords: ["advance", "rollback", "100%", "flag"],
  },
  {
    intentId: "platform_fleet_risk_exposure",
    role: "platform_admin",
    slash: "/fleet-risk",
    primaryKeywords: ["fleet risk", "capital exposure", "funded capital", "risk tier", "leverage cap", "bridge mode", "risk exposure"],
    contextKeywords: ["gamma", "drawdown", "utilization"],
  },
  {
    intentId: "platform_manage_risk_engine",
    role: "platform_admin",
    slash: "/risk-engine",
    primaryKeywords: ["risk engine", "engine rule", "engine rules", "breach threshold", "near-miss", "near miss", "intraday-dd", "copy-detect"],
    contextKeywords: ["thresholds", "tune", "global"],
  },
  {
    intentId: "platform_intervene_payout",
    role: "platform_admin",
    slash: "/payout-ops",
    primaryKeywords: ["payout liability", "pending liability", "retry payout", "hold payout", "release payout", "approve payout", "payout ops", "payout queue"],
    contextKeywords: ["per-currency", "currency", "approve", "retry"],
  },
  {
    intentId: "platform_billing_dunning",
    role: "platform_admin",
    slash: "/billing",
    primaryKeywords: ["billing", "mrr", "arr", "invoice", "invoices", "dunning", "overdue", "past due"],
    contextKeywords: ["escalate", "reminder", "payment"],
  },
  {
    intentId: "platform_tenant_lifecycle_action",
    role: "platform_admin",
    slash: "/lifecycle",
    primaryKeywords: ["lifecycle", "tenant contract", "tenant contracts", "renewal", "suspend tenant", "activate tenant", "offboard", "residency"],
    contextKeywords: ["contract", "stage", "beta"],
  },
  {
    intentId: "platform_manage_provisioning_saga",
    role: "platform_admin",
    slash: "/provisioning",
    primaryKeywords: ["provisioning saga", "saga", "dns step", "blocked tenant", "reattach", "onboarding pipeline", "provisioning"],
    contextKeywords: ["resume", "cloudflare", "steps"],
  },
  {
    intentId: "platform_security_sessions_impersonation",
    role: "platform_admin",
    slash: "/security",
    primaryKeywords: ["view-as", "view as", "impersonat", "console session", "stale session", "stale sessions", "revoke session", "security overview", "abuse signal"],
    contextKeywords: ["15m", "read-only", "sessions"],
  },
  {
    intentId: "platform_decide_approval",
    role: "platform_admin",
    slash: "/approve",
    primaryKeywords: ["maker-checker request", "two-operator", "approve or reject", "decide approval", "pending request", "four-eyes", "reject request"],
    contextKeywords: ["eligible", "pending"],
  },
  {
    intentId: "platform_manage_webhooks_apikeys",
    role: "platform_admin",
    slash: "/developer",
    primaryKeywords: ["webhook", "webhooks", "api key", "api keys", "test webhook", "failing webhook", "delivery"],
    contextKeywords: ["pause", "resume", "retry", "endpoint"],
  },
  {
    intentId: "platform_broadcast_announcement",
    role: "platform_admin",
    slash: "/announce",
    primaryKeywords: ["announcement", "announcements", "broadcast", "maintenance notice", "publish notice", "expire announcement"],
    contextKeywords: ["banner", "prop firms", "fleet-wide"],
  },
  {
    intentId: "platform_ai_quota_compliance",
    role: "platform_admin",
    slash: "/ai-quota",
    primaryKeywords: ["ai quota", "ai quotas", "token quota", "token quotas", "soc2", "gdpr", "compliance report", "reset counters", "usage quota"],
    contextKeywords: ["rate limits", "generate", "model"],
  },
  {
    intentId: "platform_manage_marketplace_providers",
    role: "platform_admin",
    slash: "/providers",
    primaryKeywords: ["broker server", "broker cluster", "broker clusters", "provider pool", "quarantine", "quarantines", "marketplace app", "sandbox", "provider registry"],
    contextKeywords: ["release", "app review", "bridge"],
  },
  {
    intentId: "platform_manage_prop_roles",
    role: "platform_admin",
    slash: "/prop-roles",
    primaryKeywords: ["prop firm role", "prop role", "sub-admin", "subadmin", "super admin role", "role template", "module access", "read write", "resource access", "prop admin role"],
    contextKeywords: ["create role", "permissions", "matrix", "firm", "tenant", "read", "write", "governance"],
  },
  {
    intentId: "platform_configure_tenant_integration",
    role: "platform_admin",
    slash: "/connect-provider",
    primaryKeywords: ["configure sendgrid", "connect sendgrid", "enable sendgrid", "configure stripe", "configure sumsub", "configure twilio", "configure resend", "configure postmark", "configure openai", "configure onezero", "connect provider", "setup link", "byok mode", "external integration", "configure integration", "enable integration", "write-only"],
    contextKeywords: ["api key", "sender", "from_email", "from email", "tenant", "sandbox", "live", "byok", "disconnect"],
  },
  {
    intentId: "platform_govern_byok_tier_matrix",
    role: "platform_admin",
    slash: "/byok-matrix",
    primaryKeywords: ["byok tier matrix", "tier matrix", "byok matrix", "byok entitlement", "byok override", "pool + byok failover", "byok allowed", "platform pool only", "35-category"],
    contextKeywords: ["starter", "growth", "enterprise", "override", "disabled", "category", "payment gateways"],
  },
  {
    intentId: "platform_master_vault_rotation_breaker",
    role: "platform_admin",
    slash: "/vault-rotate",
    primaryKeywords: ["rotate master", "master pooled vault", "master vault", "dual-key grace", "dual-key rotation", "trip circuit breaker", "restore circuit breaker", "master key"],
    contextKeywords: ["24h", "72h", "immediate", "stripe", "sumsub", "riseworks", "bridgerpay", "breaker"],
  },
  {
    intentId: "platform_manage_failover_chains",
    role: "platform_admin",
    slash: "/failover-chain",
    primaryKeywords: ["failover chain", "failover chains", "failover order", "fallback order", "reorder failover", "failover group"],
    contextKeywords: ["transactional email", "postmark", "resend", "aws-ses", "primary", "secondary", "tertiary"],
  },
  {
    intentId: "platform_triage_byok_fleet_dlq",
    role: "platform_admin",
    slash: "/byok-dlq",
    primaryKeywords: ["byok connectors", "degraded tenant", "notify tenant admins", "provider webhook dlq", "quarantined provider", "replay quarantined", "fleet byok"],
    contextKeywords: ["dlq", "zero-knowledge", "error", "degraded", "adoption", "webhook"],
  },
  {
    intentId: "platform_two_tier_pool_pricing",
    role: "platform_admin",
    slash: "/pool-pricing",
    primaryKeywords: ["wholesale cogs", "tenant billed", "markup pricing", "pool pricing", "two-tier wholesale", "gross margin", "two-tier control"],
    contextKeywords: ["sumsub", "veriff", "riseworks", "wise", "bridgerpay", "shared pool", "cogs", "markup"],
  },

  // Prop Firm Admin
  {
    intentId: "prop_launch_sponsored_duel",
    role: "prop_admin",
    slash: "/sponsor-duel",
    primaryKeywords: ["sponsored duel", "sponsor", "duel", "bounty", "publish duel"],
    contextKeywords: ["battle", "arena", "72h", "24h", "match"],
  },
  {
    intentId: "prop_update_arena_mode",
    role: "prop_admin",
    slash: "/arena-policy",
    primaryKeywords: ["arena policy", "arena settings", "max stake", "house rake", "cross-challenge unlock", "unlock"],
    contextKeywords: ["request", "stake", "rake", "arena", "cross-challenge"],
  },
  {
    intentId: "prop_triage_pending_payouts",
    role: "prop_admin",
    slash: "/payout-queue",
    primaryKeywords: ["pending payout", "pending payouts", "payout queue", "payout review", "withdrawals", "trader payouts"],
    contextKeywords: ["payout", "pending", "withdraw", "traders"],
  },
  {
    intentId: "prop_process_payout_decision",
    role: "prop_admin",
    slash: "/payout-decide",
    primaryKeywords: [
      "approve payout",
      "approve oldest",
      "approve oldest pending",
      "oldest pending payout",
      "reject payout",
      "escalate payout",
      "mark payout",
      "decide payout",
      "release payout",
      "payout decision",
    ],
    contextKeywords: ["payout", "transaction reference", "settlement", "approve", "reject", "verified"],
  },
  {
    intentId: "prop_manage_profit_split_holds",
    role: "prop_admin",
    slash: "/split-holds",
    primaryKeywords: ["first-payout hold", "first payout hold", "split hold", "release hold", "payout hold"],
    contextKeywords: ["acc-", "profit split", "hold"],
  },
  {
    intentId: "prop_toggle_checkout_method",
    role: "prop_admin",
    slash: "/checkout",
    primaryKeywords: ["checkout method", "payment method", "checkout rail", "crypto checkout", "cards checkout"],
    contextKeywords: ["checkout", "enable", "disable", "crypto", "cards", "wire", "buyers"],
  },
  {
    intentId: "prop_scan_breaches_risk",
    role: "prop_admin",
    slash: "/risk-scan",
    primaryKeywords: ["open daily drawdown", "open max drawdown", "breach", "breaches", "scan breaches", "violation"],
    contextKeywords: ["daily drawdown", "max drawdown", "flagged", "scan"],
  },
  {
    intentId: "prop_review_payout_fraud_queue",
    role: "prop_admin",
    slash: "/fraud-queue",
    primaryKeywords: ["payout fraud", "fraud queue", "fraud flag", "fraud flags", "structuring", "rapid-cycle", "rapid cycle"],
    contextKeywords: ["fraud", "clear", "block", "abuse"],
  },
  {
    intentId: "prop_triage_collusion_clusters",
    role: "prop_admin",
    slash: "/clusters",
    primaryKeywords: ["collusion", "cluster", "clusters", "ip-overlap", "ip overlap", "mirrored-fills", "mirrored fills", "correlation cluster"],
    contextKeywords: ["shared referral", "method reuse", "escalate"],
  },
  {
    intentId: "prop_manage_pre_trade_guardrails",
    role: "prop_admin",
    slash: "/restrictions",
    primaryKeywords: [
      "pre-trade",
      "pre trade",
      "news blackout",
      "news window",
      "high-impact news",
      "blackout window",
      "symbol deny",
      "leverage cap",
      "blocked trade",
    ],
    contextKeywords: ["guardrail", "trading hours", "holiday", "xauusd", "eurusd"],
  },
  {
    intentId: "prop_audit_drawdown_risk_rules",
    role: "prop_admin",
    slash: "/risk-rules",
    primaryKeywords: ["drawdown model", "trailing vs static", "risk engine", "risk rule engine", "watermark", "reset timezone"],
    contextKeywords: ["drawdown", "trailing", "static", "risk rule", "toggle rule"],
  },
  {
    intentId: "prop_inspect_kyc_backlog",
    role: "prop_admin",
    slash: "/kyc-backlog",
    primaryKeywords: ["kyc", "kyc backlog", "kyc verification", "kyc verifications", "identity verification", "identity review"],
    contextKeywords: ["pending", "backlog", "document", "high risk"],
  },
  {
    intentId: "prop_audit_portfolio_aml_screening",
    role: "prop_admin",
    slash: "/screening",
    primaryKeywords: ["aml", "rescreening", "portfolio screening", "sanctions", "expiring kyc", "expiry alert", "pep"],
    contextKeywords: ["screening", "sweep", "document"],
  },
  {
    intentId: "prop_firm_economics_digest",
    role: "prop_admin",
    slash: "/economics",
    primaryKeywords: ["revenue margin", "economics", "economics cockpit", "payout ratio", "firm revenue", "net profit"],
    contextKeywords: ["margin", "revenue", "digest", "cohort"],
  },
  {
    intentId: "prop_monitor_firm_exposure",
    role: "prop_admin",
    slash: "/exposure",
    primaryKeywords: ["gross vs net", "notional exposure", "hedged pair", "hedged pairs", "symbol concentration", "program liability", "firm exposure"],
    contextKeywords: ["exposure", "long", "short", "eurusd"],
  },
  {
    intentId: "prop_configure_challenge_plan",
    role: "prop_admin",
    slash: "/challenge-rules",
    primaryKeywords: ["challenge plan", "profit split tier", "profit split tiers", "2-step evaluation", "1-step evaluation"],
    contextKeywords: ["challenge", "evaluation", "split", "tier"],
  },
  {
    intentId: "prop_manage_scaling_milestones",
    role: "prop_admin",
    slash: "/scaling-ops",
    primaryKeywords: ["scaling plan", "scaling milestone", "scaling milestones", "capital upgrade"],
    contextKeywords: ["milestone", "scaling", "upgrade"],
  },
  {
    intentId: "prop_manage_commercial_coupons",
    role: "prop_admin",
    slash: "/coupons",
    primaryKeywords: ["coupon", "promo code", "free-retry", "free retry", "fee credit", "commercial policy", "refund policy"],
    contextKeywords: ["discount", "retry", "promo"],
  },
  {
    intentId: "prop_operate_competitions",
    role: "prop_admin",
    slash: "/competitions",
    primaryKeywords: ["competition", "competitions", "tournament", "prize pool", "entrants"],
    contextKeywords: ["leaderboard", "start competition", "pause competition", "winners"],
  },
  {
    intentId: "prop_review_accounts_traders",
    role: "prop_admin",
    slash: "/accounts",
    primaryKeywords: ["trading account", "trading accounts", "open position", "open positions", "trader cohort", "phase 1"],
    contextKeywords: ["funded", "phase 2", "traders", "accounts"],
  },
  {
    intentId: "prop_resolve_trader_appeals",
    role: "prop_admin",
    slash: "/appeals",
    primaryKeywords: ["appeal", "appeals", "outage claim", "breach-dispute", "breach dispute", "reverse breach"],
    contextKeywords: ["verdict", "dispute", "claim"],
  },
  {
    intentId: "prop_triage_support_crm_growth",
    role: "prop_admin",
    slash: "/support-crm",
    primaryKeywords: ["support ticket", "support tickets", "crm", "affiliate", "affiliates", "marketing campaign", "pipeline"],
    contextKeywords: ["sla", "roi", "campaigns", "contacts"],
  },
  {
    intentId: "prop_audit_accounting_security",
    role: "prop_admin",
    slash: "/audit-security",
    primaryKeywords: ["accounting", "reconciliation", "security policy", "security policies", "2fa", "ip allowlist", "audit trail"],
    contextKeywords: ["ledger", "transactions", "operator security", "enforce"],
  },
  {
    intentId: "prop_manage_team_roles",
    role: "prop_admin",
    slash: "/team",
    primaryKeywords: ["team", "staff", "role", "roles", "sub-admin", "sub admin", "permissions", "access control", "rbac", "invite staff"],
    contextKeywords: ["manage", "create", "assign", "read", "write"],
  },

  // Trader
  {
    intentId: "trader_market_analysis",
    role: "trader",
    slash: "/analyze",
    primaryKeywords: ["analyze", "analysis", "setup", "trend", "spread", "levels", "bias", "rr"],
    contextKeywords: ["xauusd", "eurusd", "gbpusd", "nas100", "btcusd", "15m", "1h", "4h", "market"],
  },
  {
    intentId: "trader_economic_calendar_brief",
    role: "trader",
    slash: "/news",
    primaryKeywords: ["news", "economic", "calendar", "cpi", "nfp", "fomc", "boc", "rate decision", "blackout"],
    contextKeywords: ["high impact", "usd", "cad", "eur", "event"],
  },
  {
    intentId: "trader_calculate_lot_size",
    role: "trader",
    slash: "/size",
    primaryKeywords: ["lot size", "calculate", "pip", "pips", "position size", "lot"],
    contextKeywords: ["stop loss", "sl", "risk"],
  },
  {
    intentId: "trader_create_battle_duel",
    role: "trader",
    slash: "/battle",
    primaryKeywords: ["battle", "duel", "arena", "challenger", "versus", "vs", "compete"],
    contextKeywords: ["cross-challenge", "same-challenge", "72h"],
  },
  {
    intentId: "trader_request_payout",
    role: "trader",
    slash: "/payout",
    primaryKeywords: ["payout", "withdraw", "withdrawal", "cash out", "profit split"],
    contextKeywords: ["request", "eligible", "method"],
  },
  {
    intentId: "trader_diagnose_drawdown",
    role: "trader",
    slash: "/drawdown",
    primaryKeywords: ["drawdown", "headroom", "floor", "objective", "promotion", "diagnose", "balance", "margin"],
    contextKeywords: ["progress", "days", "target", "remaining", "account"],
  },
  {
    intentId: "trader_stage_terminal_order",
    role: "trader",
    slash: "/trade",
    primaryKeywords: ["buy", "sell", "order", "terminal", "stage", "ticket", "execute"],
    contextKeywords: ["lots", "sl"],
  },
  {
    intentId: "trader_switch_account",
    role: "trader",
    slash: "/switch",
    primaryKeywords: ["switch", "compare plan", "compare challenge"],
    contextKeywords: ["account", "200k", "100k", "funded", "acc-"],
  },
  {
    intentId: "trader_log_journal",
    role: "trader",
    slash: "/journal",
    primaryKeywords: ["journal", "lesson", "emotion", "discipline", "note"],
    contextKeywords: ["log", "breakout"],
  },
  {
    intentId: "trader_create_support_ticket",
    role: "trader",
    slash: "/support",
    primaryKeywords: ["support", "ticket", "agent", "eta", "issue", "problem"],
    contextKeywords: ["help", "priority"],
  },
  {
    intentId: "trader_manage_open_positions",
    role: "trader",
    slash: "/positions",
    primaryKeywords: ["open positions", "positions", "breakeven", "break even", "flatten", "close all", "close trades", "pending orders"],
    contextKeywords: ["floating", "stop loss", "sl", "profitable"],
  },
  {
    intentId: "trader_performance_digest",
    role: "trader",
    slash: "/performance",
    primaryKeywords: ["performance", "my win rate", "win rate stats", "profit factor", "consistency", "trading patterns", "expectancy", "setup edge"],
    contextKeywords: ["analytics", "closed trades", "best setup", "summary", "win rate"],
  },
  {
    intentId: "trader_simulate_pass_odds",
    role: "trader",
    slash: "/simulate",
    primaryKeywords: ["simulate", "simulator", "pass odds", "pass probability", "trajectory", "losing streak", "projection"],
    contextKeywords: ["win rate", "2r", "target", "challenge"],
  },
  {
    intentId: "trader_check_scaling_promotion",
    role: "trader",
    slash: "/scaling",
    primaryKeywords: ["scaling", "scale up", "scaling plan", "promote", "tier upgrade", "capital boost", "phase upgrade"],
    contextKeywords: ["milestone", "claim", "phase 2", "funded"],
  },
  {
    intentId: "trader_trading_plan_rules",
    role: "trader",
    slash: "/rules",
    primaryKeywords: ["trading rules", "trading plan", "plan rule", "adherence", "guardrail", "prop rules"],
    contextKeywords: ["checklist", "add rule", "rule"],
  },
  {
    intentId: "trader_competitions_leaderboard",
    role: "trader",
    slash: "/compete",
    primaryKeywords: ["competition", "competitions", "tournament", "leaderboard", "prize cutoff", "monthly bracket", "join competition"],
    contextKeywords: ["rank", "percentile", "entrants"],
  },
  {
    intentId: "trader_marketplace_challenge",
    role: "trader",
    slash: "/marketplace",
    primaryKeywords: ["marketplace", "buy challenge", "new challenge", "purchase challenge", "challenge catalog", "challenge specs", "1-step", "2-step", "instant funded"],
    contextKeywords: ["compare", "ctrader", "mt5", "tradelocker"],
  },
  {
    intentId: "trader_payout_eligibility_docs",
    role: "trader",
    slash: "/payout-check",
    primaryKeywords: ["payout eligibility", "payout check", "certificate", "certificates", "statement", "tax", "agreement", "documents"],
    contextKeywords: ["checklist", "1099", "eligible"],
  },
  {
    intentId: "trader_referral_rewards",
    role: "trader",
    slash: "/referrals",
    primaryKeywords: ["referral", "referrals", "affiliate", "commission", "partner tier", "claim reward"],
    contextKeywords: ["earned", "invite", "rewards"],
  },
  {
    intentId: "trader_account_security_kyc",
    role: "trader",
    slash: "/security",
    primaryKeywords: ["security", "kyc", "api token", "api key", "2fa", "notifications", "sessions", "unread alerts"],
    contextKeywords: ["verification", "mark read", "audit"],
  },
];

const EXTRA_CONTEXT_STORIES: CopilotUserStory[] = [];

export function getUserStoriesForRole(role: CopilotRole): CopilotUserStory[] {
  return COPILOT_USER_STORIES.filter((s) => s.role === role);
}

function getAllStoriesForRole(role: CopilotRole): CopilotUserStory[] {
  return [...COPILOT_USER_STORIES, ...EXTRA_CONTEXT_STORIES].filter((s) => s.role === role);
}

function detectProviderFromPrompt(prompt: string): CanonicalProviderDefinition | null {
  const lower = prompt.toLowerCase();
  const aliasMap: Array<[string, string]> = [
    ["sendgrid", "sendgrid"],
    ["onezero", "onezero-ecosystem"],
    ["primexm", "primexm-xcore"],
    ["centroid", "centroid24-bridge"],
    ["chainalysis", "chainalysis-kyt"],
    ["riseworks", "riseworks"],
    ["bridgerpay", "bridgerpay"],
    ["postmark", "postmark"],
    ["resend", "resend"],
    ["openai", "openai-api"],
    ["anthropic", "anthropic-claude"],
    ["claude", "anthropic-claude"],
    ["gemini", "google-gemini-api"],
    ["statuspage", "atlassian-statuspage"],
    ["sumsub", "sumsub"],
    ["veriff", "veriff"],
    ["docusign", "docusign"],
    ["cloudflare", "cloudflare-dns-waf"],
  ];

  // Prefer longest exact id / legacyRegistryId / name match across all 290 providers
  let best: { prov: CanonicalProviderDefinition; len: number } | null = null;
  for (const prov of BYOK_PROVIDER_CATALOG) {
    const candidates = [prov.id, prov.legacyRegistryId, prov.name].filter(
      (c): c is string => Boolean(c && c.length >= 3),
    );
    for (const raw of candidates) {
      const token = raw.toLowerCase();
      if (lower.includes(token)) {
        if (!best || token.length > best.len) {
          best = { prov, len: token.length };
        }
      }
    }
  }
  if (best) return best.prov;

  for (const [needle, id] of aliasMap) {
    if (lower.includes(needle)) {
      return getCanonicalProviderById(id) ?? null;
    }
  }
  return null;
}

function detectCategoryFromPrompt(prompt: string): IntegrationCategoryId | null {
  const lower = prompt.toLowerCase();
  let best: { id: IntegrationCategoryId; len: number } | null = null;
  for (const cat of INTEGRATION_CATEGORIES) {
    const candidates = [cat.id, cat.label, cat.shortLabel];
    for (const raw of candidates) {
      const token = raw.toLowerCase();
      if (lower.includes(token)) {
        if (!best || token.length > best.len) {
          best = { id: cat.id, len: token.length };
        }
      }
    }
  }
  if (best) return best.id;
  if (lower.includes("email") || lower.includes("esp")) return "transactional_email";
  if (lower.includes("payment") || lower.includes("psp")) return "payment_gateways_apms";
  if (lower.includes("payout")) return "payout_rails_treasury";
  if (lower.includes("kyc") || lower.includes("aml")) return "kyc_kyb_aml";
  if (lower.includes("kyt")) return "crypto_kyt";
  const matchedProv = detectProviderFromPrompt(prompt);
  return matchedProv?.category ?? null;
}

function extractApiKeyFromPrompt(prompt: string): string {
  const tokenMatch = prompt.match(/\b((?:SG|sk_live|sk_test|pk_live|re|whsec|xkeysib)[._-][A-Za-z0-9._-]{6,})\b/);
  if (tokenMatch?.[1]) return tokenMatch[1];
  const phraseMatch = prompt.match(/api[\s_-]*key\s+([A-Za-z0-9._-]{6,})/i);
  if (phraseMatch?.[1]) return phraseMatch[1];
  return "";
}

/**
 * Redacts raw API keys / provider secret tokens from natural-language prompts
 * so they are never echoed in visible plan summaries, run history, or localStorage.
 * The unredacted key is kept only inside the write-only `secret` parameter in memory.
 */
export function redactSecretsInPrompt(prompt: string): string {
  if (!prompt) return prompt;
  const tokenPattern = /\b((?:SG|sk_live|sk_test|pk_live|re|whsec|xkeysib)[._-][A-Za-z0-9._-]{6,})\b/g;
  const redactedTokens = prompt.replace(tokenPattern, (token) => maskSecretFingerprint(token));
  return redactedTokens.replace(
    /(api[\s_-]*key\s+)([A-Za-z0-9._-]{6,})/gi,
    (full, prefix: string, candidate: string) => {
      if (candidate.startsWith("•")) return full;
      return `${prefix}${maskSecretFingerprint(candidate)}`;
    },
  );
}

function extractEmailFromPrompt(prompt: string): string {
  const match = prompt.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  return match?.[1] ?? "";
}

function buildPlanFromStory(
  story: CopilotUserStory,
  prompt: string,
  confidence: number,
  context?: CopilotPlanningContext,
): CopilotPlan {
  const lower = prompt.toLowerCase();
  const tenantId = extractTenantMatch(prompt, context);
  const symbol = extractSymbol(prompt, context?.defaultSymbol ?? "XAUUSD");

  let parameters: CopilotParameter[] = [];
  let steps: CopilotExecutionStep[] = [];
  let requiresConfirmation = story.impact === "high_impact";
  let confirmationPrompt: string | undefined;

  switch (story.intentId) {
    // ── Platform Admin ──
    case "platform_configure_arena_tenant": {
      const allowCross = !lower.includes("same-challenge only") && !lower.includes("same only");
      const maxStake = extractNumber(prompt, [/\$?(\d+(?:,\d+)*)\s*(?:max|cap|wager|stake)/i, /\$(\d+(?:,\d+)*)/i], 500, 25, 2000);
      parameters = [
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        {
          key: "allowCrossChallenge",
          label: "Allow Cross-Challenge Duels",
          type: "boolean",
          value: allowCross,
          hint: "Lets traders duel across different challenge sizes using normalized % returns.",
        },
        {
          key: "maxStakeUsd",
          label: "Firm Max Wager Cap",
          type: "number",
          value: maxStake,
          unit: "USD",
          min: 25,
          max: 2000,
          step: 25,
          presets: [
            { label: "$100", value: 100 },
            { label: "$250", value: 250 },
            { label: "$500", value: 500 },
            { label: "$1,000", value: 1000 },
          ],
          hint: "Maximum entry wager allowed per Battle Arena match at this prop firm.",
        },
        {
          key: "approvePendingRequest",
          label: "Auto-Approve Pending Access Requests",
          type: "boolean",
          value: true,
        },
      ];
      steps = [
        { id: "s1", title: "Verify tenant Battle Arena provisioning", detail: "Ensure Battle Arena entitlement is active for the selected prop firm.", status: "ready" },
        { id: "s2", title: "Apply Cross-Challenge & stake cap policy", detail: `Set Cross-Challenge=${allowCross ? "Enabled" : "Disabled"} and max stake $${maxStake}.`, status: "pending" },
        { id: "s3", title: "Resolve pending access requests & audit", detail: "Approve any queued Arena request and write immutable audit entry.", status: "pending" },
      ];
      break;
    }

    case "platform_toggle_kill_switch": {
      const modId = extractKillSwitchModule(prompt);
      const engage = !lower.includes("release") && !lower.includes("enable") && !lower.includes("restore");
      confirmationPrompt = engage
        ? `Confirm engaging fleet-wide kill switch for ${modId}. All tenants lose immediate access.`
        : `Confirm releasing fleet-wide kill switch for ${modId}.`;
      parameters = [
        {
          key: "moduleId",
          label: "Target Module",
          type: "select",
          value: modId,
          options: [
            { value: "battle-arena", label: "Battle Arena" },
            { value: "payouts", label: "Payouts Engine" },
            { value: "trading", label: "Trading Bridge" },
            { value: "ai", label: "AI / Insights" },
          ],
        },
        {
          key: "action",
          label: "Kill Switch Action",
          type: "select",
          value: engage ? "engage" : "release",
          options: [
            { value: "engage", label: "Engage Fleet Kill Switch" },
            { value: "release", label: "Release Fleet Kill Switch" },
          ],
        },
        {
          key: "reason",
          label: "Audit Justification",
          type: "text",
          value: prompt.length > 18 ? prompt : "Emergency operational safeguard triggered via Copilot",
        },
      ];
      steps = [
        { id: "s1", title: "Validate operator clearance", detail: "Confirm Super Admin emergency-controls permission.", status: "ready" },
        { id: "s2", title: engage ? "Engage fleet kill switch" : "Release fleet kill switch", detail: `Target module: ${modId}.`, status: "pending" },
        { id: "s3", title: "Record critical console audit entry", detail: "Persist operator identity, timestamp, and reason.", status: "pending" },
      ];
      break;
    }

    case "platform_checkout_rail_approval": {
      const methodId = extractPaymentMethodId(prompt);
      const enable = !lower.includes("revoke") && !lower.includes("disable");
      parameters = [
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        {
          key: "methodId",
          label: "Payment Rail",
          type: "select",
          value: methodId,
          options: [
            { value: "cards", label: "Cards (Visa / Mastercard)" },
            { value: "apple_google_pay", label: "Apple Pay / Google Pay" },
            { value: "crypto", label: "Crypto (USDC / USDT)" },
            { value: "bank_wire", label: "Bank Wire / SEPA" },
            { value: "local_apm", label: "Local APMs" },
          ],
        },
        {
          key: "provisioned",
          label: "Provision Rail Entitlement",
          type: "boolean",
          value: enable,
        },
      ];
      steps = [
        { id: "s1", title: "Inspect tenant payment rail state", detail: `Check ${methodId} provisioning and access request queue.`, status: "ready" },
        { id: "s2", title: enable ? "Provision & approve rail" : "De-provision rail", detail: `Update checkout payment method matrix for ${tenantId}.`, status: "pending" },
        { id: "s3", title: "Sync firm & trader checkout views", detail: "Publish updated rail availability immediately.", status: "pending" },
      ];
      break;
    }

    case "platform_triage_pending_inbox": {
      const clearAll = lower.includes("clear") || lower.includes("review all");
      const priority = lower.includes("urgent") ? "urgent" : lower.includes("low") ? "low" : "high";
      parameters = [
        {
          key: "mode",
          label: "Inbox Operation",
          type: "select",
          value: clearAll ? "review_all" : "create_task",
          options: [
            { value: "create_task", label: "Queue New Ops Task" },
            { value: "review_all", label: "Mark Open Tasks Reviewed" },
          ],
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          value: priority,
          options: [
            { value: "urgent", label: "Urgent" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
          ],
        },
        {
          key: "title",
          label: "Task Title",
          type: "text",
          value: clearAll ? "Clear Reviewed Ops Backlog" : "Audit payout exceptions before settlement",
        },
      ];
      steps = [
        { id: "s1", title: "Read platform operations inbox", detail: "Check open vs reviewed tasks.", status: "ready" },
        { id: "s2", title: clearAll ? "Mark open tasks reviewed" : "Create persistent ops task", detail: "Update pending-tasks store and write audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_inspect_tenant_health": {
      parameters = [
        {
          key: "tenantId",
          label: "Tenant Scope",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        { key: "includeModules", label: "Include Module Entitlements", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Query tenant registry & plan tier", detail: "Read status, currency, and module entitlements.", status: "ready" },
        { id: "s2", title: "Cross-check Battle Arena & Kill-Switches", detail: "Assemble live operational health snapshot.", status: "pending" },
      ];
      break;
    }

    case "platform_payout_exception_audit": {
      parameters = [
        {
          key: "railFilter",
          label: "Settlement Rail",
          type: "select",
          value: "all",
          options: [
            { value: "all", label: "All Settlement Rails" },
            { value: "crypto", label: "Crypto Rails" },
            { value: "bank-transfer", label: "Bank Wire / SEPA" },
          ],
        },
        {
          key: "minAmountUsd",
          label: "Minimum Exception Amount",
          type: "number",
          value: 1000,
          unit: "USD",
          min: 0,
          max: 50000,
          step: 500,
          presets: [
            { label: "All ($0+)", value: 0 },
            { label: "$1,000+", value: 1000 },
            { label: "$5,000+", value: 5000 },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Aggregate cross-tenant exception queues", detail: "Scan failed, stuck, and compliance-held withdrawals.", status: "ready" },
        { id: "s2", title: "Prepare direct jump to Payout Exceptions", detail: "Provide action metrics and one-click route.", status: "pending" },
      ];
      break;
    }

    case "platform_launch_tenant_wizard": {
      const plan = lower.includes("enterprise") ? "enterprise" : lower.includes("growth") ? "growth" : "scale";
      const currency = lower.includes("gbp") ? "GBP" : lower.includes("eur") ? "EUR" : "USD";
      const nameMatch = prompt.match(/(?:named|called|firm)\s+([A-Za-z0-9 &]+)/i);
      const firmName = nameMatch?.[1]?.replace(/\s+in\s+(usd|gbp|eur).*$/i, "").trim() || "Zenith Markets";
      parameters = [
        { key: "firmName", label: "Prop Firm Name", type: "text", value: firmName },
        {
          key: "plan",
          label: "Commercial Plan",
          type: "select",
          value: plan,
          options: [
            { value: "growth", label: "Growth" },
            { value: "scale", label: "Scale" },
            { value: "enterprise", label: "Enterprise" },
          ],
        },
        {
          key: "currency",
          label: "Primary Currency",
          type: "select",
          value: currency,
          options: [
            { value: "USD", label: "USD ($)" },
            { value: "GBP", label: "GBP (£)" },
            { value: "EUR", label: "EUR (€)" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Validate commercial plan & slug availability", detail: `Verify ${firmName} provisioning readiness.`, status: "ready" },
        { id: "s2", title: "Launch Create Tenant flow", detail: "Navigate cleanly to tenant provisioning.", status: "pending" },
      ];
      break;
    }

    case "platform_auditor_evidence_digest": {
      parameters = [
        { key: "includeApprovals", label: "Include Pending Maker-Checker Requests", type: "boolean", value: true },
        { key: "logCheckpoint", label: "Record Audit Checkpoint Row", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Read Maker-Checker queue & audit tail", detail: "Summarize open approvals and critical actions.", status: "ready" },
        { id: "s2", title: "Stamp compliance digest checkpoint", detail: "Write trace event and link to Approval Center.", status: "pending" },
      ];
      break;
    }

    case "platform_triage_incidents": {
      const action = lower.includes("resolve")
        ? "resolve"
        : lower.includes("escalate")
          ? "escalate"
          : lower.includes("ack") || lower.includes("correlat")
            ? "ack_correlation"
            : "inspect";
      const providerId = lower.includes("postmark") ? "postmark" : "metaapi";
      const incMatch = prompt.match(/\b(INC-\d+)\b/i);
      const incidentId = incMatch?.[1]?.toUpperCase() ?? "INC-001";
      parameters = [
        {
          key: "action",
          label: "Incident Triage Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Open Incidents & Correlations" },
            { value: "ack_correlation", label: "Acknowledge Provider Root-Cause Correlation" },
            { value: "escalate", label: "Escalate Incident Severity to Critical" },
            { value: "resolve", label: "Mark Incident Resolved" },
          ],
        },
        {
          key: "providerId",
          label: "Correlated Provider",
          type: "select",
          value: providerId,
          options: [
            { value: "metaapi", label: "MetaApi (MT5 Bridge)" },
            { value: "postmark", label: "Postmark (Email Delivery)" },
          ],
        },
        {
          key: "incidentId",
          label: "Target Incident",
          type: "select",
          value: incidentId,
          options: [
            { value: "INC-001", label: "INC-001 · MT5 Bridge latency" },
            { value: "INC-002", label: "INC-002 · Postmark delivery slow" },
            { value: "INC-004", label: "INC-004 · Postmark webhook delays" },
            { value: "INC-005", label: "INC-005 · MetaApi SG POP disconnects" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Aggregate open incidents & provider correlation groups", detail: "Check MetaApi and Postmark shared blast radius.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report live incident posture" : `Persist ${action} override`, detail: "Update incident-center store & write audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_jobs": {
      const action = lower.includes("retry")
        ? "retry_failed"
        : lower.includes("pause")
          ? "pause"
          : lower.includes("resume")
            ? "resume"
            : lower.includes("run")
              ? "run_now"
              : "inspect";
      const jobId = lower.includes("archive")
        ? "audit-archive"
        : lower.includes("reconcil")
          ? "reconciliation"
          : lower.includes("backup") || lower.includes("wal")
            ? "backup-wal"
            : lower.includes("meter")
              ? "metering-rollup"
              : "sync-accounts";
      parameters = [
        {
          key: "action",
          label: "Scheduler Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Scheduler Queue & Failure Counts" },
            { value: "retry_failed", label: "Retry Failed Job Now" },
            { value: "run_now", label: "Trigger Immediate Job Run" },
            { value: "pause", label: "Pause Job Schedule" },
            { value: "resume", label: "Resume Paused Job" },
          ],
        },
        {
          key: "jobId",
          label: "Background Job",
          type: "select",
          value: jobId,
          options: [
            { value: "sync-accounts", label: "Account Sync (MT5)" },
            { value: "audit-archive", label: "Audit Archive" },
            { value: "reconciliation", label: "Payout Reconciliation" },
            { value: "metering-rollup", label: "Metering Rollup" },
            { value: "backup-wal", label: "WAL Backup" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read background job scheduler & worker locks", detail: "Inspect failed, paused, and active cron jobs.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report scheduler status" : `Execute ${action} on ${jobId}`, detail: "Persist override & log console audit event.", status: "pending" },
      ];
      break;
    }

    case "platform_backups_dr": {
      const action = lower.includes("pitr") || lower.includes("point-in-time")
        ? "restore_pitr"
        : lower.includes("drill")
          ? "drill"
          : lower.includes("verify") || lower.includes("checksum")
            ? "verify"
            : "inspect";
      requiresConfirmation = action === "restore_pitr" || action === "drill";
      confirmationPrompt =
        action === "restore_pitr"
          ? "Confirm queueing a Point-in-Time Restore from WAL artifact. Verify RPO window before proceeding."
          : "Confirm provisioning an isolated DR restore drill environment (zero production impact).";
      parameters = [
        {
          key: "action",
          label: "DR / Backup Operation",
          type: "select",
          value: action,
          options: [
            { value: "verify", label: "Verify Backup Checksums" },
            { value: "drill", label: "Start Isolated DR Restore Drill" },
            { value: "restore_pitr", label: "Queue Point-in-Time Recovery (PITR)" },
            { value: "inspect", label: "Inspect Backup RPO & DR History Only" },
          ],
        },
        {
          key: "artifactId",
          label: "WAL Artifact Target",
          type: "text",
          value: "WAL-2026-10-26-18h",
        },
      ];
      steps = [
        { id: "s1", title: "Check RPO target & latest WAL snapshot", detail: "Read backups-dr state and verification timestamps.", status: "ready" },
        { id: "s2", title: `Run ${action} operation`, detail: "Persist DR event history and write audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_feature_flags": {
      const flagId = lower.includes("onboarding")
        ? "new-onboarding"
        : lower.includes("evaluation")
          ? "evaluation-pause"
          : lower.includes("auto")
            ? "auto-approval"
            : lower.includes("payment")
              ? "payment-rail"
              : lower.includes("developer")
                ? "developer-api"
                : lower.includes("mobile")
                  ? "mobile-app"
                  : "ai-insights-beta";
      const action = lower.includes("rollback")
        ? "rollback"
        : lower.includes("100") || lower.includes("advance")
          ? "advance_100"
          : lower.includes("disable")
            ? "disable"
            : lower.includes("enable")
              ? "enable"
              : "inspect";
      parameters = [
        {
          key: "flagId",
          label: "Feature Flag",
          type: "select",
          value: flagId,
          options: [
            { value: "ai-insights-beta", label: "AI Insights (Beta) · Global (50%)" },
            { value: "new-onboarding", label: "New Onboarding Flow · Global (100%)" },
            { value: "evaluation-pause", label: "Evaluation Pause · Kill Switch" },
            { value: "auto-approval", label: "Auto-Approval · Global" },
            { value: "payment-rail", label: "Payment Rail Override · Env" },
            { value: "mobile-app", label: "Mobile App Access · Tenant Override" },
            { value: "developer-api", label: "Developer API · Global" },
          ],
        },
        {
          key: "action",
          label: "Rollout / Toggle Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Blast Radius & Rollout Stage" },
            { value: "advance_100", label: "Advance Staged Rollout to 100%" },
            { value: "rollback", label: "Rollback Previous Rollout Stage" },
            { value: "enable", label: "Enable Feature Flag" },
            { value: "disable", label: "Disable Feature Flag" },
          ],
        },
        {
          key: "criterion",
          label: "Auto-Rollback Criterion",
          type: "text",
          value: "Error rate > 5% or p95 latency > 3s",
        },
      ];
      steps = [
        { id: "s1", title: "Calculate tenant & trading-account blast radius", detail: `Evaluate blast radius for ${flagId}.`, status: "ready" },
        { id: "s2", title: action === "inspect" ? "Summarize rollout stage & criteria" : `Apply ${action} transition`, detail: "Persist flag state, audit log, and lifecycle event.", status: "pending" },
      ];
      break;
    }

    case "platform_fleet_risk_exposure": {
      const action = lower.includes("update") || lower.includes("set") || lower.includes("tier")
        ? "update_risk"
        : "inspect";
      const riskTier = lower.includes("conservative")
        ? "Conservative"
        : lower.includes("restricted")
          ? "Restricted"
          : lower.includes("aggressive")
            ? "Aggressive"
            : "Balanced";
      const maxLeverage = extractNumber(prompt, [/1\s*:\s*(\d+)/i, /(\d+)x/i], 100, 10, 500);
      parameters = [
        {
          key: "action",
          label: "Fleet Risk Operation",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Audit Cross-Tenant Funded Capital & Breaches" },
            { value: "update_risk", label: "Update Target Tenant Risk Tier & Cap" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        {
          key: "riskTier",
          label: "Risk Tier",
          type: "select",
          value: riskTier,
          options: [
            { value: "Conservative", label: "Conservative" },
            { value: "Balanced", label: "Balanced" },
            { value: "Aggressive", label: "Aggressive" },
            { value: "Restricted", label: "Restricted" },
          ],
        },
        {
          key: "maxLeverage",
          label: "Max Leverage Cap",
          type: "number",
          value: maxLeverage,
          unit: ":1",
          min: 10,
          max: 500,
          step: 10,
          presets: [
            { label: "1:50", value: 50 },
            { label: "1:100", value: 100 },
            { label: "1:200", value: 200 },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Aggregate cross-tenant funded capital & floating P&L", detail: "Compute utilization %, open breaches, and critical firms.", status: "ready" },
        { id: "s2", title: action === "update_risk" ? "Save tenant risk ceiling profile" : "Report exposure summary", detail: "Update tenant-risk store and audit trail.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_risk_engine": {
      const action = lower.includes("tune") || lower.includes("threshold") || lower.includes("near")
        ? "tune_thresholds"
        : lower.includes("toggle") || lower.includes("enable") || lower.includes("disable")
          ? "toggle_rule"
          : "inspect";
      const ruleId = lower.includes("consistency")
        ? "consistency"
        : lower.includes("news")
          ? "news-guard"
          : lower.includes("copy")
            ? "copy-detect"
            : lower.includes("weekend")
              ? "weekend-hold"
              : lower.includes("ai")
                ? "ai-anomaly"
                : "intraday-dd";
      const nearMissPct = extractNumber(prompt, [/near[- ]miss\s*(\d+)/i, /(\d+)\s*%?\s*near/i], 80, 50, 95);
      const criticalDdPct = extractNumber(prompt, [/critical\s*(?:dd)?\s*(\d+)/i, /(\d+)\s*%?\s*critical/i], 90, 60, 99);
      parameters = [
        {
          key: "action",
          label: "Risk Engine Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Audit Active Rules & Breach Thresholds" },
            { value: "tune_thresholds", label: "Update Breach Alert Thresholds" },
            { value: "toggle_rule", label: "Toggle Automated Risk Rule" },
          ],
        },
        {
          key: "ruleId",
          label: "Target Risk Rule",
          type: "select",
          value: ruleId,
          options: [
            { value: "intraday-dd", label: "Intraday Drawdown Enforcement" },
            { value: "consistency", label: "Consistency Rule (30%)" },
            { value: "news-guard", label: "News-Event Position Check" },
            { value: "copy-detect", label: "Copy-Trade Detection" },
            { value: "weekend-hold", label: "Weekend Holding Guard" },
            { value: "ai-anomaly", label: "AI Anomaly Surveillance" },
          ],
        },
        { key: "enableRule", label: "Rule Enabled (when toggling)", type: "boolean", value: !lower.includes("disable") },
        { key: "nearMissPct", label: "Near-Miss Alert %", type: "number", value: nearMissPct, unit: "%", min: 50, max: 95, step: 5 },
        { key: "criticalDdPct", label: "Critical Drawdown %", type: "number", value: criticalDdPct, unit: "%", min: 60, max: 99, step: 1 },
      ];
      steps = [
        { id: "s1", title: "Read global risk rules & threshold settings", detail: "Inspect enabled enforcement engines across fleet.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report engine coverage" : "Apply persisted rule/threshold update", detail: "Write to risk-engine store & audit trail.", status: "pending" },
      ];
      break;
    }

    case "platform_intervene_payout": {
      const action = lower.includes("approve")
        ? "approve_oldest"
        : lower.includes("retry")
          ? "retry_failed"
          : lower.includes("release")
            ? "release_hold"
            : lower.includes("hold")
              ? "hold_oldest"
              : "inspect";
      confirmationPrompt =
        action === "inspect"
          ? "Confirm inspecting cross-tenant payout liabilities and aging buckets."
          : `Confirm executing payout intervention (${action}) on the cross-tenant payout ledger.`;
      parameters = [
        {
          key: "action",
          label: "Payout Operations Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Per-Currency Liability & Aging" },
            { value: "approve_oldest", label: "Approve Oldest Pending Payout" },
            { value: "retry_failed", label: "Retry Oldest Failed Payout" },
            { value: "release_hold", label: "Release Oldest Compliance Hold" },
            { value: "hold_oldest", label: "Place Oldest Pending Payout On Hold" },
          ],
        },
        {
          key: "tenantId",
          label: "Tenant Scope",
          type: "select",
          value: lower.includes("alpha") || lower.includes("beta") || lower.includes("gamma") ? tenantId : "all",
          options: [
            { value: "all", label: "All Prop Firms" },
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        { key: "reason", label: "Operator Reason", type: "text", value: "Verified via Platform AI Copilot settlement review" },
      ];
      steps = [
        { id: "s1", title: "Calculate per-currency pending liability & aging", detail: "Aggregate pending, processing, on-hold, and failed payouts.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report cross-tenant settlement readiness" : `Execute ${action}`, detail: "Update payout store & immutable audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_billing_dunning": {
      const action = lower.includes("create") || lower.includes("generate")
        ? "create_invoice"
        : lower.includes("escalate")
          ? "escalate_dunning"
          : lower.includes("remind")
            ? "send_reminder"
            : "inspect";
      parameters = [
        {
          key: "action",
          label: "Billing & Dunning Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Audit SaaS MRR, ARR & Dunning Backlog" },
            { value: "create_invoice", label: "Create Draft Subscription Invoice" },
            { value: "escalate_dunning", label: "Escalate Oldest Overdue Dunning Record" },
            { value: "send_reminder", label: "Send Overdue Payment Reminder" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: lower.includes("gamma") ? "tenant-gamma" : lower.includes("alpha") ? "tenant-alpha" : "tenant-beta",
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Compute MRR/ARR & unpaid invoice breakdown", detail: "Join invoice ledger and dunning escalation queue.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report platform billing metrics" : `Execute ${action}`, detail: "Persist billing/dunning mutation & audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_tenant_lifecycle_action": {
      const action = lower.includes("suspend")
        ? "suspend"
        : lower.includes("activate") || lower.includes("restore")
          ? "activate"
          : lower.includes("trial")
            ? "trial"
            : "inspect";
      confirmationPrompt =
        action === "suspend"
          ? `Confirm suspending tenant ${tenantId} — blocks new evaluation purchases and trading bridges.`
          : action === "inspect"
            ? undefined
            : `Confirm updating tenant lifecycle status to ${action}.`;
      requiresConfirmation = action === "suspend" || action === "activate" || action === "trial";
      parameters = [
        {
          key: "action",
          label: "Lifecycle Operation",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Contract, MRR, Renewal & Residency" },
            { value: "activate", label: "Transition Tenant Status → Active" },
            { value: "trial", label: "Transition Tenant Status → Trial" },
            { value: "suspend", label: "Suspend Tenant Access" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        { key: "reason", label: "Lifecycle Reason", type: "text", value: "Contract & residency review via Platform AI Copilot" },
      ];
      steps = [
        { id: "s1", title: "Evaluate tenant contract MRR, quotas & data region", detail: "Resolve renewal status and residency pin.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report commercial & lifecycle posture" : `Set lifecycle status → ${action}`, detail: "Update tenant-store & console audit trail.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_provisioning_saga": {
      const action = lower.includes("reattach")
        ? "reattach_stale"
        : lower.includes("resume") || lower.includes("retry") || lower.includes("dns")
          ? "resume_blocked"
          : "inspect";
      parameters = [
        {
          key: "action",
          label: "Provisioning Saga Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Active & Blocked Provisioning Sagas" },
            { value: "resume_blocked", label: "Retry Failed Step on Blocked Saga" },
            { value: "reattach_stale", label: "Re-Attach Stale Orphaned Provisioning Tenant" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Scan tenant provisioning sagas & stale jobs", detail: "Identify blocked DNS/IdP steps or orphaned drafts.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Summarize pipeline status" : `Execute ${action}`, detail: "Resume saga worker & log recovery event.", status: "pending" },
      ];
      break;
    }

    case "platform_security_sessions_impersonation": {
      const action = lower.includes("revoke")
        ? "revoke_stale_sessions"
        : lower.includes("view-as") || lower.includes("view as") || lower.includes("impersonat") || lower.includes("support session")
          ? "start_view_as"
          : "inspect";
      confirmationPrompt =
        action === "start_view_as"
          ? `Confirm opening an audited 15-minute read-only View-As impersonation session on ${tenantId}.`
          : action === "revoke_stale_sessions"
            ? "Confirm revoking all non-current operator console sessions immediately."
            : undefined;
      requiresConfirmation = action !== "inspect";
      parameters = [
        {
          key: "action",
          label: "Security & Access Action",
          type: "select",
          value: action,
          options: [
            { value: "start_view_as", label: "Start 15m Read-Only View-As Session" },
            { value: "revoke_stale_sessions", label: "Revoke Non-Current Console Sessions" },
            { value: "inspect", label: "Audit Active Sessions & Impersonations" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Prop Firm (for View-As)",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read active operator sessions & View-As log", detail: "Inspect concurrent sessions and 15m deadlines.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report security posture" : `Execute ${action}`, detail: "Persist session/impersonation update & critical audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_decide_approval": {
      const action = lower.includes("reject")
        ? "reject"
        : lower.includes("inspect")
          ? "inspect"
          : "approve";
      confirmationPrompt =
        action === "inspect"
          ? undefined
          : `Confirm applying two-operator "${action}" decision (enforces strict four-eyes separation).`;
      requiresConfirmation = action !== "inspect";
      parameters = [
        {
          key: "action",
          label: "Maker-Checker Decision",
          type: "select",
          value: action,
          options: [
            { value: "approve", label: "Approve Next Eligible Pending Request" },
            { value: "reject", label: "Reject Next Eligible Pending Request" },
            { value: "inspect", label: "Inspect Open Approvals Queue Only" },
          ],
        },
        { key: "requestId", label: "Request ID (or NEXT_ELIGIBLE)", type: "text", value: "NEXT_ELIGIBLE" },
      ];
      steps = [
        { id: "s1", title: "Verify two-operator initiator ≠ current operator", detail: "Enforce 403 self-approval guard & 10-minute TTL.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report open queue" : `Record ${action} decision`, detail: "Update Approval Center & trigger staged handler.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_webhooks_apikeys": {
      const action = lower.includes("retry") || lower.includes("failing")
        ? "retry_failing"
        : lower.includes("test")
          ? "send_test"
          : lower.includes("pause")
            ? "pause_active"
            : lower.includes("resume")
              ? "resume_paused"
              : "inspect";
      const webhookId = lower.includes("wh-004") || lower.includes("gamma")
        ? "wh-004"
        : lower.includes("wh-003") || lower.includes("beta")
          ? "wh-003"
          : lower.includes("wh-005") || lower.includes("failing")
            ? "wh-005"
            : "wh-001";
      parameters = [
        {
          key: "action",
          label: "Developer Integration Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Audit Active API Keys & Webhook Delivery Health" },
            { value: "send_test", label: "Dispatch Test Ping to Webhook Endpoint" },
            { value: "retry_failing", label: "Re-Drive Failing Webhook Endpoint" },
            { value: "pause_active", label: "Pause Active Webhook Endpoint" },
            { value: "resume_paused", label: "Resume Paused Webhook Endpoint" },
          ],
        },
        {
          key: "webhookId",
          label: "Target Webhook Endpoint",
          type: "select",
          value: webhookId,
          options: [
            { value: "wh-001", label: "wh-001 · Alpha Capital Orders" },
            { value: "wh-003", label: "wh-003 · Beta Trading Trades" },
            { value: "wh-004", label: "wh-004 · Gamma Futures Risk (Paused)" },
            { value: "wh-005", label: "wh-005 · Legacy CRM Sync (Failing)" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read tenant API key roster & webhook success rates", detail: "Identify failing/paused endpoints and active keys.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report developer health" : `Execute ${action}`, detail: "Persist delivery/status row and audit record.", status: "pending" },
      ];
      break;
    }

    case "platform_broadcast_announcement": {
      const action = lower.includes("expire")
        ? "expire_latest"
        : lower.includes("inspect")
          ? "inspect"
          : "publish";
      const severity = lower.includes("critical")
        ? "critical"
        : lower.includes("warning") || lower.includes("maintenance")
          ? "warning"
          : "info";
      const scope = lower.includes("alpha")
        ? "Alpha Capital"
        : lower.includes("beta")
          ? "Beta Trading"
          : lower.includes("gamma")
            ? "Gamma Futures"
            : "All tenants";
      parameters = [
        {
          key: "action",
          label: "Announcement Action",
          type: "select",
          value: action,
          options: [
            { value: "publish", label: "Publish New Platform Announcement" },
            { value: "expire_latest", label: "Expire Latest Visible Announcement" },
            { value: "inspect", label: "List Active & Scheduled Announcements" },
          ],
        },
        { key: "title", label: "Headline", type: "text", value: lower.includes("maintenance") ? "Scheduled Liquidity Maintenance Notice" : "Platform Operational Update" },
        {
          key: "scope",
          label: "Target Audience",
          type: "select",
          value: scope,
          options: [
            { value: "All tenants", label: "All Prop Firms (Fleet-Wide)" },
            { value: "Alpha Capital", label: "Alpha Capital Only" },
            { value: "Beta Trading", label: "Beta Trading Only" },
            { value: "Gamma Futures", label: "Gamma Futures Only" },
          ],
        },
        {
          key: "severity",
          label: "Banner Severity",
          type: "select",
          value: severity,
          options: [
            { value: "info", label: "Info" },
            { value: "warning", label: "Warning" },
            { value: "critical", label: "Critical" },
          ],
        },
        { key: "message", label: "Notice Body", type: "text", value: "All trading bridges remain active during scheduled telemetry maintenance." },
      ];
      steps = [
        { id: "s1", title: "Review visible announcements & target tenant scope", detail: `Scope: ${scope} · Severity: ${severity}.`, status: "ready" },
        { id: "s2", title: action === "publish" ? "Broadcast live banner" : "Update announcement store", detail: "Persist immediately and append audit record.", status: "pending" },
      ];
      break;
    }

    case "platform_ai_quota_compliance": {
      const action = lower.includes("soc2") || lower.includes("gdpr") || lower.includes("compliance report") || lower.includes("generate")
        ? "generate_compliance_report"
        : lower.includes("reset")
          ? "reset_counters"
          : lower.includes("adjust") || lower.includes("increase") || lower.includes("override")
            ? "increase_quota"
            : "inspect";
      const reportType = lower.includes("gdpr") ? "gdpr" : lower.includes("pci") ? "pci" : "soc2";
      const monthlyQuota = extractNumber(prompt, [/(\d+(?:,\d+)*)\s*(?:tokens|quota)/i], 75000, 10000, 500000);
      parameters = [
        {
          key: "action",
          label: "AI Quota / Compliance Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Audit AI Token Quotas & Compliance Reports" },
            { value: "increase_quota", label: "Override Tenant AI Monthly Quota" },
            { value: "generate_compliance_report", label: "Generate Compliance Report (SOC2 / GDPR / PCI)" },
            { value: "reset_counters", label: "Reset Monthly AI Usage Counters" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        { key: "monthlyQuota", label: "Monthly Token Quota Override", type: "number", value: monthlyQuota, min: 10000, max: 500000, step: 10000 },
        {
          key: "reportType",
          label: "Compliance Report Type",
          type: "select",
          value: reportType,
          options: [
            { value: "soc2", label: "SOC2 Type II" },
            { value: "gdpr", label: "GDPR Data Processing" },
            { value: "pci", label: "PCI DSS Compliance" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Scan AI quota warnings & compliance schedules", detail: "Check exceeded quotas and pending SOC2/GDPR exports.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report AI & compliance posture" : `Execute ${action}`, detail: "Persist changes to AI quota or compliance store.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_marketplace_providers": {
      const action = lower.includes("release")
        ? "release_quarantine"
        : lower.includes("quarantine") && (lower.includes("isolate") || lower.includes("block"))
          ? "quarantine_tenant"
          : lower.includes("sandbox") || lower.includes("rerun")
            ? "rerun_sandbox"
            : "inspect";
      parameters = [
        {
          key: "action",
          label: "Infrastructure & Marketplace Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Inspect Broker Clusters, Provider Pool & Marketplace" },
            { value: "release_quarantine", label: "Release Quarantined Messaging Pool Tenant" },
            { value: "quarantine_tenant", label: "Quarantine Target Tenant Pool Allocation" },
            { value: "rerun_sandbox", label: "Re-Run Marketplace App Sandbox Suite" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant (Provider Pool)",
          type: "select",
          value: lower.includes("alpha") ? "tenant-alpha" : lower.includes("beta") ? "tenant-beta" : "tenant-gamma",
          options: [
            { value: "tenant-gamma", label: "Gamma Futures (Quarantined Seed)" },
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
          ],
        },
        {
          key: "appId",
          label: "Marketplace Submission",
          type: "select",
          value: "s1",
          options: [
            { value: "s1", label: "SignalPush v1.3.0 (In Review)" },
            { value: "s2", label: "LedgerSync v2.1.0 (Submitted)" },
            { value: "s3", label: "OldWebhook v0.9.0 (Needs Info)" },
            { value: "s4", label: "ChatRelay v3.4.2 (Published)" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Inspect broker clusters, provider pool & app queue", detail: "Check cluster utilization, pool reputation, and sandbox checks.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Report fleet infra & app posture" : `Execute ${action}`, detail: "Persist pool/marketplace update & audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_prop_roles": {
      const isSuper = lower.includes("super-admin") || lower.includes("super admin");
      const isRisk = lower.includes("risk");
      const isFinance = lower.includes("finance") || lower.includes("payout");
      const roleType = isSuper ? "super-admin" : isRisk ? "risk-manager" : isFinance ? "finance-manager" : "sub-admin";
      const roleName = isSuper
        ? "Prop Firm Super Admin"
        : isRisk
        ? "Senior Risk & Integrity Officer"
        : isFinance
        ? "Finance & Settlement Controller"
        : "Operational Sub-Admin";

      parameters = [
        {
          key: "roleName",
          label: "Role Template Name",
          type: "text",
          value: roleName,
          hint: "Name of the prop firm role template to configure or create.",
        },
        {
          key: "roleType",
          label: "Role Classification",
          type: "select",
          value: roleType,
          options: [
            { value: "super-admin", label: "Super Admin (Full Tenant Access)" },
            { value: "sub-admin", label: "Sub-Admin (Operational Delegation)" },
            { value: "risk-manager", label: "Risk Manager (Risk & Trading Focus)" },
            { value: "finance-manager", label: "Finance Manager (Payouts & Ledger Focus)" },
            { value: "custom", label: "Custom Prop Role" },
          ],
        },
        {
          key: "targetTenant",
          label: "Deployment Scope",
          type: "select",
          value: lower.includes("alpha") ? "tenant-alpha" : lower.includes("beta") ? "tenant-beta" : "all-tenants",
          options: [
            { value: "all-tenants", label: "Global Baseline (All Prop Firm Tenants)" },
            { value: "tenant-alpha", label: "Alpha Capital Only" },
            { value: "tenant-beta", label: "Beta Trading Only" },
            { value: "tenant-gamma", label: "Gamma Futures Only" },
          ],
        },
        {
          key: "readModulesCount",
          label: "Readable Modules",
          type: "number",
          value: 12,
          min: 1,
          max: 12,
          unit: "modules",
          hint: "Number of platform modules granting Read/Inspect visibility.",
        },
        {
          key: "writeModulesCount",
          label: "Writable Modules",
          type: "number",
          value: isSuper ? 12 : isRisk ? 2 : isFinance ? 2 : 8,
          min: 0,
          max: 12,
          unit: "modules",
          hint: "Number of platform modules granting Write/Execution authority.",
        },
      ];
      steps = [
        { id: "s1", title: "Analyze role classification & module scope", detail: `Validate ${roleType} structure across 12 core platform modules.`, status: "ready" },
        { id: "s2", title: "Configure granular Read/Write matrix", detail: "Assign read permissions and configure write capabilities.", status: "pending" },
        { id: "s3", title: "Publish role template & record governance audit", detail: "Save role to catalog, broadcast updates, and append immutable audit log.", status: "pending" },
      ];
      break;
    }

    case "platform_configure_tenant_integration": {
      const matchedProv = detectProviderFromPrompt(prompt);
      const prov: CanonicalProviderDefinition =
        matchedProv ?? getCanonicalProviderById("sendgrid") ?? BYOK_PROVIDER_CATALOG[0]!;
      const provId = prov.legacyRegistryId ?? prov.id;
      const tenantId =
        lower.includes("beta")
          ? "tenant-beta"
          : lower.includes("gamma")
            ? "tenant-gamma"
            : context?.tenantId && context.tenantId !== "platform"
              ? context.tenantId
              : "tenant-alpha";
      const action =
        lower.includes("setup link") || lower.includes("self-service") || lower.includes("copy link")
          ? "copy_setup_link"
          : lower.includes("disconnect") || lower.includes("remove")
            ? "disconnect_provider"
            : "configure_and_sync";
      const ownershipMode =
        prov.ownershipPolicy === "platform_brokered" ||
        (prov.ownershipPolicy !== "pure_byok" && lower.includes("shared pool"))
          ? "platform_pool"
          : "tenant_byok";
      const environment = lower.includes("sandbox") || lower.includes("test mode") ? "sandbox" : "live";
      const extractedKey = extractApiKeyFromPrompt(prompt);
      const extractedEmail = extractEmailFromPrompt(prompt);

      const nonSecretFields = prov.fields.filter(
        (f) => !f.secret && f.type !== "secret" && f.type !== "readonly_copy" && f.type !== "boolean",
      );
      const primaryField = nonSecretFields[0];
      const secondaryField = nonSecretFields[1];

      parameters = [
        {
          key: "action",
          label: "Setup Action",
          type: "select",
          value: action,
          options: [
            { value: "configure_and_sync", label: "Write-Only Configure & Sync to Tenant" },
            { value: "copy_setup_link", label: "Generate 1-Click Tenant Self-Service Link" },
            { value: "disconnect_provider", label: "Disconnect Provider for Tenant" },
          ],
        },
        {
          key: "tenantId",
          label: "Target Tenant",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital (Growth)" },
            { value: "tenant-beta", label: "Beta Trading (Growth)" },
            { value: "tenant-gamma", label: "Gamma Futures (Enterprise)" },
          ],
        },
        {
          key: "providerId",
          label: "External Provider ID (290+ Catalog)",
          type: "text",
          value: provId,
          presets: [
            { label: "SendGrid", value: "sendgrid" },
            { label: "Stripe", value: "stripe" },
            { label: "Sumsub", value: "sumsub" },
            { label: "Resend", value: "resend" },
            { label: "OneZero", value: "onezero-ecosystem" },
            { label: "OpenAI", value: "openai-api" },
          ],
          hint: `Accepts any canonical or legacy ID across ${INTEGRATION_CATEGORIES.length} categories (${BYOK_PROVIDER_CATALOG.length} providers). Matched: ${prov.name}.`,
        },
        {
          key: "ownershipMode",
          label: "Ownership Mode",
          type: "select",
          value: ownershipMode,
          options: [
            { value: "tenant_byok", label: "Tenant BYOK (API Key)" },
            ...(prov.ownershipPolicy !== "pure_byok"
              ? [{ value: "platform_pool", label: "Platform Shared Pool" }]
              : []),
          ],
        },
        {
          key: "environment",
          label: "Environment",
          type: "select",
          value: environment,
          options: [
            { value: "live", label: "Production / Live" },
            { value: "sandbox", label: "Sandbox / Test" },
          ],
        },
        {
          key: "apiKey",
          label: "Write-Only Secret / API Key",
          type: "secret",
          value: extractedKey,
          hint: "Masked immediately via fingerprint before persistence or audit logging. Raw keys are never stored.",
        },
        ...(primaryField
          ? [
              {
                key: "primaryConfigValue",
                label: primaryField.label,
                type: "text" as const,
                value:
                  primaryField.type === "text" &&
                  primaryField.key.toLowerCase().includes("email") &&
                  extractedEmail
                    ? extractedEmail
                    : extractedEmail && !primaryField.key.toLowerCase().includes("url")
                      ? extractedEmail
                      : primaryField.defaultValue ?? primaryField.placeholder ?? "",
                hint: `Maps directly to schema field "${primaryField.key}" on ${prov.name}.`,
              },
            ]
          : []),
        ...(secondaryField
          ? [
              {
                key: "secondaryConfigValue",
                label: secondaryField.label,
                type: "text" as const,
                value:
                  secondaryField.defaultValue ??
                  (secondaryField.key.toLowerCase().includes("name") ? "Alpha Capital Desk" : ""),
                hint: `Maps directly to schema field "${secondaryField.key}" on ${prov.name}.`,
              },
            ]
          : []),
      ];
      steps = [
        { id: "s1", title: `Resolve ${prov.name} schema & tenant entitlement`, detail: `Check ${prov.ownershipPolicy.replace(/_/g, " ")} policy across ${INTEGRATION_CATEGORY_MAP[prov.category]?.shortLabel ?? prov.category}.`, status: "ready" },
        { id: "s2", title: `Validate credentials & run dry-run probe`, detail: `${prov.dryRunProbeLabel} with zero-plaintext fingerprint masking.`, status: "pending" },
        { id: "s3", title: "Sync via BroadcastChannel & write audit log", detail: "Persist to pfaas:tenant-delegated-connectors:v1 and update Prop Admin live.", status: "pending" },
      ];
      break;
    }

    case "platform_govern_byok_tier_matrix": {
      const catId = detectCategoryFromPrompt(prompt) ?? "payment_gateways_apms";
      const planTier: SaasPlanTier = lower.includes("enterprise")
        ? "enterprise"
        : lower.includes("starter")
          ? "starter"
          : "growth";
      const accessMode: TierAccessMode =
        lower.includes("disable")
          ? "disabled"
          : lower.includes("pool + byok") || lower.includes("failover")
            ? "pool_and_byok"
            : lower.includes("pool only")
              ? "pool_only"
              : "byok_allowed";
      const action = lower.includes("override")
        ? "set_tenant_override"
        : lower.includes("inspect") || lower.includes("audit")
          ? "inspect_matrix"
          : "update_tier_policy";
      const tenantId = lower.includes("beta")
        ? "tenant-beta"
        : lower.includes("gamma")
          ? "tenant-gamma"
          : "tenant-alpha";

      parameters = [
        {
          key: "action",
          label: "Governance Action",
          type: "select",
          value: action,
          options: [
            { value: "update_tier_policy", label: "Update SaaS Plan Tier Policy" },
            { value: "set_tenant_override", label: "Grant Audited Per-Tenant Override" },
            { value: "inspect_matrix", label: "Inspect 35-Category Matrix Summary" },
          ],
        },
        {
          key: "categoryId",
          label: "Integration Category (35 Total)",
          type: "select",
          value: catId,
          options: INTEGRATION_CATEGORIES.map((c) => ({
            value: c.id,
            label: `${c.order}. ${c.label}`,
          })),
        },
        {
          key: "planTier",
          label: "SaaS Plan Tier",
          type: "select",
          value: planTier,
          options: [
            { value: "starter", label: "Starter" },
            { value: "growth", label: "Growth" },
            { value: "enterprise", label: "Enterprise" },
          ],
        },
        {
          key: "accessMode",
          label: "Access Mode",
          type: "select",
          value: accessMode,
          options: (Object.keys(TIER_ACCESS_LABELS) as TierAccessMode[]).map((k) => ({
            value: k,
            label: TIER_ACCESS_LABELS[k],
          })),
        },
        {
          key: "tenantId",
          label: "Target Tenant (for Overrides)",
          type: "select",
          value: tenantId,
          options: [
            { value: "tenant-alpha", label: "Alpha Capital" },
            { value: "tenant-beta", label: "Beta Trading" },
            { value: "tenant-gamma", label: "Gamma Futures" },
          ],
        },
        {
          key: "reason",
          label: "Audit Justification",
          type: "text",
          value: "Approved plan entitlement policy update via AI Task Copilot",
          hint: "Required when granting a per-tenant BYOK exception.",
        },
      ];
      steps = [
        { id: "s1", title: "Evaluate current 35-category tier matrix", detail: `Inspect ${INTEGRATION_CATEGORY_MAP[catId]?.label ?? catId} access across plans.`, status: "ready" },
        { id: "s2", title: action === "inspect_matrix" ? "Summarize tier posture" : "Apply policy & broadcast live", detail: "Writes to pfaas-integrations-sync and logs audit record.", status: "pending" },
      ];
      break;
    }

    case "platform_master_vault_rotation_breaker": {
      const matched = detectProviderFromPrompt(prompt);
      const provId = matched?.id ?? "stripe";
      const extractedKey = extractApiKeyFromPrompt(prompt);
      const action =
        lower.includes("restore") || lower.includes("clear breaker")
          ? "restore_breaker"
          : lower.includes("trip") || lower.includes("kill switch")
            ? "trip_breaker"
            : lower.includes("inspect")
              ? "inspect_vault"
              : "rotate_key";
      const graceHours = lower.includes("72h") || lower.includes("72 hour")
        ? "72"
        : lower.includes("immediate") || lower.includes("0h")
          ? "0"
          : "24";

      parameters = [
        {
          key: "action",
          label: "Vault / Breaker Action",
          type: "select",
          value: action,
          options: [
            { value: "rotate_key", label: "Rotate Master Pooled Key (Dual-Key Grace)" },
            { value: "trip_breaker", label: "Trip Master Circuit Breaker (Failover All)" },
            { value: "restore_breaker", label: "Restore Master Circuit Breaker" },
            { value: "inspect_vault", label: "Inspect Vault Health & Tripped Breakers" },
          ],
        },
        {
          key: "providerId",
          label: "Pooled Provider ID",
          type: "text",
          value: provId,
          presets: [
            { label: "Stripe", value: "stripe" },
            { label: "Sumsub", value: "sumsub" },
            { label: "Riseworks", value: "riseworks" },
            { label: "BridgerPay", value: "bridgerpay" },
            { label: "OneZero", value: "onezero-ecosystem" },
            { label: "Chainalysis", value: "chainalysis-kyt" },
          ],
        },
        {
          key: "newMasterSecret",
          label: "New Write-Only Master Secret Key",
          type: "secret",
          value: extractedKey,
          hint: "Minimum 10 characters for key rotation. Stored as non-reversible fingerprint only.",
        },
        {
          key: "graceHours",
          label: "Dual-Key Grace Period",
          type: "select",
          value: graceHours,
          options: [
            { value: "24", label: "24 hours (Recommended zero-downtime)" },
            { value: "72", label: "72 hours (Long webhook retry window)" },
            { value: "0", label: "Immediate cutover (Incident revocation)" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Verify pooled vault provider & dependent firms", detail: `Check active fingerprint and blast radius for ${provId}.`, status: "ready" },
        { id: "s2", title: action === "rotate_key" ? "Run dry-run ping & dual-key swap" : `Execute ${action}`, detail: "High-impact action requires operator confirmation & critical audit event.", status: "pending" },
      ];
      break;
    }

    case "platform_manage_failover_chains": {
      const failoverKeys = Object.keys(DEFAULT_FAILOVER_CHAINS) as IntegrationCategoryId[];
      const detected = detectCategoryFromPrompt(prompt);
      const catId: IntegrationCategoryId =
        detected && failoverKeys.includes(detected) ? detected : "transactional_email";
      const action = lower.includes("inspect") ? "inspect_chains" : "set_order";
      const defaultOrder = (DEFAULT_FAILOVER_CHAINS[catId] ?? []).join(", ");

      parameters = [
        {
          key: "action",
          label: "Failover Action",
          type: "select",
          value: action,
          options: [
            { value: "set_order", label: "Update Failover Priority Order" },
            { value: "inspect_chains", label: "Inspect All 18 Failover Chains" },
          ],
        },
        {
          key: "categoryId",
          label: "Failover Category (18 Groups)",
          type: "select",
          value: catId,
          options: failoverKeys.map((cid) => ({
            value: cid,
            label: INTEGRATION_CATEGORY_MAP[cid]?.label ?? cid,
          })),
        },
        {
          key: "orderedProviderIds",
          label: "Ordered Provider IDs (Primary → Secondary → Tertiary)",
          type: "text",
          value:
            lower.includes("postmark") && lower.includes("resend")
              ? "postmark, resend, aws-ses"
              : defaultOrder,
          hint: "Comma-separated canonical provider IDs in priority order.",
        },
      ];
      steps = [
        { id: "s1", title: "Validate failover provider IDs", detail: `Ensure every vendor belongs to the ${INTEGRATION_CATEGORY_MAP[catId]?.shortLabel ?? catId} cascade.`, status: "ready" },
        { id: "s2", title: action === "inspect_chains" ? "Report all 18 chains" : "Persist failover order & broadcast", detail: "Updates Prop Admin & runtime router immediately.", status: "pending" },
      ];
      break;
    }

    case "platform_triage_byok_fleet_dlq": {
      const action =
        lower.includes("replay")
          ? "replay_all_dlq"
          : lower.includes("notify")
            ? "notify_degraded_tenants"
            : "inspect_fleet";
      const severityFilter = lower.includes("error")
        ? "error"
        : lower.includes("degraded")
          ? "degraded"
          : "all";

      parameters = [
        {
          key: "action",
          label: "Fleet Triage Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect_fleet", label: "Inspect 35-Category Pool vs. BYOK Summary" },
            { value: "notify_degraded_tenants", label: "Zero-Knowledge Alert All Degraded Tenant Admins" },
            { value: "replay_all_dlq", label: "Replay All Quarantined Provider Webhook DLQ Events" },
          ],
        },
        {
          key: "severityFilter",
          label: "Connector Severity Filter",
          type: "select",
          value: severityFilter,
          options: [
            { value: "all", label: "All Degraded & Error Rails" },
            { value: "degraded", label: "Degraded Only" },
            { value: "error", label: "Error Only" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Aggregate fleet BYOK adoption & DLQ counts", detail: "Zero-knowledge scan: tenant raw API secrets are never accessed.", status: "ready" },
        { id: "s2", title: action === "inspect_fleet" ? "Summarize fleet health" : `Execute ${action}`, detail: "Dispatch alerts or replay quarantined webhooks chronologically.", status: "pending" },
      ];
      break;
    }

    case "platform_two_tier_pool_pricing": {
      const enterpriseIds = [
        "sumsub",
        "veriff",
        "riseworks",
        "wise",
        "bridgerpay",
        "checkout_com",
        "match2pay",
        "ethoca_verifi",
        "docusign",
        "postmark",
      ];
      const matched = detectProviderFromPrompt(prompt);
      const provId = matched && enterpriseIds.includes(matched.id) ? matched.id : "sumsub";
      const action = lower.includes("toggle")
        ? "toggle_pool"
        : lower.includes("inspect") || lower.includes("margin")
          ? "inspect_margins"
          : "update_pricing";
      parameters = [
        {
          key: "action",
          label: "Two-Tier Action",
          type: "select",
          value: action,
          options: [
            { value: "update_pricing", label: "Update Wholesale COGS & Tenant Billed Price" },
            { value: "toggle_pool", label: "Toggle Shared Pool Availability" },
            { value: "inspect_margins", label: "Inspect All 10-Domain Margins" },
          ],
        },
        {
          key: "providerId",
          label: "Enterprise Domain Provider",
          type: "select",
          value: provId,
          options: enterpriseIds.map((id) => ({
            value: id,
            label: getCanonicalProviderById(id)?.name ?? id,
          })),
        },
        {
          key: "poolEnabled",
          label: "Shared Pool Enabled",
          type: "boolean",
          value: !lower.includes("disable"),
          hint: "When off, tenants must supply their own BYOK credentials.",
        },
        {
          key: "wholesaleUnitCostUsd",
          label: "Wholesale COGS (USD)",
          type: "number",
          value: 0.85,
          min: 0,
          step: 0.05,
        },
        {
          key: "tenantBilledPriceUsd",
          label: "Tenant Billed Price (USD)",
          type: "number",
          value: 1.4,
          min: 0,
          step: 0.05,
        },
      ];
      steps = [
        { id: "s1", title: "Calculate unit gross margin %", detail: "Compare wholesale vendor COGS against tenant-billed price.", status: "ready" },
        { id: "s2", title: action === "inspect_margins" ? "Report gross margins" : "Persist & sync to Prop Admin", detail: "Updates Two-Tier Control Plane and records audit trail.", status: "pending" },
      ];
      break;
    }

    // ── Prop Firm Admin ──
    case "prop_launch_sponsored_duel": {
      const stake = extractNumber(prompt, [/\$(\d+(?:,\d+)*)/i, /(\d+)\s*usd/i], 100, 10, 1000);
      const mode = extractBattleCompatibility(prompt);
      const duration = extractDuration(prompt);
      parameters = [
        {
          key: "compatibilityMode",
          label: "Battle Mode",
          type: "select",
          value: mode,
          options: [
            { value: "same_challenge", label: "Same-Challenge Mirror" },
            { value: "cross_challenge", label: "Cross-Challenge Open" },
          ],
        },
        {
          key: "stakeUsd",
          label: "Entry Stake / Bounty",
          type: "number",
          value: stake,
          unit: "USD",
          min: 10,
          max: 1000,
          step: 25,
          presets: [
            { label: "$50", value: 50 },
            { label: "$100", value: 100 },
            { label: "$250", value: 250 },
            { label: "$500", value: 500 },
          ],
          hint: "Entry wager matched by competitors. Firm bonus adds extra prize pool.",
        },
        {
          key: "durationId",
          label: "Duel Duration",
          type: "select",
          value: duration,
          options: [
            { value: "1h", label: "1h Sprint" },
            { value: "24h", label: "24h Intraday" },
            { value: "72h", label: "72h Swing" },
            { value: "7d", label: "7d Championship" },
          ],
        },
        { key: "title", label: "Showdown Title", type: "text", value: `${context?.tenantName ?? "Firm"} Sponsored Showdown` },
      ];
      steps = [
        { id: "s1", title: "Validate firm Battle Arena policy", detail: `Verify ${mode === "cross_challenge" ? "Cross-Challenge" : "Same-Challenge"} eligibility & stake cap.`, status: "ready" },
        { id: "s2", title: "Publish sponsored duel into live lobby", detail: "Create match entry in shared Battle Arena store.", status: "pending" },
      ];
      break;
    }

    case "prop_update_arena_mode": {
      const maxStake = extractNumber(prompt, [/\$(\d+(?:,\d+)*)/i, /(\d+)\s*(?:max|cap|limit)/i], 300, 25, 2000);
      const requestUnlock = lower.includes("unlock") || lower.includes("request") || lower.includes("cross");
      parameters = [
        {
          key: "maxStakeUsd",
          label: "Max Entry Wager Cap",
          type: "number",
          value: maxStake,
          unit: "USD",
          min: 25,
          max: 2000,
          step: 25,
          presets: [
            { label: "$150", value: 150 },
            { label: "$300", value: 300 },
            { label: "$500", value: 500 },
          ],
        },
        {
          key: "rakePct",
          label: "Firm House Rake",
          type: "number",
          value: 10,
          unit: "%",
          min: 5,
          max: 20,
          step: 1,
          presets: [
            { label: "5%", value: 5 },
            { label: "10%", value: 10 },
            { label: "15%", value: 15 },
          ],
        },
        { key: "submitCrossRequest", label: "Submit Cross-Challenge Unlock Request to Platform", type: "boolean", value: requestUnlock },
      ];
      steps = [
        { id: "s1", title: "Update firm Battle Arena parameters", detail: `Apply $${maxStake} stake ceiling & rake split.`, status: "ready" },
        { id: "s2", title: requestUnlock ? "Dispatch Cross-Challenge unlock request" : "Save firm arena rules", detail: "Persist immediately for Platform Admin & Trader Lobby.", status: "pending" },
      ];
      break;
    }

    case "prop_triage_pending_payouts": {
      const threshold = extractNumber(prompt, [/\$?(\d+(?:,\d+)*)/i], 0, 0, 100000);
      parameters = [
        {
          key: "minAmountUsd",
          label: "Filter Minimum Amount",
          type: "number",
          value: threshold,
          unit: "USD",
          min: 0,
          max: 100000,
          step: 250,
          presets: [
            { label: "All ($0+)", value: 0 },
            { label: "$1,000+", value: 1000 },
            { label: "$2,000+", value: 2000 },
            { label: "$5,000+", value: 5000 },
          ],
        },
        { key: "checkKyc", label: "Flag Unverified KYC Traders", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Scan tenant pending withdrawal queue", detail: `Filter withdrawals >= $${threshold.toLocaleString()}.`, status: "ready" },
        { id: "s2", title: "Cross-check trader KYC & risk posture", detail: "Summarize ready-to-approve vs hold items.", status: "pending" },
      ];
      break;
    }

    case "prop_toggle_checkout_method": {
      const methodId = extractPaymentMethodId(prompt);
      const enabled = !lower.includes("disable") && !lower.includes("turn off") && !lower.includes("remove");
      parameters = [
        {
          key: "methodId",
          label: "Checkout Payment Method",
          type: "select",
          value: methodId,
          options: [
            { value: "cards", label: "Cards (Visa / Mastercard)" },
            { value: "crypto", label: "Crypto (USDC / USDT)" },
            { value: "bank_wire", label: "Bank Wire / SEPA" },
            { value: "paypal", label: "PayPal" },
            { value: "skrill_neteller", label: "Skrill / Neteller" },
          ],
        },
        { key: "enabled", label: "Enable for Challenge Checkout", type: "boolean", value: enabled },
      ];
      steps = [
        { id: "s1", title: "Check Platform provisioning lock status", detail: `Confirm ${methodId} is provisioned for this tenant.`, status: "ready" },
        { id: "s2", title: enabled ? "Activate checkout rail" : "Deactivate checkout rail", detail: "Update live trader checkout method configuration.", status: "pending" },
      ];
      break;
    }

    case "prop_scan_breaches_risk": {
      const breachType = lower.includes("daily") ? "daily-drawdown" : lower.includes("max") ? "max-drawdown" : "all";
      parameters = [
        {
          key: "breachType",
          label: "Breach Rule Filter",
          type: "select",
          value: breachType,
          options: [
            { value: "all", label: "All Breach Rules" },
            { value: "daily-drawdown", label: "Daily Drawdown (5%)" },
            { value: "max-drawdown", label: "Max Drawdown (10%)" },
          ],
        },
        { key: "openOnly", label: "Open Breaches Only", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Inspect tenant breach register & active accounts", detail: `Count ${breachType} violations requiring operator review.`, status: "ready" },
        { id: "s2", title: "Generate exposure summary & deep-link", detail: "Surface critical traders and open Breaches view.", status: "pending" },
      ];
      break;
    }

    case "prop_inspect_kyc_backlog": {
      parameters = [
        {
          key: "riskFilter",
          label: "Risk Tier Focus",
          type: "select",
          value: lower.includes("high") ? "high" : "all",
          options: [
            { value: "all", label: "All Risk Tiers" },
            { value: "high", label: "High Risk Only" },
            { value: "medium", label: "Medium Risk" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Query tenant KYC & AML submission queue", detail: "Identify pending and in-review identity records.", status: "ready" },
        { id: "s2", title: "Highlight payout-blocking reviews", detail: "Provide backlog summary & open KYC Reviews.", status: "pending" },
      ];
      break;
    }

    case "prop_firm_economics_digest": {
      parameters = [
        { key: "includeSeries", label: "Include Revenue & Payout Margin", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Aggregate tenant challenge sales & payouts", detail: "Compute net margin, payout ratio, and funded count.", status: "ready" },
        { id: "s2", title: "Prepare executive snapshot", detail: "Render key ratios and deep-link to Economics Cockpit.", status: "pending" },
      ];
      break;
    }

    case "prop_configure_challenge_plan": {
      parameters = [
        {
          key: "challengeType",
          label: "Challenge Program",
          type: "select",
          value: lower.includes("1-step") ? "1-step" : "2-step",
          options: [
            { value: "2-step", label: "2-Step Evaluation" },
            { value: "1-step", label: "1-Step Evaluation" },
            { value: "instant", label: "Instant Funded" },
          ],
        },
        { key: "profitSplitPct", label: "Target Funded Split", type: "number", value: 85, unit: "%", min: 70, max: 95, step: 5 },
      ];
      steps = [
        { id: "s1", title: "Read active challenge phase baselines", detail: "Inspect Phase 1/2 profit targets and drawdown caps.", status: "ready" },
        { id: "s2", title: "Launch Profit Split Tiers workspace", detail: "Navigate to configure scaling splits and phase rules.", status: "pending" },
      ];
      break;
    }

    case "prop_process_payout_decision": {
      const decision = lower.includes("reject")
        ? "rejected"
        : lower.includes("escalate")
          ? "escalated"
          : "approved";
      const refMatch = prompt.match(/\b(PAY-[A-Z0-9-]+|REF-[A-Z0-9-]+)\b/i);
      const payoutRef = refMatch?.[1]?.toUpperCase() ?? "OLDEST_PENDING";
      confirmationPrompt = `Confirm applying "${decision}" decision to payout ${payoutRef} (enforces live AML & Fraud holds before moving money).`;
      parameters = [
        { key: "reference", label: "Payout Reference (or OLDEST_PENDING)", type: "text", value: payoutRef },
        {
          key: "decision",
          label: "Settlement Decision",
          type: "select",
          value: decision,
          options: [
            { value: "approved", label: "Approve Payout (with TX Ref)" },
            { value: "escalated", label: "Escalate for Review" },
            { value: "rejected", label: "Reject Withdrawal" },
          ],
        },
        {
          key: "providerTransactionId",
          label: "Provider TX Reference (Required for Approval)",
          type: "text",
          value: `TX-COPILOT-${Math.floor(1000 + Math.random() * 8999)}`,
        },
      ];
      steps = [
        { id: "s1", title: "Run AML freeze & Fraud queue chokepoints", detail: `Verify settlement safety for ${payoutRef}.`, status: "ready" },
        { id: "s2", title: `Record four-eyes ${decision} decision`, detail: "Update payout store & immutable firm audit log.", status: "pending" },
      ];
      break;
    }

    case "prop_manage_profit_split_holds": {
      const acctMatch = prompt.match(/\b(ACC-\d+)\b/i);
      const accountId = acctMatch?.[1]?.toUpperCase() ?? "ACC-10008";
      const releaseNow = lower.includes("release");
      confirmationPrompt = `Confirm inspecting and ${releaseNow ? `releasing first-payout hold on ${accountId}` : "auditing tier split eligibility"}.`;
      parameters = [
        { key: "accountId", label: "Target Account ID", type: "text", value: accountId },
        { key: "releaseHold", label: "Release Eligible First-Payout Hold", type: "boolean", value: releaseNow },
      ];
      steps = [
        { id: "s1", title: "Evaluate first-payout trading-day & cycle gates", detail: `Check ${accountId} eligibility across profit split tiers.`, status: "ready" },
        { id: "s2", title: releaseNow ? "Release hold & log audit override" : "Return tier distribution summary", detail: "Sync Profit Split Tiers ledger.", status: "pending" },
      ];
      break;
    }

    case "prop_review_payout_fraud_queue": {
      const verdict = lower.includes("block")
        ? "blocked"
        : lower.includes("clear")
          ? "cleared"
          : lower.includes("escalate")
            ? "escalated"
            : "inspect";
      confirmationPrompt = "Confirm applying payout fraud queue verdict (Blocked holds immediately prevent payout approval).";
      parameters = [
        {
          key: "action",
          label: "Fraud Queue Action",
          type: "select",
          value: verdict,
          options: [
            { value: "inspect", label: "Inspect Flagged Structuring / Rapid-Cycle Cases" },
            { value: "blocked", label: "Block Oldest Open Fraud Flag" },
            { value: "cleared", label: "Clear Oldest Open Fraud Flag" },
            { value: "escalated", label: "Escalate Oldest Open Fraud Flag" },
          ],
        },
        { key: "reason", label: "Reviewer Note", type: "text", value: "Reviewed via Copilot Fraud Triage Desk" },
      ];
      steps = [
        { id: "s1", title: "Scan structuring, rapid-cycle & method-reuse signals", detail: "Load live payout fraud flags from lifecycle log.", status: "ready" },
        { id: "s2", title: verdict === "inspect" ? "Report active fraud holds" : `Persist ${verdict} fraud verdict`, detail: "Enforce payout gate & notify trader inbox.", status: "pending" },
      ];
      break;
    }

    case "prop_triage_collusion_clusters": {
      const action = lower.includes("escalate")
        ? "escalate"
        : lower.includes("dismiss")
          ? "dismiss"
          : "inspect";
      confirmationPrompt = "Confirm escalating or dismissing multi-signal collusion clusters in the Risk Workbench.";
      parameters = [
        {
          key: "action",
          label: "Cluster Workbench Action",
          type: "select",
          value: action,
          options: [
            { value: "inspect", label: "Scan IP-Overlap, Mirrored Fills & Method Reuse" },
            { value: "escalate", label: "Escalate Multi-Signal Candidate to Fraud Queue" },
            { value: "dismiss", label: "Dismiss Oldest Candidate Cluster" },
          ],
        },
        { key: "reason", label: "Triage Justification", type: "text", value: "Multi-signal correlation verified in operator review" },
      ];
      steps = [
        { id: "s1", title: "Aggregate IP-overlap, mirrored fills & referral clusters", detail: "Score signal strength across active firm accounts.", status: "ready" },
        { id: "s2", title: action === "inspect" ? "Surface candidate rings" : `Apply ${action} action to candidate cluster`, detail: "Update collusion workbench & fraud queue.", status: "pending" },
      ];
      break;
    }

    case "prop_manage_pre_trade_guardrails": {
      const mode = lower.includes("news") && (lower.includes("add") || lower.includes("create"))
        ? "add_news"
        : lower.includes("deny") && (lower.includes("add") || lower.includes("block"))
          ? "add_symbol_deny"
          : "audit";
      parameters = [
        {
          key: "mode",
          label: "Pre-Trade Guardrail Action",
          type: "select",
          value: mode,
          options: [
            { value: "audit", label: "Audit Blackout Windows, Symbol Rules & Blocked Trades" },
            { value: "add_news", label: "Add High-Impact News Blackout Window (2h)" },
            { value: "add_symbol_deny", label: "Add Symbol Deny Restriction" },
          ],
        },
        { key: "symbol", label: "Target Symbol (e.g. XAUUSD, US30)", type: "text", value: extractSymbol(prompt, "XAUUSD") },
        { key: "label", label: "Rule Label", type: "text", value: "CPI Volatility Blackout Window" },
      ];
      steps = [
        { id: "s1", title: "Read active news windows, symbol rules & leverage caps", detail: "Inspect pre-trade execution gate statistics.", status: "ready" },
        { id: "s2", title: mode === "audit" ? "Report blocked execution summary" : "Publish pre-trade guardrail", detail: "Sync trade-time validation engine immediately.", status: "pending" },
      ];
      break;
    }

    case "prop_audit_drawdown_risk_rules": {
      const action = lower.includes("recalc") || lower.includes("watermark")
        ? "recalculate"
        : lower.includes("enable") || lower.includes("disable") || lower.includes("toggle")
          ? "toggle_consistency"
          : "audit";
      parameters = [
        {
          key: "action",
          label: "Risk Engine Action",
          type: "select",
          value: action,
          options: [
            { value: "audit", label: "Audit Trailing vs Static Drawdowns & Risk Rules" },
            { value: "recalculate", label: "Recalculate Trailing Equity Watermarks" },
            { value: "toggle_consistency", label: "Toggle Consistency Drift Risk Rule" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Inspect drawdown models & enabled risk rules", detail: "Verify daily reset timezones and active rule thresholds.", status: "ready" },
        { id: "s2", title: action === "audit" ? "Summarize rule coverage & alerts" : "Apply risk engine update", detail: "Persist updates to Risk Rule Engine.", status: "pending" },
      ];
      break;
    }

    case "prop_audit_portfolio_aml_screening": {
      const runSweep = lower.includes("sweep") || lower.includes("rescreen") || lower.includes("run");
      parameters = [
        { key: "triggerSweep", label: "Trigger Manual Portfolio Rescreening Sweep", type: "boolean", value: runSweep },
        { key: "acknowledgeAlerts", label: "Acknowledge Open Expiring-KYC Alerts", type: "boolean", value: lower.includes("acknowledge") },
      ];
      steps = [
        { id: "s1", title: "Check PEP/sanctions coverage & expiring KYC documents", detail: "Read Portfolio Screening registry & alert status.", status: "ready" },
        { id: "s2", title: runSweep ? "Launch portfolio AML rescreening job" : "Compile AML compliance summary", detail: "Sync screening schedule & audit trail.", status: "pending" },
      ];
      break;
    }

    case "prop_monitor_firm_exposure": {
      parameters = [
        { key: "focusSymbol", label: "Highlight Instrument", type: "text", value: extractSymbol(prompt, "ALL") },
        { key: "includeSimulated", label: "Include Fixture Cohort Positions", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Aggregate live gross vs net notional across books", detail: "Calculate directional imbalance and top concentration.", status: "ready" },
        { id: "s2", title: "Detect hedged opposing account pairs & liabilities", detail: "Open Firm Exposure cockpit with breakdown.", status: "pending" },
      ];
      break;
    }

    case "prop_manage_scaling_milestones": {
      const targetPct = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*%/i], 10, 5, 35);
      const updateFirst = lower.includes("set") || lower.includes("update") || lower.includes("tune");
      parameters = [
        { key: "updateMilestone1", label: "Tune Milestone 1 Profit Target", type: "boolean", value: updateFirst },
        { key: "profitTargetPct", label: "Milestone 1 Profit Target", type: "number", value: targetPct, unit: "%", min: 5, max: 35, step: 1 },
      ];
      steps = [
        { id: "s1", title: "Read scaling milestones & active funded progressions", detail: "Inspect capital tier distribution and average split.", status: "ready" },
        { id: "s2", title: updateFirst ? "Update Milestone 1 target" : "Report scaling pipeline", detail: "Sync Scaling Plan configuration.", status: "pending" },
      ];
      break;
    }

    case "prop_manage_commercial_coupons": {
      const codeMatch = prompt.match(/\b([A-Z][A-Z0-9_-]{3,15})\b/);
      const code = codeMatch?.[1] && !["CREATE", "AUDIT", "PROMO", "CHECK"].includes(codeMatch[1])
        ? codeMatch[1]
        : "LAUNCH20";
      const discountValue = extractNumber(prompt, [/(\d+)\s*%/i, /\$(\d+)/i], 20, 5, 80);
      const createNow = lower.includes("create") || lower.includes("launch") || lower.includes("add");
      parameters = [
        { key: "createCoupon", label: "Create / Publish New Coupon Code", type: "boolean", value: createNow },
        { key: "code", label: "Coupon Code", type: "text", value: code },
        {
          key: "discountPct",
          label: "Discount Percentage",
          type: "number",
          value: discountValue,
          unit: "%",
          min: 5,
          max: 80,
          step: 5,
          presets: [
            { label: "10%", value: 10 },
            { label: "20%", value: 20 },
            { label: "30%", value: 30 },
          ],
        },
        { key: "maxUses", label: "Redemption Limit", type: "number", value: 250, min: 10, max: 5000, step: 50 },
      ];
      steps = [
        { id: "s1", title: "Inspect free-retry, fee-credit & refund policies", detail: "Review existing commercial rules & coupon usage.", status: "ready" },
        { id: "s2", title: createNow ? `Publish promo code ${code}` : "Return commercial policy digest", detail: "Update Challenge Commercial Policy store.", status: "pending" },
      ];
      break;
    }

    case "prop_operate_competitions": {
      const action = lower.includes("start")
        ? "start_upcoming"
        : lower.includes("pause") || lower.includes("freeze")
          ? "toggle_pause"
          : lower.includes("close registration")
            ? "close_registration"
            : "status";
      parameters = [
        {
          key: "action",
          label: "Tournament Operation",
          type: "select",
          value: action,
          options: [
            { value: "status", label: "Inspect Active/Upcoming Competitions & Prize Pools" },
            { value: "start_upcoming", label: "Start Next Upcoming Competition Now" },
            { value: "toggle_pause", label: "Pause / Resume Active Competition Scoring" },
            { value: "close_registration", label: "Close Registration on Active Competition" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read tournament bracket & entrant rosters", detail: "Summarize prize pools, entrants, and winner payouts.", status: "ready" },
        { id: "s2", title: action === "status" ? "Display leaderboard & status" : "Apply tournament state change", detail: "Publish competition update to trader gallery.", status: "pending" },
      ];
      break;
    }

    case "prop_review_accounts_traders": {
      const phaseFilter = lower.includes("funded")
        ? "funded"
        : lower.includes("phase 2")
          ? "phase-2"
          : lower.includes("phase 1")
            ? "phase-1"
            : "all";
      parameters = [
        {
          key: "phaseFilter",
          label: "Cohort Phase Focus",
          type: "select",
          value: phaseFilter,
          options: [
            { value: "all", label: "All Phases (Phase 1, Phase 2 & Funded)" },
            { value: "phase-1", label: "Phase 1 Evaluations" },
            { value: "phase-2", label: "Phase 2 Verifications" },
            { value: "funded", label: "Funded Live Accounts" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Aggregate tenant traders, accounts & challenge states", detail: `Filter cohorts (${phaseFilter}) and count breached vs passed.`, status: "ready" },
        { id: "s2", title: "Summarize open floating positions & book P&L", detail: "Open Trading Accounts view cleanly.", status: "pending" },
      ];
      break;
    }

    case "prop_resolve_trader_appeals": {
      const verdict = lower.includes("accept") || lower.includes("approve") || lower.includes("reverse")
        ? "accepted"
        : lower.includes("reject")
          ? "rejected"
          : "inspect";
      confirmationPrompt = "Confirm deciding an open trader appeal (Accepting automatically reverses the linked breach alert).";
      parameters = [
        {
          key: "action",
          label: "Appeals Queue Verdict",
          type: "select",
          value: verdict,
          options: [
            { value: "inspect", label: "Inspect Open Outage & Breach-Dispute Appeals" },
            { value: "accepted", label: "Accept Oldest Open Appeal (& Reverse Breach)" },
            { value: "rejected", label: "Reject Oldest Open Appeal" },
          ],
        },
        { key: "reason", label: "Verdict Reason", type: "text", value: "Verified feed logs during dispute window" },
      ];
      steps = [
        { id: "s1", title: "Read open outage claims & breach-dispute appeals", detail: "Check attached trade refs and breach rule evidence.", status: "ready" },
        { id: "s2", title: verdict === "inspect" ? "Surface appeal queue summary" : `Record ${verdict} appeal verdict`, detail: "Emit verdict & sync trader claim inbox.", status: "pending" },
      ];
      break;
    }

    case "prop_triage_support_crm_growth": {
      const focus = lower.includes("affiliate")
        ? "affiliates"
        : lower.includes("campaign") || lower.includes("marketing")
          ? "marketing"
          : lower.includes("crm") || lower.includes("pipeline")
            ? "crm"
            : "all";
      parameters = [
        {
          key: "focus",
          label: "Growth & Support Lens",
          type: "select",
          value: focus,
          options: [
            { value: "all", label: "Full Digest (Tickets, CRM, Marketing & Affiliates)" },
            { value: "support", label: "Urgent Support Tickets & SLA" },
            { value: "crm", label: "CRM Contacts & Pipeline Value" },
            { value: "marketing", label: "Marketing Campaigns & ROI" },
            { value: "affiliates", label: "Affiliate Partners & Commissions" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Query support SLA queue, CRM funnel & affiliate ledger", detail: "Aggregate urgent tickets, pipeline value, and ROI.", status: "ready" },
        { id: "s2", title: "Deliver actionable growth & support brief", detail: "Deep-link directly into Support Tickets or CRM.", status: "pending" },
      ];
      break;
    }

    case "prop_audit_accounting_security": {
      const enforceStrict = lower.includes("enforce") || lower.includes("enable 2fa") || lower.includes("strict");
      parameters = [
        { key: "enforceStrict2fa", label: "Enforce Strict 2FA Across All Operator Roles", type: "boolean", value: enforceStrict },
      ];
      steps = [
        { id: "s1", title: "Audit transaction ledger & recent firm audit trail", detail: "Inspect reconciled vs pending ledger postings and security events.", status: "ready" },
        { id: "s2", title: enforceStrict ? "Enforce mandatory 2FA for all operator roles" : "Summarize accounting & security posture", detail: "Write operator security compliance check.", status: "pending" },
      ];
      break;
    }

    case "prop_manage_team_roles": {
      const wantsCreateRole = /\b(create|new|add|define|configure)\b.*\b(role|sub-admin|sub admin|super-admin|super admin|rbac)\b/i.test(lower);
      const wantsInvite = /\b(invite|onboard|add)\b.*\b(staff|member|operator|manager|user)\b|@/i.test(lower);
      const wantsMatrix = /\b(matrix|compare|comparison|audit|least privilege|entitlement)\b/i.test(lower);
      const action = wantsCreateRole
        ? "create_role"
        : wantsInvite
          ? "invite_staff"
          : wantsMatrix
            ? "audit_matrix"
            : "view_roster";

      const detectedRoleType = /\bsuper[- ]?admin\b/i.test(lower)
        ? "super-admin"
        : /\brisk\b/i.test(lower)
          ? "risk-manager"
          : /\bfinance|payout|treasury\b/i.test(lower)
            ? "finance-manager"
            : /\bsupport|crm\b/i.test(lower)
              ? "support-lead"
              : /\bviewer|read[- ]?only|auditor\b/i.test(lower)
                ? "viewer"
                : /\boperator\b/i.test(lower)
                  ? "operator"
                  : "sub-admin";

      const detectedPreset =
        detectedRoleType === "super-admin"
          ? "full-rw"
          : detectedRoleType === "risk-manager"
            ? "risk-ops"
            : detectedRoleType === "finance-manager"
              ? "finance-ops"
              : detectedRoleType === "support-lead"
                ? "support-ops"
                : detectedRoleType === "viewer"
                  ? "read-only"
                  : "sub-admin";

      const emailMatch = prompt.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      const quotedMatch = prompt.match(/["“]([^"”]{2,50})["”]/);
      const defaultRoleName =
        quotedMatch?.[1] ??
        (detectedRoleType === "risk-manager"
          ? "Senior Risk Sub-Admin"
          : detectedRoleType === "finance-manager"
            ? "Treasury & Payouts Sub-Admin"
            : detectedRoleType === "support-lead"
              ? "Support Operations Lead"
              : detectedRoleType === "viewer"
                ? "Compliance Read-Only Auditor"
                : detectedRoleType === "super-admin"
                  ? "Regional Super Admin"
                  : "Operations Sub-Admin");

      requiresConfirmation = action === "create_role" || action === "invite_staff";
      parameters = [
        {
          key: "action",
          label: "Team & Access Workflow",
          type: "select",
          value: action,
          options: [
            { value: "view_roster", label: "Review Staff Roster & Roles" },
            { value: "create_role", label: "Create Custom Role with R/W Matrix" },
            { value: "invite_staff", label: "Invite Staff Operator (2FA)" },
            { value: "audit_matrix", label: "Audit Permission Matrix & Gaps" },
          ],
        },
        {
          key: "roleName",
          label: "Role Title (for Create Role)",
          type: "text",
          value: defaultRoleName,
        },
        {
          key: "roleType",
          label: "Role Classification",
          type: "select",
          value: detectedRoleType,
          options: [
            { value: "super-admin", label: "Super Admin" },
            { value: "sub-admin", label: "Sub-Admin" },
            { value: "risk-manager", label: "Risk Manager" },
            { value: "finance-manager", label: "Finance Manager" },
            { value: "support-lead", label: "Support Lead" },
            { value: "operator", label: "Desk Operator" },
            { value: "viewer", label: "Read-Only Auditor" },
            { value: "custom", label: "Custom Policy" },
          ],
        },
        {
          key: "preset",
          label: "Module Permission Preset",
          type: "select",
          value: detectedPreset,
          options: [
            { value: "sub-admin", label: "Delegated Sub-Admin (12R / 11W)" },
            { value: "full-rw", label: "Full Super-Admin (12R / 12W)" },
            { value: "risk-ops", label: "Risk Operations (6R / 2W)" },
            { value: "finance-ops", label: "Finance & Payouts (5R / 2W)" },
            { value: "support-ops", label: "Support & CRM (6R / 1W)" },
            { value: "read-only", label: "Read-Only Audit (12R / 0W)" },
          ],
        },
        {
          key: "staffName",
          label: "Staff Name (for Invite)",
          type: "text",
          value: "Jordan Blake",
        },
        {
          key: "staffEmail",
          label: "Corporate Email (for Invite)",
          type: "text",
          value: emailMatch?.[0] ?? "jordan.blake@alphacapital.io",
        },
      ];
      steps = [
        {
          id: "s1",
          title: "Load firm staff roster, roles, and module entitlements",
          detail: "Check existing RBAC policies, platform-synced templates, and active tenant modules.",
          status: "ready",
        },
        {
          id: "s2",
          title:
            action === "create_role"
              ? `Provision "${defaultRoleName}" with ${detectedPreset} R/W scope`
              : action === "invite_staff"
                ? "Dispatch 2FA-enforced staff invitation & record audit trail"
                : action === "audit_matrix"
                  ? "Audit least-privilege matrix & tenant module entitlement gaps"
                  : "Summarize active operators and defined RBAC roles",
          detail: "Persist updates to Team & Role Access store and log to firm audit trail.",
          status: "pending",
        },
      ];
      break;
    }

    // ── Trader Portal ──
    case "trader_market_analysis": {
      const tfMatch = lower.match(/\b(5m|15m|1h|4h|1d)\b/i);
      const timeframe = (tfMatch?.[1] ?? context?.selectedTimeframe ?? "15m").toUpperCase();
      const riskPct = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*%/i], 1, 0.25, 3);
      parameters = [
        {
          key: "symbol",
          label: "Market Instrument",
          type: "select",
          value: symbol,
          options: [
            { value: "XAUUSD", label: "XAUUSD (Gold)" },
            { value: "EURUSD", label: "EURUSD" },
            { value: "GBPUSD", label: "GBPUSD" },
            { value: "USDJPY", label: "USDJPY" },
            { value: "NAS100", label: "NAS100" },
            { value: "BTCUSD", label: "BTCUSD" },
          ],
        },
        {
          key: "timeframe",
          label: "Chart Timeframe",
          type: "select",
          value: timeframe,
          options: [
            { value: "5M", label: "5m Scalping" },
            { value: "15M", label: "15m Intraday" },
            { value: "1H", label: "1H Swing" },
            { value: "4H", label: "4H Structure" },
          ],
        },
        {
          key: "riskPct",
          label: "Reference Risk Budget",
          type: "number",
          value: riskPct,
          unit: "%",
          min: 0.25,
          max: 3,
          step: 0.25,
          presets: [
            { label: "0.5%", value: 0.5 },
            { label: "1%", value: 1 },
            { label: "1.5%", value: 1.5 },
            { label: "2%", value: 2 },
          ],
        },
      ];
      steps = [
        { id: "s1", title: `Read live ${symbol} broker quote & spread`, detail: "Check Bid/Ask spread, session state, and volatility.", status: "ready" },
        { id: "s2", title: "Cross-check news windows & drawdown buffer", detail: "Verify high-impact blackout rules and calculate 1R/2R sizing.", status: "pending" },
      ];
      break;
    }

    case "trader_economic_calendar_brief": {
      const currencyScope = lower.includes("cad")
        ? "CAD"
        : lower.includes("eur")
          ? "EUR"
          : lower.includes("gbp")
            ? "GBP"
            : lower.includes("usd")
              ? "USD"
              : "ALL";
      parameters = [
        {
          key: "currency",
          label: "Currency Filter",
          type: "select",
          value: currencyScope,
          options: [
            { value: "ALL", label: "All Currencies" },
            { value: "USD", label: "USD Releases" },
            { value: "CAD", label: "CAD Releases" },
            { value: "EUR", label: "EUR Releases" },
            { value: "GBP", label: "GBP Releases" },
          ],
        },
        { key: "highImpactOnly", label: "High-Impact Blackout Events Only", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Scan Economic Calendar release schedule", detail: `Filter ${currencyScope} events and blackout proximity.`, status: "ready" },
        { id: "s2", title: "Evaluate active account rule impact", detail: "Identify symbols to pause or reduce risk ahead of release.", status: "pending" },
      ];
      break;
    }

    case "trader_calculate_lot_size": {
      const riskPct = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*%/i, /risk\s*(\d+(?:\.\d+)?)/i], 1, 0.1, 5);
      const slPips = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*(?:pip|pips|pt|pts|stop|sl)/i], 35, 2, 500);
      parameters = [
        {
          key: "symbol",
          label: "Instrument",
          type: "select",
          value: symbol,
          options: [
            { value: "XAUUSD", label: "XAUUSD (Gold)" },
            { value: "EURUSD", label: "EURUSD" },
            { value: "GBPUSD", label: "GBPUSD" },
            { value: "USDJPY", label: "USDJPY" },
            { value: "NAS100", label: "NAS100" },
            { value: "BTCUSD", label: "BTCUSD" },
          ],
        },
        {
          key: "riskPct",
          label: "Account Risk %",
          type: "number",
          value: riskPct,
          unit: "%",
          min: 0.1,
          max: 5,
          step: 0.25,
          presets: [
            { label: "0.5%", value: 0.5 },
            { label: "1%", value: 1 },
            { label: "1.5%", value: 1.5 },
            { label: "2%", value: 2 },
          ],
          hint: "Percent of current balance risked if stop-loss hits.",
        },
        {
          key: "stopLossPips",
          label: "Stop Loss Distance",
          type: "number",
          value: slPips,
          unit: "pips",
          min: 2,
          max: 500,
          step: 5,
          presets: [
            { label: "20 pips", value: 20 },
            { label: "35 pips", value: 35 },
            { label: "50 pips", value: 50 },
            { label: "80 pips", value: 80 },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read active account equity & daily loss limit", detail: `Check headroom on ${context?.activeAccountId ?? "active account"}.`, status: "ready" },
        { id: "s2", title: "Compute exact lot size & R:R targets", detail: `Solve ${riskPct}% risk across ${slPips} pips on ${symbol}.`, status: "pending" },
      ];
      break;
    }

    case "trader_create_battle_duel": {
      const stake = extractNumber(prompt, [/\$(\d+(?:,\d+)*)/i, /(\d+)\s*usd/i], 100, 10, 1000);
      const mode = extractBattleCompatibility(prompt);
      const duration = extractDuration(prompt);
      parameters = [
        {
          key: "compatibilityMode",
          label: "Duel Compatibility",
          type: "select",
          value: mode,
          options: [
            { value: "same_challenge", label: "Same-Challenge Mirror" },
            { value: "cross_challenge", label: "Cross-Challenge Open" },
          ],
          hint: "Cross-Challenge scores competitors fairly by % return regardless of account size.",
        },
        {
          key: "stakeUsd",
          label: "Entry Stake",
          type: "number",
          value: stake,
          unit: "USD",
          min: 10,
          max: 500,
          step: 25,
          presets: [
            { label: "$25", value: 25 },
            { label: "$50", value: 50 },
            { label: "$100", value: 100 },
            { label: "$250", value: 250 },
          ],
        },
        {
          key: "durationId",
          label: "Battle Window",
          type: "select",
          value: duration,
          options: [
            { value: "1h", label: "1h Sprint" },
            { value: "24h", label: "24h Intraday" },
            { value: "72h", label: "72h Swing" },
            { value: "7d", label: "7d Championship" },
          ],
        },
        {
          key: "opponentId",
          label: "Target Challenger (or Open Lobby)",
          type: "select",
          value: "open",
          options: [
            { value: "open", label: "Open Lobby (Any Matching Challenger)" },
            { value: "challenger-elena", label: "Elena V. (Cross-Challenge 100K 2-Step)" },
            { value: "challenger-kenji", label: "Kenji T. (Same-Challenge 200K Funded)" },
            { value: "challenger-amara", label: "Amara K. (Cross-Challenge 50K Instant)" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Validate challenge eligibility & firm policy", detail: "Verify account status and compatibility mode rules.", status: "ready" },
        { id: "s2", title: "Publish Battle Arena duel & escrow stake", detail: `Reserve $${stake} stake and publish duel to Arena Lobby.`, status: "pending" },
      ];
      break;
    }

    case "trader_request_payout": {
      const amount = extractNumber(prompt, [/\$(\d+(?:,\d+)*)/i, /(\d+(?:,\d+)*)\s*(?:usd|payout|withdraw)/i], 1500, 50, 50000);
      confirmationPrompt = `Confirm submitting a $${amount.toLocaleString()} withdrawal request from your funded account (requires KYC verified & flat open positions).`;
      parameters = [
        {
          key: "amountUsd",
          label: "Gross Withdrawal Amount",
          type: "number",
          value: amount,
          unit: "USD",
          min: 50,
          max: 50000,
          step: 100,
          presets: [
            { label: "$500", value: 500 },
            { label: "$1,500", value: 1500 },
            { label: "$3,000", value: 3000 },
            { label: "$5,000", value: 5000 },
          ],
          hint: "Requires verified KYC and 0 open trades on your funded account.",
        },
        { key: "autoSwitchFunded", label: "Use Primary Funded Account Automatically", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Check funded account, KYC & open positions", detail: "Confirm all payout prerequisites pass before filing.", status: "ready" },
        { id: "s2", title: "Submit withdrawal request", detail: `Request $${amount.toLocaleString()} gross payout to default verified rail.`, status: "pending" },
      ];
      break;
    }

    case "trader_diagnose_drawdown": {
      parameters = [
        { key: "includePromotion", label: "Evaluate Phase Promotion / Scaling Eligibility", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Compute daily & trailing drawdown headroom", detail: "Compare live equity against breach floors.", status: "ready" },
        { id: "s2", title: "Check profit target & min trading days", detail: "Return exact remaining dollars & scaling status.", status: "pending" },
      ];
      break;
    }

    case "trader_stage_terminal_order": {
      const side = lower.includes("sell") || lower.includes("short") ? "SELL" : "BUY";
      const lots = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*(?:lot|lots)/i], 0.5, 0.01, 20);
      const slPips = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*(?:pip|pips|sl)/i], 30, 5, 300);
      const executeNow = lower.includes("execute now") || lower.includes("place now");
      confirmationPrompt = `Confirm placing a simulated ${side} ${lots} lots order on ${symbol} with ${slPips} pip SL on your active account.`;
      parameters = [
        {
          key: "symbol",
          label: "Instrument",
          type: "select",
          value: symbol,
          options: [
            { value: "XAUUSD", label: "XAUUSD" },
            { value: "EURUSD", label: "EURUSD" },
            { value: "GBPUSD", label: "GBPUSD" },
            { value: "USDJPY", label: "USDJPY" },
            { value: "NAS100", label: "NAS100" },
          ],
        },
        {
          key: "side",
          label: "Direction",
          type: "select",
          value: side,
          options: [
            { value: "BUY", label: "BUY (Long)" },
            { value: "SELL", label: "SELL (Short)" },
          ],
        },
        {
          key: "lots",
          label: "Lot Size",
          type: "number",
          value: lots,
          unit: "lots",
          min: 0.01,
          max: 20,
          step: 0.05,
          presets: [
            { label: "0.25", value: 0.25 },
            { label: "0.50", value: 0.5 },
            { label: "1.0", value: 1 },
            { label: "2.0", value: 2 },
          ],
        },
        {
          key: "stopLossPips",
          label: "Stop Loss Distance",
          type: "number",
          value: slPips,
          unit: "pips",
          min: 5,
          max: 300,
          step: 5,
          presets: [
            { label: "20 pips", value: 20 },
            { label: "30 pips", value: 30 },
            { label: "50 pips", value: 50 },
          ],
        },
        { key: "placeOrder", label: "Execute Simulated Order Immediately", type: "boolean", value: executeNow, hint: "Leave off to stage safely in Web Terminal without placing immediately." },
      ];
      steps = [
        { id: "s1", title: "Check active high-impact news blackout", detail: "Verify trading window before staging ticket.", status: "ready" },
        { id: "s2", title: executeNow ? "Place simulated market order" : "Stage ticket & open Web Terminal", detail: `${side} ${lots} ${symbol} (${slPips} pip SL).`, status: "pending" },
      ];
      break;
    }

    case "trader_switch_account": {
      const targetPreference = lower.includes("funded") || lower.includes("200")
        ? "funded"
        : lower.includes("phase 1") || lower.includes("50")
        ? "phase_1"
        : "phase_2";
      parameters = [
        {
          key: "accountPreference",
          label: "Target Account Filter",
          type: "select",
          value: targetPreference,
          options: [
            { value: "funded", label: "Funded Account (Highest Balance)" },
            { value: "phase_2", label: "Phase 2 Evaluation" },
            { value: "phase_1", label: "Phase 1 Evaluation" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Locate matching trading account", detail: `Find active ${targetPreference.replace("_", " ")} account in portfolio.`, status: "ready" },
        { id: "s2", title: "Switch portal workspace context", detail: "Update active account selector across all views.", status: "pending" },
      ];
      break;
    }

    case "trader_log_journal": {
      const emotion = lower.includes("fomo")
        ? "FOMO"
        : lower.includes("hesitant")
        ? "Hesitant"
        : lower.includes("overconfident")
        ? "Overconfident"
        : lower.includes("frustrated")
        ? "Frustrated"
        : "Calm & Disciplined";
      parameters = [
        {
          key: "symbol",
          label: "Instrument",
          type: "select",
          value: symbol,
          options: [
            { value: "XAUUSD", label: "XAUUSD" },
            { value: "EURUSD", label: "EURUSD" },
            { value: "GBPUSD", label: "GBPUSD" },
            { value: "NAS100", label: "NAS100" },
          ],
        },
        { key: "setup", label: "Setup Tag", type: "text", value: lower.includes("breakout") ? "London Breakout" : "Structured Pullback" },
        {
          key: "emotion",
          label: "Discipline State",
          type: "select",
          value: emotion,
          options: [
            { value: "Calm & Disciplined", label: "Calm & Disciplined" },
            { value: "FOMO", label: "FOMO" },
            { value: "Hesitant", label: "Hesitant" },
            { value: "Overconfident", label: "Overconfident" },
            { value: "Frustrated", label: "Frustrated" },
          ],
        },
        { key: "lesson", label: "Key Lesson / Note", type: "text", value: prompt.length > 15 ? prompt : "Waited for candle confirmation and respected max daily risk." },
      ];
      steps = [
        { id: "s1", title: "Attach active account context", detail: "Link journal log to active account metrics.", status: "ready" },
        { id: "s2", title: "Save structured journal entry", detail: "Persist in Trading Journal store.", status: "pending" },
      ];
      break;
    }

    case "trader_create_support_ticket": {
      const category = lower.includes("payout") || lower.includes("withdraw")
        ? "Payouts"
        : lower.includes("kyc") || lower.includes("billing")
        ? "KYC & Billing"
        : lower.includes("mt5") || lower.includes("bridge")
        ? "Platform / Bridge"
        : "Trading Rules";
      const priority = lower.includes("urgent") ? "urgent" : lower.includes("high") ? "high" : "normal";
      parameters = [
        { key: "subject", label: "Ticket Subject", type: "text", value: `${category} inquiry via Copilot` },
        {
          key: "category",
          label: "Department",
          type: "select",
          value: category,
          options: [
            { value: "Payouts", label: "Payouts" },
            { value: "Trading Rules", label: "Trading Rules" },
            { value: "Platform / Bridge", label: "Platform / Bridge" },
            { value: "KYC & Billing", label: "KYC & Billing" },
          ],
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          value: priority,
          options: [
            { value: "normal", label: "Normal" },
            { value: "high", label: "High" },
            { value: "urgent", label: "Urgent" },
          ],
        },
        { key: "body", label: "Message", type: "text", value: prompt.length > 14 ? prompt : "Please review status on my active account." },
      ];
      steps = [
        { id: "s1", title: "Attach active account ID & KYC context", detail: "Include diagnostic metadata cleanly.", status: "ready" },
        { id: "s2", title: "Submit ticket to Support Desk", detail: "Create open ticket thread in Support Desk.", status: "pending" },
      ];
      break;
    }

    case "trader_manage_open_positions": {
      const action = lower.includes("flatten") || lower.includes("close all")
        ? "close_all"
        : lower.includes("breakeven") || lower.includes("break even")
          ? "breakeven"
          : "preview";
      confirmationPrompt =
        action === "close_all"
          ? "Confirm closing ALL open live positions on your active account and realizing their current floating P&L."
          : action === "breakeven"
            ? "Confirm moving stop-losses to entry price (breakeven) on all open positions currently in profit."
            : "Confirm running an execution state update check on your active open positions.";
      parameters = [
        {
          key: "action",
          label: "Position Action",
          type: "select",
          value: action,
          options: [
            { value: "preview", label: "Audit Open Positions & Pending Orders Only" },
            { value: "breakeven", label: "Move Profitable Stops to Breakeven" },
            { value: "close_all", label: "Flatten All Open Positions on Active Account" },
          ],
        },
        { key: "includeAllAccounts", label: "Include Fleet-Wide Floating Summary", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Inspect open positions & working limit orders", detail: "Check floating P&L, SL protection, and account margin load.", status: "ready" },
        {
          id: "s2",
          title: action === "close_all" ? "Flatten all active positions" : action === "breakeven" ? "Shift profitable stops to breakeven" : "Summarize risk exposure",
          detail: "Update live trader positions state cleanly.",
          status: "pending",
        },
      ];
      break;
    }

    case "trader_performance_digest": {
      const scope = lower.includes("all accounts") ? "all" : "active";
      parameters = [
        {
          key: "accountScope",
          label: "Trade Sample Scope",
          type: "select",
          value: scope,
          options: [
            { value: "active", label: "Active Account Trades" },
            { value: "all", label: "All Portfolio Closed Trades" },
          ],
        },
        { key: "maxConsistencyPct", label: "Consistency Cap", type: "number", value: 45, unit: "%", min: 20, max: 60, step: 5 },
      ];
      steps = [
        { id: "s1", title: "Aggregate closed trade profit factor & expectancy", detail: "Compute win rate, long/short edge, and top symbol.", status: "ready" },
        { id: "s2", title: "Evaluate consistency score & setup patterns", detail: "Identify best session and setup tag edge.", status: "pending" },
      ];
      break;
    }

    case "trader_simulate_pass_odds": {
      const winRatePct = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*%\s*win/i, /win(?:\s*rate)?\s*(\d+(?:\.\d+)?)/i], 55, 25, 85);
      const rewardToRisk = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*r\b/i, /1\s*:\s*(\d+(?:\.\d+)?)/i], 2, 0.5, 5);
      const riskPerTradePct = extractNumber(prompt, [/(\d+(?:\.\d+)?)\s*%\s*risk/i, /risk\s*(\d+(?:\.\d+)?)/i], 0.75, 0.25, 3);
      parameters = [
        {
          key: "winRatePct",
          label: "Win Rate",
          type: "number",
          value: winRatePct,
          unit: "%",
          min: 25,
          max: 85,
          step: 5,
          presets: [
            { label: "45%", value: 45 },
            { label: "50%", value: 50 },
            { label: "55%", value: 55 },
            { label: "60%", value: 60 },
          ],
        },
        {
          key: "rewardToRisk",
          label: "Average Reward-to-Risk",
          type: "number",
          value: rewardToRisk,
          unit: "R",
          min: 0.5,
          max: 5,
          step: 0.5,
          presets: [
            { label: "1.5R", value: 1.5 },
            { label: "2.0R", value: 2 },
            { label: "2.5R", value: 2.5 },
            { label: "3.0R", value: 3 },
          ],
        },
        {
          key: "riskPerTradePct",
          label: "Risk Per Trade",
          type: "number",
          value: riskPerTradePct,
          unit: "%",
          min: 0.25,
          max: 3,
          step: 0.25,
          presets: [
            { label: "0.5%", value: 0.5 },
            { label: "0.75%", value: 0.75 },
            { label: "1.0%", value: 1 },
            { label: "1.5%", value: 1.5 },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Load active account profit target & drawdown caps", detail: "Pull challenge rules into Monte Carlo trajectory.", status: "ready" },
        { id: "s2", title: "Compute pass odds & losing-streak cushion", detail: `Simulate ${winRatePct}% win rate at ${rewardToRisk}R and ${riskPerTradePct}% risk.`, status: "pending" },
      ];
      break;
    }

    case "trader_check_scaling_promotion": {
      const action = lower.includes("claim scaling") || lower.includes("upgrade capital")
        ? "claim_scaling"
        : lower.includes("promote")
          ? "promote_phase"
          : "check";
      parameters = [
        {
          key: "action",
          label: "Progression Action",
          type: "select",
          value: action,
          options: [
            { value: "check", label: "Check Scaling & Phase Readiness Only" },
            { value: "claim_scaling", label: "Claim Unlocked Funded Scaling Upgrade" },
            { value: "promote_phase", label: "Promote Eligible Evaluation Account" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Resolve funded scaling tier & phase targets", detail: "Measure cumulative return, payouts count, and trading days.", status: "ready" },
        { id: "s2", title: "Evaluate upgrade action & certificate readiness", detail: "Report exact capital multiplier or phase requirements.", status: "pending" },
      ];
      break;
    }

    case "trader_trading_plan_rules": {
      const mode = lower.includes("add rule") || lower.includes("add guardrail") ? "add_rule" : "audit";
      const ruleCategory = lower.includes("news") || lower.includes("session")
        ? "Session & News"
        : lower.includes("entry")
          ? "Entry Criteria"
          : lower.includes("psych")
            ? "Psychology"
            : "Risk Guardrail";
      parameters = [
        {
          key: "mode",
          label: "Checklist Action",
          type: "select",
          value: mode,
          options: [
            { value: "audit", label: "Audit Plan Adherence & Firm Rules" },
            { value: "add_rule", label: "Add New Guardrail to Trading Plan" },
          ],
        },
        {
          key: "ruleCategory",
          label: "Rule Category",
          type: "select",
          value: ruleCategory,
          options: [
            { value: "Risk Guardrail", label: "Risk Guardrail" },
            { value: "Session & News", label: "Session & News" },
            { value: "Entry Criteria", label: "Entry Criteria" },
            { value: "Psychology", label: "Psychology" },
          ],
        },
        {
          key: "ruleText",
          label: "New Rule Description (if adding)",
          type: "text",
          value: "Never widen initial stop-loss after entry candle closes.",
        },
      ];
      steps = [
        { id: "s1", title: "Inspect active prop rules & plan adherence", detail: "Summarize firm daily/max loss rules and checklist adherence %.", status: "ready" },
        { id: "s2", title: mode === "add_rule" ? "Append rule to Trading Plan" : "Return adherence breakdown", detail: "Keep personal rules aligned with firm compliance.", status: "pending" },
      ];
      break;
    }

    case "trader_competitions_leaderboard": {
      const compId = lower.includes("gold") || lower.includes("sprint") ? "cmp-gold-sprint" : "cmp-dec-2026";
      const action = lower.includes("join") || lower.includes("register") ? "join" : "status";
      parameters = [
        {
          key: "compId",
          label: "Monthly Bracket",
          type: "select",
          value: compId,
          options: [
            { value: "cmp-dec-2026", label: "December Institutional Open ($25K Prize)" },
            { value: "cmp-gold-sprint", label: "London–NY Gold & Indices Sprint ($15K Prize)" },
            { value: "cmp-jan-2027", label: "New Year Macro Cup ($35K Prize)" },
          ],
        },
        {
          key: "action",
          label: "Tournament Action",
          type: "select",
          value: action,
          options: [
            { value: "status", label: "Inspect Rank & Prize Cutoff Gap" },
            { value: "join", label: "Register & Provision Competition Account" },
          ],
        },
      ];
      steps = [
        { id: "s1", title: "Read tournament standings & prize spots", detail: "Compute top percentile and return % gap to paid zone.", status: "ready" },
        { id: "s2", title: action === "join" ? "Provision competition demo account" : "Return live rank telemetry", detail: "Sync competition bracket state.", status: "pending" },
      ];
      break;
    }

    case "trader_marketplace_challenge": {
      const challengeId = lower.includes("200k")
        ? "eval-2step-200k"
        : lower.includes("1-step") || lower.includes("express")
          ? "eval-1step-100k"
          : lower.includes("instant")
            ? "instant-25k"
            : lower.includes("50k")
              ? "eval-2step-50k"
              : lower.includes("25k")
                ? "eval-2step-25k"
                : "eval-2step-100k";
      const platform = lower.includes("ctrader")
        ? "cTrader"
        : lower.includes("tradelocker")
          ? "TradeLocker"
          : "MetaTrader 5";
      const purchaseNow = lower.includes("buy now") || lower.includes("purchase now");
      confirmationPrompt =
        "Review challenge selection before provisioning. Leave 'Complete Instant Demo Checkout' off to inspect plan specs without buying.";
      parameters = [
        {
          key: "challengeId",
          label: "Challenge Program",
          type: "select",
          value: challengeId,
          options: [
            { value: "eval-2step-25k", label: "$25K 2-Step Classic ($199)" },
            { value: "eval-2step-50k", label: "$50K 2-Step Standard ($319)" },
            { value: "eval-2step-100k", label: "$100K 2-Step Pro ($529)" },
            { value: "eval-1step-100k", label: "$100K 1-Step Express ($599)" },
            { value: "eval-2step-200k", label: "$200K Prime Institutional ($979)" },
            { value: "instant-25k", label: "$25K Instant Funded ($790)" },
          ],
        },
        {
          key: "platform",
          label: "Trading Platform",
          type: "select",
          value: platform,
          options: [
            { value: "MetaTrader 5", label: "MetaTrader 5" },
            { value: "cTrader", label: "cTrader" },
            { value: "TradeLocker", label: "TradeLocker" },
          ],
        },
        {
          key: "purchaseNow",
          label: "Complete Instant Demo Checkout",
          type: "boolean",
          value: purchaseNow,
          hint: "Turn on to provision a new account immediately; leave off to inspect pricing & rules.",
        },
      ];
      steps = [
        { id: "s1", title: "Inspect challenge rules & split terms", detail: `Compare fee, drawdown type, and profit split for ${challengeId}.`, status: "ready" },
        { id: "s2", title: purchaseNow ? "Provision new trading account" : "Open Marketplace checkout preview", detail: `Target bridge: ${platform}.`, status: "pending" },
      ];
      break;
    }

    case "trader_payout_eligibility_docs": {
      parameters = [
        { key: "includeTaxAndCerts", label: "Include Certificates, Statements & YTD Tax Summary", type: "boolean", value: true },
      ];
      steps = [
        { id: "s1", title: "Check KYC, flat positions, min days & payout rail", detail: "Audit every payout gate on your active account.", status: "ready" },
        { id: "s2", title: "Inventory certificates, statements & tax files", detail: "Verify signed agreements and 1099-ready YTD records.", status: "pending" },
      ];
      break;
    }

    case "trader_referral_rewards": {
      const claimNow = lower.includes("claim");
      parameters = [
        {
          key: "claimNow",
          label: "Claim Available Commission Now",
          type: "boolean",
          value: claimNow,
          hint: "Transfers available affiliate balance to your default withdrawal method.",
        },
      ];
      steps = [
        { id: "s1", title: "Resolve partner tier & commission rate", detail: "Compute progress toward next affiliate milestone.", status: "ready" },
        { id: "s2", title: claimNow ? "Submit affiliate commission payout" : "Report claimable earnings", detail: "Sync referral ledger & payout history.", status: "pending" },
      ];
      break;
    }

    case "trader_account_security_kyc": {
      const action = lower.includes("mark read") || lower.includes("clear alerts")
        ? "mark_notifications_read"
        : lower.includes("token") || lower.includes("api key")
          ? "create_read_token"
          : "audit";
      parameters = [
        {
          key: "action",
          label: "Security & Alerts Action",
          type: "select",
          value: action,
          options: [
            { value: "audit", label: "Audit KYC, 2FA, Sessions & Unread Alerts" },
            { value: "mark_notifications_read", label: "Mark All Notifications Read" },
            { value: "create_read_token", label: "Create Read-Only API Sync Token" },
          ],
        },
        { key: "tokenName", label: "API Token Label (if creating)", type: "text", value: "Copilot Read-Only Analytics Key" },
      ];
      steps = [
        { id: "s1", title: "Inspect KYC state, active sessions & alerts", detail: "Verify identity status, 2FA protection, and active keys.", status: "ready" },
        { id: "s2", title: "Apply selected notification or token update", detail: "Keep device & notification hygiene clean.", status: "pending" },
      ];
      break;
    }
  }

  const sourcesChecked = deriveSourcesChecked(story, context);
  const followUpPrompts = deriveFollowUps(story);

  const redactedPrompt = redactSecretsInPrompt(prompt);

  return {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: story.role,
    mode: context?.mode,
    rawPrompt: redactedPrompt,
    matched: true,
    confidence,
    intentId: story.intentId,
    title: story.title,
    summary: story.summary,
    category: story.category,
    slashCommand: story.slashCommand,
    impact: story.impact,
    requiresConfirmation,
    confirmationPrompt,
    destinationLabel: story.destinationLabel,
    destinationTarget: story.destinationTarget,
    parameters,
    steps,
    suggestions: [],
    sourcesChecked,
    followUpPrompts,
  };
}

function deriveSourcesChecked(
  story: CopilotUserStory,
  context?: CopilotPlanningContext,
): string[] {
  if (story.role === "trader") {
    const acct = context?.activeAccountId ?? "Active Account";
    const sym = context?.defaultSymbol ?? "XAUUSD";
    return [
      `Account ${acct} Equity & Floors`,
      `${sym} Broker Quote Feed`,
      "Prop Firm Risk & Arena Policy",
    ];
  }
  if (story.role === "prop_admin") {
    const firm = context?.tenantName ?? "Prop Firm Tenant";
    if (story.intentId === "prop_review_payout_fraud_queue" || story.intentId === "prop_triage_collusion_clusters") {
      return [
        `${firm} Payout Fraud Queue`,
        "Collusion IP & Mirrored-Fills Graph",
        "Tenant Lifecycle Event Stream",
      ];
    }
    if (story.intentId === "prop_manage_pre_trade_guardrails" || story.intentId === "prop_audit_drawdown_risk_rules" || story.intentId === "prop_resolve_trader_appeals") {
      return [
        `${firm} Risk Rule & Drawdown Engine`,
        "Pre-Trade Blackout & Symbol Matrix",
        "Appeals & Breach Reversal Ledger",
      ];
    }
    if (story.intentId === "prop_monitor_firm_exposure" || story.intentId === "prop_firm_economics_digest") {
      return [
        `${firm} Operational Ledger`,
        "Live Net/Gross Symbol Exposure Book",
        "Platform Battle Arena Ceilings",
      ];
    }
    return [
      `${firm} Operational Ledger`,
      "Tenant Breach, AML & KYC Register",
      "Challenge, Scaling & Competition Stores",
    ];
  }
  if (
    story.intentId === "platform_triage_incidents" ||
    story.intentId === "platform_manage_jobs" ||
    story.intentId === "platform_backups_dr"
  ) {
    return [
      "Incident Control Center & Provider Correlation",
      "Background Job Scheduler & Worker Locks",
      "WAL Backups & Disaster Recovery Telemetry",
    ];
  }
  if (
    story.intentId === "platform_fleet_risk_exposure" ||
    story.intentId === "platform_manage_risk_engine" ||
    story.intentId === "platform_security_sessions_impersonation"
  ) {
    return [
      "Fleet Funded Capital & Breach Register",
      "Global Risk Engine Rules & Thresholds",
      "Operator Console Sessions & View-As Audit",
    ];
  }
  if (
    story.intentId === "platform_intervene_payout" ||
    story.intentId === "platform_billing_dunning" ||
    story.intentId === "platform_payout_exception_audit"
  ) {
    return [
      "Cross-Tenant Payout Ledger & Currency Liability",
      "Platform Billing Invoices & Dunning Queue",
      "Immutable Maker-Checker Audit Log",
    ];
  }
  return [
    "Fleet Tenant Directory & Contracts",
    "Module Kill-Switch & Feature Flag Registry",
    "Platform Maker-Checker Audit Log",
  ];
}

function deriveFollowUps(
  story: CopilotUserStory,
): Array<{ label: string; prompt: string }> {
  if (story.role === "trader") {
    if (story.intentId === "trader_market_analysis" || story.intentId === "trader_calculate_lot_size") {
      return [
        { label: "Check drawdown safety", prompt: "Check my remaining daily drawdown headroom and promotion progress" },
        { label: "Check high-impact news", prompt: "Check high-impact USD & CAD economic news windows impacting my account" },
        { label: "Stage XAUUSD BUY order", prompt: "Stage BUY 0.5 lots XAUUSD with 30 pip SL in Web Terminal" },
      ];
    }
    if (story.intentId === "trader_diagnose_drawdown" || story.intentId === "trader_check_scaling_promotion") {
      return [
        { label: "Audit open positions", prompt: "Review my open positions and move profitable trades to breakeven" },
        { label: "Check payout eligibility", prompt: "Check my payout eligibility checklist, certificates and tax statement" },
        { label: "Simulate pass odds", prompt: "Simulate challenge pass odds at 55% win rate, 2R target and 0.75% risk" },
      ];
    }
    if (story.intentId === "trader_performance_digest" || story.intentId === "trader_trading_plan_rules") {
      return [
        { label: "Log journal lesson", prompt: "Log a calm XAUUSD London Breakout note in my trading journal" },
        { label: "Simulate pass odds", prompt: "Simulate challenge pass odds at 55% win rate, 2R target and 0.75% risk" },
      ];
    }
    if (story.intentId === "trader_payout_eligibility_docs") {
      return [
        { label: "Flatten open positions", prompt: "Review my open positions and move profitable trades to breakeven" },
        { label: "Request $1,500 payout", prompt: "Request $1,500 payout on my funded account via default method" },
      ];
    }
    return [
      { label: "Audit account risk", prompt: "Check my remaining daily drawdown headroom and promotion progress" },
      { label: "Performance & edge", prompt: "Summarize my performance analytics, consistency rule score and best setup" },
    ];
  }
  if (story.role === "prop_admin") {
    if (story.intentId === "prop_triage_pending_payouts" || story.intentId === "prop_manage_profit_split_holds") {
      return [
        { label: "Approve oldest payout", prompt: "Approve oldest pending payout with verified transaction reference" },
        { label: "Review payout fraud queue", prompt: "Review payout fraud queue for structuring and rapid-cycle abuse flags" },
        { label: "Check first-payout holds", prompt: "Check first-payout holds and release eligible split hold on ACC-10008" },
      ];
    }
    if (story.intentId === "prop_scan_breaches_risk" || story.intentId === "prop_audit_drawdown_risk_rules") {
      return [
        { label: "Triage open appeals", prompt: "Review open outage claims and breach-dispute appeals in queue" },
        { label: "Inspect collusion clusters", prompt: "Inspect IP-overlap and mirrored-fills collusion clusters in risk desk" },
        { label: "Audit pre-trade rules", prompt: "Audit pre-trade news blackout windows, symbol deny-lists and leverage caps" },
      ];
    }
    if (story.intentId === "prop_review_payout_fraud_queue" || story.intentId === "prop_triage_collusion_clusters") {
      return [
        { label: "Check pending payouts", prompt: "Show pending trader payouts over $2,000 and open payout review queue" },
        { label: "Run AML rescreening", prompt: "Run portfolio AML rescreening sweep and check expiring KYC document alerts" },
      ];
    }
    if (story.intentId === "prop_launch_sponsored_duel" || story.intentId === "prop_update_arena_mode" || story.intentId === "prop_operate_competitions") {
      return [
        { label: "Check firm economics", prompt: "Show firm revenue margin and funded account exposure digest" },
        { label: "Check live exposure", prompt: "Inspect live gross vs net notional exposure, hedged pairs and symbol concentration" },
        { label: "Launch promo coupon", prompt: "Create 20% promo coupon LAUNCH20 and audit free-retry commercial policy" },
      ];
    }
    return [
      { label: "Scan open breaches", prompt: "Scan open daily drawdown breaches and inspect risk rules" },
      { label: "Check exposure & margin", prompt: "Inspect live gross vs net notional exposure, hedged pairs and symbol concentration" },
      { label: "Triage support & CRM", prompt: "Triage urgent support tickets, CRM pipeline deals, campaigns and affiliate ROI" },
    ];
  }
  if (story.intentId === "platform_triage_incidents" || story.intentId === "platform_manage_jobs" || story.intentId === "platform_backups_dr") {
    return [
      { label: "Inspect broker & provider pool", prompt: "Inspect broker server clusters, provider pool quarantines and Marketplace app review" },
      { label: "Check pending ops tasks", prompt: "Create high priority ops task to audit payout exceptions before settlement" },
    ];
  }
  if (story.intentId === "platform_fleet_risk_exposure" || story.intentId === "platform_manage_risk_engine") {
    return [
      { label: "Audit payout liability", prompt: "Inspect per-currency pending payout liability and approve or retry payout queue" },
      { label: "Manage kill switch", prompt: "Engage fleet kill switch for Battle Arena due to feed latency" },
    ];
  }
  if (story.intentId === "platform_intervene_payout" || story.intentId === "platform_billing_dunning") {
    return [
      { label: "Check Maker-Checker queue", prompt: "Approve or reject eligible pending two-operator Maker-Checker request" },
      { label: "Inspect tenant health", prompt: "Check tenant health and active modules for Alpha Capital" },
    ];
  }
  if (story.intentId === "platform_configure_arena_tenant" || story.intentId === "platform_checkout_rail_approval") {
    return [
      { label: "Check tenant health", prompt: "Check tenant health and active modules for Alpha Capital" },
      { label: "Maker-checker digest", prompt: "Summarize pending approvals and open auditor evidence pack" },
    ];
  }
  return [
    { label: "Check tenant health", prompt: "Check tenant health and active modules for Alpha Capital" },
    { label: "Triage open incidents", prompt: "Triage open incidents and acknowledge MetaApi provider correlation" },
  ];
}

export interface ActiveMentionTrigger {
  trigger: "@" | "/";
  query: string;
  startIndex: number;
  endIndex: number;
}

export function formatStoryMentionHandle(
  story: Pick<CopilotUserStory, "slashCommand">,
): string {
  return `@${story.slashCommand.replace(/^\/+/, "")}`;
}

/**
 * Detect whether the cursor is currently inside an active `@` command mention
 * (at the start or after whitespace/opening delimiter, ignoring email addresses)
 * or a leading `/` slash command.
 */
export function detectPromptCommandTrigger(
  text: string,
  caretIndex: number,
): ActiveMentionTrigger | null {
  const clamped = Math.max(0, Math.min(caretIndex, text.length));
  const before = text.slice(0, clamped);
  const after = text.slice(clamped);
  const tailMatch = after.match(/^[a-z0-9_-]*/i);
  const tailLen = tailMatch ? tailMatch[0].length : 0;

  const atMatch = before.match(/(?:^|[\s(\[{,;])(@([a-z0-9_-]*))$/i);
  if (atMatch && atMatch[1] !== undefined) {
    const tokenWithSigil = atMatch[1];
    const query = atMatch[2] ?? "";
    const startIndex = clamped - tokenWithSigil.length;
    return {
      trigger: "@",
      query,
      startIndex,
      endIndex: clamped + tailLen,
    };
  }

  const slashMatch = before.match(/^\s*(\/([a-z0-9_-]*))$/i);
  if (slashMatch && slashMatch[1] !== undefined) {
    const tokenWithSigil = slashMatch[1];
    const query = slashMatch[2] ?? "";
    const startIndex = clamped - tokenWithSigil.length;
    return {
      trigger: "/",
      query,
      startIndex,
      endIndex: clamped + tailLen,
    };
  }

  return null;
}

/**
 * Filter and rank all available commands for a role when typing `@` or `/`.
 * Empty query returns every command defined for the role.
 */
export function filterMentionCommands(
  role: CopilotRole,
  query: string,
): CopilotUserStory[] {
  const stories = getUserStoriesForRole(role);
  const q = query.trim().toLowerCase().replace(/^[@/]+/, "");
  if (!q) return stories;

  return stories
    .map((story, idx) => {
      const handle = story.slashCommand.replace(/^\/+/, "").toLowerCase();
      const titleLower = story.title.toLowerCase();
      const categoryLower = story.category.toLowerCase();
      const summaryLower = story.summary.toLowerCase();
      const sampleLower = story.samplePrompt.toLowerCase();

      let score = 0;
      if (handle === q) score = 100;
      else if (handle.startsWith(q)) score = 80;
      else if (handle.includes(q)) score = 60;
      else if (titleLower.startsWith(q)) score = 50;
      else if (categoryLower.startsWith(q)) score = 40;
      else if (
        titleLower.includes(q) ||
        categoryLower.includes(q) ||
        summaryLower.includes(q) ||
        sampleLower.includes(q)
      ) {
        score = 20;
      }

      return { story, score, idx };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.story);
}

/**
 * Replace the active `@query` or `/query` token with the chosen command handle
 * and return the updated prompt plus new caret offset.
 */
export function applyMentionSelection(
  text: string,
  trigger: ActiveMentionTrigger,
  story: Pick<CopilotUserStory, "slashCommand">,
): { nextText: string; nextCaret: number } {
  const handle = `${trigger.trigger}${story.slashCommand.replace(/^\/+/, "")}`;
  const before = text.slice(0, trigger.startIndex);
  const after = text.slice(trigger.endIndex);
  const needsSpace = !/^\s/.test(after);
  const inserted = needsSpace ? `${handle} ` : handle;
  const nextText = `${before}${inserted}${after}`;
  const nextCaret = before.length + handle.length + 1;
  return { nextText, nextCaret };
}

/**
 * Find the first `@command` token in a prompt string if it matches a command for the role.
 */
export function findMatchedMentionInPrompt(
  role: CopilotRole,
  text: string,
): CopilotUserStory | null {
  const stories = getAllStoriesForRole(role);
  const lower = text.toLowerCase();
  const mentionMatches = Array.from(lower.matchAll(/(?:^|[\s(\[{,;])@([a-z0-9_-]+)\b/gi));
  for (const match of mentionMatches) {
    const candidateSlash = `/${match[1]?.toLowerCase() ?? ""}`;
    const story = stories.find((s) => s.slashCommand.toLowerCase() === candidateSlash);
    if (story) return story;
  }
  return null;
}

/**
 * Deterministically parse a user prompt into an actionable plan or clear
 * disambiguation suggestions for the given role.
 */
export function planCopilotPrompt(
  role: CopilotRole,
  rawPrompt: string,
  context?: CopilotPlanningContext,
): CopilotPlan {
  const prompt = rawPrompt.trim();
  const stories = getAllStoriesForRole(role);
  const rules = INTENT_RULES.filter((r) => r.role === role);

  const buildFallbackSuggestions = (): CopilotSuggestion[] =>
    getUserStoriesForRole(role)
      .slice(0, 3)
      .map((s) => ({
        intentId: s.intentId,
        title: s.title,
        slashCommand: s.slashCommand,
        samplePrompt: s.samplePrompt,
        reason: s.summary,
      }));

  if (!prompt) {
    return {
      id: `plan-empty-${Date.now()}`,
      role,
      mode: context?.mode,
      rawPrompt: "",
      matched: false,
      confidence: 0,
      intentId: "needs_clarification",
      title: "Describe what you want to do",
      summary: "Type a task in plain language, type @ to pick any command, or select a workflow below.",
      category: "Assistant",
      slashCommand: "/help",
      impact: "read_only",
      requiresConfirmation: false,
      destinationLabel: "",
      destinationTarget: "",
      parameters: [],
      steps: [],
      suggestions: buildFallbackSuggestions(),
      sourcesChecked: [],
      followUpPrompts: [],
    };
  }

  const lower = prompt.toLowerCase();

  // Direct slash-command match at start wins immediately
  const firstToken = lower.split(/\s+/)[0] ?? "";
  const slashRule = rules.find((r) => r.slash === firstToken);
  if (slashRule) {
    const story = stories.find((s) => s.intentId === slashRule.intentId)!;
    return buildPlanFromStory(story, prompt, 98, context);
  }

  // Direct @command mention match anywhere in the prompt (at start or after whitespace/punctuation)
  const mentionMatches = Array.from(lower.matchAll(/(?:^|[\s(\[{,;])@([a-z0-9_-]+)\b/gi));
  for (const match of mentionMatches) {
    const candidateSlash = `/${match[1]?.toLowerCase() ?? ""}`;
    const mentionRule = rules.find((r) => r.slash === candidateSlash);
    if (mentionRule) {
      const story = stories.find((s) => s.intentId === mentionRule.intentId)!;
      return buildPlanFromStory(story, prompt, 98, context);
    }
  }

  // Score weighted keyword matches across the role's intent catalog with optional mode bias
  const scored = rules
    .map((rule) => {
      let score = 0;
      let primaryHits = 0;
      for (const kw of rule.primaryKeywords) {
        if (lower.includes(kw)) {
          primaryHits += 1;
          score += kw.includes(" ") ? 7 : 5;
        }
      }
      for (const kw of rule.contextKeywords) {
        if (lower.includes(kw)) {
          score += 1;
        }
      }
      if (context?.mode === "analyze") {
        if (rule.intentId === "trader_market_analysis" || rule.intentId === "prop_firm_economics_digest" || rule.intentId === "platform_payout_exception_audit") {
          score += 2;
        }
      } else if (context?.mode === "briefing") {
        if (rule.intentId === "trader_economic_calendar_brief" || rule.intentId === "prop_scan_breaches_risk" || rule.intentId === "platform_triage_pending_inbox") {
          score += 2;
        }
      } else if (context?.mode === "review") {
        if (rule.intentId === "trader_diagnose_drawdown" || rule.intentId === "prop_triage_pending_payouts" || rule.intentId === "platform_inspect_tenant_health") {
          score += 2;
        }
      }
      return { rule, score, primaryHits };
    })
    .filter((item) => item.primaryHits > 0 || item.score >= 3)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    const safePrompt = redactSecretsInPrompt(prompt);
    return {
      id: `plan-clarify-${Date.now()}`,
      role,
      mode: context?.mode,
      rawPrompt: safePrompt,
      matched: false,
      confidence: 28,
      intentId: "needs_clarification",
      title: "Need a bit more detail to build an action plan",
      summary: `No direct task matched "${safePrompt}". Pick one of the closely related workflows below or refine with an account, symbol, tenant, or amount.`,
      category: "Clarification",
      slashCommand: "/help",
      impact: "read_only",
      requiresConfirmation: false,
      destinationLabel: "",
      destinationTarget: "",
      parameters: [],
      steps: [],
      suggestions: buildFallbackSuggestions(),
      sourcesChecked: [],
      followUpPrompts: [],
    };
  }

  const best = scored[0]!;
  const bestStory = stories.find((s) => s.intentId === best.rule.intentId)!;
  const confidence = Math.min(97, 70 + Math.min(27, best.score * 3));
  const plan = buildPlanFromStory(bestStory, prompt, confidence, context);
  plan.suggestions = scored
    .slice(1, 3)
    .map((item) => {
      const s = stories.find((st) => st.intentId === item.rule.intentId)!;
      return {
        intentId: s.intentId,
        title: s.title,
        slashCommand: s.slashCommand,
        samplePrompt: s.samplePrompt,
        reason: s.summary,
      };
    });
  return plan;
}

/* ------------------------------------------------------------------ */
/* Shared Run History & Saved Prompt Workflows Store                   */
/* ------------------------------------------------------------------ */

export const COPILOT_STORAGE_KEY = "pfaas:ai-copilot:history:v1";
export const COPILOT_EVENT = "pfaas:ai-copilot-updated";

const INITIAL_HISTORY: CopilotHistoryState = {
  runs: [
    {
      id: "run-seed-pa-1",
      role: "platform_admin",
      prompt: "Check tenant health and active modules for Alpha Capital",
      intentId: "platform_inspect_tenant_health",
      title: "Run Tenant Health & Entitlement Diagnostic",
      status: "completed",
      impact: "read_only",
      resultHeadline: "Alpha Capital · Growth · All core & Battle Arena modules healthy",
      resultDetail: "10 modules active, 0 fleet kill-switches engaged. SLA uptime at 99.98%.",
      metrics: [
        { label: "Active Modules", value: "10" },
        { label: "Kill Switches", value: "0" },
        { label: "SLA Uptime", value: "99.98%" },
      ],
      destinationLabel: "Open Tenant Health",
      destinationTarget: "tenant-health",
      executedAt: "2026-12-09T09:15:00.000Z",
      feedback: "up",
    },
    {
      id: "run-seed-pa-2",
      role: "platform_admin",
      prompt: "Enable Cross-Challenge Battle Arena for Beta Trading with $500 max wager",
      intentId: "platform_configure_arena_tenant",
      title: "Configure Battle Arena & Stake Ceilings",
      status: "completed",
      impact: "operational",
      resultHeadline: "Updated Beta Trading Battle Arena policy",
      resultDetail: "Cross-Challenge Open + Same-Challenge provisioned · 1 pending access request approved.",
      metrics: [
        { label: "Max Stake Cap", value: "$500" },
        { label: "Cross-Challenge", value: "Enabled" },
        { label: "Requests Approved", value: "1" },
      ],
      destinationLabel: "Open Battle Arena Governance",
      destinationTarget: "battle-arena",
      executedAt: "2026-12-09T09:45:00.000Z",
    },
    {
      id: "run-seed-pf-1",
      role: "prop_admin",
      prompt: "Scan open daily drawdown breaches and inspect risk rules",
      intentId: "prop_scan_breaches_risk",
      title: "Scan Open Breaches & High-Risk Accounts",
      status: "completed",
      impact: "read_only",
      resultHeadline: "Scanned tenant breach queue · 5 open alerts surfaced",
      resultDetail: "Daily-drawdown warnings concentrated in Phase 1 10K evaluations. 2 critical breaches flagged.",
      metrics: [
        { label: "Open Alerts", value: "5" },
        { label: "Critical Severity", value: "2" },
        { label: "Breached Accounts", value: "1" },
      ],
      destinationLabel: "Open Breaches Queue",
      destinationTarget: "breaches",
      executedAt: "2026-12-09T09:20:00.000Z",
      feedback: "up",
    },
    {
      id: "run-seed-pf-2",
      role: "prop_admin",
      prompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h",
      intentId: "prop_launch_sponsored_duel",
      title: "Publish Sponsored Battle Arena Showdown",
      status: "completed",
      impact: "operational",
      resultHeadline: 'Published "Alpha Sponsored Showdown" into Alpha Capital Lobby',
      resultDetail: "Cross-Challenge Open · $100 entry + $250 firm bonus successfully escrowed.",
      metrics: [
        { label: "Match ID", value: "DUEL-8841" },
        { label: "Mode", value: "Cross-Challenge" },
        { label: "Entry + Bonus", value: "$100 + $250" },
      ],
      destinationLabel: "Open Battle Arena",
      destinationTarget: "battle-arena",
      executedAt: "2026-12-09T09:50:00.000Z",
    },
    {
      id: "run-seed-tr-1",
      role: "trader",
      prompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
      intentId: "trader_calculate_lot_size",
      title: "Calculate Optimal Lot Size & Risk",
      status: "completed",
      impact: "read_only",
      resultHeadline: "Recommended 3.07 lots on XAUUSD ($1,074.3 risk)",
      resultDetail: "Safe relative to $12,545 daily headroom. 2R target = +$2,148.6.",
      metrics: [
        { label: "Lot Size", value: "3.07 lots" },
        { label: "Dollar Risk", value: "$1,074.3" },
        { label: "Est. Margin", value: "$3,070" },
        { label: "2R Target", value: "+$2,148.6" },
      ],
      destinationLabel: "Open Risk Calculator",
      destinationTarget: "/risk-calculator",
      executedAt: "2026-12-09T09:25:00.000Z",
      feedback: "up",
    },
    {
      id: "run-seed-tr-2",
      role: "trader",
      prompt: "Create $100 Battle Arena duel for 72h with Elite Challenger",
      intentId: "trader_create_battle_duel",
      title: "Publish Battle Arena Duel & Escrow Stake",
      status: "completed",
      impact: "operational",
      resultHeadline: 'Published "$100 Cross-Challenge Open Duel" in Battle Arena',
      resultDetail: "Direct invite sent to Apex Titan. Escrow $100 locked · 72h battle window.",
      metrics: [
        { label: "Match ID", value: "MATCH-9021" },
        { label: "Mode", value: "Cross-Challenge" },
        { label: "Entry Escrow", value: "$100" },
      ],
      destinationLabel: "Open Battle Arena",
      destinationTarget: "/battle-arena",
      executedAt: "2026-12-09T09:55:00.000Z",
    },
  ],
  pinnedPrompts: [
    {
      id: "pin-pa-1",
      role: "platform_admin",
      label: "Provision Cross-Challenge Arena",
      prompt: "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
    {
      id: "pin-pa-2",
      role: "platform_admin",
      label: "Check Tenant Health",
      prompt: "Check tenant health and active modules for Alpha Capital",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
    {
      id: "pin-pf-1",
      role: "prop_admin",
      label: "Daily Payout Queue Check",
      prompt: "Show pending trader payouts over $2,000 and open payout review queue",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
    {
      id: "pin-pf-2",
      role: "prop_admin",
      label: "Sponsor Arena Duel",
      prompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
    {
      id: "pin-tr-1",
      role: "trader",
      label: "1% Risk XAUUSD Calculator",
      prompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
    {
      id: "pin-tr-2",
      role: "trader",
      label: "Launch Battle Duel",
      prompt: "Create $100 Battle Arena duel for 72h with Elite Challenger",
      createdAt: "2026-12-09T08:00:00.000Z",
    },
  ],
};

let memoryState: CopilotHistoryState = structuredClone(INITIAL_HISTORY);
let stateVersion = 0;
const listeners = new Set<() => void>();

function readPersistedState(): CopilotHistoryState {
  if (typeof window === "undefined") return memoryState;
  try {
    const raw = window.localStorage.getItem(COPILOT_STORAGE_KEY);
    if (!raw) return memoryState;
    const parsed = JSON.parse(raw) as Partial<CopilotHistoryState>;
    if (!Array.isArray(parsed.runs)) return memoryState;
    return {
      runs: parsed.runs,
      pinnedPrompts: Array.isArray(parsed.pinnedPrompts)
        ? parsed.pinnedPrompts
        : memoryState.pinnedPrompts,
    };
  } catch {
    return memoryState;
  }
}

function writePersistedState(next: CopilotHistoryState): void {
  memoryState = next;
  stateVersion += 1;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COPILOT_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(COPILOT_EVENT));
    } catch {
      /* ignore quota errors */
    }
  }
  for (const l of listeners) l();
}

export function subscribeCopilotHistory(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onCustom = () => {
      stateVersion += 1;
      cb();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === COPILOT_STORAGE_KEY) {
        stateVersion += 1;
        cb();
      }
    };
    window.addEventListener(COPILOT_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener(COPILOT_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

export function getCopilotHistoryVersion(): number {
  return stateVersion;
}

export function getCopilotHistorySnapshot(): CopilotHistoryState {
  return readPersistedState();
}

export function recordCopilotRun(
  input: Omit<CopilotRunRecord, "id" | "executedAt">,
): CopilotRunRecord {
  const current = readPersistedState();
  const record: CopilotRunRecord = {
    ...input,
    prompt: redactSecretsInPrompt(input.prompt),
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    executedAt: new Date().toISOString(),
  };
  writePersistedState({
    ...current,
    runs: [record, ...current.runs].slice(0, 40),
  });
  return record;
}

export function togglePinnedCopilotPrompt(input: {
  role: CopilotRole;
  label: string;
  prompt: string;
}): { pinned: boolean } {
  const current = readPersistedState();
  const exists = current.pinnedPrompts.some(
    (p) => p.role === input.role && p.prompt.toLowerCase() === input.prompt.trim().toLowerCase(),
  );
  if (exists) {
    writePersistedState({
      ...current,
      pinnedPrompts: current.pinnedPrompts.filter(
        (p) => !(p.role === input.role && p.prompt.toLowerCase() === input.prompt.trim().toLowerCase()),
      ),
    });
    return { pinned: false };
  }
  writePersistedState({
    ...current,
    pinnedPrompts: [
      {
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: input.role,
        label: input.label.trim().slice(0, 48),
        prompt: redactSecretsInPrompt(input.prompt.trim()),
        createdAt: new Date().toISOString(),
      },
      ...current.pinnedPrompts,
    ].slice(0, 24),
  });
  return { pinned: true };
}

export function setCopilotRunFeedback(
  runId: string,
  feedback: "up" | "down",
): void {
  const current = readPersistedState();
  writePersistedState({
    ...current,
    runs: current.runs.map((run) =>
      run.id === runId ? { ...run, feedback } : run,
    ),
  });
}

export function clearCopilotHistoryForRole(role: CopilotRole): void {
  const current = readPersistedState();
  writePersistedState({
    ...current,
    runs: current.runs.filter((r) => r.role !== role),
  });
}

export function resetCopilotHistoryStore(): void {
  writePersistedState(structuredClone(INITIAL_HISTORY));
}
