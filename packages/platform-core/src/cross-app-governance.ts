/**
 * Cross-App Governance, Promo Catalog, Support Tickets, Challenge Templates & Appeals Sync
 *
 * All keys conform to the repo-wide `pfaas:demo:` prefix and emit both same-tab
 * CustomEvents and cross-tab `storage` listener notifications so Super-Admin,
 * Prop Firm Operator, and Trader Portal stay coherently synchronized on mock data.
 */

import { RESTRICTED_COUNTRIES } from "./prop-benchmarks";
import { resetTenantMigrations } from "./tenant-migrations";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function makeChannel(storageKey: string, eventName: string) {
  let version = 0;
  const listeners = new Set<() => void>();
  let bound = false;

  function notify() {
    version += 1;
    listeners.forEach((fn) => fn());
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent(eventName));
      } catch {
        // ignore
      }
    }
  }

  function bind() {
    if (bound || typeof window === "undefined") return;
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === storageKey || e.key === null) {
        version += 1;
        listeners.forEach((fn) => fn());
      }
    });
  }

  return {
    subscribe(fn: () => void): () => void {
      bind();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getVersion(): number {
      return version;
    },
    notify,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Shared Platform Governance Snapshot (`pfaas:demo:platform-governance`)   */
/* -------------------------------------------------------------------------- */

export const PLATFORM_GOVERNANCE_STORAGE_KEY = "pfaas:demo:platform-governance";
export const PLATFORM_GOVERNANCE_EVENT = "pfaas:platform-governance-updated";

export interface SharedPlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: "info" | "warning" | "critical";
  audience: "all" | "prop-admin" | "trader";
  publishedAt: string;
  publishedBy: string;
  active: boolean;
}

export interface SharedTenantBrandOverride {
  brandTitle?: string;
  primaryColor?: string;
  customDomain?: string;
  updatedAt: string;
}

export interface PlatformGovernanceSnapshot {
  platformHalt: boolean;
  maintenanceMode: boolean;
  relayPaused: boolean;
  haltReason?: string;
  /** Map of moduleId -> true when kill-switched off fleet-wide. */
  moduleKillSwitches: Record<string, boolean>;
  /** Map of featureFlagKey -> enabled boolean. */
  featureFlags: Record<string, boolean>;
  /** Tenant IDs currently suspended by Super-Admin. */
  suspendedTenantIds: string[];
  /** Fleet-wide restricted/sanctioned ISO-2 country codes. */
  sanctionedCountries: string[];
  /** Fleet-wide banned trader email/document hashes or exact emails. */
  sanctionedIdentities: Array<{
    id: string;
    value: string;
    type: "email" | "document" | "ip";
    reason: string;
    addedBy: string;
    addedAt: string;
  }>;
  /** Platform announcements broadcast to Prop Admin / Trader Portal. */
  announcements: SharedPlatformAnnouncement[];
  /** Global defaults pushed by Super-Admin. */
  globalDefaults: {
    requireAdmin2fa: boolean;
    maxDailyDrawdownPct: number;
    minPayoutUsd: number;
    defaultPlan: "starter" | "growth" | "scale" | "enterprise";
  };
  /** Per-tenant branding overrides pushed from White-Label Studio. */
  tenantBranding: Record<string, SharedTenantBrandOverride>;
  updatedAt: string;
}

const DEFAULT_GOVERNANCE: PlatformGovernanceSnapshot = {
  platformHalt: false,
  maintenanceMode: false,
  relayPaused: false,
  moduleKillSwitches: {},
  featureFlags: {
    "evaluation-pause": false,
    "auto-approval": true,
    "payment-rail": true,
    "ai-insights-beta": true,
    "developer-api": true,
  },
  suspendedTenantIds: [],
  sanctionedCountries: RESTRICTED_COUNTRIES.map((c) => c.iso),
  sanctionedIdentities: [
    {
      id: "sanc-01",
      value: "blocked.ofac@example.com",
      type: "email",
      reason: "OFAC SDN list match — fleet-wide block",
      addedBy: "Platform Compliance",
      addedAt: "2026-10-01T00:00:00.000Z",
    },
  ],
  announcements: [],
  globalDefaults: {
    requireAdmin2fa: true,
    maxDailyDrawdownPct: 5,
    minPayoutUsd: 100,
    defaultPlan: "growth",
  },
  tenantBranding: {},
  updatedAt: "2026-12-15T00:00:00.000Z",
};

const govChannel = makeChannel(PLATFORM_GOVERNANCE_STORAGE_KEY, PLATFORM_GOVERNANCE_EVENT);

export const subscribePlatformGovernance = govChannel.subscribe;
export const getPlatformGovernanceVersion = govChannel.getVersion;

export function readPlatformGovernance(): PlatformGovernanceSnapshot {
  if (typeof window === "undefined") return DEFAULT_GOVERNANCE;
  try {
    const raw = window.localStorage.getItem(PLATFORM_GOVERNANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_GOVERNANCE;
    const parsed = JSON.parse(raw) as Partial<PlatformGovernanceSnapshot>;
    return {
      ...DEFAULT_GOVERNANCE,
      ...parsed,
      moduleKillSwitches: {
        ...DEFAULT_GOVERNANCE.moduleKillSwitches,
        ...(parsed.moduleKillSwitches ?? {}),
      },
      featureFlags: {
        ...DEFAULT_GOVERNANCE.featureFlags,
        ...(parsed.featureFlags ?? {}),
      },
      suspendedTenantIds: Array.isArray(parsed.suspendedTenantIds)
        ? parsed.suspendedTenantIds
        : DEFAULT_GOVERNANCE.suspendedTenantIds,
      sanctionedCountries: Array.isArray(parsed.sanctionedCountries)
        ? parsed.sanctionedCountries
        : DEFAULT_GOVERNANCE.sanctionedCountries,
      sanctionedIdentities: Array.isArray(parsed.sanctionedIdentities)
        ? parsed.sanctionedIdentities
        : DEFAULT_GOVERNANCE.sanctionedIdentities,
      announcements: Array.isArray(parsed.announcements)
        ? parsed.announcements
        : DEFAULT_GOVERNANCE.announcements,
      globalDefaults: {
        ...DEFAULT_GOVERNANCE.globalDefaults,
        ...(parsed.globalDefaults ?? {}),
      },
      tenantBranding: {
        ...DEFAULT_GOVERNANCE.tenantBranding,
        ...(parsed.tenantBranding ?? {}),
      },
    };
  } catch {
    return DEFAULT_GOVERNANCE;
  }
}

export function updatePlatformGovernance(
  updater: (current: PlatformGovernanceSnapshot) => PlatformGovernanceSnapshot,
): PlatformGovernanceSnapshot {
  const next = {
    ...updater(readPlatformGovernance()),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PLATFORM_GOVERNANCE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  govChannel.notify();
  return next;
}

export function resetPlatformGovernance(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(PLATFORM_GOVERNANCE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  govChannel.notify();
}

export function checkGlobalSanctionsMatch(input: {
  countryCode?: string;
  email?: string;
  ip?: string;
  documentId?: string;
}): { blocked: boolean; reason?: string } {
  const gov = readPlatformGovernance();
  if (input.countryCode) {
    const code = input.countryCode.trim().toUpperCase();
    if (gov.sanctionedCountries.includes(code)) {
      return { blocked: true, reason: `Jurisdiction ${code} is blocked under platform-wide sanctions policy.` };
    }
  }
  const checks: Array<{ type: "email" | "ip" | "document"; val?: string }> = [
    { type: "email", val: input.email?.trim().toLowerCase() },
    { type: "ip", val: input.ip?.trim() },
    { type: "document", val: input.documentId?.trim().toLowerCase() },
  ];
  for (const c of checks) {
    if (!c.val) continue;
    const hit = gov.sanctionedIdentities.find(
      (s) => s.type === c.type && s.value.trim().toLowerCase() === c.val,
    );
    if (hit) {
      return { blocked: true, reason: `Fleet sanctions match (${hit.type}): ${hit.reason}` };
    }
  }
  return { blocked: false };
}

/* -------------------------------------------------------------------------- */
/* 2. Shared Promo, Affiliate & Recovery Coupon Catalog (`pfaas:demo:shared-promos`) */
/* -------------------------------------------------------------------------- */

export const SHARED_PROMOS_STORAGE_KEY = "pfaas:demo:shared-promos";
export const SHARED_PROMOS_EVENT = "pfaas:shared-promos-updated";

export interface SharedPromoCoupon {
  code: string;
  discountPct: number;
  source: "platform" | "prop-admin" | "affiliate" | "recovery" | "winback";
  description: string;
  affiliateCode?: string;
  active: boolean;
  maxRedemptions?: number;
  redemptions: number;
  createdAt: string;
}

const DEFAULT_SHARED_PROMOS: SharedPromoCoupon[] = [
  { code: "APEX10", discountPct: 10, source: "prop-admin", description: "10% off any challenge or reset", active: true, redemptions: 42, createdAt: "2026-10-01T00:00:00.000Z" },
  { code: "VIP15", discountPct: 15, source: "prop-admin", description: "15% VIP trader loyalty discount", active: true, redemptions: 19, createdAt: "2026-10-05T00:00:00.000Z" },
  { code: "RESET20", discountPct: 20, source: "winback", description: "20% breached account reset offer", active: true, redemptions: 27, createdAt: "2026-10-10T00:00:00.000Z" },
  { code: "MYSTERY25", discountPct: 25, source: "prop-admin", description: "25% flash seasonal promotion", active: true, redemptions: 11, createdAt: "2026-11-01T00:00:00.000Z" },
  { code: "RECOVER10", discountPct: 10, source: "recovery", description: "10% abandoned checkout recovery code", active: true, redemptions: 8, createdAt: "2026-11-15T00:00:00.000Z" },
  { code: "WELCOME25", discountPct: 25, source: "prop-admin", description: "25% first evaluation welcome offer", active: true, redemptions: 64, createdAt: "2026-10-01T00:00:00.000Z" },
  { code: "FLASH25", discountPct: 25, source: "prop-admin", description: "25% weekend flash sale", active: true, redemptions: 31, createdAt: "2026-10-15T00:00:00.000Z" },
  { code: "EARLYBIRD15", discountPct: 15, source: "prop-admin", description: "15% early-bird launch promo", active: true, redemptions: 22, createdAt: "2026-10-01T00:00:00.000Z" },
  { code: "REFERRAL10", discountPct: 10, source: "affiliate", description: "10% partner referral discount", active: true, redemptions: 35, createdAt: "2026-10-01T00:00:00.000Z" },
  { code: "ALEX-APEX15", discountPct: 15, source: "affiliate", description: "15% partner discount by Alex Rivera", affiliateCode: "ALEX-APEX15", active: true, redemptions: 14, createdAt: "2026-10-20T00:00:00.000Z" },
];

const promoChannel = makeChannel(SHARED_PROMOS_STORAGE_KEY, SHARED_PROMOS_EVENT);
export const subscribeSharedPromos = promoChannel.subscribe;
export const getSharedPromosVersion = promoChannel.getVersion;

export function listSharedPromoCoupons(): SharedPromoCoupon[] {
  if (typeof window === "undefined") return DEFAULT_SHARED_PROMOS;
  try {
    const raw = window.localStorage.getItem(SHARED_PROMOS_STORAGE_KEY);
    if (!raw) return DEFAULT_SHARED_PROMOS;
    const parsed = JSON.parse(raw) as SharedPromoCoupon[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SHARED_PROMOS;
  } catch {
    return DEFAULT_SHARED_PROMOS;
  }
}

export function findSharedPromoCoupon(code: string): SharedPromoCoupon | undefined {
  const norm = code.trim().toUpperCase();
  if (!norm) return undefined;
  return listSharedPromoCoupons().find((c) => c.code.toUpperCase() === norm && c.active);
}

export function upsertSharedPromoCoupon(
  input: Omit<SharedPromoCoupon, "createdAt" | "redemptions"> & { redemptions?: number },
): SharedPromoCoupon {
  const norm = input.code.trim().toUpperCase();
  const list = listSharedPromoCoupons();
  const existing = list.find((c) => c.code.toUpperCase() === norm);
  const nextItem: SharedPromoCoupon = {
    ...input,
    code: norm,
    redemptions: input.redemptions ?? existing?.redemptions ?? 0,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  const next = existing
    ? list.map((c) => (c.code.toUpperCase() === norm ? nextItem : c))
    : [nextItem, ...list];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARED_PROMOS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  promoChannel.notify();
  return nextItem;
}

export function redeemSharedPromoCoupon(code: string): SharedPromoCoupon | null {
  const norm = code.trim().toUpperCase();
  const list = listSharedPromoCoupons();
  const existing = list.find((c) => c.code.toUpperCase() === norm && c.active);
  if (!existing) return null;
  const updated: SharedPromoCoupon = { ...existing, redemptions: existing.redemptions + 1 };
  const next = list.map((c) => (c.code.toUpperCase() === norm ? updated : c));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARED_PROMOS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  promoChannel.notify();
  return updated;
}

/* -------------------------------------------------------------------------- */
/* 3. Shared Bidirectional Support Tickets (`pfaas:demo:shared-support-tickets`) */
/* -------------------------------------------------------------------------- */

export const SHARED_SUPPORT_TICKETS_STORAGE_KEY = "pfaas:demo:shared-support-tickets";
export const SHARED_SUPPORT_TICKETS_EVENT = "pfaas:shared-support-tickets-updated";

export interface SharedSupportMessage {
  id: string;
  author: string;
  role: "trader" | "agent" | "system";
  body: string;
  createdAt: string;
  attachmentName?: string;
}

export interface SharedSupportTicket {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail?: string;
  subject: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "pending" | "closed";
  linkedEntityType?: "account" | "payout" | "trade";
  linkedEntityId?: string;
  createdAt: string;
  updatedAt: string;
  messages: SharedSupportMessage[];
}

const ticketChannel = makeChannel(SHARED_SUPPORT_TICKETS_STORAGE_KEY, SHARED_SUPPORT_TICKETS_EVENT);
export const subscribeSharedSupportTickets = ticketChannel.subscribe;
export const getSharedSupportTicketsVersion = ticketChannel.getVersion;

export function listSharedSupportTickets(): SharedSupportTicket[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SHARED_SUPPORT_TICKETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SharedSupportTicket[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSharedSupportTickets(tickets: SharedSupportTicket[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARED_SUPPORT_TICKETS_STORAGE_KEY, JSON.stringify(tickets));
    } catch {
      // ignore
    }
  }
  ticketChannel.notify();
}

export function createSharedSupportTicket(
  input: Omit<SharedSupportTicket, "id" | "createdAt" | "updatedAt" | "status" | "messages"> & {
    id?: string;
    body: string;
    attachmentName?: string;
  },
): SharedSupportTicket {
  const now = new Date().toISOString();
  const id = input.id ?? `SUP-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const ticket: SharedSupportTicket = {
    id,
    tenantId: input.tenantId,
    traderId: input.traderId,
    traderName: input.traderName,
    traderEmail: input.traderEmail,
    subject: input.subject,
    category: input.category,
    priority: input.priority,
    status: "open",
    linkedEntityType: input.linkedEntityType,
    linkedEntityId: input.linkedEntityId,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `msg-${Date.now().toString(36)}`,
        author: input.traderName,
        role: "trader",
        body: input.body,
        createdAt: now,
        attachmentName: input.attachmentName,
      },
    ],
  };
  writeSharedSupportTickets([ticket, ...listSharedSupportTickets().filter((t) => t.id !== id)]);
  return ticket;
}

export function replySharedSupportTicket(
  ticketId: string,
  msg: Omit<SharedSupportMessage, "id" | "createdAt">,
  nextStatus?: SharedSupportTicket["status"],
): SharedSupportTicket | null {
  const list = listSharedSupportTickets();
  const idx = list.findIndex((t) => t.id === ticketId);
  if (idx < 0) return null;
  const now = new Date().toISOString();
  const updated: SharedSupportTicket = {
    ...list[idx],
    status: nextStatus ?? (msg.role === "agent" ? "pending" : "open"),
    updatedAt: now,
    messages: [
      ...list[idx].messages,
      { ...msg, id: `msg-${Date.now().toString(36)}`, createdAt: now },
    ],
  };
  const next = [...list];
  next[idx] = updated;
  writeSharedSupportTickets(next);
  return updated;
}

export function updateSharedSupportTicketStatus(
  ticketId: string,
  status: SharedSupportTicket["status"],
): void {
  const list = listSharedSupportTickets();
  const next = list.map((t) =>
    t.id === ticketId ? { ...t, status, updatedAt: new Date().toISOString() } : t,
  );
  writeSharedSupportTickets(next);
}

/* -------------------------------------------------------------------------- */
/* 4. Shared Published Challenge Templates (`pfaas:demo:shared-challenge-templates`) */
/* -------------------------------------------------------------------------- */

export const SHARED_CHALLENGE_TEMPLATES_STORAGE_KEY = "pfaas:demo:shared-challenge-templates";
export const SHARED_CHALLENGE_TEMPLATES_EVENT = "pfaas:shared-challenge-templates-updated";

export interface SharedChallengeTemplate {
  id: string;
  name: string;
  type: "1-Step Express" | "2-Step Evaluation" | "Instant Funded";
  accountSize: number;
  feeUsd: number;
  profitTargetPct: number;
  dailyLossPct: number;
  maxDrawdownPct: number;
  profitSplitPct: number;
  minTradingDays: number;
  trailingDrawdown: boolean;
  publishedAt: string;
}

const tplChannel = makeChannel(SHARED_CHALLENGE_TEMPLATES_STORAGE_KEY, SHARED_CHALLENGE_TEMPLATES_EVENT);
export const subscribeSharedChallengeTemplates = tplChannel.subscribe;
export const getSharedChallengeTemplatesVersion = tplChannel.getVersion;

export function listSharedChallengeTemplates(): SharedChallengeTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SHARED_CHALLENGE_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SharedChallengeTemplate[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function publishSharedChallengeTemplate(
  tpl: Omit<SharedChallengeTemplate, "publishedAt">,
): SharedChallengeTemplate {
  const record: SharedChallengeTemplate = { ...tpl, publishedAt: new Date().toISOString() };
  const list = listSharedChallengeTemplates().filter((t) => t.id !== tpl.id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        SHARED_CHALLENGE_TEMPLATES_STORAGE_KEY,
        JSON.stringify([record, ...list]),
      );
    } catch {
      // ignore
    }
  }
  tplChannel.notify();
  return record;
}

/* -------------------------------------------------------------------------- */
/* 5. Shared Breach & Outage Appeals Bridge (`pfaas:demo:shared-appeals`)      */
/* -------------------------------------------------------------------------- */

export const SHARED_APPEALS_STORAGE_KEY = "pfaas:demo:shared-appeals";
export const SHARED_APPEALS_EVENT = "pfaas:shared-appeals-updated";

export interface SharedTraderAppeal {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  accountId: string;
  kind: "breach-dispute" | "outage-claim";
  symbol?: string;
  affectedTradeIds: string[];
  reason: string;
  windowStart?: string;
  windowEnd?: string;
  status: "submitted" | "accepted" | "rejected";
  submittedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

const appealChannel = makeChannel(SHARED_APPEALS_STORAGE_KEY, SHARED_APPEALS_EVENT);
export const subscribeSharedAppeals = appealChannel.subscribe;
export const getSharedAppealsVersion = appealChannel.getVersion;

export function listSharedTraderAppeals(): SharedTraderAppeal[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SHARED_APPEALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SharedTraderAppeal[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function submitSharedTraderAppeal(
  input: Omit<SharedTraderAppeal, "id" | "status" | "submittedAt"> & { id?: string },
): SharedTraderAppeal {
  const appeal: SharedTraderAppeal = {
    ...input,
    id: input.id ?? `APL-${Date.now().toString(36).toUpperCase().slice(-5)}`,
    status: "submitted",
    submittedAt: new Date().toISOString(),
  };
  const next = [appeal, ...listSharedTraderAppeals().filter((a) => a.id !== appeal.id)];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARED_APPEALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  appealChannel.notify();
  return appeal;
}

export function decideSharedTraderAppeal(
  appealId: string,
  decision: "accepted" | "rejected",
  decidedBy: string,
  decisionNote: string,
): SharedTraderAppeal | null {
  const list = listSharedTraderAppeals();
  const idx = list.findIndex((a) => a.id === appealId);
  if (idx < 0) return null;
  const updated: SharedTraderAppeal = {
    ...list[idx],
    status: decision,
    decidedAt: new Date().toISOString(),
    decidedBy,
    decisionNote,
  };
  const next = [...list];
  next[idx] = updated;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SHARED_APPEALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  appealChannel.notify();
  return updated;
}

export function resetAllCrossAppSharedStores(): void {
  resetPlatformGovernance();
  resetTenantMigrations();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SHARED_PROMOS_STORAGE_KEY);
      window.localStorage.removeItem(SHARED_SUPPORT_TICKETS_STORAGE_KEY);
      window.localStorage.removeItem(SHARED_CHALLENGE_TEMPLATES_STORAGE_KEY);
      window.localStorage.removeItem(SHARED_APPEALS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  promoChannel.notify();
  ticketChannel.notify();
  tplChannel.notify();
  appealChannel.notify();
}
