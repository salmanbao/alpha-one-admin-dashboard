/**
 * Deterministic Role-Scoped AI Task Copilot Engine & Run History Store.
 *
 * Parses natural-language operator/trader prompts and slash commands into
 * structured, editable execution plans across Platform Admin, Prop Firm Admin,
 * and Trader Portal — without calling any external LLM API.
 */

export type CopilotRole = "platform_admin" | "prop_admin" | "trader";

export type CopilotModeId = "chat" | "analyze" | "briefing" | "review";

export type CopilotImpactLevel = "read_only" | "operational" | "high_impact";

export type CopilotParamType = "text" | "number" | "select" | "boolean";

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
        placeholder: "Ask AI Copilot about orders, lot sizing, Battle Arena duels or risk...",
        footerStatus: "AI Chat · Workspace verified",
        guardrail: "Deterministic workspace rules. High-impact orders and payouts require explicit confirmation.",
        defaultPrompt: "Calculate lot size for 1% risk on XAUUSD with 35 pip SL",
      },
      {
        id: "analyze",
        label: "Analyze",
        placeholder: "Ask for an analysis of the selected market, spread or setup levels...",
        footerStatus: "Your broker data",
        freshnessNote: "Live quote feed synced",
        guardrail: "Analysis uses live broker feed & account limits. No trades are placed without confirmation.",
        defaultPrompt: "Analyze XAUUSD 15m setup, spread safety and key R:R levels",
      },
      {
        id: "briefing",
        label: "Market news",
        placeholder: "Ask about high-impact CPI, NFP, rate decisions or news blackout rules...",
        footerStatus: "Published economic schedule",
        guardrail: "Review upcoming restricted news windows before entering positions near announcements.",
        defaultPrompt: "Check high-impact USD & CAD economic news windows impacting my account",
        briefingActionLabel: "Open Economic Calendar",
      },
      {
        id: "review",
        label: "Account review",
        placeholder: "Ask about balance, margin, daily drawdown or payout eligibility...",
        footerStatus: "Fresh account snapshot required",
        freshnessNote: "Fresh snapshot checked when you send",
        guardrail: "Audits equity, daily floor, trailing floor, and flat-position rules against your live account.",
        defaultPrompt: "Check my remaining daily drawdown headroom and promotion progress",
      },
    ];
  }

  if (role === "prop_admin") {
    return [
      {
        id: "chat",
        label: "AI Chat",
        placeholder: "Ask AI Copilot to sponsor duels, approve payouts, toggle rails or adjust rules...",
        footerStatus: "Prop Desk · Tenant verified",
        guardrail: "Actions write to your firm audit trail and enforce Platform Super Admin ceilings.",
        defaultPrompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h",
      },
      {
        id: "analyze",
        label: "Arena & Economics",
        placeholder: "Analyze firm revenue margin, funded exposure or Battle Arena stake limits...",
        footerStatus: "Your firm ledger & Arena telemetry",
        freshnessNote: "Live firm metrics synced",
        guardrail: "Figures reflect live challenge ledger, funded exposure, and Battle Arena rake pools.",
        defaultPrompt: "Show firm revenue margin and funded account exposure digest",
      },
      {
        id: "briefing",
        label: "Risk & queue",
        placeholder: "Ask about open drawdown breaches, pending withdrawals or KYC backlog...",
        footerStatus: "Live firm risk & payout queues",
        guardrail: "Inspect open breach severity and KYC readiness before releasing queued withdrawals.",
        defaultPrompt: "Scan open daily drawdown breaches and inspect risk rules",
        briefingActionLabel: "Browse Risk & Payout Queues",
      },
      {
        id: "review",
        label: "Firm review",
        placeholder: "Ask about payout ratio, challenge targets or Cross-Challenge unlock readiness...",
        footerStatus: "Fresh firm snapshot required",
        freshnessNote: "Fresh snapshot checked when you send",
        guardrail: "Deterministic firm check against live breach counts, payout rails, and Challenge rules.",
        defaultPrompt: "Show pending trader payouts over $2,000 and open payout review queue",
      },
    ];
  }

  return [
    {
      id: "chat",
      label: "AI Chat",
      placeholder: "Ask AI Copilot to configure Battle Arena, approve rails or queue ops tasks...",
      footerStatus: "Super Admin · Audit-logged",
      guardrail: "Cross-tenant changes log operator identity, timestamp, and impact to the immutable audit log.",
      defaultPrompt: "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
    },
    {
      id: "analyze",
      label: "Fleet metrics",
      placeholder: "Analyze cross-tenant payout exceptions, checkout adoption or Arena health...",
      footerStatus: "Platform fleet telemetry",
      freshnessNote: "Cross-tenant ledger synced",
      guardrail: "Telemetry aggregates enabled tenants, payout holds, and maker-checker queues.",
      defaultPrompt: "Inspect cross-tenant payout exceptions and compliance holds",
    },
    {
      id: "briefing",
      label: "System alerts",
      placeholder: "Ask about active fleet kill switches, pending approvals or urgent ops tasks...",
      footerStatus: "Platform incident & approval feeds",
      guardrail: "Engaging or releasing fleet kill switches requires explicit confirmation before execution.",
      defaultPrompt: "Create high priority ops task to audit payout exceptions before settlement",
      briefingActionLabel: "Browse Kill-Switches & Alerts",
    },
    {
      id: "review",
      label: "Tenant review",
      placeholder: "Ask about a tenant's enabled modules, plan tier or Battle Arena limits...",
      footerStatus: "Fresh tenant snapshot required",
      freshnessNote: "Fresh snapshot checked when you send",
      guardrail: "Verifies real-time tenant entitlements, SLA standing, and platform overrides.",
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
        {
          id: "pf-qa-payouts-an",
          label: "Audit Pending Payouts",
          hint: "Inspect withdrawals & KYC holds",
          prompt: "Show pending trader payouts over $2,000 and open payout review queue",
          impact: "read_only",
          autoRunIfSafe: true,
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
          id: "pf-qa-kyc",
          label: "Check KYC Backlog",
          hint: "Find identity reviews holding payouts",
          prompt: "Check pending KYC verifications holding funded payouts",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-payouts-br",
          label: "Review Payout Queue",
          hint: "Triage pending trader withdrawals",
          prompt: "Show pending trader payouts over $2,000 and open payout review queue",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-checkout-br",
          label: "Toggle Checkout Rail",
          hint: "Turn Cards, Crypto or Wire on/off",
          prompt: "Enable Crypto checkout method for challenge buyers",
          impact: "operational",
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
          id: "pf-qa-kyc-high",
          label: "High-Risk KYC Queue",
          hint: "Inspect flagged verification cases",
          prompt: "Check pending high risk KYC verifications holding funded payouts",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-breach-rev",
          label: "Max Drawdown Scan",
          hint: "Check max loss violations",
          prompt: "Scan open max drawdown breaches and inspect risk rules",
          impact: "read_only",
          autoRunIfSafe: true,
        },
        {
          id: "pf-qa-econ-rev",
          label: "Firm Health Snapshot",
          hint: "Payout ratio & funded exposure",
          prompt: "Show firm revenue margin and funded account exposure digest",
          impact: "read_only",
          autoRunIfSafe: true,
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
        id: "pf-qa-breaches",
        label: "Scan Open Breaches",
        hint: "Surface daily & max drawdown alerts",
        prompt: "Scan open daily drawdown breaches and inspect risk rules",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pf-qa-checkout",
        label: "Update Checkout Rail",
        hint: "Enable or disable payment methods",
        prompt: "Enable Crypto checkout method for challenge buyers",
        impact: "operational",
      },
    ];
  }

  // Platform Super Admin
  if (mode === "analyze") {
    return [
      {
        id: "pa-qa-payout-ex",
        label: "Payout Exceptions",
        hint: "Audit stuck & compliance-held payouts",
        prompt: "Inspect cross-tenant payout exceptions and compliance holds",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-alpha",
        label: "Inspect Alpha Capital",
        hint: "Active modules, tier & Arena caps",
        prompt: "Check tenant health and active modules for Alpha Capital",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-beta",
        label: "Inspect Beta Trading",
        hint: "Active modules, tier & Arena caps",
        prompt: "Check tenant health and active modules for Beta Trading",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-audit",
        label: "Maker-Checker Digest",
        hint: "Summarize open approvals & audit log",
        prompt: "Summarize pending approvals and open auditor evidence pack",
        impact: "read_only",
        autoRunIfSafe: true,
      },
    ];
  }
  if (mode === "briefing") {
    return [
      {
        id: "pa-qa-ops-new",
        label: "Queue Urgent Ops Task",
        hint: "Add priority task to Operations Inbox",
        prompt: "Create high priority ops task to audit payout exceptions before settlement",
        impact: "operational",
      },
      {
        id: "pa-qa-ops-clear",
        label: "Clear Open Ops Tasks",
        hint: "Mark queued ops items reviewed",
        prompt: "Clear and review all open platform ops tasks",
        impact: "operational",
      },
      {
        id: "pa-qa-payout-br",
        label: "Audit Payout Holds",
        hint: "Inspect cross-tenant settlement holds",
        prompt: "Inspect cross-tenant payout exceptions and compliance holds",
        impact: "read_only",
        autoRunIfSafe: true,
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
        label: "Review Alpha Capital",
        hint: "Modules, SLA & Battle Arena limits",
        prompt: "Check tenant health and active modules for Alpha Capital",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-rev-beta",
        label: "Review Beta Trading",
        hint: "Modules, SLA & Battle Arena limits",
        prompt: "Check tenant health and active modules for Beta Trading",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-rev-gamma",
        label: "Review Gamma Futures",
        hint: "Modules, SLA & Battle Arena limits",
        prompt: "Check tenant health and active modules for Gamma Futures",
        impact: "read_only",
        autoRunIfSafe: true,
      },
      {
        id: "pa-qa-rev-audit",
        label: "Pending Approvals",
        hint: "Inspect Maker-Checker queue",
        prompt: "Summarize pending approvals and open auditor evidence pack",
        impact: "read_only",
        autoRunIfSafe: true,
      },
    ];
  }
  return [
    {
      id: "pa-qa-arena",
      label: "Configure Battle Arena",
      hint: "Allow Cross-Challenge & set stake cap",
      prompt: "Enable Cross-Challenge Battle Arena for Alpha Capital with $500 max wager",
      impact: "operational",
    },
    {
      id: "pa-qa-rail",
      label: "Approve Checkout Rail",
      hint: "Provision Apple / Google Pay or Crypto",
      prompt: "Approve Apple / Google Pay checkout request for Alpha Capital",
      impact: "operational",
    },
    {
      id: "pa-qa-health",
      label: "Check Tenant Health",
      hint: "Verify enabled modules & switches",
      prompt: "Check tenant health and active modules for Alpha Capital",
      impact: "read_only",
      autoRunIfSafe: true,
    },
    {
      id: "pa-qa-exceptions",
      label: "Check Payout Exceptions",
      hint: "Inspect failed & held settlements",
      prompt: "Inspect cross-tenant payout exceptions and compliance holds",
      impact: "read_only",
      autoRunIfSafe: true,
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
    category: "Risk",
    slashCommand: "/risk-scan",
    title: "Scan Open Breaches & High-Risk Accounts",
    summary:
      "Aggregate open daily/max drawdown breaches and critical risk signals in your tenant, then open Risk Engine.",
    samplePrompt:
      "Scan open daily drawdown breaches and inspect risk rules",
    impact: "read_only",
    destinationLabel: "Open Breaches Queue",
    destinationTarget: "breaches",
  },
  {
    id: "pf-story-kyc-queue",
    intentId: "prop_inspect_kyc_backlog",
    role: "prop_admin",
    category: "Compliance",
    slashCommand: "/kyc-backlog",
    title: "Inspect Pending KYC & AML Backlog",
    summary:
      "Summarize pending and high-risk identity reviews blocking trader payouts and open the KYC review queue.",
    samplePrompt:
      "Check pending KYC verifications holding funded payouts",
    impact: "read_only",
    destinationLabel: "Open KYC Reviews",
    destinationTarget: "kyc-reviews",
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
    id: "pf-story-challenge-rules",
    intentId: "prop_configure_challenge_plan",
    role: "prop_admin",
    category: "Challenges",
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
    primaryKeywords: ["ops task", "pending task", "inbox", "todo", "review all", "clear"],
    contextKeywords: ["task", "queue", "priority"],
  },
  {
    intentId: "platform_inspect_tenant_health",
    role: "platform_admin",
    slash: "/tenant-health",
    primaryKeywords: ["tenant health", "diagnostic", "active modules", "sla"],
    contextKeywords: ["health", "inspect", "alpha", "beta", "gamma", "modules"],
  },
  {
    intentId: "platform_payout_exception_audit",
    role: "platform_admin",
    slash: "/payout-exceptions",
    primaryKeywords: ["payout exception", "exceptions", "stuck", "failed", "compliance hold", "settlement"],
    contextKeywords: ["payout", "hold"],
  },
  {
    intentId: "platform_launch_tenant_wizard",
    role: "platform_admin",
    slash: "/new-tenant",
    primaryKeywords: ["provision", "new tenant", "create tenant", "onboard", "named"],
    contextKeywords: ["firm", "wizard", "scale", "enterprise"],
  },
  {
    intentId: "platform_auditor_evidence_digest",
    role: "platform_admin",
    slash: "/audit-pack",
    primaryKeywords: ["auditor", "evidence", "maker", "checker", "approval", "digest"],
    contextKeywords: ["audit", "compliance", "export"],
  },

  // Prop Firm Admin
  {
    intentId: "prop_launch_sponsored_duel",
    role: "prop_admin",
    slash: "/sponsor-duel",
    primaryKeywords: ["sponsor", "publish", "duel", "bounty", "match", "create"],
    contextKeywords: ["battle", "arena", "72h", "24h"],
  },
  {
    intentId: "prop_update_arena_mode",
    role: "prop_admin",
    slash: "/arena-policy",
    primaryKeywords: ["unlock", "rake", "arena policy", "arena settings", "max stake"],
    contextKeywords: ["request", "stake", "cross-challenge", "arena"],
  },
  {
    intentId: "prop_triage_pending_payouts",
    role: "prop_admin",
    slash: "/payout-queue",
    primaryKeywords: ["payout", "withdraw", "withdrawal", "payout queue"],
    contextKeywords: ["pending", "approve", "traders"],
  },
  {
    intentId: "prop_toggle_checkout_method",
    role: "prop_admin",
    slash: "/checkout",
    primaryKeywords: ["checkout", "payment method", "crypto", "cards", "wire"],
    contextKeywords: ["enable", "disable", "buyers"],
  },
  {
    intentId: "prop_scan_breaches_risk",
    role: "prop_admin",
    slash: "/risk-scan",
    primaryKeywords: ["breach", "breaches", "drawdown", "violation", "risk rule"],
    contextKeywords: ["risk", "flagged", "alert", "scan"],
  },
  {
    intentId: "prop_inspect_kyc_backlog",
    role: "prop_admin",
    slash: "/kyc-backlog",
    primaryKeywords: ["kyc", "aml", "identity", "verification", "document"],
    contextKeywords: ["pending", "backlog"],
  },
  {
    intentId: "prop_firm_economics_digest",
    role: "prop_admin",
    slash: "/economics",
    primaryKeywords: ["revenue", "margin", "economics", "exposure", "cohort", "statistics"],
    contextKeywords: ["profit", "digest", "funded"],
  },
  {
    intentId: "prop_configure_challenge_plan",
    role: "prop_admin",
    slash: "/challenge-rules",
    primaryKeywords: ["profit split", "challenge plan", "evaluation", "tier", "phase"],
    contextKeywords: ["challenge", "configure", "target"],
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

  return {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: story.role,
    mode: context?.mode,
    rawPrompt: prompt,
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
    return [
      `${firm} Operational Ledger`,
      "Tenant Breach & KYC Register",
      "Platform Battle Arena Ceilings",
    ];
  }
  return [
    "Fleet Tenant Directory",
    "Module Kill-Switch Registry",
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
    if (story.intentId === "prop_scan_breaches_risk") {
      return [
        { label: "Check pending payouts", prompt: "Show pending trader payouts over $2,000 and open payout review queue" },
        { label: "Inspect KYC backlog", prompt: "Check pending KYC verifications holding funded payouts" },
      ];
    }
    if (story.intentId === "prop_launch_sponsored_duel" || story.intentId === "prop_update_arena_mode") {
      return [
        { label: "Check firm economics", prompt: "Show firm revenue margin and funded account exposure digest" },
        { label: "Scan open breaches", prompt: "Scan open daily drawdown breaches and inspect risk rules" },
      ];
    }
    return [
      { label: "Scan open breaches", prompt: "Scan open daily drawdown breaches and inspect risk rules" },
      { label: "Sponsor $100 duel", prompt: "Create a $100 Cross-Challenge Battle Arena duel for 72h" },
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
    { label: "Inspect payout exceptions", prompt: "Inspect cross-tenant payout exceptions and compliance holds" },
  ];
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
      summary: "Type a task in plain language or select one of your role workflows below.",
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

  // Direct slash-command match wins immediately
  const firstToken = lower.split(/\s+/)[0] ?? "";
  const slashRule = rules.find((r) => r.slash === firstToken);
  if (slashRule) {
    const story = stories.find((s) => s.intentId === slashRule.intentId)!;
    return buildPlanFromStory(story, prompt, 98, context);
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
    return {
      id: `plan-clarify-${Date.now()}`,
      role,
      mode: context?.mode,
      rawPrompt: prompt,
      matched: false,
      confidence: 28,
      intentId: "needs_clarification",
      title: "Need a bit more detail to build an action plan",
      summary: `No direct task matched "${prompt}". Pick one of the closely related workflows below or refine with an account, symbol, tenant, or amount.`,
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
        prompt: input.prompt.trim(),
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
