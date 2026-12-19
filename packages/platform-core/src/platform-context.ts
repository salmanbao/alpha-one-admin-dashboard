"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ApplicationId = "super-admin" | "prop-admin" | "trader";

export type PermissionCheck = string | string[];

export interface TenantBranding {
  name: string;
  tagline?: string;
  logoUrl?: string;
  initials: string;
  primaryColor: string;
  accentColor: string;
  surfaceColor: string;
  radius: string;
}

export interface TenantContext {
  id: string;
  slug: string;
  name: string;
  application: ApplicationId;
  branding: TenantBranding;
  locale: string;
  timezone: string;
  currency: string;
  domain?: string;
  subdomain?: string;
  enabledModules: string[];
  enabledFeatures: string[];
  moduleRollout?: Record<string, number>;
  terminology: Record<string, string>;
  plan: "starter" | "growth" | "scale" | "enterprise";
  /** Prop firm business archetype (fx_cfd, futures, equities_options, crypto) */
  firmType?: "fx_cfd" | "futures" | "equities_options" | "crypto";
  supportedPlatforms?: string[];
  dataFeeds?: string[];
  marketSchedule?: string;
  drawdownModel?: "static" | "trailing_eod" | "trailing_intraday" | "margin_buying_power";
  status:
    | "active"
    | "trial"
    | "suspended"
    | "invited"
    | "terminated"
    | "provisioning"
    | "provisioning_failed"
    | "onboarding"
    | "offboarding"
    | "rolled_back";
  kycProvider?: string;
  region?: string;
  owner?: string;
  ownerEmail?: string;
  tags?: string[];
  notes?: string;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  tenantId?: string;
  traderId?: string;
  name: string;
  email: string;
  avatarUrl?: string;
  initials: string;
  roles: string[];
  permissions: string[];
  application: ApplicationId;
  lastActiveAt: string;
  mfa?: "enabled" | "pending" | "disabled";
  status?: "active" | "suspended";
}

export interface ModuleRuntimeContext {
  application: ApplicationId;
  tenant?: TenantContext;
  user: AuthUser;
  permissions: string[];
  enabledModules: string[];
  enabledFeatures: string[];
  tenantId?: string;
  userId?: string;
  roles?: string[];
}

export type NotificationSeverity = "info" | "success" | "warning" | "critical";

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  module?: string;
  read: boolean;
  createdAt: string;
  actionLabel?: string;
  actionHref?: string;
}

export interface RouterState {
  view: string;
  params: Record<string, string>;
  history: string[];
}

export interface PlatformContextValue {
  user: AuthUser;
  setUser: (u: AuthUser) => void;
  updateUser: (patch: Partial<AuthUser>) => void;
  tenant: TenantContext;
  setTenant: (t: TenantContext) => void;
  availableTenants: TenantContext[];
  registerTenant: (t: TenantContext) => void;
  themeMode: "light" | "dark";
  setThemeMode: (mode: "light" | "dark") => void;
  router: RouterState;
  navigate: (view: string, params?: Record<string, string>) => void;
  back: () => void;
  runtime: ModuleRuntimeContext;
  notifications: AppNotification[];
  markRead: (id: string) => void;
  markAllRead: () => void;
  pushNotification: (n: Omit<AppNotification, "id" | "createdAt" | "read">) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (c: boolean) => void;
  hiddenWidgets: Set<string>;
  toggleWidget: (widgetId: string) => void;
  resetDashboard: () => void;
  setHiddenWidgets: (widgets: Set<string>) => void;
  customizeOpen: boolean;
  setCustomizeOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  roles: string[];
  permissions: string[];
  tenantId: string;
  userId: string;
}

export const DEFAULT_TENANT_CONTEXT: TenantContext = {
  id: "tenant-alpha",
  slug: "alpha",
  name: "Alpha Capital",
  application: "trader",
  branding: {
    name: "Alpha Capital",
    tagline: "Trade. Prove. Earn.",
    initials: "AC",
    primaryColor: "#4a7c59",
    accentColor: "#705c30",
    surfaceColor: "#f5efe6",
    radius: "0.75rem",
  },
  locale: "en-US",
  timezone: "America/New_York",
  currency: "USD",
  enabledModules: [
    "trading",
    "challenges",
    "risk",
    "payouts",
    "kyc",
    "support",
    "settings",
    "self-service",
  ],
  enabledFeatures: ["challenges.two-phase", "risk.daily-drawdown"],
  terminology: {
    challenge: "Evaluation",
    trader: "Trader",
    payout: "Payout",
  },
  plan: "growth",
  status: "active",
  createdAt: "2025-01-01T00:00:00.000Z",
};

export const DEFAULT_AUTH_USER: AuthUser = {
  id: "trader-alex",
  tenantId: "tenant-alpha",
  traderId: "TR-1001",
  name: "Alex Rivera",
  email: "alex.rivera@alphacapital.io",
  initials: "AR",
  roles: ["trader"],
  permissions: [
    "trader.self",
    "challenge.self",
    "payout.self",
    "breach.self",
    "support.self",
  ],
  application: "trader",
  lastActiveAt: "2026-01-01T00:00:00.000Z",
  status: "active",
};

const noop = () => {};

const DEFAULT_CONTEXT_VALUE: PlatformContextValue = {
  user: DEFAULT_AUTH_USER,
  setUser: noop,
  updateUser: noop,
  tenant: DEFAULT_TENANT_CONTEXT,
  setTenant: noop,
  availableTenants: [DEFAULT_TENANT_CONTEXT],
  registerTenant: noop,
  themeMode: "light",
  setThemeMode: noop,
  router: { view: "overview", params: {}, history: ["overview"] },
  navigate: noop,
  back: noop,
  runtime: {
    application: DEFAULT_AUTH_USER.application,
    tenant: DEFAULT_TENANT_CONTEXT,
    user: DEFAULT_AUTH_USER,
    permissions: DEFAULT_AUTH_USER.permissions,
    enabledModules: DEFAULT_TENANT_CONTEXT.enabledModules,
    enabledFeatures: DEFAULT_TENANT_CONTEXT.enabledFeatures,
    tenantId: DEFAULT_TENANT_CONTEXT.id,
    userId: DEFAULT_AUTH_USER.id,
    roles: DEFAULT_AUTH_USER.roles,
  },
  notifications: [],
  markRead: noop,
  markAllRead: noop,
  pushNotification: noop,
  commandOpen: false,
  setCommandOpen: noop,
  sidebarCollapsed: false,
  setSidebarCollapsed: noop,
  hiddenWidgets: new Set<string>(),
  toggleWidget: noop,
  resetDashboard: noop,
  setHiddenWidgets: noop,
  customizeOpen: false,
  setCustomizeOpen: noop,
  searchOpen: false,
  setSearchOpen: noop,
  roles: DEFAULT_AUTH_USER.roles,
  permissions: DEFAULT_AUTH_USER.permissions,
  tenantId: DEFAULT_TENANT_CONTEXT.id,
  userId: DEFAULT_AUTH_USER.id,
};

export const PlatformContext = createContext<PlatformContextValue>(DEFAULT_CONTEXT_VALUE);

export function PlatformProvider({
  children,
  initialUser,
  initialTenant,
  initialTenants,
  defaultView = "overview",
}: {
  children: ReactNode;
  initialUser?: AuthUser;
  initialTenant?: TenantContext;
  initialTenants?: TenantContext[];
  defaultView?: string;
}) {
  const [user, setUser] = useState<AuthUser>(initialUser ?? DEFAULT_AUTH_USER);
  const [customTenants, setCustomTenants] = useState<TenantContext[]>(
    initialTenants ?? [initialTenant ?? DEFAULT_TENANT_CONTEXT],
  );
  const [tenant, setTenant] = useState<TenantContext>(
    initialTenant ?? DEFAULT_TENANT_CONTEXT,
  );
  const [themeMode, setThemeMode] = useState<"light" | "dark">("light");
  const [router, setRouter] = useState<RouterState>({
    view: defaultView,
    params: {},
    history: [defaultView],
  });
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hiddenWidgets, setHiddenWidgets] = useState<Set<string>>(() => new Set());
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => ({ ...prev, ...patch }));
  }, []);

  const registerTenant = useCallback((t: TenantContext) => {
    setCustomTenants((prev) => (prev.some((x) => x.id === t.id) ? prev : [...prev, t]));
  }, []);

  const navigate = useCallback((view: string, params: Record<string, string> = {}) => {
    const qIdx = view.indexOf("?");
    if (qIdx >= 0) {
      const cleanView = view.slice(0, qIdx) || "overview";
      const qsParams = Object.fromEntries(new URLSearchParams(view.slice(qIdx + 1)).entries());
      const merged = { ...qsParams, ...params };
      setRouter((r) => ({
        view: cleanView,
        params: merged,
        history: [...r.history, cleanView].slice(-32),
      }));
      return;
    }
    setRouter((r) => ({ view, params, history: [...r.history, view].slice(-32) }));
  }, []);

  const back = useCallback(() => {
    setRouter((r) => {
      if (r.history.length < 2) return r;
      const history = r.history.slice(0, -1);
      const view = history[history.length - 1] ?? "overview";
      return { view, params: {}, history };
    });
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((list) => list.map((x) => (x.id === id ? { ...x, read: true } : x)));
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((list) => list.map((x) => ({ ...x, read: true })));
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

  const runtime: ModuleRuntimeContext = useMemo(
    () => ({
      application: user.application,
      tenant,
      user,
      permissions: user.permissions,
      enabledModules: tenant.enabledModules,
      enabledFeatures: tenant.enabledFeatures,
      tenantId: tenant.id,
      userId: user.id,
      roles: user.roles,
    }),
    [user, tenant],
  );

  const value: PlatformContextValue = useMemo(
    () => ({
      user,
      setUser,
      updateUser,
      tenant,
      setTenant,
      availableTenants: customTenants,
      registerTenant,
      themeMode,
      setThemeMode,
      router,
      navigate,
      back,
      runtime,
      notifications,
      markRead,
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
      roles: user.roles,
      permissions: user.permissions,
      tenantId: tenant.id,
      userId: user.id,
    }),
    [
      user,
      updateUser,
      tenant,
      customTenants,
      registerTenant,
      themeMode,
      router,
      navigate,
      back,
      runtime,
      notifications,
      markRead,
      markAllRead,
      pushNotification,
      commandOpen,
      sidebarCollapsed,
      hiddenWidgets,
      toggleWidget,
      resetDashboard,
      customizeOpen,
      searchOpen,
    ],
  );

  return createElement(PlatformContext.Provider, { value }, children);
}

export function usePlatform(): PlatformContextValue {
  return useContext(PlatformContext);
}

export function useTenant(): TenantContext {
  return usePlatform().tenant;
}

export function useAuth() {
  const { user, setUser, updateUser } = usePlatform();
  return { user, setUser, updateUser };
}

export function useRouter() {
  const { router, navigate, back } = usePlatform();
  return { router, navigate, back };
}

export function useRuntime(): ModuleRuntimeContext {
  return usePlatform().runtime;
}
