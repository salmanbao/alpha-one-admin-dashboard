"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type TaskStatus = "In Progress" | "Snoozed" | "Rejected" | "Resolved & Approved";

interface DeskNote {
  id: string;
  author: string;
  initials: string;
  badge: string;
  isSelf?: boolean;
  avatarBg: string;
  time: string;
  body: string;
}

interface TimelineEvent {
  id: string;
  title: string;
  detail: string;
  time: string;
  dotClass: string;
}

interface OperationalTag {
  label: string;
  className: string;
}

const OPERATORS = [
  { name: "Marcus Vance", role: "Principal Platform Admin", desk: "Desk Lead L5 · London LD4", initials: "MV", tasksToday: 4 },
  { name: "Sarah Jenkins", role: "Senior Risk Officer", desk: "Compliance L4 · New York NY4", initials: "SJ", tasksToday: 6 },
  { name: "Elena Rostova", role: "Treasury Settlement Lead", desk: "Payouts L4 · Zurich ZRH", initials: "ER", tasksToday: 3 },
  { name: "David Kim", role: "AML Surveillance Analyst", desk: "KYC & AML L3 · Singapore SG1", initials: "DK", tasksToday: 5 },
];

const INITIAL_NOTES: DeskNote[] = [
  {
    id: "n-1",
    author: "Marcus Vance",
    initials: "MV",
    badge: "Principal Admin",
    avatarBg: "bg-primary text-primary-foreground",
    time: "2h ago",
    body: "Sumsub KYC Level 3 biometric facial liveness test passed clean. PEP / Sanctions screening returned 0 hits across OFAC, EU, and UK HMT registries.",
  },
  {
    id: "n-2",
    author: "Elena Althaus",
    initials: "EA",
    badge: "Trader",
    avatarBg: "bg-tertiary text-on-tertiary",
    time: "1h 30m ago",
    body: "Signed the digital W-8BEN tax form and submitted updated bank wire instructions for Wise multi-currency account. Looking forward to live stage.",
  },
  {
    id: "n-3",
    author: "Marcus Vance",
    initials: "MV",
    badge: "Desk Lead (You)",
    isSelf: true,
    avatarBg: "bg-primary text-primary-foreground",
    time: "35m ago",
    body: "Bridge sync verified with LD4 gateway. Awaiting secondary compliance sign-off before funded account credentials generate. Contract payload is drafted and ready for one-click release.",
  },
];

const INITIAL_TIMELINE: TimelineEvent[] = [
  {
    id: "ev-5",
    title: "Sanctions re-verification attested",
    detail: "Dow Jones Risk & Compliance API clean receipt #DJ-99182a",
    time: "11:15 UTC",
    dotClass: "bg-primary",
  },
  {
    id: "ev-4",
    title: "W-8BEN document attached",
    detail: "Trader dossier enriched with signed US withholding exemption certificate",
    time: "10:05 UTC",
    dotClass: "bg-secondary-fixed-dim",
  },
  {
    id: "ev-3",
    title: "Status changed from Open to In Progress",
    detail: "Session lock claimed by operator Marcus Vance",
    time: "09:12 UTC",
    dotClass: "bg-primary",
  },
  {
    id: "ev-2",
    title: "Assigned to Marcus Vance",
    detail: "Triage routing rule RULE-P1-FIN applied automatically",
    time: "08:45 UTC",
    dotClass: "bg-secondary-fixed-dim",
  },
  {
    id: "ev-1",
    title: "Task created automatically",
    detail: "EvaluationEngine-01 ingested metric threshold breach (Target +5.0%)",
    time: "08:30 UTC",
    dotClass: "bg-muted-foreground",
  },
];

const INITIAL_TAGS: OperationalTag[] = [
  { label: "Phase 2 Pass", className: "bg-surface-container text-on-surface" },
  { label: "SLA Urgent", className: "bg-error-container text-destructive-foreground-container" },
  { label: "Funded Contract", className: "bg-primary-fixed text-primary-foreground-fixed" },
  { label: "Alpha Capital", className: "bg-surface-container text-on-surface" },
  { label: "VIP Fast-Track", className: "bg-tertiary-fixed text-on-tertiary-fixed" },
];

export function PendingTaskDetailStitchPage() {
  const { navigate } = usePlatform();

  const [status, setStatus] = React.useState<TaskStatus>("In Progress");
  const [operator, setOperator] = React.useState(OPERATORS[0]);
  const [notes, setNotes] = React.useState<DeskNote[]>(INITIAL_NOTES);
  const [timeline, setTimeline] = React.useState<TimelineEvent[]>(INITIAL_TIMELINE);
  const [tags, setTags] = React.useState<OperationalTag[]>(INITIAL_TAGS);

  const [commentInput, setCommentInput] = React.useState("");
  const [editingNoteId, setEditingNoteId] = React.useState<string | null>(null);
  const [editingNoteBody, setEditingNoteBody] = React.useState("");
  const [newTagInput, setNewTagInput] = React.useState("");

  const [assignModalOpen, setAssignModalOpen] = React.useState(false);
  const [snoozeModalOpen, setSnoozeModalOpen] = React.useState(false);
  const [rejectModalOpen, setRejectModalOpen] = React.useState(false);
  const [dossierModalOpen, setDossierModalOpen] = React.useState(false);

  const [snoozeWindow, setSnoozeWindow] = React.useState("4 hours (19:30 UTC)");
  const [rejectReason, setRejectReason] = React.useState("");

  useEscapeKey(assignModalOpen || snoozeModalOpen || rejectModalOpen || dossierModalOpen, () => {
    if (assignModalOpen) setAssignModalOpen(false);
    else if (snoozeModalOpen) setSnoozeModalOpen(false);
    else if (rejectModalOpen) setRejectModalOpen(false);
    else if (dossierModalOpen) setDossierModalOpen(false);
  });

  const appendTimeline = (title: string, detail: string, dotClass = "bg-primary") => {
    setTimeline((prev) => [
      {
        id: `ev-${Date.now()}`,
        title,
        detail,
        time: "Just now",
        dotClass,
      },
      ...prev,
    ]);
  };

  const handlePostNote = () => {
    const trimmed = commentInput.trim();
    if (!trimmed) {
      toast({ title: "Note is empty", description: "Write an operational note before posting.", variant: "destructive" });
      return;
    }
    setNotes((prev) => [
      ...prev,
      {
        id: `n-${Date.now()}`,
        author: "Marcus Vance",
        initials: "MV",
        badge: "Desk Lead (You)",
        isSelf: true,
        avatarBg: "bg-primary text-primary-foreground",
        time: "Just now",
        body: trimmed,
      },
    ]);
    setCommentInput("");
    recordAudit({ action: "task.note.post", target: "TASK-94182", metadata: { length: trimmed.length } });
    toast({ title: "Operational note posted", description: "Recorded to SEC Rule 17a-4 task journal." });
  };

  const handleSaveEditedNote = (id: string) => {
    const trimmed = editingNoteBody.trim();
    if (!trimmed) return;
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, body: trimmed, time: "Edited just now" } : n)));
    setEditingNoteId(null);
    setEditingNoteBody("");
    recordAudit({ action: "task.note.edit", target: id });
    toast({ title: "Note updated", description: "Amended desk note sealed in audit history." });
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    recordAudit({ action: "task.note.delete", target: id });
    toast({ title: "Note removed", description: "Desk note removed from active thread." });
  };

  const handleResolveApprove = () => {
    setStatus("Resolved & Approved");
    appendTimeline("Task Resolved & Funded Account Approved", "Live $100k contract released & credentials queued by Marcus Vance");
    recordAudit({ action: "task.resolve_approve", target: "TASK-94182", metadata: { account: "#MT5-882049" } });
    toast({
      title: "Task resolved & approved",
      description: "Elena Althaus (#MT5-882049) transitioned to Live Funded status.",
    });
  };

  const handleConfirmReject = () => {
    const reason = rejectReason.trim();
    if (!reason) {
      toast({ title: "Rejection reason required", description: "Enter compliance justification before rejecting.", variant: "destructive" });
      return;
    }
    setStatus("Rejected");
    appendTimeline("Task Rejected", `Reason: ${reason}`, "bg-error");
    recordAudit({ action: "task.reject", target: "TASK-94182", metadata: { reason } });
    setRejectModalOpen(false);
    setRejectReason("");
    toast({ title: "Task rejected", description: "Decision logged and escalated to trader compliance notice." });
  };

  const handleConfirmSnooze = () => {
    setStatus("Snoozed");
    appendTimeline("Task Snoozed", `Deferred SLA reminder for ${snoozeWindow}`, "bg-tertiary");
    recordAudit({ action: "task.snooze", target: "TASK-94182", metadata: { snoozeWindow } });
    setSnoozeModalOpen(false);
    toast({ title: "Task snoozed", description: `Task-94182 deferred for ${snoozeWindow}.` });
  };

  const statusPillClass =
    status === "Resolved & Approved"
      ? "bg-primary text-primary-foreground"
      : status === "Rejected"
      ? "bg-error-container text-destructive-foreground-container"
      : status === "Snoozed"
      ? "bg-secondary-container text-on-secondary-container"
      : "bg-primary-fixed text-primary-foreground-fixed";

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="flex flex-col space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <nav className="flex items-center space-x-2 text-xs text-on-surface-variant font-medium">
              <button className="hover:text-primary transition-colors" type="button" onClick={() => navigate("overview")}>
                Home
              </button>
              <span className="text-muted-foreground/60 font-sans">/</span>
              <button className="hover:text-primary transition-colors" type="button" onClick={() => navigate("settings")}>
                Platform Operations
              </button>
              <span className="text-muted-foreground/60 font-sans">/</span>
              <button className="hover:text-primary transition-colors" type="button" onClick={() => navigate("pending-tasks")}>
                Operational Hub
              </button>
              <span className="text-muted-foreground/60 font-sans">/</span>
              <button className="hover:text-primary transition-colors" type="button" onClick={() => navigate("pending-tasks")}>
                Pending Tasks
              </button>
              <span className="text-muted-foreground/60 font-sans">/</span>
              <span className="text-on-surface font-semibold">TASK-94182</span>
            </nav>
            <button
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
              type="button"
              onClick={() => navigate("pending-tasks")}
            >
              <PortalIcon name="arrow_back" className="text-[16px]" />
              <span>Back to Pending Tasks</span>
            </button>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-3 px-4 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface-variant shadow-sm">
            <div className="flex items-center flex-wrap gap-y-1 gap-x-4 font-mono text-[11px]">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span className="text-on-surface font-semibold tracking-wide">UID:</span>
                TSK-2025-94182
              </span>
              <span className="text-muted-foreground/60">·</span>
              <span>
                <strong className="text-on-surface font-semibold font-body">Tenant:</strong> Alpha Capital Media (
                <code className="text-primary font-mono text-[11px]">tenant_acm_91823a</code>)
              </span>
              <span className="text-muted-foreground/60">·</span>
              <span className="flex items-center gap-1 text-tertiary">
                <PortalIcon name="timer" className="text-[14px]" />
                <span className="font-sans font-semibold">SLA: 2h 45m Remaining (Tier 1 P1)</span>
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
              <PortalIcon name="enhanced_encryption" className="text-[14px]" />
              <span className="hidden sm:inline">Merkle:</span>
              0x9f4a...8812
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 p-6 rounded-xl bg-surface-container-lowest shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-sm mt-0.5">
              <PortalIcon name="assignment_turned_in" className="text-2xl" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center flex-wrap gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-tertiary-fixed text-on-tertiary-fixed flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                  P1 Critical
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase flex items-center gap-1.5 ${statusPillClass}`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                  {status}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wider uppercase bg-surface-container text-on-surface-variant font-mono">
                  CHALLENGES · PHASE 2
                </span>
              </div>
              <h1 className="font-headline font-bold text-xl md:text-2xl text-on-surface leading-tight">
                Elena Althaus (<span className="font-mono text-lg font-normal text-muted-foreground">#MT5-882049</span>) — Phase 2 Funded Verification
              </h1>
            </div>
          </div>
          <div className="flex items-center flex-wrap gap-2.5 shrink-0 self-start lg:self-center">
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors shadow-sm"
              type="button"
              onClick={() => setAssignModalOpen(true)}
            >
              <PortalIcon name="person_add" className="text-[17px]" />
              <span>Assign</span>
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors shadow-sm"
              type="button"
              onClick={() => setSnoozeModalOpen(true)}
            >
              <PortalIcon name="schedule" className="text-[17px]" />
              <span>Snooze</span>
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-error-container hover:opacity-90 text-destructive-foreground-container text-xs font-semibold transition-colors"
              type="button"
              onClick={() => setRejectModalOpen(true)}
            >
              <PortalIcon name="cancel" className="text-[17px]" />
              <span>Reject</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-colors shadow-sm disabled:opacity-60"
              disabled={status === "Resolved & Approved"}
              type="button"
              onClick={handleResolveApprove}
            >
              <PortalIcon name="verified" className="text-[18px]" />
              <span>{status === "Resolved & Approved" ? "Approved & Released" : "Resolve & Approve Payout / Account"}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Created At</span>
              <div className="font-headline font-bold text-lg text-on-surface">Today 08:30:14 UTC</div>
              <div className="text-xs text-on-surface-variant flex items-center gap-1 pt-1">
                <PortalIcon name="smart_toy" className="text-[14px] text-primary" />
                <span>4h 12m ago by Auto-Eval Engine v4.8</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-muted-foreground">
              <PortalIcon name="event_available" className="text-lg" />
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Due Date / SLA Deadline</span>
              <div className="font-headline font-bold text-lg text-on-surface">Today 15:30:00 UTC</div>
              <div className="text-xs text-on-surface-variant flex items-center gap-1 pt-1">
                <PortalIcon name="flag" className="text-[14px] text-tertiary" />
                <span>Standard Tier-1 Target SLA: 7h 00m</span>
              </div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-muted-foreground">
              <PortalIcon name="alarm" className="text-lg" />
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Time Until Due / SLA Clock</span>
              <div className="font-mono font-bold text-2xl text-primary tracking-tight" id="sla-countdown">
                02:47:46
              </div>
              <div className="text-xs text-on-surface-variant flex items-center gap-1.5 pt-0.5">
                <span className="w-2 h-2 rounded-full bg-primary"></span>
                <span className="font-medium text-on-surface">Status: {status === "Snoozed" ? "Paused (Snoozed)" : "On Track"}</span>
                <span className="text-muted-foreground/60">·</span>
                <span>Buffer: 38%</span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-primary-fixed/40 flex items-center justify-center">
              <PortalIcon name="hourglass_top" className="text-[22px] text-primary" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6 items-start">
          <div className="flex flex-col space-y-6">
            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="fact_check" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Task Overview &amp; Dispatch Trigger</h2>
                </div>
                <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
                  Gatekeeper Engine
                </span>
              </div>
              <p className="text-sm leading-relaxed text-on-surface-variant">
                Trader <strong className="text-on-surface font-semibold">Elena Althaus</strong> has achieved the target 5.0% profit (
                <strong className="text-primary font-mono font-semibold">+$5,240.00 USD</strong>) on Phase 2 (
                <code className="font-mono text-xs bg-surface-container px-1 py-0.5 rounded">#MT5-882049</code>) with 0 drawdown violations and 14 valid trading days. Requires manual compliance sign-off on KYC biometric match, sanctions screening, and issuance of the $100,000 Live Funded Master Agreement.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-surface-container-low text-xs">
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Account Login</div>
                  <div className="font-mono font-bold text-on-surface text-sm">#MT5-882049</div>
                  <div className="text-[10px] text-on-surface-variant">MT5 Institutional LD4</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Challenge Type</div>
                  <div className="font-semibold text-on-surface text-sm truncate">Two-Phase Std 100k</div>
                  <div className="text-[10px] text-on-surface-variant">Capital Scale Tier 1</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Net Profit</div>
                  <div className="font-mono font-bold text-primary text-sm">+$5,240.00 (+5.24%)</div>
                  <div className="text-[10px] text-on-surface-variant">Target: $5,000.00</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Max Daily Drawdown</div>
                  <div className="font-mono font-semibold text-on-surface text-sm">1.84%</div>
                  <div className="text-[10px] text-on-surface-variant">Limit Ceiling: 5.0%</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Max Total Drawdown</div>
                  <div className="font-mono font-semibold text-on-surface text-sm">2.41%</div>
                  <div className="text-[10px] text-on-surface-variant">Limit Ceiling: 10.0%</div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] text-muted-foreground uppercase font-semibold">Source Event Link</div>
                  <button
                    className="font-mono text-primary hover:underline inline-flex items-center gap-1 font-semibold text-xs truncate"
                    type="button"
                    onClick={() => navigate("account-event-detail")}
                  >
                    <span>evt_01JWM48AK9</span>
                    <PortalIcon name="open_in_new" className="text-[13px]" />
                  </button>
                  <div className="text-[10px] text-on-surface-variant">Eval Passed Trigger</div>
                </div>
              </div>
              <div className="flex items-center gap-4 p-3 rounded-xl bg-surface-container">
                <div className="w-12 h-12 rounded-lg shrink-0 bg-primary text-primary-foreground font-bold flex items-center justify-center text-sm">
                  EA
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-on-surface truncate">Biometric Facial Verification Cleared</span>
                    <PortalIcon name="verified" className="text-primary text-[16px]" />
                  </div>
                  <p className="text-[11px] text-on-surface-variant truncate">
                    Sumsub Liveness Score: 99.8% · Document: German National Identity Card · Match Confidence: High
                  </p>
                </div>
                <button
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-surface-container-lowest text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => setDossierModalOpen(true)}
                >
                  Inspect Dossier
                </button>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="forum" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Operator Discussion &amp; Desk Notes</h2>
                </div>
                <span className="px-2 py-0.5 text-xs rounded-full bg-surface-container text-on-surface-variant font-semibold">
                  {notes.length} Comments
                </span>
              </div>
              <div className="space-y-4">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-start gap-3 p-3.5 rounded-xl ${
                      n.isSelf ? "bg-surface-container text-on-surface" : "bg-surface-container-low"
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${n.avatarBg}`}>
                      {n.initials}
                    </div>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-on-surface">{n.author}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                              n.isSelf ? "bg-primary-fixed text-primary-foreground-fixed font-semibold" : "bg-surface-container text-on-surface-variant"
                            }`}
                          >
                            {n.badge}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">{n.time}</span>
                          {n.isSelf && (
                            <>
                              <button
                                className="text-on-surface-variant hover:text-on-surface text-[11px] font-medium transition-colors"
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(n.id);
                                  setEditingNoteBody(n.body);
                                }}
                              >
                                Edit
                              </button>
                              <span className="text-muted-foreground/60 text-[10px]">·</span>
                              <button
                                className="text-error hover:opacity-80 text-[11px] font-medium transition-colors"
                                type="button"
                                onClick={() => handleDeleteNote(n.id)}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {editingNoteId === n.id ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            className="w-full p-2.5 text-xs rounded-lg bg-surface-container-lowest text-on-surface focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                            rows={2}
                            value={editingNoteBody}
                            onChange={(e) => setEditingNoteBody(e.target.value)}
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-surface-container-low text-muted-foreground"
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                            >
                              Cancel
                            </button>
                            <button
                              className="px-2.5 py-1 rounded text-[11px] font-bold bg-primary text-primary-foreground"
                              type="button"
                              onClick={() => handleSaveEditedNote(n.id)}
                            >
                              Save Note
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-on-surface-variant leading-relaxed">{n.body}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-3 pt-2">
                <div className="relative">
                  <textarea
                    className="w-full p-3 text-xs rounded-xl bg-surface-container-low text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container transition-all resize-none"
                    id="comment-input"
                    maxLength={500}
                    placeholder="Add an operational note or mention @colleague (internal audit logged)..."
                    rows={3}
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                  />
                  <div className="absolute bottom-2.5 end-3 text-[10px] font-mono text-muted-foreground" id="char-counter">
                    {commentInput.length} / 500
                  </div>
                </div>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <PortalIcon name="lock" className="text-[15px] text-primary" />
                    <span>Internal Audit Visible Only</span>
                  </div>
                  <button
                    className="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-colors shadow-sm flex items-center gap-1.5"
                    type="button"
                    onClick={handlePostNote}
                  >
                    <PortalIcon name="send" className="text-[16px]" />
                    <span>Post Note</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="history" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Audit Trail &amp; Lifecycle Transitions</h2>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground">{timeline.length} events recorded</span>
              </div>
              <div className="relative ps-6 space-y-6 before:content-[''] before:absolute before:start-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-container">
                {timeline.map((ev) => (
                  <div key={ev.id} className="relative flex items-start justify-between gap-4">
                    <div className={`absolute -start-6 top-1 w-3 h-3 rounded-full ${ev.dotClass} ring-4 ring-surface-container-lowest`}></div>
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-on-surface">{ev.title}</div>
                      <div className="text-on-surface-variant text-[11px]">{ev.detail}</div>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">{ev.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col space-y-6">
            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="badge" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Assigned Operator</h2>
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-primary" title="Online & Active"></span>
              </div>
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-surface-container-low">
                <div className="w-12 h-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-base shadow-sm shrink-0">
                  {operator.initials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-on-surface truncate">{operator.name}</div>
                  <div className="text-xs text-on-surface-variant truncate">{operator.role}</div>
                  <div className="text-[11px] font-mono text-muted-foreground pt-0.5">{operator.desk}</div>
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-surface-container flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-on-surface font-medium">
                  <PortalIcon name="task_alt" className="text-primary text-[17px]" />
                  <span>{operator.tasksToday} tasks assigned today</span>
                </div>
                <span className="font-mono font-bold text-primary">98% on-time</span>
              </div>
              <button
                className="w-full py-2 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                type="button"
                onClick={() => setAssignModalOpen(true)}
              >
                <PortalIcon name="sync_alt" className="text-[16px]" />
                <span>Reassign Task</span>
              </button>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="hub" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Related Platform Entities</h2>
                </div>
                <span className="text-xs text-muted-foreground font-mono">5 Links</span>
              </div>
              <div className="space-y-2.5">
                <button
                  className="w-full text-start group block p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => navigate("trader-detail")}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PortalIcon name="person" className="text-muted-foreground group-hover:text-primary transition-colors text-[18px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                          Elena Althaus (#TRD-94182)
                        </div>
                        <div className="text-[11px] text-on-surface-variant">Trader Profile Dossier</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-primary-fixed text-primary-foreground-fixed shrink-0">
                      KYC Approved
                    </span>
                  </div>
                </button>
                <button
                  className="w-full text-start group block p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => navigate("account-workspace")}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PortalIcon name="query_stats" className="text-muted-foreground group-hover:text-primary transition-colors text-[18px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">MT5-882049</div>
                        <div className="text-[11px] text-on-surface-variant font-mono">Server: LD4-PRD-01</div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-primary shrink-0">$105,240.00 Eq</span>
                  </div>
                </button>
                <button
                  className="w-full text-start group block p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => navigate("kyc-record-detail")}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PortalIcon name="verified_user" className="text-muted-foreground group-hover:text-primary transition-colors text-[18px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                          KYC Record #KYC-94182
                        </div>
                        <div className="text-[11px] text-on-surface-variant">Sumsub Provider L3</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-surface-container text-on-surface-variant shrink-0">
                      Cleared
                    </span>
                  </div>
                </button>
                <button
                  className="w-full text-start group block p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => navigate("challenges")}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PortalIcon name="workspace_premium" className="text-muted-foreground group-hover:text-primary transition-colors text-[18px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                          Two-Phase Standard 100k
                        </div>
                        <div className="text-[11px] text-on-surface-variant">Capital Allocation Track</div>
                      </div>
                    </div>
                    <PortalIcon name="chevron_right" className="text-on-surface-variant text-[16px] group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                </button>
                <button
                  className="w-full text-start group block p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => navigate("payouts-pending")}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PortalIcon name="payments" className="text-muted-foreground group-hover:text-primary transition-colors text-[18px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                          #PO-94182 ($24,500.00)
                        </div>
                        <div className="text-[11px] text-on-surface-variant">Treasury Disburse Queue</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-tertiary-fixed text-on-tertiary-fixed shrink-0">
                      Pending
                    </span>
                  </div>
                </button>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PortalIcon name="label" className="text-primary text-xl" />
                  <h2 className="font-headline font-bold text-base text-on-surface">Operational Tags</h2>
                </div>
                <span className="text-xs text-muted-foreground font-mono">{tags.length} Applied</span>
              </div>
              <div className="flex items-center flex-wrap gap-1.5" id="tag-container">
                {tags.map((tag) => (
                  <span key={tag.label} className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 ${tag.className}`}>
                    <span>{tag.label}</span>
                    <button
                      aria-label={`Remove tag ${tag.label}`}
                      className="hover:text-error transition-colors"
                      type="button"
                      onClick={() => {
                        setTags((prev) => prev.filter((t) => t.label !== tag.label));
                        recordAudit({ action: "task.tag.remove", target: "TASK-94182", metadata: { tag: tag.label } });
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="pt-1">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-low text-xs">
                  <PortalIcon name="add" className="text-[16px] text-muted-foreground" />
                  <input
                    className="bg-transparent flex-1 text-on-surface placeholder:text-on-surface-variant focus:outline-none"
                    id="new-tag-input"
                    placeholder="+ Add Tag... (press Enter)"
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const label = newTagInput.trim();
                        if (label && !tags.some((t) => t.label.toLowerCase() === label.toLowerCase())) {
                          setTags((prev) => [...prev, { label, className: "bg-surface-container text-on-surface" }]);
                          recordAudit({ action: "task.tag.add", target: "TASK-94182", metadata: { tag: label } });
                          toast({ title: "Tag added", description: `Applied "${label}" to TASK-94182.` });
                        }
                        setNewTagInput("");
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container text-xs text-on-surface-variant flex items-start gap-3 shadow-sm">
          <PortalIcon name="policy" className="text-primary text-[20px] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-on-surface">Statutory Queue Policy &amp; WORM Audit Safeguard</div>
            <p className="leading-relaxed text-[11px]">
              Task mutations and resolution decisions are cryptographically captured under{" "}
              <strong className="text-on-surface">FINRA Rule 4511</strong> and{" "}
              <strong className="text-on-surface">SEC Rule 17a-4(f)</strong> WORM immutable storage. Operational session tokens, biometric assertions, and bridge dispatch payloads are hashed into the active platform Merkle tree.
            </p>
            <div className="font-mono text-[10px] text-muted-foreground pt-0.5 break-all">
              Active Merkle Root: 0x9f4a218d84b291c4e01a89c91e0400941828812c3f80c98e1a90c1f4e91823ab
            </div>
          </div>
        </div>
      </div>

      {assignModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setAssignModalOpen(false)}>
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">Reassign TASK-94182</h2>
              <button
                aria-label="Close reassign modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground"
                type="button"
                onClick={() => setAssignModalOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-2">
              {OPERATORS.map((op) => (
                <button
                  key={op.name}
                  className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                    operator.name === op.name ? "bg-primary-fixed/40 border border-primary/40" : "bg-surface-container-low hover:bg-surface-container"
                  }`}
                  type="button"
                  onClick={() => {
                    setOperator(op);
                    setAssignModalOpen(false);
                    appendTimeline(`Reassigned to ${op.name}`, `Operator handoff recorded (${op.desk})`);
                    recordAudit({ action: "task.reassign", target: "TASK-94182", metadata: { operator: op.name } });
                    toast({ title: "Task reassigned", description: `TASK-94182 routed to ${op.name}.` });
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs">{op.initials}</div>
                    <div>
                      <div className="text-xs font-bold text-on-surface">{op.name}</div>
                      <div className="text-[11px] text-on-surface-variant">{op.role}</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground">{op.tasksToday} open</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {snoozeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSnoozeModalOpen(false)}>
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-headline font-bold text-lg text-on-surface">Snooze Task SLA</h2>
            <select
              aria-label="Snooze window"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
              value={snoozeWindow}
              onChange={(e) => setSnoozeWindow(e.target.value)}
            >
              <option value="1 hour (16:30 UTC)">1 hour (16:30 UTC)</option>
              <option value="4 hours (19:30 UTC)">4 hours (19:30 UTC)</option>
              <option value="Tomorrow 08:00 UTC">Tomorrow 08:00 UTC</option>
            </select>
            <div className="flex justify-end gap-2">
              <button className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold" type="button" onClick={() => setSnoozeModalOpen(false)}>
                Cancel
              </button>
              <button className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold" type="button" onClick={handleConfirmSnooze}>
                Confirm Snooze
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setRejectModalOpen(false)}>
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-headline font-bold text-lg text-error">Reject Verification Task</h2>
            <textarea
              className="w-full p-3 rounded-xl bg-surface-container text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-error"
              placeholder="Enter compliance reason for rejection..."
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold" type="button" onClick={() => setRejectModalOpen(false)}>
                Cancel
              </button>
              <button className="px-4 py-2 rounded-xl bg-error text-destructive-foreground text-xs font-bold" type="button" onClick={handleConfirmReject}>
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {dossierModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDossierModalOpen(false)}>
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">KYC Biometric Dossier — #KYC-94182</h2>
              <button
                aria-label="Close dossier modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground"
                type="button"
                onClick={() => setDossierModalOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Applicant</span>
                <span className="font-bold text-on-surface">Elena Althaus (Germany)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Sumsub Liveness Score</span>
                <span className="font-mono font-bold text-primary">99.8% Passed</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">OFAC / EU / UK HMT Screening</span>
                <span className="font-mono font-bold text-primary">0 Hits (#DJ-99182a)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax Compliance</span>
                <span className="font-semibold text-on-surface">Signed W-8BEN Verified</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold" type="button" onClick={() => setDossierModalOpen(false)}>
                Close
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                type="button"
                onClick={() => {
                  setDossierModalOpen(false);
                  navigate("kyc-record-detail");
                }}
              >
                Open Full KYC Record
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
