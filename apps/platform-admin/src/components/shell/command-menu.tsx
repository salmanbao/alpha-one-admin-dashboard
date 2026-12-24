"use client";

/**
 * PFaaS Platform — Command Menu (⌘K)
 *
 * Spec section 39. Module-driven global command palette covering all
 * navigation items, all registered routes (including hidden views),
 * tenant switching, founder intake, and 3-surface demo scenarios.
 */

import { useEffect } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { resetPlatformMockData } from "@/lib/platform/demo-reset";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { hasPermission } from "@/lib/platform/permission-engine";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  getRoleWorkspaceProfile,
  shouldRedirectOnRoleSwitch,
} from "@/lib/platform/role-workspace";
import { superAdminModule } from "@/modules/super-admin/super-admin-module";
import { getUserGuideEntry } from "@/lib/platform/user-guide-data";
import { USER_FLOW_GUIDES } from "@/lib/platform/user-guide-flows";
import { users as allUsers } from "@/lib/platform/mock-data";
import { DEMO_SCENARIOS, buildDemoScenarioUrl } from "@pfaas/platform-core";
import { toast } from "@/hooks/use-toast";
import { formatRoleLabel } from "./topbar-helpers";
import { openRoleGuideSheet } from "./role-guide-sheet";
import {
  LayoutDashboard,
  Settings as SettingsIcon,
  Bell,
  Moon,
  Sun,
  Users,
  Building2,
  Package,
  Keyboard,
  History,
  Boxes,
  UserCog,
  RotateCcw,
  Compass,
  ExternalLink,
  Layers,
} from "lucide-react";
import type { CommandAction } from "@/lib/platform/types";

export function CommandMenu() {
  const {
    commandOpen,
    setCommandOpen,
    runtime,
    navigate,
    router,
    setThemeMode,
    themeMode,
    user,
    availableTenants,
    setTenant,
  } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const nextRouter = useNextRouter();
  const users = allUsers;
  const canReadAudit = hasPermission(user, "platform.audit.read");

  const handlePersonaSwitch = (targetUser: (typeof users)[number]) => {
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

  // Build navigation-based actions + all registered routes (including hidden views)
  const navItems = resolveNavigation(runtime);

  const actions: CommandAction[] = (() => {
    const out: CommandAction[] = [];
    const indexedViewIds = new Set<string>();

    // Sidebar navigation actions
    for (const item of navItems) {
      if (item.effectiveHref) {
        indexedViewIds.add(item.effectiveHref);
        out.push({
          id: `nav-${item.id}`,
          label: item.label,
          group: "Navigation",
          icon: item.icon ?? LayoutDashboard,
          keywords: [item.effectiveHref],
          run: () => navigate(item.effectiveHref!),
        });
      }
      for (const c of item.children ?? []) {
        if (c.href) {
          const cleanView = c.href.split("?")[0];
          const guide = getUserGuideEntry(cleanView);
          indexedViewIds.add(cleanView);
          out.push({
            id: `nav-${c.id}`,
            label: `${item.label} › ${c.label}`,
            group: "Navigation",
            icon: c.icon ?? item.icon,
            keywords: [
              cleanView,
              c.label,
              c.group ?? "",
              guide?.purpose ?? "",
            ].filter(Boolean),
            run: () => navigate(cleanView),
          });
        }
      }
    }

    // Index permitted routes from superAdminModule.routes (so sub-roles never pick unauthorized dead ends)
    for (const route of superAdminModule.routes ?? []) {
      if (!route.viewId || indexedViewIds.has(route.viewId)) continue;
      if (route.permission && !hasPermission(user, route.permission)) continue;
      const guide = getUserGuideEntry(route.viewId);
      indexedViewIds.add(route.viewId);
      out.push({
        id: `route-${route.viewId}`,
        label: route.label,
        group: "All Console Views",
        icon: Compass,
        keywords: [
          route.viewId,
          route.path,
          route.label,
          guide?.group ?? "",
          guide?.purpose ?? "",
        ].filter(Boolean),
        run: () => navigate(route.viewId),
      });
    }

    // Index all 48 User-Flow Playbooks
    for (const f of USER_FLOW_GUIDES) {
      out.push({
        id: `cmd-flow-${f.id}`,
        label: f.title,
        group: "User-Flow Playbooks",
        icon: Compass,
        keywords: [f.id, f.category, f.summary, "playbook", "guide"],
        run: () => navigate("user-guide", { flow: f.id }),
      });
    }

    // Explicit audit chain shortcuts (permission-gated so sub-roles never hit ForbiddenState)
    const auditShortcuts: Array<readonly [string, string, boolean]> = [
      ["platform-audit", "Platform Audit", canReadAudit],
      ["audit-log", "Audit Log", canReadAudit],
      ["model-audit-log", "Model Audit Log (change history)", true],
    ];
    for (const [viewId, label, allowed] of auditShortcuts) {
      if (allowed && !indexedViewIds.has(viewId)) {
        indexedViewIds.add(viewId);
        out.push({
          id: `nav-${viewId}`,
          label,
          group: "Navigation",
          icon: History,
          keywords: [viewId],
          run: () => navigate(viewId),
        });
      }
    }

    // Quick actions
    out.push(
      {
        id: "qa-role-guide",
        label: "Open Role & Access Guide",
        group: "Quick actions",
        icon: Compass,
        keywords: ["role", "permissions", "guide", "access", "scope", "help"],
        run: () => openRoleGuideSheet(),
      },
      {
        id: "qa-dashboard",
        label: "Go to dashboard",
        group: "Quick actions",
        icon: LayoutDashboard,
        shortcut: "G D",
        run: () => navigate("super-overview"),
      },
      {
        id: "qa-founder-intake",
        label: "Open Founder Intake (/apply)",
        group: "Quick actions",
        icon: ExternalLink,
        keywords: ["apply", "onboarding", "kyb", "founder", "intake"],
        run: () => nextRouter.push("/apply"),
      },
      {
        id: "qa-profile",
        label: "My Profile & User Settings",
        group: "Quick actions",
        icon: UserCog,
        run: () => navigate("profile"),
      },
      {
        id: "qa-settings",
        label: "Open settings",
        group: "Quick actions",
        icon: SettingsIcon,
        shortcut: "G S",
        run: () => navigate("global-defaults"),
      },
      {
        id: "qa-notifications",
        label: "View notifications",
        group: "Quick actions",
        icon: Bell,
        run: () => navigate("notifications"),
      },
      ...(canReadAudit
        ? [
            {
              id: "qa-audit",
              label: "View audit log",
              group: "Quick actions",
              icon: History,
              run: () => navigate("platform-audit"),
            } satisfies CommandAction,
          ]
        : []),
      {
        id: "qa-theme-toggle",
        label: `Toggle ${themeMode === "dark" ? "light" : "dark"} mode`,
        group: "Theme",
        icon: themeMode === "dark" ? Sun : Moon,
        run: () => setThemeMode(themeMode === "dark" ? "light" : "dark"),
      },
    );

    // 3-Surface Scenarios (in-app routing for Platform Admin; clipboard copy for external surfaces)
    for (const sc of DEMO_SCENARIOS) {
      out.push({
        id: `scenario-${sc.id}`,
        label: `${sc.label} (${sc.surfaceLabel})`,
        group: "3-Surface Scenarios",
        icon: Layers,
        keywords: [sc.id, sc.surface, sc.surfaceLabel, sc.description, "scenario"],
        run: () => {
          if (sc.surface === "platform-admin") {
            if (sc.path === "/apply") {
              nextRouter.push("/apply");
              return;
            }
            const matchedPersona = users.find((u) => u.id === sc.personaHint);
            if (matchedPersona) {
              switchUser(matchedPersona);
            }
            navigate(sc.viewHint ?? "super-overview");
            toast({
              title: `Switched to ${sc.label}`,
              description: sc.description,
            });
            return;
          }
          const url = buildDemoScenarioUrl(sc.id);
          if (typeof navigator !== "undefined" && navigator.clipboard) {
            void navigator.clipboard.writeText(url);
          }
          toast({
            title: "Scenario link copied",
            description: `${sc.surfaceLabel} — ${sc.label}. Paste into your browser to open.`,
          });
        },
      });
    }

    // Tenant switching — setTenant(t) directly without failing on application === user.application
    for (const t of availableTenants) {
      out.push({
        id: `tenant-${t.id}`,
        label: `Switch tenant → ${t.id === "platform" ? "Platform (Super Admin)" : t.name}`,
        group: "Tenants",
        icon: Building2,
        keywords: [t.id, t.slug, t.plan, t.status],
        run: () => {
          setTenant(t);
          if (t.id === "platform") {
            navigate("super-overview");
          } else {
            navigate("tenant-detail", { id: t.id });
          }
        },
      });
    }

    // User switching (console realm super-admin operators)
    for (const u of users.filter((u) => u.application === "super-admin")) {
      out.push({
        id: `user-${u.id}`,
        label: `Switch role → ${u.name} (${formatRoleLabel(u.roles[0])})`,
        group: "Role Perspectives",
        icon: Users,
        keywords: [u.roles[0] ?? "", u.email, "persona", "role"],
        run: () => handlePersonaSwitch(u),
      });
    }

    out.push({
      id: "qa-reset-mock-data",
      label: "Reset workspace state",
      group: "Quick actions",
      icon: RotateCcw,
      keywords: ["reset", "clear", "workspace", "restore", "localStorage"],
      run: () => resetPlatformMockData(),
    });

    if (user.application === "super-admin") {
      out.push({
        id: "qa-modules",
        label: "Manage modules",
        group: "Quick actions",
        icon: Package,
        run: () => navigate("module-catalog"),
      });
    }

    out.push({
      id: "qa-shortcuts",
      label: "Keyboard shortcuts",
      group: "Quick actions",
      icon: Keyboard,
      shortcut: "?",
      run: () => {
        const open = (window as unknown as { __openShortcutsHelp?: () => void }).__openShortcutsHelp;
        if (open) open();
      },
    });
    return out;
  })();

  const groups = (() => {
    const map = new Map<string, CommandAction[]>();
    for (const a of actions) {
      const g = a.group ?? "Actions";
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(a);
    }
    return Array.from(map.entries());
  })();

  // Esc closes, handled by CommandDialog. Also support g+d style shortcuts.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "g") {
        const onKey = (ev: KeyboardEvent) => {
          if (ev.key === "d") navigate("super-overview");
          if (ev.key === "s") navigate("global-defaults");
          window.removeEventListener("keydown", onKey);
        };
        window.addEventListener("keydown", onKey, { once: true });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate]);

  return (
    <CommandDialog open={commandOpen} onOpenChange={setCommandOpen} className="sm:max-w-2xl">
      <CommandInput placeholder="Search all views, playbooks, actions, tenants, scenarios…" />
      <CommandList className="max-h-[65vh]">
        <CommandEmpty>No results found.</CommandEmpty>
        {groups.map(([group, acts]) => (
          <CommandGroup key={group} heading={group}>
            {acts.map((a) => {
              const Icon = a.icon;
              return (
                <CommandItem
                  key={a.id}
                  value={`${a.label} ${a.keywords?.join(" ") ?? ""} ${group}`}
                  onSelect={() => {
                    a.run();
                    setCommandOpen(false);
                  }}
                >
                  {Icon ? <Icon className="me-2 h-4 w-4" /> : null}
                  <span className="flex-1">{a.label}</span>
                  {a.shortcut ? (
                    <kbd className="ms-2 rounded border bg-muted px-1.5 text-[10px]">{a.shortcut}</kbd>
                  ) : null}
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
        <CommandSeparator />
        <CommandGroup heading="Help">
          <CommandItem
            onSelect={() => {
              navigate("platform-architecture");
              setCommandOpen(false);
            }}
          >
            <Boxes className="me-2 h-4 w-4" />
            Architecture overview
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
