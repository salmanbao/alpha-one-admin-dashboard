"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  Calendar,
  CalendarClock,
  CandlestickChart,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Gauge,
  HelpCircle,
  History,
  Info,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Rocket,
  RotateCcw,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  User,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  DEMO_SCENARIOS,
  buildDemoScenarioUrl,
  clearHandoffSession,
  consumeDemoScenarioFromUrl,
  getActiveIncidentBannersFor,
  getGlobalIncidentsVersion,
  getPlatformGovernanceVersion,
  getPropAdminBaseUrl,
  hydrateIncomingHandoff,
  readPlatformGovernance,
  subscribeGlobalIncidents,
  subscribePlatformGovernance,
  type CrossAppHandoffSession,
  type DemoScenarioSpec,
  type DemoSurfaceId,
  type GlobalBannerSeverity,
} from "@pfaas/platform-core";
import { deriveInitials } from "@pfaas/platform-core/profile-helpers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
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

const TraderAiCopilotDrawer = dynamic(
  () =>
    import("@/components/shell/trader-ai-copilot-drawer").then(
      (mod) => mod.TraderAiCopilotDrawer,
    ),
  { ssr: false },
);

interface NavGroup {
  label: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview & Accounts",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/ai-copilot", label: "AI Task Assistant", icon: Sparkles },
      { href: "/my-accounts", label: "My Accounts", icon: Layers },
      { href: "/objectives", label: "Objectives", icon: Target },
      { href: "/scaling-tracker", label: "Scaling Plan", icon: TrendingUp },
      { href: "/account-merge", label: "Merge & Add-Ons", icon: Layers },
      { href: "/live-graduation", label: "Live Capital Desk", icon: Rocket },
      { href: "/rules", label: "Trading Rules", icon: Scale },
      { href: "/state-adaptive", label: "Lifecycle Hub", icon: Rocket },
    ],
  },
  {
    label: "Trading & Analytics",
    items: [
      { href: "/web-terminal", label: "Web Terminal", icon: CandlestickChart },
      { href: "/futures-hub", label: "Futures Prop Hub", icon: Activity },
      { href: "/trading-positions", label: "Open Positions", icon: Activity },
      { href: "/trade-history", label: "Trade History", icon: History },
      { href: "/performance-analytics", label: "Performance", icon: BarChart3 },
      { href: "/trading-patterns", label: "Trading Patterns", icon: Sparkles },
      { href: "/risk-dashboard", label: "Risk Monitor", icon: Gauge },
      { href: "/risk-calculator", label: "Risk Calculator", icon: Calculator },
      { href: "/simulator", label: "Challenge Simulator", icon: SlidersHorizontal },
      { href: "/trading-journal", label: "Trading Journal", icon: BookOpen },
      { href: "/trading-plan-builder", label: "Trading Plan", icon: ListChecks },
      { href: "/trading-calendar", label: "P&L Calendar", icon: Calendar },
      { href: "/economic-calendar", label: "Economic Calendar", icon: CalendarClock },
    ],
  },
  {
    label: "Marketplace",
    items: [
      { href: "/marketplace", label: "Buy Challenge", icon: ShoppingBag },
      { href: "/challenge-comparison", label: "Compare Plans", icon: Sparkles },
      { href: "/my-challenges", label: "My Challenges", icon: Award },
      { href: "/purchase-history", label: "Purchase History", icon: CreditCard },
    ],
  },
  {
    label: "Payouts & Finance",
    items: [
      { href: "/funded-agreement", label: "Contract & Tax Gate", icon: FileText },
      { href: "/payout-request", label: "Request Payout", icon: Wallet },
      { href: "/payout-eligibility", label: "Payout Eligibility", icon: ShieldCheck },
      { href: "/payout-history", label: "Payout History", icon: Landmark },
      { href: "/withdrawal-methods", label: "Withdrawal Methods", icon: CreditCard },
      { href: "/certificates", label: "Certificates", icon: Award },
      { href: "/account-statement", label: "Statements", icon: FileSpreadsheet },
      { href: "/documents", label: "Documents & Tax", icon: FileText },
    ],
  },
  {
    label: "Community",
    items: [
      { href: "/competitions", label: "Competitions", icon: Trophy },
      { href: "/battle-arena", label: "Battle Arena", icon: Swords },
      { href: "/leaderboard", label: "Leaderboard", icon: BarChart3 },
      { href: "/referrals", label: "Referrals", icon: Users },
      { href: "/partner-portal", label: "Partner Portal (IB)", icon: ExternalLink },
      { href: "/announcements", label: "Announcements", icon: Megaphone },
    ],
  },
  {
    label: "Identity & Security",
    items: [
      { href: "/profile", label: "My Profile", icon: User },
      { href: "/verification", label: "KYC Verification", icon: UserCheck },
      { href: "/trading-credentials", label: "Platform Credentials", icon: KeyRound },
      { href: "/profile-security", label: "Profile & Security", icon: ShieldCheck },
      { href: "/notification-center", label: "Notifications", icon: Bell },
      { href: "/notification-preferences", label: "Alert Preferences", icon: SlidersHorizontal },
      { href: "/account-settings", label: "Account Settings", icon: Settings },
    ],
  },
  {
    label: "Support",
    items: [
      { href: "/support", label: "Support Tickets", icon: LifeBuoy },
      { href: "/outage-claim", label: "Outage & Exec Claims", icon: ShieldAlert },
      { href: "/migration-claim", label: "Migration Claim", icon: History },
      { href: "/help-center", label: "Help Center", icon: HelpCircle },
      { href: "/risk-consultation", label: "Risk Desk", icon: Gauge },
    ],
  },
];

function SidebarContent({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary font-serif text-sm font-bold text-primary-foreground">
          A
        </div>
        {!collapsed ? (
          <div className="min-w-0">
            <div className="truncate font-serif text-sm font-semibold text-foreground">
              Apex Markets
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              Trader Workspace
            </div>
          </div>
        ) : null}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Trader navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-tight text-muted-foreground">
                {group.label}
              </div>
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href === "/dashboard" && pathname === "/") ||
                (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-2",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );
}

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

const SECONDARY_CMD_ROUTES: Array<{ title: string; subtitle: string; href: string }> = [
  { title: "Market Watch & Spreads", subtitle: "Trading & Analytics", href: "/market-watch" },
  { title: "Promo Wallet & Coupons", subtitle: "Marketplace & Rewards", href: "/promos" },
  { title: "Rewards & Loyalty Catalog", subtitle: "Marketplace & Rewards", href: "/rewards" },
  { title: "Learning Center", subtitle: "Education & Rules", href: "/learning-center" },
  { title: "Funded Trader Agreement & W-8BEN/W-9", subtitle: "Pre-Funding Gate", href: "/funded-agreement" },
  { title: "Futures Prop Hub (CME & Activation)", subtitle: "Futures Trading", href: "/futures-hub" },
  { title: "Account Merge & Post-Checkout Add-Ons", subtitle: "Capital Scaling", href: "/account-merge" },
  { title: "Live Capital Graduation Onboarding", subtitle: "A-Book Live Desk", href: "/live-graduation" },
  { title: "Standalone Affiliate / IB Partner Portal", subtitle: "External Partner Shell", href: "/partner-portal" },
  { title: "Outage & Execution Claim", subtitle: "Risk & Appeals", href: "/outage-claim" },
  { title: "Migration Account Claim", subtitle: "Onboarding", href: "/migration-claim" },
  { title: "2FA Recovery Codes", subtitle: "Identity & Security", href: "/recovery-codes" },
  { title: "API Tokens (Read-Only)", subtitle: "Identity & Security", href: "/api-tokens" },
  { title: "Active Sessions", subtitle: "Identity & Security", href: "/sessions" },
  { title: "Two-Factor Setup (2FA)", subtitle: "Identity & Security", href: "/2fa-setup" },
  { title: "Public Track Record (Alex Rivera)", subtitle: "Verified Profile", href: "/trader-record/alex-rivera" },
];

export function TraderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const { toast } = useToast();
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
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
    document.documentElement.dir = store.profile.rtlEnabled ? "rtl" : "ltr";
  }, [store.profile.darkMode, store.profile.rtlEnabled]);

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

  const searchResults = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const pages = NAV_GROUPS.flatMap((g) =>
      g.items.map((i) => ({
        kind: "Page" as const,
        title: i.label,
        subtitle: g.label,
        href: i.href,
      })),
    );
    const secondary = SECONDARY_CMD_ROUTES.map((r) => ({
      kind: "Tool" as const,
      title: r.title,
      subtitle: r.subtitle,
      href: r.href,
    }));
    const symbols = store.quotes.map((sym) => ({
      kind: "Instrument" as const,
      title: `Trade ${sym.symbol}`,
      subtitle: `Bid ${sym.bid} · Ask ${sym.ask} · ${sym.session}`,
      href: `/web-terminal?symbol=${sym.symbol}`,
    }));
    const accounts = store.accounts.map((a) => ({
      kind: "Account" as const,
      title: `${a.id} · ${a.label}`,
      subtitle: `${phaseLabel(a.phase)} · ${formatUsd(a.equity)}`,
      accountId: a.id,
      href: `/account-detail?id=${a.id}`,
    }));
    const combined = [...pages, ...secondary, ...symbols, ...accounts];
    if (!q) return combined.slice(0, 14);
    return combined
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.kind}`.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [cmdQuery, store.accounts, store.quotes]);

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

  const handleResetDemo = () => {
    resetTraderDemoStore();
    setDismissedInfoBannerIds([]);
    toast({
      title: "Demo data reset",
      description: "Portal state, onboarding journey, verification draft, and lifecycle log restored.",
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
          "hidden shrink-0 border-r border-sidebar-border bg-sidebar transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen md:flex-col",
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
            {!collapsed ? <span className="ml-1.5">Collapse Sidebar</span> : null}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {governance && (governance.platformHalt || governance.maintenanceMode) ? (
          <div
            role="alert"
            className="z-40 flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/50 bg-rose-600/15 px-3 py-2 text-xs text-rose-950 backdrop-blur dark:bg-rose-950/75 dark:text-rose-100 md:px-6"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
              <span className="font-semibold">
                {governance.platformHalt
                  ? "TRADING HALTED BY PLATFORM OPERATIONS"
                  : "SCHEDULED PLATFORM MAINTENANCE ACTIVE"}
              </span>
              <span className="text-rose-900/85 dark:text-rose-200/85">
                — {governance.haltReason ?? "New order execution is temporarily paused until Platform Operations lifts the hold."}
              </span>
            </div>
            <Badge variant="destructive" className="font-mono text-[10px] uppercase">
              {governance.platformHalt ? "HALTED" : "MAINTENANCE"}
            </Badge>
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
                  <span className={cn("font-mono text-[10px]", styles.meta)}>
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
                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                            styles.badge,
                          )}
                        >
                          {formatIncidentCategoryLabel(banner.category)}
                        </span>
                        {banner.incidentId ? (
                          <span className={cn("font-mono text-[10px]", styles.meta)}>
                            {banner.incidentId}
                          </span>
                        ) : null}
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
                <X className="mr-1 h-3 w-3" />
                Exit View-As
              </Button>
            </div>
          </div>
        ) : null}

        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur sm:gap-4 sm:px-4 md:px-6 lg:gap-6">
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
              <SheetContent side="left" className="w-72 bg-sidebar p-0">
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
              className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground lg:flex"
            >
              <span className="truncate whitespace-nowrap">{breadcrumb.section}</span>
              <span aria-hidden="true" className="text-border">
                /
              </span>
              <span className="whitespace-nowrap font-medium text-foreground">
                {breadcrumb.page}
              </span>
            </nav>

            <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-border lg:block" />

            <Select value={activeAccount.id} onValueChange={setActiveAccountId}>
              <SelectTrigger
                className="h-8 w-full min-w-0 max-w-[170px] gap-1.5 border-border/70 bg-card/80 px-2.5 text-xs shadow-none sm:w-auto sm:min-w-[215px] sm:max-w-[270px] sm:gap-2"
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
                      · {acc.id} · {phaseLabel(acc.phase)} ({formatUsd(acc.equity)})
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-8 w-44 justify-between gap-2 border-border/70 bg-card/60 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-card hover:text-foreground md:inline-flex xl:w-52"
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
              className="h-8 w-8 text-muted-foreground hover:text-foreground md:hidden"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search"
            >
              <Search className="h-4 w-4" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-readonly-allow="true"
                  className="h-8 gap-1.5 border-border/70 bg-card/60 px-2 text-xs font-medium text-muted-foreground shadow-none hover:bg-card hover:text-foreground"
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
                  <Target className="mr-2 h-3.5 w-3.5 text-amber-600" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Phase-1 Trader</span>
                    <span className="text-[10px] text-muted-foreground">
                      ACC-77105 · Evaluation · KYC Pending
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("funded")}>
                  <ShieldCheck className="mr-2 h-3.5 w-3.5 text-emerald-600" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Funded Trader</span>
                    <span className="text-[10px] text-muted-foreground">
                      ACC-90210 · $200K Live · KYC Verified
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("breached")}>
                  <AlertTriangle className="mr-2 h-3.5 w-3.5 text-destructive" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Breached Trader</span>
                    <span className="text-[10px] text-muted-foreground">
                      ACC-61020 · Forensics &amp; Reset Flow
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleApplyPersona("affiliate")}>
                  <Users className="mr-2 h-3.5 w-3.5 text-primary" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Affiliate Partner</span>
                    <span className="text-[10px] text-muted-foreground">
                      ACC-90210 · Claimable Commissions
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="flex items-center justify-between text-xs font-semibold">
                  <span>3-Surface Scenario Launcher</span>
                  <span className="font-mono text-[10px] font-normal text-muted-foreground">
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
                              "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold",
                              SURFACE_BADGE_STYLES[spec.surface],
                            )}
                          >
                            {spec.surfaceLabel}
                            {isExternal ? <ExternalLink className="h-2.5 w-2.5" /> : null}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[10px] leading-snug text-muted-foreground">
                          {spec.description}
                        </p>
                      </div>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleResetDemo}
                  className="text-destructive focus:text-destructive"
                >
                  <RotateCcw className="mr-2 h-3.5 w-3.5" />
                  Reset Mock Data (1-Click)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-primary"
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
                    <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none text-primary-foreground">
                      {unreadCount}
                    </span>
                  ) : null}
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-md">
                <SheetHeader className="border-b border-border/70 px-5 py-4">
                  <div className="flex items-center justify-between gap-2 pr-6">
                    <SheetTitle className="flex items-center gap-2 text-base">
                      <Bell className="h-4 w-4 text-primary" />
                      Notifications
                      {unreadCount > 0 ? (
                        <Badge variant="secondary" className="font-mono text-[11px]">
                          {unreadCount} unread
                        </Badge>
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
                        <CheckCheck className="mr-1 h-3.5 w-3.5" />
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
                              className="text-left text-xs font-semibold text-foreground hover:text-primary"
                            >
                              {n.title}
                            </button>
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              {n.at}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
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
                      <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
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
                  <ShoppingBag className="mr-2 h-3.5 w-3.5" />
                  Buy New Challenge
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => toggleTraderDarkMode()}>
                  {store.profile.darkMode ? (
                    <Sun className="mr-2 h-3.5 w-3.5" />
                  ) : (
                    <Moon className="mr-2 h-3.5 w-3.5" />
                  )}
                  {store.profile.darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/profile")}>
                  <User className="mr-2 h-3.5 w-3.5" />
                  My Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/account-settings")}>
                  <Settings className="mr-2 h-3.5 w-3.5" />
                  Account Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/profile-security")}>
                  <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                  Security &amp; 2FA
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/notification-preferences")}>
                  <Bell className="mr-2 h-3.5 w-3.5" />
                  Alert Preferences
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/verification")}>
                  <UserCheck className="mr-2 h-3.5 w-3.5" />
                  KYC Verification
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => router.push("/login")}
                >
                  <LogOut className="mr-2 h-3.5 w-3.5" />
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
            {children}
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

      <Dialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">Quick Jump & Workspace Search</DialogTitle>
            <DialogDescription>
              Jump directly to any portal tool, switch active accounts, or open an instrument ticket.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              autoFocus
              placeholder="Search pages, accounts, or symbols (e.g. XAUUSD, payout, simulator)..."
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
            />
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {searchResults.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No matching pages, accounts, or instruments.
                </p>
              ) : (
                searchResults.map((item) => (
                  <button
                    key={`${item.kind}-${item.title}`}
                    type="button"
                    onClick={() => {
                      if ("accountId" in item && item.accountId) {
                        setActiveAccountId(item.accountId);
                      }
                      setCmdOpen(false);
                      setCmdQuery("");
                      router.push(item.href);
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-transparent px-3 py-2 text-left text-xs transition hover:border-border hover:bg-muted/60"
                  >
                    <div>
                      <div className="font-medium text-foreground">{item.title}</div>
                      <div className="text-[11px] text-muted-foreground">{item.subtitle}</div>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">{item.kind}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {copilotOpen ? (
        <TraderAiCopilotDrawer open={copilotOpen} onOpenChange={setCopilotOpen} />
      ) : null}
    </div>
  );
}
