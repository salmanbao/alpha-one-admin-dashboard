"use client";

/**
 * PFaaS Platform — Prop Firm Admin Topbar
 *
 * Streamlined 3-zone header:
 * Left: Mobile nav + compact breadcrumb + tenant context switcher.
 * Right: Quiet search trigger + AI copilot icon + notifications bell + user menu
 * (housing command palette, theme switch, help resources, and demo operator switcher).
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BookOpen,
  Boxes,
  Check,
  CheckCheck,
  ChevronDown,
  Command as CommandIcon,
  Compass,
  CreditCard,
  ExternalLink,
  Globe,
  Info,
  Keyboard,
  LifeBuoy,
  MailCheck,
  MailOpen,
  MessageSquare,
  Moon,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCog,
  Users as UsersIcon,
} from "lucide-react";
import { useRouter as useNextRouter } from "next/navigation";
import {
  buildDemoScenarioUrl,
  DEMO_SCENARIOS,
  getLocaleDirection,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeUiPreferences,
  UI_CURRENCY_ORDER,
  UI_CURRENCY_SPECS,
  UI_LOCALE_ORDER,
  UI_LOCALE_SPECS,
  updateUiPreferences,
  type DemoScenarioSpec,
} from "@pfaas/platform-core";
import { setPropCopilotOpen } from "@/lib/platform/ai-copilot-hook";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import { demoSwitchersEnabled } from "@/lib/platform/demo-switchers";
import { resetDemoState } from "@/lib/platform/demo-persistence";
import {
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  getTenantTickets,
  users,
} from "@/lib/platform/mock-data";
import {
  classifyPropNotificationCategory,
  getInboxCategoriesForUser,
  getInboxDescriptionForUser,
  getPropRoleWorkspaceProfile,
  getSwitchablePropAdminUsers,
  isNotificationAllowedForUser,
  resolvePayoutDestinationForUser,
  type PropInboxCategory,
} from "@/lib/platform/prop-role-workspace";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AppNotification } from "@/lib/platform/types";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { MobileNav, useBreadcrumbTrail } from "./breadcrumbs";
import { WhatsNewDialogHost } from "./whats-new";
import { openPropRoleGuide } from "./role-guide-sheet";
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
    toggleNotificationRead,
    setCommandOpen,
    setSearchOpen,
    navigate,
    user,
  } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const nextRouter = useNextRouter();

  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxCategory, setInboxCategory] = useState<PropInboxCategory>("all");
  const [localReadOverrides, setLocalReadOverrides] = useState<Record<string, boolean>>({});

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

  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const enabledModuleIdList = useMemo(
    () => enabledModules.map((m) => m.manifest.id),
    [enabledModules],
  );
  const enabledModuleIds = useMemo(
    () => new Set(enabledModuleIdList),
    [enabledModuleIdList],
  );
  const supportEnabled = enabledModuleIds.has("support");
  const auditEnabled = enabledModuleIds.has("audit");
  const canManageSettings = hasPermission(user, "settings.manage");
  const canReadAudit = auditEnabled && hasPermission(user, "audit.read");
  const canReadBreaches = enabledModuleIds.has("risk") && hasPermission(user, "breach.read");
  const canReadPayouts = enabledModuleIds.has("payouts") && hasPermission(user, "payout.read");
  const canReadKyc = enabledModuleIds.has("kyc") && hasPermission(user, "kyc.read");
  const canReadSupport = supportEnabled && hasPermission(user, "support.read");

  const availableCategories = useMemo(
    () => getInboxCategoriesForUser(user, enabledModuleIdList),
    [user, enabledModuleIdList],
  );
  const inboxDescription = useMemo(
    () => getInboxDescriptionForUser(user, enabledModuleIdList),
    [user, enabledModuleIdList],
  );
  const effectiveCategory: PropInboxCategory = availableCategories.some(
    (c) => c.id === inboxCategory,
  )
    ? inboxCategory
    : "all";

  // Hydrate inbox with live tenant risk breaches, pending payouts, KYC holds,
  // and open support tickets scoped strictly to the active operator's permissions.
  const inboxItems = useMemo(() => {
    const tid = tenant.id;
    const derived: AppNotification[] = [];

    if (canReadBreaches) {
      const openBreaches = getTenantBreaches(tid).filter((b) => b.status === "open").slice(0, 2);
      for (const b of openBreaches) {
        derived.push({
          id: `live-breach-${b.id}`,
          title: `${b.type.replace(/-/g, " ")} — ${b.traderName}`,
          message: `${b.rule} on account ${b.accountId}.`,
          severity: b.severity === "critical" ? "critical" : "warning",
          module: "risk",
          read: localReadOverrides[`live-breach-${b.id}`] ?? false,
          createdAt: b.triggeredAt,
          actionLabel: "Inspect breaches",
          actionHref: "breaches",
        });
      }
    }

    if (canReadPayouts) {
      const payoutDest = resolvePayoutDestinationForUser(user);
      const pendingPayouts = getTenantPayouts(tid).filter((p) => p.status === "pending").slice(0, 2);
      for (const p of pendingPayouts) {
        derived.push({
          id: `live-payout-${p.id}`,
          title: `Payout pending — ${p.traderName}`,
          message: `$${p.amount.toLocaleString()} via ${p.method.replace(/-/g, " ")} (${p.profitSplit}% split).`,
          severity: "info",
          module: "payouts",
          read: localReadOverrides[`live-payout-${p.id}`] ?? false,
          createdAt: p.createdAt,
          actionLabel: payoutDest.label,
          actionHref: payoutDest.viewId,
        });
      }
    }

    if (canReadKyc) {
      const pendingKyc = getTenantKyc(tid)
        .filter((k) => k.status === "pending" || k.status === "review")
        .slice(0, 2);
      for (const k of pendingKyc) {
        derived.push({
          id: `live-kyc-${k.id}`,
          title: `KYC hold — ${k.traderName}`,
          message: `${k.documentType.replace(/-/g, " ")} (${k.country}) · ${k.riskLevel} risk awaiting review.`,
          severity: k.riskLevel === "high" ? "critical" : "warning",
          module: "kyc",
          read: localReadOverrides[`live-kyc-${k.id}`] ?? false,
          createdAt: k.submittedAt,
          actionLabel: "Open KYC queue",
          actionHref: "kyc-reviews",
        });
      }
    }

    if (canReadSupport) {
      const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 } as const;
      const openTickets = getTenantTickets(tid)
        .filter((t) => t.status === "open" || t.status === "in-progress")
        .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
        .slice(0, 2);
      for (const t of openTickets) {
        derived.push({
          id: `live-ticket-${t.id}`,
          title: `${t.priority === "urgent" ? "Urgent ticket" : "Support ticket"} — ${t.traderName}`,
          message: `${t.subject} (${t.category} · ${t.priority} priority).`,
          severity: t.priority === "urgent" ? "critical" : t.priority === "high" ? "warning" : "info",
          module: "support",
          read: localReadOverrides[`live-ticket-${t.id}`] ?? false,
          createdAt: t.createdAt,
          actionLabel: "Open tickets",
          actionHref: "support-tickets",
        });
      }
    }

    const permittedNotifications = notifications.filter((n) =>
      isNotificationAllowedForUser(user, enabledModuleIdList, n),
    );

    return [...permittedNotifications, ...derived].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [
    notifications,
    user,
    enabledModuleIdList,
    tenant.id,
    localReadOverrides,
    canReadBreaches,
    canReadPayouts,
    canReadKyc,
    canReadSupport,
  ]);

  const unread = inboxItems.filter((n) => !n.read).length;
  const unreadByCategory = useMemo(() => {
    const counts: Record<PropInboxCategory, number> = {
      all: 0,
      risk: 0,
      payouts: 0,
      kyc: 0,
      support: 0,
      system: 0,
    };
    for (const item of inboxItems) {
      if (!item.read) {
        counts.all += 1;
        counts[classifyPropNotificationCategory(item)] += 1;
      }
    }
    return counts;
  }, [inboxItems]);

  const filteredInbox = useMemo(() => {
    if (effectiveCategory === "all") return inboxItems;
    return inboxItems.filter((n) => classifyPropNotificationCategory(n) === effectiveCategory);
  }, [inboxItems, effectiveCategory]);

  const handleMarkItemRead = (id: string) => {
    if (id.startsWith("live-")) {
      setLocalReadOverrides((prev) => ({ ...prev, [id]: true }));
    } else {
      markRead(id);
    }
  };

  const handleToggleItemRead = (id: string) => {
    if (id.startsWith("live-")) {
      setLocalReadOverrides((prev) => ({ ...prev, [id]: !(prev[id] ?? false) }));
    } else {
      toggleNotificationRead(id);
    }
  };

  const handleMarkAllInboxRead = () => {
    markAllRead();
    setLocalReadOverrides((prev) => {
      const next = { ...prev };
      for (const item of inboxItems) {
        if (item.id.startsWith("live-")) next[item.id] = true;
      }
      return next;
    });
  };

  const trail = useBreadcrumbTrail();
  const crumb = compactBreadcrumbTrail(trail, "Overview");
  const tenantLabel = formatTenantTriggerLabel(tenant);
  const roleLabel = formatRoleLabel(user.roles[0]);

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

  const switchableUsers = useMemo(
    () => getSwitchablePropAdminUsers(users, tenant.id),
    [tenant.id],
  );

  const openSupport = () => {
    if (!supportEnabled) {
      toast({
        title: "Support module not enabled",
        description: `${tenant.branding.name} doesn't have the Support module enabled. Contact your firm administrator.`,
        variant: "destructive",
      });
      return;
    }
    if (!canReadSupport) {
      toast({
        title: "Support queue restricted to Support & Firm Admin",
        description:
          "Your current role does not include Support Desk access. Open the Role Workspace Guide to view your assigned queues.",
      });
      return;
    }
    navigate("support-tickets");
  };

  const launchDemoScenario = (spec: DemoScenarioSpec) => {
    if (spec.surface === "prop-admin") {
      const matchedUser = users.find((u) => u.id === spec.personaHint);
      if (matchedUser) {
        switchUser(matchedUser);
      }
      const alphaTenant = availableTenants.find((t) => t.id === "tenant-alpha");
      if (alphaTenant) {
        setTenant(alphaTenant);
      }
      navigate(spec.viewHint ?? "overview");
      toast({
        title: `Scenario active: ${spec.label}`,
        description: `Switched to ${matchedUser?.name ?? spec.shortLabel} and opened ${spec.viewHint ?? "overview"}.`,
      });
      return;
    }
    const scenarioUrl = buildDemoScenarioUrl(spec.id);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(scenarioUrl).catch(() => {});
    }
    toast({
      title: `${spec.surfaceLabel} scenario ready`,
      description: `Copied the ${spec.label} handoff URL for ${spec.surfaceLabel}.`,
    });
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
                  aria-label={`Active firm workspace ${tenantLabel} — switch firm`}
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
                  Switch firm workspace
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
                  {tenant.plan.charAt(0).toUpperCase() + tenant.plan.slice(1)} plan · {tenant.currency} · {tenant.timezone}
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

        {/* Right zone: Role switcher + search + AI copilot + notifications + user menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
          {demoSwitchersEnabled ? (
            <div className="hidden items-center rounded-lg border border-border/70 bg-card/70 p-0.5 lg:flex">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-readonly-allow="true"
                    className="h-7 gap-1.5 px-2.5 text-xs font-medium text-foreground hover:bg-muted/80"
                    aria-label="Switch active role"
                    title="Switch active role or launch a guided workflow"
                  >
                    <UserCog className="h-3.5 w-3.5 text-primary" />
                    <span className="max-w-[125px] truncate">{roleLabel}</span>
                    <ChevronDown className="h-3 w-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[75vh] w-80 overflow-y-auto">
                  <DropdownMenuLabel className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span>Role &amp; View Switcher</span>
                    <span className="font-mono text-[10px] font-normal tabular-nums text-muted-foreground/80">
                      {switchableUsers.totalCount} accounts
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    data-readonly-allow="true"
                    onClick={() => openPropRoleGuide()}
                    className="gap-2 py-1.5 text-xs font-medium text-primary"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Open Role Workspace Guide
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {switchableUsers.currentFirmUsers.length > 0 ? (
                    <>
                      <DropdownMenuLabel className="py-1 text-[10px] font-medium text-muted-foreground">
                        {tenant.branding.name} team
                      </DropdownMenuLabel>
                      {switchableUsers.currentFirmUsers.map((u) => {
                        const profile = getPropRoleWorkspaceProfile(u.roles[0]);
                        return (
                          <DropdownMenuItem
                            key={u.id}
                            onClick={() => {
                              switchUser(u);
                              toast({
                                title: `Active role: ${profile.label}`,
                                description: `Signed in as ${u.name}. Navigation and queues updated for this role.`,
                              });
                            }}
                            className="flex items-center gap-2 py-1.5"
                          >
                            <Avatar className="h-6 w-6">
                              {u.avatarUrl ? (
                                <AvatarImage src={u.avatarUrl} alt={u.name} className="object-cover" />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                                {u.initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-xs font-medium text-foreground">{u.name}</p>
                                <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                                  {profile.shortLabel}
                                </span>
                              </div>
                              <p className="truncate text-[10px] text-muted-foreground">
                                {profile.accessScope}
                              </p>
                            </div>
                            {u.id === user.id ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
                          </DropdownMenuItem>
                        );
                      })}
                    </>
                  ) : null}
                  {switchableUsers.otherFirmUsers.length > 0 ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="py-1 text-[10px] font-medium text-muted-foreground">
                        Other firm workspaces
                      </DropdownMenuLabel>
                      {switchableUsers.otherFirmUsers.map((u) => {
                        const profile = getPropRoleWorkspaceProfile(u.roles[0]);
                        return (
                          <DropdownMenuItem
                            key={u.id}
                            onClick={() => {
                              switchUser(u);
                              toast({
                                title: `Active role: ${profile.label}`,
                                description: `Signed in as ${u.name}. Navigation and queues updated for this role.`,
                              });
                            }}
                            className="flex items-center gap-2 py-1.5"
                          >
                            <Avatar className="h-6 w-6">
                              {u.avatarUrl ? (
                                <AvatarImage src={u.avatarUrl} alt={u.name} className="object-cover" />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                                {u.initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-xs font-medium text-foreground">{u.name}</p>
                                <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                                  {profile.shortLabel}
                                </span>
                              </div>
                              <p className="truncate text-[10px] text-muted-foreground">
                                {profile.accessScope} · {u.email}
                              </p>
                            </div>
                            {u.id === user.id ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
                          </DropdownMenuItem>
                        );
                      })}
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Compass className="h-3.5 w-3.5 text-primary" />
                      Guided Workflow Presets
                    </span>
                    <span className="font-mono text-[10px] font-normal tabular-nums text-muted-foreground/80">
                      {DEMO_SCENARIOS.length} presets
                    </span>
                  </DropdownMenuLabel>
                  {DEMO_SCENARIOS.map((spec) => {
                    const isInApp = spec.surface === "prop-admin";
                    return (
                      <DropdownMenuItem
                        key={spec.id}
                        data-readonly-allow="true"
                        onClick={() => launchDemoScenario(spec)}
                        className="flex items-start gap-2 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground">
                              {spec.label}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {spec.surfaceLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
                            {spec.description}
                          </p>
                        </div>
                        {isInApp ? (
                          <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : (
                          <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    data-readonly-allow="true"
                    onClick={() => resetDemoState()}
                    className="gap-2 text-xs text-muted-foreground hover:text-rose-600 focus:text-rose-600 dark:hover:text-rose-400"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset workspace data
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchOpen(true)}
            className="hidden h-8 w-40 justify-between gap-2 border-border/70 bg-card/60 px-2.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-card hover:text-foreground md:inline-flex xl:w-44"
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

          {/* Language (EN/AR/ES/FR + RTL) & Display Currency Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-readonly-allow="true"
                data-testid="prop-locale-currency-trigger"
                className="h-8 gap-1.5 border-border/70 bg-card/60 px-2 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-none hover:bg-card hover:text-foreground"
                aria-label="Language and display currency"
              >
                <Globe className="h-3.5 w-3.5" />
                <span className="font-mono text-[11px]">
                  {UI_LOCALE_SPECS[uiPrefs.locale].shortTag} · {uiPrefs.currency}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Language &amp; Layout Direction
              </DropdownMenuLabel>
              {UI_LOCALE_ORDER.map((code) => {
                const spec = UI_LOCALE_SPECS[code];
                const selected = uiPrefs.locale === code;
                return (
                  <DropdownMenuItem
                    key={code}
                    data-readonly-allow="true"
                    onClick={() => {
                      updateUiPreferences({ locale: code });
                      toast({
                        title: `Workspace language: ${spec.label}`,
                        description:
                          spec.dir === "rtl"
                            ? "RTL logical layout mirroring enabled across all consoles."
                            : "Standard LTR workspace layout active.",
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
                    data-readonly-allow="true"
                    onClick={() => {
                      updateUiPreferences({ currency: code });
                      toast({
                        title: `Display currency: ${spec.code}`,
                        description: `Reporting figures converted using ${spec.label} (${spec.symbol.trim()}) rate.`,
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

          {/* Interactive Slide-Over Notification Inbox Drawer */}
          <Sheet open={inboxOpen} onOpenChange={setInboxOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-readonly-allow="true"
                className="relative h-8 w-8 text-muted-foreground hover:text-foreground"
                aria-label={`Notifications (${unread} unread)`}
                title="Notification Inbox"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 ? (
                  <span className="absolute end-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none tabular-nums text-primary-foreground">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent
              side={uiDir === "rtl" ? "left" : "right"}
              className="flex w-full flex-col p-0 sm:max-w-md"
            >
              <SheetHeader className="border-b px-5 py-4">
                <div className="flex items-center justify-between gap-2 pe-6">
                  <div className="flex items-baseline gap-2">
                    <SheetTitle className="text-base">Notification Inbox</SheetTitle>
                    {unread > 0 ? (
                      <span className="font-mono text-xs font-medium tabular-nums text-primary">
                        {unread} unread
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-readonly-allow="true"
                    disabled={unread === 0}
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={handleMarkAllInboxRead}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </Button>
                </div>
                <SheetDescription className="text-xs">
                  {inboxDescription}
                </SheetDescription>
              </SheetHeader>

              <div className="border-b px-4 py-2.5">
                <Tabs
                  value={effectiveCategory}
                  onValueChange={(v) => setInboxCategory(v as PropInboxCategory)}
                >
                  <TabsList className="flex h-auto w-full gap-1 bg-muted/60 p-1">
                    {availableCategories.map((tab) => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="flex flex-1 flex-col items-center gap-0.5 px-1.5 py-1.5 text-[11px] leading-none whitespace-nowrap"
                      >
                        <span>{tab.label}</span>
                        <span
                          className={cn(
                            "font-mono text-[10px] tabular-nums",
                            unreadByCategory[tab.id] > 0
                              ? "font-semibold text-primary"
                              : "text-muted-foreground/70",
                          )}
                        >
                          {unreadByCategory[tab.id]}
                        </span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>

              <div className="flex-1 overflow-y-auto divide-y">
                {filteredInbox.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                    <Bell className="h-8 w-8 text-muted-foreground/40" />
                    <p className="text-sm font-medium text-foreground">All caught up</p>
                    <p className="text-xs text-muted-foreground">
                      No notifications in this category right now.
                    </p>
                  </div>
                ) : (
                  filteredInbox.map((n) => {
                    const cat = classifyPropNotificationCategory(n);
                    const CatIcon =
                      cat === "risk"
                        ? AlertTriangle
                        : cat === "payouts"
                          ? CreditCard
                          : cat === "kyc"
                            ? ShieldCheck
                            : cat === "support"
                              ? MessageSquare
                              : Server;
                    const viewMatch = moduleRegistry
                      .getAll()
                      .filter((m) => m.manifest.id !== "stitch")
                      .flatMap((m) =>
                        (m.routes ?? []).map((r) => ({
                          viewId: r.viewId,
                          moduleId: m.manifest.id,
                          permission: r.permission,
                        })),
                      )
                      .find((r) => r.viewId === n.actionHref);
                    const moduleEnabled =
                      !!viewMatch && enabledModuleIds.has(viewMatch.moduleId);
                    const hasRoutePerm =
                      !!viewMatch &&
                      (!viewMatch.permission || hasPermission(user, viewMatch.permission));
                    const dest = moduleEnabled && hasRoutePerm ? n.actionHref : "notifications";

                    return (
                      <div
                        key={n.id}
                        className={cn(
                          "group flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-muted/40",
                          !n.read && "bg-primary/5",
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                              n.severity === "critical"
                                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                : n.severity === "warning"
                                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                  : n.severity === "success"
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    : "bg-primary/10 text-primary",
                            )}
                          >
                            <CatIcon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p
                                className={cn(
                                  "text-xs leading-snug text-foreground",
                                  !n.read ? "font-semibold" : "font-medium",
                                )}
                              >
                                {n.title}
                                {n.id.startsWith("xapp-") ? (
                                  <span className="ms-1.5 text-[10px] font-medium text-primary">
                                    · Live
                                  </span>
                                ) : null}
                              </p>
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                                {timeAgo(n.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              {n.message}
                            </p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              {dest ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  size="sm"
                                  data-readonly-allow="true"
                                  className="h-auto gap-1 p-0 text-xs font-semibold text-primary"
                                  onClick={() => {
                                    handleMarkItemRead(n.id);
                                    setInboxOpen(false);
                                    navigate(dest);
                                  }}
                                >
                                  {n.actionLabel ?? "Open view"}
                                  <ArrowUpRight className="h-3 w-3" />
                                </Button>
                              ) : (
                                <span />
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                data-readonly-allow="true"
                                className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                                onClick={() => handleToggleItemRead(n.id)}
                                title={n.read ? "Mark as unread" : "Mark as read"}
                              >
                                {n.read ? (
                                  <>
                                    <MailOpen className="h-3 w-3" /> Unread
                                  </>
                                ) : (
                                  <>
                                    <MailCheck className="h-3 w-3" /> Mark read
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-t bg-muted/20 p-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-readonly-allow="true"
                  className="w-full justify-center gap-1.5 text-xs"
                  onClick={() => {
                    setInboxOpen(false);
                    navigate("notifications");
                  }}
                >
                  <Bell className="h-3.5 w-3.5" />
                  Open full Notification Center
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
              <DropdownMenuItem onClick={() => openPropRoleGuide()} className="gap-2">
                <BookOpen className="h-3.5 w-3.5" />
                Role Workspace Guide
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
                  <DropdownMenuItem onClick={() => openPropRoleGuide()} className="gap-2">
                    <BookOpen className="h-3.5 w-3.5" />
                    Role Workspace Guide
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate("help")} className="gap-2">
                    <Boxes className="h-3.5 w-3.5" />
                    Architecture Overview
                  </DropdownMenuItem>
                  {canManageSettings ? (
                    <DropdownMenuItem onClick={openSetupWizard} className="gap-2">
                      <Sparkles className="h-3.5 w-3.5" />
                      Firm Setup Wizard
                    </DropdownMenuItem>
                  ) : null}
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
                          "Multi-tenant prop firm operations workspace tailored by role.",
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
                  <DropdownMenuSubTrigger className="gap-2 lg:hidden">
                    <UsersIcon className="h-3.5 w-3.5" />
                    Switch Role
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-64">
                    <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                      {tenant.branding.name} team
                    </DropdownMenuLabel>
                    {[...switchableUsers.currentFirmUsers, ...switchableUsers.otherFirmUsers].map((u) => {
                      const profile = getPropRoleWorkspaceProfile(u.roles[0]);
                      return (
                        <DropdownMenuItem
                          key={u.id}
                          onClick={() => {
                            switchUser(u);
                            toast({
                              title: `Active role: ${profile.label}`,
                              description: `Signed in as ${u.name}. Navigation and queues updated for this role.`,
                            });
                          }}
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
                            {u.id === user.id ? <Check className="h-3 w-3 text-primary" /> : null}
                          </span>
                          <span className="ps-7 text-[10px] text-muted-foreground">
                            {profile.label} · {profile.accessScope}
                          </span>
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => resetDemoState()}
                      className="gap-2 text-muted-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset workspace data
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : null}

              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("profile")}>Profile</DropdownMenuItem>
              {canManageSettings ? (
                <DropdownMenuItem onClick={() => navigate("settings", { tab: "general" })}>
                  Settings
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => nextRouter.push("/forgot-password")}>
                Reset password
              </DropdownMenuItem>
              {canReadAudit ? (
                <DropdownMenuItem onClick={() => navigate("audit")}>Audit log</DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-rose-600 focus:text-rose-600"
                onClick={() =>
                  toast({
                    title: "Signed out",
                    description: "Your workspace session has been closed.",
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
