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
import {
  addTenant,
  hydrateTenants,
  readPersistedCustomTenants,
  useTenants,
} from "./tenant-store";
import {
  useConsoleStore,
  recordAudit,
  type ApprovalRequest,
  startImpersonation as startConsoleImpersonation,
  endImpersonation as endConsoleImpersonation,
  renewImpersonation as renewConsoleImpersonation,
  readActiveImpersonation,
} from "./console-store";
import { requestReason } from "./approval-apply";
import { toast } from "@/hooks/use-toast";
import { applyTenantBranding, applyThemeMode } from "./theme-engine";

/* ------------------------------------------------------------------ */
/* Router (client-side view state)                                     */
/* ------------------------------------------------------------------ */

export interface RouterState {
  view: string;
  params: Record<string, string>;
  history: string[];
  /**
   * When true, the next URL sync uses `replaceState` instead of
   * `pushState` — used for incremental updates (typing in a search box)
   * so history is not spammed with one entry per keystroke.
   */
  replace?: boolean;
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
  navigate: (view: string, params?: Record<string, string>, opts?: { replace?: boolean }) => void;
  back: () => void;
  /* module runtime */
  runtime: ModuleRuntimeContext;
  /* notifications */
  notifications: AppNotification[];
  markRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  markAllRead: () => void;
  pushNotification: (n: Omit<AppNotification, "id" | "createdAt" | "read">) => void;
  /* impersonation — single source of truth is the console store (P0-1):
   * both entry points write the same audited session; the banner, the
   * read-only gate and the auto-restore below all derive from it.
   * S2/F3: `user` is the AUTHORIZATION identity and never swaps during a
   * session; `viewAsUser` is the DISPLAY persona (what the operator is
   * viewing as) — consumers rendering the persona read viewAsUser ?? user,
   * while navigation, widgets and permission guards keep reading `user`. */
  isImpersonating: boolean;
  viewAsUser: AuthUser | null;
  impersonationSession: {
    tenantId: string;
    tenantName?: string;
    persona?: { id: string; name: string };
    reason?: string;
    ticketId?: string;
    started: number;
    expires: number;
  } | null;
  startImpersonation: (session: {
    tenantId: string;
    tenantName?: string;
    operator?: { id: string; name: string };
    /** Persona being viewed — display/audit only, never authorization. */
    persona?: AuthUser;
    reason?: string;
    ticketId?: string;
  }) => void;
  endImpersonation: () => void;
  renewImpersonation: () => void;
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

const NOTIFICATIONS_STORAGE_KEY = "pfaas:platform-admin:notifications:v1";

const seedNotifications: AppNotification[] = [
  {
    id: "n-risk-1",
    title: "Max drawdown breach spike — Beta Trading",
    message: "Account acct-beta-7 exceeded 10% max drawdown threshold ($12,480 floating loss). Auto-liquidation triggered.",
    severity: "critical",
    module: "risk",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    actionLabel: "Investigate abuse signals",
    actionHref: "abuse-signals",
  },
  {
    id: "n-risk-2",
    title: "Latency arbitrage cluster flagged",
    message: "3 correlated funded accounts across Gamma Futures placed sub-400ms gold news orders.",
    severity: "warning",
    module: "risk",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
    actionLabel: "Inspect tenant risk",
    actionHref: "tenant-risk",
  },
  {
    id: "n-risk-3",
    title: "Daily drawdown warning resolved",
    message: "Alpha Capital aggregate book exposure returned below 75% soft-limit threshold.",
    severity: "info",
    module: "risk",
    read: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
    actionLabel: "Open risk engine",
    actionHref: "risk-engine",
  },
  {
    id: "n-payout-1",
    title: "Compliance hold — $14,850 withdrawal",
    message: "Payout PO-88412 (Alpha Capital · Liam Smith) held pending Source-of-Funds & bank statement proof.",
    severity: "warning",
    module: "payouts",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    actionLabel: "Open hold queue",
    actionHref: "payout-compliance-hold",
  },
  {
    id: "n-payout-2",
    title: "High-value payout request awaiting review",
    message: "Tom Allen (Beta Trading) requested a $4,250 wire withdrawal — SLA target 24h.",
    severity: "info",
    module: "payouts",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 52).toISOString(),
    actionLabel: "Review payouts",
    actionHref: "payout-operations",
  },
  {
    id: "n-payout-3",
    title: "USDT-TRC20 rail exception detected",
    message: "2 payouts exceeded 7-day settlement threshold due to upstream beneficiary rejection.",
    severity: "critical",
    module: "payouts",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 115).toISOString(),
    actionLabel: "Open exception console",
    actionHref: "payout-exceptions",
  },
  {
    id: "n-kyc-1",
    title: "Tenant KYB underwriting pending",
    message: "Gulf Horizon Trading (KYB-9041) uploaded DMCC trade license & UBO passports — ready for sign-off.",
    severity: "warning",
    module: "kyc",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 31).toISOString(),
    actionLabel: "Review KYB queue",
    actionHref: "platform-kyb-status",
  },
  {
    id: "n-kyc-2",
    title: "5 trader KYC holds past 24h SLA",
    message: "Cross-tenant KYC queue has 5 high-risk identity documents awaiting compliance adjudication.",
    severity: "warning",
    module: "kyc",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    actionLabel: "Open queues",
    actionHref: "cross-tenant-queues",
  },
  {
    id: "n-sys-1",
    title: "Maker-checker approval expiring soon",
    message: "Two-operator request 'Suspend tenant Gamma Futures' has <7 minutes remaining in approval window.",
    severity: "critical",
    module: "settings",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 6).toISOString(),
    actionLabel: "Open Approval Center",
    actionHref: "approval-center",
  },
  {
    id: "n-sys-2",
    title: "Custom domain CNAME pending verification",
    message: "gamma.gamma1.io DNS validation and ACME TLS certificate issuance awaiting CNAME propagation.",
    severity: "info",
    module: "settings",
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 140).toISOString(),
    actionLabel: "Verify DNS & SSL",
    actionHref: "tenant-branding",
  },
  {
    id: "n-sys-3",
    title: "Analytics module enabled",
    message: "Advanced cohort analytics & AI insights were activated for Beta Trading.",
    severity: "success",
    module: "settings",
    read: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    actionLabel: "View system health",
    actionHref: "system-health",
  },
];

function readStoredNotifications(): AppNotification[] {
  if (typeof window === "undefined") return seedNotifications;
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return seedNotifications;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as AppNotification[];
    }
  } catch {
    /* fall back to seed */
  }
  return seedNotifications;
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

// Demo user/tenant persistence (survives page reloads — the app is a demo
// switcher, so restoring the last-used identity is far less confusing than
// snapping back to the default user on every F5).
const DEMO_USER_KEY = "pfaas:demoUser";
const DEMO_TENANT_KEY = "pfaas:demoTenant";
const ROUTE_PARAM = "view";

const USER_OVERRIDES_KEY = "pfaas:userOverrides";
/** Same-tab signal: patchUserOverride fired → subscribers re-read. */
const USER_OVERRIDES_EVENT = "pfaas:user-overrides-changed";

/** Profile edits (name/email/avatar) persisted per user id. */
export function readUserOverrides(): Record<string, Partial<AuthUser>> {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(USER_OVERRIDES_KEY);
      return raw ? (JSON.parse(raw) as Record<string, Partial<AuthUser>>) : {};
    } catch { /* ignore */ }
  }
  return {};
}

/**
 * Patch any operator's persisted overrides (gap S-01 / P0-3): the
 * directory's Edit / Suspend / Activate actions write here — the same
 * `pfaas:userOverrides` key profile edits already use, so no new
 * storage key exists and patches merge (never clobber) per user id.
 * A same-tab event keeps mounted surfaces (the directory) in sync;
 * cross-tab sync rides the native `storage` event.
 */
export function patchUserOverride(id: string, patch: Partial<AuthUser>): void {
  if (typeof window === "undefined") return;
  try {
    const all = readUserOverrides();
    all[id] = { ...(all[id] ?? {}), ...patch };
    window.localStorage.setItem(USER_OVERRIDES_KEY, JSON.stringify(all));
    window.dispatchEvent(new Event(USER_OVERRIDES_EVENT));
  } catch { /* ignore quota */ }
}

/**
 * Live view of persisted per-operator overrides (S-01/P0-3). The
 * directory merges these over its seed users, so lifecycle transitions
 * approved on *any* page — and patches from other tabs — show up here
 * without a manual refresh.
 */
export function useUserOverrides(): Record<string, Partial<AuthUser>> {
  const [overrides, setOverrides] = useState<Record<string, Partial<AuthUser>>>(readUserOverrides);
  useEffect(() => {
    const sync = () => setOverrides(readUserOverrides());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === USER_OVERRIDES_KEY) sync();
    };
    window.addEventListener(USER_OVERRIDES_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(USER_OVERRIDES_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return overrides;
}

/**
 * Staged directory mutation (gap S-01/S-02 — P0-3): profile/MFA edits and
 * lifecycle transitions, applied exactly once by the approval bridge.
 */
export type OperatorMutation = {
  kind: "suspend" | "activate" | "edit";
  userId: string;
  name: string;
  email: string;
  mfa?: AuthUser["mfa"];
};

/**
 * Apply an approved `operator.*` request (gap S-01/S-02 lifecycle —
 * called exactly once by the approval bridge). Guards are re-checked at
 * apply time: an approval can never suspend the operator who approved
 * it (the initiator-side self-suspend button is already disabled).
 */
export function applyOperatorApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = request.payload as OperatorMutation | undefined;
  if (!payload?.userId || !payload.kind) return;
  const { kind, userId, name } = payload;
  const approver = request.approver?.name ?? "second operator";
  const reason = requestReason(request);
  const because = reason ? `; reason: ${reason}` : "";

  if (kind === "suspend" && request.approver?.id === userId) {
    return {
      title: "Self-suspension blocked",
      description: `${name} approved this request — an operator can never suspend their own access.`,
    };
  }

  if (kind === "suspend") {
    patchUserOverride(userId, { status: "suspended" });
    recordAudit({
      actor: approver,
      action: "operator.suspended",
      target: name ?? userId,
      severity: "warning",
      detail: `Suspended operator ${name} (${payload.email ?? userId}) — console access revoked; initiated by ${request.initiator.name}${because}`,
    });
    return {
      title: "Operator suspended",
      description: `${name} lost console access — status, audit row and this toast agree.`,
    };
  }

  if (kind === "activate") {
    patchUserOverride(userId, { status: "active" });
    recordAudit({
      actor: approver,
      action: "operator.activated",
      target: name ?? userId,
      severity: "info",
      detail: `Reactivated operator ${name} (${payload.email ?? userId}) — console access restored; initiated by ${request.initiator.name}${because}`,
    });
    return {
      title: "Operator reactivated",
      description: `${name} can sign in again — status, audit row and this toast agree.`,
    };
  }

  if (kind === "edit") {
    // Diff against the *effective* value (seed merged with overrides) so
    // the audit names exactly the fields that really changed.
    const seed = users.find((u) => u.id === userId);
    const before = { ...seed, ...readUserOverrides()[userId] };
    patchUserOverride(userId, {
      name: payload.name,
      email: payload.email,
      mfa: payload.mfa,
    });
    const changed = [
      before.name !== payload.name ? "name" : null,
      before.email !== payload.email ? "email" : null,
      (before.mfa ?? "enabled") !== payload.mfa ? "MFA status" : null,
    ].filter(Boolean);
    recordAudit({
      actor: approver,
      action: "operator.updated",
      target: payload.name ?? userId,
      severity: "info",
      detail: `Updated operator ${payload.name}: ${changed.join(", ") || "profile fields"} to their new values; initiated by ${request.initiator.name}${because}`,
    });
    return {
      title: "Operator updated",
      description: `${payload.name}'s profile change is saved and audited.`,
    };
  }

  return {
    title: "Nothing applied",
    description: `Unknown operator mutation "${kind}" — the staged payload was ignored.`,
  };
}

function readStoredUser(): AuthUser {
  if (typeof window !== "undefined") {
    try {
      const id = window.localStorage.getItem(DEMO_USER_KEY);
      const found = (id && users.find((u) => u.id === id)) || users[0];
      // Merge persisted profile edits so name/email/avatar survive reloads
      const patch = readUserOverrides()[found.id];
      return patch ? { ...found, ...patch } : found;
    } catch { /* ignore */ }
  }
  return users[0]; // Alex Morgan — super-admin (default)
}

function readStoredTenantId(): string | null {
  if (typeof window !== "undefined") {
    try {
      return window.localStorage.getItem(DEMO_TENANT_KEY);
    } catch { /* ignore */ }
  }
  return null;
}

/** S5/F7 — legacy view id aliases (old id → canonical id). Consulted at
 * URL parse so renamed/retired identifiers land on their replacement
 * instead of the not-found fallback; the URL self-heals via the existing
 * pushState sync (router → URL) after boot. Extend whenever a view id
 * changes — the S7 parity gate asserts every target here is registered. */
export const VIEW_ALIASES: Record<string, string> = {
  /** Legacy prop-admin sentinel (pre super-overview rename). */
  overview: "super-overview",
};

/** Parse the current URL (?view=tenant-detail&id=…) into router state. */
function routerStateFromUrl(): RouterState {
  const fallback: RouterState = { view: "super-overview", params: {}, history: ["super-overview"] };
  if (typeof window === "undefined") return fallback;
  try {
    const usp = new URLSearchParams(window.location.search);
    const raw = usp.get(ROUTE_PARAM);
    if (!raw) return fallback;
    const view = VIEW_ALIASES[raw] ?? raw;
    const params: Record<string, string> = {};
    usp.forEach((v, k) => {
      if (k !== ROUTE_PARAM) params[k] = v;
    });
    return { view, params, history: [view] };
  } catch {
    return fallback;
  }
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser>(readStoredUser); // persisted, falls back to Alex Morgan (super-admin)
  /* S2/F3 — display persona for an active View-As session. Separate from
   * `user` so the authorization identity never degrades (F3). Rehydrated
   * from the persisted console-store session on boot; cleared on end. */
  const [viewAsUser, setViewAsUser] = useState<AuthUser | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const active = readActiveImpersonation();
      if (!active?.persona) return null;
      return users.find((u) => u.id === active.persona!.id) ?? null;
    } catch { return null; }
  });
  const [tenant, setTenant] = useState<TenantContext>(() => {
    const storedId = readStoredTenantId();
    const all = [...tenants, ...readPersistedCustomTenants()];
    // S6/F2 — the persisted switcher choice only wins on boot when a
    // View-As session is actually active (audited in the console store).
    // Otherwise an operator always boots on the platform pseudo-tenant,
    // so a stale `pfaas:demoTenant` from a previous switcher click can no
    // longer leave the console half-empty after refresh (F2).
    const activeImpersonation = readActiveImpersonation();
    if (activeImpersonation) {
      const impTenantId = activeImpersonation.tenantId;
      return all.find((t) => t.id === impTenantId) ?? platformTenant;
    }
    if (storedId && storedId !== "platform") {
      // No active session — ignore the stale stored tenant for super-admin
      // operators, but keep the tenant-bound-user branch below (a signed-in
      // tenant user still boots into their own tenant).
      const storedUser = users.find((u) => u.id === user.id);
      if (storedUser?.application !== "super-admin") {
        return all.find((t) => t.id === storedId) ?? platformTenant;
      }
      return platformTenant;
    }
    // No stored tenant: pick the tenant that matches the (default) user.
    // Super-admin users use the platform pseudo-tenant; tenant-bound users
    // use their own tenant.
    const userTenant = users.find((u) => u.id === user.id)?.tenantId;
    if (userTenant) {
      return all.find((t) => t.id === userTenant) ?? platformTenant;
    }
    return platformTenant;
  });
  const [themeMode, setThemeMode] = useState<"light" | "dark">(() => {
    // Persist theme choice so F5 doesn't reset it
    if (typeof window === "undefined") return "light";
    try {
      const t = window.localStorage.getItem("pfaas:theme");
      return t === "dark" ? "dark" : "light";
    } catch { return "light"; }
  });
  const [router, setRouter] = useState<RouterState>(() => {
    // First-boot: land on the platform overview. Legacy `?view=overview`
    // bookmarks resolve through VIEW_ALIASES inside routerStateFromUrl
    // (S5/F7), so the ad-hoc sentinel check here is gone.
    return routerStateFromUrl();
  });
  const [notifications, setNotifications] = useState<AppNotification[]>(readStoredNotifications);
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

  /* Impersonation — the console store is the single source of truth
   * (gap P0-1): the View-As page and tenant-detail "Login as" both
   * write the same audited 15-minute session, and the banner, the
   * read-only gate and the auto-restore below all derive from it, so
   * banner and store can never disagree (X-17). The 1-second sweeper
   * (started on first subscribe) auto-ends expired sessions here too. */
  const consoleState = useConsoleStore();
  const activeImpersonation =
    consoleState.impersonations.find((i) => !i.endedAt) ?? null;
  const isImpersonating = activeImpersonation !== null;
  const impersonationSession = useMemo(
    () =>
      activeImpersonation
        ? {
            tenantId: activeImpersonation.tenantId,
            tenantName: activeImpersonation.tenantName,
            persona: activeImpersonation.persona,
            reason: activeImpersonation.reason,
            ticketId: activeImpersonation.ticketId,
            started: activeImpersonation.startedAt,
            expires: activeImpersonation.expiresAt,
          }
        : null,
    [
      activeImpersonation?.tenantId,
      activeImpersonation?.tenantName,
      activeImpersonation?.persona?.id,
      activeImpersonation?.persona?.name,
      activeImpersonation?.reason,
      activeImpersonation?.ticketId,
      activeImpersonation?.startedAt,
      activeImpersonation?.expiresAt,
    ],
  );
  /* Operator identity captured the moment a session starts — restored
   * automatically when it ends (manual, from any surface, or by the
   * deadline sweeper). */
  const preImpersonationRef = useRef<{ user: AuthUser; tenant: TenantContext } | null>(null);

  /* S2/F3 boot migration — View-As used to call setUser(targetUser), and
   * that persona id was persisted under DEMO_USER_KEY. On the first boot
   * after this fix the stored user can therefore be a tenant account
   * (mock `users` includes tenant users, so the stale id resolves). No
   * legitimate platform-admin flow persists a non-super-admin user (the
   * switchers filter to super-admin), so: recover the persona into
   * viewAsUser when its session survived the reload, and always restore
   * the operator as the authorization identity. */
  useEffect(() => {
    if (user.application === "super-admin") return;
    if (activeImpersonation) {
      setViewAsUser(user);
    } else {
      // Stale persona, no live session — S6 says operators always boot
      // on the platform pseudo-tenant.
      setTenant(platformTenant);
    }
    const superUser = users.find((u) => u.application === "super-admin");
    if (superUser) setUser(superUser);
  }, [user, activeImpersonation, setViewAsUser, setTenant]);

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

  // Persist demo user/tenant selection so F5 doesn't reset identity
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(DEMO_USER_KEY, user.id);
      window.localStorage.setItem(DEMO_TENANT_KEY, tenant.id);
    } catch { /* ignore quota errors */ }
  }, [user, tenant]);

  // Persist notifications across reloads
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
    } catch { /* ignore quota errors */ }
  }, [notifications]);

  // Persist theme mode so reloads keep the operator's preference
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("pfaas:theme", themeMode);
    } catch { /* ignore quota errors */ }
  }, [themeMode]);

  // Roster hydration — run ONCE on boot: merge the canonical seed with
  // the operator's persisted custom tenants into the tenant-store (the
  // single reactive source of truth). Re-running would wipe in-memory
  // mutations, so the deps are deliberately empty.
  useEffect(() => {
    hydrateTenants(tenants, readPersistedCustomTenants());
  }, []);

  const registerTenant = useCallback((t: TenantContext) => {
    // tenant-store owns both the reactive roster and the synchronous
    // localStorage write (pfaas:customTenants), so the go-live wizard,
    // which reads localStorage directly in the same handler, sees the
    // tenant immediately — not after a React state flush (R2-W3-04).
    addTenant(t);
  }, []);

  // Profile edits: merge into live user + persist per user id (survive reloads)
  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((u) => {
      const next = { ...u, ...patch };
      patchUserOverride(next.id, patch);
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
      if (router.view && router.view !== "super-overview") usp.set(ROUTE_PARAM, router.view);
      Object.entries(router.params).forEach(([k, v]) => usp.set(k, v));
      const qs = usp.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      if (window.location.search !== (qs ? `?${qs}` : "")) {
        if (router.replace) {
          window.history.replaceState({ view: router.view }, "", nextUrl);
        } else {
          window.history.pushState({ view: router.view }, "", nextUrl);
        }
      }
    } catch { /* ignore */ }
  }, [router.view, router.params, router.replace]);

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

  const navigate = useCallback((view: string, params: Record<string, string> = {}, opts?: { replace?: boolean }) => {
    const qIdx = view.indexOf("?");
    let cleanView = view;
    let mergedParams = params;
    if (qIdx !== -1) {
      cleanView = view.slice(0, qIdx);
      const parsed: Record<string, string> = {};
      new URLSearchParams(view.slice(qIdx + 1)).forEach((v, k) => {
        parsed[k] = v;
      });
      mergedParams = { ...parsed, ...params };
    }
    cleanView = VIEW_ALIASES[cleanView] ?? cleanView;
    setRouter((r) => ({
      view: cleanView,
      params: mergedParams,
      history: [...r.history, cleanView].slice(-32),
      replace: opts?.replace ?? false,
    }));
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
      const view = history[history.length - 1] ?? "super-overview";
      return { view, params: {}, history };
    });
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((n) => n.map((x) => (x.id === id ? { ...x, read: true } : x)));
  }, []);
  const toggleNotificationRead = useCallback((id: string) => {
    setNotifications((n) => n.map((x) => (x.id === id ? { ...x, read: !x.read } : x)));
  }, []);
  const markAllRead = useCallback(() => {
    setNotifications((n) => n.map((x) => ({ ...x, read: true })));
  }, []);
  const pushNotification = useCallback(
  (n: Omit<AppNotification, "id" | "createdAt" | "read">) => {
    setNotifications((list) => [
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
  // Impersonation helpers — every path delegates to the console store
  // (audited start/renew/end, 15-minute TTL, sweeper-enforced), so the
  // tenant-detail entry point gains the audit, expiry and deny-list
  // coverage the View-As page always had (gap P0-1). start captures the
  // pre-session identity for the auto-restore below.
  const startImpersonation = (session: {
    tenantId: string;
    tenantName?: string;
    operator?: { id: string; name: string };
    persona?: AuthUser;
    reason?: string;
    ticketId?: string;
  }) => {
    if (!activeImpersonation) {
      preImpersonationRef.current = { user, tenant };
    }
    // S2/F3 — the persona is DISPLAY state only. runtime.user (and thus
    // runtime.application, the sidebar, the widget set and every
    // permission guard) stays the operator for the whole session; only
    // the tenant context switches. The read-only gate (S3) is what makes
    // the retained reach safe.
    setViewAsUser(session.persona ?? null);
    startConsoleImpersonation({
      tenantId: session.tenantId,
      tenantName: session.tenantName ?? session.tenantId,
      operator: session.operator ?? { id: user.id, name: user.name },
      reason: session.reason,
      ticketId: session.ticketId,
      persona: session.persona ? { id: session.persona.id, name: session.persona.name } : undefined,
    });
  };
  const endImpersonation = () => {
    if (!activeImpersonation) return;
    const name = activeImpersonation.tenantName;
    endConsoleImpersonation(activeImpersonation.id, "manual");
    toast({
      title: "View-As session ended",
      description: `Returned to platform operator view — ${name} session logged (audited).`,
    });
  };
  const renewImpersonation = () => {
    if (!activeImpersonation) return;
    renewConsoleImpersonation(activeImpersonation.id);
    toast({
      title: "Session extended",
      description: `${activeImpersonation.tenantName} — renewed for another 15 minutes (audited).`,
    });
  };

  /* Auto-restore (P0-1/X-17): the moment the active session ends —
   * however it ends (banner End, View-As End, 15-minute sweeper) —
   * return to the operator identity captured at start. Sessions that
   * survived a reload have no captured identity and fall back to the
   * platform operator. Sweeper (expiry) endings toast here so state,
   * audit and toast describe the same outcome; manual endings already
   * toast from endImpersonation above. */
  const lastImpersonationIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = activeImpersonation?.id ?? null;
    const previous = lastImpersonationIdRef.current;
    lastImpersonationIdRef.current = id;
    if (!previous || id) return;
    const pre = preImpersonationRef.current;
    preImpersonationRef.current = null;
    // S2/F3 — `user` never swapped during the session, so restore is just
    // clearing the display persona and returning the tenant context.
    setViewAsUser(null);
    if (pre) {
      setTenant(pre.tenant);
    } else {
      setTenant(platformTenant);
    }
    // Expiry (15-minute deadline) — the store already wrote the
    // `console.impersonation_ended` audit row; surface the same outcome.
    const ended = consoleState.impersonations.find((s) => s.id === previous);
    if (ended?.endReason === "expired") {
      toast({
        title: "View-As session expired",
        description: `${ended.tenantName} — 15-minute deadline reached, session auto-ended and operator view restored (audited).`,
      });
    }
  }, [activeImpersonation?.id, setTenant, setViewAsUser, consoleState.impersonations]);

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

  // Reactive tenant roster (tenant-store is the single source of truth —
  // list, detail, switcher and breadcrumbs all read the same store).
  const rosterTenants = useTenants();

  const value: PlatformContextValue = {
    user,
    setUser,
    updateUser,
    tenant,
    setTenant,
    availableTenants: [platformTenant, ...rosterTenants],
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
    isImpersonating,
    viewAsUser,
    impersonationSession,
    startImpersonation,
    endImpersonation,
    renewImpersonation,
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

/* Switch user convenience that also updates tenant to match. */
export function useUserSwitcher() {
  const { setUser, setTenant, availableTenants, user, tenant } = usePlatform();
  const switchUser = (u: AuthUser) => {
    setUser(u);
    if (u.application === "super-admin") {
      setTenant(availableTenants[0]); // platform pseudo-tenant
    } else {
      const t = availableTenants.find((x) => x.id === u.tenantId);
      if (t) setTenant(t);
    }
  };
  return { switchUser, currentUser: user, currentTenant: tenant };
}
