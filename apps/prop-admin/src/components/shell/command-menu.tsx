"use client";

/**
 * PFaaS Platform — Command Menu (⌘K)
 *
 * Spec section 39. Module-driven global command palette.
 */

import { useEffect } from "react";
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
import { demoSwitchersEnabled } from "@/lib/platform/demo-switchers";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { users as allUsers } from "@/lib/platform/mock-data";
import {
  filterDomainModules,
  getPropRoleWorkspaceProfile,
  getSwitchablePropAdminUsers,
} from "@/lib/platform/prop-role-workspace";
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
  BookOpen,
  ArrowRight,
} from "lucide-react";
import type { CommandAction } from "@/lib/platform/types";
import { openPropRoleGuide } from "./role-guide-sheet";
import { formatRoleLabel } from "./topbar-helpers";

export function CommandMenu() {
  const {
    commandOpen,
    setCommandOpen,
    runtime,
    tenant,
    navigate,
    setThemeMode,
    themeMode,
    user,
    availableTenants,
    setTenant,
  } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const users = allUsers;
  const roleProfile = getPropRoleWorkspaceProfile(user.roles[0]);

  // Build navigation-based actions
  const navItems = resolveNavigation(runtime);
  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const enabledModuleIds = new Set(enabledModules.map((m) => m.manifest.id));

  const actions: CommandAction[] = (() => {
    const out: CommandAction[] = [];
    const seenViews = new Set<string>();

    // Role-recommended primary workflows at the top of ⌘K
    for (const task of roleProfile.quickTasks) {
      if (task.requiredModule && !enabledModuleIds.has(task.requiredModule)) continue;
      if (task.requiredPermission && !hasPermission(runtime.user, task.requiredPermission)) continue;
      out.push({
        id: `role-task-${task.viewId}`,
        label: resolveTermsInString(task.label, tenant),
        group: `Recommended for ${roleProfile.shortLabel}`,
        icon: ArrowRight,
        keywords: [task.description, task.viewId, roleProfile.label, roleProfile.shortLabel],
        run: () => navigate(task.viewId, task.params),
      });
    }

    // navigate actions
    for (const item of navItems) {
      if (item.effectiveHref) {
        seenViews.add(item.effectiveHref.split("?")[0]);
        out.push({
          id: `nav-${item.id}`,
          label: resolveTermsInString(item.label, tenant),
          group: "Navigation",
          icon: item.icon ?? LayoutDashboard,
          run: () => {
            const href = item.effectiveHref!;
            const qIdx = href.indexOf("?");
            if (qIdx > -1) navigate(href.slice(0, qIdx), Object.fromEntries(new URLSearchParams(href.slice(qIdx + 1))));
            else navigate(href);
          },
        });
      }
      for (const c of item.children ?? []) {
        if (c.href) {
          seenViews.add(c.href.split("?")[0]);
          out.push({
            id: `nav-${c.id}`,
            label: resolveTermsInString(`${item.label} › ${c.label}`, tenant),
            group: "Navigation",
            icon: c.icon ?? item.icon,
            run: () => {
              const href = c.href!;
              const qIdx = href.indexOf("?");
              if (qIdx > -1) navigate(href.slice(0, qIdx), Object.fromEntries(new URLSearchParams(href.slice(qIdx + 1))));
              else navigate(href);
            },
          });
        }
      }
    }
    // Index route-only module views and settings sections so deep operational pages
    // (Commercial Policy, Purchase Queue/History, Failed Payouts, Installed Apps, etc.)
    // remain directly reachable from ⌘K even when omitted from the sidebar cap.
    for (const mod of filterDomainModules(enabledModules)) {
      for (const r of mod.routes ?? []) {
        if (!r.viewId || seenViews.has(r.viewId)) continue;
        if (!hasPermission(runtime.user, r.permission)) continue;
        seenViews.add(r.viewId);
        out.push({
          id: `route-${mod.manifest.id}-${r.viewId}`,
          label: resolveTermsInString(`${mod.manifest.name} › ${r.label}`, tenant),
          group: "Pages & Workflows",
          icon: mod.manifest.icon ?? LayoutDashboard,
          keywords: [r.viewId, mod.manifest.name, r.label],
          run: () => navigate(r.viewId),
        });
      }
      if (hasPermission(runtime.user, "settings.manage")) {
        for (const s of mod.settings ?? []) {
          if (!s.viewId || seenViews.has(s.viewId)) continue;
          seenViews.add(s.viewId);
          out.push({
            id: `settings-${s.id}`,
            label: resolveTermsInString(`Settings › ${s.label}`, tenant),
            group: "Settings",
            icon: s.icon ?? SettingsIcon,
            keywords: [s.viewId, s.label, mod.manifest.name],
            run: () => navigate(s.viewId),
          });
        }
      }
    }
    const canManageSettings = hasPermission(runtime.user, "settings.manage");
    const canReadAudit =
      enabledModules.some((m) => m.manifest.id === "audit") &&
      hasPermission(runtime.user, "audit.read");

    if (canReadAudit) {
      out.push(
        {
          id: "nav-audit-log",
          label: "Audit Log",
          group: "Navigation",
          icon: History,
          run: () => navigate("audit"),
        },
        {
          id: "nav-audit-user-events",
          label: "User Events",
          group: "Navigation",
          icon: History,
          run: () => navigate("audit-user-events"),
        },
        {
          id: "nav-audit-user-events-enhanced",
          label: "Enhanced Events",
          group: "Navigation",
          icon: History,
          run: () => navigate("audit-user-events-enhanced"),
        },
        {
          id: "nav-audit-change-history",
          label: "Change History",
          group: "Navigation",
          icon: History,
          run: () => navigate("audit-change-history"),
        },
      );
    }
    // quick actions
    out.push(
      {
        id: "qa-dashboard",
        label: "Go to overview",
        group: "Quick actions",
        icon: LayoutDashboard,
        shortcut: "G D",
        run: () => navigate("overview"),
      },
      {
        id: "qa-role-guide",
        label: "Open Role Workspace Guide",
        group: "Quick actions",
        icon: BookOpen,
        keywords: ["role", "permissions", "guide", "help", "what can i do"],
        run: () => openPropRoleGuide(),
      },
      {
        id: "qa-profile",
        label: "My Profile & User Settings",
        group: "Quick actions",
        icon: UserCog,
        run: () => navigate("profile"),
      },
      {
        id: "qa-notifications",
        label: "View notifications",
        group: "Quick actions",
        icon: Bell,
        run: () => navigate("notifications"),
      },
      {
        id: "qa-theme-toggle",
        label: `Toggle ${themeMode === "dark" ? "light" : "dark"} mode`,
        group: "Theme",
        icon: themeMode === "dark" ? Sun : Moon,
        run: () => setThemeMode(themeMode === "dark" ? "light" : "dark"),
      },
    );
    if (canManageSettings) {
      out.push(
        {
          id: "qa-settings",
          label: "Open settings",
          group: "Quick actions",
          icon: SettingsIcon,
          shortcut: "G S",
          run: () => navigate("settings"),
        },
        {
          id: "qa-modules",
          label: "Manage modules",
          group: "Quick actions",
          icon: Package,
          run: () => navigate("settings", { tab: "modules" }),
        },
      );
    }
    if (canReadAudit) {
      out.push({
        id: "qa-audit",
        label: "View audit log",
        group: "Quick actions",
        icon: History,
        run: () => navigate("audit"),
      });
    }
    // firm & role switching — demo affordance (hidden in production)
    if (demoSwitchersEnabled) {
      const propFirmTenants = availableTenants.filter(
        (t) => t.application === "prop-admin" && t.id !== "platform",
      );
      for (const t of propFirmTenants) {
        out.push({
          id: `tenant-${t.id}`,
          label: `Switch firm → ${t.name}`,
          group: "Firms",
          icon: Building2,
          keywords: [t.name, t.slug, "tenant", "firm"],
          run: () => {
            setTenant(t);
            const match = users.find(
              (u) => u.tenantId === t.id && u.application === "prop-admin",
            );
            if (match) switchUser(match);
            navigate("overview");
          },
        });
      }
      // Role switching scoped strictly to Prop Firm Admin workspace users
      const { currentFirmUsers, otherFirmUsers } = getSwitchablePropAdminUsers(users, tenant.id);
      for (const u of currentFirmUsers) {
        const targetProfile = getPropRoleWorkspaceProfile(u.roles[0]);
        out.push({
          id: `user-${u.id}`,
          label: `Switch role → ${u.name} (${formatRoleLabel(u.roles[0])})`,
          group: "Roles",
          icon: Users,
          keywords: [u.name, u.roles[0] ?? "", targetProfile.label, targetProfile.accessScope],
          run: () => switchUser(u),
        });
      }
      for (const u of otherFirmUsers) {
        const targetProfile = getPropRoleWorkspaceProfile(u.roles[0]);
        out.push({
          id: `user-${u.id}`,
          label: `Switch role → ${u.name} (${formatRoleLabel(u.roles[0])} · Other firm)`,
          group: "Roles",
          icon: Users,
          keywords: [u.name, u.roles[0] ?? "", targetProfile.label, targetProfile.accessScope],
          run: () => switchUser(u),
        });
      }
    }
    // keyboard shortcuts help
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

  // Esc closes, handled by CommandDialog. Also support g+d / g+s shortcuts.
  const canOpenSettings = hasPermission(runtime.user, "settings.manage");
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // simple "g" then next key — only when not typing
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "g") {
        const onKey = (ev: KeyboardEvent) => {
          if (ev.key === "d") navigate("overview");
          if (ev.key === "s" && canOpenSettings) navigate("settings");
          window.removeEventListener("keydown", onKey);
        };
        window.addEventListener("keydown", onKey, { once: true });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate, canOpenSettings]);

  return (
    <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
      <CommandInput
        placeholder={`Search ${roleProfile.shortLabel.toLowerCase()} workflows, pages, actions…`}
      />
      <CommandList>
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
              navigate("help");
              setCommandOpen(false);
            }}
          >
            <Boxes className="me-2 h-4 w-4" />
            Help &amp; guides
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
