"use client";

/**
 * Feature-flag registry — R7 I11 (persistence) + R9 W6 UC-P1.
 *
 * Single write path for every feature flag across Platform Admin:
 * persists under `pfaas:platform-admin:feature-flags`, mirrors enabled
 * state into `@pfaas/platform-core` governance snapshot, appends a
 * `recordAudit` row (Platform Audit Log), and emits a `@pfaas/lifecycle`
 * event (`entity.kind === "flag"`).
 */

import { useMemo, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { updatePlatformGovernance } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants, updateTenant } from "@/lib/platform/tenant-store";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import type { TenantContext } from "@/lib/platform/types";

const STORAGE_KEY = "pfaas:platform-admin:feature-flags";
const FLAG_ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export const ROLLOUT_STAGES = [0, 25, 50, 100] as const;
export type RolloutStage = (typeof ROLLOUT_STAGES)[number];

export type FeatureFlagCategory =
  | "kill-switch"
  | "trading-risk"
  | "payouts-billing"
  | "growth-channels"
  | "ai-analytics"
  | "platform-infra";

export const FLAG_ENVIRONMENTS = ["all", "production", "staging", "canary"] as const;
export type FlagEnvironment = (typeof FLAG_ENVIRONMENTS)[number];
export type TargetEnvironment = Exclude<FlagEnvironment, "all">;

export const FLAG_CATEGORY_META: Record<
  FeatureFlagCategory,
  { label: string; shortLabel: string }
> = {
  "kill-switch": { label: "Kill Switches", shortLabel: "Kill Switch" },
  "trading-risk": { label: "Trading & Risk", shortLabel: "Trading & Risk" },
  "payouts-billing": { label: "Payouts & Billing", shortLabel: "Payouts & Billing" },
  "growth-channels": { label: "Growth & Channels", shortLabel: "Growth" },
  "ai-analytics": { label: "AI & Analytics", shortLabel: "AI & Analytics" },
  "platform-infra": { label: "Platform & Infra", shortLabel: "Infra" },
};

export interface RolloutHistoryEntry {
  pct: RolloutStage;
  at: string;
  by: string;
}

export interface FlagRollout {
  /** Where the rollout currently stands (0 = not serving yet). */
  stage: RolloutStage;
  /** Auto-rollback criterion — the condition that makes us pull back. */
  criterion: string;
  /** Per-stage audit trail: every stage advance lands here. */
  history: RolloutHistoryEntry[];
}

export interface FeatureFlag {
  id: string;
  name: string;
  description: string;
  scope: "global" | "tenant-override" | "environment";
  enabled: boolean;
  isKillSwitch?: boolean;
  updatedBy: string;
  /** ISO timestamp of the last change (§1 rule 5: fixture dates only). */
  updatedAt: string;
  /** Staged rollout state — global flags only (UC-P1). */
  rollout?: FlagRollout;
  /** Domain grouping for filtering and governance views. */
  category?: FeatureFlagCategory;
  /** Optional linked module id from `module-catalog.ts`. */
  moduleId?: string;
  /** Target environment scope (`all` applies everywhere). */
  environment?: FlagEnvironment;
  /** Responsible team or operator. */
  owner?: string;
  /** Free-form filter tags. */
  tags?: string[];
  /** Soft-archived flags are disabled and hidden from default active counts. */
  archived?: boolean;
  /** True for operator-created custom flags. */
  isCustom?: boolean;
}

export interface CreateFeatureFlagInput {
  id: string;
  name: string;
  description: string;
  scope: FeatureFlag["scope"];
  category: FeatureFlagCategory;
  moduleId?: string;
  environment?: FlagEnvironment;
  owner?: string;
  tags?: string[];
  isKillSwitch?: boolean;
  enabled?: boolean;
  stage?: RolloutStage;
  criterion?: string;
}

export type FlagEvaluationSource =
  | "emergency_control"
  | "archived"
  | "disabled"
  | "environment_mismatch"
  | "tenant_override"
  | "rollout_included"
  | "rollout_excluded"
  | "global_enabled";

export interface FlagEvaluationResult {
  active: boolean;
  source: FlagEvaluationSource;
  reason: string;
  bucket?: number;
}

/** What a flag touches — computed from the tenant-store, never guessed. */
export interface BlastRadius {
  tenants: TenantContext[];
  accounts: number;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function hashBucket(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100;
}

/* ------------------------------------------------------------------ */
/* Seed (27 flags: 8 core + 7 tenant gates + 12 platform controls)     */
/* ------------------------------------------------------------------ */

const SEED: FeatureFlag[] = [
  // ── Original 8 flags (IDs preserved verbatim) ──
  {
    id: "evaluation-pause",
    name: "Evaluation Pause",
    description: "Pause all challenge evaluations globally across live firms.",
    scope: "global",
    enabled: false,
    isKillSwitch: true,
    category: "kill-switch",
    moduleId: "challenges",
    environment: "all",
    owner: "Platform Risk",
    tags: ["emergency", "challenges"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(5),
  },
  {
    id: "auto-approval",
    name: "Auto-Approval",
    description: "Enable automatic payout approvals beneath tenant policy thresholds.",
    scope: "global",
    enabled: true,
    category: "payouts-billing",
    moduleId: "payouts",
    environment: "production",
    owner: "Treasury Ops",
    tags: ["payouts", "automation"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(12),
  },
  {
    id: "payment-rail",
    name: "Payment Rail Override",
    description: "Force checkout payment routing through Match2Pay instead of NOWPayments.",
    scope: "environment",
    enabled: false,
    category: "payouts-billing",
    moduleId: "checkout-payments",
    environment: "production",
    owner: "Payments Team",
    tags: ["checkout", "failover"],
    updatedBy: "Priya Nair",
    updatedAt: daysAgo(3),
  },
  {
    id: "new-onboarding",
    name: "New Onboarding Flow",
    description: "Use the v2 tenant onboarding wizard and automated KYB checklist.",
    scope: "global",
    enabled: true,
    category: "platform-infra",
    moduleId: "settings",
    environment: "all",
    owner: "Growth Platform",
    tags: ["onboarding", "wizard"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(8),
    rollout: {
      stage: 100,
      criterion: "Wizard completion rate below 60% for 24h",
      history: [
        { pct: 25, at: daysAgo(8), by: "Sarah Chen" },
        { pct: 50, at: daysAgo(7), by: "Sarah Chen" },
        { pct: 100, at: daysAgo(6), by: "Sarah Chen" },
      ],
    },
  },
  {
    id: "ai-insights-beta",
    name: "AI Insights (Beta)",
    description: "Enable AI-generated insights cards and anomaly narratives inside Prop Admin.",
    scope: "global",
    enabled: true,
    category: "ai-analytics",
    moduleId: "ai",
    environment: "all",
    owner: "AI Platform",
    tags: ["ai", "beta"],
    updatedBy: "Daniel Cooper",
    updatedAt: daysAgo(2),
    rollout: {
      stage: 50,
      criterion: "Insight error rate above 5% or p95 latency above 3s",
      history: [
        { pct: 25, at: daysAgo(2), by: "Daniel Cooper" },
        { pct: 50, at: daysAgo(1), by: "Daniel Cooper" },
      ],
    },
  },
  {
    id: "experimental-chart",
    name: "Experimental Chart Library",
    description: "Render analytics charts with the next-gen D3 visualization engine.",
    scope: "environment",
    enabled: false,
    category: "ai-analytics",
    moduleId: "analytics",
    environment: "staging",
    owner: "Design Systems",
    tags: ["ui", "charts"],
    updatedBy: "Elena Rossi",
    updatedAt: daysAgo(1),
  },
  {
    id: "mobile-app",
    name: "Mobile App Access",
    description: "Enable the white-label iOS & Android companion app for entitled firms.",
    scope: "tenant-override",
    enabled: true,
    category: "growth-channels",
    moduleId: "mobile-app",
    environment: "all",
    owner: "Mobile Engineering",
    tags: ["mobile", "white-label"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(20),
  },
  {
    id: "developer-api",
    name: "Developer API",
    description: "Enable public REST/GraphQL Developer API access and key issuance for tenants.",
    scope: "global",
    enabled: true,
    category: "platform-infra",
    moduleId: "developer-api",
    environment: "all",
    owner: "API Platform",
    tags: ["api", "webhooks"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(15),
  },

  // ── 7 real `enabledFeatures` tenant gates referenced across the codebase ──
  {
    id: "challenges.two-phase",
    name: "Two-Phase Challenges",
    description: "Unlock Phase 1 + Phase 2 evaluation workflows in Challenges and Checkout.",
    scope: "tenant-override",
    enabled: true,
    category: "trading-risk",
    moduleId: "challenges",
    environment: "all",
    owner: "Evaluation Engine",
    tags: ["tenant-gate", "challenges"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(18),
  },
  {
    id: "risk.daily-drawdown",
    name: "Daily Drawdown Guard",
    description: "Enforce real-time daily drawdown checks and auto-flatten breaches per firm.",
    scope: "tenant-override",
    enabled: true,
    category: "trading-risk",
    moduleId: "risk",
    environment: "all",
    owner: "Risk Engineering",
    tags: ["tenant-gate", "risk"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(14),
  },
  {
    id: "analytics.advanced",
    name: "Advanced Analytics Widget",
    description: "Gates the Advanced Analytics AI widget declared in the Analytics module.",
    scope: "tenant-override",
    enabled: true,
    category: "ai-analytics",
    moduleId: "analytics",
    environment: "all",
    owner: "BI Team",
    tags: ["tenant-gate", "analytics"],
    updatedBy: "Daniel Cooper",
    updatedAt: daysAgo(10),
  },
  {
    id: "analytics.cohorts",
    name: "Cohort Attribution",
    description: "Enable cohort retention curves and campaign ROI attribution dashboards.",
    scope: "tenant-override",
    enabled: true,
    category: "ai-analytics",
    moduleId: "analytics",
    environment: "all",
    owner: "BI Team",
    tags: ["tenant-gate", "cohorts"],
    updatedBy: "Daniel Cooper",
    updatedAt: daysAgo(9),
  },
  {
    id: "ai.insights",
    name: "AI Insights Feed",
    description: "Tenant entitlement gate enabling automated anomaly detection narratives.",
    scope: "tenant-override",
    enabled: true,
    category: "ai-analytics",
    moduleId: "ai",
    environment: "all",
    owner: "AI Platform",
    tags: ["tenant-gate", "ai"],
    updatedBy: "Daniel Cooper",
    updatedAt: daysAgo(6),
  },
  {
    id: "kyc.automated",
    name: "Automated KYC Screening",
    description: "Route submitted trader ID documents through automated liveness & AML checks.",
    scope: "tenant-override",
    enabled: true,
    category: "trading-risk",
    moduleId: "kyc",
    environment: "all",
    owner: "Compliance Ops",
    tags: ["tenant-gate", "kyc"],
    updatedBy: "Priya Nair",
    updatedAt: daysAgo(11),
  },
  {
    id: "evaluations.halted",
    name: "Evaluations Halted",
    description: "Emergency tenant-level halt blocking new challenge evaluation progression.",
    scope: "tenant-override",
    enabled: false,
    isKillSwitch: true,
    category: "kill-switch",
    moduleId: "risk",
    environment: "all",
    owner: "Platform Risk",
    tags: ["emergency", "tenant-halt"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(7),
  },

  // ── 12 platform-wide operational flags & kill switches ──
  {
    id: "payouts.freeze-all",
    name: "Freeze All Payout Disbursements",
    description: "Global emergency stop halting outbound wire, crypto, and wallet payout executions.",
    scope: "global",
    enabled: false,
    isKillSwitch: true,
    category: "kill-switch",
    moduleId: "payouts",
    environment: "all",
    owner: "Treasury Ops",
    tags: ["emergency", "payouts"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(16),
  },
  {
    id: "bridge.auto-failover",
    name: "Execution Bridge Auto-Failover",
    description: "Emergency switch controlling automated failover across MT5/cTrader/Rithmic bridges.",
    scope: "global",
    enabled: false,
    isKillSwitch: true,
    category: "kill-switch",
    moduleId: "trading",
    environment: "all",
    owner: "Trading Infra",
    tags: ["emergency", "bridge"],
    updatedBy: "Elena Rossi",
    updatedAt: daysAgo(4),
  },
  {
    id: "payouts.instant-crypto",
    name: "Instant Crypto Payouts",
    description: "Streamline verified USDC/USDT withdrawals through automated MPC treasury signing.",
    scope: "global",
    enabled: true,
    category: "payouts-billing",
    moduleId: "crypto-treasury",
    environment: "production",
    owner: "Treasury Ops",
    tags: ["crypto", "payouts"],
    updatedBy: "Priya Nair",
    updatedAt: daysAgo(5),
    rollout: {
      stage: 50,
      criterion: "On-chain confirmation failure rate > 1.5% over 15 minutes",
      history: [
        { pct: 25, at: daysAgo(7), by: "Priya Nair" },
        { pct: 50, at: daysAgo(5), by: "Priya Nair" },
      ],
    },
  },
  {
    id: "checkout.psp-failover",
    name: "Checkout PSP Auto-Failover",
    description: "Retry soft-declined card checkouts across secondary acquirer rails automatically.",
    scope: "global",
    enabled: true,
    category: "payouts-billing",
    moduleId: "checkout-payments",
    environment: "production",
    owner: "Payments Team",
    tags: ["checkout", "resilience"],
    updatedBy: "Priya Nair",
    updatedAt: daysAgo(10),
    rollout: {
      stage: 100,
      criterion: "Authorization rate drop > 8% vs 7-day rolling baseline",
      history: [
        { pct: 25, at: daysAgo(14), by: "Priya Nair" },
        { pct: 50, at: daysAgo(12), by: "Priya Nair" },
        { pct: 100, at: daysAgo(10), by: "Priya Nair" },
      ],
    },
  },
  {
    id: "dunning.auto-soft-lock",
    name: "Automated Dunning Soft-Lock",
    description: "Restrict new challenge checkouts for firms past the dunning grace window.",
    scope: "global",
    enabled: true,
    category: "payouts-billing",
    moduleId: "billing-invoicing",
    environment: "production",
    owner: "Revenue Ops",
    tags: ["billing", "dunning"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(3),
    rollout: {
      stage: 25,
      criterion: "False-positive invoice lock complaints >= 2 in 24h",
      history: [{ pct: 25, at: daysAgo(3), by: "Marcus Webb" }],
    },
  },
  {
    id: "battle-arena.cross-challenge",
    name: "Cross-Challenge Battle Matching",
    description: "Allow traders from different challenge sizes to compete via normalized scoring.",
    scope: "global",
    enabled: true,
    category: "growth-channels",
    moduleId: "battle-arena",
    environment: "all",
    owner: "Arena Team",
    tags: ["battles", "matching"],
    updatedBy: "Elena Rossi",
    updatedAt: daysAgo(4),
    rollout: {
      stage: 50,
      criterion: "Fair-play dispute rate exceeds 3% of settled matches",
      history: [
        { pct: 25, at: daysAgo(6), by: "Elena Rossi" },
        { pct: 50, at: daysAgo(4), by: "Elena Rossi" },
      ],
    },
  },
  {
    id: "certificates.public-verify",
    name: "Public QR Certificate Verification",
    description: "Serve public cryptographic attestation pages for issued pass and payout certificates.",
    scope: "global",
    enabled: true,
    category: "growth-channels",
    moduleId: "certificates",
    environment: "production",
    owner: "Growth Platform",
    tags: ["certificates", "public"],
    updatedBy: "Sarah Chen",
    updatedAt: daysAgo(13),
  },
  {
    id: "web-terminal.one-click",
    name: "Web Terminal One-Click Trading",
    description: "Allow entitled firms to enable instant market orders without confirmation dialogs.",
    scope: "tenant-override",
    enabled: true,
    category: "trading-risk",
    moduleId: "web-terminal",
    environment: "all",
    owner: "Trading Infra",
    tags: ["terminal", "execution"],
    updatedBy: "Elena Rossi",
    updatedAt: daysAgo(8),
  },
  {
    id: "fraud.consortium-blocking",
    name: "Fraud Consortium Auto-Blocking",
    description: "Automatically quarantine signups matching hashed cross-tenant fraud signatures.",
    scope: "global",
    enabled: true,
    category: "trading-risk",
    moduleId: "fraud-shield",
    environment: "production",
    owner: "Compliance Ops",
    tags: ["fraud", "security"],
    updatedBy: "Priya Nair",
    updatedAt: daysAgo(2),
    rollout: {
      stage: 50,
      criterion: "Appeal overturn rate exceeds 10% across quarantined traders",
      history: [
        { pct: 25, at: daysAgo(5), by: "Priya Nair" },
        { pct: 50, at: daysAgo(2), by: "Priya Nair" },
      ],
    },
  },
  {
    id: "ai-copilot.autonomous-actions",
    name: "AI Copilot Multi-Step Flows",
    description: "Allow AI Task Copilot to stage guided multi-step operational actions with confirmation.",
    scope: "global",
    enabled: true,
    category: "ai-analytics",
    moduleId: "ai-copilot",
    environment: "all",
    owner: "AI Platform",
    tags: ["copilot", "automation"],
    updatedBy: "Daniel Cooper",
    updatedAt: daysAgo(1),
    rollout: {
      stage: 25,
      criterion: "User cancellation rate on staged plans exceeds 40%",
      history: [{ pct: 25, at: daysAgo(1), by: "Daniel Cooper" }],
    },
  },
  {
    id: "market-data.cme-redistribution",
    name: "CME Redistribution Audit Metering",
    description: "Enforce strict subscriber-level entitlement logging for exchange audit readiness.",
    scope: "environment",
    enabled: true,
    category: "platform-infra",
    moduleId: "market-data",
    environment: "production",
    owner: "Market Data Ops",
    tags: ["cme", "compliance"],
    updatedBy: "Marcus Webb",
    updatedAt: daysAgo(11),
  },
  {
    id: "sandbox.blueprint-promotion",
    name: "Golden Blueprint Promotion",
    description: "Allow canary-ring sandboxes to push validated config diffs directly to production.",
    scope: "environment",
    enabled: false,
    category: "platform-infra",
    moduleId: "sandbox-staging",
    environment: "canary",
    owner: "Release Engineering",
    tags: ["canary", "blueprints"],
    updatedBy: "Elena Rossi",
    updatedAt: daysAgo(3),
  },
];

const isFlag = (x: unknown): x is FeatureFlag =>
  !!x && typeof x === "object" && typeof (x as FeatureFlag).id === "string";

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

function readRaw(): FeatureFlag[] {
  if (typeof window === "undefined") return SEED.map((f) => ({ ...f }));
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    // Seed → stored (stored wins): flags added to seed later still appear
    // for operators whose browser already persisted an older set.
    const byId = new Map<string, FeatureFlag>(SEED.map((f) => [f.id, { ...f }]));
    if (Array.isArray(stored)) {
      for (const raw of stored) {
        if (!isFlag(raw)) continue;
        byId.set(raw.id, { ...(byId.get(raw.id) ?? {}), ...raw });
      }
    }
    return [...byId.values()];
  } catch {
    return SEED.map((f) => ({ ...f }));
  }
}

function writeRaw(next: FeatureFlag[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* best-effort persistence */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function getSnapshot(): string {
  return JSON.stringify(readRaw());
}
function getServerSnapshot(): string {
  return JSON.stringify(SEED);
}

export function readFeatureFlags(): FeatureFlag[] {
  return readRaw().map((f) => ({ ...f }));
}

export function useFeatureFlags(): FeatureFlag[] {
  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return useMemo(() => JSON.parse(raw) as FeatureFlag[], [raw]);
}

/* ------------------------------------------------------------------ */
/* Blast radius (UC-P1) & evaluation simulator                         */
/* ------------------------------------------------------------------ */

export function blastRadiusFor(
  flag: Pick<FeatureFlag, "id" | "scope">,
  selectedTenantIds?: string[],
): BlastRadius {
  const live = readTenants().filter(
    (t) => t.id !== "platform" && t.status !== "terminated",
  );
  const tenants =
    flag.scope === "tenant-override"
      ? live.filter((t) =>
          selectedTenantIds
            ? selectedTenantIds.includes(t.id)
            : t.enabledFeatures.includes(flag.id),
        )
      : live;
  const accounts = tenants.reduce(
    (s, t) => s + getTenantAccounts(t.id).length,
    0,
  );
  return { tenants, accounts };
}

export function evaluateFlagForTenant(
  flag: FeatureFlag,
  tenant: TenantContext,
  environment: TargetEnvironment,
  emergencyControlState: "normal" | "pending" | "pending_approval" | "engaged" = "normal",
): FlagEvaluationResult {
  if (emergencyControlState === "engaged") {
    return {
      active: false,
      source: "emergency_control",
      reason: "Emergency control (flag_kill_switches) is engaged fleet-wide.",
    };
  }

  if (flag.archived) {
    return {
      active: false,
      source: "archived",
      reason: "Flag is archived and inactive.",
    };
  }

  if (!flag.enabled) {
    return {
      active: false,
      source: "disabled",
      reason: "Master flag switch is disabled.",
    };
  }

  const flagEnv = flag.environment ?? "all";
  if (flagEnv !== "all" && flagEnv !== environment) {
    return {
      active: false,
      source: "environment_mismatch",
      reason: `Scoped to "${flagEnv}" (simulator is running "${environment}").`,
    };
  }

  if (flag.scope === "tenant-override") {
    const granted = tenant.enabledFeatures.includes(flag.id);
    return {
      active: granted,
      source: "tenant_override",
      reason: granted
        ? `${tenant.name} carries "${flag.id}" in enabledFeatures.`
        : `${tenant.name} does not carry "${flag.id}" in enabledFeatures.`,
    };
  }

  if (flag.rollout) {
    const bucket = hashBucket(`${flag.id}:${tenant.id}`);
    const stage = flag.rollout.stage;
    const included = stage >= 100 || (stage > 0 && bucket < stage);
    return {
      active: included,
      source: included ? "rollout_included" : "rollout_excluded",
      bucket,
      reason: included
        ? `Bucket ${bucket} < rollout stage ${stage}% for ${tenant.name}.`
        : `Bucket ${bucket} >= rollout stage ${stage}% for ${tenant.name}.`,
    };
  }

  return {
    active: true,
    source: "global_enabled",
    reason: `Enabled for ${environment} across all live tenants.`,
  };
}

/* ------------------------------------------------------------------ */
/* Writes — each persists + audits + events (single write path)        */
/* ------------------------------------------------------------------ */

export interface FlagDecision {
  actor: string;
  reason?: string;
  stage?: RolloutStage;
  criterion?: string;
  tenantIds?: string[];
}

function touch(flag: FeatureFlag, actor: string, patch: Partial<FeatureFlag>): FeatureFlag {
  return { ...flag, ...patch, updatedBy: actor, updatedAt: new Date().toISOString() };
}

function applyOverride(flagId: string, tenantIds: string[], on: boolean): void {
  if (tenantIds.length === 0) return;
  for (const id of tenantIds) {
    const t = readTenants().find((x) => x.id === id);
    if (!t) continue;
    const has = t.enabledFeatures.includes(flagId);
    if (on && !has) updateTenant(id, { enabledFeatures: [...t.enabledFeatures, flagId] });
    if (!on && has)
      updateTenant(id, {
        enabledFeatures: t.enabledFeatures.filter((f) => f !== flagId),
      });
  }
}

function persistFlags(next: FeatureFlag[]): void {
  writeRaw(next);
  updatePlatformGovernance((g) => ({
    ...g,
    featureFlags: Object.fromEntries(next.map((f) => [f.id, f.enabled && !f.archived])),
  }));
}

export function createFeatureFlag(
  input: CreateFeatureFlagInput,
  actor: string,
): { ok: true; flag: FeatureFlag } | { ok: false; error: string } {
  const id = input.id.trim().toLowerCase();
  if (!FLAG_ID_RE.test(id)) {
    return {
      ok: false,
      error: "Flag key must be 2-64 chars, lowercase alphanumeric, dots, hyphens, or underscores.",
    };
  }
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Flag display name is required." };
  }

  const flags = readRaw();
  if (flags.some((f) => f.id === id)) {
    return { ok: false, error: `A flag with key "${id}" already exists.` };
  }

  const enabled = Boolean(input.enabled);
  const stage: RolloutStage = input.scope === "global" ? (input.stage ?? (enabled ? 25 : 0)) : 100;
  const now = new Date().toISOString();

  const flag: FeatureFlag = {
    id,
    name,
    description: input.description.trim() || `Controls ${name} availability.`,
    scope: input.scope,
    enabled,
    isKillSwitch: Boolean(input.isKillSwitch),
    category: input.category,
    moduleId: input.moduleId && input.moduleId !== "none" ? input.moduleId : undefined,
    environment: input.environment ?? "all",
    owner: input.owner?.trim() || actor,
    tags: input.tags?.map((t) => t.trim()).filter(Boolean),
    archived: false,
    isCustom: true,
    updatedBy: actor,
    updatedAt: now,
    ...(input.scope === "global" && (input.criterion?.trim() || input.stage !== undefined)
      ? {
          rollout: {
            stage,
            criterion: input.criterion?.trim() || "No rollback criterion recorded",
            history: [{ pct: stage, at: now, by: actor }],
          },
        }
      : {}),
  };

  persistFlags([flag, ...flags]);

  recordAudit({
    actor,
    action: "feature-flag.created",
    target: flag.name,
    severity: flag.isKillSwitch ? "warning" : "info",
    detail: `Created custom flag "${flag.id}" (scope ${flag.scope}, category ${flag.category}, env ${flag.environment}).`,
  });

  emitLifecycle({
    entity: { kind: "flag", id: flag.id },
    name: "feature-flag.toggled",
    actor: "platform-admin",
    key: `created:${flag.id}:${Date.now()}`,
    payload: {
      change: "created",
      flagId: flag.id,
      name: flag.name,
      scope: flag.scope,
      enabled: flag.enabled,
      stage,
    },
  });

  return { ok: true, flag };
}

export function updateFeatureFlagMetadata(
  id: string,
  patch: Partial<
    Pick<FeatureFlag, "name" | "description" | "category" | "moduleId" | "environment" | "owner" | "tags">
  >,
  actor: string,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag) return null;

  const updated = touch(flag, actor, {
    ...(patch.name !== undefined ? { name: patch.name.trim() || flag.name } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.moduleId !== undefined
      ? { moduleId: patch.moduleId && patch.moduleId !== "none" ? patch.moduleId : undefined }
      : {}),
    ...(patch.environment !== undefined ? { environment: patch.environment } : {}),
    ...(patch.owner !== undefined ? { owner: patch.owner.trim() } : {}),
    ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
  });

  persistFlags(flags.map((f) => (f.id === id ? updated : f)));

  recordAudit({
    actor,
    action: "feature-flag.metadata_updated",
    target: updated.name,
    severity: "info",
    detail: `Updated metadata for "${updated.id}" (env ${updated.environment ?? "all"}, owner ${updated.owner ?? "unassigned"}).`,
  });

  return updated;
}

export function setFlagArchived(
  id: string,
  archived: boolean,
  actor: string,
  reason?: string,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag) return null;

  const updated = touch(flag, actor, {
    archived,
    ...(archived ? { enabled: false } : {}),
  });
  persistFlags(flags.map((f) => (f.id === id ? updated : f)));

  recordAudit({
    actor,
    action: archived ? "feature-flag.archived" : "feature-flag.restored",
    target: updated.name,
    severity: archived ? "warning" : "info",
    detail: `${archived ? "Archived (and disabled)" : "Restored"} flag "${updated.id}".${reason ? ` Reason: ${reason}` : ""}`,
  });

  emitLifecycle({
    entity: { kind: "flag", id: updated.id },
    name: "feature-flag.toggled",
    actor: "platform-admin",
    key: `archive:${archived}:${Date.now()}`,
    payload: {
      change: archived ? "archived" : "restored",
      flagId: updated.id,
      name: updated.name,
      archived,
      reason: reason ?? "",
    },
  });

  return updated;
}

export function setTenantFlagOverride(
  flagId: string,
  tenantId: string,
  enabled: boolean,
  actor: string,
  reason?: string,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === flagId);
  if (!flag) return null;

  const tenant = readTenants().find((t) => t.id === tenantId);
  if (!tenant) return null;

  const has = tenant.enabledFeatures.includes(flagId);
  if (enabled && !has) {
    updateTenant(tenantId, { enabledFeatures: [...tenant.enabledFeatures, flagId] });
  } else if (!enabled && has) {
    updateTenant(tenantId, {
      enabledFeatures: tenant.enabledFeatures.filter((f) => f !== flagId),
    });
  }

  const updated = touch(flag, actor, {});
  persistFlags(flags.map((f) => (f.id === flagId ? updated : f)));

  recordAudit({
    actor,
    action: enabled ? "feature-flag.tenant_granted" : "feature-flag.tenant_revoked",
    target: `${tenantId}:${flagId}`,
    tenantId,
    severity: flag.isKillSwitch && enabled ? "critical" : "info",
    detail: `${enabled ? "Granted" : "Revoked"} feature flag "${flag.id}" for ${tenant.name}.${reason ? ` Reason: ${reason}` : ""}`,
  });

  emitLifecycle({
    entity: { kind: "flag", id: flag.id },
    name: "feature-flag.toggled",
    actor: "platform-admin",
    key: `tenant:${tenantId}:${enabled}:${Date.now()}`,
    payload: {
      change: "tenant-override",
      flagId: flag.id,
      name: flag.name,
      tenantId,
      tenantName: tenant.name,
      enabled,
      reason: reason ?? "",
    },
  });

  return updated;
}

/**
 * Flip a flag (UC-P1): persists, records the audit row and emits
 * `feature-flag.toggled`. Global flags also start their staged rollout
 * at `stage` (default 100 — no staging requested).
 */
export function setFlagEnabled(
  id: string,
  enabled: boolean,
  d: FlagDecision,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag) return null;

  const stage: RolloutStage = flag.scope === "global" ? (d.stage ?? 100) : 100;
  const radius = blastRadiusFor(flag, d.tenantIds);
  const updated = touch(flag, d.actor, {
    enabled,
    ...(enabled && flag.scope === "global"
      ? {
          rollout: {
            stage,
            criterion:
              d.criterion?.trim() ||
              flag.rollout?.criterion ||
              "No rollback criterion recorded",
            history: [
              ...(flag.rollout?.history ?? []),
              { pct: stage, at: new Date().toISOString(), by: d.actor },
            ],
          },
        }
      : {}),
  });

  persistFlags(flags.map((f) => (f.id === id ? updated : f)));
  if (flag.scope === "tenant-override") {
    applyOverride(
      id,
      d.tenantIds ??
        readTenants()
          .filter((t) => t.enabledFeatures.includes(id))
          .map((t) => t.id),
      enabled,
    );
  }

  recordAudit({
    actor: d.actor,
    action: enabled ? "feature-flag.enabled" : "feature-flag.disabled",
    target: updated.name,
    severity: updated.isKillSwitch && enabled ? "critical" : "info",
    detail:
      `${enabled ? "Enabled" : "Disabled"} (scope ${updated.scope}` +
      (flag.scope === "global" ? `, rollout ${stage}%` : "") +
      `) — affects ${radius.tenants.length} tenant(s), ${radius.accounts} account(s).` +
      (d.reason ? ` Reason: ${d.reason}` : "") +
      (updated.rollout ? ` Rollback criterion: ${updated.rollout.criterion}.` : ""),
  });

  emitLifecycle({
    entity: { kind: "flag", id: updated.id },
    name: "feature-flag.toggled",
    actor: "platform-admin",
    key: `toggled:${enabled}:${Date.now()}`,
    payload: {
      flagId: updated.id,
      name: updated.name,
      scope: updated.scope,
      enabled,
      stage,
      criterion: updated.rollout?.criterion ?? null,
      affectedTenants: radius.tenants.length,
      affectedAccounts: radius.accounts,
      tenantIds: radius.tenants.map((t) => t.id),
      reason: d.reason ?? "",
    },
  });
  return updated;
}

/** Advance a global flag's rollout to the next stage (UC-P1). */
export function advanceRollout(
  id: string,
  pct: RolloutStage,
  d: FlagDecision,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag?.rollout) return null;
  const from = flag.rollout.stage;
  const radius = blastRadiusFor(flag);
  const updated = touch(flag, d.actor, {
    enabled: pct > 0,
    rollout: {
      ...flag.rollout,
      stage: pct,
      criterion: d.criterion?.trim() || flag.rollout.criterion,
      history: [...flag.rollout.history, { pct, at: new Date().toISOString(), by: d.actor }],
    },
  });
  persistFlags(flags.map((f) => (f.id === id ? updated : f)));

  recordAudit({
    actor: d.actor,
    action: "feature-flag.rollout_stage",
    target: updated.name,
    severity: "info",
    detail: `Rollout ${from}% to ${pct}% — affects ${radius.tenants.length} tenant(s), ${radius.accounts} account(s).${d.reason ? ` Reason: ${d.reason}` : ""} Rollback criterion: ${updated.rollout!.criterion}.`,
  });

  emitLifecycle({
    entity: { kind: "flag", id: updated.id },
    name: "feature-flag.rollout-stage",
    actor: "platform-admin",
    key: `stage:${pct}:${Date.now()}`,
    payload: {
      flagId: updated.id,
      name: updated.name,
      from,
      to: pct,
      criterion: updated.rollout!.criterion,
      affectedTenants: radius.tenants.length,
      affectedAccounts: radius.accounts,
      reason: d.reason ?? "",
    },
  });
  return updated;
}

/** Pull a staged rollout back to the previous stage (UC-P1). */
export function rollbackRollout(
  id: string,
  d: FlagDecision,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag?.rollout) return null;
  const idx = ROLLOUT_STAGES.indexOf(flag.rollout.stage);
  const backTo: RolloutStage = ROLLOUT_STAGES[Math.max(0, idx - 1)];
  const updated = touch(flag, d.actor, {
    enabled: backTo > 0,
    rollout: {
      ...flag.rollout,
      stage: backTo,
      history: [...flag.rollout.history, { pct: backTo, at: new Date().toISOString(), by: d.actor }],
    },
  });
  persistFlags(flags.map((f) => (f.id === id ? updated : f)));

  recordAudit({
    actor: d.actor,
    action: "feature-flag.rollout_rollback",
    target: updated.name,
    severity: "warning",
    detail: `Rolled back ${flag.rollout.stage}% to ${backTo}%.${d.reason ? ` Reason: ${d.reason}` : ""} Criterion: ${flag.rollout.criterion}.`,
  });

  emitLifecycle({
    entity: { kind: "flag", id: updated.id },
    name: "feature-flag.rollout-rollback",
    actor: "platform-admin",
    key: `rollback:${flag.rollout.stage}:${Date.now()}`,
    payload: {
      flagId: updated.id,
      name: updated.name,
      from: flag.rollout.stage,
      to: backTo,
      criterion: flag.rollout.criterion,
      reason: d.reason ?? "",
    },
  });
  return updated;
}

/** Record (or change) the auto-rollback criterion without a flip. */
export function setRolloutCriterion(
  id: string,
  criterion: string,
  d: FlagDecision,
): FeatureFlag | null {
  const flags = readRaw();
  const flag = flags.find((f) => f.id === id);
  if (!flag) return null;
  const previous = flag.rollout?.criterion ?? "";
  const updated = touch(flag, d.actor, {
    rollout: {
      stage: flag.rollout?.stage ?? 100,
      criterion: criterion.trim() || "No rollback criterion recorded",
      history: flag.rollout?.history ?? [],
    },
  });
  persistFlags(flags.map((f) => (f.id === id ? updated : f)));

  recordAudit({
    actor: d.actor,
    action: "feature-flag.rollback_criterion",
    target: updated.name,
    severity: "info",
    detail: `Rollback criterion updated${previous ? ` (was "${previous}")` : ""}: "${updated.rollout!.criterion}".`,
  });
  emitLifecycle({
    entity: { kind: "flag", id: updated.id },
    name: "feature-flag.toggled",
    actor: "platform-admin",
    key: `criterion:${Date.now()}`,
    payload: {
      flagId: updated.id,
      name: updated.name,
      change: "criterion",
      criterion: updated.rollout!.criterion,
      previous,
    },
  });
  return updated;
}
