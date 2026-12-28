"use client";

/**
 * Global Defaults Catalog — single source of truth for platform-wide baseline
 * policies (`pfaas:platform-admin:global-defaults`), validation rules, policy
 * presets, and live fleet drift analysis.
 *
 * Preserves exact `d1`–`d14` IDs and `{ value, toggle, locked }` storage shape
 * consumed by `create-tenant-page.tsx`, `challenge-programs-page.tsx`,
 * `challenge-catalog.ts`, `pillar6-approvals.ts`, and `@pfaas/platform-core`.
 */

import { updatePlatformGovernance } from "@pfaas/platform-core";
import type { TenantContext } from "@/lib/platform/types";

export const GLOBAL_DEFAULTS_STORAGE_KEY = "pfaas:platform-admin:global-defaults";

export const GLOBAL_DEFAULT_CATEGORIES = [
  "Tenant",
  "Trading",
  "Risk",
  "Finance",
  "Security",
  "Notifications",
  "AI & Platform",
] as const;

export type GlobalDefaultCategory = (typeof GLOBAL_DEFAULT_CATEGORIES)[number];

export interface GlobalDefaultConsumer {
  viewId: string;
  label: string;
}

export interface GlobalDefaultSpec {
  id: string;
  category: GlobalDefaultCategory;
  name: string;
  value: string;
  type: "text" | "number" | "toggle" | "select";
  options?: string[];
  isToggle?: boolean;
  toggleValue?: boolean;
  lockedByDefault?: boolean;
  description: string;
  unit?: string;
  min?: number;
  max?: number;
  consumers?: GlobalDefaultConsumer[];
}

export interface GlobalDefaultEntry {
  value: string;
  toggle: boolean;
  locked: boolean;
}

export type GlobalDefaultValues = Record<string, GlobalDefaultEntry>;

export const GLOBAL_DEFAULT_SPECS: GlobalDefaultSpec[] = [
  // ── Original 14 defaults (d1–d14 preserved verbatim) ──
  {
    id: "d1",
    category: "Tenant",
    name: "Default plan",
    value: "scale",
    type: "select",
    options: ["starter", "growth", "scale", "enterprise"],
    description: "Plan assigned to new tenants by default.",
    consumers: [
      { viewId: "create-tenant", label: "Create Tenant" },
      { viewId: "plans", label: "Plans & Subscriptions" },
    ],
  },
  {
    id: "d2",
    category: "Tenant",
    name: "Default currency",
    value: "USD",
    type: "select",
    options: ["USD", "EUR", "GBP", "AED", "JPY"],
    description: "Currency assigned to new tenants.",
    consumers: [
      { viewId: "create-tenant", label: "Create Tenant" },
      { viewId: "reference-data", label: "Reference Data" },
    ],
  },
  {
    id: "d3",
    category: "Tenant",
    name: "Default timezone",
    value: "UTC",
    type: "text",
    description: "Timezone for new tenants.",
    consumers: [{ viewId: "create-tenant", label: "Create Tenant" }],
  },
  {
    id: "d4",
    category: "Trading",
    name: "Default leverage",
    value: "1:100",
    type: "text",
    description: "Default leverage for new trading accounts.",
    consumers: [{ viewId: "broker-servers", label: "Trading Servers" }],
  },
  {
    id: "d5",
    category: "Trading",
    name: "Default platform",
    value: "MT5",
    type: "select",
    options: [
      "MT5",
      "MT4",
      "cTrader",
      "TradeLocker",
      "Rithmic",
      "Tradovate",
      "CQG",
      "DAS Trader",
      "Sterling Trader",
      "DXTrade",
      "Bybit Institutional",
    ],
    description: "Default execution platform for new firms.",
    consumers: [
      { viewId: "broker-servers", label: "Trading Servers" },
      { viewId: "trading-terminal-governance", label: "Web Terminal Governance" },
    ],
  },
  {
    id: "d6",
    category: "Risk",
    name: "Daily drawdown limit",
    value: "5",
    type: "number",
    unit: "%",
    min: 0.5,
    max: 25,
    description: "Default daily drawdown percentage.",
    consumers: [
      { viewId: "challenge-programs", label: "Challenge Programs" },
      { viewId: "risk-engine", label: "Risk Engine" },
    ],
  },
  {
    id: "d7",
    category: "Risk",
    name: "Max drawdown limit",
    value: "10",
    type: "number",
    unit: "%",
    min: 1,
    max: 50,
    description: "Default max drawdown percentage.",
    consumers: [
      { viewId: "challenge-programs", label: "Challenge Programs" },
      { viewId: "risk-engine", label: "Risk Engine" },
    ],
  },
  {
    id: "d8",
    category: "Finance",
    name: "Min payout amount",
    value: "50",
    type: "number",
    unit: "USD",
    min: 1,
    max: 10000,
    description: "Minimum withdrawal request amount.",
    consumers: [{ viewId: "payout-policy", label: "Payout Policy" }],
  },
  {
    id: "d9",
    category: "Finance",
    name: "Auto-approval threshold",
    value: "1000",
    type: "number",
    unit: "USD",
    min: 0,
    max: 50000,
    description: "Payouts below this amount can be auto-approved.",
    consumers: [{ viewId: "payout-policy", label: "Payout Policy" }],
  },
  {
    id: "d10",
    category: "Security",
    name: "Session timeout (hours)",
    value: "24",
    type: "number",
    unit: "h",
    min: 1,
    max: 168,
    description: "How long before inactive sessions expire.",
    consumers: [{ viewId: "security-overview", label: "Security Overview" }],
  },
  {
    id: "d11",
    category: "Security",
    name: "Require 2FA for admins",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: true,
    lockedByDefault: true,
    description: "Require TOTP for all admin logins.",
    consumers: [{ viewId: "security-overview", label: "Security Overview" }],
  },
  {
    id: "d12",
    category: "Security",
    name: "IP allowlist enabled",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: false,
    description: "Restrict admin access to allowlisted IPs.",
    consumers: [{ viewId: "security-overview", label: "Security Overview" }],
  },
  {
    id: "d13",
    category: "Notifications",
    name: "Default email sender",
    value: "noreply@pfaas.io",
    type: "text",
    description: "From-address for system emails.",
    consumers: [{ viewId: "notifications", label: "Notifications" }],
  },
  {
    id: "d14",
    category: "Notifications",
    name: "Quiet hours default",
    value: "22:00-07:00",
    type: "text",
    description: "Default quiet-hours window for notifications (HH:MM-HH:MM).",
    consumers: [{ viewId: "notifications", label: "Notifications" }],
  },

  // ── 18 extended defaults (d15–d32) covering all platform domains ──
  {
    id: "d15",
    category: "Tenant",
    name: "Default firm archetype",
    value: "fx_cfd",
    type: "select",
    options: ["fx_cfd", "futures", "equities_options", "crypto"],
    description: "Primary market archetype pre-selected for newly onboarded firms.",
    consumers: [
      { viewId: "create-tenant", label: "Create Tenant" },
      { viewId: "tenant-blueprints", label: "Tenant Blueprints" },
    ],
  },
  {
    id: "d16",
    category: "Tenant",
    name: "Default residency region",
    value: "us-east-1",
    type: "select",
    options: ["us-east-1", "eu-west-1", "ap-southeast-1"],
    description: "Default data-residency pin assigned during tenant provisioning.",
    consumers: [
      { viewId: "residency-report", label: "Data Residency" },
      { viewId: "create-tenant", label: "Create Tenant" },
    ],
  },
  {
    id: "d17",
    category: "Tenant",
    name: "Default trial window",
    value: "14",
    type: "number",
    unit: "days",
    min: 0,
    max: 90,
    description: "Number of trial days granted before first billing invoice.",
    consumers: [{ viewId: "plans", label: "Plans & Subscriptions" }],
  },
  {
    id: "d18",
    category: "Tenant",
    name: "Default billing cycle",
    value: "monthly",
    type: "select",
    options: ["weekly", "monthly", "quarterly", "annually"],
    description: "Default invoicing cadence for newly subscribed firms.",
    consumers: [{ viewId: "platform-billing", label: "Billing & Invoices" }],
  },
  {
    id: "d19",
    category: "Trading",
    name: "Default drawdown model",
    value: "static",
    type: "select",
    options: ["static", "trailing_eod", "trailing_intraday", "margin_buying_power"],
    description: "Baseline equity drawdown calculation model for new firms.",
    consumers: [
      { viewId: "risk-engine", label: "Risk Engine" },
      { viewId: "challenge-programs", label: "Challenge Programs" },
    ],
  },
  {
    id: "d20",
    category: "Trading",
    name: "Max open lots per account",
    value: "50",
    type: "number",
    unit: "lots",
    min: 1,
    max: 500,
    description: "Default concurrent lot exposure ceiling per trading account.",
    consumers: [{ viewId: "broker-servers", label: "Trading Servers" }],
  },
  {
    id: "d21",
    category: "Trading",
    name: "Slippage guard",
    value: "25",
    type: "number",
    unit: "bps",
    min: 1,
    max: 250,
    description: "Maximum permitted market-order slippage before rejection.",
    consumers: [{ viewId: "trading-terminal-governance", label: "Web Terminal Governance" }],
  },
  {
    id: "d22",
    category: "Risk",
    name: "Phase 1 profit target",
    value: "8",
    type: "number",
    unit: "%",
    min: 1,
    max: 50,
    description: "Default Phase 1 evaluation profit target percentage.",
    consumers: [{ viewId: "challenge-programs", label: "Challenge Programs" }],
  },
  {
    id: "d23",
    category: "Risk",
    name: "Phase 2 profit target",
    value: "5",
    type: "number",
    unit: "%",
    min: 1,
    max: 50,
    description: "Default Phase 2 evaluation profit target percentage.",
    consumers: [{ viewId: "challenge-programs", label: "Challenge Programs" }],
  },
  {
    id: "d24",
    category: "Risk",
    name: "Auto-flatten on hard breach",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: true,
    lockedByDefault: true,
    description: "Automatically liquidate open positions when a hard breach triggers.",
    consumers: [{ viewId: "risk-engine", label: "Risk Engine" }],
  },
  {
    id: "d25",
    category: "Finance",
    name: "Default trader profit split",
    value: "80",
    type: "select",
    options: ["70", "75", "80", "85", "90"],
    unit: "%",
    description: "Baseline funded-trader profit share percentage.",
    consumers: [{ viewId: "payout-profit-split", label: "Payout Profit Split" }],
  },
  {
    id: "d26",
    category: "Finance",
    name: "Dunning grace period",
    value: "7",
    type: "number",
    unit: "days",
    min: 0,
    max: 45,
    description: "Days past due before automated dunning soft-lock escalation.",
    consumers: [{ viewId: "dunning-collections", label: "Dunning & Soft-Locks" }],
  },
  {
    id: "d27",
    category: "Finance",
    name: "Default rolling reserve",
    value: "5",
    type: "number",
    unit: "%",
    min: 0,
    max: 30,
    description: "Default checkout revenue held in rolling reserve for chargebacks.",
    consumers: [{ viewId: "fleet-vamp-reserves", label: "Fleet VAMP & Reserves" }],
  },
  {
    id: "d28",
    category: "Security",
    name: "Require KYC before first payout",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: true,
    lockedByDefault: true,
    description: "Block first funded withdrawal until automated/manual KYC passes.",
    consumers: [
      { viewId: "platform-kyb-status", label: "KYB, Rollouts & Status" },
      { viewId: "payout-policy", label: "Payout Policy" },
    ],
  },
  {
    id: "d29",
    category: "Security",
    name: "Enforce jurisdiction geo-fence",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: true,
    lockedByDefault: true,
    description: "Block onboarding and checkout traffic from restricted jurisdictions.",
    consumers: [{ viewId: "jurisdiction-matrix", label: "Jurisdiction Geo-Fence" }],
  },
  {
    id: "d30",
    category: "Security",
    name: "Console audit retention",
    value: "2555",
    type: "select",
    options: ["365", "730", "1825", "2555"],
    unit: "days",
    lockedByDefault: true,
    description: "Immutable retention window for operator audit records (2555d = 7y).",
    consumers: [{ viewId: "platform-audit", label: "Platform Audit Log" }],
  },
  {
    id: "d31",
    category: "AI & Platform",
    name: "Strict PII redaction in AI",
    value: "",
    type: "toggle",
    isToggle: true,
    toggleValue: true,
    lockedByDefault: true,
    description: "Strip emails, document IDs, and API secrets before LLM prompt dispatch.",
    consumers: [
      { viewId: "ai-usage-quota", label: "AI Usage Quota" },
      { viewId: "model-audit-log", label: "AI Model Audit Log" },
    ],
  },
  {
    id: "d32",
    category: "AI & Platform",
    name: "Default release ring",
    value: "stable",
    type: "select",
    options: ["canary", "stable", "pinned"],
    description: "UI/API rollout ring assigned to newly provisioned tenant environments.",
    consumers: [
      { viewId: "release-rings", label: "Release Rings & Pinning" },
      { viewId: "module-settings", label: "Module Settings" },
    ],
  },
];

export const INITIAL_GLOBAL_DEFAULTS: GlobalDefaultValues = Object.fromEntries(
  GLOBAL_DEFAULT_SPECS.map((d) => [
    d.id,
    {
      value: d.value,
      toggle: d.toggleValue ?? false,
      locked: d.lockedByDefault ?? false,
    },
  ]),
);

export const DOWNSTREAM_CONSUMERS: Array<{
  viewId: string;
  label: string;
  description: string;
  keys: string[];
}> = [
  {
    viewId: "create-tenant",
    label: "Create Tenant",
    description: "Pre-fills plan, currency, timezone, archetype, and residency during onboarding.",
    keys: ["d1", "d2", "d3", "d15", "d16"],
  },
  {
    viewId: "challenge-programs",
    label: "Challenge Programs",
    description: "Validates live daily and max drawdown drift against platform risk defaults.",
    keys: ["d6", "d7", "d22", "d23"],
  },
  {
    viewId: "risk-engine",
    label: "Risk Engine",
    description: "Consumes baseline drawdown model, limits, and auto-flatten policy.",
    keys: ["d6", "d7", "d19", "d24"],
  },
  {
    viewId: "payout-policy",
    label: "Payout Policy",
    description: "Enforces minimum withdrawal, auto-approval threshold, and KYC gating.",
    keys: ["d8", "d9", "d25", "d28"],
  },
  {
    viewId: "tenant-blueprints",
    label: "Tenant Blueprints",
    description: "Compares sibling brand configs against canonical firm baseline settings.",
    keys: ["d1", "d15", "d16", "d19"],
  },
  {
    viewId: "module-settings",
    label: "Module Settings",
    description: "Provides factory tier values beneath global and tenant module overrides.",
    keys: ["d20", "d21", "d31", "d32"],
  },
  {
    viewId: "reference-data",
    label: "Reference Data",
    description: "Supplies canonical currencies, platforms, and FX benchmark references.",
    keys: ["d2", "d5"],
  },
  {
    viewId: "security-overview",
    label: "Security Overview",
    description: "Tracks session timeout, mandatory admin 2FA, and IP allowlist posture.",
    keys: ["d10", "d11", "d12", "d29"],
  },
];

export interface PolicyPreset {
  id: "institutional-strict" | "growth-flexible" | "high-compliance";
  label: string;
  description: string;
  patch: Partial<Record<string, Partial<GlobalDefaultEntry>>>;
}

export const POLICY_PRESETS: PolicyPreset[] = [
  {
    id: "institutional-strict",
    label: "Institutional Strict",
    description: "Tighter drawdown caps, lower auto-approval limit, shorter sessions, and locked security policies.",
    patch: {
      d1: { value: "enterprise" },
      d6: { value: "4", locked: true },
      d7: { value: "8", locked: true },
      d9: { value: "500" },
      d10: { value: "8", locked: true },
      d11: { toggle: true, locked: true },
      d12: { toggle: true, locked: true },
      d24: { toggle: true, locked: true },
      d27: { value: "10" },
      d28: { toggle: true, locked: true },
      d29: { toggle: true, locked: true },
      d31: { toggle: true, locked: true },
      d32: { value: "pinned" },
    },
  },
  {
    id: "growth-flexible",
    label: "Growth Flexible",
    description: "Balanced defaults optimized for fast firm onboarding and competitive trader conversion.",
    patch: {
      d1: { value: "growth" },
      d6: { value: "5", locked: false },
      d7: { value: "10", locked: false },
      d9: { value: "1500" },
      d10: { value: "24", locked: false },
      d12: { toggle: false, locked: false },
      d17: { value: "21" },
      d25: { value: "85" },
      d26: { value: "10" },
      d32: { value: "stable" },
    },
  },
  {
    id: "high-compliance",
    label: "High Compliance",
    description: "Maximizes audit retention, locks KYC/AML and geo-fence gates, and enforces PII redaction.",
    patch: {
      d11: { toggle: true, locked: true },
      d12: { toggle: true, locked: true },
      d26: { value: "5" },
      d27: { value: "8", locked: true },
      d28: { toggle: true, locked: true },
      d29: { toggle: true, locked: true },
      d30: { value: "2555", locked: true },
      d31: { toggle: true, locked: true },
      d32: { value: "stable", locked: true },
    },
  },
];

export function mergeStoredGlobalDefaults(raw: unknown): GlobalDefaultValues {
  if (!raw || typeof raw !== "object") {
    return Object.fromEntries(
      Object.entries(INITIAL_GLOBAL_DEFAULTS).map(([k, v]) => [k, { ...v }]),
    );
  }
  const record = raw as Record<string, Partial<GlobalDefaultEntry>>;
  return Object.fromEntries(
    GLOBAL_DEFAULT_SPECS.map((d) => {
      const base = INITIAL_GLOBAL_DEFAULTS[d.id];
      const override = record[d.id];
      return [
        d.id,
        {
          value: typeof override?.value === "string" ? override.value : base.value,
          toggle: typeof override?.toggle === "boolean" ? override.toggle : base.toggle,
          locked: typeof override?.locked === "boolean" ? override.locked : base.locked,
        },
      ];
    }),
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const QUIET_HOURS_RE = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

export function validateGlobalDefault(
  spec: GlobalDefaultSpec,
  entry: GlobalDefaultEntry,
  allValues?: GlobalDefaultValues,
): string | null {
  if (spec.isToggle || spec.type === "toggle") {
    return null;
  }

  if (spec.type === "select") {
    if (spec.options && !spec.options.includes(entry.value)) {
      return `Choose one of: ${spec.options.join(", ")}.`;
    }
    return null;
  }

  if (spec.type === "number") {
    if (entry.value.trim() === "") return "Enter a numeric value.";
    const parsed = Number(entry.value);
    if (!Number.isFinite(parsed)) return "Must be a valid number.";
    if (parsed < 0) return "Cannot be negative.";
    if (spec.min !== undefined && parsed < spec.min) {
      return `Must be at least ${spec.min}${spec.unit ? ` ${spec.unit}` : ""}.`;
    }
    if (spec.max !== undefined && parsed > spec.max) {
      return `Must be at most ${spec.max}${spec.unit ? ` ${spec.unit}` : ""}.`;
    }
    if (allValues) {
      if (spec.id === "d6") {
        const maxDd = Number(allValues.d7?.value);
        if (Number.isFinite(maxDd) && parsed > maxDd) {
          return "Daily drawdown limit (d6) cannot exceed Max drawdown limit (d7).";
        }
      }
      if (spec.id === "d7") {
        const dailyDd = Number(allValues.d6?.value);
        if (Number.isFinite(dailyDd) && parsed < dailyDd) {
          return "Max drawdown limit (d7) must be at least Daily drawdown limit (d6).";
        }
      }
      if (spec.id === "d8") {
        const autoThresh = Number(allValues.d9?.value);
        if (Number.isFinite(autoThresh) && autoThresh > 0 && parsed > autoThresh) {
          return "Min payout amount (d8) cannot exceed Auto-approval threshold (d9).";
        }
      }
      if (spec.id === "d9" && parsed > 0) {
        const minPayout = Number(allValues.d8?.value);
        if (Number.isFinite(minPayout) && parsed < minPayout) {
          return "Auto-approval threshold (d9) must be >= Min payout amount (d8) or 0.";
        }
      }
    }
    return null;
  }

  // text validation
  if (entry.value.trim() === "") {
    return "Value cannot be empty.";
  }
  if (spec.id === "d13" && !EMAIL_RE.test(entry.value.trim())) {
    return "Enter a valid sender email address.";
  }
  if (spec.id === "d14" && !QUIET_HOURS_RE.test(entry.value.trim())) {
    return "Use 24-hour HH:MM-HH:MM format (e.g. 22:00-07:00).";
  }
  return null;
}

export function validateAllGlobalDefaults(values: GlobalDefaultValues): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const spec of GLOBAL_DEFAULT_SPECS) {
    const entry = values[spec.id] ?? INITIAL_GLOBAL_DEFAULTS[spec.id];
    const err = validateGlobalDefault(spec, entry, values);
    if (err) errors[spec.id] = err;
  }
  return errors;
}

export function applyPolicyPreset(
  current: GlobalDefaultValues,
  presetId: PolicyPreset["id"],
): GlobalDefaultValues {
  const preset = POLICY_PRESETS.find((p) => p.id === presetId);
  if (!preset) return current;
  const next: GlobalDefaultValues = Object.fromEntries(
    Object.entries(current).map(([k, v]) => [k, { ...v }]),
  );
  for (const [id, patch] of Object.entries(preset.patch)) {
    if (!next[id] || !patch) continue;
    next[id] = {
      ...next[id],
      ...(patch.value !== undefined ? { value: patch.value } : {}),
      ...(patch.toggle !== undefined ? { toggle: patch.toggle } : {}),
      ...(patch.locked !== undefined ? { locked: patch.locked } : {}),
    };
  }
  return next;
}

export interface TenantDriftReport {
  tenantId: string;
  tenantName: string;
  plan: string;
  alignedCount: number;
  totalChecks: number;
  driftedFields: Array<{ key: string; label: string; actual: string; expected: string; locked: boolean }>;
  lockedViolations: string[];
}

export function computeFleetDriftAgainstDefaults(
  tenants: TenantContext[],
  values: GlobalDefaultValues,
): TenantDriftReport[] {
  const checks: Array<{
    key: string;
    label: string;
    getActual: (t: TenantContext) => string | undefined;
  }> = [
    { key: "d1", label: "Plan", getActual: (t) => t.plan },
    { key: "d2", label: "Currency", getActual: (t) => t.currency },
    { key: "d3", label: "Timezone", getActual: (t) => t.timezone },
    { key: "d15", label: "Firm Archetype", getActual: (t) => t.firmType },
    { key: "d16", label: "Region", getActual: (t) => t.region },
    { key: "d19", label: "Drawdown Model", getActual: (t) => t.drawdownModel },
    { key: "d18", label: "Billing Cycle", getActual: (t) => t.billingCycle },
  ];

  return tenants
    .filter((t) => t.id !== "platform")
    .map((t) => {
      const driftedFields: TenantDriftReport["driftedFields"] = [];
      const lockedViolations: string[] = [];
      let alignedCount = 0;
      let totalChecks = 0;

      for (const chk of checks) {
        const actual = chk.getActual(t);
        if (actual === undefined) continue;
        totalChecks += 1;
        const entry = values[chk.key] ?? INITIAL_GLOBAL_DEFAULTS[chk.key];
        const expected = entry.value;
        if (actual === expected) {
          alignedCount += 1;
        } else {
          driftedFields.push({
            key: chk.key,
            label: chk.label,
            actual,
            expected,
            locked: entry.locked,
          });
          if (entry.locked) {
            lockedViolations.push(`${chk.label} (${actual} ≠ ${expected})`);
          }
        }
      }

      return {
        tenantId: t.id,
        tenantName: t.name,
        plan: t.plan,
        alignedCount,
        totalChecks,
        driftedFields,
        lockedViolations,
      };
    });
}

export function persistGlobalDefaults(next: GlobalDefaultValues): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(GLOBAL_DEFAULTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage quota */
    }
  }
  const rawPlan = next.d1?.value ?? "scale";
  const defaultPlan: "starter" | "growth" | "scale" | "enterprise" =
    rawPlan === "starter" || rawPlan === "growth" || rawPlan === "scale" || rawPlan === "enterprise"
      ? rawPlan
      : "scale";
  updatePlatformGovernance((g) => ({
    ...g,
    globalDefaults: {
      requireAdmin2fa: next.d11?.toggle ?? true,
      maxDailyDrawdownPct: Number(next.d6?.value) || 5,
      minPayoutUsd: Number(next.d8?.value) || 50,
      defaultPlan,
    },
  }));
}
