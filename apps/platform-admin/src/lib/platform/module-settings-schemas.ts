import type { ModuleSettingsOverride } from "@/lib/platform/config-ecosystem-store";
import type { FrontendModule } from "@/lib/platform/types";

export interface ModuleParamSpec {
  key: string;
  label: string;
  type: "text" | "number" | "toggle" | "select";
  defaultValue: string;
  options?: string[];
  description: string;
  scope: "global" | "tenant" | "module";
  group: string;
  unit?: string;
  min?: number;
  max?: number;
}

export type ParamValueSource =
  | "factory"
  | "inherited_global"
  | "global_override"
  | "tenant_override";

export interface ResolvedModuleParam extends ModuleParamSpec {
  value: string;
  inheritedValue: string;
  source: ParamValueSource;
}

export function isPlatformKernelModule(moduleId: string): boolean {
  return moduleId === "super-admin";
}

export const MODULE_SCHEMAS: Record<string, ModuleParamSpec[]> = {
  "super-admin": [
    {
      key: "session_idle_timeout_min",
      label: "Operator Session Idle Timeout",
      type: "number",
      defaultValue: "15",
      unit: "min",
      min: 5,
      max: 120,
      group: "Authentication & Sessions",
      scope: "global",
      description: "Automatically expire idle Super Admin console sessions after this window.",
    },
    {
      key: "step_up_2fa_ttl_min",
      label: "Step-Up 2FA Token TTL",
      type: "number",
      defaultValue: "10",
      unit: "min",
      min: 1,
      max: 60,
      group: "Authentication & Sessions",
      scope: "global",
      description: "Lifetime of a verified step-up MFA challenge before re-prompting.",
    },
    {
      key: "enforce_hardware_mfa_critical",
      label: "Enforce Hardware MFA on Critical Actions",
      type: "toggle",
      defaultValue: "true",
      group: "Authentication & Sessions",
      scope: "global",
      description: "Require FIDO2/WebAuthn security keys for platform halt and key rotations.",
    },
    {
      key: "maker_checker_quorum",
      label: "Maker-Checker Approval Quorum",
      type: "select",
      defaultValue: "2",
      options: ["2", "3"],
      group: "Maker-Checker & Approvals",
      scope: "global",
      description: "Distinct platform operators required to approve sensitive changes.",
    },
    {
      key: "approval_expiry_min",
      label: "Approval Request Expiry Window",
      type: "number",
      defaultValue: "10",
      unit: "min",
      min: 5,
      max: 240,
      group: "Maker-Checker & Approvals",
      scope: "global",
      description: "Minutes before an unactioned Approval Center request auto-expires.",
    },
    {
      key: "block_self_approval",
      label: "Hard-Block Initiator Self-Approval",
      type: "toggle",
      defaultValue: "true",
      group: "Maker-Checker & Approvals",
      scope: "global",
      description: "Structurally deny the initiator of a sensitive change from approving it.",
    },
    {
      key: "impersonation_max_duration_min",
      label: "View-As Impersonation Max Duration",
      type: "number",
      defaultValue: "15",
      unit: "min",
      min: 5,
      max: 60,
      group: "Impersonation & Audit",
      scope: "global",
      description: "Hard ceiling for an active tenant View-As impersonation session.",
    },
    {
      key: "impersonation_readonly_enforced",
      label: "Enforce Read-Only View-As Guard",
      type: "toggle",
      defaultValue: "true",
      group: "Impersonation & Audit",
      scope: "global",
      description: "Block all mutating controls while an operator is impersonating a tenant.",
    },
    {
      key: "audit_retention_days",
      label: "Console Audit Retention",
      type: "select",
      defaultValue: "2555",
      options: ["365", "730", "1825", "2555"],
      unit: "days",
      group: "Impersonation & Audit",
      scope: "global",
      description: "Immutable retention period for platform operator audit records (2555d = 7y).",
    },
    {
      key: "export_seal_algorithm",
      label: "Archive & Export Seal Algorithm",
      type: "select",
      defaultValue: "SHA-256",
      options: ["SHA-256", "SHA-384", "SHA-512"],
      group: "Emergency & Exports",
      scope: "global",
      description: "Cryptographic digest used to seal compliance and eDiscovery export bundles.",
    },
    {
      key: "kill_switch_cooldown_sec",
      label: "Kill-Switch Release Cooldown",
      type: "number",
      defaultValue: "60",
      unit: "sec",
      min: 0,
      max: 3600,
      group: "Emergency & Exports",
      scope: "global",
      description: "Mandatory stabilization cooldown before re-enabling a halted control.",
    },
  ],
  settings: [
    { key: "allow_custom_domains", label: "Allow Custom Tenant Domains", type: "toggle", defaultValue: "true", group: "Branding & Access", scope: "tenant", description: "Permit tenants to bind custom HTTPS domains to their operator and trader portals." },
    { key: "enforce_tls_13", label: "Enforce TLS 1.3 Minimum", type: "toggle", defaultValue: "true", group: "Branding & Access", scope: "global", description: "Reject legacy TLS 1.2 or older handshakes at the edge router." },
    { key: "default_timezone", label: "Default Workspace Timezone", type: "select", defaultValue: "UTC", options: ["UTC", "America/New_York", "Europe/London", "Asia/Dubai", "Asia/Singapore"], group: "Localization", scope: "tenant", description: "Fallback timezone applied to reports and scheduled payouts." },
    { key: "allow_terminology_overrides", label: "Allow White-Label Terminology", type: "toggle", defaultValue: "true", group: "Localization", scope: "module", description: "Allow firms to rename labels like Challenge, Trader, or Account." },
  ],
  trading: [
    { key: "default_leverage", label: "Default Leverage", type: "select", defaultValue: "100", options: ["10", "25", "50", "100", "200"], group: "Execution & Leverage", scope: "tenant", description: "Default leverage applied to new prop trading accounts." },
    { key: "max_open_lots", label: "Max Open Lots", type: "number", defaultValue: "50", unit: "lots", min: 1, max: 500, group: "Execution & Leverage", scope: "tenant", description: "Hard ceiling on concurrent open lot exposure per account." },
    { key: "bridge_auto_sync", label: "Execution Bridge Auto-Sync", type: "toggle", defaultValue: "true", group: "Bridge Connectivity", scope: "module", description: "Continuously sync fills and margin snapshots from execution servers." },
    { key: "slippage_guard_bps", label: "Slippage Guard", type: "number", defaultValue: "25", unit: "bps", min: 1, max: 250, group: "Execution & Leverage", scope: "global", description: "Reject market orders exceeding slippage guard threshold." },
  ],
  challenges: [
    { key: "profit_target_phase1_pct", label: "Phase 1 Profit Target", type: "number", defaultValue: "8", unit: "%", min: 1, max: 50, group: "Evaluation Rules", scope: "tenant", description: "Default profit target required to advance from Phase 1." },
    { key: "profit_target_phase2_pct", label: "Phase 2 Profit Target", type: "number", defaultValue: "5", unit: "%", min: 1, max: 50, group: "Evaluation Rules", scope: "tenant", description: "Default profit target required to graduate Phase 2." },
    { key: "free_retry_window_days", label: "Free Retry Window", type: "number", defaultValue: "14", unit: "days", min: 0, max: 90, group: "Retries & Promos", scope: "module", description: "Eligibility window for zero-breach positive-balance free retries." },
    { key: "coupons_enabled", label: "Commercial Coupons Enabled", type: "toggle", defaultValue: "true", group: "Retries & Promos", scope: "module", description: "Allow firm operators to issue checkout promo codes." },
  ],
  risk: [
    { key: "max_daily_drawdown_pct", label: "Max Daily Drawdown", type: "number", defaultValue: "5", unit: "%", min: 1, max: 25, group: "Drawdown Limits", scope: "tenant", description: "Maximum daily drawdown percentage before hard breach trigger." },
    { key: "max_total_drawdown_pct", label: "Max Total Drawdown", type: "number", defaultValue: "10", unit: "%", min: 2, max: 50, group: "Drawdown Limits", scope: "tenant", description: "Absolute max drawdown before account termination." },
    { key: "news_trading_window_min", label: "News Restriction Window", type: "number", defaultValue: "2", unit: "min", min: 0, max: 30, group: "Market Controls", scope: "global", description: "Minutes before and after tier-1 news releases restricted." },
    { key: "auto_breach_flatten", label: "Auto-Flatten on Hard Breach", type: "toggle", defaultValue: "true", group: "Market Controls", scope: "module", description: "Immediately close open positions when a hard breach occurs." },
  ],
  payouts: [
    { key: "auto_approval_threshold_usd", label: "Auto-Approval Threshold", type: "number", defaultValue: "1000", unit: "USD", min: 0, max: 50000, group: "Approval Thresholds", scope: "global", description: "Clean payouts below this amount skip manual dual-signoff." },
    { key: "min_payout_days", label: "Minimum Funded Trading Days", type: "number", defaultValue: "5", unit: "days", min: 0, max: 60, group: "Eligibility", scope: "tenant", description: "Minimum active trading days before first withdrawal eligibility." },
    { key: "default_profit_split_pct", label: "Default Trader Split", type: "select", defaultValue: "80", options: ["70", "75", "80", "85", "90"], unit: "%", group: "Eligibility", scope: "tenant", description: "Baseline trader profit split percentage." },
    { key: "aml_hold_on_mismatch", label: "Hold on Beneficiary Mismatch", type: "toggle", defaultValue: "true", group: "Compliance Controls", scope: "module", description: "Automatically escalate beneficiary name mismatches to compliance." },
  ],
  support: [
    { key: "first_response_sla_min", label: "First Response SLA Target", type: "number", defaultValue: "30", unit: "min", min: 5, max: 1440, group: "SLA Targets", scope: "tenant", description: "Target initial operator response time for open trader tickets." },
    { key: "auto_close_inactive_days", label: "Auto-Close Inactive Tickets", type: "number", defaultValue: "7", unit: "days", min: 1, max: 60, group: "Queue Automation", scope: "module", description: "Automatically resolve awaiting-trader tickets with no reply." },
    { key: "macros_enabled", label: "Shared Reply Macros", type: "toggle", defaultValue: "true", group: "Queue Automation", scope: "module", description: "Enable standardized macro snippets for support staff." },
  ],
  stitch: [
    { key: "stitch_preview_enabled", label: "Reference Preview Routes", type: "toggle", defaultValue: "true", group: "Display", scope: "module", description: "Expose Stitch reference layouts inside enabled tenant navigation." },
    { key: "stitch_sync_mode", label: "Data Hydration Mode", type: "select", defaultValue: "live", options: ["live", "snapshot"], group: "Display", scope: "global", description: "Choose live store bindings or frozen reference snapshots." },
  ],
  analytics: [
    { key: "retention_months", label: "BI History Retention", type: "select", defaultValue: "24", options: ["6", "12", "24", "36"], unit: "mo", group: "Data Retention", scope: "tenant", description: "Rolling window retained for cohort and trend visualizations." },
    { key: "refresh_interval_sec", label: "Dashboard Refresh Cadence", type: "number", defaultValue: "60", unit: "sec", min: 15, max: 900, group: "Performance", scope: "global", description: "Polling interval for live KPI cards and chart widgets." },
    { key: "scheduled_exports_enabled", label: "Allow Scheduled CSV/PDF Exports", type: "toggle", defaultValue: "true", group: "Exports", scope: "module", description: "Permit firms to schedule recurring report deliveries." },
  ],
  affiliates: [
    { key: "default_commission_pct", label: "Default Commission Rate", type: "number", defaultValue: "10", unit: "%", min: 0, max: 50, group: "Commissions", scope: "tenant", description: "Baseline revenue-share commission for newly approved affiliates." },
    { key: "cookie_attribution_days", label: "Attribution Cookie Window", type: "number", defaultValue: "30", unit: "days", min: 1, max: 180, group: "Attribution", scope: "global", description: "Days after referral click during which signups are attributed." },
    { key: "min_payout_balance_usd", label: "Minimum Affiliate Payout", type: "number", defaultValue: "100", unit: "USD", min: 10, max: 5000, group: "Commissions", scope: "tenant", description: "Minimum accrued balance before withdrawal request unlocks." },
  ],
  marketing: [
    { key: "daily_send_cap", label: "Daily Email/SMS Send Cap", type: "number", defaultValue: "25000", unit: "msgs", min: 100, max: 1000000, group: "Quotas & Rate Limits", scope: "tenant", description: "Rate cap enforced before billing overage applies." },
    { key: "quiet_hours_enforced", label: "Enforce Recipient Quiet Hours", type: "toggle", defaultValue: "true", group: "Deliverability & Consent", scope: "global", description: "Pause outbound SMS/push between 21:00 and 08:00 local time." },
    { key: "suppression_sync", label: "Global Suppression Sync", type: "toggle", defaultValue: "true", group: "Deliverability & Consent", scope: "module", description: "Sync unsubscribes and bounce lists into platform consent ledger." },
  ],
  crm: [
    { key: "lead_scoring_enabled", label: "Automated Lead Scoring", type: "toggle", defaultValue: "true", group: "Pipeline", scope: "module", description: "Score incoming leads based on signup and checkout signals." },
    { key: "stale_deal_alert_days", label: "Stale Deal Alert Threshold", type: "number", defaultValue: "7", unit: "days", min: 1, max: 60, group: "Pipeline", scope: "tenant", description: "Flag active CRM deals without logged outreach past this threshold." },
    { key: "round_robin_assignment", label: "Round-Robin Lead Assignment", type: "toggle", defaultValue: "true", group: "Assignment", scope: "tenant", description: "Distribute new leads evenly across active account reps." },
  ],
  "battle-arena": [
    { key: "max_concurrent_battles", label: "Max Concurrent Battles", type: "number", defaultValue: "250", min: 1, max: 5000, group: "Capacity & Risk", scope: "tenant", description: "Ceiling on simultaneously live tournament and arena instances." },
    { key: "max_entry_fee_usd", label: "Max Entry Fee Cap", type: "number", defaultValue: "1000", unit: "USD", min: 0, max: 25000, group: "Capacity & Risk", scope: "global", description: "Maximum permitted trader buy-in for hosted battles." },
    { key: "fair_play_auto_flag", label: "Fair-Play Wash Detection", type: "toggle", defaultValue: "true", group: "Integrity", scope: "module", description: "Auto-flag correlated entries and mirror trading across squads." },
    { key: "escrow_settlement_delay_min", label: "Escrow Settlement Delay", type: "number", defaultValue: "15", unit: "min", min: 0, max: 1440, group: "Integrity", scope: "global", description: "Hold window after battle end to complete fair-play verification." },
  ],
  accounting: [
    { key: "fiscal_year_start_month", label: "Fiscal Year Start Month", type: "select", defaultValue: "January", options: ["January", "April", "July", "October"], group: "Ledger Policy", scope: "tenant", description: "Anchor month for annual P&L and reconciliation periods." },
    { key: "auto_bank_reconcile", label: "Daily Auto-Reconciliation", type: "toggle", defaultValue: "true", group: "Reconciliation", scope: "module", description: "Match settlement processor batches against internal ledger nightly." },
    { key: "variance_alert_usd", label: "Variance Escalation Threshold", type: "number", defaultValue: "250", unit: "USD", min: 0, max: 50000, group: "Reconciliation", scope: "global", description: "Flag unmatched bank reconciliation deltas exceeding this amount." },
  ],
  kyc: [
    { key: "liveness_required", label: "Biometric Liveness Check", type: "toggle", defaultValue: "true", group: "Verification Policy", scope: "global", description: "Require video/selfie liveness during identity onboarding." },
    { key: "sanctions_rescreen_hours", label: "Sanctions Rescreen Cadence", type: "number", defaultValue: "24", unit: "h", min: 1, max: 720, group: "AML Monitoring", scope: "global", description: "Interval between automated PEP/OFAC watchlist refreshes." },
    { key: "str_sla_hours", label: "STR Escalation SLA", type: "number", defaultValue: "48", unit: "h", min: 4, max: 168, group: "AML Monitoring", scope: "tenant", description: "Maximum triage window before STR regulatory escalation." },
  ],
  audit: [
    { key: "log_granularity", label: "Audit Logging Level", type: "select", defaultValue: "standard", options: ["minimal", "standard", "verbose"], group: "Capture Policy", scope: "tenant", description: "Granularity of immutable operator and system audit events." },
    { key: "include_payload_diff", label: "Capture Before/After Diffs", type: "toggle", defaultValue: "true", group: "Capture Policy", scope: "global", description: "Attach structured before/after state diffs on mutating actions." },
    { key: "retention_days", label: "Tenant Audit Retention", type: "select", defaultValue: "1095", options: ["365", "730", "1095", "2555"], unit: "days", group: "Storage", scope: "tenant", description: "Number of days tenant audit logs remain immediately searchable." },
  ],
  ai: [
    { key: "daily_token_quota_k", label: "Tenant Daily Token Quota", type: "number", defaultValue: "500", unit: "K", min: 10, max: 50000, group: "Quotas", scope: "global", description: "Default daily AI insight generation budget per firm." },
    { key: "confidence_floor", label: "Risk Signal Confidence Floor", type: "select", defaultValue: "0.80", options: ["0.70", "0.75", "0.80", "0.85", "0.90"], group: "Model Governance", scope: "module", description: "Minimum model confidence before surfacing automated anomaly alerts." },
    { key: "pii_redaction", label: "Strict PII Redaction", type: "toggle", defaultValue: "true", group: "Model Governance", scope: "global", description: "Strip trader emails and document IDs before prompt dispatch." },
  ],
  pendings: [
    { key: "escalation_after_hours", label: "Queue Escalation Threshold", type: "number", defaultValue: "24", unit: "h", min: 1, max: 168, group: "Queue SLA", scope: "tenant", description: "Age at which pending items trigger supervisor escalation alerts." },
    { key: "bulk_approve_enabled", label: "Allow Bulk Approvals", type: "toggle", defaultValue: "true", group: "Workflow", scope: "module", description: "Enable multi-select batch approval for low-risk pending items." },
    { key: "digest_cadence_hours", label: "Digest Reminder Cadence", type: "select", defaultValue: "12", options: ["4", "8", "12", "24"], unit: "h", group: "Queue SLA", scope: "tenant", description: "Frequency of unread queue summary notifications." },
  ],
  economics: [
    { key: "exposure_var_limit_usd", label: "Firm Exposure VaR Cap", type: "number", defaultValue: "250000", unit: "USD", min: 10000, max: 50000000, group: "Risk Limits", scope: "global", description: "Alert threshold for aggregate live funded capital at risk." },
    { key: "stress_shock_sigma", label: "Stress Test Shock", type: "select", defaultValue: "3", options: ["2", "3", "4", "5"], unit: "sigma", group: "Risk Limits", scope: "module", description: "Default standard deviation shock for exposure stress tests." },
    { key: "cohort_attribution_mode", label: "Cohort Attribution Model", type: "select", defaultValue: "first_touch", options: ["first_touch", "last_touch", "weighted"], group: "Attribution", scope: "tenant", description: "Attribution rule used for marketing ROI vs payout ratios." },
  ],
  integrations: [
    { key: "webhook_max_retries", label: "Webhook Max Retries", type: "number", defaultValue: "5", min: 0, max: 20, group: "Webhooks", scope: "global", description: "Retry attempts with exponential backoff before moving to dead-letter." },
    { key: "require_dry_run_probe", label: "Require Dry-Run Probe on Save", type: "toggle", defaultValue: "true", group: "Security", scope: "global", description: "Block saving new external credentials until a live probe succeeds." },
    { key: "sync_interval_sec", label: "Connector Health Probe Cadence", type: "number", defaultValue: "120", unit: "sec", min: 30, max: 1800, group: "Security", scope: "module", description: "Interval between automated integration health checks." },
  ],
  compliance: [
    { key: "legal_hold_immutable", label: "Lock Legal Hold Records", type: "toggle", defaultValue: "true", group: "Governance", scope: "global", description: "Prevent tenant-side purge while a legal hold case is open." },
    { key: "str_draft_approval_required", label: "Require Sign-Off Before STR Filing", type: "toggle", defaultValue: "true", group: "Workflow", scope: "tenant", description: "Require Compliance Officer review before transmitting STR filings." },
    { key: "deadline_alert_days", label: "Regulatory Deadline Warning", type: "number", defaultValue: "7", unit: "days", min: 1, max: 60, group: "Workflow", scope: "tenant", description: "Lead time for upcoming filing deadline reminders." },
  ],
  notifications: [
    { key: "digest_window_min", label: "Batch Digest Window", type: "number", defaultValue: "15", unit: "min", min: 1, max: 1440, group: "Delivery", scope: "tenant", description: "Collapse duplicate non-critical alerts inside this window." },
    { key: "email_escalation_enabled", label: "Email Escalation Fallback", type: "toggle", defaultValue: "true", group: "Channels", scope: "module", description: "Send email copy if critical in-app alerts remain unread past SLA." },
    { key: "push_quiet_hours", label: "Mute Non-Critical Overnight Push", type: "toggle", defaultValue: "true", group: "Channels", scope: "tenant", description: "Suppress info/warning push alerts during operator quiet hours." },
  ],
  "ai-copilot": [
    { key: "require_confirm_mutations", label: "Confirm Before Executing Tasks", type: "toggle", defaultValue: "true", group: "Safety Guardrails", scope: "global", description: "Require explicit operator confirmation before mutating store records." },
    { key: "secret_redaction_enabled", label: "Mask Secrets in Prompt History", type: "toggle", defaultValue: "true", group: "Safety Guardrails", scope: "global", description: "Automatically redact API keys, tokens, and PII in copilot logs." },
    { key: "max_history_turns", label: "Retained Conversation Turns", type: "number", defaultValue: "25", min: 5, max: 100, group: "Workspace", scope: "tenant", description: "Number of recent prompt/response turns retained per session." },
  ],
  "team-roles": [
    { key: "max_custom_roles_per_tenant", label: "Max Custom Roles per Firm", type: "number", defaultValue: "20", min: 1, max: 100, group: "RBAC Governance", scope: "global", description: "Maximum number of custom firm-level role templates a tenant can define." },
    { key: "enforce_staff_mfa", label: "Enforce MFA for Firm Staff", type: "toggle", defaultValue: "true", group: "Access Security", scope: "tenant", description: "Require multi-factor authentication for all prop-admin staff operators." },
    { key: "invite_expiry_hours", label: "Staff Invite Expiry", type: "number", defaultValue: "72", unit: "h", min: 12, max: 336, group: "Access Security", scope: "tenant", description: "Hours before an unaccepted staff invitation link expires." },
    { key: "allow_role_clone_from_template", label: "Allow Cloning Platform Templates", type: "toggle", defaultValue: "true", group: "RBAC Governance", scope: "module", description: "Allow firms to instantiate roles directly from platform-curated templates." },
  ],
  "self-service": [
    { key: "journal_enabled", label: "Trading Journal Enabled", type: "toggle", defaultValue: "true", group: "Trader Tools", scope: "tenant", description: "Expose personal trade journaling and note-taking inside the Trader Portal." },
    { key: "economic_calendar_enabled", label: "Economic Calendar Enabled", type: "toggle", defaultValue: "true", group: "Trader Tools", scope: "tenant", description: "Surface high-impact macro news events and countdowns to traders." },
    { key: "risk_calculator_default_pct", label: "Default Risk-per-Trade Hint", type: "number", defaultValue: "1", unit: "%", min: 0.1, max: 5, group: "Trader Tools", scope: "tenant", description: "Pre-filled risk percentage used in the position size calculator." },
    { key: "onboarding_checklist_required", label: "Require Onboarding Checklist", type: "toggle", defaultValue: "false", group: "Experience", scope: "module", description: "Require traders to acknowledge rule summaries before placing first trades." },
  ],
  "checkout-payments": [
    { key: "failover_routing_enabled", label: "Automatic PSP Failover", type: "toggle", defaultValue: "true", group: "Routing & Resilience", scope: "global", description: "Automatically retry declined card checkouts via secondary PSP rail." },
    { key: "rolling_reserve_pct", label: "Default Rolling Reserve", type: "number", defaultValue: "5", unit: "%", min: 0, max: 30, group: "Risk & Reserves", scope: "global", description: "Default percentage held in rolling reserve against chargebacks." },
    { key: "vamp_alert_ratio_pct", label: "VAMP Alert Ratio", type: "number", defaultValue: "0.9", unit: "%", min: 0.2, max: 2.5, group: "Risk & Reserves", scope: "global", description: "Trigger compliance warning when dispute ratio approaches threshold." },
    { key: "crypto_checkout_enabled", label: "Enable Crypto Checkout Rail", type: "toggle", defaultValue: "true", group: "Payment Methods", scope: "tenant", description: "Offer stablecoin/crypto checkout options alongside cards and wires." },
  ],
  "web-terminal": [
    { key: "max_orders_per_min", label: "Max Orders per Minute", type: "number", defaultValue: "60", min: 5, max: 600, group: "Execution Guardrails", scope: "tenant", description: "Rate-limit rapid-fire order submissions per trader session." },
    { key: "one_click_trading_enabled", label: "Allow One-Click Trading", type: "toggle", defaultValue: "true", group: "Execution Guardrails", scope: "tenant", description: "Let traders submit market orders without a confirmation modal." },
    { key: "max_concurrent_sessions", label: "Max Concurrent Terminal Sessions", type: "number", defaultValue: "3", min: 1, max: 10, group: "Connectivity", scope: "global", description: "Hard ceiling on simultaneous active web terminal browser tabs." },
    { key: "heartbeat_timeout_sec", label: "Bridge Heartbeat Timeout", type: "number", defaultValue: "15", unit: "sec", min: 5, max: 120, group: "Connectivity", scope: "global", description: "Show reconnect banner when bridge telemetry pauses beyond this window." },
  ],
  certificates: [
    { key: "qr_verification_enabled", label: "Public QR Verification", type: "toggle", defaultValue: "true", group: "Attestation", scope: "global", description: "Embed tamper-evident QR verification links on issued PDF certificates." },
    { key: "public_track_record_opt_in", label: "Default Track Record Visibility", type: "select", defaultValue: "private", options: ["private", "unlisted", "public"], group: "Attestation", scope: "tenant", description: "Default sharing mode for newly generated trader performance records." },
    { key: "auto_issue_on_payout", label: "Auto-Issue Payout Certificates", type: "toggle", defaultValue: "true", group: "Automation", scope: "tenant", description: "Automatically generate a branded certificate when payouts settle." },
    { key: "signature_label", label: "Signatory Title", type: "text", defaultValue: "Head of Funding Operations", group: "Branding", scope: "tenant", description: "Printed signatory caption rendered on exported certificates." },
  ],
  "mobile-app": [
    { key: "min_supported_ios_version", label: "Minimum iOS Version", type: "text", defaultValue: "3.2.0", group: "Release Policy", scope: "global", description: "Clients older than this version receive a mandatory upgrade prompt." },
    { key: "min_supported_android_version", label: "Minimum Android Version", type: "text", defaultValue: "3.2.0", group: "Release Policy", scope: "global", description: "Minimum Android app build allowed to connect to production APIs." },
    { key: "push_marketing_cap_per_day", label: "Daily Push Notification Cap", type: "number", defaultValue: "3", unit: "msgs", min: 0, max: 20, group: "Engagement", scope: "tenant", description: "Maximum promotional push messages sent per trader per day." },
    { key: "biometric_login_required", label: "Require Biometric Unlock", type: "toggle", defaultValue: "true", group: "Security", scope: "tenant", description: "Prompt FaceID/TouchID when resuming backgrounded mobile sessions." },
  ],
  "trader-marketplace": [
    { key: "bundle_discount_cap_pct", label: "Max Bundle Discount Cap", type: "number", defaultValue: "35", unit: "%", min: 0, max: 80, group: "Merchandising", scope: "tenant", description: "Ceiling on stacked promotional discounts for challenge bundles." },
    { key: "appeals_window_days", label: "Appeal Submission Window", type: "number", defaultValue: "7", unit: "days", min: 1, max: 30, group: "Community & Appeals", scope: "tenant", description: "Days after a breach during which traders may file an appeal." },
    { key: "community_profanity_filter", label: "Automated Moderation Filter", type: "toggle", defaultValue: "true", group: "Community & Appeals", scope: "global", description: "Hold flagged community posts for moderator review before publishing." },
    { key: "loyalty_points_enabled", label: "Loyalty Rewards Enabled", type: "toggle", defaultValue: "true", group: "Merchandising", scope: "module", description: "Award redeemable points on completed challenges and verified streaks." },
  ],
  "channels-resellers": [
    { key: "max_sub_brands_per_group", label: "Max Brands per Holding Group", type: "number", defaultValue: "10", min: 1, max: 50, group: "Hierarchy", scope: "global", description: "Maximum tenant brands linked under a single parent holding group." },
    { key: "reseller_rev_share_pct", label: "Default Reseller Rev-Share", type: "number", defaultValue: "15", unit: "%", min: 0, max: 60, group: "Commercial Terms", scope: "global", description: "Baseline agency/reseller share applied to new partner agreements." },
    { key: "quote_validity_days", label: "Deal Desk Quote Validity", type: "number", defaultValue: "30", unit: "days", min: 7, max: 180, group: "Commercial Terms", scope: "global", description: "Expiration window for approved enterprise deal desk quotes." },
    { key: "white_label_billing_rollup", label: "Consolidated Group Invoicing", type: "toggle", defaultValue: "false", group: "Hierarchy", scope: "tenant", description: "Aggregate invoices from child brands onto the parent holding account." },
  ],
  "developer-api": [
    { key: "default_rate_limit_rpm", label: "Default Rate Limit", type: "number", defaultValue: "120", unit: "req/min", min: 10, max: 10000, group: "Rate Limiting", scope: "tenant", description: "Requests per minute permitted per tenant API key before throttling." },
    { key: "key_rotation_reminder_days", label: "Key Rotation Reminder", type: "number", defaultValue: "90", unit: "days", min: 30, max: 365, group: "Security", scope: "global", description: "Notify operators when active API keys approach rotation age." },
    { key: "webhook_signing_required", label: "Enforce HMAC Webhook Signing", type: "toggle", defaultValue: "true", group: "Webhooks", scope: "global", description: "Sign all outbound webhook payloads with SHA-256 HMAC headers." },
    { key: "webhook_timeout_sec", label: "Webhook Delivery Timeout", type: "number", defaultValue: "10", unit: "sec", min: 2, max: 30, group: "Webhooks", scope: "global", description: "Request timeout before marking a webhook delivery attempt failed." },
  ],
  "market-data": [
    { key: "redistribution_audit_mode", label: "Redistribution Audit Logging", type: "select", defaultValue: "strict", options: ["standard", "strict"], group: "Exchange Compliance", scope: "global", description: "Capture subscriber-level entitlement records for CME/OPRA audits." },
    { key: "corporate_actions_auto_adjust", label: "Auto-Apply Corporate Actions", type: "toggle", defaultValue: "true", group: "Feeds", scope: "global", description: "Automatically ingest splits and dividend adjustments for equities." },
    { key: "market_halt_propagation_sec", label: "Halt Propagation Target", type: "number", defaultValue: "2", unit: "sec", min: 1, max: 30, group: "Feeds", scope: "global", description: "Target latency to mirror exchange symbol halts across bridges." },
    { key: "max_subscribed_symbols", label: "Max Subscribed Symbols", type: "number", defaultValue: "500", min: 10, max: 5000, group: "Metering", scope: "tenant", description: "Per-tenant cap on active streaming market data instruments." },
  ],
  "crypto-treasury": [
    { key: "hot_wallet_sweep_threshold_usd", label: "Hot Wallet Auto-Sweep Cap", type: "number", defaultValue: "100000", unit: "USD", min: 5000, max: 5000000, group: "MPC Custody", scope: "global", description: "Automatically sweep excess hot wallet liquidity to cold MPC vault." },
    { key: "kyt_risk_score_hold", label: "KYT Hold Risk Score", type: "number", defaultValue: "70", min: 10, max: 100, group: "KYT Screening", scope: "global", description: "Pause deposits or payouts whose wallet KYT score exceeds threshold." },
    { key: "mpc_approval_quorum", label: "Treasury Sweep Quorum", type: "select", defaultValue: "3", options: ["2", "3", "4"], group: "MPC Custody", scope: "global", description: "Required MPC signer approvals for outbound cold-vault transfers." },
    { key: "sanctions_block_strict", label: "Hard-Block Sanctioned Clusters", type: "toggle", defaultValue: "true", group: "KYT Screening", scope: "global", description: "Reject transactions linked to OFAC or EU-sanctioned wallet clusters." },
  ],
  "sandbox-staging": [
    { key: "sandbox_ttl_days", label: "Default Sandbox TTL", type: "number", defaultValue: "14", unit: "days", min: 1, max: 90, group: "Environments", scope: "tenant", description: "Auto-archive idle staging sandboxes after this retention window." },
    { key: "default_release_ring", label: "Default Release Ring", type: "select", defaultValue: "stable", options: ["canary", "stable", "pinned"], group: "Release Rings", scope: "tenant", description: "Target UI/API rollout ring for newly provisioned tenant environments." },
    { key: "drift_check_interval_hours", label: "Blueprint Drift Check Cadence", type: "number", defaultValue: "6", unit: "h", min: 1, max: 72, group: "Blueprints", scope: "global", description: "Frequency of automated config drift comparison against golden blueprints." },
    { key: "auto_mask_pii_on_clone", label: "Mask PII in Sandbox Clones", type: "toggle", defaultValue: "true", group: "Environments", scope: "global", description: "Anonymize trader emails and payment identifiers when cloning data." },
  ],
  "billing-invoicing": [
    { key: "dunning_grace_days", label: "Dunning Grace Period", type: "number", defaultValue: "7", unit: "days", min: 0, max: 45, group: "Dunning & Collections", scope: "global", description: "Days past due before initiating automated soft-lock escalation." },
    { key: "soft_lock_after_days", label: "Soft-Lock Escalation Day", type: "number", defaultValue: "14", unit: "days", min: 3, max: 60, group: "Dunning & Collections", scope: "global", description: "Days overdue before restricting new tenant checkouts and invites." },
    { key: "usage_billing_enabled", label: "Metered Usage Billing", type: "toggle", defaultValue: "true", group: "Plans & Pricing", scope: "tenant", description: "Bill send-based messaging and API overages on monthly invoices." },
    { key: "default_rev_share_pct", label: "Baseline GMV Rev-Share", type: "number", defaultValue: "4", unit: "%", min: 0, max: 25, group: "Plans & Pricing", scope: "global", description: "Standard platform revenue-share rate applied to eligible firm GMV." },
  ],
  "fraud-shield": [
    { key: "consortium_sharing_mode", label: "Consortium Signal Sharing", type: "select", defaultValue: "hashed_bidir", options: ["off", "read_only", "hashed_bidir"], group: "Consortium", scope: "global", description: "Participate in privacy-preserving hashed cross-tenant fraud alerts." },
    { key: "toxic_flow_latency_ms", label: "Latency Arb Detection Window", type: "number", defaultValue: "250", unit: "ms", min: 25, max: 5000, group: "Radar", scope: "global", description: "Flag accounts exhibiting repeated sub-window latency arbitrage fills." },
    { key: "geo_fence_enforced", label: "Enforce Jurisdiction Geo-Fence", type: "toggle", defaultValue: "true", group: "Compliance", scope: "tenant", description: "Block onboarding and checkout traffic from restricted jurisdictions." },
    { key: "auto_escalate_score", label: "Auto-Escalate Abuse Score", type: "number", defaultValue: "85", min: 40, max: 100, group: "Radar", scope: "global", description: "Automatically open a platform compliance review past this score." },
  ],
};

export function getModuleParamSchema(moduleId: string, moduleName: string): ModuleParamSpec[] {
  return (
    MODULE_SCHEMAS[moduleId] ?? [
      {
        key: `${moduleId}_enabled`,
        label: `${moduleName} Enabled`,
        type: "toggle",
        defaultValue: "true",
        group: "General",
        scope: "module",
        description: `Master toggle controlling ${moduleName} availability across subscribed tenants.`,
      },
      {
        key: `${moduleId}_sync_interval_sec`,
        label: "Telemetry Sync Interval",
        type: "number",
        defaultValue: "60",
        unit: "sec",
        min: 10,
        max: 3600,
        group: "General",
        scope: "global",
        description: `Polling/heartbeat cadence for ${moduleName} background workers.`,
      },
      {
        key: `${moduleId}_audit_level`,
        label: "Audit Logging Level",
        type: "select",
        defaultValue: "standard",
        options: ["minimal", "standard", "verbose"],
        group: "General",
        scope: "tenant",
        description: `Granularity of immutable audit events emitted by ${moduleName}.`,
      },
    ]
  );
}

export function resolveModuleParams(
  moduleId: string,
  moduleName: string,
  scopeTenantId: string,
  storeMap: Record<string, ModuleSettingsOverride>,
): {
  params: ResolvedModuleParam[];
  savedAt: string | null;
  savedBy: string | null;
  hasScopeOverride: boolean;
  globalUpdatedAt: string | null;
} {
  const schema = getModuleParamSchema(moduleId, moduleName);
  const globalOverride = storeMap[`${moduleId}:global`];
  const isGlobalScope = scopeTenantId === "global" || isPlatformKernelModule(moduleId);
  const tenantOverride = isGlobalScope ? undefined : storeMap[`${moduleId}:${scopeTenantId}`];

  const params: ResolvedModuleParam[] = schema.map((spec) => {
    const hasGlobal =
      globalOverride !== undefined &&
      Object.prototype.hasOwnProperty.call(globalOverride.values, spec.key);
    const hasTenant =
      tenantOverride !== undefined &&
      Object.prototype.hasOwnProperty.call(tenantOverride.values, spec.key);

    const globalVal = hasGlobal ? String(globalOverride.values[spec.key]) : spec.defaultValue;
    const inheritedValue = isGlobalScope ? spec.defaultValue : globalVal;

    if (!isGlobalScope && hasTenant) {
      return {
        ...spec,
        value: String(tenantOverride.values[spec.key]),
        inheritedValue,
        source: "tenant_override",
      };
    }

    if (hasGlobal) {
      return {
        ...spec,
        value: globalVal,
        inheritedValue: isGlobalScope ? spec.defaultValue : globalVal,
        source: isGlobalScope ? "global_override" : "inherited_global",
      };
    }

    return {
      ...spec,
      value: spec.defaultValue,
      inheritedValue: spec.defaultValue,
      source: "factory",
    };
  });

  const activeOverride = isGlobalScope ? globalOverride : tenantOverride;

  return {
    params,
    savedAt: activeOverride?.updatedAt ?? null,
    savedBy: activeOverride?.updatedBy ?? null,
    hasScopeOverride: Boolean(activeOverride),
    globalUpdatedAt: globalOverride?.updatedAt ?? null,
  };
}

export function validateModuleParamValue(
  spec: ModuleParamSpec,
  rawValue: string,
): string | null {
  if (spec.type === "toggle") {
    return rawValue === "true" || rawValue === "false"
      ? null
      : "Toggle value must be true or false.";
  }

  if (spec.type === "select") {
    if (!spec.options || spec.options.length === 0) return null;
    return spec.options.includes(rawValue)
      ? null
      : `Choose one of: ${spec.options.join(", ")}.`;
  }

  if (spec.type === "number") {
    if (rawValue.trim() === "") return "Enter a numeric value.";
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return "Must be a valid number.";
    if (spec.min !== undefined && parsed < spec.min) {
      return `Must be at least ${spec.min}${spec.unit ? ` ${spec.unit}` : ""}.`;
    }
    if (spec.max !== undefined && parsed > spec.max) {
      return `Must be at most ${spec.max}${spec.unit ? ` ${spec.unit}` : ""}.`;
    }
    return null;
  }

  if (rawValue.trim() === "") {
    return "Value cannot be empty.";
  }

  return null;
}

export function getModuleDependents(
  moduleId: string,
  allModules: FrontendModule[],
): FrontendModule[] {
  return allModules.filter(
    (mod) =>
      mod.manifest.id !== moduleId &&
      Array.isArray(mod.manifest.dependencies) &&
      mod.manifest.dependencies.includes(moduleId),
  );
}
