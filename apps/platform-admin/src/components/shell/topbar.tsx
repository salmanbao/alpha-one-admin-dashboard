"use client";

/**
 * PFaaS Platform — Platform Admin Topbar
 *
 * Streamlined 3-zone header:
 * Left: Mobile nav + compact breadcrumb + acting tenant context switcher.
 * Right: Quiet search trigger + AI copilot icon + compact approvals badge icon +
 * notifications bell + user menu (housing command palette, theme switch,
 * help resources, and demo operator switcher).
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import {
  DEMO_SCENARIOS,
  UI_CURRENCY_ORDER,
  UI_CURRENCY_SPECS,
  UI_LOCALE_ORDER,
  UI_LOCALE_SPECS,
  buildDemoScenarioUrl,
  consumeDemoScenarioFromUrl,
  getLocaleDirection,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeUiPreferences,
  updateUiPreferences,
  type DemoScenarioSpec,
} from "@pfaas/platform-core";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Boxes,
  Check,
  CheckCheck,
  ChevronDown,
  Circle,
  Command as CommandIcon,
  Compass,
  Copy,
  Globe,
  Info,
  Keyboard,
  LifeBuoy,
  MessageSquare,
  Moon,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  UserCog,
} from "lucide-react";
import { setPlatformCopilotOpen } from "@/lib/platform/ai-copilot-hook";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { resetPlatformMockData } from "@/lib/platform/demo-reset";
import { can, hasPermission } from "@/lib/platform/permission-engine";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { viewRegistry } from "@/lib/platform/view-router";
import {
  describeRoleForSwitcher,
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
  shouldRedirectOnRoleSwitch,
} from "@/lib/platform/role-workspace";
import { pendingApprovals, useApprovalRequests } from "@/components/platform/approval-flow";
import { users } from "@/lib/platform/mock-data";
import { openRoleGuideSheet } from "./role-guide-sheet";
import { openPageGuideSheet } from "./page-guide-sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { MobileNav, useBreadcrumbTrail } from "./breadcrumbs";
import { WhatsNewDialogHost } from "./whats-new";
import {
  compactBreadcrumbTrail,
  formatApprovalAriaLabel,
  formatRoleLabel,
  formatTenantTriggerLabel,
} from "./topbar-helpers";

type NotificationCategory = "all" | "risk" | "payouts" | "kyc" | "system";

function classifyNotificationCategory(moduleName?: string): Exclude<NotificationCategory, "all"> {
  if (moduleName === "risk") return "risk";
  if (moduleName === "payouts") return "payouts";
  if (moduleName === "kyc") return "kyc";
  return "system";
}

export function Topbar() {
  const {
    tenant,
    setTenant,
    availableTenants,
    runtime,
    themeMode,
    setThemeMode,
    notifications,
    markAllRead,
    markRead,
    toggleNotificationRead,
    setCommandOpen,
    setSearchOpen,
    navigate,
    router,
    user,
  } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const nextRouter = useNextRouter();
  const approvals = useApprovalRequests();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifCategory, setNotifCategory] = useState<NotificationCategory>("all");
  const [notifUnreadOnly, setNotifUnreadOnly] = useState(false);

  const uiPrefsVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const uiPrefs = useMemo(() => {
    void uiPrefsVersion;
    return readUiPreferences();
  }, [uiPrefsVersion]);
  const uiDir = getLocaleDirection(uiPrefs.locale);

  const unread = notifications.filter((n) => !n.read).length;
  const unreadByCategory = {
    all: unread,
    risk: notifications.filter((n) => !n.read && classifyNotificationCategory(n.module) === "risk").length,
    payouts: notifications.filter((n) => !n.read && classifyNotificationCategory(n.module) === "payouts").length,
    kyc: notifications.filter((n) => !n.read && classifyNotificationCategory(n.module) === "kyc").length,
    system: notifications.filter((n) => !n.read && classifyNotificationCategory(n.module) === "system").length,
  };
  const categoryNotifications =
    notifCategory === "all"
      ? notifications
      : notifications.filter((n) => classifyNotificationCategory(n.module) === notifCategory);
  const filteredNotifications = notifUnreadOnly
    ? categoryNotifications.filter((n) => !n.read)
    : categoryNotifications;

  const superAdminPersonas = users.filter((u) => u.application === "super-admin");
  const pendingApprovalCount = pendingApprovals(approvals).length;
  const canReadApprovals = can("platform.approvals.read", user);
  const currentRoleProfile = getRoleWorkspaceProfile(user);

  const handleRoleSwitch = (targetUser: (typeof superAdminPersonas)[number]) => {
    const nextProfile = getRoleWorkspaceProfile(targetUser);
    const currentView = runtime.application === "super-admin" ? router.view : "super-overview";
    const routeDef = moduleRegistry
      .getAll()
      .flatMap((m) => m.routes ?? [])
      .find((r) => r.viewId === currentView);
    const canKeepView = !routeDef?.permission || hasPermission(targetUser, routeDef.permission);
    const willRedirect = shouldRedirectOnRoleSwitch(canKeepView, currentView);

    switchUser(targetUser);
    if (willRedirect) {
      navigate("super-overview");
    }
    toast({
      title: `Switched to ${targetUser.name} (${nextProfile.title})`,
      description: willRedirect
        ? `${nextProfile.accessLevel} — returned to ${nextProfile.headline} for this role.`
        : `${nextProfile.accessLevel} · ${nextProfile.badgeLabel}`,
    });
  };

  // Apply incoming ?demoScenario=... deep-link from another surface on mount
  useEffect(() => {
    const incoming = consumeDemoScenarioFromUrl();
    if (!incoming || incoming.surface !== "platform-admin") return;
    if (incoming.path === "/apply") {
      if (typeof window !== "undefined" && window.location.pathname !== "/apply") {
        nextRouter.push("/apply");
      }
      return;
    }
    const matchedPersona = users.find((u) => u.id === incoming.personaHint);
    if (matchedPersona) {
      switchUser(matchedPersona);
    }
    if (incoming.viewHint) {
      navigate(incoming.viewHint);
    }
    toast({
      title: `Scenario active: ${incoming.label}`,
      description: incoming.description,
    });
  }, [navigate, nextRouter, switchUser]);

  const launchDemoScenario = (scenario: DemoScenarioSpec) => {
    if (scenario.surface === "platform-admin") {
      if (scenario.path === "/apply") {
        nextRouter.push("/apply");
        return;
      }
      const matchedPersona = users.find((u) => u.id === scenario.personaHint);
      if (matchedPersona) {
        switchUser(matchedPersona);
      }
      navigate(scenario.viewHint ?? "super-overview");
      toast({
        title: `Switched to ${scenario.label}`,
        description: scenario.description,
      });
      return;
    }
    const url = buildDemoScenarioUrl(scenario.id);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }
    toast({
      title: `Scenario link copied — ${scenario.label}`,
      description: `${scenario.surfaceLabel} (${scenario.shortLabel}) link copied to clipboard.`,
    });
  };

  const scenarioGroups: Array<{
    surface: DemoScenarioSpec["surface"];
    heading: string;
    items: DemoScenarioSpec[];
  }> = [
    {
      surface: "platform-admin",
      heading: "Super-Admin",
      items: DEMO_SCENARIOS.filter((s) => s.surface === "platform-admin"),
    },
    {
      surface: "prop-admin",
      heading: "Prop Operator",
      items: DEMO_SCENARIOS.filter((s) => s.surface === "prop-admin"),
    },
    {
      surface: "trader",
      heading: "Trader Portal",
      items: DEMO_SCENARIOS.filter((s) => s.surface === "trader"),
    },
  ];
  const trail = useBreadcrumbTrail();
  const crumb = compactBreadcrumbTrail(trail, "Platform Overview");
  const tenantLabel = formatTenantTriggerLabel(tenant);
  const roleLabel = formatRoleLabel(user.roles[0]);
  const supportEnabled = moduleRegistry
    .getEnabledModules(runtime)
    .some((m) => m.manifest.id === "support");

  const openKeyboardShortcuts = () => {
    if (typeof window === "undefined") return;
    const open = (window as unknown as { __openShortcutsHelp?: () => void }).__openShortcutsHelp;
    if (open) {
      open();
    } else {
      toast({
        title: "Keyboard shortcuts",
        description: "Press ? anywhere to open the shortcuts reference.",
      });
    }
  };

  const openWhatsNew = () => {
    if (typeof window === "undefined") return;
    const open = (window as unknown as { __openWhatsNew?: () => void }).__openWhatsNew;
    if (open) open();
  };

  const openSupport = () => {
    if (!supportEnabled) {
      toast({
        title: "Support module not enabled",
        description:
          "This tenant doesn't have the Support module enabled. Contact your platform administrator.",
        variant: "destructive",
      });
      return;
    }
    navigate("knowledge-base");
  };

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur sm:gap-4 sm:px-4 md:px-6 lg:gap-6">
        {/* Left zone: Mobile nav + desktop breadcrumb + acting tenant context */}
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-3">
          <MobileNav />

          <nav
            aria-label="Breadcrumb"
            className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground lg:flex"
          >
            {crumb.parent ? (
              crumb.parent.href ? (
                <button
                  type="button"
                  onClick={() => navigate(crumb.parent!.href!)}
                  className="truncate whitespace-nowrap transition-colors hover:text-foreground"
                >
                  {crumb.parent.label}
                </button>
              ) : (
                <span className="truncate whitespace-nowrap">{crumb.parent.label}</span>
              )
            ) : (
              <button
                type="button"
                onClick={() => navigate("super-overview")}
                className="truncate whitespace-nowrap transition-colors hover:text-foreground"
              >
                Platform
              </button>
            )}
            <span aria-hidden="true" className="text-border">
              /
            </span>
            <span className="truncate whitespace-nowrap font-medium text-foreground">
              {crumb.current}
            </span>
          </nav>

          <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-border lg:block" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-auto min-w-0 max-w-[126px] shrink justify-between gap-1.5 border-border/70 bg-card/80 px-2.5 text-xs font-medium shadow-none hover:bg-card sm:max-w-[215px] sm:gap-2"
                aria-label={`Acting in tenant ${tenant.id === "platform" ? "Platform (Super Admin)" : tenant.name} — switch tenant`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[9px] font-bold text-white"
                    style={{ background: tenant.branding.primaryColor }}
                    aria-hidden="true"
                  >
                    {tenant.id === "platform" ? "◆" : tenant.branding.initials}
                  </span>
                  <span className="truncate text-foreground">{tenantLabel}</span>
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuLabel className="space-y-0.5">
                <span className="block text-xs font-medium text-foreground">
                  Operational scope
                </span>
                <span className="block text-[11px] font-normal text-muted-foreground">
                  Choose platform-wide view or inspect a single firm context.
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {availableTenants.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onClick={() => {
                    setTenant(t);
                    const match =
                      t.id === "platform"
                        ? users.find((u) => u.application === "super-admin")
                        : users.find(
                            (u) => u.tenantId === t.id && u.application === user.application,
                          );
                    if (match) switchUser(match);
                    navigate("super-overview");
                  }}
                  className="gap-2"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ background: t.branding.primaryColor }}
                  />
                  <span className="flex-1 truncate">
                    {t.id === "platform" ? "Platform (Super Admin)" : t.name}
                  </span>
                  {t.id === tenant.id ? <Check className="h-3.5 w-3.5" /> : null}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <div className="px-2 py-1 text-[11px] text-muted-foreground">
                {tenant.plan.toUpperCase()} plan · {tenant.currency} · {tenant.timezone}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Right zone: Quiet search + AI copilot + approvals queue + notifications + user menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchOpen(true)}
            className="hidden h-8 w-44 justify-between gap-2 border-border/70 bg-card/60 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-card hover:text-foreground md:inline-flex xl:w-52"
            aria-label="Search platform"
          >
            <span className="flex items-center gap-2 whitespace-nowrap">
              <Search className="h-3.5 w-3.5" />
              <span>Search…</span>
            </span>
            <kbd className="font-mono text-[10px] text-muted-foreground/80">/</kbd>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setSearchOpen(true)}
            className="h-8 w-8 text-muted-foreground hover:text-foreground md:hidden"
            aria-label="Search platform"
          >
            <Search className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-readonly-allow
            onClick={() => openPageGuideSheet()}
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            aria-label="Open Page User Guide"
            title="Page User Guide (current view)"
          >
            <BookOpen className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setPlatformCopilotOpen(true)}
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            aria-label="Ask AI Task Copilot"
            title="Ask AI Task Copilot (⌘J)"
          >
            <Sparkles className="h-4 w-4" />
          </Button>

          {canReadApprovals ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => navigate("approval-center")}
              className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
              aria-label={formatApprovalAriaLabel(pendingApprovalCount)}
              title={formatApprovalAriaLabel(pendingApprovalCount)}
            >
              <ShieldAlert className="h-4 w-4" />
              {pendingApprovalCount > 0 ? (
                <span className="absolute end-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-semibold leading-none text-slate-950">
                  {pendingApprovalCount}
                </span>
              ) : null}
            </Button>
          ) : null}

          {/* Unified Role & Persona Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-readonly-allow
                className="h-8 gap-1.5 border-border/70 bg-card/80 px-2.5 text-xs font-medium shadow-none hover:bg-card whitespace-nowrap shrink-0"
                aria-label={`Active role: ${currentRoleProfile.title} — switch role or open guide`}
                title="Switch Role Perspective or Open Role Guide"
              >
                <UserCog className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="hidden max-w-[130px] truncate sm:inline">
                  {currentRoleProfile.shortTitle}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-h-[82vh] w-80 overflow-y-auto"
              data-readonly-allow
            >
              <DropdownMenuLabel className="flex items-center justify-between text-xs">
                <span>Role &amp; Operator Perspective</span>
                <span className="text-[11px] font-normal text-muted-foreground">
                  {currentRoleProfile.badgeLabel}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={openRoleGuideSheet}
                className="gap-2 text-xs font-medium text-primary focus:text-primary"
              >
                <Compass className="h-3.5 w-3.5" />
                Open Role &amp; Access Guide
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => navigate("user-guide")}
                className="gap-2 text-xs font-medium"
              >
                <BookOpen className="h-3.5 w-3.5 text-primary" />
                Open Full 147-View User Guide
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {superAdminPersonas.map((u) => {
                const isCurrent = u.id === user.id;
                const pRoleId = resolvePlatformRoleId(u);
                const pProfile = getRoleWorkspaceProfile(u);
                const scopeHint = describeRoleForSwitcher(pRoleId);
                return (
                  <DropdownMenuItem
                    key={u.id}
                    onClick={() => handleRoleSwitch(u)}
                    className="flex items-start gap-2.5 py-2"
                  >
                    <Avatar className="mt-0.5 h-6 w-6 shrink-0">
                      {u.avatarUrl ? (
                        <AvatarImage src={u.avatarUrl} alt={u.name} className="object-cover" />
                      ) : null}
                      <AvatarFallback className="text-[10px]">{u.initials}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium">{u.name}</span>
                        <span className="text-[11px] text-muted-foreground">· {pProfile.shortTitle}</span>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">{scopeHint}</p>
                    </div>
                    {isCurrent ? <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-primary" /> : null}
                  </DropdownMenuItem>
                );
              })}

              <DropdownMenuSeparator />
              <DropdownMenuLabel className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-primary" />
                  3-Surface Scenario Launcher
                </span>
                <Badge variant="outline" className="text-[10px] font-normal">
                  {DEMO_SCENARIOS.length} presets
                </Badge>
              </DropdownMenuLabel>
              {scenarioGroups.map((group) => (
                <div key={group.surface} className="py-0.5">
                  <p className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                    {group.heading}
                  </p>
                  {group.items.map((scenario) => {
                    const isExternal = scenario.surface !== "platform-admin";
                    return (
                      <DropdownMenuItem
                        key={scenario.id}
                        onClick={() => launchDemoScenario(scenario)}
                        className="flex items-start justify-between gap-2 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium">{scenario.label}</p>
                          <p className="truncate text-[10px] text-muted-foreground">
                            {scenario.description}
                          </p>
                        </div>
                        {isExternal ? (
                          <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <Badge variant="secondary" className="mt-0.5 h-4 shrink-0 px-1 text-[9px]">
                            In-App
                          </Badge>
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </div>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 text-rose-600 focus:text-rose-600"
                onClick={() => {
                  toast({
                    title: "Resetting workspace…",
                    description: "Clearing local changes and restoring default workspace state.",
                  });
                  resetPlatformMockData();
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Workspace State
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Language (EN/AR/ES/FR + RTL) & Reporting Currency Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-readonly-allow
                data-testid="platform-locale-currency-trigger"
                className="h-8 gap-1.5 border-border/70 bg-card/60 px-2 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-none hover:bg-card hover:text-foreground"
                aria-label="Language and reporting currency"
              >
                <Globe className="h-3.5 w-3.5" />
                <span className="font-mono text-[11px]">
                  {UI_LOCALE_SPECS[uiPrefs.locale].shortTag} · {uiPrefs.currency}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" data-readonly-allow>
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Language &amp; Layout Direction
              </DropdownMenuLabel>
              {UI_LOCALE_ORDER.map((code) => {
                const spec = UI_LOCALE_SPECS[code];
                const selected = uiPrefs.locale === code;
                return (
                  <DropdownMenuItem
                    key={code}
                    onClick={() => {
                      updateUiPreferences({ locale: code });
                      toast({
                        title: `Platform language: ${spec.label}`,
                        description:
                          spec.dir === "rtl"
                            ? "RTL layout mirroring enabled across all consoles."
                            : "Standard LTR console layout active.",
                      });
                    }}
                    className="justify-between text-xs"
                  >
                    <span>
                      {spec.nativeLabel}{" "}
                      <span className="text-muted-foreground">({spec.shortTag})</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {spec.dir === "rtl" ? (
                        <span className="rounded bg-primary/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-primary">
                          RTL
                        </span>
                      ) : null}
                      {selected ? <Check className="h-3.5 w-3.5 text-primary" /> : null}
                    </span>
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Reporting Currency
              </DropdownMenuLabel>
              {UI_CURRENCY_ORDER.map((code) => {
                const spec = UI_CURRENCY_SPECS[code];
                const selected = uiPrefs.currency === code;
                return (
                  <DropdownMenuItem
                    key={code}
                    onClick={() => {
                      updateUiPreferences({ currency: code });
                      toast({
                        title: `Reporting currency: ${spec.code}`,
                        description: `Fleet metrics formatted in ${spec.label}.`,
                      });
                    }}
                    className="justify-between text-xs"
                  >
                    <span>
                      {spec.code} · <span className="text-muted-foreground">{spec.label}</span>
                    </span>
                    {selected ? <Check className="h-3.5 w-3.5 text-primary" /> : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          <Sheet open={notifOpen} onOpenChange={setNotifOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-readonly-allow
                className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
                aria-label={unread > 0 ? `Notifications (${unread} unread)` : "Notifications"}
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 ? (
                  <span className="absolute end-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none text-primary-foreground">
                    {unread}
                  </span>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent
              side={uiDir === "rtl" ? "left" : "right"}
              size="md"
              data-readonly-allow
            >
              <SheetHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <SheetTitle className="flex items-center gap-2 text-base">
                      <Bell className="h-4 w-4 text-primary" />
                      Notification Inbox
                      {unread > 0 ? (
                        <Badge variant="secondary" className="text-[10px] tabular-nums">
                          {unread} unread
                        </Badge>
                      ) : null}
                    </SheetTitle>
                    <SheetDescription>
                      Real-time risk, payout, KYB/KYC, and governance alerts across tenants.
                    </SheetDescription>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setNotifUnreadOnly((v) => !v)}
                    aria-pressed={notifUnreadOnly}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                      notifUnreadOnly
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        notifUnreadOnly ? "bg-primary" : "bg-muted-foreground/50",
                      )}
                    />
                    Unread only
                  </button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                    disabled={unread === 0}
                    onClick={markAllRead}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </Button>
                </div>

                <Tabs
                  value={notifCategory}
                  onValueChange={(v) => setNotifCategory(v as NotificationCategory)}
                  className="mt-2 w-full"
                >
                  <TabsList className="grid h-auto w-full grid-cols-5 gap-0.5 p-1">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "risk", label: "Risk" },
                        { id: "payouts", label: "Payouts" },
                        { id: "kyc", label: "KYC" },
                        { id: "system", label: "System" },
                      ] as const
                    ).map((tab) => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="flex items-center justify-center gap-1 px-1.5 py-1 text-[11px]"
                      >
                        <span>{tab.label}</span>
                        {unreadByCategory[tab.id] > 0 ? (
                          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 text-[9px] font-semibold tabular-nums text-primary">
                            {unreadByCategory[tab.id]}
                          </span>
                        ) : null}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </SheetHeader>

              <SheetBody className="divide-y p-0">
                {filteredNotifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                    <Bell className="mb-2 h-8 w-8 text-muted-foreground/40" />
                    <p className="text-sm font-medium text-foreground">All caught up</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {notifUnreadOnly
                        ? "No unread notifications match this category."
                        : "No notifications in this category right now."}
                    </p>
                  </div>
                ) : (
                  filteredNotifications.map((n) => {
                    const dest =
                      n.actionHref && viewRegistry[n.actionHref] ? n.actionHref : undefined;
                    const category = classifyNotificationCategory(n.module);
                    return (
                      <div
                        key={n.id}
                        className={cn(
                          "group flex items-start gap-2 px-5 py-3 transition-colors hover:bg-muted/50",
                          !n.read && "bg-primary/5",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            markRead(n.id);
                            if (dest) {
                              navigate(dest);
                              setNotifOpen(false);
                            }
                          }}
                          className="flex min-w-0 flex-1 flex-col gap-1 text-start"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                background:
                                  n.severity === "critical"
                                    ? "var(--destructive)"
                                    : n.severity === "warning"
                                      ? "#ea580c"
                                      : n.severity === "success"
                                        ? "#16a34a"
                                        : "var(--brand-primary)",
                              }}
                            />
                            <span
                              className={cn(
                                "flex-1 truncate text-xs text-foreground",
                                !n.read ? "font-semibold" : "font-medium",
                              )}
                            >
                              {n.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              {timeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {n.message}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <Badge variant="outline" className="h-4 px-1.5 text-[9px] uppercase">
                              {category === "risk"
                                ? "Risk Breach"
                                : category === "payouts"
                                  ? "Payout"
                                  : category === "kyc"
                                    ? "KYC / KYB"
                                    : "System"}
                            </Badge>
                            {dest ? (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary group-hover:underline">
                                {n.actionLabel ?? "Open view"}
                                <ArrowUpRight className="h-3 w-3" />
                              </span>
                            ) : null}
                          </div>
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="mt-0.5 h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                          onClick={() => toggleNotificationRead(n.id)}
                          aria-label={n.read ? `Mark "${n.title}" unread` : `Mark "${n.title}" read`}
                          title={n.read ? "Mark as unread" : "Mark as read"}
                        >
                          {n.read ? (
                            <Circle className="h-3.5 w-3.5 opacity-60" />
                          ) : (
                            <Check className="h-3.5 w-3.5 text-primary" />
                          )}
                        </Button>
                      </div>
                    );
                  })
                )}
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {filteredNotifications.length} shown · {unread} unread
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-center gap-1.5 text-xs"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate("notifications");
                  }}
                >
                  <Bell className="h-3.5 w-3.5" />
                  Notification Center
                </Button>
              </SheetFooter>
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
                  {user.avatarUrl ? (
                    <AvatarImage src={user.avatarUrl} alt={user.name} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                    {user.initials}
                  </AvatarFallback>
                </Avatar>
                <ChevronDown className="hidden h-3 w-3 opacity-60 sm:inline" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="px-2.5 py-2">
                <p className="text-sm font-medium leading-none">{user.name}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground">{roleLabel}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{tenantLabel}</span>
                </p>
              </div>
              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => setCommandOpen(true)} className="justify-between">
                <span className="flex items-center gap-2">
                  <CommandIcon className="h-3.5 w-3.5" />
                  Command Palette
                </span>
                <kbd className="font-mono text-[10px] text-muted-foreground">⌘K</kbd>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
                className="gap-2"
              >
                {themeMode === "dark" ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
                {themeMode === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              </DropdownMenuItem>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2">
                  <LifeBuoy className="h-3.5 w-3.5" />
                  Help &amp; Resources
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  <DropdownMenuItem
                    onClick={() => navigate("getting-started")}
                    className="gap-2"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Getting Started
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => navigate("platform-architecture")}
                    className="gap-2"
                  >
                    <Boxes className="h-3.5 w-3.5" />
                    Architecture Overview
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={openKeyboardShortcuts}
                    className="justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <Keyboard className="h-3.5 w-3.5" />
                      Keyboard Shortcuts
                    </span>
                    <kbd className="font-mono text-[10px] text-muted-foreground">?</kbd>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openWhatsNew} className="gap-2">
                    <Sparkles className="h-3.5 w-3.5" />
                    What&apos;s New
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openSupport} className="gap-2">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Knowledge Base
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() =>
                      toast({
                        title: "PFaaS Platform Console",
                        description:
                          "Multi-tenant Prop Firm as a Service platform governance console.",
                      })
                    }
                    className="gap-2"
                  >
                    <Info className="h-3.5 w-3.5" />
                    About
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuItem onClick={openRoleGuideSheet} className="gap-2">
                <Compass className="h-3.5 w-3.5" />
                Role &amp; Access Guide
              </DropdownMenuItem>

              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("profile")}>Profile</DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("my-sessions")}>
                My Sessions
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("global-defaults")}>
                Settings
              </DropdownMenuItem>
              {can("platform.audit.read", user) ? (
                <DropdownMenuItem onClick={() => navigate("platform-audit")}>
                  Audit log
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-rose-600 focus:text-rose-600"
                onClick={() => {
                  try {
                    window.sessionStorage.removeItem("pfaas:session");
                    window.sessionStorage.removeItem("pfaas:booted");
                  } catch {
                    /* ignore */
                  }
                  toast({
                    title: "Signed out",
                    description: "Console session terminated. 2FA required on next sign-in.",
                  });
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.href = "/";
                }}
              >
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <WhatsNewDialogHost />
    </>
  );
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}
