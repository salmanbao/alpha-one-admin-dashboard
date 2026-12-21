"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Briefcase,
  CandlestickChart,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FlaskConical,
  Globe,
  Info,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  Unlock,
  User,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  ARCHETYPE_FEATURE_CATALOG,
  ARCHETYPE_LABELS,
  ARCHETYPE_SHORT_LABELS,
  DEMO_SCENARIOS,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LOCALES,
  buildDemoScenarioUrl,
  clearHandoffSession,
  consumeDemoScenarioFromUrl,
  formatDisplayCurrency,
  getActiveIncidentBannersFor,
  getEffectiveTraderArchetypes,
  getGlobalIncidentsVersion,
  getPlatformGovernanceVersion,
  getPropAdminBaseUrl,
  hydrateIncomingHandoff,
  isTraderRouteEnabledForTenant,
  readPlatformGovernance,
  releaseAccountPayoutLock,
  resetTenantArchetypeStore,
  resolveTraderRouteArchetype,
  setAccountPayoutLock,
  subscribeGlobalIncidents,
  subscribePlatformGovernance,
  updateTenantArchetypeConfig,
  type CrossAppHandoffSession,
  type DemoScenarioSpec,
  type DemoSurfaceId,
  type GlobalBannerSeverity,
  type PropFirmArchetype,
  type UiCurrency,
  type UiLocale,
} from "@pfaas/platform-core";
import { deriveInitials } from "@pfaas/platform-core/profile-helpers";
import { computeDrawdownHeadroom } from "@pfaas/platform-core/trader-math";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  applyTraderDemoPersona,
  getActiveAccount,
  markAllNotificationsRead,
  markNotificationRead,
  resetTraderDemoStore,
  setActiveAccountId,
  syncIncomingCrossAppVerdicts,
  toggleTraderDarkMode,
  useTraderStore,
  type NotificationItem,
  type TraderDemoPersona,
} from "@/lib/trader-store";
import { formatUsd, phaseLabel } from "@/components/trader/shared";
import {
  filterVisibleIncidentBanners,
  formatAccountTriggerMeta,
  formatIncidentCategoryLabel,
  resolveHeaderBreadcrumb,
  resolveTraderScenarioPersona,
} from "./header-helpers";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { useAccountPayoutLock, useUiPreferences } from "@/lib/use-ui-preferences";
import { NAV_GROUPS, SidebarContent } from "./sidebar";
import { TraderCommandPalette } from "./command-palette";

export { NAV_GROUPS };

const FIRM_ARCHETYPE_PRESETS: Array<{
  id: string;
  label: string;
  summary: string;
  primaryArchetype: PropFirmArchetype;
  enabledArchetypes: PropFirmArchetype[];
}> = [
  {
    id: "forex-crypto",
    label: "Forex + Crypto Hybrid",
    summary: "Default · MT5/cTrader CFDs + 24/7 Perps",
    primaryArchetype: "forex_cfd",
    enabledArchetypes: ["forex_cfd", "crypto"],
  },
  {
    id: "forex-only",
    label: "Forex & CFD Only",
    summary: "Pure-play FX, metals & indices",
    primaryArchetype: "forex_cfd",
    enabledArchetypes: ["forex_cfd"],
  },
  {
    id: "futures-only",
    label: "Futures Combine (CME)",
    summary: "Rithmic/Tradovate · EOD trailing & 16:59 ET flatten",
    primaryArchetype: "futures",
    enabledArchetypes: ["futures"],
  },
  {
    id: "equities-only",
    label: "Equities & Options Desk",
    summary: "Reg-T 4:1 BP · HTB locates & 0DTE Greeks",
    primaryArchetype: "equities_options",
    enabledArchetypes: ["equities_options"],
  },
  {
    id: "all-four",
    label: "Full Multi-Asset (All 4)",
    summary: "Forex & CFD + Futures + Equities/Options + Crypto",
    primaryArchetype: "forex_cfd",
    enabledArchetypes: ["forex_cfd", "futures", "equities_options", "crypto"],
  },
];

const TraderAiCopilotDrawer = dynamic(
  () =>
    import("@/components/shell/trader-ai-copilot-drawer").then(
      (mod) => mod.TraderAiCopilotDrawer,
    ),
  { ssr: false },
);



type InboxTab = "all" | "risk" | "payout" | "account" | "news";

const INBOX_TABS: Array<{ id: InboxTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "risk", label: "Risk Breaches" },
  { id: "payout", label: "Payout Requests" },
  { id: "account", label: "KYC / Account" },
  { id: "news", label: "News / System" },
];

function matchesInboxTab(item: NotificationItem, tab: InboxTab): boolean {
  if (tab === "all") return true;
  if (tab === "news") return item.category === "news" || item.category === "system";
  return item.category === tab;
}

const handoffListeners = new Set<() => void>();
let handoffSnapshot: CrossAppHandoffSession | null = null;
let handoffHydrated = false;

function subscribeHandoff(cb: () => void): () => void {
  handoffListeners.add(cb);
  if (typeof window !== "undefined" && !handoffHydrated) {
    handoffHydrated = true;
    const incoming = hydrateIncomingHandoff();
    if (incoming) {
      handoffSnapshot = incoming;
      queueMicrotask(() => {
        handoffListeners.forEach((fn) => fn());
      });
    }
  }
  return () => {
    handoffListeners.delete(cb);
  };
}

function getHandoffSnapshot(): CrossAppHandoffSession | null {
  return handoffSnapshot;
}

function getHandoffServerSnapshot(): CrossAppHandoffSession | null {
  return null;
}

function dismissHandoffSession(): void {
  clearHandoffSession();
  handoffSnapshot = null;
  handoffListeners.forEach((fn) => fn());
}

function subscribeHydration(): () => void {
  return () => {};
}

const INCIDENT_SEVERITY_STYLES: Record<
  GlobalBannerSeverity,
  { container: string; badge: string; icon: string; meta: string }
> = {
  critical: {
    container:
      "border-rose-500/40 bg-rose-500/15 text-rose-950 dark:bg-rose-950/60 dark:text-rose-100",
    badge:
      "border-rose-600/35 bg-rose-600/15 text-rose-900 dark:border-rose-400/35 dark:bg-rose-500/20 dark:text-rose-100",
    icon: "text-rose-700 dark:text-rose-300",
    meta: "text-rose-900/80 dark:text-rose-200/80",
  },
  warning: {
    container:
      "border-amber-500/40 bg-amber-500/15 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100",
    badge:
      "border-amber-600/35 bg-amber-600/15 text-amber-900 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-100",
    icon: "text-amber-700 dark:text-amber-300",
    meta: "text-amber-900/80 dark:text-amber-200/80",
  },
  info: {
    container:
      "border-sky-500/40 bg-sky-500/15 text-sky-950 dark:bg-sky-950/60 dark:text-sky-100",
    badge:
      "border-sky-600/35 bg-sky-600/15 text-sky-900 dark:border-sky-400/35 dark:bg-sky-500/20 dark:text-sky-100",
    icon: "text-sky-700 dark:text-sky-300",
    meta: "text-sky-900/80 dark:text-sky-200/80",
  },
};

const SURFACE_BADGE_STYLES: Record<DemoSurfaceId, string> = {
  "platform-admin":
    "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  "prop-admin":
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  trader:
    "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
};

const PUBLIC_AUTH_ROUTES = new Set([
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/unsubscribe",
]);

export function TraderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const { toast } = useToast();
  const store = useTraderStore();
  const { config: archetypeConfig } = useTenantArchetype();
  const { prefs: uiPrefs, dir: localeDir, update: updateUiPrefs } = useUiPreferences();
  const activeAccount = getActiveAccount(store);
  const payoutLock = useAccountPayoutLock(activeAccount.id);
  const effectiveDir: "ltr" | "rtl" =
    localeDir === "rtl" || Boolean(store.profile.rtlEnabled) ? "rtl" : "ltr";
  const activeHeadroom = computeDrawdownHeadroom({
    startingBalance: activeAccount.startingBalance,
    balance: activeAccount.balance,
    equity: activeAccount.equity,
    dailyStartEquity: activeAccount.dailyStartEquity,
    maxDailyLossPct: activeAccount.maxDailyLossPct,
    maxDrawdownPct: activeAccount.maxDrawdownPct,
    profitTargetPct: activeAccount.profitTargetPct,
    trailingDrawdown: activeAccount.trailingDrawdown,
    highWaterMarkEquity: activeAccount.highWaterMarkEquity,
  });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxTab, setInboxTab] = useState<InboxTab>("all");
  const [dismissedInfoBannerIds, setDismissedInfoBannerIds] = useState<string[]>([]);
  const handoff = useSyncExternalStore(
    subscribeHandoff,
    getHandoffSnapshot,
    getHandoffServerSnapshot,
  );
  const incidentsVersion = useSyncExternalStore(
    subscribeGlobalIncidents,
    getGlobalIncidentsVersion,
    () => 0,
  );
  const governanceVersion = useSyncExternalStore(
    subscribePlatformGovernance,
    getPlatformGovernanceVersion,
    () => 0,
  );
  const isClient = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );

  // Hydrate RTL direction, dark theme, and incoming cross-app verdicts on client
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("dark", Boolean(store.profile.darkMode));
    document.documentElement.dir = effectiveDir;
  }, [store.profile.darkMode, effectiveDir]);

  useEffect(() => {
    syncIncomingCrossAppVerdicts();
  }, []);

  useEffect(() => {
    const spec = consumeDemoScenarioFromUrl();
    if (!spec || spec.surface !== "trader") return;
    const persona = resolveTraderScenarioPersona(spec);
    if (!persona) return;
    applyTraderDemoPersona(persona);
    toast({
      title: `Scenario Active: ${spec.label}`,
      description: spec.description,
    });
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setCopilotOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);



  const isPublicOrAuthRoute =
    PUBLIC_AUTH_ROUTES.has(pathname) ||
    pathname.startsWith("/trader-record/") ||
    pathname === "/partner-portal" ||
    pathname.startsWith("/partner-portal/");
  if (isPublicOrAuthRoute) {
    return <div className="min-h-screen bg-background text-foreground">{children}</div>;
  }

  const unreadCount = store.notifications.filter((n) => !n.read).length;
  const filteredInbox = store.notifications.filter((n) => matchesInboxTab(n, inboxTab));
  const breadcrumb = resolveHeaderBreadcrumb(pathname, NAV_GROUPS);
  const accountMeta = formatAccountTriggerMeta(activeAccount);
  const isReadOnlyViewAs = Boolean(handoff && handoff.source === "prop-admin" && handoff.readOnly);
  const visibleIncidentBanners =
    isClient && incidentsVersion >= 0
      ? filterVisibleIncidentBanners(
          getActiveIncidentBannersFor("trader"),
          dismissedInfoBannerIds,
        )
      : [];
  const governance =
    isClient && governanceVersion >= 0 ? readPlatformGovernance() : null;
  const activeGovAnnouncements = governance
    ? governance.announcements.filter(
        (a) => a.active && (a.audience === "all" || a.audience === "trader"),
      )
    : [];

  const handleApplyPersona = (persona: TraderDemoPersona) => {
    applyTraderDemoPersona(persona);
    const labelMap: Record<TraderDemoPersona, { title: string; desc: string; href?: string }> = {
      phase1: {
        title: "Phase-1 Trader Persona Active",
        desc: "Switched to ACC-77105 ($50K Phase 1) with pending KYC state.",
        href: "/dashboard",
      },
      funded: {
        title: "Funded Trader Persona Active",
        desc: "Switched to ACC-90210 ($200K Prime Funded) with verified KYC.",
        href: "/dashboard",
      },
      breached: {
        title: "Breached Trader Persona Active",
        desc: "Switched to ACC-61020 ($25K Classic Breach Forensics).",
        href: "/account-breach",
      },
      affiliate: {
        title: "Affiliate Partner Persona Active",
        desc: "Claimable referral commissions & coupon manager ready.",
        href: "/referrals",
      },
    };
    const info = labelMap[persona];
    toast({ title: info.title, description: info.desc });
    if (info.href && pathname !== info.href) {
      router.push(info.href);
    }
  };

  const effectiveArchetypes = getEffectiveTraderArchetypes(archetypeConfig);
  const requiredRouteArchetype = resolveTraderRouteArchetype(pathname);
  const isRouteEnabled = isTraderRouteEnabledForTenant(pathname, archetypeConfig);
  const isRoutePausedByFirm =
    Boolean(requiredRouteArchetype) &&
    !isRouteEnabled &&
    archetypeConfig.enabledArchetypes.includes(requiredRouteArchetype!);

  const handleApplyArchetypePreset = (preset: (typeof FIRM_ARCHETYPE_PRESETS)[number]) => {
    updateTenantArchetypeConfig(
      "tenant-alpha",
      {
        primaryArchetype: preset.primaryArchetype,
        enabledArchetypes: preset.enabledArchetypes,
        traderVisibleArchetypes: preset.enabledArchetypes,
      },
      "Platform Super Admin",
    );
    toast({
      title: `Firm Markets: ${preset.label}`,
      description: `Active workspaces: ${preset.enabledArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(", ")}.`,
    });
  };

  const handleResetDemo = () => {
    resetTraderDemoStore();
    resetTenantArchetypeStore();
    setDismissedInfoBannerIds([]);
    toast({
      title: "Workspace data reset",
      description: "Portal state, firm market archetypes, verification draft, and lifecycle log restored.",
    });
  };

  const handleLaunchScenario = (spec: DemoScenarioSpec) => {
    if (spec.surface === "trader") {
      const persona = resolveTraderScenarioPersona(spec) ?? "funded";
      applyTraderDemoPersona(persona);
      toast({
        title: `Scenario Active: ${spec.label}`,
        description: spec.description,
      });
      if (pathname !== spec.path) {
        router.push(spec.path);
      }
      return;
    }

    const url = buildDemoScenarioUrl(spec.id);
    window.open(url, "_blank", "noopener,noreferrer");
    toast({
      title: `Launched ${spec.label}`,
      description: `Opened ${spec.surfaceLabel} scenario in a new tab.`,
    });
  };

  const handleDismissInfoBanner = (bannerId: string) => {
    setDismissedInfoBannerIds((prev) => (prev.includes(bannerId) ? prev : [...prev, bannerId]));
  };

  const handleExitViewAs = () => {
    dismissHandoffSession();
    toast({
      title: "Exited Support View-As Mode",
      description: "Interactive trader session restored.",
    });
  };

  const handleReadOnlyClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (!isReadOnlyViewAs) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        "[data-readonly-allow], a, [role='tab'], [role='menuitem'], [role='option'], [data-radix-collection-item]",
      )
    ) {
      return;
    }
    if (target.closest("button, input[type='submit'], [role='switch'], [role='checkbox']")) {
      e.preventDefault();
      e.stopPropagation();
      toast({
        title: "Read-only support mode: mutations are disabled",
        description: "Exit View-As mode to modify trader data or execute orders.",
        variant: "destructive",
      });
    }
  };

  const handleReadOnlySubmitCapture = (e: React.FormEvent<HTMLElement>) => {
    if (!isReadOnlyViewAs) return;
    e.preventDefault();
    e.stopPropagation();
    toast({
      title: "Read-only support mode: mutations are disabled",
      description: "Exit View-As mode to submit forms.",
      variant: "destructive",
    });
  };

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <aside
        className={cn(
          "hidden shrink-0 border-e border-sidebar-border bg-sidebar transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen md:flex-col",
          collapsed ? "md:w-16" : "md:w-64",
        )}
      >
        <SidebarContent collapsed={collapsed} pathname={pathname} />
        <div className="border-t border-sidebar-border p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((c) => !c)}
            className="w-full justify-center text-xs text-muted-foreground"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            {!collapsed ? <span className="ms-1.5">Collapse Sidebar</span> : null}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden pb-14 md:pb-0">
        {governance && (governance.platformHalt || governance.maintenanceMode) ? (
          <div
            role="alert"
            className="z-40 flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/50 bg-rose-600/15 px-3 py-2 text-xs text-rose-950 backdrop-blur dark:bg-rose-950/75 dark:text-rose-100 md:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
              <span className="font-semibold">
                {governance.platformHalt
                  ? "Trading paused by operations"
                  : "Scheduled maintenance active"}
              </span>
              <span className="text-rose-900/85 dark:text-rose-200/85">
                — {governance.haltReason ?? "New order execution is temporarily paused until operations lifts the hold."}
              </span>
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-rose-800 dark:text-rose-200">
              {governance.platformHalt ? "Paused" : "Maintenance"}
            </span>
          </div>
        ) : null}

        {activeGovAnnouncements.length > 0 ? (
          <div className="z-40 flex flex-col">
            {activeGovAnnouncements.map((ann) => {
              const styles = INCIDENT_SEVERITY_STYLES[ann.severity];
              return (
                <div
                  key={ann.id}
                  role={ann.severity === "info" ? "status" : "alert"}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs md:px-6",
                    styles.container,
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Megaphone className={cn("h-3.5 w-3.5 shrink-0", styles.icon)} />
                    <span className="font-semibold">{ann.title}:</span>
                    <span className="opacity-95">{ann.body}</span>
                  </div>
                  <span className={cn("font-mono text-[11px]", styles.meta)}>
                    {ann.publishedBy}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {visibleIncidentBanners.length > 0 ? (
          <div className="z-40 flex flex-col">
            {visibleIncidentBanners.map((banner) => {
              const styles = INCIDENT_SEVERITY_STYLES[banner.severity];
              const SeverityIcon =
                banner.severity === "critical"
                  ? ShieldAlert
                  : banner.severity === "warning"
                    ? AlertTriangle
                    : Info;
              return (
                <div
                  key={banner.id}
                  role={banner.severity === "info" ? "status" : "alert"}
                  className={cn(
                    "flex flex-wrap items-start justify-between gap-2 border-b px-3 py-2 text-xs backdrop-blur md:px-6",
                    styles.container,
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <SeverityIcon className={cn("mt-0.5 h-4 w-4 shrink-0", styles.icon)} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={cn("text-[11px] font-semibold", styles.meta)}>
                          {formatIncidentCategoryLabel(banner.category)}
                        </span>
                        {banner.incidentId ? (
                          <>
                            <span aria-hidden="true" className={cn("text-[11px] opacity-60", styles.meta)}>·</span>
                            <span className={cn("font-mono text-[11px]", styles.meta)}>
                              {banner.incidentId}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true" className={cn("text-[11px] opacity-60", styles.meta)}>·</span>
                        <span className="font-semibold">{banner.title}</span>
                      </div>
                      <p className="leading-snug opacity-95">{banner.message}</p>
                      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]", styles.meta)}>
                        {banner.eta ? <span>ETA: {banner.eta}</span> : null}
                        <span>Published by {banner.publishedBy}</span>
                      </div>
                    </div>
                  </div>
                  {banner.severity === "info" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-readonly-allow="true"
                      onClick={() => handleDismissInfoBanner(banner.id)}
                      aria-label={`Dismiss ${banner.title}`}
                      className="h-6 w-6 shrink-0 text-sky-900 hover:bg-sky-500/20 dark:text-sky-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {isReadOnlyViewAs && handoff ? (
          <div
            role="status"
            className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-950 backdrop-blur dark:bg-amber-950/60 dark:text-amber-100 md:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Eye className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <span className="truncate font-medium">
                <strong>Support View-As (Read-Only)</strong> — Viewing{" "}
                {handoff.traderName || store.profile.fullName} (
                {handoff.traderEmail || store.profile.email}) · Operator: {handoff.actorName}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={handoff.returnUrl || getPropAdminBaseUrl()}
                data-readonly-allow="true"
                className="inline-flex items-center gap-1 rounded-md border border-amber-600/40 bg-background/80 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-background dark:text-amber-100"
              >
                <ArrowLeft className="h-3 w-3" />
                Return to Prop Admin
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-readonly-allow="true"
                onClick={handleExitViewAs}
                className="h-6 border-amber-600/40 bg-amber-600/15 px-2 text-[11px] font-semibold text-amber-950 hover:bg-amber-600/25 dark:text-amber-100"
              >
                <X className="me-1 h-3 w-3" />
                Exit View-As
              </Button>
            </div>
          </div>
        ) : null}

        {payoutLock ? (
          <div
            data-testid="payout-lock-banner"
            role="alert"
            className="z-40 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/45 bg-amber-500/15 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/60 dark:text-amber-100 md:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <span className="truncate font-medium">
                <strong>Payout Audit Lock Active ({activeAccount.id}):</strong> {payoutLock.reason}{" "}
                <span className="font-mono text-[11px] opacity-80">· {payoutLock.payoutId}</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/payout-history"
                className="font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
              >
                Track Settlement
              </Link>
            </div>
          </div>
        ) : null}

        {uiPrefs.workspaceMode === "live_brokerage" ? (
          <div
            data-testid="hybrid-brokerage-banner"
            role="status"
            className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-950 dark:bg-sky-950/50 dark:text-sky-100 md:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Briefcase className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-300" />
              <span className="truncate">
                <strong>Live Brokerage Workspace</strong> — Direct DMA A-Book cash margin enabled alongside your Prop Desk.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateUiPrefs({ workspaceMode: "prop_challenges" })}
              className="h-6 border-sky-600/35 bg-background/80 px-2 text-[11px] font-medium whitespace-nowrap"
            >
              Switch to Prop Desk
            </Button>
          </div>
        ) : null}

        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur sm:gap-3 sm:px-4 md:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 md:hidden"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side={effectiveDir === "rtl" ? "right" : "left"}
                className="w-72 bg-sidebar p-0"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>Trader Portal Navigation</SheetTitle>
                </SheetHeader>
                <SidebarContent
                  collapsed={false}
                  pathname={pathname}
                  onNavigate={() => setMobileOpen(false)}
                />
              </SheetContent>
            </Sheet>

            <nav
              aria-label="Breadcrumb"
              className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground 2xl:flex"
            >
              <span className="truncate whitespace-nowrap">{breadcrumb.section}</span>
              <span aria-hidden="true" className="text-border">
                /
              </span>
              <span className="whitespace-nowrap font-medium text-foreground">
                {breadcrumb.page}
              </span>
            </nav>

            <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-border 2xl:block" />

            <Select value={activeAccount.id} onValueChange={setActiveAccountId}>
              <SelectTrigger
                className="h-8 min-w-[132px] max-w-[180px] gap-1.5 border-border/70 bg-card/80 px-2.5 text-xs shadow-none sm:w-auto sm:min-w-[205px] sm:max-w-[250px] sm:gap-2"
                aria-label="Active trading account"
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span className="truncate font-medium text-foreground">
                    {accountMeta.primary}
                  </span>
                  <span aria-hidden="true" className="hidden text-muted-foreground/60 sm:inline">
                    ·
                  </span>
                  <span className="hidden shrink-0 font-mono text-[11px] text-muted-foreground sm:inline">
                    {accountMeta.secondary}
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent align="start">
                {store.accounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id} className="text-xs">
                    <span className="font-medium">{acc.label}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {acc.id} · {phaseLabel(acc.phase)} ({formatDisplayCurrency(acc.equity, uiPrefs.currency)})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Persistent Live Equity & Daily DD Headroom Strip */}
            <div
              data-testid="header-live-equity-dd"
              className="hidden items-center gap-2.5 rounded-md border border-border/70 bg-card/70 px-2.5 py-1 text-[11px] lg:flex"
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-muted-foreground">Equity</span>
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {formatDisplayCurrency(activeAccount.equity, uiPrefs.currency)}
                </span>
              </div>
              <span aria-hidden="true" className="h-3 w-px bg-border" />
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-muted-foreground">Daily DD Left</span>
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    activeHeadroom.dailyUsedPct >= 80
                      ? "text-destructive"
                      : activeHeadroom.dailyUsedPct >= 50
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  {formatDisplayCurrency(activeHeadroom.dailyBufferUsd, uiPrefs.currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-8 w-36 justify-between gap-2 border-border/70 bg-card/60 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-card hover:text-foreground md:inline-flex xl:w-44"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search command palette"
            >
              <span className="flex items-center gap-2 whitespace-nowrap">
                <Search className="h-3.5 w-3.5" />
                <span>Search…</span>
              </span>
              <kbd className="font-mono text-[10px] text-muted-foreground/80">⌘K</kbd>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden h-8 w-8 text-muted-foreground hover:text-foreground sm:inline-flex md:hidden"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search"
            >
              <Search className="h-4 w-4" />
            </Button>

            {/* Topbar Language & Display Currency Switcher (EN/AR/ES/FR + USD/EUR/GBP/AED) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="trader-locale-currency-trigger"
                  data-readonly-allow="true"
                  className="h-8 gap-1 border-border/70 bg-card/60 px-2 text-xs font-medium text-muted-foreground shadow-none hover:bg-card hover:text-foreground whitespace-nowrap sm:gap-1.5"
                  aria-label="Language and currency switcher"
                  title="Language, RTL & Display Currency"
                >
                  <Globe className="h-3.5 w-3.5 text-primary" />
                  <span className="font-mono text-[11px] uppercase">
                    {uiPrefs.locale}
                    <span className="hidden sm:inline">/{uiPrefs.currency}</span>
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-xs font-semibold">
                  Language &amp; Direction
                </DropdownMenuLabel>
                {SUPPORTED_LOCALES.map((loc) => (
                  <DropdownMenuItem
                    key={loc.code}
                    data-testid={`locale-option-${loc.code}`}
                    onClick={() => {
                      updateUiPrefs({ locale: loc.code as UiLocale });
                      toast({
                        title: `Language: ${loc.label}`,
                        description:
                          loc.dir === "rtl"
                            ? "RTL logical layout mirroring enabled."
                            : "LTR layout direction active.",
                      });
                    }}
                    className="justify-between text-xs"
                  >
                    <span>
                      {loc.nativeLabel}{" "}
                      <span className="text-muted-foreground">({loc.code.toUpperCase()})</span>
                    </span>
                    {uiPrefs.locale === loc.code ? (
                      <Check className="h-3.5 w-3.5 text-primary" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-semibold">
                  Display Currency
                </DropdownMenuLabel>
                {SUPPORTED_CURRENCIES.map((cur) => (
                  <DropdownMenuItem
                    key={cur.code}
                    data-testid={`currency-option-${cur.code}`}
                    onClick={() => {
                      updateUiPrefs({ currency: cur.code as UiCurrency });
                      toast({
                        title: `Display currency: ${cur.code}`,
                        description: `Balances converted at 1 USD = ${cur.rateFromUsd} ${cur.code}.`,
                      });
                    }}
                    className="justify-between text-xs"
                  >
                    <span>
                      {cur.symbol} {cur.code} ·{" "}
                      <span className="text-muted-foreground">{cur.label}</span>
                    </span>
                    {uiPrefs.currency === cur.code ? (
                      <Check className="h-3.5 w-3.5 text-primary" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-readonly-allow="true"
                  className="hidden h-8 gap-1.5 border-border/70 bg-card/60 px-2 text-xs font-medium text-muted-foreground shadow-none hover:bg-card hover:text-foreground sm:inline-flex"
                  aria-label="Demo persona and reset menu"
                  title="Demo Personas & Reset"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-primary" />
                  <span className="hidden lg:inline">Demo</span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[80vh] w-80 overflow-y-auto">
                <DropdownMenuLabel className="text-xs font-semibold">
                  Switch Demo Persona
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => handleApplyPersona("phase1")}>
                  <Target className="me-2 h-3.5 w-3.5 text-amber-600" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Phase-1 Trader</span>
                    <span className="text-[11px] text-muted-foreground">
                      ACC-77105 · Evaluation · KYC Pending
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("funded")}>
                  <ShieldCheck className="me-2 h-3.5 w-3.5 text-emerald-600" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Funded Trader</span>
                    <span className="text-[11px] text-muted-foreground">
                      ACC-90210 · $200K Live · KYC Verified
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("breached")}>
                  <AlertTriangle className="me-2 h-3.5 w-3.5 text-destructive" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Breached Trader</span>
                    <span className="text-[11px] text-muted-foreground">
                      ACC-61020 · Incident Review &amp; Reset
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("affiliate")}>
                  <Users className="me-2 h-3.5 w-3.5 text-primary" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Affiliate Partner</span>
                    <span className="text-[11px] text-muted-foreground">
                      ACC-90210 · Claimable Commissions
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-primary" />
                    Firm Market Archetypes
                  </span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    {effectiveArchetypes.length} live
                  </span>
                </DropdownMenuLabel>
                {FIRM_ARCHETYPE_PRESETS.map((preset) => {
                  const isCurrent =
                    preset.primaryArchetype === archetypeConfig.primaryArchetype &&
                    preset.enabledArchetypes.length === effectiveArchetypes.length &&
                    preset.enabledArchetypes.every((a) => effectiveArchetypes.includes(a));
                  return (
                    <DropdownMenuItem
                      key={preset.id}
                      onClick={() => handleApplyArchetypePreset(preset)}
                      className="items-start justify-between gap-2 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-foreground">
                            {preset.label}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {preset.summary}
                        </p>
                      </div>
                      {isCurrent ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      ) : null}
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="flex items-center justify-between text-xs font-semibold">
                  <span>Scenario Launcher</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    {DEMO_SCENARIOS.length} presets
                  </span>
                </DropdownMenuLabel>
                {DEMO_SCENARIOS.map((spec) => {
                  const isExternal = spec.surface !== "trader";
                  return (
                    <DropdownMenuItem
                      key={spec.id}
                      onClick={() => handleLaunchScenario(spec)}
                      className="items-start gap-2 py-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-foreground">
                            {spec.label}
                          </span>
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium",
                              SURFACE_BADGE_STYLES[spec.surface],
                            )}
                          >
                            {spec.surfaceLabel}
                            {isExternal ? <ExternalLink className="h-2.5 w-2.5" /> : null}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                          {spec.description}
                        </p>
                      </div>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  data-testid="demo-toggle-payout-lock"
                  onClick={() => {
                    if (payoutLock) {
                      releaseAccountPayoutLock(activeAccount.id);
                      toast({
                        title: `Released Payout Lock on ${activeAccount.id}`,
                        description: "Order execution restored on Web Terminal.",
                      });
                    } else {
                      setAccountPayoutLock({
                        accountId: activeAccount.id,
                        payoutId: `PO-${activeAccount.id.replace(/\D/g, "") || "90210"}`,
                        requestedAmountUsd: Math.max(
                          500,
                          Math.round(Math.max(0, activeAccount.equity - activeAccount.startingBalance) * 0.8),
                        ),
                        reason: "Finance payout audit in progress — new entries temporarily locked.",
                        lockedBy: "Prop Finance Desk",
                      });
                      toast({
                        title: `Locked ${activeAccount.id} for Payout Audit`,
                        description: "New orders blocked across Web Terminal & Event Contracts.",
                      });
                    }
                  }}
                >
                  {payoutLock ? (
                    <Unlock className="me-2 h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Lock className="me-2 h-3.5 w-3.5 text-amber-600" />
                  )}
                  {payoutLock
                    ? `Release Payout Lock (${activeAccount.id})`
                    : `Simulate Payout Lock (${activeAccount.id})`}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleResetDemo}
                  className="text-destructive focus:text-destructive"
                >
                  <RotateCcw className="me-2 h-3.5 w-3.5" />
                  Reset demo data
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden h-8 w-8 text-muted-foreground hover:text-primary sm:inline-flex"
              onClick={() => setCopilotOpen(true)}
              title="Ask AI Task Assistant (⌘J)"
              aria-label="Ask AI Task Assistant"
            >
              <Sparkles className="h-4 w-4" />
            </Button>

            <Sheet open={inboxOpen} onOpenChange={setInboxOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-readonly-allow="true"
                  className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
                  aria-label="Open notifications inbox"
                  title="Notifications Inbox"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 ? (
                    <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none tabular-nums text-primary-foreground">
                      {unreadCount}
                    </span>
                  ) : null}
                </Button>
              </SheetTrigger>
              <SheetContent
                side={effectiveDir === "rtl" ? "left" : "right"}
                className="flex w-full flex-col p-0 sm:max-w-md"
              >
                <SheetHeader className="border-b border-border/70 px-5 py-4">
                  <div className="flex items-center justify-between gap-2 pe-6">
                    <SheetTitle className="flex items-center gap-2 text-base">
                      <Bell className="h-4 w-4 text-primary" />
                      <span>Notifications</span>
                      {unreadCount > 0 ? (
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          · {unreadCount} unread
                        </span>
                      ) : null}
                    </SheetTitle>
                    {unreadCount > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-primary"
                        onClick={() => {
                          markAllNotificationsRead();
                          toast({ title: "All notifications marked as read" });
                        }}
                      >
                        <CheckCheck className="me-1 h-3.5 w-3.5" />
                        Mark all read
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-2" role="tablist" aria-label="Notification categories">
                    {INBOX_TABS.map((tab) => {
                      const tabUnread = store.notifications.filter(
                        (n) => !n.read && matchesInboxTab(n, tab.id),
                      ).length;
                      const active = inboxTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-readonly-allow="true"
                          onClick={() => setInboxTab(tab.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                            active
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted/60 text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <span>{tab.label}</span>
                          {tabUnread > 0 ? (
                            <span
                              className={cn(
                                "rounded-full px-1 font-mono text-[10px]",
                                active
                                  ? "bg-primary-foreground/20 text-primary-foreground"
                                  : "bg-primary/15 text-primary",
                              )}
                            >
                              {tabUnread}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </SheetHeader>

                <div className="flex-1 divide-y divide-border/60 overflow-y-auto">
                  {filteredInbox.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                      <Bell className="h-7 w-7 text-muted-foreground/40" />
                      <p className="text-sm font-medium text-foreground">All caught up</p>
                      <p className="text-xs text-muted-foreground">
                        No notifications in this category right now.
                      </p>
                    </div>
                  ) : (
                    filteredInbox.map((n) => (
                      <div
                        key={n.id}
                        className={cn(
                          "flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-muted/35",
                          !n.read && "bg-primary/[0.04]",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                            n.read ? "bg-muted-foreground/25" : "bg-primary",
                          )}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              data-readonly-allow="true"
                              onClick={() => {
                                if (!n.read) markNotificationRead(n.id, true);
                                setInboxOpen(false);
                                if (n.href) router.push(n.href);
                              }}
                              className="text-start text-xs font-semibold text-foreground hover:text-primary"
                            >
                              {n.title}
                            </button>
                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                              {n.at}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] font-medium capitalize text-muted-foreground">
                              {n.category}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => markNotificationRead(n.id, !n.read)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                              >
                                <Check className="h-3 w-3" />
                                {n.read ? "Mark unread" : "Mark read"}
                              </button>
                              {n.href ? (
                                <button
                                  type="button"
                                  data-readonly-allow="true"
                                  onClick={() => {
                                    if (!n.read) markNotificationRead(n.id, true);
                                    setInboxOpen(false);
                                    router.push(n.href!);
                                  }}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
                                >
                                  Open
                                  <ArrowUpRight className="h-3 w-3" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-border/70 bg-muted/20 px-5 py-3">
                  <Link
                    href="/notification-preferences"
                    onClick={() => setInboxOpen(false)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Alert Preferences
                  </Link>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/notification-center" onClick={() => setInboxOpen(false)}>
                      View Full Notification Center
                      <ArrowUpRight className="ms-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>

            <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-border sm:block" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-8 gap-1.5 rounded-full px-1 hover:bg-muted/70 sm:px-1.5"
                  aria-label="User menu"
                >
                  <Avatar className="h-7 w-7 border border-border/80">
                    {store.profile.avatarUrl ? (
                      <AvatarImage
                        src={store.profile.avatarUrl}
                        alt={store.profile.fullName}
                        className="object-cover"
                      />
                    ) : null}
                    <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                      {deriveInitials(store.profile.fullName)}
                    </AvatarFallback>
                  </Avatar>
                  <ChevronDown className="hidden h-3 w-3 opacity-60 sm:inline" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="font-normal">
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">
                      {store.profile.fullName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {store.profile.email}
                    </p>
                    <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
                      <span className="font-mono">{store.profile.traderId}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={cn(
                          "font-medium",
                          store.kyc.status === "verified"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-400",
                        )}
                      >
                        {store.kyc.status === "verified" ? "KYC Verified" : "KYC Pending"}
                      </span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/marketplace")}>
                  <ShoppingBag className="me-2 h-3.5 w-3.5" />
                  Buy New Challenge
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => toggleTraderDarkMode()}>
                  {store.profile.darkMode ? (
                    <Sun className="me-2 h-3.5 w-3.5" />
                  ) : (
                    <Moon className="me-2 h-3.5 w-3.5" />
                  )}
                  {store.profile.darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/profile")}>
                  <User className="me-2 h-3.5 w-3.5" />
                  My Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/account-settings")}>
                  <Settings className="me-2 h-3.5 w-3.5" />
                  Account Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/profile-security")}>
                  <ShieldCheck className="me-2 h-3.5 w-3.5" />
                  Security &amp; 2FA
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/notification-preferences")}>
                  <Bell className="me-2 h-3.5 w-3.5" />
                  Alert Preferences
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/verification")}>
                  <UserCheck className="me-2 h-3.5 w-3.5" />
                  KYC Verification
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => router.push("/login")}
                >
                  <LogOut className="me-2 h-3.5 w-3.5" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main
          id="main-content"
          onClickCapture={handleReadOnlyClickCapture}
          onSubmitCapture={handleReadOnlySubmitCapture}
          className={
            pathname === "/web-terminal" || pathname === "/order-ticket"
              ? "min-w-0 flex-1 px-2 py-2 md:px-3 md:py-2.5"
              : "min-w-0 flex-1 px-4 py-5 md:px-6 md:py-6"
          }
        >
          <div
            className={
              pathname === "/web-terminal" || pathname === "/order-ticket"
                ? "w-full min-w-0"
                : "mx-auto w-full min-w-0 max-w-7xl"
            }
          >
            {!isRouteEnabled && requiredRouteArchetype ? (
              <div className="mx-auto my-8 max-w-xl rounded-xl border border-border bg-card p-6 text-center shadow-sm">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Lock className="h-5 w-5" />
                </div>
                <h1 className="mt-4 text-lg font-semibold text-foreground">
                  {isRoutePausedByFirm
                    ? `${ARCHETYPE_SHORT_LABELS[requiredRouteArchetype]} is currently paused`
                    : `${ARCHETYPE_LABELS[requiredRouteArchetype]} is not enabled on this firm`}
                </h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {isRoutePausedByFirm
                    ? `${store.profile.tenantName} has temporarily paused ${ARCHETYPE_LABELS[requiredRouteArchetype]} tools in the Trader Portal. Check back once your firm admin re-publishes this market pack.`
                    : `This workspace belongs to ${ARCHETYPE_LABELS[requiredRouteArchetype]}, which is not part of ${store.profile.tenantName}'s active prop-firm market programs.`}
                </p>
                <div className="mt-5 space-y-2 rounded-lg border border-border/70 bg-muted/25 p-3.5 text-start">
                  <p className="text-xs font-semibold text-foreground">
                    Available market workspaces on {store.profile.tenantName}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {effectiveArchetypes.map((arch) => {
                      const primaryRoute = ARCHETYPE_FEATURE_CATALOG[arch].traderRoutes[0];
                      return (
                        <Button key={arch} variant="outline" size="sm" asChild>
                          <Link href={primaryRoute.href}>
                            {ARCHETYPE_SHORT_LABELS[arch]}: {primaryRoute.label}
                            <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-5 flex justify-center">
                  <Button size="sm" asChild>
                    <Link href="/dashboard">
                      <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
                      Back to Dashboard
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              children
            )}
          </div>
        </main>

        {pathname === "/web-terminal" || pathname === "/order-ticket" ? null : (
          <footer className="border-t border-border/70 bg-muted/30 px-4 py-3 text-xs text-muted-foreground md:px-6">
            <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 sm:flex-row">
              <span>
                {store.profile.tenantName} · Trader Portal · Logged in as{" "}
                <strong className="font-medium text-foreground">{store.profile.fullName}</strong> (
                {store.profile.traderId})
              </span>
              <div className="flex items-center gap-4">
                <Link href="/rules" className="hover:text-foreground">
                  Trading Rules
                </Link>
                <Link href="/terms" className="hover:text-foreground">
                  Terms & Disclosures
                </Link>
                <Link href="/support" className="hover:text-foreground">
                  Support Desk
                </Link>
              </div>
            </div>
          </footer>
        )}
      </div>

      {/* Fixed Mobile 4-Tab Bottom Navigation Bar */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-4 border-t border-border/80 bg-background/95 backdrop-blur md:hidden"
      >
        {[
          { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
          { href: "/web-terminal", label: "Terminal", icon: CandlestickChart },
          { href: "/prediction-markets", label: "Events", icon: Zap },
          { href: "/payout-request", label: "Payouts", icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active =
            pathname === tab.href ||
            (tab.href === "/dashboard" && pathname === "/") ||
            (tab.href !== "/dashboard" && pathname.startsWith(`${tab.href}/`));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <TraderCommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />

      {copilotOpen ? (
        <TraderAiCopilotDrawer open={copilotOpen} onOpenChange={setCopilotOpen} />
      ) : null}
    </div>
  );
}
