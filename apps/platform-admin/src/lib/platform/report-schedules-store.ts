"use client";

/**
 * Scheduled Reports Store (v2) — Institutional Multi-Domain PFaaS Reporting Engine.
 *
 * Covers 7 operational & regulatory domains with 25 built-in report blueprints,
 * multi-channel delivery (Email, S3/GCS, SFTP, Webhook, Slack/Discord), tenant
 * scoping, lookback windows, PII masking & encryption governance, run history
 * with failure diagnostics & retry, and strict input validation.
 */

import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export type ScheduleCategory =
  | "treasury"
  | "payouts"
  | "risk"
  | "compliance"
  | "trading_infra"
  | "tenants_growth"
  | "api_usage";

export type DeliveryChannel = "email" | "s3" | "sftp" | "webhook" | "slack";

export type ReportFormat = "CSV" | "PDF" | "PDF + CSV" | "XLSX" | "JSON" | "Parquet";

export type LookbackWindow =
  | "last_24h"
  | "last_7d"
  | "mtd"
  | "prior_month"
  | "prior_quarter"
  | "ytd";

export type ReportSourceViewId =
  | "platform-analytics"
  | "compliance-reports"
  | "platform-financials"
  | "payout-ledger"
  | "risk-engine"
  | "sla-monitoring"
  | "usage-metering"
  | "api-analytics"
  | "residency-report";

export const ALL_SCHEDULE_CATEGORIES: ReadonlyArray<ScheduleCategory> = [
  "treasury",
  "payouts",
  "risk",
  "compliance",
  "trading_infra",
  "tenants_growth",
  "api_usage",
] as const;

export const SCHEDULE_CATEGORY_META: Record<
  ScheduleCategory,
  { label: string; shortLabel: string; description: string }
> = {
  treasury: {
    label: "Treasury & Billing",
    shortLabel: "Treasury",
    description: "MRR/ARR, dunning, VAMP reserves, vendor AP, tax & FX settlement.",
  },
  payouts: {
    label: "Payouts & Liability",
    shortLabel: "Payouts",
    description: "Reconciliation, profit splits, compliance holds, and crypto wallets.",
  },
  risk: {
    label: "Risk & Integrity",
    shortLabel: "Risk",
    description: "A/B-book exposure, abuse consortium signals, and battle escrow.",
  },
  compliance: {
    label: "Compliance & Audit",
    shortLabel: "Compliance",
    description: "KYC/AML/KYT, SOC 2 privileged access, GDPR residency, and archives.",
  },
  trading_infra: {
    label: "Trading Infra & SLA",
    shortLabel: "Infra & SLA",
    description: "Uptime, LP bridges, exchange metering, clearing, and DR readiness.",
  },
  tenants_growth: {
    label: "Tenants & Growth",
    shortLabel: "Growth",
    description: "Churn/NRR cohorts, challenge funnels, and board KPI packs.",
  },
  api_usage: {
    label: "API & Usage Metering",
    shortLabel: "API & Usage",
    description: "Tenant overages, send-based billing, messaging & AI quota logs.",
  },
};

export const ALL_DELIVERY_CHANNELS: ReadonlyArray<DeliveryChannel> = [
  "email",
  "s3",
  "sftp",
  "webhook",
  "slack",
] as const;

export const DELIVERY_CHANNEL_LABELS: Record<DeliveryChannel, string> = {
  email: "Email",
  s3: "S3 / GCS",
  sftp: "SFTP",
  webhook: "Webhook",
  slack: "Slack / Discord",
};

export const LOOKBACK_LABELS: Record<LookbackWindow, string> = {
  last_24h: "Last 24 Hours",
  last_7d: "Last 7 Days",
  mtd: "Month-to-Date",
  prior_month: "Prior Month",
  prior_quarter: "Prior Quarter",
  ytd: "Year-to-Date",
};

export const TIMEZONE_OPTIONS: ReadonlyArray<string> = [
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
] as const;

export const FREQUENCY_OPTIONS: ReadonlyArray<string> = [
  "Hourly (top of hour)",
  "Daily 06:00 UTC",
  "Daily 23:00 UTC",
  "Weekly (Mon 07:00 UTC)",
  "Weekly (Fri 18:00 UTC)",
  "Monthly (1st 08:00 UTC)",
  "Monthly (EOM 23:59 UTC)",
  "Quarterly (1st 09:00 UTC)",
  "Custom Cron",
] as const;

export const FORMAT_OPTIONS: ReadonlyArray<ReportFormat> = [
  "CSV",
  "PDF",
  "PDF + CSV",
  "XLSX",
  "JSON",
  "Parquet",
] as const;

export const RETENTION_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 30, label: "30 days (Ops)" },
  { value: 90, label: "90 days (Standard)" },
  { value: 365, label: "1 year (Finance)" },
  { value: 2555, label: "7 years (Regulatory)" },
] as const;

export interface TenantScope {
  mode: "all" | "specific" | "tier";
  tenantIds?: string[];
  tier?: "Enterprise" | "Growth" | "Starter";
}

export interface DeliveryConfig {
  channels: DeliveryChannel[];
  s3Uri?: string;
  sftpTarget?: string;
  webhookUrl?: string;
  slackChannel?: string;
}

export interface ReportRunRecord {
  id: string;
  scheduleId: string;
  scheduleName: string;
  triggeredAt: string;
  trigger: "scheduled" | "manual" | "retry";
  triggeredBy: string;
  status: "delivered" | "failed" | "partial";
  format: ReportFormat;
  channels: DeliveryChannel[];
  rowCount: number;
  fileSizeKb: number;
  durationMs: number;
  checksum: string;
  errorMessage?: string;
}

export interface ReportBlueprint {
  id: string;
  name: string;
  category: ScheduleCategory;
  description: string;
  defaultFrequency: string;
  defaultFormat: ReportFormat;
  defaultLookback: LookbackWindow;
  recommendedChannels: DeliveryChannel[];
  piiSensitive: boolean;
  regulatoryRetentionDays: number;
  sourceViewId: ReportSourceViewId;
  columns: string[];
  sampleRows: Array<Record<string, string | number>>;
}

export interface ReportSchedule {
  id: string;
  blueprintId: string;
  name: string;
  category: ScheduleCategory;
  frequency: string;
  cronExpression?: string;
  timezone: string;
  lookback: LookbackWindow;
  scope: TenantScope;
  recipients: string[];
  delivery: DeliveryConfig;
  format: ReportFormat;
  maskPii: boolean;
  encrypted: boolean;
  retentionDays: number;
  emptyBehavior: "send_empty" | "skip_empty";
  lastRun: string;
  nextRun: string;
  status: "active" | "paused";
  lastDelivery: "delivered" | "failed" | "pending";
  lastError?: string;
  runHistory: ReportRunRecord[];
}

export interface ScheduleInputPayload {
  blueprintId?: string;
  name: string;
  category: ScheduleCategory;
  frequency: string;
  cronExpression?: string;
  timezone?: string;
  lookback?: LookbackWindow;
  scope?: TenantScope;
  recipients: string[];
  delivery?: DeliveryConfig;
  format: ReportFormat;
  maskPii?: boolean;
  encrypted?: boolean;
  retentionDays?: number;
  emptyBehavior?: "send_empty" | "skip_empty";
}

/* ------------------------------------------------------------------ */
/* 25 Institutional PFaaS Report Blueprints Across All 7 Domains       */
/* ------------------------------------------------------------------ */

export const REPORT_BLUEPRINTS: ReadonlyArray<ReportBlueprint> = [
  // Treasury & Billing (5)
  {
    id: "rev.weekly_mrr_arr",
    name: "Weekly Revenue, MRR/ARR & Margin Digest",
    category: "treasury",
    description: "Net subscription revenue, challenge fee rev-share, gross margin by plan tier, and week-over-week MRR movement.",
    defaultFrequency: "Weekly (Mon 07:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-financials",
    columns: ["Tenant", "Plan Tier", "MRR ($)", "Rev-Share ($)", "Gross Margin (%)"],
    sampleRows: [
      { Tenant: "Alpha Capital", "Plan Tier": "Enterprise", "MRR ($)": 48500, "Rev-Share ($)": 19240, "Gross Margin (%)": 74.2 },
      { Tenant: "Beta Trading", "Plan Tier": "Growth", "MRR ($)": 22100, "Rev-Share ($)": 8450, "Gross Margin (%)": 68.5 },
      { Tenant: "Gamma Futures", "Plan Tier": "Starter", "MRR ($)": 9800, "Rev-Share ($)": 3120, "Gross Margin (%)": 61.9 },
    ],
  },
  {
    id: "billing.dunning_aging",
    name: "AR Aging, Invoices & Dunning Recovery",
    category: "treasury",
    description: "Open invoices segmented by 0–30 / 31–60 / 61+ day buckets, failed card retries, and soft-locked tenant statuses.",
    defaultFrequency: "Daily 06:00 UTC",
    defaultFormat: "XLSX",
    defaultLookback: "mtd",
    recommendedChannels: ["email", "slack"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-financials",
    columns: ["Invoice ID", "Tenant", "Bucket", "Amount ($)", "Dunning Stage"],
    sampleRows: [
      { "Invoice ID": "INV-9482", Tenant: "Delta Prop", Bucket: "31-60d", "Amount ($)": 14200, "Dunning Stage": "Final Notice" },
      { "Invoice ID": "INV-9510", Tenant: "Beta Trading", Bucket: "0-30d", "Amount ($)": 8600, "Dunning Stage": "Retry #2" },
    ],
  },
  {
    id: "treasury.vamp_reserves",
    name: "Fleet VAMP Ratio, Chargebacks & Rolling Reserves",
    category: "treasury",
    description: "Card network dispute ratios, Visa VAMP compliance thresholds, rolling reserve balances, and holdback release schedule.",
    defaultFrequency: "Weekly (Mon 07:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-financials",
    columns: ["Tenant", "Dispute Ratio (%)", "VAMP Status", "Reserve Held ($)", "Next Release"],
    sampleRows: [
      { Tenant: "Alpha Capital", "Dispute Ratio (%)": 0.42, "VAMP Status": "Healthy", "Reserve Held ($)": 118000, "Next Release": "2027-01-15" },
      { Tenant: "Gamma Futures", "Dispute Ratio (%)": 1.18, "VAMP Status": "Watch", "Reserve Held ($)": 64500, "Next Release": "2027-02-01" },
    ],
  },
  {
    id: "treasury.vendor_ap",
    name: "Vendor Payables (AP) & Provider Cost Ledger",
    category: "treasury",
    description: "Accounts payable accruals across liquidity providers, KYC vendors, market data feeds, and cloud infrastructure.",
    defaultFrequency: "Monthly (1st 08:00 UTC)",
    defaultFormat: "CSV",
    defaultLookback: "prior_month",
    recommendedChannels: ["email", "sftp"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-financials",
    columns: ["Vendor", "Category", "Accrued ($)", "Due Date", "Approval Status"],
    sampleRows: [
      { Vendor: "PrimeLP Aggregator", Category: "Liquidity", "Accrued ($)": 38400, "Due Date": "2027-01-10", "Approval Status": "Approved" },
      { Vendor: "SumSub Global", Category: "KYC", "Accrued ($)": 12950, "Due Date": "2027-01-12", "Approval Status": "Pending" },
    ],
  },
  {
    id: "tax.vat_fx_settlement",
    name: "Multi-Currency Tax, VAT/GST & FX Settlement",
    category: "treasury",
    description: "Jurisdictional VAT/GST collected, cross-currency FX conversion spreads, and regional tax filing summaries.",
    defaultFrequency: "Monthly (EOM 23:59 UTC)",
    defaultFormat: "XLSX",
    defaultLookback: "prior_month",
    recommendedChannels: ["email", "sftp", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-financials",
    columns: ["Jurisdiction", "Tax Type", "Currency", "Taxable Base", "Tax Due"],
    sampleRows: [
      { Jurisdiction: "EU-DE", "Tax Type": "VAT (19%)", Currency: "EUR", "Taxable Base": 142000, "Tax Due": 26980 },
      { Jurisdiction: "UAE", "Tax Type": "VAT (5%)", Currency: "AED", "Taxable Base": 385000, "Tax Due": 19250 },
    ],
  },

  // Payouts & Liability (4)
  {
    id: "payouts.daily_recon",
    name: "Daily Payout Reconciliation & Bank/Crypto Ledger",
    category: "payouts",
    description: "End-of-day matching between approved payout requests, banking/crypto rail settlements, and ledger variances.",
    defaultFrequency: "Daily 23:00 UTC",
    defaultFormat: "CSV",
    defaultLookback: "last_24h",
    recommendedChannels: ["email", "sftp", "s3"],
    piiSensitive: true,
    regulatoryRetentionDays: 2555,
    sourceViewId: "payout-ledger",
    columns: ["Payout ID", "Tenant", "Rail", "Amount ($)", "Recon State"],
    sampleRows: [
      { "Payout ID": "PO-77412", Tenant: "Alpha Capital", Rail: "USDT TRC-20", "Amount ($)": 4250, "Recon State": "Matched" },
      { "Payout ID": "PO-77419", Tenant: "Beta Trading", Rail: "Rise Bank Wire", "Amount ($)": 9120, "Recon State": "Matched" },
      { "Payout ID": "PO-77424", Tenant: "Alpha Capital", Rail: "Deel Local", "Amount ($)": 1840, "Recon State": "Pending Tx" },
    ],
  },
  {
    id: "payouts.profit_split",
    name: "Profit-Split, Funded Liability & Stage Composition",
    category: "payouts",
    description: "Outstanding trader profit-split obligations by challenge stage, payout tier, and expected 30-day cash outflow.",
    defaultFrequency: "Weekly (Fri 18:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "payout-ledger",
    columns: ["Stage", "Funded Accounts", "Avg Split (%)", "Open Liability ($)", "30d Forecast ($)"],
    sampleRows: [
      { Stage: "2-Step Funded", "Funded Accounts": 1420, "Avg Split (%)": 84.5, "Open Liability ($)": 612400, "30d Forecast ($)": 284000 },
      { Stage: "Instant Funded", "Funded Accounts": 318, "Avg Split (%)": 78.0, "Open Liability ($)": 149200, "30d Forecast ($)": 71500 },
    ],
  },
  {
    id: "payouts.exceptions_holds",
    name: "Payout Exceptions, Compliance Holds & Anomaly Queue",
    category: "payouts",
    description: "Flagged payout requests paused for AML/KYC review, IP clustering, hedging alerts, or abnormal profit velocity.",
    defaultFrequency: "Daily 06:00 UTC",
    defaultFormat: "CSV",
    defaultLookback: "last_24h",
    recommendedChannels: ["email", "slack", "webhook"],
    piiSensitive: true,
    regulatoryRetentionDays: 365,
    sourceViewId: "payout-ledger",
    columns: ["Payout ID", "Tenant", "Hold Reason", "Amount ($)", "Age (hrs)"],
    sampleRows: [
      { "Payout ID": "PO-77388", Tenant: "Gamma Futures", "Hold Reason": "KYT Risk Score 82", "Amount ($)": 6400, "Age (hrs)": 18 },
      { "Payout ID": "PO-77394", Tenant: "Alpha Capital", "Hold Reason": "Cross-Acct Hedge", "Amount ($)": 11200, "Age (hrs)": 9 },
    ],
  },
  {
    id: "payouts.crypto_treasury",
    name: "Crypto Treasury Hot/Cold Wallet & On-Chain Liquidity",
    category: "payouts",
    description: "MPC custody balances across USDT/USDC chains, gas fee burn, settlement latency, and hot-wallet replenishment alerts.",
    defaultFrequency: "Daily 06:00 UTC",
    defaultFormat: "JSON",
    defaultLookback: "last_24h",
    recommendedChannels: ["s3", "webhook", "slack"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "payout-ledger",
    columns: ["Asset / Chain", "Hot Wallet ($)", "Cold Vault ($)", "24h Outflow ($)", "Coverage (days)"],
    sampleRows: [
      { "Asset / Chain": "USDT (TRC-20)", "Hot Wallet ($)": 412000, "Cold Vault ($)": 2850000, "24h Outflow ($)": 94500, "Coverage (days)": 4.4 },
      { "Asset / Chain": "USDC (ERC-20)", "Hot Wallet ($)": 268000, "Cold Vault ($)": 1920000, "24h Outflow ($)": 41200, "Coverage (days)": 6.5 },
    ],
  },

  // Risk & Integrity (3)
  {
    id: "risk.fleet_exposure",
    name: "EOD Fleet Risk Exposure & A/B-Book Netting",
    category: "risk",
    description: "Net directional symbol exposure across all prop firm tenants, drawdown proximity buckets, and A/B-book hedging ratio.",
    defaultFrequency: "Daily 23:00 UTC",
    defaultFormat: "Parquet",
    defaultLookback: "last_24h",
    recommendedChannels: ["s3", "email"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "risk-engine",
    columns: ["Symbol", "Net Lots", "Book Split", "VaR 99% ($)", "Near-Breach Accts"],
    sampleRows: [
      { Symbol: "XAUUSD", "Net Lots": 148.5, "Book Split": "62% A / 38% B", "VaR 99% ($)": 428000, "Near-Breach Accts": 27 },
      { Symbol: "US100", "Net Lots": -64.0, "Book Split": "45% A / 55% B", "VaR 99% ($)": 214500, "Near-Breach Accts": 14 },
    ],
  },
  {
    id: "risk.abuse_consortium",
    name: "Cross-Tenant Abuse Signals & Fraud Consortium Digest",
    category: "risk",
    description: "Device fingerprint collisions, copy-trading rings, latency arbitrage clusters, and consortium blacklist hits.",
    defaultFrequency: "Weekly (Mon 07:00 UTC)",
    defaultFormat: "PDF",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "slack"],
    piiSensitive: true,
    regulatoryRetentionDays: 365,
    sourceViewId: "risk-engine",
    columns: ["Signal Type", "Severity", "Firms Impacted", "Accounts Flagged", "Est. Loss Prevented ($)"],
    sampleRows: [
      { "Signal Type": "Cross-Firm Hedge Ring", Severity: "Critical", "Firms Impacted": 3, "Accounts Flagged": 19, "Est. Loss Prevented ($)": 84500 },
      { "Signal Type": "Tick-Scalp EA", Severity: "High", "Firms Impacted": 2, "Accounts Flagged": 42, "Est. Loss Prevented ($)": 29100 },
    ],
  },
  {
    id: "risk.battle_integrity",
    name: "Bynix Battles Escrow, Rake & Integrity Adjudication",
    category: "risk",
    description: "Tournament prize pools, PvP duel escrow balances, platform rake rev-share, and adjudicated disqualification ledger.",
    defaultFrequency: "Weekly (Fri 18:00 UTC)",
    defaultFormat: "CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "risk-engine",
    columns: ["Tenant", "Live Pools ($)", "Held Escrow ($)", "Rake Share ($)", "Disputes Open"],
    sampleRows: [
      { Tenant: "Alpha Capital", "Live Pools ($)": 18400, "Held Escrow ($)": 5200, "Rake Share ($)": 1920, "Disputes Open": 2 },
      { Tenant: "Beta Trading", "Live Pools ($)": 6200, "Held Escrow ($)": 1450, "Rake Share ($)": 610, "Disputes Open": 0 },
    ],
  },

  // Compliance & Audit (4)
  {
    id: "compliance.kyc_aml_kyt",
    name: "KYC Verification Funnel, AML Sanctions & Crypto KYT Audit",
    category: "compliance",
    description: "Pass/reject verification rates, PEP/sanctions screening hits, and crypto wallet KYT risk dispositions.",
    defaultFrequency: "Monthly (1st 08:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "prior_month",
    recommendedChannels: ["email", "s3"],
    piiSensitive: true,
    regulatoryRetentionDays: 2555,
    sourceViewId: "compliance-reports",
    columns: ["Check Type", "Submitted", "Approved (%)", "Escalated", "Provider"],
    sampleRows: [
      { "Check Type": "KYC Tier 2", Submitted: 4120, "Approved (%)": 91.4, Escalated: 118, Provider: "SumSub" },
      { "Check Type": "Crypto KYT", Submitted: 2890, "Approved (%)": 97.2, Escalated: 34, Provider: "Chainalysis" },
    ],
  },
  {
    id: "compliance.soc2_audit_trail",
    name: "SOC 2 / ISO 27001 Privileged Access & Impersonation Audit",
    category: "compliance",
    description: "Immutable digest of maker-checker approvals, View-As impersonation sessions, RBAC changes, and key rotations.",
    defaultFrequency: "Monthly (1st 08:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "prior_month",
    recommendedChannels: ["s3", "email"],
    piiSensitive: true,
    regulatoryRetentionDays: 2555,
    sourceViewId: "compliance-reports",
    columns: ["Control Area", "Events", "Approvals Required", "Exceptions", "Attestation"],
    sampleRows: [
      { "Control Area": "Tenant Impersonation", Events: 64, "Approvals Required": 64, Exceptions: 0, Attestation: "Pass" },
      { "Control Area": "API Key Rotation", Events: 18, "Approvals Required": 18, Exceptions: 0, Attestation: "Pass" },
    ],
  },
  {
    id: "compliance.gdpr_residency",
    name: "GDPR Consent, Suppression & Data Residency Attestation",
    category: "compliance",
    description: "Regional data storage mapping, marketing suppression compliance, DSAR deletion turnaround, and cross-border transfer log.",
    defaultFrequency: "Quarterly (1st 09:00 UTC)",
    defaultFormat: "PDF",
    defaultLookback: "prior_quarter",
    recommendedChannels: ["email", "s3"],
    piiSensitive: true,
    regulatoryRetentionDays: 2555,
    sourceViewId: "residency-report",
    columns: ["Region", "Tenants", "PII Location", "DSAR Avg (hrs)", "Status"],
    sampleRows: [
      { Region: "EU (Frankfurt)", Tenants: 14, "PII Location": "eu-central-1", "DSAR Avg (hrs)": 14.2, Status: "Compliant" },
      { Region: "US-East (Virginia)", Tenants: 19, "PII Location": "us-east-1", "DSAR Avg (hrs)": 11.8, Status: "Compliant" },
    ],
  },
  {
    id: "compliance.ediscovery_archive",
    name: "Cross-Tenant Regulatory Archive & Certificate Ledger",
    category: "compliance",
    description: "Issued funded certificates, revoked credentials, legal hold exports, and SHA-256 tamper-evidence manifests.",
    defaultFrequency: "Quarterly (1st 09:00 UTC)",
    defaultFormat: "JSON",
    defaultLookback: "prior_quarter",
    recommendedChannels: ["s3", "sftp"],
    piiSensitive: true,
    regulatoryRetentionDays: 2555,
    sourceViewId: "compliance-reports",
    columns: ["Archive Pack", "Tenants", "Records", "SHA-256 Verified", "Legal Holds"],
    sampleRows: [
      { "Archive Pack": "Q4-2026-CERTS", Tenants: 38, Records: 12840, "SHA-256 Verified": "100%", "Legal Holds": 2 },
    ],
  },

  // Trading Infra & SLA (4)
  {
    id: "infra.sla_uptime",
    name: "Platform SLA Uptime, Latency & Incident Post-Mortem Digest",
    category: "trading_infra",
    description: "99.9x% uptime attainment against Enterprise SLAs, p95/p99 execution latency, and incident MTTR summary.",
    defaultFrequency: "Weekly (Mon 07:00 UTC)",
    defaultFormat: "PDF",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "slack"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "sla-monitoring",
    columns: ["Service", "Uptime (%)", "p95 Latency (ms)", "Incidents", "MTTR (min)"],
    sampleRows: [
      { Service: "Execution Bridge EU", "Uptime (%)": 99.992, "p95 Latency (ms)": 42, Incidents: 0, "MTTR (min)": 0 },
      { Service: "Trader WebSocket API", "Uptime (%)": 99.971, "p95 Latency (ms)": 68, Incidents: 1, "MTTR (min)": 14 },
    ],
  },
  {
    id: "infra.bridge_telemetry",
    name: "Trading Server, LP Bridge & Sharding Capacity",
    category: "trading_infra",
    description: "MT5/cTrader/TradeLocker account-range utilization, bridge reconnect counts, and shard rebalancing recommendations.",
    defaultFrequency: "Daily 06:00 UTC",
    defaultFormat: "CSV",
    defaultLookback: "last_24h",
    recommendedChannels: ["s3", "slack"],
    piiSensitive: false,
    regulatoryRetentionDays: 90,
    sourceViewId: "sla-monitoring",
    columns: ["Cluster", "Active Accts", "Range Used (%)", "Reconnects", "Headroom"],
    sampleRows: [
      { Cluster: "MT5-EU-Shard-04", "Active Accts": 84200, "Range Used (%)": 78.4, Reconnects: 2, Headroom: "Healthy" },
      { Cluster: "cTrader-US-01", "Active Accts": 49100, "Range Used (%)": 61.2, Reconnects: 0, Headroom: "Healthy" },
    ],
  },
  {
    id: "infra.exchange_clearing",
    name: "Exchange Data Metering, OPRA & Corporate Actions Log",
    category: "trading_infra",
    description: "Billable market data subscribers, OPRA/exchange reporting counts, and processed split/dividend corporate actions.",
    defaultFrequency: "Monthly (1st 08:00 UTC)",
    defaultFormat: "XLSX",
    defaultLookback: "prior_month",
    recommendedChannels: ["email", "sftp"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "usage-metering",
    columns: ["Feed", "Active Subs", "Pro / Non-Pro", "Feed Cost ($)", "Corp Actions"],
    sampleRows: [
      { Feed: "OPRA Equities L1", "Active Subs": 1940, "Pro / Non-Pro": "180 / 1760", "Feed Cost ($)": 14800, "Corp Actions": 24 },
      { Feed: "CME Futures Top", "Active Subs": 1120, "Pro / Non-Pro": "95 / 1025", "Feed Cost ($)": 11200, "Corp Actions": 6 },
    ],
  },
  {
    id: "infra.backups_dr",
    name: "Backups, DR RPO/RTO & Release Ring Adoption",
    category: "trading_infra",
    description: "Snapshot verification status, restore drill RPO/RTO metrics, and tenant version pinning across Canary/GA/LTS rings.",
    defaultFrequency: "Weekly (Fri 18:00 UTC)",
    defaultFormat: "JSON",
    defaultLookback: "last_7d",
    recommendedChannels: ["s3", "webhook"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "sla-monitoring",
    columns: ["Region", "Last Snapshot", "RPO (min)", "RTO Drill (min)", "Ring Drift"],
    sampleRows: [
      { Region: "eu-central-1", "Last Snapshot": "Verified", "RPO (min)": 4, "RTO Drill (min)": 19, "Ring Drift": 0 },
      { Region: "us-east-1", "Last Snapshot": "Verified", "RPO (min)": 5, "RTO Drill (min)": 22, "Ring Drift": 1 },
    ],
  },

  // Tenants & Growth (3)
  {
    id: "growth.churn_retention",
    name: "Monthly Tenant Churn, NRR & Expansion Cohort",
    category: "tenants_growth",
    description: "Net dollar retention, logo churn, plan upgrades/downgrades, and at-risk tenant health scores.",
    defaultFrequency: "Monthly (1st 08:00 UTC)",
    defaultFormat: "PDF",
    defaultLookback: "prior_month",
    recommendedChannels: ["email"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "platform-analytics",
    columns: ["Cohort", "Tenants", "NRR (%)", "Logo Churn (%)", "Expansion ($)"],
    sampleRows: [
      { Cohort: "2026-Q1", Tenants: 18, "NRR (%)": 118.4, "Logo Churn (%)": 1.2, "Expansion ($)": 42000 },
      { Cohort: "2026-Q2", Tenants: 22, "NRR (%)": 112.1, "Logo Churn (%)": 2.1, "Expansion ($)": 31800 },
    ],
  },
  {
    id: "growth.challenge_funnel",
    name: "Challenge Program Pass Rates, Resets & Funded Conversion",
    category: "tenants_growth",
    description: "Phase 1 → Phase 2 → Funded conversion rates, reset purchase share, and average days to pass by program tier.",
    defaultFrequency: "Weekly (Mon 07:00 UTC)",
    defaultFormat: "PDF + CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "platform-analytics",
    columns: ["Program", "Starts", "Phase 1 Pass (%)", "Funded Conv (%)", "Avg Days"],
    sampleRows: [
      { Program: "2-Step Evaluation", Starts: 8420, "Phase 1 Pass (%)": 21.4, "Funded Conv (%)": 7.8, "Avg Days": 19.2 },
      { Program: "1-Step Express", Starts: 3190, "Phase 1 Pass (%)": 16.9, "Funded Conv (%)": 11.4, "Avg Days": 12.6 },
    ],
  },
  {
    id: "growth.board_executive",
    name: "Quarterly Board & Investor Executive KPI Pack",
    category: "tenants_growth",
    description: "Consolidated board deck metrics covering ARR, gross margin, funded payouts, risk ratios, and SLA compliance.",
    defaultFrequency: "Quarterly (1st 09:00 UTC)",
    defaultFormat: "PDF",
    defaultLookback: "prior_quarter",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 2555,
    sourceViewId: "platform-analytics",
    columns: ["KPI Metric", "Q3 Actual", "Q4 Actual", "QoQ Delta", "Target Status"],
    sampleRows: [
      { "KPI Metric": "Platform ARR", "Q3 Actual": "$12.4M", "Q4 Actual": "$14.8M", "QoQ Delta": "+19.4%", "Target Status": "Ahead" },
      { "KPI Metric": "Net Dollar Retention", "Q3 Actual": "114%", "Q4 Actual": "118%", "QoQ Delta": "+4 pts", "Target Status": "Ahead" },
    ],
  },

  // API & Usage Metering (2)
  {
    id: "usage.tenant_metering",
    name: "Daily Tenant Usage, API Calls & Overage Metering",
    category: "api_usage",
    description: "Billable API request volumes, webhook deliveries, active seat counts, and plan overage threshold breaches.",
    defaultFrequency: "Daily 06:00 UTC",
    defaultFormat: "CSV",
    defaultLookback: "last_24h",
    recommendedChannels: ["s3", "webhook"],
    piiSensitive: false,
    regulatoryRetentionDays: 90,
    sourceViewId: "api-analytics",
    columns: ["Tenant", "API Calls", "Error Rate (%)", "Seats Used", "Overage ($)"],
    sampleRows: [
      { Tenant: "Alpha Capital", "API Calls": 4820110, "Error Rate (%)": 0.08, "Seats Used": 84, "Overage ($)": 420 },
      { Tenant: "Beta Trading", "API Calls": 1912440, "Error Rate (%)": 0.14, "Seats Used": 41, "Overage ($)": 0 },
    ],
  },
  {
    id: "usage.marketing_channels",
    name: "Multi-Channel Messaging, Send-Based Billing & AI Quota",
    category: "api_usage",
    description: "Cross-tenant email/SMS/WhatsApp/push utilization, send-based invoice accruals, and AI Copilot token consumption.",
    defaultFrequency: "Weekly (Fri 18:00 UTC)",
    defaultFormat: "CSV",
    defaultLookback: "last_7d",
    recommendedChannels: ["email", "s3"],
    piiSensitive: false,
    regulatoryRetentionDays: 365,
    sourceViewId: "usage-metering",
    columns: ["Channel / Model", "Volume", "Quota Used (%)", "Billable Cost ($)", "Throttle Events"],
    sampleRows: [
      { "Channel / Model": "Email (HTML)", Volume: 1482000, "Quota Used (%)": 71.2, "Billable Cost ($)": 1185, "Throttle Events": 0 },
      { "Channel / Model": "AI Copilot Tokens", Volume: 42800000, "Quota Used (%)": 64.0, "Billable Cost ($)": 890, "Throttle Events": 3 },
    ],
  },
];

export function getBlueprintById(id: string): ReportBlueprint | undefined {
  return REPORT_BLUEPRINTS.find((b) => b.id === id);
}

/* ------------------------------------------------------------------ */
/* Helpers: Next Run, Validation, Checksums & File Payload Builder     */
/* ------------------------------------------------------------------ */

export function computeNextRunIso(frequency: string, baseDate = new Date()): string {
  const d = new Date(baseDate.getTime());
  const f = frequency.toLowerCase();
  if (f.includes("hourly")) {
    d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0);
  } else if (f.includes("daily")) {
    d.setUTCDate(d.getUTCDate() + 1);
  } else if (f.includes("weekly")) {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (f.includes("monthly")) {
    d.setUTCMonth(d.getUTCMonth() + 1, 1);
  } else if (f.includes("quarterly")) {
    d.setUTCMonth(d.getUTCMonth() + 3, 1);
  } else {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString();
}

function makeShortChecksum(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `sha256:${(h >>> 0).toString(16).padStart(8, "0")}${((h ^ 0x5f3759df) >>> 0).toString(16).padStart(8, "0")}`.slice(0, 23);
}

export function validateScheduleInput(
  input: Pick<
    ScheduleInputPayload,
    "name" | "frequency" | "cronExpression" | "recipients" | "delivery" | "scope"
  >,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.name.trim()) {
    errors.name = "Report schedule name is required.";
  }

  const channels = input.delivery?.channels ?? ["email"];
  if (channels.length === 0) {
    errors.channels = "Select at least one delivery destination.";
  }
  if (channels.includes("email")) {
    const validEmails = input.recipients.filter((r) => r.includes("@") && r.includes("."));
    if (validEmails.length === 0) {
      errors.recipients = "Provide at least one valid email address.";
    }
  }
  if (channels.includes("s3")) {
    const uri = input.delivery?.s3Uri?.trim() ?? "";
    if (!/^(s3|gs):\/\/[^\s/]+/i.test(uri)) {
      errors.s3Uri = "Enter a valid s3:// or gs:// bucket URI.";
    }
  }
  if (channels.includes("sftp")) {
    const target = input.delivery?.sftpTarget?.trim() ?? "";
    if (!target || target.length < 5) {
      errors.sftpTarget = "Enter an SFTP host and path (e.g. sftp.bank.example:/recon).";
    }
  }
  if (channels.includes("webhook")) {
    const url = input.delivery?.webhookUrl?.trim() ?? "";
    if (!/^https:\/\/[^\s]+/i.test(url)) {
      errors.webhookUrl = "Webhook URL must start with https://";
    }
  }
  if (channels.includes("slack")) {
    const ch = input.delivery?.slackChannel?.trim() ?? "";
    if (!ch.startsWith("#") || ch.length < 2) {
      errors.slackChannel = "Enter a Slack/Discord channel starting with #.";
    }
  }
  if (input.frequency === "Custom Cron") {
    const cron = input.cronExpression?.trim() ?? "";
    const fields = cron.split(/\s+/).filter(Boolean);
    if (fields.length !== 5) {
      errors.cronExpression = "Cron expression must have 5 fields (min hour dom mon dow).";
    }
  }
  if (input.scope?.mode === "specific" && (!input.scope.tenantIds || input.scope.tenantIds.length === 0)) {
    errors.scope = "Select at least one prop firm tenant.";
  }
  return errors;
}

export function buildScheduleDownloadPayload(sch: ReportSchedule): {
  filename: string;
  content: string;
  mimeType: string;
} {
  const bp = getBlueprintById(sch.blueprintId);
  const slug = sch.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || sch.id;
  const datePart =
    sch.lastRun !== "Never" && Number.isFinite(Date.parse(sch.lastRun))
      ? sch.lastRun.slice(0, 10)
      : "pending";
  const isJson = sch.format === "JSON" || sch.format === "Parquet";
  const filename = `${slug}-${datePart}.${isJson ? "json" : "csv"}`;

  if (isJson) {
    return {
      filename,
      mimeType: "application/json;charset=utf-8",
      content: JSON.stringify(
        {
          reportId: sch.id,
          blueprintId: sch.blueprintId,
          name: sch.name,
          category: sch.category,
          lookback: sch.lookback,
          scope: sch.scope,
          timezone: sch.timezone,
          maskPii: sch.maskPii,
          encrypted: sch.encrypted,
          generatedAt: sch.lastRun,
          columns: bp?.columns ?? [],
          rows: bp?.sampleRows ?? [],
        },
        null,
        2,
      ),
    };
  }

  const escapeCsv = (val: string | number) => {
    const s = String(val);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  if (bp && bp.columns.length > 0 && bp.sampleRows.length > 0) {
    const header = bp.columns.map(escapeCsv).join(",");
    const lines = bp.sampleRows.map((row) =>
      bp.columns.map((col) => escapeCsv(row[col] ?? "")).join(","),
    );
    return {
      filename,
      mimeType: "text/csv;charset=utf-8",
      content: [header, ...lines].join("\n"),
    };
  }

  return {
    filename,
    mimeType: "text/csv;charset=utf-8",
    content: [
      "report_id,name,category,frequency,format,last_run,delivery_status,recipients",
      `${sch.id},${escapeCsv(sch.name)},${sch.category},${escapeCsv(sch.frequency)},${escapeCsv(sch.format)},${sch.lastRun},${sch.lastDelivery},${escapeCsv(sch.recipients.join("; "))}`,
    ].join("\n"),
  };
}

/* ------------------------------------------------------------------ */
/* 14 Seeded Schedules Across All 7 Domains                            */
/* ------------------------------------------------------------------ */

function buildSeed(): ReportSchedule[] {
  return [
    {
      id: "sch-001",
      blueprintId: "rev.weekly_mrr_arr",
      name: "Weekly Revenue Digest",
      category: "treasury",
      frequency: "Weekly (Mon 07:00 UTC)",
      timezone: "UTC",
      lookback: "last_7d",
      scope: { mode: "all" },
      recipients: ["finance@pfaas.com", "ceo@pfaas.com"],
      delivery: { channels: ["email", "s3"], s3Uri: "s3://pfaas-reports/treasury/weekly-revenue/" },
      format: "PDF + CSV",
      maskPii: false,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-28T07:00:00Z",
      nextRun: "2027-01-04T07:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-101",
          scheduleId: "sch-001",
          scheduleName: "Weekly Revenue Digest",
          triggeredAt: "2026-12-28T07:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF + CSV",
          channels: ["email", "s3"],
          rowCount: 42,
          fileSizeKb: 318,
          durationMs: 2410,
          checksum: "sha256:81af04ce912b",
        },
      ],
    },
    {
      id: "sch-002",
      blueprintId: "usage.tenant_metering",
      name: "Daily Tenant Usage Meter",
      category: "api_usage",
      frequency: "Daily 06:00 UTC",
      timezone: "UTC",
      lookback: "last_24h",
      scope: { mode: "all" },
      recipients: ["ops@pfaas.com"],
      delivery: { channels: ["s3", "webhook"], s3Uri: "s3://pfaas-reports/metering/daily/", webhookUrl: "https://hooks.pfaas.internal/usage" },
      format: "CSV",
      maskPii: false,
      encrypted: false,
      retentionDays: 90,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-28T06:00:00Z",
      nextRun: "2026-12-29T06:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-102",
          scheduleId: "sch-002",
          scheduleName: "Daily Tenant Usage Meter",
          triggeredAt: "2026-12-28T06:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "CSV",
          channels: ["s3", "webhook"],
          rowCount: 1280,
          fileSizeKb: 486,
          durationMs: 1840,
          checksum: "sha256:44b2d8ea120f",
        },
      ],
    },
    {
      id: "sch-003",
      blueprintId: "growth.churn_retention",
      name: "Monthly Churn & Retention",
      category: "tenants_growth",
      frequency: "Monthly (1st 08:00 UTC)",
      timezone: "UTC",
      lookback: "prior_month",
      scope: { mode: "all" },
      recipients: ["growth@pfaas.com"],
      delivery: { channels: ["email"] },
      format: "PDF",
      maskPii: false,
      encrypted: false,
      retentionDays: 365,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-01T08:00:00Z",
      nextRun: "2027-01-01T08:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-103",
          scheduleId: "sch-003",
          scheduleName: "Monthly Churn & Retention",
          triggeredAt: "2026-12-01T08:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF",
          channels: ["email"],
          rowCount: 28,
          fileSizeKb: 912,
          durationMs: 3920,
          checksum: "sha256:70fe110c4a98",
        },
      ],
    },
    {
      id: "sch-004",
      blueprintId: "payouts.daily_recon",
      name: "Payout Reconciliation",
      category: "payouts",
      frequency: "Daily 23:00 UTC",
      timezone: "UTC",
      lookback: "last_24h",
      scope: { mode: "all" },
      recipients: ["finance@pfaas.com", "treasury@pfaas.com"],
      delivery: { channels: ["email", "sftp"], sftpTarget: "sftp.settlement.example:/recon/payouts" },
      format: "CSV",
      maskPii: true,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-27T23:00:00Z",
      nextRun: "2026-12-28T23:00:00Z",
      status: "active",
      lastDelivery: "failed",
      lastError: "SFTP handshake timed out after 30s on sftp.settlement.example:22.",
      runHistory: [
        {
          id: "run-104",
          scheduleId: "sch-004",
          scheduleName: "Payout Reconciliation",
          triggeredAt: "2026-12-27T23:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "failed",
          format: "CSV",
          channels: ["email", "sftp"],
          rowCount: 614,
          fileSizeKb: 142,
          durationMs: 30012,
          checksum: "sha256:f1a3902c88e0",
          errorMessage: "SFTP handshake timed out after 30s on sftp.settlement.example:22.",
        },
      ],
    },
    {
      id: "sch-005",
      blueprintId: "growth.board_executive",
      name: "Quarterly Board Metrics",
      category: "tenants_growth",
      frequency: "Quarterly (1st 09:00 UTC)",
      timezone: "America/New_York",
      lookback: "prior_quarter",
      scope: { mode: "all" },
      recipients: ["board@pfaas.com"],
      delivery: { channels: ["email", "s3"], s3Uri: "s3://pfaas-reports/board-packs/" },
      format: "PDF",
      maskPii: false,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-10-01T09:00:00Z",
      nextRun: "2027-01-01T09:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-105",
          scheduleId: "sch-005",
          scheduleName: "Quarterly Board Metrics",
          triggeredAt: "2026-10-01T09:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF",
          channels: ["email", "s3"],
          rowCount: 16,
          fileSizeKb: 2140,
          durationMs: 6810,
          checksum: "sha256:c9e0381ba74d",
        },
      ],
    },
    {
      id: "sch-006",
      blueprintId: "usage.marketing_channels",
      name: "Messaging & AI Quota Export",
      category: "api_usage",
      frequency: "Weekly (Fri 18:00 UTC)",
      timezone: "UTC",
      lookback: "last_7d",
      scope: { mode: "all" },
      recipients: ["platform@pfaas.com"],
      delivery: { channels: ["email"] },
      format: "CSV",
      maskPii: false,
      encrypted: false,
      retentionDays: 365,
      emptyBehavior: "skip_empty",
      lastRun: "2026-12-25T18:00:00Z",
      nextRun: "2027-01-01T18:00:00Z",
      status: "paused",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-106",
          scheduleId: "sch-006",
          scheduleName: "Messaging & AI Quota Export",
          triggeredAt: "2026-12-25T18:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "CSV",
          channels: ["email"],
          rowCount: 380,
          fileSizeKb: 94,
          durationMs: 1120,
          checksum: "sha256:32aa18dc992e",
        },
      ],
    },
    {
      id: "sch-007",
      blueprintId: "risk.fleet_exposure",
      name: "EOD Fleet Risk Exposure",
      category: "risk",
      frequency: "Daily 23:00 UTC",
      timezone: "UTC",
      lookback: "last_24h",
      scope: { mode: "all" },
      recipients: ["risk@pfaas.com"],
      delivery: { channels: ["s3", "email"], s3Uri: "s3://pfaas-warehouse/risk/eod/" },
      format: "Parquet",
      maskPii: false,
      encrypted: true,
      retentionDays: 365,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-27T23:05:00Z",
      nextRun: "2026-12-28T23:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-107",
          scheduleId: "sch-007",
          scheduleName: "EOD Fleet Risk Exposure",
          triggeredAt: "2026-12-27T23:05:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "Parquet",
          channels: ["s3", "email"],
          rowCount: 4820,
          fileSizeKb: 1640,
          durationMs: 4410,
          checksum: "sha256:15dd7740cb12",
        },
      ],
    },
    {
      id: "sch-008",
      blueprintId: "risk.abuse_consortium",
      name: "Abuse & Fraud Consortium Digest",
      category: "risk",
      frequency: "Weekly (Mon 07:00 UTC)",
      timezone: "UTC",
      lookback: "last_7d",
      scope: { mode: "all" },
      recipients: ["integrity@pfaas.com"],
      delivery: { channels: ["email", "slack"], slackChannel: "#risk-integrity" },
      format: "PDF",
      maskPii: true,
      encrypted: true,
      retentionDays: 365,
      emptyBehavior: "skip_empty",
      lastRun: "2026-12-28T07:00:00Z",
      nextRun: "2027-01-04T07:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-108",
          scheduleId: "sch-008",
          scheduleName: "Abuse & Fraud Consortium Digest",
          triggeredAt: "2026-12-28T07:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF",
          channels: ["email", "slack"],
          rowCount: 61,
          fileSizeKb: 420,
          durationMs: 2890,
          checksum: "sha256:6b21f098e54c",
        },
      ],
    },
    {
      id: "sch-009",
      blueprintId: "compliance.soc2_audit_trail",
      name: "SOC 2 Privileged Access Digest",
      category: "compliance",
      frequency: "Monthly (1st 08:00 UTC)",
      timezone: "UTC",
      lookback: "prior_month",
      scope: { mode: "all" },
      recipients: ["compliance@pfaas.com", "security@pfaas.com"],
      delivery: { channels: ["s3", "email"], s3Uri: "s3://pfaas-audit-vault/soc2/" },
      format: "PDF + CSV",
      maskPii: true,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-01T08:00:00Z",
      nextRun: "2027-01-01T08:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-109",
          scheduleId: "sch-009",
          scheduleName: "SOC 2 Privileged Access Digest",
          triggeredAt: "2026-12-01T08:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF + CSV",
          channels: ["s3", "email"],
          rowCount: 214,
          fileSizeKb: 820,
          durationMs: 3150,
          checksum: "sha256:09cc44a1f62b",
        },
      ],
    },
    {
      id: "sch-010",
      blueprintId: "compliance.gdpr_residency",
      name: "GDPR Residency Attestation",
      category: "compliance",
      frequency: "Quarterly (1st 09:00 UTC)",
      timezone: "Europe/London",
      lookback: "prior_quarter",
      scope: { mode: "tier", tier: "Enterprise" },
      recipients: ["dpo@pfaas.com"],
      delivery: { channels: ["email", "s3"], s3Uri: "s3://pfaas-audit-vault/gdpr/" },
      format: "PDF",
      maskPii: true,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-10-01T09:00:00Z",
      nextRun: "2027-01-01T09:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-110",
          scheduleId: "sch-010",
          scheduleName: "GDPR Residency Attestation",
          triggeredAt: "2026-10-01T09:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF",
          channels: ["email", "s3"],
          rowCount: 14,
          fileSizeKb: 640,
          durationMs: 2650,
          checksum: "sha256:aa7213e419f0",
        },
      ],
    },
    {
      id: "sch-011",
      blueprintId: "infra.sla_uptime",
      name: "Weekly SLA & Latency Digest",
      category: "trading_infra",
      frequency: "Weekly (Mon 07:00 UTC)",
      timezone: "UTC",
      lookback: "last_7d",
      scope: { mode: "all" },
      recipients: ["sre@pfaas.com"],
      delivery: { channels: ["email", "slack"], slackChannel: "#sre-uptime" },
      format: "PDF",
      maskPii: false,
      encrypted: false,
      retentionDays: 365,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-28T07:00:00Z",
      nextRun: "2027-01-04T07:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-111",
          scheduleId: "sch-011",
          scheduleName: "Weekly SLA & Latency Digest",
          triggeredAt: "2026-12-28T07:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "PDF",
          channels: ["email", "slack"],
          rowCount: 19,
          fileSizeKb: 510,
          durationMs: 1750,
          checksum: "sha256:d45e98bc011a",
        },
      ],
    },
    {
      id: "sch-012",
      blueprintId: "infra.bridge_telemetry",
      name: "Bridge Sharding Capacity Check",
      category: "trading_infra",
      frequency: "Daily 06:00 UTC",
      timezone: "UTC",
      lookback: "last_24h",
      scope: { mode: "all" },
      recipients: ["infra@pfaas.com"],
      delivery: { channels: ["s3", "slack"], s3Uri: "s3://pfaas-reports/infra/bridges/", slackChannel: "#trading-infra" },
      format: "CSV",
      maskPii: false,
      encrypted: false,
      retentionDays: 90,
      emptyBehavior: "skip_empty",
      lastRun: "2026-12-28T06:00:00Z",
      nextRun: "2026-12-29T06:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-112",
          scheduleId: "sch-012",
          scheduleName: "Bridge Sharding Capacity Check",
          triggeredAt: "2026-12-28T06:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "CSV",
          channels: ["s3", "slack"],
          rowCount: 32,
          fileSizeKb: 28,
          durationMs: 920,
          checksum: "sha256:29b10c7a4f33",
        },
      ],
    },
    {
      id: "sch-013",
      blueprintId: "payouts.crypto_treasury",
      name: "Crypto Hot/Cold Liquidity Watch",
      category: "payouts",
      frequency: "Custom Cron",
      cronExpression: "0 */6 * * *",
      timezone: "UTC",
      lookback: "last_24h",
      scope: { mode: "all" },
      recipients: ["treasury@pfaas.com"],
      delivery: { channels: ["webhook", "slack"], webhookUrl: "https://treasury.pfaas.internal/liquidity-hook", slackChannel: "#crypto-treasury" },
      format: "JSON",
      maskPii: false,
      encrypted: true,
      retentionDays: 365,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-28T12:00:00Z",
      nextRun: "2026-12-28T18:00:00Z",
      status: "active",
      lastDelivery: "delivered",
      runHistory: [
        {
          id: "run-113",
          scheduleId: "sch-013",
          scheduleName: "Crypto Hot/Cold Liquidity Watch",
          triggeredAt: "2026-12-28T12:00:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "delivered",
          format: "JSON",
          channels: ["webhook", "slack"],
          rowCount: 8,
          fileSizeKb: 14,
          durationMs: 610,
          checksum: "sha256:9f02e81b63c1",
        },
      ],
    },
    {
      id: "sch-014",
      blueprintId: "tax.vat_fx_settlement",
      name: "Multi-Currency Tax & FX Settlement",
      category: "treasury",
      frequency: "Monthly (EOM 23:59 UTC)",
      timezone: "Asia/Dubai",
      lookback: "prior_month",
      scope: { mode: "all" },
      recipients: ["tax@pfaas.com"],
      delivery: { channels: ["email", "s3"], s3Uri: "s3://pfaas-tax-archive/vat/" },
      format: "XLSX",
      maskPii: false,
      encrypted: true,
      retentionDays: 2555,
      emptyBehavior: "send_empty",
      lastRun: "2026-12-26T23:59:00Z",
      nextRun: "2026-12-31T23:59:00Z",
      status: "active",
      lastDelivery: "failed",
      lastError: "S3 PutObject denied (AccessDenied) on s3://pfaas-tax-archive/vat/ — KMS key policy expired.",
      runHistory: [
        {
          id: "run-114",
          scheduleId: "sch-014",
          scheduleName: "Multi-Currency Tax & FX Settlement",
          triggeredAt: "2026-12-26T23:59:00Z",
          trigger: "scheduled",
          triggeredBy: "Scheduler",
          status: "failed",
          format: "XLSX",
          channels: ["email", "s3"],
          rowCount: 94,
          fileSizeKb: 226,
          durationMs: 1420,
          checksum: "sha256:e40a18bc551f",
          errorMessage: "S3 PutObject denied (AccessDenied) on s3://pfaas-tax-archive/vat/ — KMS key policy expired.",
        },
      ],
    },
  ];
}

const STORAGE_KEY = "pfaas:platform-admin:report-schedules:v2";
const SEED: ReportSchedule[] = buildSeed();

function load(): ReportSchedule[] {
  if (typeof window === "undefined") return SEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as ReportSchedule[]) : SEED;
  } catch {
    return SEED;
  }
}

function persist(next: ReportSchedule[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota — keep in memory */
  }
}

let schedules: ReportSchedule[] = load();

function commit(next: ReportSchedule[]) {
  schedules = next;
  persist(schedules);
  emit();
}

export function listSchedules(): ReportSchedule[] {
  return schedules;
}

export function listAllRunHistory(): ReportRunRecord[] {
  return schedules
    .flatMap((s) => s.runHistory)
    .sort((a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt));
}

export function resetReportSchedulesForTests(): void {
  schedules = buildSeed();
  persist(schedules);
  emit();
}

/** Run a schedule immediately (appends run history, clears failure, audits). */
export function runSchedule(
  id: string,
  actor = "operator",
  trigger: "manual" | "retry" = "manual",
): ReportSchedule | undefined {
  const target = schedules.find((s) => s.id === id);
  if (!target) return undefined;
  const now = new Date().toISOString();
  const bp = getBlueprintById(target.blueprintId);
  const run: ReportRunRecord = {
    id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    scheduleId: target.id,
    scheduleName: target.name,
    triggeredAt: now,
    trigger,
    triggeredBy: actor,
    status: "delivered",
    format: target.format,
    channels: [...target.delivery.channels],
    rowCount: Math.max(bp?.sampleRows.length ?? 12, 24),
    fileSizeKb: Math.max(48, Math.round((target.name.length * 9 + 120))),
    durationMs: 980,
    checksum: makeShortChecksum(`${target.id}:${now}:${trigger}`),
  };
  const next: ReportSchedule = {
    ...target,
    lastRun: now,
    nextRun: computeNextRunIso(target.frequency),
    lastDelivery: "delivered",
    lastError: undefined,
    runHistory: [run, ...target.runHistory].slice(0, 25),
  };
  commit(schedules.map((s) => (s.id === id ? next : s)));
  recordAudit({
    actor,
    action: trigger === "retry" ? "report.retry" : "report.run",
    target: id,
    detail: `${trigger === "retry" ? "Retried" : "Ran"} "${target.name}" (${target.format}) across ${target.delivery.channels.join(", ")}`,
    severity: "info",
  });
  return next;
}

/** Retry every schedule currently in failed state. */
export function retryFailedSchedules(actor = "operator"): number {
  const failed = schedules.filter((s) => s.lastDelivery === "failed");
  for (const sch of failed) {
    runSchedule(sch.id, actor, "retry");
  }
  return failed.length;
}

/** Pause an active schedule. */
export function pauseSchedule(id: string, actor = "operator"): ReportSchedule | undefined {
  const target = schedules.find((s) => s.id === id);
  if (!target || target.status !== "active") return undefined;
  const next: ReportSchedule = { ...target, status: "paused" };
  commit(schedules.map((s) => (s.id === id ? next : s)));
  recordAudit({
    actor,
    action: "report.pause",
    target: id,
    detail: `Paused schedule "${target.name}"`,
    severity: "warning",
  });
  return next;
}

/** Resume a paused schedule. */
export function resumeSchedule(id: string, actor = "operator"): ReportSchedule | undefined {
  const target = schedules.find((s) => s.id === id);
  if (!target || target.status !== "paused") return undefined;
  const next: ReportSchedule = { ...target, status: "active" };
  commit(schedules.map((s) => (s.id === id ? next : s)));
  recordAudit({
    actor,
    action: "report.resume",
    target: id,
    detail: `Resumed schedule "${target.name}"`,
    severity: "info",
  });
  return next;
}

/** Duplicate an existing schedule as paused. */
export function duplicateSchedule(id: string, actor = "operator"): ReportSchedule | undefined {
  const source = schedules.find((s) => s.id === id);
  if (!source) return undefined;
  const copy: ReportSchedule = {
    ...source,
    id: `sch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: `${source.name} (Copy)`,
    delivery: { ...source.delivery, channels: [...source.delivery.channels] },
    recipients: [...source.recipients],
    scope: { ...source.scope, tenantIds: source.scope.tenantIds ? [...source.scope.tenantIds] : undefined },
    status: "paused",
    lastRun: "Never",
    lastDelivery: "pending",
    lastError: undefined,
    runHistory: [],
  };
  commit([copy, ...schedules]);
  recordAudit({
    actor,
    action: "report.duplicate",
    target: copy.id,
    detail: `Duplicated schedule "${source.name}" as "${copy.name}" (paused)`,
    severity: "info",
  });
  return copy;
}

/** Create a new schedule. */
export function createSchedule(input: ScheduleInputPayload, actor = "operator"): ReportSchedule {
  const bp = input.blueprintId ? getBlueprintById(input.blueprintId) : undefined;
  const schedule: ReportSchedule = {
    id: `sch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    blueprintId: input.blueprintId ?? "custom",
    name: input.name.trim(),
    category: input.category,
    frequency: input.frequency,
    cronExpression: input.frequency === "Custom Cron" ? input.cronExpression?.trim() : undefined,
    timezone: input.timezone ?? "UTC",
    lookback: input.lookback ?? bp?.defaultLookback ?? "last_7d",
    scope: input.scope ?? { mode: "all" },
    recipients: input.recipients,
    delivery: input.delivery ?? { channels: ["email"] },
    format: input.format,
    maskPii: input.maskPii ?? bp?.piiSensitive ?? false,
    encrypted: input.encrypted ?? true,
    retentionDays: input.retentionDays ?? bp?.regulatoryRetentionDays ?? 365,
    emptyBehavior: input.emptyBehavior ?? "send_empty",
    lastRun: "Never",
    nextRun: computeNextRunIso(input.frequency),
    status: "active",
    lastDelivery: "pending",
    runHistory: [],
  };
  commit([schedule, ...schedules]);
  recordAudit({
    actor,
    action: "report.create",
    target: schedule.id,
    detail: `Created "${schedule.name}" (${schedule.category}, ${schedule.frequency}, ${schedule.format}) via ${schedule.delivery.channels.join(", ")}`,
    severity: "info",
  });
  return schedule;
}

/** Update an existing schedule. */
export function updateSchedule(
  id: string,
  patch: Partial<ScheduleInputPayload>,
  actor = "operator",
): ReportSchedule | undefined {
  const target = schedules.find((s) => s.id === id);
  if (!target) return undefined;
  const next: ReportSchedule = {
    ...target,
    ...(patch.blueprintId !== undefined ? { blueprintId: patch.blueprintId } : {}),
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.frequency !== undefined ? { frequency: patch.frequency } : {}),
    ...(patch.cronExpression !== undefined ? { cronExpression: patch.cronExpression } : {}),
    ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
    ...(patch.lookback !== undefined ? { lookback: patch.lookback } : {}),
    ...(patch.scope !== undefined ? { scope: patch.scope } : {}),
    ...(patch.recipients !== undefined ? { recipients: patch.recipients } : {}),
    ...(patch.delivery !== undefined ? { delivery: patch.delivery } : {}),
    ...(patch.format !== undefined ? { format: patch.format } : {}),
    ...(patch.maskPii !== undefined ? { maskPii: patch.maskPii } : {}),
    ...(patch.encrypted !== undefined ? { encrypted: patch.encrypted } : {}),
    ...(patch.retentionDays !== undefined ? { retentionDays: patch.retentionDays } : {}),
    ...(patch.emptyBehavior !== undefined ? { emptyBehavior: patch.emptyBehavior } : {}),
    nextRun: patch.frequency ? computeNextRunIso(patch.frequency) : target.nextRun,
  };
  commit(schedules.map((s) => (s.id === id ? next : s)));
  recordAudit({
    actor,
    action: "report.update",
    target: id,
    detail: `Updated schedule "${next.name}" (${next.frequency}, ${next.format}) via ${next.delivery.channels.join(", ")}`,
    severity: "info",
  });
  return next;
}

/** Delete a schedule. */
export function deleteSchedule(id: string, actor = "operator"): boolean {
  const target = schedules.find((s) => s.id === id);
  if (!target) return false;
  commit(schedules.filter((s) => s.id !== id));
  recordAudit({
    actor,
    action: "report.delete",
    target: id,
    detail: `Deleted schedule "${target.name}"`,
    severity: "warning",
  });
  return true;
}

/** Record download audit for last generated output. */
export function downloadLastRun(id: string, actor = "operator"): ReportSchedule | undefined {
  const target = schedules.find((s) => s.id === id);
  if (!target) return undefined;
  recordAudit({
    actor,
    action: "report.download",
    target: id,
    detail: `Downloaded "${target.name}" (${target.format})`,
    severity: "info",
  });
  return target;
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

export function useSchedulesVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        schedules = load();
        emit();
      }
    };
    listeners.add(l);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return v;
}
