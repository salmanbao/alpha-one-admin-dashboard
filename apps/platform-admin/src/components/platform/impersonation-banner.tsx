"use client";
import { useEffect, useState } from "react";
import { buildCrossAppHandoffUrl, getPropAdminBaseUrl } from "@pfaas/platform-core";
import { Copy, ShieldAlert } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

export function ImpersonationBanner() {
  const { isImpersonating, impersonationSession, endImpersonation, renewImpersonation, user } =
    usePlatform();
  const [remaining, setRemaining] = useState<number>(0);

  useEffect(() => {
    if (!isImpersonating || !impersonationSession) return;
    const tick = () =>
      setRemaining(Math.max(0, Math.round((impersonationSession.expires - Date.now()) / 1000)));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [isImpersonating, impersonationSession]);

  if (!isImpersonating || !impersonationSession) return null;

  const copyTenantConsoleLink = () => {
    const url = buildCrossAppHandoffUrl(getPropAdminBaseUrl(), {
      source: "platform-admin",
      tenantId: impersonationSession.tenantId,
      tenantName: impersonationSession.tenantName ?? impersonationSession.tenantId,
      actorName: user.name,
      actorRole: user.roles[0] ?? "super-admin",
      reason: "Platform Super-Admin View-As console inspection",
      readOnly: true,
      returnUrl: typeof window !== "undefined" ? window.location.href : undefined,
      expiresAt: new Date(impersonationSession.expires).toISOString(),
    });
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }
    toast({
      title: "Tenant console link copied",
      description: `Read-only handoff link for ${impersonationSession.tenantName ?? impersonationSession.tenantId} copied to clipboard.`,
    });
  };

  return (
    <div
      data-readonly-allow
      className="w-full border-b bg-amber-50/90 text-amber-900 dark:bg-amber-950/80 dark:text-amber-200 px-4 py-2 flex flex-wrap items-center gap-3 text-xs md:text-sm"
    >
      <ShieldAlert className="h-4 w-4 shrink-0" />
      <span className="font-medium">View-As session active — read-only.</span>
      <span className="text-xs opacity-80 tabular-nums">
        Tenant: {impersonationSession.tenantName ?? impersonationSession.tenantId}
        {impersonationSession.persona?.name ? ` · As ${impersonationSession.persona.name}` : ""} ·{" "}
        {remaining > 0 ? `${Math.floor(remaining / 60)}m ${remaining % 60}s left` : "expiring"}
      </span>
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          data-readonly-allow
          className="h-7 px-2.5 text-xs gap-1"
          onClick={copyTenantConsoleLink}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy Console Link
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-readonly-allow
          className="h-7 px-2 text-xs"
          onClick={renewImpersonation}
        >
          Renew
        </Button>
        <Button
          size="sm"
          variant="destructive"
          data-readonly-allow
          className="h-7 px-2 text-xs"
          onClick={endImpersonation}
        >
          End session
        </Button>
      </div>
    </div>
  );
}
