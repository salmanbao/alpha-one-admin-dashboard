/**
 * Cross-App Stateful Impersonation ("View-As") Handoff & Demo Reset Helpers
 *
 * Bridges Platform Super-Admin (port 3001) -> Prop Firm Operator (port 3000) ->
 * Trader Portal (port 3002 or configurable via NEXT_PUBLIC_* env vars) using
 * URL query parameters persisted to sessionStorage so deep links and page
 * reloads preserve the read-only support/impersonation context and return link.
 */

export type CrossAppSource = "platform-admin" | "prop-admin";

export interface CrossAppHandoffSession {
  source: CrossAppSource;
  /** Tenant ID when Super-Admin views a Prop Firm Operator console. */
  tenantId?: string;
  tenantName?: string;
  /** Trader ID / name / email when Prop Operator views Trader Portal. */
  traderId?: string;
  traderName?: string;
  traderEmail?: string;
  /** Operator initiating the View-As session. */
  actorName: string;
  actorRole?: string;
  reason?: string;
  readOnly: boolean;
  returnUrl?: string;
  startedAt: string;
  expiresAt?: string;
}

export const HANDOFF_SESSION_KEY = "pfaas:demo:handoff";

export const HANDOFF_QUERY_PARAMS = {
  source: "handoffSource",
  tenantId: "handoffTenant",
  tenantName: "handoffTenantName",
  traderId: "handoffTrader",
  traderName: "handoffTraderName",
  traderEmail: "handoffTraderEmail",
  actorName: "handoffActor",
  actorRole: "handoffRole",
  reason: "handoffReason",
  readOnly: "handoffReadOnly",
  returnUrl: "returnUrl",
  expiresAt: "handoffExpiresAt",
} as const;

export function getPropAdminBaseUrl(): string {
  if (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_PROP_ADMIN_URL) {
    return process.env.NEXT_PUBLIC_PROP_ADMIN_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:3000`;
    }
  }
  return "http://localhost:3000";
}

export function getTraderPortalBaseUrl(): string {
  if (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_TRADER_URL) {
    return process.env.NEXT_PUBLIC_TRADER_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname, port } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      // prop-admin runs on :3000, platform-admin runs on :3001, trader runs on :3002
      const targetPort = port === "3000" || port === "3001" ? "3002" : port || "3002";
      return `${protocol}//${hostname}:${targetPort}`;
    }
  }
  return "http://localhost:3002";
}

export function getPlatformAdminBaseUrl(): string {
  if (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_PLATFORM_ADMIN_URL) {
    return process.env.NEXT_PUBLIC_PLATFORM_ADMIN_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:3001`;
    }
  }
  return "http://localhost:3001";
}

export function buildCrossAppHandoffUrl(
  targetBaseUrl: string,
  session: Omit<CrossAppHandoffSession, "startedAt"> & { path?: string },
): string {
  const base = targetBaseUrl.replace(/\/+$/, "");
  const path = session.path ? (session.path.startsWith("/") ? session.path : `/${session.path}`) : "/";
  const params = new URLSearchParams();
  params.set(HANDOFF_QUERY_PARAMS.source, session.source);
  if (session.tenantId) params.set(HANDOFF_QUERY_PARAMS.tenantId, session.tenantId);
  if (session.tenantName) params.set(HANDOFF_QUERY_PARAMS.tenantName, session.tenantName);
  if (session.traderId) params.set(HANDOFF_QUERY_PARAMS.traderId, session.traderId);
  if (session.traderName) params.set(HANDOFF_QUERY_PARAMS.traderName, session.traderName);
  if (session.traderEmail) params.set(HANDOFF_QUERY_PARAMS.traderEmail, session.traderEmail);
  params.set(HANDOFF_QUERY_PARAMS.actorName, session.actorName);
  if (session.actorRole) params.set(HANDOFF_QUERY_PARAMS.actorRole, session.actorRole);
  if (session.reason) params.set(HANDOFF_QUERY_PARAMS.reason, session.reason);
  params.set(HANDOFF_QUERY_PARAMS.readOnly, session.readOnly ? "1" : "0");
  if (session.returnUrl) params.set(HANDOFF_QUERY_PARAMS.returnUrl, session.returnUrl);
  if (session.expiresAt) params.set(HANDOFF_QUERY_PARAMS.expiresAt, session.expiresAt);
  return `${base}${path}?${params.toString()}`;
}

export function parseIncomingHandoffFromSearch(search: string): CrossAppHandoffSession | null {
  try {
    const params = new URLSearchParams(search);
    const source = params.get(HANDOFF_QUERY_PARAMS.source) as CrossAppSource | null;
    const tenantId = params.get(HANDOFF_QUERY_PARAMS.tenantId) ?? undefined;
    const traderId = params.get(HANDOFF_QUERY_PARAMS.traderId) ?? undefined;
    const traderName = params.get(HANDOFF_QUERY_PARAMS.traderName) ?? undefined;
    if (!source && !tenantId && !traderId && !traderName) return null;
    const resolvedSource: CrossAppSource =
      source === "platform-admin" || source === "prop-admin"
        ? source
        : tenantId
          ? "platform-admin"
          : "prop-admin";
    return {
      source: resolvedSource,
      tenantId,
      tenantName: params.get(HANDOFF_QUERY_PARAMS.tenantName) ?? undefined,
      traderId,
      traderName,
      traderEmail: params.get(HANDOFF_QUERY_PARAMS.traderEmail) ?? undefined,
      actorName: params.get(HANDOFF_QUERY_PARAMS.actorName) || "Support Operator",
      actorRole: params.get(HANDOFF_QUERY_PARAMS.actorRole) ?? undefined,
      reason: params.get(HANDOFF_QUERY_PARAMS.reason) ?? undefined,
      readOnly: params.get(HANDOFF_QUERY_PARAMS.readOnly) !== "0",
      returnUrl: params.get(HANDOFF_QUERY_PARAMS.returnUrl) ?? undefined,
      startedAt: new Date().toISOString(),
      expiresAt: params.get(HANDOFF_QUERY_PARAMS.expiresAt) ?? undefined,
    };
  } catch {
    return null;
  }
}

export function saveHandoffSession(session: CrossAppHandoffSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(HANDOFF_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors in restricted environments
  }
}

export function readHandoffSession(): CrossAppHandoffSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CrossAppHandoffSession;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.sessionStorage.removeItem(HANDOFF_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearHandoffSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(HANDOFF_SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * Consume handoff params from `window.location.search`, persist them in
 * `sessionStorage`, strip the query params cleanly from the URL bar, and
 * return the active handoff session (falling back to any existing session).
 */
export function hydrateIncomingHandoff(): CrossAppHandoffSession | null {
  if (typeof window === "undefined") return null;
  const fromUrl = parseIncomingHandoffFromSearch(window.location.search);
  if (fromUrl) {
    saveHandoffSession(fromUrl);
    try {
      const url = new URL(window.location.href);
      Object.values(HANDOFF_QUERY_PARAMS).forEach((k) => url.searchParams.delete(k));
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {
      // ignore history errors
    }
    return fromUrl;
  }
  return readHandoffSession();
}
