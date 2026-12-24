"use client";

/**
 * Role & Access Guide Sheet — gives Super Admin and every sub-role instant,
 * plain-English clarity on what they own, what requires escalation or 2FA,
 * quick links to their top daily workflows, and easy role preview switching.
 */

import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { users } from "@/lib/platform/mock-data";
import {
  ROLE_WORKSPACE_PROFILES,
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
  type PlatformRoleId,
} from "@/lib/platform/role-workspace";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const ROLE_GUIDE_EVENT = "pfaas:open-role-guide";

/** Open the Role & Access Guide sheet from anywhere in Platform Admin. */
export function openRoleGuideSheet() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ROLE_GUIDE_EVENT));
  }
}

export function RoleGuideSheetHost() {
  const { user, navigate } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(ROLE_GUIDE_EVENT, onOpen);
    return () => window.removeEventListener(ROLE_GUIDE_EVENT, onOpen);
  }, []);

  const activeRoleId = resolvePlatformRoleId(user);
  const profile = getRoleWorkspaceProfile(user);
  const superAdminPersonas = users.filter((u) => u.application === "super-admin");

  const handleJump = (viewId: string) => {
    navigate(viewId);
    setOpen(false);
  };

  const handleSwitchPersona = (target: (typeof superAdminPersonas)[number]) => {
    const nextProfile = ROLE_WORKSPACE_PROFILES[resolvePlatformRoleId(target)];
    switchUser(target);
    navigate("super-overview");
    toast({
      title: `Now viewing as ${target.name} (${nextProfile.title})`,
      description: `${nextProfile.accessLevel} · Workspace and navigation updated.`,
    });
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="flex w-full flex-col p-0 sm:max-w-lg"
        data-readonly-allow
      >
        <SheetHeader className="border-b px-5 py-4 text-start">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Compass className="h-3.5 w-3.5 text-primary" />
            <span>Role &amp; Access Guide</span>
            <span aria-hidden="true">·</span>
            <span>{profile.accessLevel}</span>
          </div>
          <SheetTitle className="text-lg font-semibold tracking-tight">
            {profile.title} Workspace
          </SheetTitle>
          <SheetDescription className="text-xs leading-relaxed">
            Signed in as <strong className="font-medium text-foreground">{user.name}</strong> ({user.email}).{" "}
            {profile.mission}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Top Daily Workflows */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-foreground">
              Your Primary Workflows
            </h3>
            <div className="grid grid-cols-1 gap-2">
              {profile.shortcuts.map((sc) => (
                <button
                  key={sc.viewId}
                  type="button"
                  onClick={() => handleJump(sc.viewId)}
                  className="group flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-card px-3.5 py-2.5 text-start transition-colors hover:border-primary/40 hover:bg-muted/40"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground group-hover:text-primary">
                      {sc.label}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {sc.description}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </button>
              ))}
            </div>
          </section>

          {/* What you can do */}
          <section className="space-y-2 border-t border-border/60 pt-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              What this role manages
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
              {profile.canDo.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-600/70" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Guardrails & Escalations */}
          <section className="space-y-2 border-t border-border/60 pt-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              Guardrails &amp; escalation boundaries
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
              {profile.boundaries.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-600/70" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Switch / Preview Another Platform Role */}
          <section className="space-y-2.5 border-t border-border/60 pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <UserCheck className="h-3.5 w-3.5 text-primary" />
                Switch Role Perspective
              </h3>
              <span className="text-[11px] text-muted-foreground">
                {superAdminPersonas.length} operators
              </span>
            </div>
            <div className="space-y-1.5">
              {superAdminPersonas.map((persona) => {
                const pRoleId: PlatformRoleId = resolvePlatformRoleId(persona);
                const pProfile = ROLE_WORKSPACE_PROFILES[pRoleId];
                const isCurrent = persona.id === user.id;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => handleSwitchPersona(persona)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-start transition-colors",
                      isCurrent
                        ? "border-primary/40 bg-primary/5"
                        : "border-border/70 bg-card hover:bg-muted/50",
                    )}
                  >
                    <Avatar className="h-7 w-7 shrink-0">
                      {persona.avatarUrl ? (
                        <AvatarImage src={persona.avatarUrl} alt={persona.name} className="object-cover" />
                      ) : null}
                      <AvatarFallback className="text-[10px] font-semibold">
                        {persona.initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {persona.name}
                        <span className="font-normal text-muted-foreground"> · {pProfile.title}</span>
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {pProfile.accessLevel} · {pProfile.badgeLabel}
                      </p>
                    </div>
                    {isCurrent ? (
                      <Check className="h-4 w-4 shrink-0 text-primary" />
                    ) : (
                      <span className="text-[11px] font-medium text-primary">Switch</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-5 py-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setOpen(false);
                navigate("user-guide");
              }}
            >
              <BookOpen className="me-1.5 h-3.5 w-3.5" />
              Full User Guide (147 Views)
            </Button>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Role: <strong className="font-medium text-foreground">{activeRoleId}</strong>
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
            Close Guide
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
