/**
 * Cross-App Live Broadcast Bus & 3-Surface Demo Scenario Launcher
 *
 * 1. Global Incident Banner & Maintenance Broadcaster (`pfaas:demo:global-incidents`)
 *    Published from Platform Super-Admin Incident Center and rendered live inside
 *    Prop Firm Operator (`prop-admin`) and Trader Portal (`trader`) via storage + custom events.
 * 2. Cross-App Event Propagation (`pfaas:demo:cross-app-events`)
 *    Propagates live Trader purchases/payout requests and Super-Admin tenant suspensions
 *    into Prop Admin's Attention Center, Live Activity Feed, and Topbar Notification badge.
 * 3. Unified 3-Surface Demo Persona & Scenario Launcher
 *    Lets testers jump across all 3 dashboards in 1 click with pre-seeded scenario states.
 */

import {
  getPlatformAdminBaseUrl,
  getPropAdminBaseUrl,
  getTraderPortalBaseUrl,
} from "./cross-app-handoff";

/* -------------------------------------------------------------------------- */
/* 1. Unified 3-Surface Demo Scenario Catalog                                  */
/* -------------------------------------------------------------------------- */

export type DemoSurfaceId = "platform-admin" | "prop-admin" | "trader";

export type DemoScenarioId =
  | "new-saas-applicant"
  | "super-admin-ops"
  | "prop-firm-owner"
  | "risk-payout-officer"
  | "phase1-trader"
  | "funded-trader"
  | "breached-trader"
  | "top-affiliate";

export interface DemoScenarioSpec {
  id: DemoScenarioId;
  label: string;
  shortLabel: string;
  surface: DemoSurfaceId;
  surfaceLabel: string;
  description: string;
  path: string;
  /** Role/user hint for the target surface. */
  personaHint: string;
  /** Optional target view key for SPA-routed admin shells. */
  viewHint?: string;
}

export const DEMO_SCENARIO_QUERY_PARAM = "demoScenario";

export const DEMO_SCENARIOS: DemoScenarioSpec[] = [
  {
    id: "new-saas-applicant",
    label: "New SaaS Applicant",
    shortLabel: "SaaS Applicant",
    surface: "platform-admin",
    surfaceLabel: "Super-Admin",
    description: "Public /apply Prop Firm onboarding & KYB status tracker",
    path: "/apply",
    personaHint: "applicant",
  },
  {
    id: "super-admin-ops",
    label: "Super-Admin Ops",
    shortLabel: "Super-Admin",
    surface: "platform-admin",
    surfaceLabel: "Super-Admin",
    description: "Fleet governance, KYB underwriting, approvals & incident broadcast",
    path: "/",
    personaHint: "user-super",
    viewHint: "super-overview",
  },
  {
    id: "prop-firm-owner",
    label: "Prop Firm Owner",
    shortLabel: "Firm Owner",
    surface: "prop-admin",
    surfaceLabel: "Prop Operator",
    description: "Alpha Capital console — GridStack workspace, challenges & economics",
    path: "/",
    personaHint: "user-alpha-admin",
    viewHint: "overview",
  },
  {
    id: "risk-payout-officer",
    label: "Risk & Payout Officer",
    shortLabel: "Risk & Payouts",
    surface: "prop-admin",
    surfaceLabel: "Prop Operator",
    description: "Risk manager scoped to pending payouts, breaches & appeals split-view",
    path: "/",
    personaHint: "user-alpha-risk",
    viewHint: "payouts-pending",
  },
  {
    id: "phase1-trader",
    label: "Phase-1 Trader (Near Target)",
    shortLabel: "Phase-1 Trader",
    surface: "trader",
    surfaceLabel: "Trader Portal",
    description: "Active Phase-1 challenge account near profit target + Web Terminal",
    path: "/web-terminal",
    personaHint: "phase1",
  },
  {
    id: "funded-trader",
    label: "Funded Trader (Payout Eligible)",
    shortLabel: "Funded Trader",
    surface: "trader",
    surfaceLabel: "Trader Portal",
    description: "Verified funded account ready for self-service payout & certificates",
    path: "/payout-eligibility",
    personaHint: "funded",
  },
  {
    id: "breached-trader",
    label: "Breached Trader (Appeal Open)",
    shortLabel: "Breached Trader",
    surface: "trader",
    surfaceLabel: "Trader Portal",
    description: "Breached drawdown forensics & dispute/appeal workflow",
    path: "/account-breach",
    personaHint: "breached",
  },
  {
    id: "top-affiliate",
    label: "Top Affiliate Partner",
    shortLabel: "Affiliate Partner",
    surface: "trader",
    surfaceLabel: "Trader Portal",
    description: "Referral funnel, custom promo coupons & claimable IB commissions",
    path: "/referrals",
    personaHint: "affiliate",
  },
];

export function getDemoScenarioById(id: string | null | undefined): DemoScenarioSpec | undefined {
  if (!id) return undefined;
  return DEMO_SCENARIOS.find((s) => s.id === id);
}

export function buildDemoScenarioUrl(scenarioId: DemoScenarioId): string {
  const spec = getDemoScenarioById(scenarioId);
  if (!spec) return "/";
  const base =
    spec.surface === "platform-admin"
      ? getPlatformAdminBaseUrl()
      : spec.surface === "prop-admin"
        ? getPropAdminBaseUrl()
        : getTraderPortalBaseUrl();
  const params = new URLSearchParams();
  params.set(DEMO_SCENARIO_QUERY_PARAM, spec.id);
  if (spec.viewHint) params.set("view", spec.viewHint);
  return `${base.replace(/\/+$/, "")}${spec.path}?${params.toString()}`;
}

export function consumeDemoScenarioFromUrl(): DemoScenarioSpec | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get(DEMO_SCENARIO_QUERY_PARAM);
    if (!raw) return null;
    const spec = getDemoScenarioById(raw);
    url.searchParams.delete(DEMO_SCENARIO_QUERY_PARAM);
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    return spec ?? null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* 2. Global Incident Banner & Maintenance Broadcaster                         */
/* -------------------------------------------------------------------------- */

export const GLOBAL_INCIDENTS_STORAGE_KEY = "pfaas:demo:global-incidents";
export const GLOBAL_INCIDENTS_EVENT = "pfaas:global-incidents-updated";

export type GlobalBannerCategory =
  | "lp-latency"
  | "maintenance"
  | "bridge-degradation"
  | "payout-advisory"
  | "security";

export type GlobalBannerSeverity = "info" | "warning" | "critical";
export type GlobalBannerTarget = "all" | "prop-admin" | "trader";

export interface GlobalIncidentBanner {
  id: string;
  incidentId?: string;
  title: string;
  message: string;
  category: GlobalBannerCategory;
  severity: GlobalBannerSeverity;
  target: GlobalBannerTarget;
  eta?: string;
  publishedBy: string;
  publishedAt: string;
  active: boolean;
  resolvedAt?: string;
}

const DEFAULT_GLOBAL_BANNERS: GlobalIncidentBanner[] = [
  {
    id: "banner-lp-feed-01",
    incidentId: "INC-2041",
    title: "Scheduled Weekend Bridge Maintenance",
    message:
      "MT5 & cTrader liquidity bridge nodes undergo rolling maintenance Saturday 22:00–22:30 UTC. Equity snapshots and open orders remain protected.",
    category: "maintenance",
    severity: "info",
    target: "all",
    eta: "Sat 22:30 UTC",
    publishedBy: "Platform SRE",
    publishedAt: "2026-12-15T10:00:00.000Z",
    active: false,
    resolvedAt: "2026-12-15T12:00:00.000Z",
  },
];

let globalIncidentsVersion = 0;
const globalIncidentListeners = new Set<() => void>();
let globalIncidentsStorageBound = false;

function notifyGlobalIncidents() {
  globalIncidentsVersion += 1;
  globalIncidentListeners.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(GLOBAL_INCIDENTS_EVENT));
    } catch {
      // ignore
    }
  }
}

function bindGlobalIncidentsStorage() {
  if (globalIncidentsStorageBound || typeof window === "undefined") return;
  globalIncidentsStorageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === GLOBAL_INCIDENTS_STORAGE_KEY || e.key === null) {
      globalIncidentsVersion += 1;
      globalIncidentListeners.forEach((fn) => fn());
    }
  });
}

export function subscribeGlobalIncidents(listener: () => void): () => void {
  bindGlobalIncidentsStorage();
  globalIncidentListeners.add(listener);
  return () => {
    globalIncidentListeners.delete(listener);
  };
}

export function getGlobalIncidentsVersion(): number {
  return globalIncidentsVersion;
}

export function readGlobalIncidentBanners(): GlobalIncidentBanner[] {
  if (typeof window === "undefined") return DEFAULT_GLOBAL_BANNERS;
  try {
    const raw = window.localStorage.getItem(GLOBAL_INCIDENTS_STORAGE_KEY);
    if (!raw) return DEFAULT_GLOBAL_BANNERS;
    const parsed = JSON.parse(raw) as GlobalIncidentBanner[];
    return Array.isArray(parsed) ? parsed : DEFAULT_GLOBAL_BANNERS;
  } catch {
    return DEFAULT_GLOBAL_BANNERS;
  }
}

function writeGlobalIncidentBanners(banners: GlobalIncidentBanner[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GLOBAL_INCIDENTS_STORAGE_KEY, JSON.stringify(banners));
  } catch {
    // ignore storage quota errors
  }
  notifyGlobalIncidents();
}

export function getActiveIncidentBannersFor(
  surface: "prop-admin" | "trader",
): GlobalIncidentBanner[] {
  return readGlobalIncidentBanners().filter(
    (b) => b.active && (b.target === "all" || b.target === surface),
  );
}

export function publishGlobalIncidentBanner(
  input: Omit<GlobalIncidentBanner, "id" | "publishedAt" | "active" | "resolvedAt">,
): GlobalIncidentBanner {
  const banner: GlobalIncidentBanner = {
    ...input,
    id: `banner-${Date.now().toString(36)}`,
    publishedAt: new Date().toISOString(),
    active: true,
  };
  const next = [banner, ...readGlobalIncidentBanners().slice(0, 19)];
  writeGlobalIncidentBanners(next);
  publishCrossAppEvent({
    type: "incident.published",
    source: "platform-admin",
    actor: input.publishedBy,
    title: `Global Status Banner: ${input.title}`,
    detail: input.message,
    severity: input.severity,
    targetView: "notifications",
  });
  return banner;
}

export function resolveGlobalIncidentBanner(bannerId: string): void {
  const now = new Date().toISOString();
  const next = readGlobalIncidentBanners().map((b) =>
    b.id === bannerId ? { ...b, active: false, resolvedAt: now } : b,
  );
  writeGlobalIncidentBanners(next);
}

export function deleteGlobalIncidentBanner(bannerId: string): void {
  const next = readGlobalIncidentBanners().filter((b) => b.id !== bannerId);
  writeGlobalIncidentBanners(next);
}

export function resetGlobalIncidentBanners(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(GLOBAL_INCIDENTS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  notifyGlobalIncidents();
}

/* -------------------------------------------------------------------------- */
/* 3. Cross-App Live Event Propagation Bus                                     */
/* -------------------------------------------------------------------------- */

export const CROSS_APP_EVENTS_STORAGE_KEY = "pfaas:demo:cross-app-events";
export const CROSS_APP_EVENTS_EVENT = "pfaas:cross-app-events-updated";

export type CrossAppEventType =
  | "challenge.purchased"
  | "payout.requested"
  | "tenant.suspended"
  | "tenant.reactivated"
  | "kyb.submitted"
  | "incident.published"
  | "contract.signed"
  | "graduation.invited"
  | "chargeback.alert"
  | "saas.upgrade-requested"
  | "consortium.flagged"
  | "futures.billing-updated"
  | "tenant.firm_type_updated"
  | "risk.rule-updated"
  | "archetype.ops-updated";

export interface CrossAppEventRecord {
  id: string;
  type: CrossAppEventType;
  source: DemoSurfaceId;
  tenantId?: string;
  actor: string;
  title: string;
  detail: string;
  severity: "info" | "warning" | "critical";
  targetView?: string;
  timestamp: string;
}

export function getCrossAppEventsForTenant(
  events: CrossAppEventRecord[],
  tenantId: string,
): CrossAppEventRecord[] {
  return events.filter((event) => event.tenantId === tenantId);
}

let crossAppEventsVersion = 0;
const crossAppEventListeners = new Set<() => void>();
let crossAppEventsStorageBound = false;

function notifyCrossAppEvents() {
  crossAppEventsVersion += 1;
  crossAppEventListeners.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(CROSS_APP_EVENTS_EVENT));
    } catch {
      // ignore
    }
  }
}

function bindCrossAppEventsStorage() {
  if (crossAppEventsStorageBound || typeof window === "undefined") return;
  crossAppEventsStorageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === CROSS_APP_EVENTS_STORAGE_KEY || e.key === null) {
      crossAppEventsVersion += 1;
      crossAppEventListeners.forEach((fn) => fn());
    }
  });
}

export function subscribeCrossAppEvents(listener: () => void): () => void {
  bindCrossAppEventsStorage();
  crossAppEventListeners.add(listener);
  return () => {
    crossAppEventListeners.delete(listener);
  };
}

export function getCrossAppEventsVersion(): number {
  return crossAppEventsVersion;
}

export function readCrossAppEvents(): CrossAppEventRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CROSS_APP_EVENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CrossAppEventRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function publishCrossAppEvent(
  input: Omit<CrossAppEventRecord, "id" | "timestamp">,
): CrossAppEventRecord {
  const rec: CrossAppEventRecord = {
    ...input,
    id: `xev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      const next = [rec, ...readCrossAppEvents()].slice(0, 40);
      window.localStorage.setItem(CROSS_APP_EVENTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  notifyCrossAppEvents();
  return rec;
}

export function clearCrossAppEvents(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CROSS_APP_EVENTS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  notifyCrossAppEvents();
}
