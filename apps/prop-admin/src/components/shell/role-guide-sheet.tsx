"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  ShieldAlert,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { usePlatform, useUserSwitcher } from "@/lib/platform/platform-context";
import { demoSwitchersEnabled } from "@/lib/platform/demo-switchers";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getPropRoleWorkspaceProfile,
  resolvePropRoleId,
} from "@/lib/platform/prop-role-workspace";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { users } from "@/lib/platform/mock-data";
import { formatRoleLabel } from "./topbar-helpers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";

export function openPropRoleGuide(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("pfaas:open-prop-role-guide"));
  }
}

export function PropRoleGuideSheet() {
  const { user, tenant, runtime, navigate } = usePlatform();
  const { switchUser } = useUserSwitcher();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("pfaas:open-prop-role-guide", handler);
    return () => window.removeEventListener("pfaas:open-prop-role-guide", handler);
  }, []);

  const roleId = resolvePropRoleId(user.roles[0]);
  const profile = getPropRoleWorkspaceProfile(roleId);

  const permittedTasks = profile.quickTasks.filter((task) => {
    const modOk =
      !task.requiredModule ||
      tenant.id === "platform" ||
      runtime.enabledModules.includes(task.requiredModule);
    const permOk = !task.requiredPermission || hasPermission(user, task.requiredPermission);
    return modOk && permOk;
  });

  // One representative persona per distinct role for quick previewing
  const rolePersonas = (() => {
    const seen = new Set<string>();
    const out: (typeof users)[number][] = [];
    // Prefer personas belonging to the active tenant first
    const ordered = [
      ...users.filter((u) => u.tenantId === tenant.id),
      ...users.filter((u) => u.tenantId !== tenant.id),
    ];
    for (const u of ordered) {
      const r = u.roles[0] ?? "prop-admin";
      if (!seen.has(r)) {
        seen.add(r);
        out.push(u);
      }
    }
    return out;
  })();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4 text-left">
          <div className="flex items-center gap-2 pr-6">
            <Compass className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base">Role Workspace Guide</SheetTitle>
          </div>
          <SheetDescription className="text-xs">
            Signed in as <span className="font-medium text-foreground">{user.name}</span> ·{" "}
            <span className="font-medium text-foreground">{profile.label}</span> at{" "}
            {tenant.branding.name}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="rounded-lg border bg-muted/30 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">{profile.label}</span>
              <Badge variant="secondary" className="text-[10px] font-medium">
                {profile.accessScope}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {resolveTermsInString(profile.summary, tenant)}
            </p>
          </div>

          {permittedTasks.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-muted-foreground">
                Your core daily workflows
              </h3>
              <div className="space-y-1.5">
                {permittedTasks.map((task) => (
                  <button
                    key={task.viewId}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(task.viewId, task.params);
                    }}
                    className="flex w-full items-start justify-between gap-3 rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">
                        {resolveTermsInString(task.label, tenant)}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                        {resolveTermsInString(task.description, tenant)}
                      </p>
                    </div>
                    <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              What you can do
            </h3>
            <ul className="space-y-1.5 text-xs text-foreground">
              {profile.canDo.map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="leading-snug">{resolveTermsInString(line, tenant)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Guardrails &amp; handoffs
            </h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {profile.guardrails.map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="leading-snug">{resolveTermsInString(line, tenant)}</span>
                </li>
              ))}
            </ul>
          </div>

          {demoSwitchersEnabled ? (
            <div className="space-y-2 border-t pt-4">
              <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <UserCog className="h-3.5 w-3.5 text-primary" />
                Preview another firm role
              </h3>
              <div className="grid grid-cols-1 gap-1.5">
                {rolePersonas.map((persona) => {
                  const isCurrent = persona.id === user.id;
                  return (
                    <Button
                      key={persona.id}
                      type="button"
                      variant={isCurrent ? "secondary" : "outline"}
                      size="sm"
                      disabled={isCurrent}
                      className="h-auto justify-between px-3 py-2 text-left text-xs"
                      onClick={() => {
                        switchUser(persona);
                        setOpen(false);
                        toast({
                          title: `Switched role to ${formatRoleLabel(persona.roles[0])}`,
                          description: `Now viewing workspace as ${persona.name}.`,
                        });
                      }}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-foreground">
                          {formatRoleLabel(persona.roles[0])}
                        </span>
                        <span className="text-muted-foreground"> · {persona.name}</span>
                      </span>
                      {isCurrent ? (
                        <Badge variant="outline" className="text-[10px]">
                          Active
                        </Badge>
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
