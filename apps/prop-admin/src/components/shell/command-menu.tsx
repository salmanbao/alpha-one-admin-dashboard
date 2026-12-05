"use client";

/**
 * PFaaS Platform — Command Menu (⌘K)
 *
 * Spec section 39. Module-driven global command palette.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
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
} from "lucide-react";
import type { CommandAction } from "@/lib/platform/types";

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

  // Build navigation-based actions
  const navItems = resolveNavigation(runtime);
  const enabledModules = moduleRegistry.getEnabledModules(runtime);

  const actions: CommandAction[] = (() => {
    const out: CommandAction[] = [];
    const seenViews = new Set<string>();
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
    for (const mod of enabledModules) {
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
    // Audit sub-pages — explicit flat-labeled shortcuts so operators can
    // jump to audit destinations even when the audit module sidebar isn't
    // expanded (e.g. on tenants that haven't opted into the audit module
    // but still need to inspect a known viewId). `g a` is already bound to
    // `navigate("analytics")` by the keyboard-shortcuts-help listener, so
    // we leave the shortcut empty here per the "only if not taken" rule.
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
    // quick actions
    out.push(
      {
        id: "qa-dashboard",
        label: "Go to dashboard",
        group: "Quick actions",
        icon: LayoutDashboard,
        shortcut: "G D",
        run: () => navigate("overview"),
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
        run: () => navigate("settings"),
      },
      {
        id: "qa-notifications",
        label: "View notifications",
        group: "Quick actions",
        icon: Bell,
        run: () => navigate("notifications"),
      },
      {
        id: "qa-audit",
        label: "View audit log",
        group: "Quick actions",
        run: () => navigate("audit"),
      },
      {
        id: "qa-theme-toggle",
        label: `Toggle ${themeMode === "dark" ? "light" : "dark"} mode`,
        group: "Theme",
        icon: themeMode === "dark" ? Sun : Moon,
        run: () => setThemeMode(themeMode === "dark" ? "light" : "dark"),
      },
    );
    // tenant switching — demo affordance (hidden in production)
    if (demoSwitchersEnabled) {
      for (const t of availableTenants) {
        out.push({
          id: `tenant-${t.id}`,
          label: `Switch tenant → ${t.id === "platform" ? "Platform (Super Admin)" : t.name}`,
          group: "Tenants",
          icon: Building2,
          run: () => {
            setTenant(t);
            const match = t.id === "platform"
              ? users.find((u) => u.tenantId === "platform" && u.application === user.application)
              : users.find((u) => u.tenantId === t.id && u.application === user.application);
            if (match) switchUser(match);
            // Reset to overview — the current view may not exist in the target tenant
            navigate("overview");
          },
        });
      }
      // user switching (switchUser also syncs the tenant to match the user)
      for (const u of users) {
        out.push({
          id: `user-${u.id}`,
          label: `Switch user → ${u.name} (${u.roles[0]})`,
          group: "Users",
          icon: Users,
          run: () => switchUser(u),
        });
      }
    }
    // module management
    if (true) {
      out.push({
        id: "qa-modules",
        label: "Manage modules",
        group: "Quick actions",
        icon: Package,
        run: () => navigate("settings", { tab: "modules" }),
      });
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

  // Esc closes, handled by CommandDialog. Also support g+d style shortcuts.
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
          if (ev.key === "s") navigate("settings");
          window.removeEventListener("keydown", onKey);
        };
        window.addEventListener("keydown", onKey, { once: true });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate]);

  return (
    <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
      <CommandInput placeholder="Search actions, pages, tenants…" />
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
                  {Icon ? <Icon className="mr-2 h-4 w-4" /> : null}
                  <span className="flex-1">{a.label}</span>
                  {a.shortcut ? (
                    <kbd className="ml-2 rounded border bg-muted px-1.5 text-[10px]">{a.shortcut}</kbd>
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
            <Boxes className="mr-2 h-4 w-4" />
            Architecture overview
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
