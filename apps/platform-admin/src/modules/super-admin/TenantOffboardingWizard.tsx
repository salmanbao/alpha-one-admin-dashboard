"use client";

/**
 * Tenant Offboarding Wizard — P1-5.
 *
 * Guides an operator through tenant offboarding:
 *   - Retention choice (preserve data vs. purge after grace period)
 *   - Grace period selector (7 / 14 / 30 / 60 / 90 days)
 *   - Mandatory audit reason (min 8 chars)
 *   - Two-operator approval workflow (`initiateApproval` → Approval Center)
 */

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit, initiateApproval } from "@/lib/platform/console-store";
import { cn } from "@/lib/utils";
import { Loader2, Lock, TriangleAlert, ArrowRight } from "lucide-react";
import { mockAsync } from "@/lib/platform/async-mock";
import type { TenantContext } from "@/lib/platform/types";

type RetentionChoice = "preserve" | "purge";

export interface OffboardingFlowPayload {
  kind: "offboard";
  tenantId: string;
  tenantName: string;
  retention: RetentionChoice;
  gracePeriodDays: number;
  scheduledFor: string;
  reason: string;
  initiatedBy: string;
}

const GRACE_PERIOD_OPTIONS = [
  { value: 7, label: "7 days" },
  { value: 14, label: "14 days" },
  { value: 30, label: "30 days (Recommended)" },
  { value: 60, label: "60 days" },
  { value: 90, label: "90 days" },
];

export function TenantOffboardingWizard({
  tenantId,
  open,
  onOpenChange,
}: {
  tenantId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageTenants = !isReadOnlyRole && can("platform.tenants.manage", user);

  const tenants = useTenants();
  const tenant: TenantContext | undefined = tenants.find((t) => t.id === tenantId);

  const [retention, setRetention] = useState<RetentionChoice>("preserve");
  const [gracePeriodDays, setGracePeriodDays] = useState<number>(30);
  const [reason, setReason] = useState<string>("");
  const [approvalPending, setApprovalPending] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    // Reset wizard state whenever the dialog opens/closes or targets a different tenant.
    setRetention("preserve");
    setGracePeriodDays(30);
    setReason("");
    setApprovalPending(false);
    setSubmitting(false);
    if (open) setNowMs(Date.now());
  }, [open, tenantId]);

  if (!tenant) {
    return null;
  }

  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= 8;
  const scheduledDate = new Date((nowMs ?? 0) + gracePeriodDays * 86_400_000);
  const formattedScheduledDate =
    nowMs !== null
      ? scheduledDate.toLocaleDateString("en-US", {
          timeZone: "UTC",
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : `${gracePeriodDays}d from approval`;

  const handleInitiate = async () => {
    if (!canManageTenants) {
      toast({
        title: "Permission required",
        description: "Offboarding requires platform.tenants.manage and a non-read-only role.",
        variant: "destructive",
      });
      return;
    }
    if (!reasonValid) {
      toast({
        title: "Reason required",
        description: "Provide an audit reason of at least 8 characters.",
        variant: "destructive",
      });
      return;
    }

    const effectiveScheduledDate = new Date(Date.now() + gracePeriodDays * 86_400_000);
    setSubmitting(true);
    try {
      const payload: OffboardingFlowPayload = {
        kind: "offboard",
        tenantId: tenant.id,
        tenantName: tenant.name,
        retention,
        gracePeriodDays,
        scheduledFor: effectiveScheduledDate.toISOString(),
        reason: trimmedReason,
        initiatedBy: user.name,
      };

      const request = await mockAsync(
        () =>
          initiateApproval({
            actionKey: `tenant.offboard.${tenant.id}`,
            actionLabel: `Offboard tenant ${tenant.name}`,
            blastRadius: [
              `${tenant.name} scheduled for ${retention === "purge" ? "purge" : "archive"} on ${effectiveScheduledDate.toLocaleDateString("en-US", { timeZone: "UTC" })}`,
              "Trader access, purchases, and payouts suspended upon approval",
              `Reason logged: ${trimmedReason}`,
            ],
            initiator: { id: user.id, name: user.name },
            tenantId: tenant.id,
            detail: `retention=${retention}, gracePeriod=${gracePeriodDays}d, scheduledFor=${effectiveScheduledDate.toISOString().slice(0, 10)}, reason="${trimmedReason}"`,
            payload,
          }),
        { delayMs: 150 },
      );

      recordAudit({
        actor: user.name,
        action: "tenant.offboarding_initiated",
        target: tenant.id,
        tenantId: tenant.id,
        severity: retention === "purge" ? "critical" : "warning",
        detail: `Initiated offboarding for ${tenant.name} (${retention}, ${gracePeriodDays}d grace): ${trimmedReason}`,
      });

      if (request?.id) {
        setApprovalPending(true);
        toast({
          title: "Offboarding pending two-operator approval",
          description: `${tenant.name} awaits a second operator's decision in Approval Center.`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TriangleAlert className="h-4 w-4 text-destructive" />
            Offboard Tenant — {tenant.name}
          </DialogTitle>
          <DialogDescription>
            Initiates a two-operator approval workflow to place {tenant.name} into offboarding, revoke live access, and schedule final retention handling.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {!canManageTenants ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Read-only role — initiating tenant offboarding requires{" "}
              <code className="font-mono">platform.tenants.manage</code>.
            </div>
          ) : null}

          <div className="space-y-2">
            <Label className="text-xs font-medium">Data retention policy</Label>
            <div className="grid gap-2">
              <button
                type="button"
                aria-pressed={retention === "preserve"}
                onClick={() => setRetention("preserve")}
                className={cn(
                  "rounded-md border px-3 py-2.5 text-start transition-colors",
                  retention === "preserve"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <p className="text-xs font-medium text-foreground">
                  Preserve archive after grace period
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Tenant access ends; ledger, audit, and KYC archives remain restorable.
                </p>
              </button>
              <button
                type="button"
                aria-pressed={retention === "purge"}
                onClick={() => setRetention("purge")}
                className={cn(
                  "rounded-md border px-3 py-2.5 text-start transition-colors",
                  retention === "purge"
                    ? "border-destructive bg-destructive/5"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <p className="text-xs font-medium text-foreground">
                  Schedule permanent purge after grace period
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  All tenant configuration and trader data will be permanently purged on {formattedScheduledDate}.
                </p>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-medium">Restore grace period</Label>
            <div className="flex flex-wrap gap-1.5">
              {GRACE_PERIOD_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  size="sm"
                  variant={gracePeriodDays === opt.value ? "default" : "outline"}
                  className="h-7 text-xs whitespace-nowrap"
                  onClick={() => setGracePeriodDays(opt.value)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="offboarding-reason" className="text-xs font-medium">
              Reason (required — min 8 characters, recorded in audit log)
            </Label>
            <Textarea
              id="offboarding-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Contract non-renewal per MSA clause 14.2"
              rows={3}
              className="text-sm"
            />
            {trimmedReason.length > 0 && !reasonValid ? (
              <p className="text-xs text-destructive">
                Enter at least 8 characters ({8 - trimmedReason.length} more needed).
              </p>
            ) : null}
          </div>

          {approvalPending ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs space-y-2">
              <p className="font-medium text-foreground">
                Pending two-operator approval for {tenant.name}
              </p>
              <p className="text-muted-foreground">
                Once a second operator approves in the Approval Center, {tenant.name} moves to offboarding status with purge/archive scheduled for {formattedScheduledDate}.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => {
                  onOpenChange(false);
                  navigate("approval-center");
                }}
              >
                Open Approval Center <ArrowRight className="ms-1 h-3 w-3 rtl:rotate-180" />
              </Button>
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleInitiate}
            disabled={!canManageTenants || !reasonValid || submitting || approvalPending}
          >
            {submitting ? (
              <>
                <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
                Submitting…
              </>
            ) : approvalPending ? (
              "Approval requested"
            ) : (
              "Initiate offboarding"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}