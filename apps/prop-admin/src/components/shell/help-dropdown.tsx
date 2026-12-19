"use client";

/**
 * PFaaS Platform — Help Dropdown
 *
 * Spec section 9 (topbar) + §27 (drawer vs page). Single point of
 * help entry from the topbar: Architecture Overview, Keyboard
 * Shortcuts, What's New, Documentation, Contact Support, About.
 *
 * Import this in `topbar.tsx` after subagent 1's fixes land.
 * Usage: `<HelpDropdown />` — renders a single ghost icon button
 * with a LifeBuoy icon. No props; reads everything from
 * `usePlatform()` at render time.
 */

import {
  LifeBuoy,
  Keyboard,
  Sparkles,
  Boxes,
  MessageSquare,
  Info,
  Compass,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePlatform } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import { toast } from "@/hooks/use-toast";
import { openPropRoleGuide } from "./role-guide-sheet";

export function HelpDropdown() {
  const { navigate, runtime, tenant } = usePlatform();
  const canManageSettings = hasPermission(runtime.user, "settings.manage");
  // Filter Contact Support by support-module-enabled so firms without
  // the support module don't dead-end into a ForbiddenState.
  const supportEnabled = moduleRegistry
    .getEnabledModules(runtime)
    .some((m) => m.manifest.id === "support");

  const openHelpCenter = () => {
    navigate("help");
  };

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
    if (open) {
      open();
    } else {
      toast({
        title: "What's new",
        description: "Use the gift icon in the topbar to see recent updates.",
      });
    }
  };

  const openSupport = () => {
    if (!supportEnabled) {
      toast({
        title: "Support module not enabled",
        description: `${tenant.branding.name} doesn't have the Support module enabled. Contact your firm administrator.`,
        variant: "destructive",
      });
      return;
    }
    navigate("support-tickets");
  };

  const openSetupWizard = () => {
    if (typeof window === "undefined") return;
    const open = (window as unknown as { __openOnboardingWizard?: () => void }).__openOnboardingWizard;
    if (open) {
      open();
    } else {
      window.dispatchEvent(new CustomEvent("pfaas:open-onboarding"));
    }
  };

  const showAbout = () => {
    toast({
      title: tenant.branding.name,
      description: "Prop firm operations console.",
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Help"
          title="Help"
        >
          <LifeBuoy className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Help
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={openPropRoleGuide} className="gap-2">
          <Compass className="h-4 w-4" />
          <span>Role Workspace Guide</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={openHelpCenter}
          className="gap-2"
        >
          <Boxes className="h-4 w-4" />
          <span>Help &amp; Guides</span>
        </DropdownMenuItem>
        {canManageSettings ? (
          <DropdownMenuItem
            onClick={openSetupWizard}
            className="gap-2"
          >
            <Sparkles className="h-4 w-4" />
            <span>Firm Setup Wizard</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onClick={openKeyboardShortcuts}
          className="gap-2"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openKeyboardShortcuts();
            }
          }}
        >
          <Keyboard className="h-4 w-4" />
          <span className="flex-1">Keyboard Shortcuts</span>
          <kbd className="rounded border bg-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground">
            ?
          </kbd>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={openWhatsNew} className="gap-2">
          <Sparkles className="h-4 w-4" />
          <span>What&apos;s New</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={openSupport} className="gap-2">
          <MessageSquare className="h-4 w-4" />
          <span>Contact Support</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={showAbout} className="gap-2">
          <Info className="h-4 w-4" />
          <span>About</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
