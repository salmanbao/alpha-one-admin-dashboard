"use client";

/**
 * Approval Center — Two-operator (Maker-Checker) approval queue for high-impact actions.
 *
 * Separates pending requests into "Ready for My Decision" vs "Awaiting a Peer"
 * so Super Admins and Security Officers immediately know which requests they
 * can act on right now without hitting self-approval blocks.
 */

import { useState, useEffect, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@pfaas/ui";
import {
  ApprovalRequestCard,
  useApprovalRequests,
} from "@/components/platform/approval-flow";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import {
  initiateApproval,
  useConsoleStore,
} from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { classifyApprovalForOperator } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  UserCheck,
  Users,
} from "lucide-react";

const ACTION_PRESETS = [
  {
    id: "tenant.terminate",
    actionKey: "tenant.terminate",
    actionLabel: "Terminate tenant Gamma Futures",
    blastRadius: [
      "All 8 traders permanently lose access",
      "2 funded accounts ($46k) are closed out at market",
      "Data export window: 72 hours, then purged",
    ],
    detail: "Runbook TEN-09 · abuse investigation AB-131",
  },
  {
    id: "control.platform_halt",
    actionKey: "control.platform_halt",
    actionLabel: "Platform halt (all tenants)",
    blastRadius: [
      "All trading halts across every tenant",
      "Payouts, evaluations, and API access stop",
      "Estimated blast radius: $1.4M monthly volume",
    ],
    detail: "Incident ladder rung 3 · OPS-11",
  },
  {
    id: "control.flag_kill_switches",
    actionKey: "control.flag_kill_switches",
    actionLabel: "Kill-switch: disable auto_payout flag fleet-wide",
    blastRadius: ["Payout automation halts for all tenants", "Manual payouts unaffected"],
    detail: "Flag rollback of v1.8.2",
  },
  {
    id: "custom",
    actionKey: "control.custom_escalation",
    actionLabel: "",
    blastRadius: [],
    detail: "",
  },
];

type ApprovalTab = "all_pending" | "ready_for_me" | "awaiting_peer" | "history";

export function ApprovalCenterPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { user, router } = usePlatform();
  const store = useConsoleStore();
  const approvals = useApprovalRequests();

  const [activeTab, setActiveTab] = useState<ApprovalTab>("all_pending");

  // Initiate Two-Operator Approval Request dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>(ACTION_PRESETS[0].id);
  const [actionKey, setActionKey] = useState<string>(ACTION_PRESETS[0].actionKey);
  const [actionLabel, setActionLabel] = useState<string>(ACTION_PRESETS[0].actionLabel);
  const [blastRadiusText, setBlastRadiusText] = useState<string>(
    ACTION_PRESETS[0].blastRadius.join("\n"),
  );
  const [detail, setDetail] = useState<string>(ACTION_PRESETS[0].detail);

  const deepLinkRequestId =
    router.params.request ??
    (typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("request")
      : null);

  useEffect(() => {
    if (deepLinkRequestId) {
      const request = approvals.find((a) => a.id === deepLinkRequestId);
      if (request) {
        const element = document.getElementById(`approval-${deepLinkRequestId}`);
        element?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [deepLinkRequestId, approvals]);

  const { pending, readyForMe, awaitingPeer, closed, expiringSoon } = useMemo(() => {
    const pendingList = approvals.filter((a) => a.status === "pending_approval");
    const closedList = approvals.filter((a) => a.status !== "pending_approval");
    const ready = pendingList.filter(
      (a) => classifyApprovalForOperator(a, user.id) === "ready_for_me",
    );
    const waiting = pendingList.filter(
      (a) => classifyApprovalForOperator(a, user.id) === "awaiting_peer",
    );
    const urgent = pendingList.filter((a) => a.expiresAt - Date.now() < 2 * 60 * 1000);
    return {
      pending: pendingList,
      readyForMe: ready,
      awaitingPeer: waiting,
      closed: closedList,
      expiringSoon: urgent,
    };
  }, [approvals, user.id]);

  const displayedItems = useMemo(() => {
    switch (activeTab) {
      case "ready_for_me":
        return readyForMe;
      case "awaiting_peer":
        return awaitingPeer;
      case "history":
        return closed;
      case "all_pending":
      default:
        return pending;
    }
  }, [activeTab, readyForMe, awaitingPeer, closed, pending]);

  const approvedCount = store.audit.filter(
    (a) => a.action === "console.escalation_approved",
  ).length;

  const applyPreset = (id: string) => {
    setPresetId(id);
    const preset = ACTION_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActionKey(preset.actionKey);
    setActionLabel(preset.actionLabel);
    setBlastRadiusText(preset.blastRadius.join("\n"));
    setDetail(preset.detail);
  };

  const openNewApprovalDialog = () => {
    applyPreset(ACTION_PRESETS[0].id);
    setNewOpen(true);
  };

  const handleSubmitApproval = () => {
    const trimmedLabel = actionLabel.trim();
    const trimmedKey = actionKey.trim();
    const blastLines = blastRadiusText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (!trimmedLabel || !trimmedKey) {
      toast({
        title: "Action details required",
        description: "Provide an action key and target description.",
        variant: "destructive",
      });
      return;
    }
    if (blastLines.length === 0) {
      toast({
        title: "Expected impact required",
        description: "List at least one expected impact item.",
        variant: "destructive",
      });
      return;
    }

    setNewOpen(false);
    setOtpOpen(true);
  };

  const executeInitiatedApproval = (code: string) => {
    if (code === "000000") throw new Error("Invalid code. Please try again.");
    const trimmedLabel = actionLabel.trim();
    const trimmedKey = actionKey.trim();
    const blastLines = blastRadiusText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const request = initiateApproval({
      actionKey: trimmedKey,
      actionLabel: trimmedLabel,
      blastRadius: blastLines,
      detail: detail.trim() || "Operator-initiated dual-control escalation",
      initiator: { id: user.id, name: user.name },
      origin: "production",
    });

    toast({
      title: "Approval request submitted",
      description: `${request.actionLabel} is queued — another operator must verify with 2FA within 10 minutes.`,
    });
    setActiveTab("awaiting_peer");
  };

  return (
    <Page>
      <PageHeader
        title="Approval Center"
        description="Dual-control review queue for high-impact actions requiring sign-off from a second operator."
        icon={ShieldCheck}
        actions={
          <Button size="sm" onClick={openNewApprovalDialog}>
            <Plus className="me-1.5 h-4 w-4" /> New Request
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading approvals…"
        >
          {/* Role-aware KPI strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Ready for Your Review"
              value={readyForMe.length}
              icon={UserCheck}
              tone={readyForMe.length > 0 ? "warning" : "positive"}
              onClick={() => setActiveTab("ready_for_me")}
            />
            <MetricCard
              label="Awaiting a Peer"
              value={awaitingPeer.length}
              icon={Users}
              tone={awaitingPeer.length > 0 ? "default" : "positive"}
              onClick={() => setActiveTab("awaiting_peer")}
            />
            <MetricCard
              label="Expiring Under 2 min"
              value={expiringSoon.length}
              icon={AlertTriangle}
              tone={expiringSoon.length > 0 ? "negative" : "positive"}
              onClick={() => setActiveTab("all_pending")}
            />
            <MetricCard
              label="Approved & Executed"
              value={approvedCount}
              icon={CheckCircle2}
              tone="positive"
              onClick={() => setActiveTab("history")}
            />
          </div>

          {/* Clear 3-step Maker-Checker workflow strip */}
          <div className="grid gap-3 rounded-lg border bg-card/60 p-3.5 text-xs sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-semibold text-foreground">
                1
              </span>
              <div>
                <p className="font-medium text-foreground">Submit Request</p>
                <p className="mt-0.5 text-muted-foreground">
                  An operator submits the action and expected impact.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-semibold text-foreground">
                2
              </span>
              <div>
                <p className="font-medium text-foreground">Peer Reviews &amp; Verifies 2FA</p>
                <p className="mt-0.5 text-muted-foreground">
                  A different operator approves or rejects within 10 minutes.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-semibold text-foreground">
                3
              </span>
              <div>
                <p className="font-medium text-foreground">Executed &amp; Logged</p>
                <p className="mt-0.5 text-muted-foreground">
                  Approved changes execute immediately and write an immutable audit entry.
                </p>
              </div>
            </div>
          </div>

          {/* Segmented queue filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
              {(
                [
                  { id: "all_pending", label: `All Pending (${pending.length})` },
                  { id: "ready_for_me", label: `Ready for Me (${readyForMe.length})` },
                  { id: "awaiting_peer", label: `Awaiting Peer (${awaitingPeer.length})` },
                  { id: "history", label: `History (${closed.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "rounded px-2.5 py-1.5 transition-colors tabular-nums",
                    activeTab === tab.id
                      ? "bg-background font-medium text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{user.name}</span>
            </span>
          </div>

          {/* Helpful peer-review note when user initiated items */}
          {awaitingPeer.length > 0 && (activeTab === "awaiting_peer" || activeTab === "all_pending") ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-50/40 px-3.5 py-2.5 text-xs text-muted-foreground dark:bg-amber-950/15">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  You initiated{" "}
                  <span className="font-medium text-foreground">
                    {awaitingPeer.length} pending request{awaitingPeer.length === 1 ? "" : "s"}
                  </span>
                  . Another Super Admin or Security Officer must approve to complete dual control.
                </span>
              </div>
            </div>
          ) : null}

          {/* Filtered approval list */}
          {displayedItems.length === 0 ? (
            <EmptyState
              title={
                activeTab === "ready_for_me"
                  ? "Nothing waiting on you"
                  : activeTab === "awaiting_peer"
                    ? "No requests awaiting a peer"
                    : activeTab === "history"
                      ? "No closed requests yet"
                      : "All clear"
              }
              description={
                activeTab === "ready_for_me"
                  ? awaitingPeer.length > 0
                    ? `You have ${awaitingPeer.length} request(s) you initiated that require another operator's approval.`
                    : "No pending requests from other operators need your decision right now."
                  : activeTab === "awaiting_peer"
                    ? "Requests you submit for peer verification will appear here until approved or expired."
                    : activeTab === "history"
                      ? "Approved, rejected, and expired requests will be archived here."
                      : "No pending dual-control requests. High-impact actions appear here whenever a second operator's review is required."
              }
              icon={CheckCircle2}
              hint={
                activeTab === "all_pending"
                  ? "Use “New Request” to submit a high-impact action for peer approval."
                  : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              {displayedItems.map((req) => (
                <ApprovalRequestCard
                  key={req.id}
                  id={`approval-${req.id}`}
                  request={req}
                  onDecided={(r, decision) => {
                    if (decision === "reject") {
                      toast({
                        title: "Request rejected",
                        description: `${r.actionLabel} — rejection recorded in the audit trail.`,
                        variant: "destructive",
                      });
                    }
                  }}
                />
              ))}
            </div>
          )}

          {/* Initiate Two-Operator Approval Request Dialog */}
          <Dialog open={newOpen} onOpenChange={setNewOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>New Two-Operator Approval Request</DialogTitle>
                <DialogDescription>
                  Another Super Admin or Security Officer must confirm this action with 2FA within 10 minutes.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Action preset</Label>
                  <Select value={presetId} onValueChange={applyPreset}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tenant.terminate">Tenant Termination (Runbook TEN-09)</SelectItem>
                      <SelectItem value="control.platform_halt">Global Platform Halt (OPS-11)</SelectItem>
                      <SelectItem value="control.flag_kill_switches">Fleet Feature Flag Kill-Switch</SelectItem>
                      <SelectItem value="custom">Custom Escalation Action</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ap-key" className="text-xs">Action key</Label>
                    <Input
                      id="ap-key"
                      value={actionKey}
                      onChange={(e) => setActionKey(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ap-label" className="text-xs">Action &amp; target summary</Label>
                    <Input
                      id="ap-label"
                      value={actionLabel}
                      onChange={(e) => setActionLabel(e.target.value)}
                      placeholder="Describe target tenant or system"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ap-blast" className="text-xs">Expected impact (one per line)</Label>
                  <Textarea
                    id="ap-blast"
                    rows={3}
                    value={blastRadiusText}
                    onChange={(e) => setBlastRadiusText(e.target.value)}
                    placeholder="List exact user, funding, or uptime impacts…"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ap-detail" className="text-xs">Runbook / incident reference</Label>
                  <Input
                    id="ap-detail"
                    value={detail}
                    onChange={(e) => setDetail(e.target.value)}
                    placeholder="e.g. Incident INC-418 · Runbook OPS-11"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setNewOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleSubmitApproval}
                  disabled={!actionLabel.trim() || !actionKey.trim()}
                >
                  Continue to 2FA
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <TwoFactorDialog
            open={otpOpen}
            onOpenChange={setOtpOpen}
            title="Confirm dual-control initiation"
            description={`Enter your 2FA code to queue "${actionLabel.trim() || actionKey.trim()}" for peer approval.`}
            submitLabel="Verify & submit request"
            onVerify={executeInitiatedApproval}
          />
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
