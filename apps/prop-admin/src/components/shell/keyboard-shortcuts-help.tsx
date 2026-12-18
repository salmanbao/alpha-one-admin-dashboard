"use client";

/**
 * PFaaS Platform — Keyboard Shortcuts Help
 *
 * Opens with `?` key. Shows all available keyboard shortcuts in a
 * clean overlay. Spec section 9 (shell features).
 *
 * This component is globally mounted via `AppShell`, so it also owns
 * the wiring of the `g <next-key>` navigation shortcuts and the `b`
 * sidebar toggle. (Command-menu.tsx only implements `g d` and `g s`;
 * we wire the remainder here to fix the documentation drift between
 * the help list and the actual handlers.)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import { resolveTermsInString } from "@/lib/platform/terminology";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Command, Search, Bell, Moon, Sun, ArrowLeft, Settings2, Keyboard } from "lucide-react";

interface Shortcut {
  keys: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  requiredModule?: string;
  requiredPermission?: string;
}

const SHORTCUTS: Shortcut[] = [
  { keys: "⌘ K", label: "Open command menu", icon: Command, group: "Global" },
  { keys: "/", label: "Open global search", icon: Search, group: "Global" },
  { keys: "?", label: "Show this help", icon: Keyboard, group: "Global" },
  { keys: "Esc", label: "Close dialog / menu", icon: ArrowLeft, group: "Global" },
  { keys: "G D", label: "Go to overview", icon: Command, group: "Navigation" },
  { keys: "G S", label: "Go to settings", icon: Settings2, group: "Navigation", requiredPermission: "settings.manage" },
  { keys: "G T", label: "Go to traders", icon: Command, group: "Navigation", requiredModule: "trading", requiredPermission: "trader.read" },
  { keys: "G A", label: "Go to analytics", icon: Command, group: "Navigation", requiredModule: "analytics", requiredPermission: "analytics.read" },
  { keys: "G P", label: "Go to payouts", icon: Command, group: "Navigation", requiredModule: "payouts", requiredPermission: "payout.read" },
  { keys: "G R", label: "Go to risk", icon: Command, group: "Navigation", requiredModule: "risk", requiredPermission: "risk.read" },
  { keys: "B", label: "Toggle sidebar (desktop)", icon: Command, group: "View" },
];

export function KeyboardShortcutsHelp() {
  const { navigate, sidebarCollapsed, setSidebarCollapsed, tenant, runtime, user } = usePlatform();
  const enabledModuleIds = useMemo(
    () => new Set(moduleRegistry.getEnabledModules(runtime).map((m) => m.manifest.id)),
    [runtime],
  );
  const canUseTarget = useCallback(
    (moduleId?: string, permission?: string) => {
      if (moduleId && !enabledModuleIds.has(moduleId)) return false;
      if (permission && !hasPermission(user, permission)) return false;
      return true;
    },
    [enabledModuleIds, user],
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "b" || e.key === "B") {
        const dialogOpen = document.querySelector("[role='dialog']");
        if (dialogOpen) return;
        e.preventDefault();
        setSidebarCollapsed(!sidebarCollapsed);
        return;
      }
      if (e.key === "g") {
        const onKey = (ev: KeyboardEvent) => {
          const next = ev.key.toLowerCase();
          if (next === "t" && canUseTarget("trading", "trader.read")) {
            ev.preventDefault();
            navigate("trading-traders");
          } else if (next === "a" && canUseTarget("analytics", "analytics.read")) {
            ev.preventDefault();
            navigate("analytics");
          } else if (next === "p" && canUseTarget("payouts", "payout.read")) {
            ev.preventDefault();
            navigate("payouts");
          } else if (next === "r" && canUseTarget("risk", "risk.read")) {
            ev.preventDefault();
            navigate("risk");
          }
          window.removeEventListener("keydown", onKey);
        };
        window.addEventListener("keydown", onKey);
        setTimeout(() => window.removeEventListener("keydown", onKey), 500);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate, sidebarCollapsed, setSidebarCollapsed, canUseTarget]);

  // Also expose a global to open it from the command menu
  useEffect(() => {
    (window as unknown as { __openShortcutsHelp?: () => void }).__openShortcutsHelp = () => setOpen(true);
    return () => { delete (window as unknown as { __openShortcutsHelp?: () => void }).__openShortcutsHelp; };
  }, []);

  const visibleShortcuts = SHORTCUTS.filter((s) =>
    canUseTarget(s.requiredModule, s.requiredPermission),
  );
  const grouped = visibleShortcuts.reduce((acc, s) => {
    if (!acc[s.group]) acc[s.group] = [];
    acc[s.group].push(s);
    return acc;
  }, {} as Record<string, Shortcut[]>);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-4 w-4" />
            Keyboard Shortcuts
          </DialogTitle>
          <DialogDescription>
            Use these shortcuts to navigate the platform faster. Press <kbd className="rounded border bg-muted px-1 text-[10px]">Esc</kbd> to close.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {Object.entries(grouped).map(([group, shortcuts]) => (
            <div key={group}>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">{group}</p>
              <div className="space-y-1.5">
                {shortcuts.map((s) => {
                  const Icon = s.icon;
                  return (
                    <div key={s.label} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/40">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="flex-1 text-sm text-foreground">{resolveTermsInString(s.label, tenant)}</span>
                      <kbd className="rounded border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {s.keys}
                      </kbd>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Tips</p>
          <ul className="mt-1 space-y-0.5">
            <li>• The command menu (⌘K) searches pages and actions permitted for your active role.</li>
            <li>• Global search (/) searches across {resolveTermsInString("traders", tenant).toLowerCase()}, accounts, {resolveTermsInString("payouts", tenant).toLowerCase()}, and queues.</li>
            <li>• Open the Role Workspace Guide anytime from the sidebar footer or ⌘K to review your role&apos;s workflows.</li>
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
