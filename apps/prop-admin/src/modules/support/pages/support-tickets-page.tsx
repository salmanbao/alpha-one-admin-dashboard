"use client";

/**
 * Support Tickets — interactive Helpdesk workspace.
 * Persists tickets, replies, priority escalations, and status transitions
 * per tenant in localStorage, and logs operator actions to the audit trail.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTickets, getTenantTraders } from "@/lib/platform/mock-data";
import {
  computeSupportTicketStats,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/lib/platform/prop-flow-helpers";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Headphones,
  MessageSquare,
  Plus,
  Send,
} from "lucide-react";

interface TicketMessage {
  id: string;
  author: string;
  role: "trader" | "agent" | "system";
  body: string;
  createdAt: string;
}

interface SupportTicketItem {
  id: string;
  subject: string;
  category: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  traderId?: string;
  traderName: string;
  createdAt: string;
  updatedAt: string;
  messages: TicketMessage[];
}

const CATEGORIES = [
  "Payouts & Billing",
  "Evaluation Rules",
  "Account Access",
  "KYC & Compliance",
  "Trading Platform",
] as const;

const CANNED_RESPONSES = [
  {
    label: "Request Payout Ref",
    text: "Thanks for reaching out. Could you share your payout reference ID and preferred rail so we can verify the disbursement status right away?",
  },
  {
    label: "2FA Reset Steps",
    text: "We have initiated a security verification link for your 2FA reset. Please complete the check from your registered email and reply here once done.",
  },
  {
    label: "Confirm Resolved",
    text: "We have verified your account and applied the update. Please check your dashboard and let us know if anything else needs attention.",
  },
] as const;

const STATUS_TONE: Record<SupportTicketStatus, "info" | "warning" | "success"> = {
  open: "info",
  pending: "warning",
  closed: "success",
};

const PRIORITY_TONE: Record<SupportTicketPriority, "danger" | "warning" | "info" | "muted"> = {
  urgent: "danger",
  high: "warning",
  medium: "info",
  low: "muted",
};

function storageKeyFor(tid: string): string {
  return `pfaas:prop-admin:support-tickets:v1:${tid}`;
}

function normalizePriority(raw: string): SupportTicketPriority {
  const v = raw.toLowerCase();
  if (v === "urgent" || v === "critical") return "urgent";
  if (v === "high") return "high";
  if (v === "low") return "low";
  return "medium";
}

function normalizeStatus(raw: string): SupportTicketStatus {
  const v = raw.toLowerCase();
  if (v === "pending" || v === "in-progress") return "pending";
  if (v === "closed" || v === "resolved") return "closed";
  return "open";
}

function buildSeedTickets(tid: string): SupportTicketItem[] {
  const raw = getTenantTickets(tid);
  const tradersByName = new Map(getTenantTraders(tid).map((tr) => [tr.name, tr.id]));
  if (raw.length > 0) {
    return raw.map((t, idx) => {
      const status = normalizeStatus(t.status);
      const priority = normalizePriority(t.priority);
      const createdAt = t.createdAt;
      const updatedAt = t.lastReplyAt ?? t.createdAt;
      return {
        id: `TK-${String(101 + idx).padStart(3, "0")}`,
        subject: t.subject,
        category: CATEGORIES[idx % CATEGORIES.length],
        status,
        priority,
        traderId: tradersByName.get(t.traderName),
        traderName: t.traderName,
        createdAt,
        updatedAt,
        messages: [
          {
            id: `msg-${t.id}-1`,
            author: t.traderName,
            role: "trader",
            body: `Submitted ticket regarding "${t.subject}". Requesting review from the support desk.`,
            createdAt,
          },
          ...(status !== "open"
            ? [
                {
                  id: `msg-${t.id}-2`,
                  author: "Support Desk",
                  role: "agent" as const,
                  body:
                    status === "closed"
                      ? "Issue verified and resolved with the trader. Marked closed."
                      : "We are checking the account logs and will follow up shortly.",
                  createdAt: updatedAt,
                },
              ]
            : []),
        ],
      };
    });
  }

  const nowIso = new Date().toISOString();
  return [
    {
      id: "TK-101",
      subject: "Login failed after 2FA device switch",
      category: "Account Access",
      status: "open",
      priority: "high",
      traderName: "Elena Vance",
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: "seed-1",
          author: "Elena Vance",
          role: "trader",
          body: "I upgraded my phone and can no longer pass 2FA verification on login.",
          createdAt: nowIso,
        },
      ],
    },
    {
      id: "TK-102",
      subject: "Withdrawal confirmation pending on wire rail",
      category: "Payouts & Billing",
      status: "pending",
      priority: "medium",
      traderName: "Marcus Reed",
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: "seed-2",
          author: "Marcus Reed",
          role: "trader",
          body: "My approved withdrawal has been processing since yesterday morning.",
          createdAt: nowIso,
        },
      ],
    },
    {
      id: "TK-103",
      subject: "Account locked after sudden VPN reconnect",
      category: "KYC & Compliance",
      status: "open",
      priority: "urgent",
      traderName: "Aria Chen",
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: "seed-3",
          author: "Aria Chen",
          role: "trader",
          body: "My funded account was flagged while traveling; please review my session.",
          createdAt: nowIso,
        },
      ],
    },
  ];
}

function loadTickets(tid: string): SupportTicketItem[] {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(storageKeyFor(tid));
      if (saved) {
        const parsed = JSON.parse(saved) as SupportTicketItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fall back to deterministic tenant seed if storage is malformed
    }
  }
  return buildSeedTickets(tid);
}

export function SupportTicketsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const agentName = user?.name ?? "Support Operator";
  const traders = useMemo(() => getTenantTraders(tid), [tid]);

  const [tickets, setTickets] = useState<SupportTicketItem[]>(() => loadTickets(tid));
  const [statusFilter, setStatusFilter] = useState<"all" | SupportTicketStatus | "urgent-high">("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | SupportTicketPriority>("all");

  // Ticket Detail & Reply modal
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");

  // New Ticket modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTraderId, setNewTraderId] = useState<string>("");
  const [newCategory, setNewCategory] = useState<string>(CATEGORIES[0]);
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>("medium");
  const [newSubject, setNewSubject] = useState("");
  const [newMessage, setNewMessage] = useState("");

  // Reload tickets when switching tenants
  useEffect(() => {
    setTickets(loadTickets(tid));
    setActiveTicketId(null);
  }, [tid]);

  const persistTickets = (updater: (prev: SupportTicketItem[]) => SupportTicketItem[]) => {
    setTickets((prev) => {
      const next = updater(prev);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(storageKeyFor(tid), JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
      return next;
    });
  };

  const stats = useMemo(() => computeSupportTicketStats(tickets), [tickets]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter === "urgent-high") {
        if (t.status === "closed" || (t.priority !== "urgent" && t.priority !== "high")) {
          return false;
        }
      } else if (statusFilter !== "all" && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }
      return true;
    });
  }, [tickets, statusFilter, priorityFilter]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === activeTicketId) ?? null,
    [tickets, activeTicketId],
  );

  const updateTicketField = (
    ticketId: string,
    patch: Partial<Pick<SupportTicketItem, "status" | "priority">>,
    auditSummary: string,
  ) => {
    const nowIso = new Date().toISOString();
    persistTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              ...patch,
              updatedAt: nowIso,
              messages: [
                ...t.messages,
                {
                  id: `sys-${Date.now()}`,
                  author: agentName,
                  role: "system",
                  body: auditSummary,
                  createdAt: nowIso,
                },
              ],
            }
          : t,
      ),
    );
    recordAudit({
      action: "Updated support ticket",
      entity: "support-ticket",
      entityId: ticketId,
      summary: auditSummary,
      severity: patch.priority === "urgent" ? "warning" : "info",
      module: "support",
    });
  };

  const handleSendReply = (andClose = false) => {
    if (!activeTicket) return;
    const text = replyDraft.trim();
    if (!text) return;
    const nowIso = new Date().toISOString();
    const nextStatus: SupportTicketStatus = andClose ? "closed" : "pending";

    persistTickets((prev) =>
      prev.map((t) =>
        t.id === activeTicket.id
          ? {
              ...t,
              status: nextStatus,
              updatedAt: nowIso,
              messages: [
                ...t.messages,
                {
                  id: `msg-${Date.now()}`,
                  author: agentName,
                  role: "agent",
                  body: text,
                  createdAt: nowIso,
                },
              ],
            }
          : t,
      ),
    );

    recordAudit({
      action: andClose ? "Replied and closed ticket" : "Replied to support ticket",
      entity: "support-ticket",
      entityId: activeTicket.id,
      summary: `${activeTicket.id} (${activeTicket.traderName}) marked ${nextStatus}.`,
      severity: "info",
      module: "support",
    });

    setReplyDraft("");
    toast({
      title: andClose ? "Reply sent & ticket closed" : "Reply sent",
      description: `${activeTicket.id} updated to ${nextStatus}.`,
    });
    if (andClose) {
      setActiveTicketId(null);
    }
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) return;

    const selectedTrader = traders.find((t) => t.id === newTraderId);
    const traderName = selectedTrader?.name ?? traders[0]?.name ?? "Unassigned Trader";
    const traderId = selectedTrader?.id ?? traders[0]?.id;
    const nowIso = new Date().toISOString();
    const nextNum =
      tickets.reduce((max, t) => {
        const parsed = Number(t.id.replace(/\D/g, ""));
        return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
      }, 100) + 1;
    const createdId = `TK-${String(nextNum).padStart(3, "0")}`;

    const created: SupportTicketItem = {
      id: createdId,
      subject: newSubject.trim(),
      category: newCategory,
      status: "open",
      priority: newPriority,
      traderId,
      traderName,
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: `msg-${Date.now()}`,
          author: agentName,
          role: "agent",
          body: newMessage.trim() || `Ticket opened on behalf of ${traderName}.`,
          createdAt: nowIso,
        },
      ],
    };

    persistTickets((prev) => [created, ...prev]);
    recordAudit({
      action: "Created support ticket",
      entity: "support-ticket",
      entityId: createdId,
      summary: `${createdId} "${created.subject}" (${created.priority}) for ${traderName}.`,
      severity: created.priority === "urgent" ? "warning" : "info",
      module: "support",
    });

    setCreateOpen(false);
    setNewSubject("");
    setNewMessage("");
    setNewPriority("medium");
    setActiveTicketId(createdId);
    toast({
      title: `Ticket ${createdId} created`,
      description: `Assigned to ${traderName} (${created.category}).`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      filteredTickets,
      [
        { key: "id", header: "Ticket ID", value: (t) => t.id },
        { key: "subject", header: "Subject", value: (t) => t.subject },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "traderName", header: "Trader", value: (t) => t.traderName },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "priority", header: "Priority", value: (t) => t.priority },
        { key: "updatedAt", header: "Updated", value: (t) => t.updatedAt },
      ],
      `support-tickets-${Date.now()}.csv`,
    );
  };

  const columns: Column<SupportTicketItem>[] = [
    {
      key: "id",
      header: "Ticket",
      cell: (row) => <span className="font-mono text-xs font-semibold text-foreground">{row.id}</span>,
      sortValue: (row) => row.id,
    },
    {
      key: "subject",
      header: "Subject",
      cell: (row) => (
        <div className="min-w-0 max-w-[320px]">
          <p className="truncate text-sm font-medium text-foreground">{row.subject}</p>
          <p className="truncate text-xs text-muted-foreground">
            {row.category} · {row.messages.length} message{row.messages.length === 1 ? "" : "s"}
          </p>
        </div>
      ),
      sortValue: (row) => row.subject,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (row) => <span className="text-sm font-medium text-foreground">{row.traderName}</span>,
      sortValue: (row) => row.traderName,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <StatusBadge tone={STATUS_TONE[row.status]} className="capitalize">
          {row.status}
        </StatusBadge>
      ),
      sortValue: (row) => row.status,
    },
    {
      key: "priority",
      header: "Priority",
      cell: (row) => (
        <StatusBadge tone={PRIORITY_TONE[row.priority]} className="capitalize">
          {row.priority}
        </StatusBadge>
      ),
      sortValue: (row) => row.priority,
    },
    {
      key: "updated",
      header: "Updated",
      cell: (row) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
          {new Date(row.updatedAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          })}
        </span>
      ),
      sortValue: (row) => row.updatedAt,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => setActiveTicketId(row.id)}
          >
            <MessageSquare className="mr-1 h-3 w-3" /> Open
          </Button>
          {row.status !== "closed" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              onClick={() => {
                updateTicketField(row.id, { status: "closed" }, "Marked ticket closed from queue.");
                toast({ title: `${row.id} closed`, description: `${row.traderName} ticket resolved.` });
              }}
            >
              Resolve
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => {
                updateTicketField(row.id, { status: "open" }, "Reopened ticket from queue.");
                toast({ title: `${row.id} reopened`, description: "Ticket moved back to Open queue." });
              }}
            >
              Reopen
            </Button>
          )}
        </div>
      ),
    },
  ];

  const toggleKpiFilter = (target: "open" | "urgent-high" | "pending" | "closed") =>
    setStatusFilter((cur) => (cur === target ? "all" : target));

  return (
    <Page>
      <PageHeader
        title="Support Tickets"
        description="Triage trader support requests, respond with canned templates, and track resolution status."
        icon={Headphones}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExport}>
              <Download className="mr-1 h-3.5 w-3.5" /> Export
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!newTraderId && traders[0]) setNewTraderId(traders[0].id);
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1 h-3.5 w-3.5" /> New Ticket
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-4">
        {/* Clickable KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => toggleKpiFilter("open")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "open" && "ring-2 ring-sky-500/40",
            )}
          >
            <MetricCard
              label="Open Tickets"
              value={stats.open}
              deltaLabel={`${stats.total} total`}
              icon={MessageSquare}
              tone={stats.open > 0 ? "info" : "positive"}
            />
          </button>
          <button
            type="button"
            onClick={() => toggleKpiFilter("urgent-high")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "urgent-high" && "ring-2 ring-rose-500/40",
            )}
          >
            <MetricCard
              label="Urgent / High"
              value={stats.urgentHigh}
              deltaLabel="active priority queue"
              icon={AlertTriangle}
              tone={stats.urgentHigh > 0 ? "negative" : "positive"}
            />
          </button>
          <button
            type="button"
            onClick={() => toggleKpiFilter("pending")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "pending" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard
              label="Pending Reply"
              value={stats.pending}
              deltaLabel="awaiting trader follow-up"
              icon={Clock}
              tone="warning"
            />
          </button>
          <button
            type="button"
            onClick={() => toggleKpiFilter("closed")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "closed" && "ring-2 ring-emerald-500/40",
            )}
          >
            <MetricCard
              label="Resolved"
              value={stats.closed}
              deltaLabel="completed tickets"
              icon={CheckCircle2}
              tone="positive"
            />
          </button>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <DataTable
            columns={columns}
            data={filteredTickets}
            rowKey={(row) => row.id}
            onRowClick={(row) => setActiveTicketId(row.id)}
            searchableText={(row) => `${row.id} ${row.subject} ${row.traderName} ${row.category} ${row.status} ${row.priority}`}
            searchPlaceholder="Search tickets by ID, subject, trader, or category…"
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter tickets by status">
                  {([
                    { id: "all", label: `All (${stats.total})` },
                    { id: "open", label: `Open (${stats.open})` },
                    { id: "pending", label: `Pending (${stats.pending})` },
                    { id: "closed", label: `Closed (${stats.closed})` },
                  ] as const).map((tab) => (
                    <Button
                      key={tab.id}
                      size="sm"
                      variant={statusFilter === tab.id ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setStatusFilter(tab.id)}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>
                <Select
                  value={priorityFilter}
                  onValueChange={(v) => setPriorityFilter(v as "all" | SupportTicketPriority)}
                >
                  <SelectTrigger size="sm" className="h-7 w-32 text-xs">
                    <SelectValue placeholder="All priorities" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All priorities</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            }
            emptyTitle="No matching support tickets"
            emptyDescription="Adjust the status or priority filters, or create a new ticket for a trader."
          />
        </div>
      </PageContent>

      {/* New Ticket Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Support Ticket</DialogTitle>
            <DialogDescription>
              Log a new trader support issue and open its conversation thread immediately.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTicket} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ticket-trader" className="text-xs">Trader</Label>
                <Select value={newTraderId || traders[0]?.id || ""} onValueChange={setNewTraderId}>
                  <SelectTrigger id="ticket-trader" className="h-9 text-xs">
                    <SelectValue placeholder="Select trader" />
                  </SelectTrigger>
                  <SelectContent>
                    {traders.slice(0, 15).map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ticket-priority" className="text-xs">Priority</Label>
                <Select
                  value={newPriority}
                  onValueChange={(v) => setNewPriority(v as SupportTicketPriority)}
                >
                  <SelectTrigger id="ticket-priority" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ticket-category" className="text-xs">Category</Label>
              <Select value={newCategory} onValueChange={setNewCategory}>
                <SelectTrigger id="ticket-category" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ticket-subject" className="text-xs">Subject</Label>
              <Input
                id="ticket-subject"
                placeholder="e.g. Delayed payout wire confirmation"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ticket-body" className="text-xs">Initial message</Label>
              <Textarea
                id="ticket-body"
                placeholder="Describe the trader request or internal context…"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="min-h-[84px]"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!newSubject.trim()}>
                Create Ticket
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Ticket Detail & Reply Dialog */}
      <Dialog
        open={!!activeTicket}
        onOpenChange={(open) => {
          if (!open) {
            setActiveTicketId(null);
            setReplyDraft("");
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          {activeTicket && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    {activeTicket.id}
                  </Badge>
                  <StatusBadge tone={STATUS_TONE[activeTicket.status]} className="capitalize">
                    {activeTicket.status}
                  </StatusBadge>
                  <StatusBadge tone={PRIORITY_TONE[activeTicket.priority]} className="capitalize">
                    {activeTicket.priority}
                  </StatusBadge>
                  <span className="text-xs text-muted-foreground">{activeTicket.category}</span>
                </div>
                <DialogTitle className="pt-1 text-base">{activeTicket.subject}</DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
                  <span>Trader: {activeTicket.traderName}</span>
                  {activeTicket.traderId && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTicketId(null);
                        navigate("trader-detail", { id: activeTicket.traderId! });
                      }}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      View profile <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </DialogDescription>
              </DialogHeader>

              {/* Inline status + priority controls */}
              <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Ticket Status</Label>
                  <Select
                    value={activeTicket.status}
                    onValueChange={(v) => {
                      const next = v as SupportTicketStatus;
                      updateTicketField(
                        activeTicket.id,
                        { status: next },
                        `Changed status from ${activeTicket.status} to ${next}.`,
                      );
                      toast({ title: `${activeTicket.id} status updated`, description: `Now ${next}.` });
                    }}
                  >
                    <SelectTrigger className="h-8 bg-background text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Priority</Label>
                  <Select
                    value={activeTicket.priority}
                    onValueChange={(v) => {
                      const next = v as SupportTicketPriority;
                      updateTicketField(
                        activeTicket.id,
                        { priority: next },
                        `Changed priority from ${activeTicket.priority} to ${next}.`,
                      );
                      toast({ title: `${activeTicket.id} priority updated`, description: `Now ${next}.` });
                    }}
                  >
                    <SelectTrigger className="h-8 bg-background text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Message thread */}
              <div className="max-h-60 space-y-2.5 overflow-y-auto rounded-lg border bg-background p-3">
                {activeTicket.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      "rounded-md border p-2.5 text-xs",
                      msg.role === "agent"
                        ? "ml-6 border-primary/20 bg-primary/5"
                        : msg.role === "system"
                          ? "border-dashed bg-muted/40 text-muted-foreground"
                          : "mr-6 bg-card",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{msg.author}</span>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {new Date(msg.createdAt).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="leading-relaxed text-foreground/90">{msg.body}</p>
                  </div>
                ))}
              </div>

              {/* Reply composer + canned templates */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">Canned replies:</span>
                  {CANNED_RESPONSES.map((tpl) => (
                    <Button
                      key={tpl.label}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setReplyDraft(tpl.text)}
                    >
                      {tpl.label}
                    </Button>
                  ))}
                </div>
                <Textarea
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  placeholder="Write a reply to the trader…"
                  className="min-h-[76px]"
                />
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTicketId(null)}
                >
                  Close panel
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!replyDraft.trim()}
                    onClick={() => handleSendReply(false)}
                  >
                    <Send className="mr-1 h-3.5 w-3.5" /> Send Reply
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!replyDraft.trim()}
                    onClick={() => handleSendReply(true)}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Send &amp; Resolve
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}