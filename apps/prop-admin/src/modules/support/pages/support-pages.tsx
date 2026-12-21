"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_SUPPORT_MACROS,
  interpolateSupportMacro,
  type SupportMacroTemplate,
} from "@pfaas/platform-core";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { getSupportRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { makeTermResolver, plural, resolveTermsInString } from "@/lib/platform/terminology";
import { getTenantTickets, getTraderForUser, hashStr } from "@/lib/platform/mock-data";
import { resolveTicket, escalateTicket, appendTicketReply, effectiveTicketStatus, effectiveTicketMessages, useTicketVersion, createSupportTicket, getCreatedTickets } from "@/modules/support/support-store";
import { escalateTicketToAppeal, useAppeals } from "@/lib/appeals-store";
import { useRiskAlerts } from "@/lib/risk-rules-store";
import type { SupportTicket } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, ticketPriorityTone, ticketStatusTone } from "@/components/platform/status";
import { DonutSeries } from "@/components/platform/charts";
import { toast } from "@/hooks/use-toast";
import {
  LifeBuoy,
  Inbox,
  AlertTriangle,
  Clock,
  CheckCircle2,
  BookOpen,
  FileText,
  MessageSquare,
  Paperclip,
  Send,
  User,
  AlertCircle,
  ChevronUp,
  ChevronDown,
  Search,
  Plus,
  Pencil,
  Trash2,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function avgResponseHours(tickets: SupportTicket[]): number {
  const withReplies = tickets.filter((t) => t.lastReplyAt);
  if (!withReplies.length) return 0;
  let total = 0;
  for (const t of withReplies) {
    const created = new Date(t.createdAt).getTime();
    const replied = new Date(t.lastReplyAt!).getTime();
    total += Math.max(1, (replied - created) / (1000 * 60 * 60));
  }
  return Math.round(total / withReplies.length);
}

/**
 * Derive SLA target (in hours) from priority — used by the Ticket Detail
 * Sheet KPI strip. The mock SupportTicket has no `slaHours` field, so we
 * project from the existing `priority` field deterministically.
 */
function slaHoursFor(priority: SupportTicket["priority"]): number {
  switch (priority) {
    case "urgent": return 4;
    case "high": return 8;
    case "medium": return 24;
    case "low": return 48;
  }
}

/**
 * Live SLA countdown hook. Returns a formatted "Hh Mm" / "Xh ago" string
 * that ticks every 60 seconds so the drawer's SLA cell reflects the
 * real time remaining until the deadline (createdAt + slaHoursFor)
 * instead of a static "{slaHoursFor}h" placeholder. Round 4 fix.
 *
 * If the ticket is already resolved/closed, returns the elapsed time
 * since deadline (positive number formatted as "Xh ago") so the operator
 * sees how late the response was.
 */
function useSlaRemaining(createdAt: string, priority: SupportTicket["priority"], status: SupportTicket["status"]): string {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  // Re-evaluate on every render (hook re-subscribes via the ticker).
  const slaMs = slaHoursFor(priority) * 60 * 60 * 1000;
  const created = new Date(createdAt).getTime();
  const deadline = created + slaMs;
  const now = Date.now();
  const isClosed = status === "resolved" || status === "closed";
  if (isClosed) {
    // Show how long after deadline the ticket sat (or "on time" if before)
    const closed = Date.now();
    const delta = closed - deadline;
    if (delta <= 0) return "On time";
    const hours = Math.floor(delta / (60 * 60 * 1000));
    const mins = Math.floor((delta % (60 * 60 * 1000)) / (60 * 1000));
    return hours > 0 ? `${hours}h ${mins}m late` : `${mins}m late`;
  }
  const remaining = deadline - now;
  if (remaining <= 0) {
    const overdue = -remaining;
    const hours = Math.floor(overdue / (60 * 60 * 1000));
    const mins = Math.floor((overdue % (60 * 60 * 1000)) / (60 * 1000));
    return hours > 0 ? `${hours}h ${mins}m over` : `${mins}m over`;
  }
  const hours = Math.floor(remaining / (60 * 60 * 1000));
  const mins = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
  return hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`;
}

/**
 * Live SLA countdown cell — wraps the useSlaRemaining hook so it can be
 * rendered inside the conditional Sheet drawer without breaking rules of
 * hooks (the parent <Sheet> only renders its body when open).
 */
function SlaTimerCell({ ticket, status }: { ticket: SupportTicket; status: SupportTicket["status"] }) {
  const remaining = useSlaRemaining(ticket.createdAt, ticket.priority, status);
  return (
    <div className="rounded-lg border p-2 text-center">
      <Clock className="h-3 w-3 mx-auto text-amber-600 mb-1" />
      <div className="text-[10px] text-muted-foreground">SLA</div>
      <div className="text-xs font-medium tabular-nums">{remaining}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Deterministic conversation thread generator                          */
/* ------------------------------------------------------------------ */

interface ConversationMessage {
  author: string;
  authorInitials: string;
  body: string;
  timestamp: string;
  fromTrader: boolean;
}

const TRADER_OPENERS = [
  "Hi team, I'm seeing the issue described above and would appreciate a quick look.",
  "Following up — this is still blocking my trading session today.",
  "Any update on this? I'd like to get back to the challenge before the daily reset.",
  "Thanks for the reply. I've attached the screenshot showing the error.",
  "Could you also confirm whether the payout window re-opens once this is resolved?",
];

const AGENT_OPENERS = [
  "Thanks for reaching out — I've pulled up your account and I'm investigating now.",
  "I can confirm this is a known issue on our side; engineering is rolling out a fix this afternoon.",
  "Could you share the exact timestamp when this last occurred? I'll cross-reference the logs.",
  "Good news — the rule engine has been recalibrated; please refresh your dashboard in 5 minutes.",
  "I've escalated this to Tier 2 support. You should hear back within the SLA window.",
];

function conversationFor(t: SupportTicket): ConversationMessage[] {
  const seed = hashStr(t.id);
  // Build 3 deterministic messages anchored on createdAt; spacing of 2h, 5h.
  const created = new Date(t.createdAt).getTime();
  const mkTs = (hoursAgo: number) => new Date(created + hoursAgo * 3_600_000).toISOString();
  const traderIdx = seed % TRADER_OPENERS.length;
  const agentIdx = (seed >>> 3) % AGENT_OPENERS.length;
  const traderInitials = t.traderName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return [
    {
      author: t.traderName,
      authorInitials: traderInitials,
      body: TRADER_OPENERS[traderIdx],
      timestamp: mkTs(0),
      fromTrader: true,
    },
    {
      author: t.assignee ?? "Support Agent",
      authorInitials: (t.assignee ?? "SA")
        .split(" ")
        .map((p) => p[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
      body: AGENT_OPENERS[agentIdx],
      timestamp: mkTs(2),
      fromTrader: false,
    },
    {
      author: t.traderName,
      authorInitials: traderInitials,
      body: TRADER_OPENERS[(traderIdx + 2) % TRADER_OPENERS.length],
      timestamp: mkTs(5),
      fromTrader: true,
    },
  ];
}

interface InternalNote {
  author: string;
  body: string;
  timestamp: string;
}

function internalNotesFor(t: SupportTicket): InternalNote[] {
  const seed = hashStr(t.id);
  const created = new Date(t.createdAt).getTime();
  const mkTs = (h: number) => new Date(created + h * 3_600_000).toISOString();
  const authors = ["Sarah K.", "Marcus T.", "Elena R."];
  const notes = [
    "Triaged to billing tier — confirmed the trader is on the 100k challenge plan.",
    "Cross-referenced with the trading log; the rule-engine recalc is plausible.",
  ];
  return notes.map((body, i) => ({
    author: authors[(seed >>> (i * 2)) % authors.length],
    body,
    timestamp: mkTs(i + 1),
  }));
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

export function SupportOverviewPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const trader = getTraderForUser(user);
  const caps = getSupportRoleCapabilities(user);
  useTicketVersion();
  const tickets = [...getCreatedTickets(tid), ...getTenantTickets(tid)]
    .filter((t) => !trader || t.traderName === trader.name)
    .map((t) => ({ ...t, status: effectiveTicketStatus(t) }));

  const [newOpen, setNewOpen] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newCategory, setNewCategory] = useState<SupportTicket["category"]>("trading");
  const [newPriority, setNewPriority] = useState<SupportTicket["priority"]>("medium");
  const [newDetails, setNewDetails] = useState("");

  function submitNewTicket() {
    if (!newSubject.trim()) return;
    const created = createSupportTicket({
      tenantId: tid,
      subject: newSubject.trim(),
      traderName: trader?.name ?? user.name ?? "Trader",
      accountName: trader ? `${trader.name} Account` : "Self-Service Desk",
      category: newCategory,
      priority: newPriority,
    });
    toast({
      title: "Support ticket created",
      description: `Ticket #${created.id} opened (${created.priority} priority).`,
    });
    setNewSubject("");
    setNewDetails("");
    setNewOpen(false);
  }

  const open = tickets.filter((t) => t.status === "open" || t.status === "in-progress").length;
  const urgent = tickets.filter((t) => t.priority === "urgent" && t.status !== "closed" && t.status !== "resolved").length;
  const resolvedToday = tickets.filter((t) => t.status === "resolved").length;
  const avg = avgResponseHours(tickets);
  const recent = tickets
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);
  const buckets = (["urgent", "high", "medium", "low"] as const).map((p) => ({
    label: p.charAt(0).toUpperCase() + p.slice(1),
    value: tickets.filter((t) => t.priority === p).length,
    color:
      p === "urgent" ? "#dc2626" :
      p === "high" ? "#ea580c" :
      p === "medium" ? "#0d9488" : "#94a3b8",
  }));
  return (
    <Page>
      <PageHeader
        title="Support"
        description={`Ticketing and ${term("trader").toLowerCase()} assistance across ${tenant.branding.name}.`}
        icon={LifeBuoy}
        actions={
          caps.canCreateTicket ? (
            <Button size="sm" className="whitespace-nowrap" onClick={() => setNewOpen(true)}>
              <Inbox className="me-1.5 h-4 w-4" /> New Ticket
            </Button>
          ) : undefined
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Open Tickets" value={open} icon={Inbox} tone="warning" />
          <MetricCard label="Urgent" value={urgent} icon={AlertTriangle} tone="negative" />
          <MetricCard label="Avg Response" value={avg ? `${avg}h` : "—"} icon={Clock} />
          <MetricCard label="Resolved Today" value={resolvedToday} icon={CheckCircle2} tone="positive" />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Recent tickets</p>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 whitespace-nowrap px-2 text-xs"
                onClick={() => navigate("support-tickets")}
              >
                View all tickets <ArrowRight className="ms-1 h-3 w-3" />
              </Button>
            </div>
            <DataTable
              columns={[
                { key: "subject", header: "Subject", cell: (t) => <span className="font-medium text-foreground">{t.subject}</span> },
                { key: "traderName", header: term("trader"), cell: (t) => <span className="text-muted-foreground">{t.accountName}</span> },
                { key: "priority", header: "Priority", cell: (t) => <StatusBadge tone={ticketPriorityTone(t.priority)}>{t.priority}</StatusBadge> },
                { key: "status", header: "Status", cell: (t) => <StatusBadge tone={ticketStatusTone(t.status)}>{t.status}</StatusBadge> },
                { key: "created", header: "Created", cell: (t) => <span className="text-xs tabular-nums text-muted-foreground">{relativeTime(t.createdAt)}</span>, sortValue: (t) => t.createdAt },
              ]}
              data={recent}
              rowKey={(t) => t.id}
              onRowClick={(t) => navigate("support-tickets", { focus: t.id })}
              emptyTitle="No recent tickets"
              emptyDescription="New support tickets will surface here as traders reach out."
              pageSize={6}
            />
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium">Priority distribution</p>
            <DonutSeries data={buckets} height={200} />
          </div>
        </div>
      </PageContent>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open Support Ticket</DialogTitle>
            <DialogDescription>Submit an account, payout, technical, or breach review inquiry.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="ov-ticket-subject" className="text-xs">Subject</Label>
              <Input
                id="ov-ticket-subject"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g., Requesting review of slippage fill on XAUUSD"
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ov-ticket-cat" className="text-xs">Category</Label>
                <select
                  id="ov-ticket-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SupportTicket["category"])}
                  className="mt-1 w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="trading">Trading</option>
                  <option value="payout">Payout</option>
                  <option value="kyc">KYC / Verification</option>
                  <option value="technical">Technical</option>
                  <option value="billing">Billing</option>
                  <option value="account">Account</option>
                </select>
              </div>
              <div>
                <Label htmlFor="ov-ticket-pri" className="text-xs">Priority</Label>
                <select
                  id="ov-ticket-pri"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as SupportTicket["priority"])}
                  className="mt-1 w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="ov-ticket-msg" className="text-xs">Details</Label>
              <Textarea
                id="ov-ticket-msg"
                value={newDetails}
                onChange={(e) => setNewDetails(e.target.value)}
                placeholder="Include login number, timestamp, or order ID..."
                className="mt-1 min-h-[84px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={submitNewTicket} disabled={!newSubject.trim()}>Create Ticket</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

export function SupportTicketsPage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const trader = getTraderForUser(user);
  const caps = getSupportRoleCapabilities(user);
  useTicketVersion();
  const tickets = [...getCreatedTickets(tid), ...getTenantTickets(tid)]
    .filter((t) => !trader || t.traderName === trader.name)
    .map((t) => ({
      ...t,
      status: effectiveTicketStatus(t),
      messages: effectiveTicketMessages(t),
    }));

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [newOpen, setNewOpen] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newCategory, setNewCategory] = useState<SupportTicket["category"]>("trading");
  const [newPriority, setNewPriority] = useState<SupportTicket["priority"]>("medium");
  const [newDetails, setNewDetails] = useState("");

  const filteredTickets = useMemo(
    () =>
      tickets.filter((t) => {
        if (statusFilter !== "all" && t.status !== statusFilter) return false;
        if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
        return true;
      }),
    [tickets, statusFilter, priorityFilter],
  );

  function submitNewTicket() {
    if (!newSubject.trim()) return;
    const created = createSupportTicket({
      tenantId: tid,
      subject: newSubject.trim(),
      traderName: trader?.name ?? user.name ?? "Trader",
      accountName: trader ? `${trader.name} Account` : "Self-Service Desk",
      category: newCategory,
      priority: newPriority,
    });
    toast({
      title: "Support ticket created",
      description: `Ticket #${created.id} added to the queue.`,
    });
    setNewSubject("");
    setNewDetails("");
    setNewOpen(false);
  }

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [sentReplies, setSentReplies] = useState<Array<{ body: string; timestamp: string }>>([]);
  const [reply, setReply] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);

  // R9 W1 UC-O9 — "escalate to appeal". The table and drawer both show an
  // "In appeals queue" badge for tickets whose escalation already landed
  // in the appeals queue (derived from the shared lifecycle log, so it
  // survives a reload).
  const { navigate } = useRouter();
  const appeals = useAppeals();
  const escalatedIds = useMemo(
    () =>
      new Set(
        appeals
          .filter((a) => a.id.startsWith("escal-"))
          .map((a) => a.id.slice("escal-".length)),
      ),
    [appeals],
  );
  const [escalating, setEscalating] = useState<SupportTicket | null>(null);
  const [breachLink, setBreachLink] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [customMacros, setCustomMacros] = useState<SupportMacroTemplate[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("pfaas:prop-admin:support-macros:v1");
      if (raw) {
        const parsed = JSON.parse(raw) as SupportMacroTemplate[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  const [newMacroTitle, setNewMacroTitle] = useState("");
  const [newMacroBody, setNewMacroBody] = useState("");
  const allMacros = useMemo(
    () => [...DEFAULT_SUPPORT_MACROS, ...customMacros],
    [customMacros],
  );

  const handleSaveMacro = () => {
    if (newMacroTitle.trim().length < 2 || newMacroBody.trim().length < 5) return;
    const next: SupportMacroTemplate = {
      id: `macro-custom-${Date.now().toString(36)}`,
      title: newMacroTitle.trim(),
      category: "account",
      body: newMacroBody.trim(),
    };
    const updated = [...customMacros, next];
    setCustomMacros(updated);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("pfaas:prop-admin:support-macros:v1", JSON.stringify(updated));
      } catch {
        /* ignore */
      }
    }
    setNewMacroTitle("");
    setNewMacroBody("");
    toast({ title: "Canned reply saved", description: `"${next.title}" added to team macros.` });
  };

  // Open hard-breach alerts the escalation can attach as disputed evidence.
  const openBreaches = useRiskAlerts().filter(
    (a) => a.severity === "hard-breach" && a.status === "open",
  );

  function confirmEscalate(): void {
    if (!escalating) return;
    const appeal = escalateTicketToAppeal({
      ticketId: escalating.id,
      subject: escalating.subject,
      body: `Raised ${relativeTime(escalating.createdAt)} by ${escalating.traderName} (priority ${escalating.priority}).`,
      traderId: escalating.traderName || escalating.id,
      breachAlertId: breachLink || undefined,
    });
    // Ticket-side effect: Tier-2 in-progress state (persisted, shows in
    // the drawer badge + table instead of a toast-only result).
    escalateTicket(escalating.id);
    toast({
      title: "Escalated to appeal",
      description: `${escalating.id} → ${appeal.id}. Evidence packet is in the Appeals Queue.`,
    });
    setEscalating(null);
    setBreachLink("");
  }

  const columns: Column<SupportTicket>[] = [
    {
      key: "subject",
      header: "Subject",
      cell: (t) => (
        <span className="flex items-center gap-2 font-medium text-foreground">
          {t.subject}
          {escalatedIds.has(t.id) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate("appeals-queue");
              }}
              className="inline-flex items-center rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:underline"
            >
              In appeals queue →
            </button>
          )}
        </span>
      ),
    },
    { key: "traderName", header: term("trader"), cell: (t) => <span className="text-muted-foreground">{t.accountName}</span> },
    { key: "category", header: "Category", cell: (t) => <span className="capitalize text-muted-foreground">{t.category}</span>, sortValue: (t) => t.category },
    { key: "priority", header: "Priority", cell: (t) => <StatusBadge tone={ticketPriorityTone(t.priority)}>{t.priority}</StatusBadge>, sortValue: (t) => t.priority },
    { key: "status", header: "Status", cell: (t) => <StatusBadge tone={ticketStatusTone(t.status)}>{t.status}</StatusBadge>, sortValue: (t) => t.status },
    { key: "assignee", header: "Assignee", cell: (t) => <span className="text-muted-foreground">{t.assignee ?? "Unassigned"}</span> },
    { key: "created", header: "Created", cell: (t) => <span className="text-xs tabular-nums text-muted-foreground">{relativeTime(t.createdAt)}</span>, sortValue: (t) => t.createdAt },
    { key: "messages", header: "Messages", numeric: true, cell: (t) => <span className="text-xs tabular-nums text-muted-foreground">{t.messages}</span>, sortValue: (t) => t.messages },
  ];

  // Derived conversation thread for the currently-selected ticket — memoised
  // so toggling `selectedTicket` doesn't recompute on every keystroke in the
  // reply box.
  const conversation = useMemo(
    () => (selectedTicket ? conversationFor(selectedTicket) : []),
    [selectedTicket],
  );
  const internalNotes = useMemo(
    () => (selectedTicket ? internalNotesFor(selectedTicket) : []),
    [selectedTicket],
  );

  return (
    <Page>
      <PageHeader
        title="Support Tickets"
        description={`All ${term("trader").toLowerCase()} support tickets for ${tenant.branding.name}.`}
        icon={Inbox}
        actions={
          caps.canCreateTicket ? (
            <Button size="sm" className="whitespace-nowrap" onClick={() => setNewOpen(true)}>
              <Inbox className="me-1.5 h-4 w-4" /> New Ticket
            </Button>
          ) : undefined
        }
      />
      <PageContent>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter tickets by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="in-progress">In progress</option>
            <option value="waiting">Waiting</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select
            aria-label="Filter tickets by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          {(statusFilter !== "all" || priorityFilter !== "all") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStatusFilter("all");
                setPriorityFilter("all");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>
        <DataTable
          columns={columns}
          data={filteredTickets}
          rowKey={(t) => t.id}
          searchableText={(t) => `${t.subject} ${t.traderName} ${t.category} ${t.assignee ?? ""}`}
          emptyTitle="No tickets match"
          emptyDescription="Adjust your search or clear the status filter to see more tickets."
          onRowClick={(t) => {
            setSelectedTicket(t);
            setReply("");
            setNotesOpen(false);
            setSentReplies([]);
          }}
          pageSize={12}
        />
      </PageContent>

      {/* Detail Sheet drawer (§27 — quick inspection + small contextual actions) */}
        <Sheet
        open={!!selectedTicket}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedTicket(null);
            setReply("");
            setSentReplies([]);
          }
        }}
      >
        <SheetContent className="sm:max-w-[640px] overflow-y-auto" side="right">
          {selectedTicket && (
            <div className="flex h-full flex-col">
              <SheetHeader>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <SheetTitle className="text-lg">{selectedTicket.subject}</SheetTitle>
                    <SheetDescription className="mt-1">
                      <span className="font-mono">#{selectedTicket.id}</span> · Opened {relativeTime(selectedTicket.createdAt)}
                    </SheetDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {escalatedIds.has(selectedTicket.id) && (
                      <button
                        type="button"
                        onClick={() => navigate("appeals-queue")}
                        className="inline-flex items-center rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:underline"
                      >
                        In appeals queue →
                      </button>
                    )}
                    <StatusBadge tone={ticketStatusTone(effectiveTicketStatus(selectedTicket))}>
                      {effectiveTicketStatus(selectedTicket)}
                    </StatusBadge>
                  </div>
                </div>
              </SheetHeader>

              {/* KPI strip */}
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <SlaTimerCell ticket={selectedTicket} status={effectiveTicketStatus(selectedTicket)} />
                <div className="rounded-lg border p-2 text-center">
                  <User className="h-3 w-3 mx-auto text-emerald-600 mb-1" />
                  <div className="text-[10px] text-muted-foreground">Assignee</div>
                  <div className="text-xs font-medium truncate">{selectedTicket.assignee ?? "Unassigned"}</div>
                </div>
                <div className="rounded-lg border p-2 text-center">
                  <MessageSquare className="h-3 w-3 mx-auto text-rose-600 mb-1" />
                  <div className="text-[10px] text-muted-foreground">Messages</div>
                  <div className="text-xs font-medium tabular-nums">{effectiveTicketMessages(selectedTicket)}</div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-4">
                {/* Conversation thread */}
                <div className="space-y-3 my-2">
                  <h4 className="text-sm font-medium">Conversation</h4>
                  {conversation.map((msg, i) => (
                    <div
                      key={`seed-${i}`}
                      className={`flex gap-2 ${msg.fromTrader ? "flex-row" : "flex-row-reverse"}`}
                    >
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarFallback
                          className={`text-[10px] ${
                            msg.fromTrader
                              ? "bg-muted text-foreground"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                          }`}
                        >
                          {msg.authorInitials}
                        </AvatarFallback>
                      </Avatar>
                      <div
                        className={`flex-1 rounded-lg p-3 ${
                          msg.fromTrader ? "bg-muted" : "bg-emerald-50 dark:bg-emerald-950/20"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <span className="text-xs font-medium truncate">{msg.author}</span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {relativeTime(msg.timestamp)}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed">{msg.body}</p>
                      </div>
                    </div>
                  ))}
                  {sentReplies.map((r, i) => (
                    <div key={`sent-${i}`} className="flex gap-2 flex-row-reverse">
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarFallback className="text-[10px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                          You
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 rounded-lg p-3 bg-emerald-50 dark:bg-emerald-950/20">
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <span className="text-xs font-medium truncate">You (agent)</span>
                          <span className="text-[10px] text-muted-foreground shrink-0">just now</span>
                        </div>
                        <p className="text-sm leading-relaxed">{r.body}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <Separator className="my-3" />

                {/* Internal notes (collapsed — §12 Progressive Disclosure) */}
                <Collapsible open={notesOpen} onOpenChange={setNotesOpen}>
                  <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                    {notesOpen ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                    Internal notes ({internalNotes.length})
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2 space-y-2">
                    {internalNotes.map((n, i) => (
                      <div key={i} className="rounded-md border border-dashed bg-muted/30 p-2">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-medium text-foreground">{n.author}</span>
                          <span className="text-[10px] text-muted-foreground">{relativeTime(n.timestamp)}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{n.body}</p>
                      </div>
                    ))}
                  </CollapsibleContent>
                </Collapsible>

                {/* Reply box */}
                {caps.canManageTickets ? (
                  <div className="mt-4 space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []).map((f) => f.name);
                        if (files.length > 0) {
                          setAttachedFiles((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                    {cannedOpen ? (
                      <div className="rounded-lg border bg-muted/30 p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">Canned Replies &amp; Macros</span>
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setCannedOpen(false)}>
                            Close
                          </Button>
                        </div>
                        <div className="grid gap-1.5 max-h-40 overflow-y-auto">
                          {allMacros.map((macro) => (
                            <button
                              key={macro.id}
                              type="button"
                              onClick={() => {
                                const interpolated = interpolateSupportMacro(macro.body, {
                                  traderName: selectedTicket.traderName,
                                  ticketId: selectedTicket.id,
                                  accountId: selectedTicket.id.replace("tkt-", "ACC-"),
                                });
                                setReply((prev) => (prev.trim() ? `${prev}\n\n${interpolated}` : interpolated));
                                setCannedOpen(false);
                                toast({ title: `Inserted "${macro.title}"` });
                              }}
                              className="rounded border bg-background p-2 text-start hover:bg-muted/50 transition"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">{macro.title}</span>
                                <span className="text-[11px] capitalize text-muted-foreground">{macro.category}</span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{macro.body}</p>
                            </button>
                          ))}
                        </div>
                        {caps.canManageMacros ? (
                          <div className="border-t pt-2 space-y-1.5">
                            <div className="text-[11px] font-medium text-muted-foreground">Save New Team Macro</div>
                            <div className="flex gap-1.5">
                              <Input
                                placeholder="Macro title"
                                value={newMacroTitle}
                                onChange={(e) => setNewMacroTitle(e.target.value)}
                                className="h-7 text-xs"
                              />
                              <Button type="button" size="sm" variant="outline" className="h-7 whitespace-nowrap text-xs shrink-0" onClick={handleSaveMacro}>
                                Save Macro
                              </Button>
                            </div>
                            <Input
                              placeholder="Template body (supports {{traderName}}, {{ticketId}})"
                              value={newMacroBody}
                              onChange={(e) => setNewMacroBody(e.target.value)}
                              className="h-7 text-xs"
                            />
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {attachedFiles.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {attachedFiles.map((fileName, idx) => (
                          <Badge key={`${fileName}-${idx}`} variant="secondary" className="gap-1 text-[11px]">
                            <Paperclip className="h-3 w-3" />
                            <span>{fileName}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${fileName}`}
                              onClick={() => setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="ms-1 text-muted-foreground hover:text-foreground"
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    <Textarea
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Type your reply..."
                      className="min-h-[80px]"
                      aria-label="Reply to ticket"
                    />
                    <div className="flex items-center justify-between mt-2 gap-2">
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="whitespace-nowrap"
                          onClick={() => fileInputRef.current?.click()}
                          aria-label="Attach file"
                        >
                          <Paperclip className="h-3 w-3" /> Attach
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={cannedOpen ? "secondary" : "ghost"}
                          className="whitespace-nowrap tabular-nums"
                          onClick={() => setCannedOpen((v) => !v)}
                        >
                          <FileText className="h-3 w-3" /> Canned ({allMacros.length})
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        className="whitespace-nowrap"
                        disabled={!reply.trim()}
                        onClick={() => {
                          const attachmentSuffix =
                            attachedFiles.length > 0
                              ? `\n[Attachments: ${attachedFiles.join(", ")}]`
                              : "";
                          const finalBody = `${reply.trim()}${attachmentSuffix}`;
                          appendTicketReply(selectedTicket.id);
                          setSentReplies((r) => [
                            ...r,
                            { body: finalBody, timestamp: new Date().toISOString() },
                          ]);
                          toast({
                            title: "Reply sent",
                            description: `Reply posted to ${selectedTicket.id}${attachedFiles.length > 0 ? ` with ${attachedFiles.length} attachment(s)` : ""}.`,
                          });
                          setReply("");
                          setAttachedFiles([]);
                        }}
                      >
                        <Send className="h-3 w-3" /> Send
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    Read-only ticket view. Replying and resolving tickets requires Support Desk write access.
                  </p>
                )}
              </div>

              <SheetFooter className="mt-auto flex-row items-center gap-2 border-t pt-4">
                {caps.canEscalateToAppeal ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => {
                      // R9 W1 UC-O9 — opens the escalation dialog: the ticket
                      // becomes a breach-dispute appeal (optional linked
                      // breach joins the evidence packet), audited on both
                      // sides, AND moves to the Tier-2 queue.
                      setBreachLink("");
                      setEscalating(selectedTicket);
                    }}
                  >
                    <AlertCircle className="h-3 w-3" /> Escalate to appeal
                  </Button>
                ) : null}
                {caps.canManageTickets ? (
                  <Button
                    variant="default"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => {
                      // Mutate the shared store — the row flips to resolved and
                      // every ticket KPI recomputes.
                      resolveTicket(selectedTicket.id);
                      toast({
                        title: "Resolved",
                        description: `Ticket ${selectedTicket.id} marked as resolved.`,
                      });
                      setSelectedTicket(null);
                      setReply("");
                    }}
                  >
                    <CheckCircle2 className="h-3 w-3" /> Resolve
                  </Button>
                ) : null}
                {!caps.canManageTickets && !caps.canEscalateToAppeal ? (
                  <span className="text-xs text-muted-foreground">Read-only access</span>
                ) : null}
              </SheetFooter>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* R9 W1 UC-O9 — escalate a ticket into a breach-dispute appeal.
          Optionally link the open breach it disputes; the evidence
          packet (rule, threshold vs observed) joins the appeal. */}
      <Dialog open={!!escalating} onOpenChange={(o) => { if (!o) setEscalating(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escalate to appeal — {escalating?.id}</DialogTitle>
            <DialogDescription>
              Opens a breach-dispute appeal carrying this ticket&apos;s subject and details as the
              initial notes, moves the ticket to the Tier-2 queue, and notifies the trader&apos;s
              inbox. Audited on both sides.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md bg-muted/40 p-3 text-sm">
              <div className="font-medium">{escalating?.subject}</div>
              <div className="text-xs text-muted-foreground">
                trader {escalating?.traderName} · priority {escalating?.priority} · raised{" "}
                {escalating ? relativeTime(escalating.createdAt) : ""}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium" htmlFor="escalation-breach">
                Linked breach (optional)
              </label>
              <select
                id="escalation-breach"
                className="mt-1 w-full rounded border bg-background p-2 text-sm"
                value={breachLink}
                onChange={(e) => setBreachLink(e.target.value)}
              >
                <option value="">No linked breach — dispute without rule evidence</option>
                {openBreaches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.ruleName} — {b.accountLogin ?? b.accountId} (threshold {b.threshold} · observed {b.value})
                  </option>
                ))}
              </select>
              {openBreaches.length === 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  No open hard-breach alerts right now — the appeal can still be opened on the
                  ticket&apos;s context alone.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEscalating(null)}>Cancel</Button>
            <Button onClick={confirmEscalate}>Escalate to appeal</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open Support Ticket</DialogTitle>
            <DialogDescription>Create a ticket and route it to the support desk immediately.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="tkt-subject" className="text-xs">Subject</Label>
              <Input
                id="tkt-subject"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g., Payout invoice or platform login question"
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="tkt-category" className="text-xs">Category</Label>
                <select
                  id="tkt-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as SupportTicket["category"])}
                  className="mt-1 w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="trading">Trading</option>
                  <option value="payout">Payout</option>
                  <option value="kyc">KYC / Verification</option>
                  <option value="technical">Technical</option>
                  <option value="billing">Billing</option>
                  <option value="account">Account</option>
                </select>
              </div>
              <div>
                <Label htmlFor="tkt-priority" className="text-xs">Priority</Label>
                <select
                  id="tkt-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as SupportTicket["priority"])}
                  className="mt-1 w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="tkt-details" className="text-xs">Description</Label>
              <Textarea
                id="tkt-details"
                value={newDetails}
                onChange={(e) => setNewDetails(e.target.value)}
                placeholder="Describe the issue and relevant trade or payout ID..."
                className="mt-1 min-h-[84px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={submitNewTicket} disabled={!newSubject.trim()}>Create Ticket</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

/* Knowledge base — searchable, filterable, editable articles persisted per tenant */

interface KbArticle {
  id: string;
  question: string;
  answer: string;
  category: string;
  audience: "public" | "internal";
  updatedAt: string;
  isDefault?: boolean;
}

const KB_CATEGORIES = [
  "Getting Started",
  "Trading",
  "Payouts",
  "Account",
  "Technical",
  "Billing",
] as const;

const DEFAULT_KB_ARTICLES: KbArticle[] = [
  {
    id: "faq-1",
    category: "Getting Started",
    question: "How do I start a challenge?",
    answer:
      "After verifying your KYC, navigate to Challenges and select an available plan. Funded status is reached after passing both Phase 1 and Phase 2 profit targets.",
    audience: "public",
    updatedAt: "2026-08-12",
    isDefault: true,
  },
  {
    id: "faq-2",
    category: "Trading",
    question: "What is the max daily drawdown?",
    answer:
      "Most plans enforce a 5% daily drawdown limit. Breaches are flagged automatically and the affected account is moved to breached status with payout eligibility reviewed.",
    audience: "public",
    updatedAt: "2026-08-15",
    isDefault: true,
  },
  {
    id: "faq-3",
    category: "Payouts",
    question: "How long do payouts take?",
    answer:
      "Payouts are processed within 1-3 business days after approval. Bank holidays may extend processing. You will receive email confirmation once funds are released.",
    audience: "public",
    updatedAt: "2026-08-18",
    isDefault: true,
  },
  {
    id: "faq-4",
    category: "Account",
    question: "Can I reset my challenge account?",
    answer:
      "Yes, resets are available from the account detail page. Each plan includes one free reset per month; additional resets may incur a fee depending on your tier.",
    audience: "public",
    updatedAt: "2026-08-20",
    isDefault: true,
  },
  {
    id: "faq-5",
    category: "Technical",
    question: "Why can I not log in to MT5?",
    answer:
      "Ensure your MT5 credentials were issued from the Accounts page. If login still fails, verify your server matches the account platform (MT5 vs DXTrade) and contact support.",
    audience: "public",
    updatedAt: "2026-08-22",
    isDefault: true,
  },
  {
    id: "faq-6",
    category: "Billing",
    question: "How do refunds work for failed challenges?",
    answer:
      "Refunds are issued for technical failures on our side. Failed trades are non-refundable. To request a refund, open a ticket under the billing category.",
    audience: "public",
    updatedAt: "2026-08-25",
    isDefault: true,
  },
];

function loadKbArticles(tid: string): KbArticle[] {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`pfaas:demo:support-kb:${tid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as KbArticle[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      /* ignore */
    }
  }
  return DEFAULT_KB_ARTICLES;
}

export function SupportKnowledgePage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const caps = getSupportRoleCapabilities(user);

  const [articles, setArticles] = useState<KbArticle[]>(() => loadKbArticles(tid));
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [draftCategory, setDraftCategory] = useState<string>(KB_CATEGORIES[0]);
  const [draftAudience, setDraftAudience] = useState<"public" | "internal">("public");

  useEffect(() => {
    setArticles(loadKbArticles(tid));
  }, [tid]);

  const persistArticles = (next: KbArticle[]) => {
    setArticles(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pfaas:demo:support-kb:${tid}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>(KB_CATEGORIES);
    for (const a of articles) set.add(a.category);
    return Array.from(set);
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (!q) return true;
      const resolvedQ = resolveTermsInString(a.question, tenant).toLowerCase();
      const resolvedA = resolveTermsInString(a.answer, tenant).toLowerCase();
      return (
        resolvedQ.includes(q) ||
        resolvedA.includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [articles, categoryFilter, searchQuery, tenant]);

  const openCreateModal = () => {
    setEditingId(null);
    setDraftQuestion("");
    setDraftAnswer("");
    setDraftCategory(KB_CATEGORIES[0]);
    setDraftAudience("public");
    setEditorOpen(true);
  };

  const openEditModal = (article: KbArticle) => {
    setEditingId(article.id);
    setDraftQuestion(article.question);
    setDraftAnswer(article.answer);
    setDraftCategory(article.category);
    setDraftAudience(article.audience);
    setEditorOpen(true);
  };

  const handleSaveArticle = () => {
    if (draftQuestion.trim().length < 3 || draftAnswer.trim().length < 10) {
      toast({
        title: "Article details incomplete",
        description: "Provide a title (3+ chars) and article body (10+ chars).",
        variant: "destructive",
      });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (editingId) {
      const next = articles.map((a) =>
        a.id === editingId
          ? {
              ...a,
              question: draftQuestion.trim(),
              answer: draftAnswer.trim(),
              category: draftCategory,
              audience: draftAudience,
              updatedAt: today,
            }
          : a,
      );
      persistArticles(next);
      recordAudit({
        action: "Updated knowledge base article",
        entity: "kb-article",
        entityId: editingId,
        summary: `Updated "${draftQuestion.trim()}" (${draftCategory} · ${draftAudience}).`,
        severity: "info",
        module: "support",
      });
      toast({ title: "Article updated", description: `"${draftQuestion.trim()}" saved.` });
    } else {
      const id = `kb-${Date.now().toString(36)}`;
      const created: KbArticle = {
        id,
        question: draftQuestion.trim(),
        answer: draftAnswer.trim(),
        category: draftCategory,
        audience: draftAudience,
        updatedAt: today,
      };
      persistArticles([created, ...articles]);
      recordAudit({
        action: "Created knowledge base article",
        entity: "kb-article",
        entityId: id,
        summary: `Published "${created.question}" (${created.category} · ${created.audience}).`,
        severity: "info",
        module: "support",
      });
      toast({ title: "Article created", description: `"${created.question}" added to Knowledge Base.` });
    }
    setEditorOpen(false);
  };

  const handleDeleteArticle = (article: KbArticle) => {
    const next = articles.filter((a) => a.id !== article.id);
    persistArticles(next);
    recordAudit({
      action: "Deleted knowledge base article",
      entity: "kb-article",
      entityId: article.id,
      summary: `Removed "${article.question}" from Knowledge Base.`,
      severity: "warning",
      module: "support",
    });
    toast({ title: "Article deleted", description: `"${article.question}" removed.` });
  };

  return (
    <Page>
      <PageHeader
        title="Knowledge Base"
        description={`Searchable self-service guides, FAQs, and internal SOPs for ${plural(term("trader")).toLowerCase()}.`}
        icon={BookOpen}
        actions={
          caps.canManageKnowledgeBase ? (
            <Button size="sm" className="whitespace-nowrap" onClick={openCreateModal}>
              <Plus className="me-1.5 h-4 w-4" /> New Article
            </Button>
          ) : undefined
        }
      />
      <PageContent className="space-y-4">
        {/* Search & Category Filter Toolbar */}
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guides, drawdown rules, payout timelines…"
              aria-label="Search knowledge base"
              className="h-8 ps-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter articles by category">
            <Button
              size="sm"
              variant={categoryFilter === "all" ? "default" : "outline"}
              className="h-7 whitespace-nowrap px-2.5 text-xs tabular-nums"
              onClick={() => setCategoryFilter("all")}
            >
              All ({articles.length})
            </Button>
            {categories.map((cat) => {
              const count = articles.filter((a) => a.category === cat).length;
              if (count === 0) return null;
              return (
                <Button
                  key={cat}
                  size="sm"
                  variant={categoryFilter === cat ? "default" : "outline"}
                  className="h-7 whitespace-nowrap px-2.5 text-xs tabular-nums"
                  onClick={() => setCategoryFilter(cat)}
                >
                  {resolveTermsInString(cat, tenant)} ({count})
                </Button>
              );
            })}
          </div>
        </div>

        {filteredArticles.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              {caps.canManageKnowledgeBase
                ? `No knowledge base articles match “${searchQuery}”. Try clearing your search or creating a new article.`
                : `No knowledge base articles match “${searchQuery}”. Try clearing your search or picking another category.`}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredArticles.map((f) => (
              <Card key={f.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border bg-muted">
                      {f.audience === "internal" ? (
                        <FileText className="h-4 w-4 text-amber-600" />
                      ) : (
                        <BookOpen className="h-4 w-4 text-foreground" />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={
                          f.audience === "internal"
                            ? "text-xs font-medium text-amber-700 dark:text-amber-400"
                            : "text-xs font-medium text-muted-foreground"
                        }
                      >
                        {f.audience === "internal" ? "Internal SOP" : "Public FAQ"}
                      </span>
                      {caps.canManageKnowledgeBase ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`Edit ${f.question}`}
                            onClick={() => openEditModal(f)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-destructive"
                            aria-label={`Delete ${f.question}`}
                            onClick={() => handleDeleteArticle(f)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {resolveTermsInString(f.category, tenant)} · Updated {f.updatedAt}
                  </span>
                  <CardTitle className="text-base">{resolveTermsInString(f.question, tenant)}</CardTitle>
                </CardHeader>
                <CardContent className="flex-1">
                  <CardDescription className="text-sm leading-relaxed">
                    {resolveTermsInString(f.answer, tenant)}
                  </CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </PageContent>

      {/* Create / Edit Knowledge Article Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Knowledge Article" : "New Knowledge Article"}</DialogTitle>
            <DialogDescription>
              Publish a trader-facing FAQ or an internal support SOP persisted for {tenant.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="kb-title" className="text-xs">Question / Article Title</Label>
              <Input
                id="kb-title"
                value={draftQuestion}
                onChange={(e) => setDraftQuestion(e.target.value)}
                placeholder="e.g. How does trailing EOD drawdown calculate?"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="kb-category" className="text-xs">Category</Label>
                <select
                  id="kb-category"
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value)}
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  {KB_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kb-audience" className="text-xs">Visibility</Label>
                <select
                  id="kb-audience"
                  value={draftAudience}
                  onChange={(e) => setDraftAudience(e.target.value as "public" | "internal")}
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-sm"
                >
                  <option value="public">Public Trader FAQ</option>
                  <option value="internal">Internal Support SOP</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="kb-body" className="text-xs">Answer / Guidance</Label>
              <Textarea
                id="kb-body"
                value={draftAnswer}
                onChange={(e) => setDraftAnswer(e.target.value)}
                placeholder="Write clear step-by-step instructions or policy details…"
                className="min-h-[120px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveArticle}>
              {editingId ? "Save Changes" : "Publish Article"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
