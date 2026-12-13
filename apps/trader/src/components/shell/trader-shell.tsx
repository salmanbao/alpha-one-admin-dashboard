"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  Calendar,
  CalendarClock,
  CandlestickChart,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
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
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Plus,
  Rocket,
  Scale,
  Search,
  Settings,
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
} from "lucide-react";
import { deriveInitials, evaluateNewsBlackout } from "@pfaas/platform-core";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  ECONOMIC_CALENDAR_EVENTS,
  getActiveAccount,
  setActiveAccountId,
  toggleTraderDarkMode,
  useTraderStore,
} from "@/lib/trader-store";
import { formatUsd, phaseLabel } from "@/components/trader/shared";
import { setTraderCopilotOpen } from "@/lib/ai-copilot-hook";
import { TraderAiCopilotDrawer } from "@/components/shell/trader-ai-copilot-drawer";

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
      { href: "/rules", label: "Trading Rules", icon: Scale },
      { href: "/state-adaptive", label: "Lifecycle Hub", icon: Rocket },
    ],
  },
  {
    label: "Trading & Analytics",
    items: [
      { href: "/web-terminal", label: "Web Terminal", icon: CandlestickChart },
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

export function TraderShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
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
    const combined = [...pages, ...symbols, ...accounts];
    if (!q) return combined.slice(0, 12);
    return combined
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.kind}`.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [cmdQuery, store.accounts, store.quotes]);

  if (pathname === "/login") {
    return <div className="min-h-screen bg-background">{children}</div>;
  }

  const unreadCount = store.notifications.filter((n) => !n.read).length;
  const newsStatus = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);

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
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0 md:hidden"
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

            <Select value={activeAccount.id} onValueChange={setActiveAccountId}>
              <SelectTrigger
                className="h-9 w-52 max-w-[340px] truncate bg-card text-xs sm:w-80"
                aria-label="Active trading account"
              >
                <span className="truncate font-medium">
                  {activeAccount.id} · {activeAccount.label} ({formatUsd(activeAccount.equity)})
                </span>
              </SelectTrigger>
              <SelectContent>
                {store.accounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id}>
                    {acc.id} · {acc.label} ({formatUsd(acc.equity)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
              <span className="whitespace-nowrap font-medium text-foreground">
                {phaseLabel(activeAccount.phase)}
              </span>
              {newsStatus.restrictedActive && newsStatus.activeEvent ? (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    href="/economic-calendar"
                    className="whitespace-nowrap font-medium text-amber-700 hover:underline dark:text-amber-300"
                  >
                    News window: {newsStatus.activeEvent.currency} in {newsStatus.activeEvent.minutesUntil}m
                  </Link>
                </>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-9 gap-1.5 border-primary/30 bg-primary/5 px-2.5 text-xs font-medium text-foreground hover:bg-primary/10 md:inline-flex"
              onClick={() => setTraderCopilotOpen(true)}
              aria-label="Ask AI Task Assistant"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="whitespace-nowrap">Ask AI</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                ⌘J
              </kbd>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 md:hidden"
              onClick={() => setTraderCopilotOpen(true)}
              aria-label="Ask AI Task Assistant"
            >
              <Sparkles className="h-4 w-4 text-primary" />
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="hidden h-9 gap-2 px-3 text-xs text-muted-foreground md:inline-flex"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search command palette"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">Quick Jump</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 md:hidden"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search"
            >
              <Search className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => toggleTraderDarkMode()}
              aria-label="Toggle color theme"
            >
              {store.profile.darkMode ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>

            <Button variant="ghost" size="icon" className="relative h-9 w-9" asChild>
              <Link href="/notification-center" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>
            </Button>

            <Button size="sm" asChild className="hidden whitespace-nowrap sm:inline-flex">
              <Link href="/marketplace">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Buy Challenge
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-9 gap-2 px-1.5"
                  aria-label="User menu"
                >
                  <Avatar className="h-7 w-7 border border-border">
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
                  <span className="hidden max-w-[120px] truncate text-xs font-medium lg:inline">
                    {store.profile.fullName}
                  </span>
                  <ChevronDown className="hidden h-3 w-3 opacity-60 sm:inline" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">
                      {store.profile.fullName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {store.profile.email}
                    </p>
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {store.profile.traderId}
                      </Badge>
                      <Badge
                        variant={
                          store.kyc.status === "verified" ? "default" : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {store.kyc.status === "verified" ? "KYC Verified" : "KYC Pending"}
                      </Badge>
                    </div>
                  </div>
                </DropdownMenuLabel>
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

        <main id="main-content" className="min-w-0 flex-1 px-4 py-5 md:px-6 md:py-6">
          <div className="mx-auto w-full min-w-0 max-w-7xl">{children}</div>
        </main>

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

      <TraderAiCopilotDrawer />
    </div>
  );
}
