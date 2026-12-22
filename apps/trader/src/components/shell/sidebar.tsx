"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Calculator,
  Calendar,
  CalendarClock,
  CandlestickChart,
  ChevronDown,
  Clock,
  Coins,
  CreditCard,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Gauge,
  HelpCircle,
  History,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Megaphone,
  Percent,
  Rocket,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  User,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  ARCHETYPE_SHORT_LABELS,
  getEffectiveTraderArchetypes,
  type PropFirmArchetype,
} from "@pfaas/platform-core";
import { cn } from "@/lib/utils";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { useTerminalGovernance } from "@/lib/use-terminal-governance";
import { useTraderBattlesSuite } from "@/lib/battle-arena-hook";
import { useUiPreferences } from "@/lib/use-ui-preferences";
import {
  DEFAULT_EXPANDED_NAV_GROUPS,
  filterTraderNavGroups,
  resolveActiveNavGroupLabel,
} from "./header-helpers";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string[];
  archetype?: PropFirmArchetype;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const CORE_TRADER_HREFS = new Set<string>([
  "/dashboard",
  "/web-terminal",
  "/prediction-markets",
  "/my-accounts",
  "/objectives",
  "/performance-analytics",
  "/payout-request",
  "/marketplace",
  "/battles",
  "/arena",
]);

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview & Accounts",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, keywords: ["home", "overview"] },
      { href: "/ai-copilot", label: "AI Task Assistant", icon: Sparkles, keywords: ["ai-copilot", "copilot", "assistant"] },
      { href: "/my-accounts", label: "My Accounts", icon: Layers, keywords: ["accounts", "funded", "eval"] },
      { href: "/objectives", label: "Objectives", icon: Target, keywords: ["targets", "milestones"] },
      { href: "/scaling-tracker", label: "Scaling Plan", icon: TrendingUp, keywords: ["scaling", "capital"] },
      { href: "/account-merge", label: "Merge & Add-Ons", icon: Layers, keywords: ["merge", "addons", "consolidate", "swap-free"] },
      { href: "/live-graduation", label: "Live Capital Desk", icon: Rocket, keywords: ["graduation", "a-book", "live", "sim-to-live"] },
      { href: "/rules", label: "Trading Rules", icon: Scale, keywords: ["rules", "drawdown", "consistency"] },
      { href: "/state-adaptive", label: "Lifecycle Hub", icon: Rocket, keywords: ["lifecycle", "journey"] },
    ],
  },
  {
    label: "Trading & Analytics",
    items: [
      { href: "/web-terminal", label: "Web Terminal", icon: CandlestickChart, keywords: ["trade", "copier", "chart", "order"] },
      { href: "/prediction-markets", label: "Prediction Markets", icon: Zap, keywords: ["event", "contracts", "binary", "yes", "no", "kalshi", "polymarket"] },
      { href: "/futures-hub", label: "Futures Prop Hub", icon: Activity, keywords: ["futures", "cme", "rithmic", "tradovate", "eod", "activation"], archetype: "futures" },
      { href: "/exchange-data-onboarding", label: "CME Data Onboarding", icon: Database, keywords: ["cme", "rithmic", "tradovate", "non-pro", "market data"], archetype: "futures" },
      { href: "/futures-flatten-log", label: "Futures Flatten & EOD", icon: Clock, keywords: ["flatten", "16:59", "eod", "intraday trailing"], archetype: "futures" },
      { href: "/equities-margin", label: "Equities Buying-Power", icon: Scale, keywords: ["reg-t", "equities", "das", "ibkr", "buying power"], archetype: "equities_options" },
      { href: "/short-locates", label: "Short Locates (HTB)", icon: Layers, keywords: ["htb", "etb", "short", "borrow", "locate"], archetype: "equities_options" },
      { href: "/options-greeks", label: "Options Greeks & 0DTE", icon: Activity, keywords: ["opra", "delta", "gamma", "theta", "0dte"], archetype: "equities_options" },
      { href: "/corporate-actions", label: "Corporate Actions", icon: CalendarClock, keywords: ["splits", "dividends", "ex-date"], archetype: "equities_options" },
      { href: "/crypto-risk", label: "24/7 Crypto Risk", icon: ShieldAlert, keywords: ["crypto", "utc", "mark price", "perps"], archetype: "crypto" },
      { href: "/crypto-funding", label: "Funding-Rate Ledger", icon: Percent, keywords: ["funding", "bybit", "binance", "hyperliquid"], archetype: "crypto" },
      { href: "/trading-positions", label: "Open Positions", icon: Activity, keywords: ["positions", "exposure"] },
      { href: "/trade-history", label: "Trade History", icon: History, keywords: ["closed", "fills", "ledger"] },
      { href: "/performance-analytics", label: "Performance", icon: BarChart3, keywords: ["metrics", "sharpe", "winrate"] },
      { href: "/trading-patterns", label: "Trading Patterns", icon: Sparkles, keywords: ["patterns", "behavior"] },
      { href: "/risk-dashboard", label: "Risk Monitor", icon: Gauge, keywords: ["risk", "headroom", "daily loss"] },
      { href: "/risk-calculator", label: "Risk Calculator", icon: Calculator, keywords: ["lot size", "position size", "pip"] },
      { href: "/simulator", label: "Challenge Simulator", icon: SlidersHorizontal, keywords: ["monte carlo", "simulator"] },
      { href: "/trading-journal", label: "Trading Journal", icon: BookOpen, keywords: ["journal", "notes"] },
      { href: "/trading-plan-builder", label: "Trading Plan", icon: ListChecks, keywords: ["playbook", "checklist"] },
      { href: "/trading-calendar", label: "P&L Calendar", icon: Calendar, keywords: ["calendar", "pnl"] },
      { href: "/economic-calendar", label: "Economic Calendar", icon: CalendarClock, keywords: ["news", "fomc", "cpi", "nfp"] },
    ],
  },
  {
    label: "Marketplace",
    items: [
      { href: "/marketplace", label: "Buy Challenge", icon: ShoppingBag, keywords: ["checkout", "store", "plans"] },
      { href: "/challenge-comparison", label: "Compare Plans", icon: Sparkles, keywords: ["compare", "pricing"] },
      { href: "/my-challenges", label: "My Challenges", icon: Award, keywords: ["evaluations", "challenges", "active challenges"] },
      { href: "/purchase-history", label: "Purchase History", icon: CreditCard, keywords: ["invoices", "orders", "receipts"] },
    ],
  },
  {
    label: "Payouts & Finance",
    items: [
      { href: "/funded-agreement", label: "Contract & Tax Gate", icon: FileText, keywords: ["funded-agreement", "e-sign", "w-8ben", "w-9", "tax", "contract"] },
      { href: "/payout-request", label: "Request Payout", icon: Wallet, keywords: ["withdraw", "profit split", "payout"] },
      { href: "/payout-eligibility", label: "Payout Eligibility", icon: ShieldCheck, keywords: ["eligibility", "window"] },
      { href: "/payout-history", label: "Payout History", icon: Landmark, keywords: ["payouts", "settlements"] },
      { href: "/withdrawal-methods", label: "Withdrawal Methods", icon: CreditCard, keywords: ["rise", "crypto", "bank", "wire"] },
      { href: "/crypto-wallets", label: "Crypto Wallet Whitelist", icon: Coins, keywords: ["kyt", "trc20", "erc20", "sol", "arb", "cooldown"], archetype: "crypto" },
      { href: "/certificates", label: "Certificates", icon: Award, keywords: ["passed", "funded certificate"] },
      { href: "/account-statement", label: "Statements", icon: FileSpreadsheet, keywords: ["statement", "export"] },
      { href: "/documents", label: "Documents & Tax", icon: FileText, keywords: ["vault", "tax forms", "agreements"] },
    ],
  },
  {
    label: "Community",
    items: [
      { href: "/battles", label: "Bynix Battles", icon: Trophy, keywords: ["battles", "tournaments", "rookie cup", "sprints", "championship"] },
      { href: "/arena", label: "Trading Arena", icon: Swords, keywords: ["arena", "1v1", "pvp", "squad", "2v2", "4v4", "elo"] },
      { href: "/competitions", label: "Competitions", icon: Trophy, keywords: ["tournaments", "contests"] },
      { href: "/battle-arena", label: "Battle Arena Hub", icon: Swords, keywords: ["battle", "1v1", "pvp", "arena"] },
      { href: "/leaderboard", label: "Leaderboard", icon: BarChart3, keywords: ["rankings", "top traders"] },
      { href: "/referrals", label: "Referrals", icon: Users, keywords: ["affiliate", "refer"] },
      { href: "/partner-portal", label: "Partner Portal (IB)", icon: ExternalLink, keywords: ["partner", "ib", "utm", "postback", "vanity coupon"] },
      { href: "/announcements", label: "Announcements", icon: Megaphone, keywords: ["updates", "news"] },
    ],
  },
  {
    label: "Identity & Security",
    items: [
      { href: "/profile", label: "My Profile", icon: User, keywords: ["account", "identity"] },
      { href: "/verification", label: "KYC Verification", icon: UserCheck, keywords: ["kyc", "sumsub", "id"] },
      { href: "/trading-credentials", label: "Platform Credentials", icon: KeyRound, keywords: ["mt5", "ctrader", "login", "password"] },
      { href: "/profile-security", label: "Profile & Security", icon: ShieldCheck, keywords: ["security", "2fa", "mfa"] },
      { href: "/notification-center", label: "Notifications", icon: Bell, keywords: ["inbox", "alerts"] },
      { href: "/notification-preferences", label: "Alert Preferences", icon: SlidersHorizontal, keywords: ["email", "push"] },
      { href: "/account-settings", label: "Account Settings", icon: Settings, keywords: ["preferences", "theme", "rtl"] },
    ],
  },
  {
    label: "Support",
    items: [
      { href: "/support", label: "Support Tickets", icon: LifeBuoy, keywords: ["help", "ticket"] },
      { href: "/outage-claim", label: "Outage & Exec Claims", icon: ShieldAlert, keywords: ["appeal", "slippage", "outage"] },
      { href: "/migration-claim", label: "Migration Claim", icon: History, keywords: ["migrate", "broker switch"] },
      { href: "/help-center", label: "Help Center", icon: HelpCircle, keywords: ["faq", "docs"] },
      { href: "/risk-consultation", label: "Risk Desk", icon: Gauge, keywords: ["coaching", "consultation"] },
    ],
  },
];

export const SECONDARY_CMD_ROUTES: Array<{
  title: string;
  subtitle: string;
  href: string;
  keywords?: string[];
}> = [
  { title: "Market Watch & Spreads", subtitle: "Trading & Analytics", href: "/market-watch", keywords: ["quotes", "spreads"] },
  { title: "Promo Wallet & Coupons", subtitle: "Marketplace & Rewards", href: "/promos", keywords: ["discount", "coupon"] },
  { title: "Rewards & Loyalty Catalog", subtitle: "Marketplace & Rewards", href: "/rewards", keywords: ["points", "loyalty"] },
  { title: "Learning Center", subtitle: "Education & Rules", href: "/learning-center", keywords: ["academy", "courses"] },
  { title: "2FA Recovery Codes", subtitle: "Identity & Security", href: "/recovery-codes", keywords: ["backup codes", "mfa"] },
  { title: "API Tokens (Read-Only)", subtitle: "Identity & Security", href: "/api-tokens", keywords: ["api", "keys"] },
  { title: "Active Sessions", subtitle: "Identity & Security", href: "/sessions", keywords: ["devices", "logout"] },
  { title: "Two-Factor Setup (2FA)", subtitle: "Identity & Security", href: "/2fa-setup", keywords: ["totp", "authenticator"] },
  { title: "Public Track Record (Alex Rivera)", subtitle: "Verified Profile", href: "/trader-record/alex-rivera", keywords: ["public", "verified", "share"] },
];

export function SidebarContent({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
}) {
  const [filterQuery, setFilterQuery] = useState("");
  const [sidebarMode, setSidebarMode] = useState<"core" | "all">("core");
  const [toggledGroups, setToggledGroups] = useState<Record<string, boolean>>({});
  const { config: archetypeConfig } = useTenantArchetype();
  const { policy: terminalPolicy } = useTerminalGovernance();
  const { policy: battlesPolicy } = useTraderBattlesSuite();
  const { prefs: uiPrefs, update: updateUiPrefs, translateCopy } = useUiPreferences();

  const effectiveArchetypes = useMemo(
    () => getEffectiveTraderArchetypes(archetypeConfig),
    [archetypeConfig],
  );

  const entitledGroups = useMemo<NavGroup[]>(() => {
    const allowed = new Set<PropFirmArchetype>(effectiveArchetypes);
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.href === "/web-terminal" && !terminalPolicy.terminalEnabled) {
          return false;
        }
        if (
          (item.href === "/battles" || item.href === "/battle-arena") &&
          !battlesPolicy.moduleEnabled
        ) {
          return false;
        }
        if (
          item.href === "/arena" &&
          (!battlesPolicy.moduleEnabled ||
            (!battlesPolicy.subModules.pvp_arena_duels &&
              !battlesPolicy.subModules.squad_battles))
        ) {
          return false;
        }
        return !item.archetype || allowed.has(item.archetype);
      }),
    })).filter((group) => group.items.length > 0);
  }, [effectiveArchetypes, terminalPolicy.terminalEnabled, battlesPolicy]);

  const totalEntitledCount = useMemo(
    () => entitledGroups.reduce((sum, g) => sum + g.items.length, 0),
    [entitledGroups],
  );

  const isFiltering = filterQuery.trim().length > 0;

  const scopedGroups = useMemo<NavGroup[]>(() => {
    if (sidebarMode === "all" || isFiltering) return entitledGroups;
    return entitledGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            CORE_TRADER_HREFS.has(item.href) ||
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`)),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [entitledGroups, isFiltering, pathname, sidebarMode]);

  const activeGroupLabel = useMemo(
    () => resolveActiveNavGroupLabel(pathname, scopedGroups),
    [pathname, scopedGroups],
  );

  const visibleGroups = useMemo(
    () => filterTraderNavGroups(scopedGroups, filterQuery),
    [scopedGroups, filterQuery],
  );

  const isGroupOpen = (label: string) => {
    if (collapsed || isFiltering || sidebarMode === "core") return true;
    if (label in toggledGroups) return toggledGroups[label];
    return DEFAULT_EXPANDED_NAV_GROUPS.includes(label) || activeGroupLabel === label;
  };

  const toggleGroup = (label: string) => {
    setToggledGroups((prev) => ({
      ...prev,
      [label]: !isGroupOpen(label),
    }));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary font-serif text-sm font-bold text-primary-foreground">
          A
        </div>
        {!collapsed ? (
          <div className="min-w-0">
            <div className="truncate font-serif text-sm font-semibold text-foreground">
              Apex Markets
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {uiPrefs.workspaceMode === "live_brokerage" ? "Live Brokerage Desk" : "Prop Trader Workspace"}
            </div>
          </div>
        ) : null}
      </div>

      {!collapsed ? (
        <div className="shrink-0 space-y-2 border-b border-sidebar-border/70 px-3 py-2.5">
          {/* Hybrid Prop vs Live Brokerage Workspace Switcher */}
          <div
            data-testid="trader-workspace-mode-toggle"
            className="grid grid-cols-2 rounded-md border border-sidebar-border bg-muted/40 p-0.5 text-[11px]"
            role="group"
            aria-label="Workspace mode"
          >
            <button
              type="button"
              onClick={() => updateUiPrefs({ workspaceMode: "prop_challenges" })}
              className={cn(
                "flex items-center justify-center gap-1 rounded py-1 font-medium whitespace-nowrap transition-colors",
                uiPrefs.workspaceMode === "prop_challenges"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Target className="h-3 w-3 shrink-0" />
              <span>Prop Desk</span>
            </button>
            <button
              type="button"
              onClick={() => updateUiPrefs({ workspaceMode: "live_brokerage" })}
              className={cn(
                "flex items-center justify-center gap-1 rounded py-1 font-medium whitespace-nowrap transition-colors",
                uiPrefs.workspaceMode === "live_brokerage"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Briefcase className="h-3 w-3 shrink-0" />
              <span>Brokerage</span>
            </button>
          </div>

          {/* Context-Adaptive Core (8) vs All Tools Switcher */}
          <div
            data-testid="trader-sidebar-mode-toggle"
            className="grid grid-cols-2 rounded-md border border-sidebar-border bg-muted/30 p-0.5 text-[11px]"
            role="group"
            aria-label="Navigation density"
          >
            <button
              type="button"
              onClick={() => setSidebarMode("core")}
              className={cn(
                "rounded py-1 font-medium whitespace-nowrap transition-colors",
                sidebarMode === "core"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Core (8)
            </button>
            <button
              type="button"
              onClick={() => setSidebarMode("all")}
              className={cn(
                "rounded py-1 font-medium whitespace-nowrap transition-colors tabular-nums",
                sidebarMode === "all"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({totalEntitledCount})
            </button>
          </div>

          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter menu…"
              aria-label="Filter navigation menu"
              className="h-8 w-full rounded-md border border-sidebar-border bg-background/80 ps-8 pe-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            {isFiltering ? (
              <button
                type="button"
                onClick={() => setFilterQuery("")}
                aria-label="Clear menu filter"
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
          <p className="truncate px-0.5 text-[11px] text-muted-foreground">
            Markets:{" "}
            <span className="font-medium text-foreground/85">
              {effectiveArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(" · ")}
            </span>
          </p>
        </div>
      ) : null}

      <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3" aria-label="Trader navigation">
        {visibleGroups.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">
            <p>No menu items match &ldquo;{filterQuery.trim()}&rdquo;.</p>
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              className="mt-2 font-medium text-primary hover:underline"
            >
              Clear filter
            </button>
          </div>
        ) : (
          visibleGroups.map((group) => {
            const open = isGroupOpen(group.label);
            return (
              <div key={group.label} className="space-y-0.5">
                {!collapsed ? (
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleGroup(group.label)}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-[11px] font-semibold tracking-tight text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <span className="truncate">{translateCopy(group.label)}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150",
                        !open && "-rotate-90",
                      )}
                    />
                  </button>
                ) : null}

                {open ? (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const translatedLabel = translateCopy(item.label);
                      const active =
                        pathname === item.href ||
                        (item.href === "/dashboard" && pathname === "/") ||
                        (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          title={collapsed ? translatedLabel : undefined}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors",
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                            collapsed && "justify-center px-2",
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {!collapsed ? <span className="truncate">{translatedLabel}</span> : null}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </nav>
    </div>
  );
}

