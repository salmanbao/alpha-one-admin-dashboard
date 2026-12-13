"use client";

/**
 * Approval Center (docs/21 CON-32)
 *
 * Two-operator approval queue for the nuclear set (tenant suspend/
 * terminate, platform halt, relay pause, flag kill-switches).
 *
 * Phase B: fully wired to the console store — pending requests show the
 * exact action + blast radius, a live 10-minute countdown, and 2FA-gated
 * Approve/Reject. Self-approval is structurally denied: the Approve
 * button is disabled for the initiator, and the store returns a 403-shaped
 * error even if that guard were bypassed. Requests initiated from the
 * safety screens (Phase C) land here.
 */

import { useState, useEffect } from "react";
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
import {
  initiateApproval,
  useConsoleStore,
} from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import { ShieldCheck, Clock, CheckCircle2, XCircle, AlertTriangle, Plus } from "lucide-react";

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

  // Initiate Two-Operator Approval Request dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>(ACTION_PRESETS[0].id);
  const [actionKey, setActionKey] = useState<string>(ACTION_PRESETS[0].actionKey);
  const [actionLabel, setActionLabel] = useState<string>(ACTION_PRESETS[0].actionLabel);
  const [blastRadiusText, setBlastRadiusText] = useState<string>(ACTION_PRESETS[0].blastRadius.join("\n"));
  const [detail, setDetail] = useState<string>(ACTION_PRESETS[0].detail);

  const deepLinkRequestId =
    router.params.request ??
    (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("request") : null);

  useEffect(() => {
    if (deepLinkRequestId) {
      const request = approvals.find((a) => a.id === deepLinkRequestId);
      if (request) {
        const element = document.getElementById(`approval-${deepLinkRequestId}`);
        element?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [deepLinkRequestId, approvals]);

  const pending = approvals.filter((a) => a.status === "pending_approval");
  const closed = approvals.filter((a) => a.status !== "pending_approval");
  const expiringSoon = pending.filter((a) => a.expiresAt - Date.now() < 2 * 60 * 1000);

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
      toast({ title: "Action details required", description: "Provide an action key and target description.", variant: "destructive" });
      return;
    }
    if (blastLines.length === 0) {
      toast({ title: "Blast radius required", description: "List at least one expected impact item.", variant: "destructive" });
      return;
    }

    const request = initiateApproval({
      actionKey: trimmedKey,
      actionLabel: trimmedLabel,
      blastRadius: blastLines,
      detail: detail.trim() || "Operator-initiated dual-control escalation",
      initiator: { id: user.id, name: user.name },
      origin: "production",
    });

    toast({
      title: "Approval request initiated",
      description: `${request.actionLabel} queued — requires a second operator's 2FA sign-off within 10 minutes.`,
    });
    setNewOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Approval Center"
        description="Two-operator approval queue for high-impact actions. Operator A initiates (2FA) → operator B approves (2FA, 10-min window) → executes. Self-approval is structurally blocked."
        icon={ShieldCheck}
        actions={
          <Button size="sm" onClick={openNewApprovalDialog}>
            <Plus className="mr-1 h-4 w-4" /> New Approval Request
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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Pending" value={pending.length} icon={Clock} tone={pending.length > 0 ? "warning" : "positive"} />
          <MetricCard label="Expiring < 2 min" value={expiringSoon.length} icon={AlertTriangle} tone={expiringSoon.length > 0 ? "negative" : "positive"} />
          <MetricCard label="Approved / executed" value={store.audit.filter((a) => a.action === "console.escalation_approved").length} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Rejected" value={store.audit.filter((a) => a.action === "console.escalation_rejected").length} icon={XCircle} />
        </div>

        {/* ── Pending queue ─────────────────────────────────────── */}
        {pending.length === 0 ? (
          <EmptyState
            title="All clear"
            description="No approvals pending. High-impact actions land here the moment a second operator's review is required."
            icon={CheckCircle2}
            hint="Use “New Approval Request” to initiate a dual-control escalation."
          />
        ) : (
          <div className="space-y-3">
            {pending.map((req) => (
              <ApprovalRequestCard
                key={req.id}
                id={`approval-${req.id}`}
                request={req}
                onDecided={(r, decision) => {
                  if (decision === "reject") {
                    toast({
                      title: "Rejected",
                      description: `${r.actionLabel} — rejection recorded in the audit trail.`,
                      variant: "destructive",
                    });
                  }
                }}
              />
            ))}
          </div>
        )}

        {/* ── Closed history ────────────────────────────────────── */}
        {closed.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Recently closed
            </p>
            {closed.map((req) => (
              <ApprovalRequestCard key={req.id} request={req} />
            ))}
          </div>
        ) : null}

        {/* Self-approval rule */}
        <div className="rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
          <p className="font-medium text-foreground">Two-operator approval</p>
          <p className="mt-1">
            The approval token names the initiator — a self-approval is rejected as a 403, not a
            warning. Every decision requires the approver&apos;s 2FA and is permanently logged in the
            platform audit trail (actor, target, blast radius, timestamp). Pending requests expire
            10 minutes after initiation.
          </p>
        </div>

        {/* Initiate Two-Operator Approval Request Dialog */}
        <Dialog open={newOpen} onOpenChange={setNewOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Initiate Two-Operator Approval Request</DialogTitle>
              <DialogDescription>
                Submitted requests require independent 2FA sign-off by another platform super-admin within 10 minutes.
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
                  <Label htmlFor="ap-label" className="text-xs">Action &amp; target label</Label>
                  <Input
                    id="ap-label"
                    value={actionLabel}
                    onChange={(e) => setActionLabel(e.target.value)}
                    placeholder="Describe target tenant or system"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ap-blast" className="text-xs">Blast radius items (one per line)</Label>
                <Textarea
                  id="ap-blast"
                  rows={3}
                  value={blastRadiusText}
                  onChange={(e) => setBlastRadiusText(e.target.value)}
                  placeholder="List exact user, funding, or uptime impacts…"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ap-detail" className="text-xs">Runbook / incident justification</Label>
                <Input
                  id="ap-detail"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="e.g. Incident INC-418 · Runbook OPS-11"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button variant="destructive" onClick={handleSubmitApproval} disabled={!actionLabel.trim() || !actionKey.trim()}>
                Submit for 2nd Operator Approval
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
