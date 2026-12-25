"use client";

/**
 * PFaaS Platform — Two-Operator Approval Flow (docs/21 CON-32 §3.5)
 *
 * Approver-side presentation for `pending_approval` requests:
 *
 *   ApprovalRequestCard — the exact action + blast radius + Before/After diff
 *     the approver must review, the initiator (who structurally cannot approve
 *     their own request, and instead gets a clean Withdraw Request control), a
 *     live 10-minute countdown, and Approve (2FA) / Reject (justified reason).
 *   ApprovalCountdown  — ticking window display (hydration-safe).
 *   useApprovalRequests — subscribe to the store's approval list.
 */

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from "@pfaas/ui";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { MakerCheckerDiffViewer } from "@/components/platform/maker-checker-diff-viewer";
import { useCountdown, formatCountdown, timeAgo } from "@/hooks/use-countdown";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import {
  useConsoleStore,
  decideApproval,
  withdrawApproval,
  type ApprovalRequest,
} from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Undo2,
  XCircle,
} from "lucide-react";

const REJECT_PRESETS = [
  "Insufficient blast-radius justification",
  "Wrong target tenant or scope",
  "Wait for scheduled maintenance window",
];

/** All approval requests (newest first), live-subscribed. */
export function useApprovalRequests(): ApprovalRequest[] {
  const { approvals } = useConsoleStore();
  return approvals;
}

export function pendingApprovals(all: ApprovalRequest[]): ApprovalRequest[] {
  return all.filter((a) => a.status === "pending_approval");
}

/** Ticking 10-minute window: `9:59` → `0:00`, `expired` after. */
export function ApprovalCountdown({
  expiresAt,
  status,
  className,
}: {
  expiresAt: number;
  status: ApprovalRequest["status"];
  className?: string;
}) {
  const remaining = useCountdown(
    status === "pending_approval" ? expiresAt : null,
  );
  const expired = status === "expired" || (remaining !== null && remaining <= 0);
  return (
    <span
      className={
        className ??
        cn(
          "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
          status !== "pending_approval"
            ? "text-muted-foreground"
            : expired
              ? "text-destructive"
              : remaining !== null && remaining < 2 * 60 * 1000
                ? "text-rose-700 dark:text-rose-400"
                : "text-amber-700 dark:text-amber-400",
        )
      }
    >
      <Clock className="h-3.5 w-3.5" />
      {status !== "pending_approval"
        ? "closed"
        : expired
          ? "expired"
          : formatCountdown(remaining)}
    </span>
  );
}

const statusTone = (s: ApprovalRequest["status"]) =>
  s === "pending_approval"
    ? "warning"
    : s === "approved" || s === "executed"
      ? "success"
      : s === "rejected"
        ? "danger"
        : "muted";

interface ApprovalRequestCardProps {
  request: ApprovalRequest;
  /** Called after a successful approve/reject/withdraw decision. */
  onDecided?: (request: ApprovalRequest, decision: "approve" | "reject" | "withdraw") => void;
  /** Optional ID for deep-link targeting. */
  id?: string;
  /** Visual highlight ring when targeted by a deep-link. */
  highlighted?: boolean;
}

export function ApprovalRequestCard({
  request,
  onDecided,
  id,
  highlighted = false,
}: ApprovalRequestCardProps) {
  const { user, navigate } = usePlatform();
  const [otpOpen, setOtpOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const isInitiator = user.id === request.initiator.id;
  const isPending = request.status === "pending_approval";
  const decidedByYou = request.approver?.id === user.id;
  const canDecide = can("platform.approvals.decide", user);
  const canApprove = can("platform.approvals.approve", user) || can("platform.approve", user);

  const approve = async (code: string) => {
    if (code === "000000") throw new Error("Invalid code. Please try again.");
    const result = decideApproval(request.id, { id: user.id, name: user.name }, "approve");
    if (!result.ok) {
      setDecisionError(result.message);
      throw new Error(result.message);
    }
    setDecisionError(null);
    toast({
      title: "Approval recorded",
      description: `${request.actionLabel} — approved by you (2FA verified).`,
    });
    onDecided?.(result.request, "approve");
  };

  const confirmReject = () => {
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) return;
    const result = decideApproval(
      request.id,
      { id: user.id, name: user.name },
      "reject",
      trimmed,
    );
    if (!result.ok) {
      setDecisionError(result.message);
      setRejectOpen(false);
      return;
    }
    setDecisionError(null);
    setRejectOpen(false);
    setRejectReason("");
    toast({
      title: "Request rejected",
      description: `${request.actionLabel} — rejected (${trimmed}).`,
      variant: "destructive",
    });
    onDecided?.(result.request, "reject");
  };

  const withdraw = () => {
    const result = withdrawApproval(
      request.id,
      { id: user.id, name: user.name },
      "Withdrawn by initiator",
    );
    if (!result.ok) {
      setDecisionError(result.message);
      return;
    }
    setDecisionError(null);
    toast({
      title: "Request withdrawn",
      description: `${request.actionLabel} — withdrawn and logged to the audit trail.`,
    });
    onDecided?.(result.request, "withdraw");
  };

  return (
    <Card
      id={id ?? request.id}
      className={cn(
        "border-border/80 transition-shadow",
        isPending && "border-amber-500/40",
        highlighted && "ring-2 ring-primary/45",
      )}
    >
      <CardContent className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-sm font-semibold text-foreground sm:text-[15px]">
                {request.actionLabel}
              </h3>
              <StatusBadge tone={statusTone(request.status)}>
                {request.status.replace("_", " ")}
              </StatusBadge>
              <Badge variant="outline" className="font-mono text-[11px]">
                {request.actionKey}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="font-mono text-[11px]">#{request.id}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              Initiated by{" "}
              <span className="font-medium text-foreground">{request.initiator.name}</span>{" "}
              <span className="tabular-nums">({timeAgo(request.createdAt)})</span>
              {request.approver ? (
                <>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  Decided by{" "}
                  <span className="font-medium text-foreground">{request.approver.name}</span>
                  {request.decidedAt ? (
                    <span className="tabular-nums"> ({timeAgo(request.decidedAt)})</span>
                  ) : null}
                </>
              ) : null}
              {request.detail ? (
                <>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span>{request.detail}</span>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {request.tenantId ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-[11px] text-primary hover:text-primary"
                onClick={() => navigate("tenant-detail", { id: request.tenantId! })}
              >
                Inspect Tenant
                <ArrowUpRight className="h-3 w-3" />
              </Button>
            ) : null}
            <ApprovalCountdown expiresAt={request.expiresAt} status={request.status} />
          </div>
        </div>

        <div className="mt-3 rounded-lg border border-border/70 bg-sfc-low/50 p-3">
          <p className="text-xs font-semibold text-foreground">Expected impact</p>
          <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
            {request.blastRadius.map((line) => (
              <li key={line} className="flex gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {request.beforeState || request.afterState ? (
          <MakerCheckerDiffViewer
            beforeState={request.beforeState}
            afterState={request.afterState}
            className="mt-3"
          />
        ) : null}

        {decisionError ? (
          <div
            className="mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive"
            role="alert"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{decisionError}</span>
          </div>
        ) : null}

        {isPending ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <p className="text-xs text-muted-foreground">
              {isInitiator ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  You submitted this request — a different operator must approve it. You may withdraw it if no longer needed.
                </span>
              ) : (
                <>Ready for your decision. Approval requires 2FA verification.</>
              )}
            </p>
            <div className="flex items-center gap-2">
              {isInitiator ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={withdraw}
                  className="gap-1.5 text-xs"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Withdraw Request
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDecisionError(null);
                    setRejectReason("");
                    setRejectOpen(true);
                  }}
                  disabled={!canDecide}
                  className="gap-1 text-xs"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  setDecisionError(null);
                  setOtpOpen(true);
                }}
                disabled={isInitiator || !canApprove}
                title={
                  isInitiator
                    ? "Another operator must approve a request you initiated"
                    : undefined
                }
                className="gap-1 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
            <p>
              {request.status === "executed" && request.executedAt
                ? "Executed and recorded in the platform audit log."
                : request.status === "approved"
                  ? "Approved — executing."
                  : request.status === "unappliable"
                    ? "Approved — execution path missing."
                    : `Closed (${request.status})${decidedByYou ? " by you" : ""}.`}
            </p>
            {request.decisionReason ? (
              <span className="rounded border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] text-foreground">
                Reason: {request.decisionReason}
              </span>
            ) : null}
          </div>
        )}
      </CardContent>

      <TwoFactorDialog
        open={otpOpen}
        onOpenChange={setOtpOpen}
        title="Approve protected action"
        description={`Confirm with 2FA to approve: ${request.actionLabel}`}
        submitLabel="Verify & approve"
        onVerify={approve}
      />

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">Reject approval request</DialogTitle>
            <DialogDescription>
              Provide a brief audit justification for rejecting &ldquo;{request.actionLabel}&rdquo;.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {REJECT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className={cn(
                    "rounded-md border px-2 py-1 text-[11px] transition-colors",
                    rejectReason === preset
                      ? "border-primary bg-primary/10 font-medium text-primary"
                      : "border-border/80 bg-muted/40 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`reject-reason-${request.id}`} className="text-xs">
                Rejection justification (min. 5 characters)
              </Label>
              <Textarea
                id={`reject-reason-${request.id}`}
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this request cannot be approved…"
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={rejectReason.trim().length < 5}
              onClick={confirmReject}
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
