"use client";

/**
 * PFaaS Platform — Prop Firm Admin Topbar
 *
 * Streamlined 3-zone header:
 * Left: Mobile nav + compact breadcrumb + tenant context switcher.
 * Right: Quiet search trigger + AI copilot icon + notifications bell + user menu
 * (housing command palette, theme switch, help resources, and demo operator switcher).
 */

import {
  Bell,
  Boxes,
  Check,
  ChevronDown,
  Command as CommandIcon,
  Info,
  Keyboard,
  LifeBuoy,
  MessageSquare,
  Moon,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Users as UsersIcon,
} from "lucide-react";
import { useRouter as useNextRouter } from "next/navigation";
import { setPropCopilotOpen } from "@/lib/platform/ai-copilot-hook";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { demoSwitchersEnabled } from "@/lib/platform/demo-switchers";
import { resetDemoState } from "@/lib/platform/demo-persistence";
import { users } from "@/lib/platform/mock-data";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { MobileNav, useBreadcrumbTrail } from "./breadcrumbs";
import { WhatsNewDialogHost } from "./whats-new";
import {
  compactBreadcrumbTrail,
  formatRoleLabel,
  formatTenantTriggerLabel,
} from "./topbar-helpers";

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
    setCommandOpen,
    setSearchOpen,
    navigate,
    user,
  } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const nextRouter = useNextRouter();

  const unread = notifications.filter((n) => !n.read).length;
  const trail = useBreadcrumbTrail();
  const crumb = compactBreadcrumbTrail(trail, "Overview");
  const tenantLabel = formatTenantTriggerLabel(tenant);
  const roleLabel = formatRoleLabel(user.roles[0]);

  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const supportEnabled = enabledModules.some((m) => m.manifest.id === "support");
  const auditEnabled = enabledModules.some((m) => m.manifest.id === "audit");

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

  const openSetupWizard = () => {
    if (typeof window === "undefined") return;
    const open = (window as unknown as { __openOnboardingWizard?: () => void })
      .__openOnboardingWizard;
    if (open) {
      open();
    } else {
      window.dispatchEvent(new CustomEvent("pfaas:open-onboarding"));
    }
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
    navigate("support-tickets");
  };

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur sm:gap-4 sm:px-4 md:px-6 lg:gap-6">
        {/* Left zone: Mobile nav + desktop breadcrumb + tenant context */}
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
                onClick={() => navigate("overview")}
                className="truncate whitespace-nowrap transition-colors hover:text-foreground"
              >
                Workspace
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

          {demoSwitchersEnabled ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-auto min-w-0 max-w-[155px] shrink justify-between gap-1.5 border-border/70 bg-card/80 px-2.5 text-xs font-medium shadow-none hover:bg-card sm:max-w-[220px] sm:gap-2"
                  aria-label={`Active tenant ${tenantLabel} — switch tenant`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-[3px]"
                      style={{ background: tenant.branding.primaryColor }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-foreground">{tenantLabel}</span>
                  </span>
                  <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
                  Switch tenant
                </DropdownMenuLabel>
                {availableTenants.map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => {
                      setTenant(t);
                      const match =
                        t.id === "platform"
                          ? users.find(
                              (u) => u.tenantId === "platform" && u.application === user.application,
                            )
                          : users.find(
                              (u) => u.tenantId === t.id && u.application === user.application,
                            );
                      if (match) switchUser(match);
                      navigate("overview");
                    }}
                    className="gap-2"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ background: t.branding.primaryColor }}
                    />
                    <span className="flex-1 truncate">
                      {t.id === "platform" ? "Platform" : t.name}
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
          ) : (
            <span className="flex min-w-0 items-center gap-2 px-1 text-xs font-medium text-foreground">
              <span
                className="h-2 w-2 shrink-0 rounded-[3px]"
                style={{ background: tenant.branding.primaryColor }}
                aria-hidden="true"
              />
              <span className="max-w-[180px] truncate">{tenantLabel}</span>
            </span>
          )}
        </div>

        {/* Right zone: Quiet search + AI copilot + notifications + user menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchOpen(true)}
            className="hidden h-8 w-44 justify-between gap-2 border-border/70 bg-card/60 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-card hover:text-foreground md:inline-flex xl:w-52"
            aria-label="Search workspace"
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
            aria-label="Search workspace"
          >
            <Search className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setPropCopilotOpen(true)}
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            aria-label="Ask AI Task Copilot"
            title="Ask AI Task Copilot (⌘J)"
          >
            <Sparkles className="h-4 w-4" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 ? (
                  <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none text-primary-foreground">
                    {unread}
                  </span>
                ) : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <span className="text-sm font-semibold">Notifications</span>
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={markAllRead}>
                  Mark all read
                </Button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    No notifications
                  </div>
                ) : (
                  notifications.slice(0, 10).map((n) => {
                    const viewModule = moduleRegistry
                      .getAll()
                      .flatMap((m) =>
                        (m.routes ?? []).map((r) => ({ viewId: r.viewId, moduleId: m.manifest.id })),
                      )
                      .find((r) => r.viewId === n.actionHref)?.moduleId;
                    const moduleEnabled =
                      !viewModule || enabledModules.some((m) => m.manifest.id === viewModule);
                    const dest = moduleEnabled ? n.actionHref : undefined;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          markRead(n.id);
                          if (dest) navigate(dest);
                        }}
                        className={cn(
                          "flex w-full flex-col gap-1 border-b px-3 py-2 text-left transition-colors hover:bg-muted/60",
                          !n.read && "bg-primary/5",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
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
                          <span className="flex-1 text-xs font-medium text-foreground">
                            {n.title}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {timeAgo(n.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{n.message}</p>
                      </button>
                    );
                  })
                )}
              </div>
              <button
                type="button"
                onClick={() => navigate("notifications")}
                className="flex w-full items-center justify-center gap-1.5 border-t px-3 py-2 text-xs font-medium text-primary hover:bg-primary/5"
              >
                <Bell className="h-3 w-3" /> View all in Notification Center
              </button>
            </DropdownMenuContent>
          </DropdownMenu>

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
                  <DropdownMenuItem onClick={() => navigate("help")} className="gap-2">
                    <Boxes className="h-3.5 w-3.5" />
                    Architecture Overview
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openSetupWizard} className="gap-2">
                    <Sparkles className="h-3.5 w-3.5" />
                    Tenant Setup Wizard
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
                    Contact Support
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() =>
                      toast({
                        title: "PFaaS Platform",
                        description:
                          "Multi-tenant Prop Firm as a Service operations console running in demo mode.",
                      })
                    }
                    className="gap-2"
                  >
                    <Info className="h-3.5 w-3.5" />
                    About
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              {demoSwitchersEnabled ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="gap-2">
                    <UsersIcon className="h-3.5 w-3.5" />
                    Switch Operator
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-64">
                    <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                      Demo operators
                    </DropdownMenuLabel>
                    {users.map((u) => (
                      <DropdownMenuItem
                        key={u.id}
                        onClick={() => switchUser(u)}
                        className="flex flex-col items-start gap-0.5 py-1.5"
                      >
                        <span className="flex w-full items-center gap-2">
                          <Avatar className="h-5 w-5">
                            {u.avatarUrl ? (
                              <AvatarImage
                                src={u.avatarUrl}
                                alt={u.name}
                                className="object-cover"
                              />
                            ) : null}
                            <AvatarFallback className="text-[9px]">{u.initials}</AvatarFallback>
                          </Avatar>
                          <span className="flex-1 truncate text-xs font-medium">{u.name}</span>
                          {u.id === user.id ? <Check className="h-3 w-3" /> : null}
                        </span>
                        <span className="pl-7 text-[10px] text-muted-foreground">
                          {formatRoleLabel(u.roles[0])} · {u.application}
                        </span>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => resetDemoState()}
                      className="gap-2 text-muted-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset demo session
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : null}

              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("profile")}>Profile</DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("settings", { tab: "general" })}>
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => nextRouter.push("/forgot-password")}>
                Reset password
              </DropdownMenuItem>
              {auditEnabled ? (
                <DropdownMenuItem onClick={() => navigate("audit")}>Audit log</DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-rose-600 focus:text-rose-600"
                onClick={() =>
                  toast({
                    title: "Signed out",
                    description: "Session terminated (demo)",
                  })
                }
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
