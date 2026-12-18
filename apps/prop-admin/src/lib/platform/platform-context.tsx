"use client";

/**
 * PFaaS Platform — Platform Context
 *
 * Spec sections 10, 11, 60, 61. Central runtime context: auth + tenant +
 * permissions + module runtime. Also owns the lightweight client-side
 * "router" (view state) since only `/` is user-visible.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ApplicationId,
  AppNotification,
  AuthUser,
  ModuleRuntimeContext,
  TenantContext,
} from "./types";
import {
  platformTenant,
  tenants,
  users,
} from "./mock-data";
import { applyTenantBranding, applyThemeMode } from "./theme-engine";
import { setAuditContext } from "@/lib/audit";
import { parseUserOverrides } from "@/lib/platform/validation";
import { moduleRegistry } from "./module-registry";
import {
  getDefaultDeskRoleForUser,
  shouldRedirectOnRoleSwitch,
} from "./prop-role-workspace";
import { setOverviewDeskRole } from "./trader-desk-store";
import {
  clearHandoffSession,
  consumeDemoScenarioFromUrl,
  DEMO_SCENARIO_QUERY_PARAM,
  getCrossAppEventsVersion,
  hydrateIncomingHandoff,
  mergeCustomTenants,
  readCrossAppEvents,
  subscribeCrossAppEvents,
  type CrossAppEventRecord,
  type CrossAppHandoffSession,
} from "@pfaas/platform-core";

/* ------------------------------------------------------------------ */
/* Router (client-side view state)                                     */
/* ------------------------------------------------------------------ */

export type ViewId = string;

export interface RouterState {
  view: string;
  params: Record<string, string>;
  history: string[];
}

/* ------------------------------------------------------------------ */
/* Context shape                                                       */
/* ------------------------------------------------------------------ */

export interface PlatformContextValue {
  /* auth */
  user: AuthUser;
  setUser: (u: AuthUser) => void;
  /** Merge profile edits into the current user and persist across reloads. */
  updateUser: (patch: Partial<AuthUser>) => void;
  /* tenant */
  tenant: TenantContext;
  setTenant: (t: TenantContext) => void;
  availableTenants: TenantContext[];
  /* tenants created at runtime via Create Tenant wizard */
  registerTenant: (t: TenantContext) => void;
  /* theme */
  themeMode: "light" | "dark";
  setThemeMode: (mode: "light" | "dark") => void;
  /* router */
  router: RouterState;
  navigate: (view: string, params?: Record<string, string>) => void;
  back: () => void;
  /* module runtime */
  runtime: ModuleRuntimeContext;
  /* notifications */
  notifications: AppNotification[];
  markRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  markAllRead: () => void;
  pushNotification: (n: Omit<AppNotification, "id" | "createdAt" | "read">) => void;
  /* incoming cross-app handoff (Super-Admin View-As) */
  incomingHandoff: CrossAppHandoffSession | null;
  exitIncomingHandoff: () => void;
  /* command menu */
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  /* sidebar */
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (c: boolean) => void;
  /* dashboard customization (spec §23) */
  hiddenWidgets: Set<string>;
  toggleWidget: (widgetId: string) => void;
  resetDashboard: () => void;
  setHiddenWidgets: (widgets: Set<string>) => void;
  customizeOpen: boolean;
  setCustomizeOpen: (open: boolean) => void;
  /* global search (spec §38) */
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}

// Exported so surfaces that mount widget components into imperative DOM
// containers (e.g. GridStack previews) can wrap them in a context override.
export const PlatformContext = createContext<PlatformContextValue | null>(null);

/* ------------------------------------------------------------------ */
/* Default notifications (seeded for demo)                             */
/* ------------------------------------------------------------------ */

const seedNotifications: AppNotification[] = [
  {
    id: "n1",
    title: "High-value payout awaiting review",
    message: "Liam Smith requested a $4,250 withdrawal (80% profit split · Match2Pay USDT).",
    severity: "info",
    module: "payouts",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    actionLabel: "Review payout",
    actionHref: "payouts-pending",
  },
  {
    id: "n2",
    title: "Max drawdown breach triggered",
    message: "Account acct-tenant-alpha-4 crossed 10% trailing max drawdown (-$5,140 on XAUUSD).",
    severity: "critical",
    module: "risk",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 28).toISOString(),
    actionLabel: "Investigate breach",
    actionHref: "breaches",
  },
  {
    id: "n3",
    title: "KYC verification hold (SLA > 24h)",
    message: "5 identity packets pending manual document review before payout release.",
    severity: "warning",
    module: "kyc",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 55).toISOString(),
    actionLabel: "Open KYC queue",
    actionHref: "kyc-reviews",
  },
  {
    id: "n4",
    title: "Daily loss warning — 85% threshold",
    message: "Noah Khan (MT5-882019) used $4,250 of $5,000 daily loss limit during NY session.",
    severity: "warning",
    module: "risk",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    actionLabel: "View risk alerts",
    actionHref: "breaches",
  },
  {
    id: "n5",
    title: "Payout fraud check cleared",
    message: "Emma Garcia's $2,890 bank transfer passed velocity and IP overlap screening.",
    severity: "success",
    module: "payouts",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 140).toISOString(),
    actionLabel: "Approve payout",
    actionHref: "payouts-pending",
  },
  {
    id: "n6",
    title: "Sanctions & PEP re-screening flag",
    message: "Automated nightly portfolio sweep flagged 1 high-risk KYC profile for secondary sign-off.",
    severity: "critical",
    module: "kyc",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 195).toISOString(),
    actionLabel: "Review KYC risk",
    actionHref: "kyc-risk",
  },
  {
    id: "n7",
    title: "MT5 Liquidity Bridge latency spike",
    message: "LD4 Equinix bridge briefly hit 142ms p95 latency (recovered to 14ms nominal).",
    severity: "warning",
    module: "system",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    actionLabel: "System health",
    actionHref: "system-health",
  },
  {
    id: "n8",
    title: "Webhook delivery recovered",
    message: "Match2Pay deposit webhook endpoint resumed 200 OK responses after 2 retries.",
    severity: "success",
    module: "settings",
    read: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    actionLabel: "View webhooks",
    actionHref: "webhooks",
  },
];

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

// Demo user/tenant persistence (survives page reloads — the app is a demo
// switcher, so restoring the last-used identity is far less confusing than
// snapping back to the default user on every F5).
const DEMO_USER_KEY = "pfaas:demoUser";
// R11 F1 — id-based default demo identity (Sarah Chen, prop-admin).
// Resolving by id instead of array index means a seed-array reorder can
// never silently change the default session (users[1] used to resolve to
// the risk-manager, who holds no payout permissions).
const DEFAULT_USER_ID = "user-alpha-admin";
const DEMO_TENANT_KEY = "pfaas:demoTenant";
const ROUTE_PARAM = "view";

const USER_OVERRIDES_KEY = "pfaas:userOverrides";

/** Profile edits (name/email/avatar) persisted per user id. */
function readUserOverrides(): Record<string, Partial<AuthUser>> {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(USER_OVERRIDES_KEY);
      // zod-validated (lib/platform/validation.ts) — malformed patches
      // are dropped so corrupted storage can't inject bad user fields.
      return raw ? parseUserOverrides(raw) : {};
    } catch { /* ignore */ }
  }
  return {};
}

function readStoredUser(): AuthUser {
  if (typeof window !== "undefined") {
    try {
      const id = window.localStorage.getItem(DEMO_USER_KEY);
      const found =
        (id && users.find((u) => u.id === id)) ||
        users.find((u) => u.id === DEFAULT_USER_ID) ||
        users[0];
      // Merge persisted profile edits so name/email/avatar survive reloads
      const patch = readUserOverrides()[found.id];
      return patch ? { ...found, ...patch } : found;
    } catch { /* ignore */ }
  }
  return users.find((u) => u.id === DEFAULT_USER_ID) ?? users[0]; // Sarah Chen — prop-admin (default)
}

function readStoredTenantId(): string | null {
  if (typeof window !== "undefined") {
    try {
      return window.localStorage.getItem(DEMO_TENANT_KEY);
    } catch { /* ignore */ }
  }
  return null;
}

function crossAppEventToNotification(
  ev: CrossAppEventRecord,
  read: boolean,
): AppNotification {
  const isPayout = ev.type === "payout.requested";
  const isKyc = ev.type === "kyb.submitted";
  const isRisk = ev.type === "tenant.suspended";
  const moduleName = isPayout ? "payouts" : isKyc ? "kyc" : isRisk ? "risk" : "system";
  const defaultHref =
    ev.targetView ??
    (ev.type === "challenge.purchased"
      ? "purchase-queue"
      : isPayout
        ? "payouts-pending"
        : isKyc
          ? "kyc-reviews"
          : "notifications");
  const actionLabelByView: Record<string, string> = {
    "purchase-queue": "Open purchase queue",
    "payouts-pending": "Review payout",
    "kyc-reviews": "Open KYC queue",
    notifications: "View alert",
  };
  const sourceTag =
    ev.source === "trader"
      ? "Trader Portal"
      : ev.source === "platform-admin"
        ? "Super-Admin"
        : "Cross-App";
  return {
    id: `xapp-${ev.id}`,
    title: `[${sourceTag}] ${ev.title}`,
    message: `${ev.actor}: ${ev.detail}`,
    severity: ev.severity,
    module: moduleName,
    read,
    createdAt: ev.timestamp,
    actionLabel: actionLabelByView[defaultHref] ?? "Open view",
    actionHref: defaultHref,
  };
}

/** Parse the current URL (?view=tenant-detail&id=…) into router state. */
function routerStateFromUrl(): RouterState {
  const fallback: RouterState = { view: "overview", params: {}, history: ["overview"] };
  if (typeof window === "undefined") return fallback;
  try {
    const usp = new URLSearchParams(window.location.search);
    const view = usp.get(ROUTE_PARAM);
    if (!view) return fallback;
    const params: Record<string, string> = {};
    usp.forEach((v, k) => {
      if (k !== ROUTE_PARAM && k !== DEMO_SCENARIO_QUERY_PARAM) params[k] = v;
    });
    return { view, params, history: [view] };
  } catch {
    return fallback;
  }
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser>(readStoredUser); // persisted, falls back to Sarah Chen
  const [customTenants, setCustomTenants] = useState<TenantContext[]>(() => {
    // Tenants created at runtime (Create Tenant wizard) persist across reloads.
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("pfaas:customTenants");
      return raw ? (JSON.parse(raw) as TenantContext[]) : [];
    } catch { return []; }
  });
  const [tenant, setTenant] = useState<TenantContext>(() => {
    const storedId = readStoredTenantId();
    // platformTenant is its own pseudo-tenant (not part of `tenants`) —
    // include it so a stored "pfaas:demoTenant=platform" resolves instead
    // of silently falling back to the user's firm tenant.
    const all = [platformTenant, ...tenants, ...customTenants];
    return all.find((t) => t.id === storedId)
      ?? all.find((t) => t.id === user.tenantId)
      ?? platformTenant;
  });
  const [themeMode, setThemeMode] = useState<"light" | "dark">(() => {
    // Persist theme choice so F5 doesn't reset it
    if (typeof window === "undefined") return "light";
    try {
      const t = window.localStorage.getItem("pfaas:theme");
      return t === "dark" ? "dark" : "light";
    } catch { return "light"; }
  });
  const [router, setRouter] = useState<RouterState>(routerStateFromUrl);
  const [baseNotifications, setBaseNotifications] = useState<AppNotification[]>(seedNotifications);
  const [crossAppReadState, setCrossAppReadState] = useState<Record<string, boolean>>({});
  const crossAppEventsVersion = useSyncExternalStore(
    subscribeCrossAppEvents,
    getCrossAppEventsVersion,
    () => 0,
  );
  const crossAppNotifications = useMemo<AppNotification[]>(() => {
    void crossAppEventsVersion;
    return readCrossAppEvents().map((ev) =>
      crossAppEventToNotification(ev, crossAppReadState[`xapp-${ev.id}`] ?? false),
    );
  }, [crossAppEventsVersion, crossAppReadState]);
  const notifications = useMemo<AppNotification[]>(() => {
    return [...crossAppNotifications, ...baseNotifications].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [crossAppNotifications, baseNotifications]);
  const scenarioConsumedRef = useRef(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    // Persist per-tenant sidebar collapse so F5 keeps the operator's choice
    // and so different tenants can have different layouts (mirrors the
    // per-tenant hiddenWidgets key below).
    if (typeof window === "undefined") return false;
    try {
      const tid = window.localStorage.getItem(DEMO_TENANT_KEY) ?? "platform";
      return window.localStorage.getItem(`pfaas:sidebarCollapsed:${tid}`) === "1";
    } catch { return false; }
  });
  const [hiddenWidgets, setHiddenWidgets] = useState<Set<string>>(() => {
    // Load persisted hidden widgets from localStorage, scoped per-tenant
    // so Sarah (Alpha) hiding a widget doesn't affect Daniel (Beta) —
    // the previous global key caused cross-tenant state leakage.
    if (typeof window === "undefined") return new Set();
    try {
      const tid = window.localStorage.getItem(DEMO_TENANT_KEY) ?? "platform";
      const stored = window.localStorage.getItem(`pfaas:hiddenWidgets:${tid}`);
      if (stored) {
        const arr = JSON.parse(stored) as string[];
        return new Set(arr);
      }
    } catch { /* ignore parse errors */ }
    return new Set();
  });
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [incomingHandoff, setIncomingHandoff] = useState<CrossAppHandoffSession | null>(null);

  const availableTenants = useMemo(
    () => [platformTenant, ...tenants, ...customTenants],
    [customTenants],
  );

  // Hydrate incoming Super-Admin View-As handoff from URL params or sessionStorage on mount.
  useEffect(() => {
    const session = hydrateIncomingHandoff();
    if (session?.source === "platform-admin") {
      setIncomingHandoff(session);
      if (session.tenantId) {
        const matched = availableTenants.find((t) => t.id === session.tenantId);
        if (matched) setTenant(matched);
      }
    }
  }, [availableTenants]);

  // Consume unified 3-surface demo scenario query param (?demoScenario=...) on mount.
  useEffect(() => {
    if (scenarioConsumedRef.current) return;
    scenarioConsumedRef.current = true;
    const spec = consumeDemoScenarioFromUrl();
    if (!spec || spec.surface !== "prop-admin") return;
    const matchedUser = users.find((u) => u.id === spec.personaHint);
    if (matchedUser) {
      const patch = readUserOverrides()[matchedUser.id];
      setUser(patch ? { ...matchedUser, ...patch } : matchedUser);
    }
    const alphaTenant = availableTenants.find((t) => t.id === "tenant-alpha");
    if (alphaTenant) {
      setTenant(alphaTenant);
    }
    if (spec.viewHint) {
      setRouter((r) => ({
        view: spec.viewHint!,
        params: {},
        history: [...r.history, spec.viewHint!].slice(-32),
      }));
    }
  }, [availableTenants]);

  const exitIncomingHandoff = useCallback(() => {
    clearHandoffSession();
    setIncomingHandoff(null);
  }, []);

  // Reload hiddenWidgets + sidebarCollapsed whenever the active tenant
  // changes — otherwise switching tenants leaves stale per-tenant state.
  // This deliberately syncs from external storage (localStorage) to React
  // state on tenant change; the rule against setState-in-effect targets
  // cascading renders on every tick, which doesn't apply here since the
  // effect only fires on tenant.id change.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(`pfaas:hiddenWidgets:${tenant.id}`);
      setHiddenWidgets(stored ? new Set(JSON.parse(stored) as string[]) : new Set());
      setSidebarCollapsed(window.localStorage.getItem(`pfaas:sidebarCollapsed:${tenant.id}`) === "1");
    } catch { /* ignore parse errors */ }
  }, [tenant.id]);

  // Persist hidden widgets to per-tenant localStorage whenever they change
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        `pfaas:hiddenWidgets:${tenant.id}`,
        JSON.stringify(Array.from(hiddenWidgets)),
      );
    } catch { /* ignore quota errors */ }
  }, [hiddenWidgets, tenant.id]);

  // Persist sidebar collapse per-tenant
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(`pfaas:sidebarCollapsed:${tenant.id}`, sidebarCollapsed ? "1" : "0");
    } catch { /* ignore quota errors */ }
  }, [sidebarCollapsed, tenant.id]);

  // Persist demo user/tenant selection so F5 doesn't reset identity —
  // and re-anchor the audit chokepoint (lib/audit.ts) so decisions made
  // after a switch are attributed to the active user/tenant.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(DEMO_USER_KEY, user.id);
      window.localStorage.setItem(DEMO_TENANT_KEY, tenant.id);
    } catch { /* ignore quota errors */ }
    setAuditContext(user.name, tenant.id);
  }, [user, tenant]);

  // Persist theme mode so reloads keep the operator's preference
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("pfaas:theme", themeMode);
    } catch { /* ignore quota errors */ }
  }, [themeMode]);

  // Reactively sync custom tenants created by Platform Admin KYB approval across tabs
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "pfaas:customTenants" && e.key !== null) return;
      try {
        const raw = window.localStorage.getItem("pfaas:customTenants");
        const parsed = raw ? (JSON.parse(raw) as TenantContext[]) : [];
        if (Array.isArray(parsed)) {
          setCustomTenants((prev) => mergeCustomTenants(prev, parsed));
        }
      } catch {
        /* ignore parse errors */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const registerTenant = useCallback((t: TenantContext) => {
    setCustomTenants((prev) => {
      const next = prev.some((x) => x.id === t.id) ? prev : [...prev, t];
      if (typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem("pfaas:customTenants");
          const existing = raw ? (JSON.parse(raw) as TenantContext[]) : [];
          const merged = mergeCustomTenants(Array.isArray(existing) ? existing : [], next);
          window.localStorage.setItem("pfaas:customTenants", JSON.stringify(merged));
          return merged;
        } catch {
          /* ignore quota errors */
        }
      }
      return next;
    });
  }, []);

  // Profile edits: merge into live user + persist per user id (survive reloads)
  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((u) => {
      const next = { ...u, ...patch };
      if (typeof window !== "undefined") {
        try {
          const all = readUserOverrides();
          all[next.id] = { ...(all[next.id] ?? {}), ...patch };
          window.localStorage.setItem(USER_OVERRIDES_KEY, JSON.stringify(all));
        } catch { /* ignore quota errors */ }
      }
      return next;
    });
  }, []);

  const toggleWidget = useCallback((widgetId: string) => {
    setHiddenWidgets((prev) => {
      const next = new Set(prev);
      if (next.has(widgetId)) next.delete(widgetId);
      else next.add(widgetId);
      return next;
    });
  }, []);

  const resetDashboard = useCallback(() => {
    setHiddenWidgets(new Set());
  }, []);

  // Apply branding + theme mode whenever they change
  useEffect(() => {
    applyTenantBranding(tenant.branding);
  }, [tenant]);

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  // Cmd+K to open command menu
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Sync router view/params into the URL so refresh, browser back/forward,
  // bookmarks and shared links all work (the app is a single `/` route).
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const usp = new URLSearchParams();
      if (router.view && router.view !== "overview") usp.set(ROUTE_PARAM, router.view);
      Object.entries(router.params).forEach(([k, v]) => usp.set(k, v));
      const qs = usp.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      if (window.location.search !== (qs ? `?${qs}` : "")) {
        window.history.pushState({ view: router.view }, "", nextUrl);
      }
    } catch { /* ignore */ }
  }, [router.view, router.params]);

  // Browser back/forward → sync router from URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => {
      const s = routerStateFromUrl();
      setRouter((r) => ({ ...s, history: [...r.history, s.view].slice(-32) }));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((view: string, params: Record<string, string> = {}) => {
    const qIdx = view.indexOf("?");
    if (qIdx >= 0) {
      const cleanView = view.slice(0, qIdx) || "overview";
      const qsParams = Object.fromEntries(new URLSearchParams(view.slice(qIdx + 1)).entries());
      const merged = { ...qsParams, ...params };
      setRouter((r) => ({ view: cleanView, params: merged, history: [...r.history, cleanView].slice(-32) }));
      return;
    }
    setRouter((r) => ({ view, params, history: [...r.history, view].slice(-32) }));
  }, []);

  const back = useCallback(() => {
    // Prefer real browser history (keeps the URL in sync via popstate)
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    setRouter((r) => {
      if (r.history.length < 2) return r;
      const history = r.history.slice(0, -1);
      const view = history[history.length - 1] ?? "overview";
      return { view, params: {}, history };
    });
  }, []);

  const markRead = useCallback((id: string) => {
    if (id.startsWith("xapp-")) {
      setCrossAppReadState((prev) => ({ ...prev, [id]: true }));
      return;
    }
    setBaseNotifications((n) => n.map((x) => (x.id === id ? { ...x, read: true } : x)));
  }, []);
  const toggleNotificationRead = useCallback((id: string) => {
    if (id.startsWith("xapp-")) {
      setCrossAppReadState((prev) => ({ ...prev, [id]: !(prev[id] ?? false) }));
      return;
    }
    setBaseNotifications((n) => n.map((x) => (x.id === id ? { ...x, read: !x.read } : x)));
  }, []);
  const markAllRead = useCallback(() => {
    setBaseNotifications((n) => n.map((x) => ({ ...x, read: true })));
    const events = readCrossAppEvents();
    if (events.length > 0) {
      setCrossAppReadState((prev) => {
        const next = { ...prev };
        for (const ev of events) next[`xapp-${ev.id}`] = true;
        return next;
      });
    }
  }, []);
  const pushNotification = useCallback(
    (n: Omit<AppNotification, "id" | "createdAt" | "read">) => {
      setBaseNotifications((list) => [
        {
          ...n,
          id: `n-${Date.now()}`,
          createdAt: new Date().toISOString(),
          read: false,
        },
        ...list,
      ]);
    },
    [],
  );

  // Compute the module runtime context
  const runtime: ModuleRuntimeContext = useMemo(
    () => ({
      application: user.application,
      tenant,
      user,
      permissions: user.permissions,
      enabledModules: tenant.enabledModules,
      enabledFeatures: tenant.enabledFeatures,
    }),
    [user, tenant],
  );

  const value: PlatformContextValue = {
    user,
    setUser,
    updateUser,
    tenant,
    setTenant,
    availableTenants,
    registerTenant,
    themeMode,
    setThemeMode,
    router,
    navigate,
    back,
    runtime,
    notifications,
    markRead,
    toggleNotificationRead,
    markAllRead,
    pushNotification,
    incomingHandoff,
    exitIncomingHandoff,
    commandOpen,
    setCommandOpen,
    sidebarCollapsed,
    setSidebarCollapsed,
    hiddenWidgets,
    toggleWidget,
    resetDashboard,
    setHiddenWidgets,
    customizeOpen,
    setCustomizeOpen,
    searchOpen,
    setSearchOpen,
  };

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

/* ------------------------------------------------------------------ */
/* Hooks                                                               */
/* ------------------------------------------------------------------ */

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}

export function useTenant() {
  return usePlatform().tenant;
}

export function useAuth() {
  const { user, setUser } = usePlatform();
  return { user, setUser };
}

export function useRouter() {
  const { router, navigate, back } = usePlatform();
  return { router, navigate, back };
}

export function useRuntime() {
  return usePlatform().runtime;
}

/* Switch user convenience that also updates tenant, desk role, and safe route. */
export function useUserSwitcher() {
  const { setUser, setTenant, availableTenants, user, tenant, router, navigate } = usePlatform();
  const switchUser = (u: AuthUser) => {
    setUser(u);
    const targetTenant = availableTenants.find((x) => x.id === u.tenantId) ?? tenant;
    if (targetTenant && targetTenant.id !== tenant.id) {
      setTenant(targetTenant);
    }
    setOverviewDeskRole(getDefaultDeskRoleForUser(u));

    // Look up route guard metadata so switching from an admin-only route to a sub-role
    // never drops the operator onto a dead-end ForbiddenState screen.
    const currentView = router.view;
    let routeGuard: { viewId: string; module?: string; permission?: string | string[] } | undefined;
    if (currentView === "settings") {
      routeGuard = { viewId: "settings", permission: "settings.manage" };
    } else if (currentView === "audit" || currentView.startsWith("audit-")) {
      routeGuard = { viewId: currentView, module: "audit", permission: "audit.read" };
    } else {
      for (const mod of moduleRegistry.getAll()) {
        const match = (mod.routes ?? []).find((r) => r.viewId === currentView);
        if (match) {
          routeGuard = {
            viewId: match.viewId,
            module: mod.manifest.id,
            permission: match.permission,
          };
          break;
        }
      }
    }

    if (
      shouldRedirectOnRoleSwitch(
        currentView,
        u,
        targetTenant.enabledModules,
        targetTenant.id,
        routeGuard,
      )
    ) {
      navigate("overview");
    }
  };
  return { switchUser, currentUser: user, currentTenant: tenant };
}
