"use client";

/**
 * Agent Detail — Stitch conversion (view-id: `support-agent-detail`)
 *
 * Source: stitch_screens/agent_detail_marcus_vance
 * Spec: [NEW] · overlay states: 2/2 wired
 * States: agent_detail_assign_tickets_sheet_state✓, agent_detail_reassign_all_tickets_alertdialog_state✓
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { useEscapeKey } from "@/hooks/use-escape-key";

type PriorityLevel = "P1" | "P2" | "P3" | "P4";

interface AssignedTicket {
  id: string;
  subject: string;
  meta: string;
  priority: PriorityLevel;
  priorityLabel: string;
  category: string;
  slaDue: string;
  opened: string;
}

interface UnassignedTicket {
  id: string;
  subject: string;
  trader: string;
  account: string;
  priority: PriorityLevel;
  priorityLabel: string;
  slaDue: string;
  waitTime: string;
  category: string;
}

interface TimelineEntry {
  id: string;
  title: string;
  time: string;
  description: string;
  badge?: string;
  tone: "primary" | "tertiary" | "muted";
}

const INITIAL_ASSIGNED_TICKETS: AssignedTicket[] = [
  {
    id: "#TCK-9418",
    subject: "Discrepancy in Phase 2 Trailing Drawdown calculation during market gap",
    meta: "Trader: Henrik Lindqvist (Account #TRD-8021)",
    priority: "P1",
    priorityLabel: "Urgent (P1)",
    category: "Trading & Rules",
    slaDue: "in 42m (14:30)",
    opened: "1h 18m ago",
  },
  {
    id: "#TCK-9390",
    subject: "Bridge disconnection failover timeout on MT5 server cluster LD4",
    meta: "Cluster Monitor LD4-PROD-B",
    priority: "P1",
    priorityLabel: "Urgent (P1)",
    category: "Technical & Bridge",
    slaDue: "in 1h 12m",
    opened: "2h 10m ago",
  },
  {
    id: "#TCK-9382",
    subject: "Tier-2 KYC Biometric selfie mismatch manual verification",
    meta: "Applicant: Mateusz Kowalski · Onfido flagged 0.72",
    priority: "P2",
    priorityLabel: "High (P2)",
    category: "KYC & Compliance",
    slaDue: "in 2h 45m",
    opened: "3h 40m ago",
  },
  {
    id: "#TCK-9355",
    subject: "USDT TRC-20 high-value profit withdrawal signature review ($24,500.00)",
    meta: "Funded Trader: Javier Ortega (#FT-1094)",
    priority: "P2",
    priorityLabel: "High (P2)",
    category: "Payouts & Crypto",
    slaDue: "in 3h 10m",
    opened: "4h 05m ago",
  },
  {
    id: "#TCK-9310",
    subject: "Rule 4.2 news event trading restriction inquiry on XAUUSD",
    meta: "CPI Event Analysis Window · Trader: Sarah Jenkins",
    priority: "P3",
    priorityLabel: "Medium (P3)",
    category: "Trading & Rules",
    slaDue: "in 6h 30m",
    opened: "5h 22m ago",
  },
  {
    id: "#TCK-9288",
    subject: "Master investor password reset request after IP anomaly detection",
    meta: "Geo-shift: Zurich → Singapore (Unusual ASN)",
    priority: "P3",
    priorityLabel: "Medium (P3)",
    category: "Account Security",
    slaDue: "in 8h 15m",
    opened: "6h 45m ago",
  },
  {
    id: "#TCK-9240",
    subject: "Institutional corporate VAT reverse-charge invoice adjustment",
    meta: "Entity: Nordic Quant Labs AB · Sweden",
    priority: "P3",
    priorityLabel: "Medium (P3)",
    category: "Billing & Invoices",
    slaDue: "in 10h 00m",
    opened: "7h 30m ago",
  },
  {
    id: "#TCK-9195",
    subject: "Scaling plan entitlement tier upgrade confirmation (80% to 90%)",
    meta: "Funded Balance: $400,000 Milestone achieved",
    priority: "P4",
    priorityLabel: "Low (P4)",
    category: "Trader Funnels",
    slaDue: "in 18h 30m",
    opened: "8h 10m ago",
  },
];

const INITIAL_UNASSIGNED_TICKETS: UnassignedTicket[] = [
  {
    id: "#TCK-9429",
    subject: "Slippage Reversal Request on EURUSD Flash Drawdown",
    trader: "Henrik Lindqvist",
    account: "Account #TRD-8021 · 200k Funded",
    priority: "P1",
    priorityLabel: "Urgent (P1)",
    slaDue: "in 28m (14:15 UTC)",
    waitTime: "12m",
    category: "Trading & Rules",
  },
  {
    id: "#TCK-9425",
    subject: "FIX 4.4 Bridge Latency Spike & Partial Order Fill Audit",
    trader: "Niels Bohr Capital",
    account: "Account #TRD-9104 · Institutional Liquidity",
    priority: "P1",
    priorityLabel: "Urgent (P1)",
    slaDue: "in 34m",
    waitTime: "18m",
    category: "Technical & Bridge",
  },
  {
    id: "#TCK-9412",
    subject: "Tier-2 Sanctions Hit Verification & Proof of Address Resubmission",
    trader: "Mateusz Kowalski",
    account: "#TR-94821",
    priority: "P2",
    priorityLabel: "High (P2)",
    slaDue: "in 1h 45m",
    waitTime: "35m",
    category: "KYC & Compliance",
  },
  {
    id: "#TCK-9408",
    subject: "USDC TRC-20 Profit Split Disbursement Ledger Mismatch",
    trader: "Fatima Al-Zahra",
    account: "#TR-78192",
    priority: "P2",
    priorityLabel: "High (P2)",
    slaDue: "in 2h 10m",
    waitTime: "42m",
    category: "Payouts & Crypto",
  },
  {
    id: "#TCK-9399",
    subject: "News Event Rule 4.2 Ambiguity during US CPI Print",
    trader: "David Chen",
    account: "#TR-66120",
    priority: "P3",
    priorityLabel: "Medium (P3)",
    slaDue: "in 5h 20m",
    waitTime: "55m",
    category: "Trading & Rules",
  },
];

const INITIAL_TIMELINE: TimelineEntry[] = [
  {
    id: "tl-1",
    title: "Reconciled Drawdown Dispute #TCK-9418",
    time: "13:42 UTC (Today)",
    description:
      "Extracted tick-by-tick millisecond pricing from Equinix LD4 LDN-PROD broker feed during 08:30 GMT market gap; adjusted drawdown calculation to prevent auto-liquidation failure.",
    badge: "STATUS: P1 ESCALATED → RESOLUTION IN PROGRESS",
    tone: "primary",
  },
  {
    id: "tl-2",
    title: "Escalated Bridge Error #TCK-9390",
    time: "12:15 UTC (Today)",
    description:
      "Conferenced with Senior Bridge Infrastructure Engineer David Kim regarding 402ms socket latency spike on MetaTrader 5 server group 4.",
    tone: "tertiary",
  },
  {
    id: "tl-3",
    title: "Approved Payout Compliance Sign-Off #PO-4910",
    time: "11:04 UTC (Today)",
    description:
      "Performed MLRO AML/CTF check against OFAC Sanctions database for $14,200 payout request. Cleared and broadcasted to escrow wallet.",
    tone: "primary",
  },
  {
    id: "tl-4",
    title: "Logged Shift Telemetry Start",
    time: "06:58 UTC (Today)",
    description:
      "Authenticated on LDN-DESK-04 hardware station via physical YubiKey 5C NFC. Terminal initialized with 11 pending queue items.",
    tone: "muted",
  },
];

const SHIFT_PRESETS = [
  "07:00–16:00 UTC (London / NY Overlap)",
  "12:00–21:00 UTC (NY Institutional Window)",
  "22:00–07:00 UTC (APAC / Sydney Standby)",
];

export function SupportAgentDetailStitchPage() {
  const { navigate } = usePlatform();

  const [assignedTickets, setAssignedTickets] = React.useState<AssignedTicket[]>(INITIAL_ASSIGNED_TICKETS);
  const [unassignedQueue, setUnassignedQueue] = React.useState<UnassignedTicket[]>(INITIAL_UNASSIGNED_TICKETS);
  const [timeline, setTimeline] = React.useState<TimelineEntry[]>(INITIAL_TIMELINE);

  const [activeTab, setActiveTab] = React.useState<"assigned" | "activity" | "feedback">("assigned");
  const [ticketSearch, setTicketSearch] = React.useState("");
  const [priorityFilter, setPriorityFilter] = React.useState<"all" | "P1" | "P2" | "P3">("all");
  const [lastRefreshedLabel, setLastRefreshedLabel] = React.useState("Auto-refreshed 12s ago");
  const [shiftIndex, setShiftIndex] = React.useState(0);

  // Quick desk note inline composer + profile modal
  const [noteComposerOpen, setNoteComposerOpen] = React.useState(false);
  const [escalationNote, setEscalationNote] = React.useState("");
  const [profileOpen, setProfileOpen] = React.useState(false);

  // Overlays:
  // so0 = Assign Tickets sheet
  // so1 = Reassign All AlertDialog
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  // so0 state
  const [assignSearch, setAssignSearch] = React.useState("");
  const [assignPriorityFilter, setAssignPriorityFilter] = React.useState<"all" | "P1" | "P2" | "P3">("all");
  const [selectedAssignIds, setSelectedAssignIds] = React.useState<string[]>([
    "#TCK-9429",
    "#TCK-9425",
    "#TCK-9412",
  ]);
  const [assignTargetAgent, setAssignTargetAgent] = React.useState(
    "Marcus Vance (Lead MLRO & Ops Principal) — 65% Capacity"
  );
  const [priorityOverride, setPriorityOverride] = React.useState<"preserve" | "p1" | "normal">("preserve");
  const [dispatchInstructions, setDispatchInstructions] = React.useState(
    "Henrik Lindqvist (#TCK-9429) experienced anomalous 18ms bridge slippage during NY open. Marcus, please review LP execution blotter and apply macro-gap-slip-02 if slippage exceeds 2.5 pips."
  );
  const [dispatchNotify, setDispatchNotify] = React.useState(true);

  // so1 state
  const [reassignTarget, setReassignTarget] = React.useState("sarah-jenkins");
  const [handoffReason, setHandoffReason] = React.useState("Shift Handoff / End of Shift");
  const [handoffNotes, setHandoffNotes] = React.useState(
    "Marcus Vance stepping off active shift for scheduled executive risk committee meeting (14:00–16:00 UTC). Reassigning urgent P1 drawdown discrepancy (#TCK-9418) and bridge timeout (#TCK-9390) for immediate coverage."
  );
  const [confirmReassignChecked, setConfirmReassignChecked] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(profileOpen, () => setProfileOpen(false));

  const filteredAssignedTickets = React.useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return assignedTickets.filter((t) => {
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (q) {
        const hit =
          t.id.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          t.meta.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [assignedTickets, ticketSearch, priorityFilter]);

  const filteredUnassignedQueue = React.useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return unassignedQueue.filter((t) => {
      if (assignPriorityFilter !== "all" && t.priority !== assignPriorityFilter) return false;
      if (q) {
        const hit =
          t.id.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          t.trader.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [unassignedQueue, assignSearch, assignPriorityFilter]);

  const p1Count = assignedTickets.filter((t) => t.priority === "P1").length;
  const p2Count = assignedTickets.filter((t) => t.priority === "P2").length;
  const p3Count = assignedTickets.filter((t) => t.priority === "P3").length;

  const handleRefreshTickets = () => {
    setLastRefreshedLabel("Synced just now (LND-DESK-04)");
    toast({ title: "Blotter refreshed", description: `Synchronized ${assignedTickets.length} active tickets.`, variant: "info" });
  };

  const handleLogEscalationNote = () => {
    if (!escalationNote.trim()) {
      toast({
        title: "Note text required",
        description: "Enter escalation details before appending to the WORM timeline.",
        variant: "destructive",
      });
      return;
    }
    const entry: TimelineEntry = {
      id: `tl-${Date.now()}`,
      title: "Supervisor Escalation Note Logged",
      time: "Just now (UTC)",
      description: escalationNote.trim(),
      badge: "WORM SIGNED · #OP-7822",
      tone: "primary",
    };
    setTimeline((prev) => [entry, ...prev]);
    recordAudit({
      action: "agent.log_escalation_note",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: `Logged escalation note on Marcus Vance desk: ${escalationNote.trim()}`,
      module: "support-agent-detail",
    });
    toast({
      title: "Escalation note logged",
      description: "Appended to agent timeline and SEC Rule 17a-4 audit log.",
      variant: "success",
    });
    setEscalationNote("");
    setNoteComposerOpen(false);
    setActiveTab("activity");
  };

  const handleRerouteHighPriority = () => {
    const p1s = assignedTickets.filter((t) => t.priority === "P1");
    if (p1s.length === 0) {
      toast({
        title: "No P1 tickets to re-route",
        description: "Marcus Vance currently has 0 urgent P1 tickets in queue.",
        variant: "info",
      });
      return;
    }
    setAssignedTickets((prev) => prev.filter((t) => t.priority !== "P1"));
    setTimeline((prev) => [
      {
        id: `tl-${Date.now()}`,
        title: `Re-routed ${p1s.length} P1 Ticket(s) to Tier-2 Standby`,
        time: "Just now (UTC)",
        description: `Transferred ${p1s.map((x) => x.id).join(", ")} to Tier-2 Standby Desk to protect SLA response targets.`,
        badge: "SLA PROTECTION ACTIVE",
        tone: "tertiary",
      },
      ...prev,
    ]);
    recordAudit({
      action: "agent.reroute_p1",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: `Re-routed ${p1s.length} P1 tickets (${p1s.map((x) => x.id).join(", ")}) to Tier-2 Standby.`,
      severity: "warning",
      module: "support-agent-detail",
    });
    toast({
      title: `Re-routed ${p1s.length} P1 ticket(s)`,
      description: "Transferred to Tier-2 Standby queue.",
      variant: "success",
    });
  };

  const handleExportShiftReport = () => {
    exportToCsv(
      assignedTickets.map((t) => ({
        agent: "Marcus Vance (#OP-7822)",
        shift: SHIFT_PRESETS[shiftIndex],
        ticketId: t.id,
        priority: t.priorityLabel,
        category: t.category,
        slaDue: t.slaDue,
        subject: t.subject,
      })),
      [
        { key: "agent", header: "Agent" },
        { key: "shift", header: "Active Shift" },
        { key: "ticketId", header: "Ticket ID" },
        { key: "priority", header: "Priority" },
        { key: "category", header: "Category" },
        { key: "slaDue", header: "SLA Due" },
        { key: "subject", header: "Subject" },
      ],
      "marcus-vance-shift-performance.csv"
    );
    recordAudit({
      action: "agent.export_shift_report",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: "Exported Marcus Vance shift performance summary & ticket SLA telemetry.",
      module: "support-agent-detail",
    });
    toast({
      title: "Shift report exported",
      description: "Downloaded marcus-vance-shift-performance.csv.",
      variant: "success",
    });
  };

  const handleCycleShift = () => {
    const nextIdx = (shiftIndex + 1) % SHIFT_PRESETS.length;
    setShiftIndex(nextIdx);
    recordAudit({
      action: "agent.adjust_shift",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: `Adjusted Marcus Vance shift window to ${SHIFT_PRESETS[nextIdx]}.`,
      module: "support-agent-detail",
    });
    toast({
      title: "Shift window updated",
      description: `Active roster set to ${SHIFT_PRESETS[nextIdx]}.`,
      variant: "info",
    });
  };

  const handleDownloadAuditLog = () => {
    exportToCsv(
      timeline.map((tl) => ({
        session: "LND-SES-8841209",
        operator: "Marcus Vance (#OP-7822)",
        timestamp: tl.time,
        event: tl.title,
        detail: tl.description,
      })),
      [
        { key: "session", header: "Session ID" },
        { key: "operator", header: "Operator" },
        { key: "timestamp", header: "Timestamp" },
        { key: "event", header: "Event" },
        { key: "detail", header: "Detail" },
      ],
      "marcus-vance-worm-audit-log.csv"
    );
    recordAudit({
      action: "agent.download_audit_log",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: "Downloaded WORM operator audit log for Marcus Vance (#OP-7822).",
      module: "support-agent-detail",
    });
    toast({
      title: "WORM Audit Log downloaded",
      description: `Exported ${timeline.length} signed operator events.`,
      variant: "success",
    });
  };

  const toggleAssignSelect = (id: string) => {
    setSelectedAssignIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirmAssign = () => {
    if (selectedAssignIds.length === 0) {
      toast({
        title: "No tickets selected",
        description: "Select at least one unassigned ticket to assign.",
        variant: "destructive",
      });
      return;
    }
    const chosen = unassignedQueue.filter((u) => selectedAssignIds.includes(u.id));
    const converted: AssignedTicket[] = chosen.map((u) => {
      const effectivePriority: PriorityLevel =
        priorityOverride === "p1" ? "P1" : priorityOverride === "normal" ? "P3" : u.priority;
      const effectiveLabel =
        effectivePriority === "P1"
          ? "Urgent (P1)"
          : effectivePriority === "P2"
            ? "High (P2)"
            : "Medium (P3)";
      return {
        id: u.id,
        subject: u.subject,
        meta: `Trader: ${u.trader} (${u.account})`,
        priority: effectivePriority,
        priorityLabel: effectiveLabel,
        category: u.category,
        slaDue: u.slaDue,
        opened: `Wait ${u.waitTime}`,
      };
    });

    setAssignedTickets((prev) => [...converted, ...prev]);
    setUnassignedQueue((prev) => prev.filter((u) => !selectedAssignIds.includes(u.id)));
    setTimeline((prev) => [
      {
        id: `tl-${Date.now()}`,
        title: `Assigned ${converted.length} Ticket(s) from Queue Ingress`,
        time: "Just now (UTC)",
        description: `Allocated ${converted.map((c) => c.id).join(", ")} to ${assignTargetAgent.split(" — ")[0]}. ${
          dispatchInstructions ? `Note: ${dispatchInstructions}` : ""
        }`,
        badge: dispatchNotify ? "TELEGRAM + SLACK DISPATCHED" : "ASSIGNED SILENTLY",
        tone: "primary",
      },
      ...prev,
    ]);
    recordAudit({
      action: "agent.assign_tickets",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: `Assigned ${converted.length} ticket(s) (${converted.map((c) => c.id).join(", ")}) to ${assignTargetAgent}.`,
      module: "support-agent-detail",
    });
    toast({
      title: `Assigned ${converted.length} ticket(s)`,
      description: `Added to ${assignTargetAgent.split(" (")[0]}'s active queue.`,
      variant: "success",
    });
    setSelectedAssignIds([]);
    setSo0(false);
  };

  const handleConfirmReassignAll = () => {
    if (!confirmReassignChecked) {
      toast({
        title: "Confirmation required",
        description: "Confirm that the receiving agent has been notified before reassigning.",
        variant: "destructive",
      });
      return;
    }
    if (!handoffNotes.trim()) {
      toast({
        title: "Handoff note required",
        description: "Provide an operational justification note for SEC 17a-4 audit compliance.",
        variant: "destructive",
      });
      return;
    }
    const count = assignedTickets.length;
    setAssignedTickets([]);
    setTimeline((prev) => [
      {
        id: `tl-${Date.now()}`,
        title: `Bulk Reassigned All ${count} Tickets to ${reassignTarget}`,
        time: "Just now (UTC)",
        description: `Reason: ${handoffReason}. ${handoffNotes.trim()}`,
        badge: "FINRA 4511 HANDOVER LOGGED",
        tone: "tertiary",
      },
      ...prev,
    ]);
    recordAudit({
      action: "agent.reassign_all",
      entity: "SupportAgent",
      entityId: "OP-7822",
      summary: `Reassigned all ${count} active tickets from Marcus Vance to ${reassignTarget} (${handoffReason}).`,
      severity: "critical",
      module: "support-agent-detail",
    });
    toast({
      title: `Reassigned ${count} active ticket(s)`,
      description: `Ownership transferred to ${reassignTarget}.`,
      variant: "info",
    });
    setSo1(false);
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-high px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-on-surface-variant font-medium tracking-wide">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/15 text-primary font-bold text-[10px] uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              Telemetry Active
            </span>
            <span>Active Shift ({SHIFT_PRESETS[shiftIndex]})</span>
            <span className="text-muted-foreground/60">•</span>
            <span className="font-mono text-[11px] text-on-surface">LDN-DESK-04</span>
            <span className="text-muted-foreground/60">•</span>
            <span className="flex items-center gap-1 text-primary font-medium">
              <PortalIcon name="swap_calls" className="text-[14px]" />
              FIX Engine: &lt;1ms
            </span>
            <span className="text-muted-foreground/60">•</span>
            <span className="flex items-center gap-1 text-on-surface-variant">
              <PortalIcon name="verified_user" className="text-[14px] text-tertiary" />
              YubiKey Verified
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono">
              <PortalIcon name="lock_clock" className="text-[14px]" />
              <span>AUDIT: WORM-ENCRYPTED</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-on-surface-variant bg-surface px-2 py-0.5 rounded-md">
              <span>UTC 13:48:21</span>
            </span>
          </div>
        </div>

        <div className="p-6 md:p-8 space-y-6 max-w-[1600px] mx-auto w-full">
          <div className="space-y-4">
            <nav className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-muted-foreground">
              <button
                className="hover:text-primary transition-colors uppercase cursor-pointer"
                type="button"
                onClick={() => navigate("overview")}
              >
                Operations
              </button>
              <span>/</span>
              <button
                className="hover:text-primary transition-colors uppercase cursor-pointer"
                type="button"
                onClick={() => navigate("support")}
              >
                Support &amp; Helpdesk
              </button>
              <span>/</span>
              <button
                className="hover:text-primary transition-colors uppercase cursor-pointer"
                type="button"
                onClick={() => navigate("support-sla")}
              >
                SLA Management
              </button>
              <span>/</span>
              <span className="text-on-surface font-bold">Marcus Vance</span>
            </nav>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
              <div className="flex items-start gap-4">
                <div className="relative">
                  <div className="w-16 h-16 rounded-2xl bg-surface-container flex items-center justify-center text-primary font-headline text-2xl font-bold">
                    MV
                  </div>
                  <span className="absolute -bottom-1 -end-1 w-4 h-4 rounded-full bg-primary ring-2 ring-surface-container-lowest"></span>
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface tracking-tight">
                      Marcus Vance
                    </h1>
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-primary/10 text-primary font-semibold text-xs">
                      <span className="w-2 h-2 rounded-full bg-primary"></span>
                      On Target (SLA 98.8%)
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-surface-container text-xs font-mono font-medium text-muted-foreground">
                      ID #OP-7822
                    </span>
                  </div>
                  <p className="text-xs md:text-sm text-on-surface-variant">
                    Lead MLRO &amp; Operations Principal ·{" "}
                    <span className="font-mono text-xs text-on-surface">marcus.vance@terradesk.internal</span> ·{" "}
                    <span className="font-semibold text-primary">{assignedTickets.length} active open tickets</span> ·
                    Desk Shift {SHIFT_PRESETS[shiftIndex]}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-all"
                  type="button"
                  onClick={() => setSo0(true)}
                >
                  <PortalIcon name="person_add" className="text-[16px]" />
                  Assign Tickets
                </button>
                <button
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-error/10 hover:bg-error/20 text-error transition-all"
                  type="button"
                  onClick={() => setSo1(true)}
                >
                  <PortalIcon name="move_up" className="text-[16px]" />
                  Reassign All
                </button>
                <button
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-all"
                  type="button"
                  onClick={() => setProfileOpen(true)}
                >
                  <PortalIcon name="badge" className="text-[16px]" />
                  View Profile
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Open Tickets</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-primary">
                  <PortalIcon name="inbox" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">{assignedTickets.length}</span>
                  <span className="text-xs font-bold text-primary flex items-center">
                    <PortalIcon name="arrow_downward" className="text-[14px]" />
                    -3 vs yday
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">
                  {p1Count + p2Count} P1/P2 Urgent · {assignedTickets.length - (p1Count + p2Count)} P3/P4 Standard
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Avg 1st Response</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-primary">
                  <PortalIcon name="timer" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">1.2h</span>
                  <span className="text-xs font-bold text-primary flex items-center">-35m vs target</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">Desk threshold: &lt; 2.0h nominal</p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Avg Resolution</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-tertiary">
                  <PortalIcon name="task_alt" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">3.8h</span>
                  <span className="text-xs font-bold text-primary">98.4% On-time</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">Target &lt; 6.0h · Complex Esc.</p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">SLA Compliance</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-primary">
                  <PortalIcon name="verified" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-primary">98.8%</span>
                  <span className="text-xs font-bold text-primary">+3.8%</span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">Institutional target ≥ 95.0%</p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col justify-between col-span-2 md:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">CSAT Score</span>
                <span className="p-1.5 rounded-lg bg-surface-container text-tertiary">
                  <PortalIcon name="star" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-headline font-bold text-on-surface">
                    4.92<span className="text-lg font-normal text-muted-foreground">/5.0</span>
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-1 font-medium">98.5% positive · 48 reviews (30d)</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-surface-container-low px-6 pt-3 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2" id="ticketTabsNav">
                    <button
                      className={`px-4 py-2.5 rounded-t-xl text-xs transition-all flex items-center gap-2 ${
                        activeTab === "assigned"
                          ? "font-bold bg-surface-container-lowest text-primary shadow-sm"
                          : "font-semibold text-muted-foreground hover:text-on-surface"
                      }`}
                      id="tab-btn-assigned"
                      type="button"
                      onClick={() => setActiveTab("assigned")}
                    >
                      <span>Assigned Tickets</span>
                      <span className="px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px]">
                        {assignedTickets.length}
                      </span>
                    </button>
                    <button
                      className={`px-4 py-2.5 rounded-t-xl text-xs transition-all flex items-center gap-1.5 ${
                        activeTab === "activity"
                          ? "font-bold bg-surface-container-lowest text-primary shadow-sm"
                          : "font-semibold text-muted-foreground hover:text-on-surface"
                      }`}
                      id="tab-btn-activity"
                      type="button"
                      onClick={() => setActiveTab("activity")}
                    >
                      <PortalIcon name="timeline" className="text-[15px]" />
                      Recent Timeline ({timeline.length})
                    </button>
                    <button
                      className={`px-4 py-2.5 rounded-t-xl text-xs transition-all flex items-center gap-1.5 ${
                        activeTab === "feedback"
                          ? "font-bold bg-surface-container-lowest text-primary shadow-sm"
                          : "font-semibold text-muted-foreground hover:text-on-surface"
                      }`}
                      id="tab-btn-feedback"
                      type="button"
                      onClick={() => setActiveTab("feedback")}
                    >
                      <PortalIcon name="reviews" className="text-[15px]" />
                      CSAT Feedback (48)
                    </button>
                  </div>
                  <div className="flex items-center gap-2 pb-2">
                    <span className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-primary"></span>
                      Live Blotter Sync
                    </span>
                  </div>
                </div>

                {activeTab === "assigned" && (
                  <div className="p-6 space-y-4" id="tab-content-assigned">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface-container-low p-2.5 rounded-xl">
                      <div className="flex items-center gap-2 w-full sm:w-80 px-3 py-1.5 rounded-lg bg-surface-container-lowest text-xs text-on-surface">
                        <PortalIcon name="search" className="text-[16px] text-muted-foreground" />
                        <input
                          className="w-full bg-transparent border-0 outline-none text-xs placeholder:text-outline font-body"
                          placeholder="Filter tickets by ID, trader, or asset..."
                          type="text"
                          value={ticketSearch}
                          onChange={(e) => setTicketSearch(e.target.value)}
                        />
                      </div>
                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <div className="flex items-center gap-1 bg-surface-container-lowest p-1 rounded-lg text-xs font-medium text-muted-foreground">
                          {(
                            [
                              { key: "all", label: `All (${assignedTickets.length})` },
                              { key: "P1", label: `P1 Urgent (${p1Count})` },
                              { key: "P2", label: `P2 High (${p2Count})` },
                              { key: "P3", label: `P3 Medium (${p3Count})` },
                            ] as const
                          ).map((pill) => (
                            <button
                              key={pill.key}
                              className={`px-2.5 py-1 rounded-md text-[11px] transition-colors ${
                                priorityFilter === pill.key
                                  ? "bg-primary text-primary-foreground font-bold"
                                  : "hover:bg-surface-container"
                              }`}
                              type="button"
                              onClick={() => setPriorityFilter(pill.key)}
                            >
                              {pill.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead>
                          <tr className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider bg-surface-container-low/70">
                            <th className="py-3 px-4 rounded-s-xl">Ticket ID &amp; Subject</th>
                            <th className="py-3 px-3">Priority</th>
                            <th className="py-3 px-3">Category</th>
                            <th className="py-3 px-3">SLA Due</th>
                            <th className="py-3 px-3">Opened</th>
                            <th className="py-3 px-4 text-end rounded-e-xl">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y-0 space-y-2">
                          {filteredAssignedTickets.length === 0 ? (
                            <tr>
                              <td className="py-10 px-4 text-center text-muted-foreground" colSpan={6}>
                                {assignedTickets.length === 0
                                  ? "All tickets have been reassigned or resolved."
                                  : "No assigned tickets match your current filter."}
                              </td>
                            </tr>
                          ) : (
                            filteredAssignedTickets.map((t) => (
                              <tr key={t.id} className="hover:bg-surface-container transition-colors group">
                                <td className="py-3 px-4">
                                  <div className="flex items-start gap-2.5">
                                    <span className="font-mono font-bold text-on-surface group-hover:text-primary transition-colors mt-0.5">
                                      {t.id}
                                    </span>
                                    <div className="space-y-0.5">
                                      <p className="font-semibold text-on-surface line-clamp-1">{t.subject}</p>
                                      <span className="text-[11px] text-muted-foreground">{t.meta}</span>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  {t.priority === "P1" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error/15 text-error font-bold text-[11px]">
                                      <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping"></span>
                                      {t.priorityLabel}
                                    </span>
                                  )}
                                  {t.priority === "P2" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold text-[11px]">
                                      {t.priorityLabel}
                                    </span>
                                  )}
                                  {t.priority === "P3" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-bold text-[11px]">
                                      {t.priorityLabel}
                                    </span>
                                  )}
                                  {t.priority === "P4" && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high text-muted-foreground font-bold text-[11px]">
                                      {t.priorityLabel}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded-md bg-surface-container font-medium text-on-surface-variant">
                                    {t.category}
                                  </span>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-medium ${
                                      t.priority === "P1" ? "font-semibold text-tertiary" : "text-on-surface-variant"
                                    }`}
                                  >
                                    {t.priority === "P1" && <PortalIcon name="alarm" className="text-[14px]" />}
                                    {t.slaDue}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{t.opened}</td>
                                <td className="py-3 px-4 text-end whitespace-nowrap">
                                  <button
                                    className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors ${
                                      t.priority === "P1"
                                        ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                                        : "bg-surface-container-high hover:bg-primary hover:text-primary-foreground text-on-surface"
                                    }`}
                                    type="button"
                                    onClick={() => {
                                      recordAudit({
                                        action: "agent.inspect_ticket",
                                        entity: "SupportTicket",
                                        entityId: t.id,
                                        summary: `Opened ${t.id} in desk queue from Marcus Vance workload.`,
                                        module: "support-agent-detail",
                                      });
                                      navigate("support-tickets");
                                    }}
                                  >
                                    Inspect Ticket →
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-muted-foreground">
                      <span className="font-medium">
                        Showing{" "}
                        <strong className="text-on-surface">
                          {filteredAssignedTickets.length} of {assignedTickets.length}
                        </strong>{" "}
                        open assigned tickets
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                          {lastRefreshedLabel}
                        </span>
                        <button
                          className="px-3 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold"
                          type="button"
                          onClick={handleRefreshTickets}
                        >
                          Refresh Now
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "activity" && (
                  <div className="p-6 space-y-6" id="tab-content-activity">
                    <div className="relative ps-6 space-y-6 before:absolute before:start-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-container-highest">
                      {timeline.map((item) => (
                        <div key={item.id} className="relative group">
                          <span
                            className={`absolute -left-6 top-1.5 w-3.5 h-3.5 rounded-full ring-4 ring-surface-container-lowest ${
                              item.tone === "primary"
                                ? "bg-primary"
                                : item.tone === "tertiary"
                                  ? "bg-tertiary"
                                  : "bg-muted-foreground"
                            }`}
                          ></span>
                          <div className="bg-surface-container-low p-4 rounded-xl space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-on-surface">{item.title}</span>
                              <span className="text-[11px] font-mono text-muted-foreground">{item.time}</span>
                            </div>
                            <p className="text-xs text-on-surface-variant">{item.description}</p>
                            {item.badge && (
                              <div className="pt-2 flex items-center gap-2 text-[11px] font-mono text-primary font-semibold">
                                <span>{item.badge}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "feedback" && (
                  <div className="p-6 space-y-4" id="tab-content-feedback">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-tertiary-fixed flex items-center justify-center font-bold text-xs text-on-tertiary-fixed">
                              EA
                            </div>
                            <div>
                              <p className="text-xs font-bold text-on-surface">Elena Althaus</p>
                              <p className="text-[10px] text-muted-foreground">Phase 2 Funded Account ($200k)</p>
                            </div>
                          </div>
                          <div className="flex text-tertiary text-xs">
                            {[1, 2, 3, 4, 5].map((i) => (
                              <PortalIcon key={i} name="star" className="text-[16px]" fill />
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-on-surface-variant italic">
                          &ldquo;Marcus resolved my drawdown gap dispute in under 45 minutes with actual tick log
                          evidence. No other prop firm provides this level of institutional transparency. Outstanding
                          work.&rdquo;
                        </p>
                        <div className="text-[10px] font-mono text-muted-foreground flex items-center justify-between pt-1">
                          <span>Ticket #TCK-9214 · Trading &amp; Rules</span>
                          <span>Yesterday, 15:20 UTC</span>
                        </div>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center font-bold text-xs text-primary-foreground-fixed-variant">
                              LC
                            </div>
                            <div>
                              <p className="text-xs font-bold text-on-surface">Liam Chen</p>
                              <p className="text-[10px] text-muted-foreground">Funded Scaling Tier 3</p>
                            </div>
                          </div>
                          <div className="flex text-tertiary text-xs">
                            {[1, 2, 3, 4, 5].map((i) => (
                              <PortalIcon key={i} name="star" className="text-[16px]" fill />
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-on-surface-variant italic">
                          &ldquo;The fastest crypto withdrawal validation I&apos;ve experienced in prop trading. Very
                          reassuring to have a certified MLRO verify large payouts directly.&rdquo;
                        </p>
                        <div className="text-[10px] font-mono text-muted-foreground flex items-center justify-between pt-1">
                          <span>Ticket #TCK-9150 · Payouts &amp; Crypto</span>
                          <span>2 days ago</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-headline font-bold text-on-surface text-base">
                      Intraday Resolution Velocity (Today&apos;s Shift)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Ticket closures &amp; first-response latency distribution across {SHIFT_PRESETS[shiftIndex]}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                    PEAK VELOCITY: 11:00-14:00
                  </span>
                </div>
                <div className="w-full h-36 relative">
                  <svg className="w-full h-full text-primary" fill="none" preserveAspectRatio="none" viewBox="0 0 600 120">
                    <line stroke="currentColor" strokeDasharray="4 4" strokeOpacity="0.08" x1={0} x2={600} y1={20} y2={20}></line>
                    <line stroke="currentColor" strokeDasharray="4 4" strokeOpacity="0.08" x1={0} x2={600} y1={60} y2={60}></line>
                    <line stroke="currentColor" strokeDasharray="4 4" strokeOpacity="0.08" x1={0} x2={600} y1={100} y2={100}></line>
                    <defs>
                      <linearGradient id="velocityGrad" x1={0} x2={0} y1={0} y2={1}>
                        <stop offset="0%" stopColor="#4a7c59" stopOpacity={0.35}></stop>
                        <stop offset="100%" stopColor="#4a7c59" stopOpacity={0.0}></stop>
                      </linearGradient>
                    </defs>
                    <path
                      d="M 0,110 L 40,105 L 90,95 L 150,75 L 220,50 L 290,20 L 360,15 L 430,35 L 500,60 L 560,85 L 600,95 L 600,120 L 0,120 Z"
                      fill="url(#velocityGrad)"
                    ></path>
                    <path
                      d="M 0,110 L 40,105 L 90,95 L 150,75 L 220,50 L 290,20 L 360,15 L 430,35 L 500,60 L 560,85 L 600,95"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth={3}
                    ></path>
                    <circle cx={290} cy={20} fill="#faf6f0" r={4.5} stroke="currentColor" strokeWidth={2.5}></circle>
                    <circle cx={360} cy={15} fill="#4a7c59" r={4.5} stroke="#faf6f0" strokeWidth={2.5}></circle>
                    <circle cx={430} cy={35} fill="#faf6f0" r={4.5} stroke="currentColor" strokeWidth={2.5}></circle>
                  </svg>
                  <div className="flex justify-between text-[11px] font-mono text-muted-foreground pt-1 px-1">
                    <span>07:00 (Shift Open)</span>
                    <span>09:00</span>
                    <span>11:00 (LDN Peak)</span>
                    <span className="font-bold text-primary">13:30 (NY Open Cross)</span>
                    <span>15:00</span>
                    <span>16:00 (Shift Close)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-on-surface text-base">Workload Heatmap</h3>
                  <span className="text-[11px] font-semibold text-muted-foreground">Last 14 Days</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Distribution across 8-hour shift blocks. Peak resolution density centers around the London / NY
                  overlap.
                </p>
                <div className="space-y-1.5">
                  <div className="grid grid-cols-14 gap-1 text-[9px] font-mono text-muted-foreground text-center">
                    {Array.from({ length: 14 }, (_, i) => (
                      <span key={i} className={i === 13 ? "font-bold text-primary" : ""}>
                        {i + 1}
                      </span>
                    ))}
                  </div>
                  {[
                    [
                      "#eaf2ec",
                      "#9ec5a8",
                      "#eaf2ec",
                      "#9ec5a8",
                      "#4a7c59",
                      "#eaf2ec",
                      "bg-surface-container",
                      "bg-surface-container",
                      "#9ec5a8",
                      "#4a7c59",
                      "#9ec5a8",
                      "#4a7c59",
                      "#9ec5a8",
                      "#4a7c59",
                    ],
                    [
                      "#9ec5a8",
                      "#4a7c59",
                      "#4a7c59",
                      "#2d5038",
                      "#4a7c59",
                      "#9ec5a8",
                      "bg-surface-container",
                      "bg-surface-container",
                      "#4a7c59",
                      "#2d5038",
                      "#2d5038",
                      "#4a7c59",
                      "#4a7c59",
                      "#2d5038",
                    ],
                    [
                      "#4a7c59",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                      "#4a7c59",
                      "bg-surface-container",
                      "bg-surface-container",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                      "#2d5038",
                    ],
                    [
                      "#9ec5a8",
                      "#4a7c59",
                      "#9ec5a8",
                      "#4a7c59",
                      "#9ec5a8",
                      "#eaf2ec",
                      "bg-surface-container",
                      "bg-surface-container",
                      "#4a7c59",
                      "#4a7c59",
                      "#9ec5a8",
                      "#4a7c59",
                      "#4a7c59",
                      "#9ec5a8",
                    ],
                  ].map((row, rowIdx) => (
                    <div key={rowIdx} className="grid grid-cols-14 gap-1">
                      {row.map((c, idx) => (
                        <div
                          key={idx}
                          className={`h-6 rounded ${c.startsWith("bg-") ? c : ""}`}
                          style={c.startsWith("#") ? { backgroundColor: c } : undefined}
                        ></div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                  <span>0 tickets / hr</span>
                  <div className="flex items-center gap-1">
                    <span className="w-3 h-3 rounded bg-surface-container"></span>
                    <span className="w-3 h-3 rounded bg-[#eaf2ec]"></span>
                    <span className="w-3 h-3 rounded bg-[#9ec5a8]"></span>
                    <span className="w-3 h-3 rounded bg-[#4a7c59]"></span>
                    <span className="w-3 h-3 rounded bg-[#2d5038]"></span>
                  </div>
                  <span>8+ tickets / hr</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-on-surface text-base">Workload by Category</h3>
                  <span className="text-xs font-semibold text-muted-foreground">30-Day Distribution</span>
                </div>
                <div className="space-y-3.5 pt-1">
                  {[
                    { name: "Trading & Rules", pct: "38%", tck: "38% · 42 tck", color: "bg-primary" },
                    { name: "KYC & Sanctions", pct: "24%", tck: "24% · 26 tck", color: "bg-primary-container" },
                    { name: "Technical & Bridge", pct: "20%", tck: "20% · 22 tck", color: "bg-tertiary-container" },
                    { name: "Payouts & Escrow", pct: "18%", tck: "18% · 20 tck", color: "bg-tertiary" },
                  ].map((cat) => (
                    <div key={cat.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-on-surface">{cat.name}</span>
                        <span className="font-mono text-muted-foreground font-bold">{cat.tck}</span>
                      </div>
                      <div className="w-full bg-surface-container rounded-full h-2 overflow-hidden">
                        <div className={`${cat.color} h-full rounded-full`} style={{ width: cat.pct }}></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-3">
                <h3 className="font-headline font-bold text-on-surface text-base">Quick Desk Actions</h3>
                <div className="space-y-2 pt-1">
                  <button
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-start transition-colors group"
                    type="button"
                    onClick={() => setNoteComposerOpen((v) => !v)}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-on-surface">
                      <PortalIcon name="edit_note" className="text-[18px] text-primary" />
                      Log Manual Escalation Note
                    </span>
                    <PortalIcon
                      name="arrow_forward"
                      className="text-[16px] text-muted-foreground group-hover:translate-x-0.5 transition-transform"
                    />
                  </button>
                  {noteComposerOpen && (
                    <div className="p-3 rounded-xl bg-surface-container space-y-2">
                      <textarea
                        className="w-full p-2.5 rounded-lg bg-surface-container-lowest text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary resize-none"
                        placeholder="Enter supervisor escalation observation..."
                        rows={2}
                        value={escalationNote}
                        onChange={(e) => setEscalationNote(e.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          className="px-2.5 py-1 rounded-lg bg-surface-container-high text-xs font-semibold text-muted-foreground"
                          type="button"
                          onClick={() => setNoteComposerOpen(false)}
                        >
                          Cancel
                        </button>
                        <button
                          className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
                          type="button"
                          onClick={handleLogEscalationNote}
                        >
                          Append to Timeline
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-start transition-colors group"
                    type="button"
                    onClick={handleRerouteHighPriority}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-on-surface">
                      <PortalIcon name="bolt" className="text-[18px] text-tertiary" />
                      Re-route High Priority to Tier-2 Standby
                    </span>
                    <PortalIcon
                      name="arrow_forward"
                      className="text-[16px] text-muted-foreground group-hover:translate-x-0.5 transition-transform"
                    />
                  </button>

                  <button
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-start transition-colors group"
                    type="button"
                    onClick={handleExportShiftReport}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-on-surface">
                      <PortalIcon name="picture_as_pdf" className="text-[18px] text-on-surface-variant" />
                      Export Agent Shift Performance Report
                    </span>
                    <PortalIcon
                      name="arrow_forward"
                      className="text-[16px] text-muted-foreground group-hover:translate-x-0.5 transition-transform"
                    />
                  </button>

                  <button
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-start transition-colors group"
                    type="button"
                    onClick={handleCycleShift}
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-on-surface">
                      <PortalIcon name="schedule" className="text-[18px] text-primary" />
                      Adjust Shift ({SHIFT_PRESETS[shiftIndex].split(" (")[0]})
                    </span>
                    <PortalIcon
                      name="arrow_forward"
                      className="text-[16px] text-muted-foreground group-hover:translate-x-0.5 transition-transform"
                    />
                  </button>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-on-surface text-base">Compliance Credentials</h3>
                  <PortalIcon name="verified_user" className="text-[18px] text-primary" />
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <PortalIcon name="gavel" className="text-[18px]" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface">FINRA Series 24</p>
                      <p className="text-[11px] text-muted-foreground">General Securities Principal</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low">
                    <div className="w-8 h-8 rounded-lg bg-tertiary/15 text-tertiary flex items-center justify-center shrink-0">
                      <PortalIcon name="policy" className="text-[18px]" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface">CAMS Certified</p>
                      <p className="text-[11px] text-muted-foreground">Anti-Money Laundering Specialist</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <PortalIcon name="verified" className="text-[18px]" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface">MiFID II Level 3</p>
                      <p className="text-[11px] text-muted-foreground">Delegated Reporting Officer</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="w-full bg-surface-container-low rounded-2xl p-5 text-xs text-on-surface-variant flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-semibold text-on-surface flex items-center gap-1.5">
                <PortalIcon name="shield" className="text-[16px] text-primary" />
                SEC Rule 17a-4 &amp; MiFID II Compliant Operator Audit Log
              </p>
              <p className="text-[11px] text-muted-foreground font-mono">
                Marcus Vance session ID: LND-SES-8841209 · Cryptographic Hash: 0x9f18b488a03f419c · Storage: Immutable
                WORM Vault Active
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="px-3 py-1 rounded-full bg-surface-container font-mono text-[11px] text-muted-foreground">
                Node: LDN-04-WORM-VAULT
              </span>
              <button
                className="px-3 py-1 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold transition-colors"
                type="button"
                onClick={handleDownloadAuditLog}
              >
                Download Audit Log
              </button>
            </div>
          </div>
        </div>
      </div>

      {profileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setProfileOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-headline font-bold">
                  MV
                </div>
                <div>
                  <h3 className="font-headline font-bold text-base text-on-surface">Marcus Vance (#OP-7822)</h3>
                  <p className="text-xs text-muted-foreground">Lead MLRO &amp; Operations Principal</p>
                </div>
              </div>
              <button
                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground"
                type="button"
                onClick={() => setProfileOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="bg-surface-container-low p-4 rounded-xl text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Desk Terminal:</span>
                <span className="font-mono font-semibold text-on-surface">LDN-DESK-04 (YubiKey 5C NFC)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Current Shift:</span>
                <span className="font-semibold text-on-surface">{SHIFT_PRESETS[shiftIndex]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Licenses:</span>
                <span className="font-semibold text-primary">FINRA Series 24 · CAMS · MiFID L3</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Escalation Authority:</span>
                <span className="font-semibold text-on-surface">Up to $50,000 Equity Credit</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
                type="button"
                onClick={() => setProfileOpen(false)}
              >
                Close
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate("support-sla");
                }}
              >
                Open SLA Roster
              </button>
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <>
          <div className="fixed inset-0 bg-black/45 backdrop-blur-xs z-40" onClick={() => setSo0(false)}></div>
          <aside
            className="fixed top-0 end-0 h-full w-full max-w-[640px] bg-surface z-50 flex flex-col shadow-2xl rounded-s-2xl overflow-hidden"
            id="ticket-slideover"
          >
            <div className="px-6 pt-5 pb-4 bg-surface-container-low flex flex-col gap-3 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-mono font-bold tracking-wider uppercase bg-secondary-container text-on-secondary-container">
                    <PortalIcon name="move_to_inbox" className="text-[13px] text-primary" />
                    {"Dispatch & Workload Allocation // Queue Ingress"}
                  </span>
                </div>
                <button
                  className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  title="Close Sheet"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <PortalIcon name="assignment_add" className="text-primary text-[22px]" />
                  <h2 className="font-headline text-xl font-bold text-on-surface">Assign Tickets to Marcus Vance</h2>
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Select unassigned queue tickets or transfer tickets from secondary triage pools to Marcus Vance (
                  <span className="font-mono font-semibold text-on-surface-variant">#OP-7822</span>).
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/20 ring-2 ring-primary flex items-center justify-center font-headline text-xs font-bold text-primary shrink-0">
                    MV
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-on-surface">Marcus Vance</span>
                      <span className="text-[11px] text-muted-foreground font-medium">(Lead MLRO &amp; Ops Principal)</span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground font-medium">
                      <span className="text-on-surface font-semibold">{assignedTickets.length} Open Tickets</span>
                      <span>•</span>
                      <span className="text-primary font-semibold">
                        {Math.min(100, Math.round((assignedTickets.length / 15) * 100))}% Capacity
                      </span>
                      <span>•</span>
                      <span className="text-outline">07:00–16:00 UTC</span>
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-tertiary font-semibold flex items-center gap-1.5 self-end sm:self-center bg-tertiary-fixed/40 px-2 py-1 rounded-md shrink-0">
                  <PortalIcon name="info" className="text-[14px]" />
                  Max Desk Load: 15
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="space-y-3">
                <div className="relative">
                  <PortalIcon name="search" className="absolute start-3 top-2.5 text-outline text-[18px]" />
                  <input
                    className="w-full bg-surface-container-low ps-9 pe-4 py-2 rounded-xl text-xs text-on-surface placeholder:text-outline outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary transition-all font-body"
                    placeholder="Search unassigned queue by ID, trader, issue..."
                    type="text"
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                    {(
                      [
                        { key: "all", label: `All Unassigned (${unassignedQueue.length})` },
                        {
                          key: "P1",
                          label: `P1 Urgent (${unassignedQueue.filter((u) => u.priority === "P1").length})`,
                        },
                        {
                          key: "P2",
                          label: `P2 High (${unassignedQueue.filter((u) => u.priority === "P2").length})`,
                        },
                        {
                          key: "P3",
                          label: `P3 Standard (${unassignedQueue.filter((u) => u.priority === "P3").length})`,
                        },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.key}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                          assignPriorityFilter === chip.key
                            ? "bg-primary text-primary-foreground shadow-sm font-bold"
                            : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant"
                        }`}
                        type="button"
                        onClick={() => setAssignPriorityFilter(chip.key)}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      className="text-primary hover:underline font-semibold text-[11px]"
                      type="button"
                      onClick={() => setSelectedAssignIds(filteredUnassignedQueue.map((u) => u.id))}
                    >
                      Select All ({filteredUnassignedQueue.length})
                    </button>
                    <span className="text-muted-foreground/60">•</span>
                    <button
                      className="text-muted-foreground hover:underline text-[11px]"
                      type="button"
                      onClick={() => setSelectedAssignIds([])}
                    >
                      Clear Selection
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface-variant">
                  <span className="flex items-center gap-1.5 text-primary font-bold">
                    <PortalIcon name="check_circle" className="text-[16px]" />
                    {selectedAssignIds.length} Tickets Selected
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    New Load: {assignedTickets.length + selectedAssignIds.length} / 15
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {filteredUnassignedQueue.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground bg-surface-container-low rounded-xl">
                    No matching unassigned tickets remaining.
                  </div>
                ) : (
                  filteredUnassignedQueue.map((u) => {
                    const checked = selectedAssignIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`block p-4 rounded-xl shadow-sm transition-all cursor-pointer ${
                          checked ? "bg-surface-container-lowest ring-1 ring-primary/40" : "bg-surface-container-low"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            checked={checked}
                            className="mt-1 w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                            type="checkbox"
                            onChange={() => toggleAssignSelect(u.id)}
                          />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 truncate">
                                <span className="font-mono text-xs font-bold text-primary">{u.id}</span>
                                <span className="text-xs font-bold text-on-surface truncate">{u.subject}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                                  u.priority === "P1"
                                    ? "bg-error-container text-destructive-foreground-container"
                                    : u.priority === "P2"
                                      ? "bg-tertiary-container text-on-tertiary-container"
                                      : "bg-secondary-container text-on-secondary-container"
                                }`}
                              >
                                {u.priorityLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              Trader: <span className="font-semibold text-on-surface">{u.trader}</span> ({u.account})
                            </div>
                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-surface-container text-muted-foreground">
                              <div className="flex items-center gap-3">
                                <span className="flex items-center gap-1 text-error font-medium">
                                  <PortalIcon name="alarm" className="text-[13px]" />
                                  SLA Due: {u.slaDue}
                                </span>
                                <span>Wait Time: {u.waitTime}</span>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-medium text-on-surface-variant">
                                {u.category}
                              </span>
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="p-5 rounded-xl bg-surface-container-low space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <PortalIcon name="tune" className="text-[16px] text-primary" />
                  Dispatch Parameters &amp; Directives
                </h3>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Target Agent</label>
                  <div className="relative">
                    <select
                      className="w-full bg-surface-container-lowest px-3 py-2.5 rounded-xl text-xs text-on-surface appearance-none outline-none focus:ring-1 focus:ring-primary cursor-pointer font-medium"
                      value={assignTargetAgent}
                      onChange={(e) => setAssignTargetAgent(e.target.value)}
                    >
                      <option>Marcus Vance (Lead MLRO &amp; Ops Principal) — 65% Capacity</option>
                      <option>Elena Rostova (Senior Risk Analyst) — 80% Capacity</option>
                      <option>Liam Gallagher (Execution Specialist) — 45% Capacity</option>
                      <option>Sophia Chen (Compliance Associate) — 30% Capacity</option>
                    </select>
                    <PortalIcon
                      name="expand_more"
                      className="absolute end-3 top-2.5 text-muted-foreground pointer-events-none text-[18px]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Priority Policy Override</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { val: "preserve", label: "Preserve Current" },
                        { val: "p1", label: "Elevate to P1" },
                        { val: "normal", label: "Normal Cadence" },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.val}
                        className={`flex items-center justify-center gap-1.5 p-2 rounded-xl text-xs font-semibold bg-surface-container-lowest cursor-pointer ${
                          priorityOverride === opt.val ? "border-2 border-primary text-primary" : "text-muted-foreground"
                        }`}
                      >
                        <input
                          checked={priorityOverride === opt.val}
                          className="sr-only"
                          name="priority_override"
                          type="radio"
                          onChange={() => setPriorityOverride(opt.val)}
                        />
                        {priorityOverride === opt.val && <span className="w-2 h-2 rounded-full bg-primary"></span>}
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-on-surface">
                      Supervisor Handoff Instructions &amp; Operational Note
                    </label>
                    <span className="text-[10px] text-tertiary font-mono">FINRA 4511 / SEC 17a-4</span>
                  </div>
                  <textarea
                    className="w-full bg-surface-container-lowest p-3 rounded-xl text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed font-body"
                    rows={3}
                    value={dispatchInstructions}
                    onChange={(e) => setDispatchInstructions(e.target.value)}
                  />
                </div>
                <div className="pt-2 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-on-surface block">Dispatch Notification</span>
                    <span className="text-[11px] text-muted-foreground block">
                      Send immediate Telegram &amp; Slack desktop chime to operator
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      checked={dispatchNotify}
                      className="sr-only peer"
                      type="checkbox"
                      onChange={(e) => setDispatchNotify(e.target.checked)}
                    />
                    <div className="w-9 h-5 bg-surface-container-high peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-surface-container-lowest after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-on-primary after:border-surface-container-highest after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                  </label>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-surface-container-low flex items-center justify-between gap-4 shrink-0 shadow-[0_-4px_16px_rgba(0,0,0,0.03)]">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline-block text-[11px] text-muted-foreground font-mono">
                  Capacity after assign:{" "}
                  <span className="font-bold text-on-surface">
                    {assignedTickets.length + selectedAssignIds.length}/15
                  </span>
                </span>
                <button
                  className="px-5 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold rounded-xl shadow-sm flex items-center gap-2 transition-all"
                  type="button"
                  onClick={handleConfirmAssign}
                >
                  <span>
                    Assign {selectedAssignIds.length} Ticket{selectedAssignIds.length === 1 ? "" : "s"} to{" "}
                    {assignTargetAgent.split(" (")[0]}
                  </span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          style={{ backgroundColor: "rgba(46, 50, 48, 0.62)", backdropFilter: "blur(4px)" }}
          onClick={() => setSo1(false)}
        >
          <div
            aria-describedby="modal-desc"
            aria-labelledby="modal-title"
            aria-modal="true"
            className="relative w-full max-w-[580px] bg-[#faf8f5] rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col my-auto"
            role="alertdialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-tertiary via-[#c25e38] to-primary"></div>
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 shadow-sm">
                    <PortalIcon name="swap_horiz" className="text-[26px]" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-200/80 text-amber-900">
                        Desk Handover
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground">AUDIT-TFR-2026</span>
                    </div>
                    <h2 className="font-headline font-bold text-xl text-on-surface leading-snug" id="modal-title">
                      Reassign All Tickets Assigned to Marcus Vance?
                    </h2>
                    <p className="text-xs text-muted-foreground leading-relaxed" id="modal-desc">
                      Warning: This action will immediately transfer ownership of all{" "}
                      <strong className="text-on-surface font-bold">
                        {assignedTickets.length} active in-flight tickets
                      </strong>{" "}
                      currently assigned to Marcus Vance (<span className="font-mono text-primary font-bold">#OP-7822</span>
                      ).
                    </p>
                  </div>
                </div>
                <button
                  aria-label="Dismiss alert dialog"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors flex-shrink-0"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="bg-amber-50/80 rounded-xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center gap-2 text-amber-900">
                  <PortalIcon name="warning" className="text-[18px]" />
                  <span className="text-xs font-bold uppercase tracking-wide">
                    {assignedTickets.length} Active Tickets Requiring Immediate Reallocation
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest/90 flex flex-col justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-error animate-ping"></span>
                      <span className="text-[11px] font-bold text-error uppercase tracking-tight">
                        {p1Count} Urgent (P1)
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold text-error/90 mt-1 leading-tight">
                      Next SLA breach due in 42m
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest/90 flex flex-col justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                      <span className="text-[11px] font-bold text-amber-900 uppercase tracking-tight">
                        {p2Count} High (P2)
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1 leading-tight">Avg response ~1h 14m</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-lowest/90 flex flex-col justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-primary"></span>
                      <span className="text-[11px] font-bold text-on-surface uppercase tracking-tight">
                        {assignedTickets.length - p1Count - p2Count} Standard
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1 leading-tight">P3 &amp; P4 General queues</p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface flex items-center gap-1" htmlFor="assignee-select">
                    Select Target Agent or Operational Desk
                    <span className="text-error">*</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground">Active floor: 14 operators online</span>
                </div>
                <div className="relative">
                  <select
                    className="w-full appearance-none bg-surface-container-lowest rounded-xl py-2.5 ps-3.5 pe-10 text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm transition-all cursor-pointer"
                    id="assignee-select"
                    value={reassignTarget}
                    onChange={(e) => setReassignTarget(e.target.value)}
                  >
                    <option value="Sarah Jenkins">
                      Sarah Jenkins (Senior Triage Lead · 4 Active Tickets · Capacity 40%) ★ RECOMMENDED
                    </option>
                    <option value="Elena Rostova">
                      Elena Rostova (Compliance &amp; KYC Specialist · 5 Tickets · Capacity 50%)
                    </option>
                    <option value="David Kim">
                      David Kim (Technical Bridge &amp; FIX Specialist · 6 Tickets · Capacity 60%)
                    </option>
                    <option value="Senior Escalation Pool">Senior Escalation Pool (Unassigned Standby Queue)</option>
                    <option value="Round-Robin Shift Pool">
                      Distribute Evenly Across Active Shift Agents (Round-Robin)
                    </option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center px-3 text-muted-foreground">
                    <PortalIcon name="expand_more" className="text-[20px]" />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface flex items-center gap-1">
                    Reassignment Reason &amp; Operational Justification
                    <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Required for Audit Trail</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    "Shift Handoff / End of Shift",
                    "Emergency Leave / Offline",
                    "Workload Load-Balancing",
                    "Specialist Desk Escalation",
                  ].map((reason) => (
                    <label
                      key={reason}
                      className={`flex items-center gap-2 p-2 rounded-xl cursor-pointer transition-colors ${
                        handoffReason === reason
                          ? "bg-surface-container-high font-semibold text-on-surface"
                          : "bg-surface-container-lowest text-muted-foreground hover:bg-surface-container-high"
                      }`}
                    >
                      <input
                        checked={handoffReason === reason}
                        className="accent-primary w-3.5 h-3.5"
                        name="handoff-reason"
                        type="radio"
                        onChange={() => setHandoffReason(reason)}
                      />
                      <span className="text-[11px]">{reason}</span>
                    </label>
                  ))}
                </div>
                <div className="relative">
                  <textarea
                    className="w-full bg-surface-container-lowest rounded-xl p-3 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm leading-relaxed resize-none"
                    id="handoff-notes"
                    maxLength={500}
                    placeholder="Provide context for the receiving agent..."
                    rows={3}
                    value={handoffNotes}
                    onChange={(e) => setHandoffNotes(e.target.value)}
                  />
                  <div className="flex items-center justify-between mt-1 px-1">
                    <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-mono">
                      <PortalIcon name="schedule" className="text-[12px]" />
                      Signed timestamp: 13:58:12 UTC
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground" id="char-counter">
                      {handoffNotes.length} / 500 chars
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-container space-y-2.5">
                <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                  <input
                    checked={confirmReassignChecked}
                    className="accent-primary w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                    type="checkbox"
                    onChange={(e) => setConfirmReassignChecked(e.target.checked)}
                  />
                  <span className="text-xs font-semibold text-on-surface select-none">
                    I confirm that the receiving agent has been notified and active SLA breach timers have been reviewed.
                  </span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 bg-surface-container-high/40 flex flex-wrap items-center justify-end gap-3">
              <button
                className="px-4 py-2.5 bg-surface-container-lowest hover:bg-surface-container text-on-surface rounded-xl font-semibold text-xs transition-colors shadow-sm"
                type="button"
                onClick={() => setSo1(false)}
              >
                Cancel &amp; Keep Current Assignments
              </button>
              <button
                className="px-5 py-2.5 bg-[#c25e38] hover:bg-[#a84d2b] text-white font-bold text-xs rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50"
                disabled={!confirmReassignChecked}
                type="button"
                onClick={handleConfirmReassignAll}
              >
                <span>Confirm &amp; Reassign All {assignedTickets.length} Tickets</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
