"use client";

/**
 * Support Tickets — interactive Helpdesk workspace.
 * Persists tickets, replies, priority escalations, and status transitions
 * per tenant in localStorage, and logs operator actions to the audit trail.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  buildCrossAppHandoffUrl,
  createSharedSupportTicket,
  getSharedSupportTicketsVersion,
  getTraderPortalBaseUrl,
  listSharedSupportTickets,
  replySharedSupportTicket,
  subscribeSharedSupportTickets,
  updateSharedSupportTicketStatus,
  upsertSharedPromoCoupon,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantTickets,
  getTenantTraders,
  getTraderAccounts,
  getTraderPayouts,
} from "@/lib/platform/mock-data";
import { getAppeals } from "@/lib/appeals-store";
import { startImpersonation } from "@/lib/platform/impersonation";
import {
  computeSupportTicketStats,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/lib/platform/prop-flow-helpers";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Gift,
  Headphones,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sliders,
  StickyNote,
  UserCheck,
} from "lucide-react";

interface TicketMessage {
  id: string;
  author: string;
  role: "trader" | "agent" | "system" | "internal";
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
  sharedFromTrader?: boolean;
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
  return `pfaas:demo:support-tickets:${tid}`;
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
      const saved =
        window.localStorage.getItem(storageKeyFor(tid)) ??
        window.localStorage.getItem(`pfaas:prop-admin:support-tickets:v1:${tid}`);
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
  const { runtime, tenant, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const agentName = user?.name ?? "Support Operator";
  const currency = runtime.tenant?.currency ?? "USD";
  const traders = useMemo(() => getTenantTraders(tid), [tid]);

  const [localTickets, setLocalTickets] = useState<SupportTicketItem[]>(() => loadTickets(tid));
  const sharedVersion = useSyncExternalStore(
    subscribeSharedSupportTickets,
    getSharedSupportTicketsVersion,
    () => 0,
  );
  const [statusFilter, setStatusFilter] = useState<"all" | SupportTicketStatus | "urgent-high">("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | SupportTicketPriority>("all");

  // Ticket Detail & Reply Split Sheet
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);

  // New Ticket modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTraderId, setNewTraderId] = useState<string>("");
  const [newCategory, setNewCategory] = useState<string>(CATEGORIES[0]);
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>("medium");
  const [newSubject, setNewSubject] = useState("");
  const [newMessage, setNewMessage] = useState("");

  // Reload tickets when switching tenants
  useEffect(() => {
    setLocalTickets(loadTickets(tid));
    setActiveTicketId(null);
  }, [tid]);

  const persistTickets = (updater: (prev: SupportTicketItem[]) => SupportTicketItem[]) => {
    setLocalTickets((prev) => {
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

  // Merge shared cross-app Trader Portal tickets live with local tenant tickets
  const tickets = useMemo<SupportTicketItem[]>(() => {
    void sharedVersion;
    const shared = listSharedSupportTickets();
    const byId = new Map<string, SupportTicketItem>(localTickets.map((t) => [t.id, t]));
    for (const st of shared) {
      const mappedPriority: SupportTicketPriority =
        st.priority === "normal" ? "medium" : st.priority;
      const existing = byId.get(st.id);
      const internalNotes = existing?.messages.filter((m) => m.role === "internal") ?? [];
      byId.set(st.id, {
        id: st.id,
        subject: st.subject,
        category: st.category,
        status: st.status,
        priority: mappedPriority,
        traderId: st.traderId,
        traderName: st.traderName,
        createdAt: st.createdAt,
        updatedAt: st.updatedAt,
        sharedFromTrader: true,
        messages: [...st.messages, ...internalNotes].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        ),
      });
    }
    return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [localTickets, sharedVersion]);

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

  // Live Trader Context for the right-hand sidebar of the 2-column split Sheet
  const activeTraderContext = useMemo(() => {
    if (!activeTicket) return null;
    const trader =
      traders.find((t) => t.id === activeTicket.traderId) ??
      traders.find((t) => t.name.toLowerCase() === activeTicket.traderName.toLowerCase()) ??
      traders[0];
    if (!trader) return null;
    const accounts = getTraderAccounts(trader.id);
    const payouts = getTraderPayouts(trader.id);
    const appeals = getAppeals().filter(
      (a) =>
        a.traderId.toLowerCase() === trader.id.toLowerCase() ||
        a.traderId.toLowerCase() === trader.name.toLowerCase(),
    );
    return { trader, accounts, payouts, appeals };
  }, [activeTicket, traders]);

  const updateTicketField = (
    ticketId: string,
    patch: Partial<Pick<SupportTicketItem, "status" | "priority">>,
    auditSummary: string,
  ) => {
    const nowIso = new Date().toISOString();
    const target = tickets.find((t) => t.id === ticketId);
    if (patch.status && target?.sharedFromTrader) {
      updateSharedSupportTicketStatus(ticketId, patch.status);
    }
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
    if (patch.status === "closed") {
      emitLifecycle({
        entity: { kind: "support", id: ticketId },
        name: "support.resolved",
        actor: "prop-admin",
        key: `support-resolved:${ticketId}:${nowIso}`,
        payload: { ticketId, traderName: target?.traderName ?? "", agent: agentName },
      });
    }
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
    const nextStatus: SupportTicketStatus = isInternalNote
      ? activeTicket.status
      : andClose
        ? "closed"
        : "pending";

    if (!isInternalNote && activeTicket.sharedFromTrader) {
      replySharedSupportTicket(
        activeTicket.id,
        { author: agentName, role: "agent", body: text },
        nextStatus,
      );
    }

    persistTickets((prev) => {
      const exists = prev.some((t) => t.id === activeTicket.id);
      const msg: TicketMessage = {
        id: `msg-${Date.now()}`,
        author: agentName,
        role: isInternalNote ? "internal" : "agent",
        body: text,
        createdAt: nowIso,
      };
      if (!exists) {
        return [
          {
            ...activeTicket,
            status: nextStatus,
            updatedAt: nowIso,
            messages: [...activeTicket.messages, msg],
          },
          ...prev,
        ];
      }
      return prev.map((t) =>
        t.id === activeTicket.id
          ? {
              ...t,
              status: nextStatus,
              updatedAt: nowIso,
              messages: [...t.messages, msg],
            }
          : t,
      );
    });

    if (!isInternalNote) {
      emitLifecycle({
        entity: { kind: "support", id: activeTicket.id },
        name: andClose ? "support.resolved" : "support.reply-sent",
        actor: "prop-admin",
        key: `support-${andClose ? "resolved" : "reply"}:${activeTicket.id}:${Date.now()}`,
        payload: {
          ticketId: activeTicket.id,
          traderName: activeTicket.traderName,
          agent: agentName,
          preview: text.slice(0, 120),
        },
      });
    }

    recordAudit({
      action: isInternalNote
        ? "Added internal ticket note"
        : andClose
          ? "Replied and closed ticket"
          : "Replied to support ticket",
      entity: "support-ticket",
      entityId: activeTicket.id,
      summary: `${activeTicket.id} (${activeTicket.traderName}) ${isInternalNote ? "internal note added" : `marked ${nextStatus}`}.`,
      severity: "info",
      module: "support",
    });

    setReplyDraft("");
    setIsInternalNote(false);
    toast({
      title: isInternalNote
        ? "Internal note saved"
        : andClose
          ? "Reply sent & ticket resolved"
          : "Reply sent to trader",
      description: `${activeTicket.id} ${isInternalNote ? "(agent-only)" : `updated to ${nextStatus} & synced to Trader Portal`}.`,
    });
    if (andClose && !isInternalNote) {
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
    createSharedSupportTicket({
      id: createdId,
      tenantId: tid,
      traderId: traderId ?? "tr-0",
      traderName,
      traderEmail: selectedTrader?.email,
      subject: created.subject,
      category: created.category,
      priority: newPriority === "medium" ? "normal" : newPriority,
      body: newMessage.trim() || `Ticket opened on behalf of ${traderName}.`,
    });
    emitLifecycle({
      entity: { kind: "support", id: createdId },
      name: "support.ticket-created",
      actor: "prop-admin",
      key: `support-created:${createdId}`,
      payload: { ticketId: createdId, traderName, subject: created.subject, category: created.category },
    });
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

      {/* Ticket Detail & Live Trader Context — 2-Column Split Sheet */}
      <Sheet
        open={!!activeTicket}
        onOpenChange={(open) => {
          if (!open) {
            setActiveTicketId(null);
            setReplyDraft("");
            setIsInternalNote(false);
          }
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
        >
          {activeTicket && (
            <>
              <SheetHeader className="border-b px-5 py-4">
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
                  {activeTicket.sharedFromTrader ? (
                    <Badge variant="secondary" className="text-[10px]">
                      Synced · Trader Portal
                    </Badge>
                  ) : null}
                  <span className="text-xs text-muted-foreground">{activeTicket.category}</span>
                </div>
                <SheetTitle className="pt-1 text-base">{activeTicket.subject}</SheetTitle>
                <SheetDescription className="text-xs">
                  Trader: {activeTicket.traderName} · Opened{" "}
                  {new Date(activeTicket.createdAt).toLocaleString()}
                </SheetDescription>
              </SheetHeader>

              <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[1fr_300px]">
                {/* LEFT COLUMN: Thread + Internal Notes + Canned Macros */}
                <div className="flex flex-col gap-3 border-b p-5 lg:border-b-0 lg:border-r">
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
                  <div className="max-h-72 flex-1 space-y-2.5 overflow-y-auto rounded-lg border bg-background p-3">
                    {activeTicket.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={cn(
                          "rounded-md border p-2.5 text-xs",
                          msg.role === "internal"
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100"
                            : msg.role === "agent"
                              ? "ml-6 border-primary/20 bg-primary/5"
                              : msg.role === "system"
                                ? "border-dashed bg-muted/40 text-muted-foreground"
                                : "mr-6 bg-card",
                        )}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold text-foreground">
                            {msg.author}
                            {msg.role === "internal" ? (
                              <Badge variant="outline" className="border-amber-500/40 px-1 py-0 text-[9px] text-amber-700 dark:text-amber-300">
                                Internal Note
                              </Badge>
                            ) : null}
                          </span>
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

                  {/* Reply composer + canned templates + internal note toggle */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground">Macros:</span>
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
                      <Button
                        type="button"
                        size="sm"
                        variant={isInternalNote ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setIsInternalNote((v) => !v)}
                      >
                        <StickyNote className="mr-1 h-3 w-3" />
                        {isInternalNote ? "Internal Note (Private)" : "Public Reply"}
                      </Button>
                    </div>
                    <Textarea
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={
                        isInternalNote
                          ? "Write an internal desk note (hidden from trader)…"
                          : "Write a reply synced live to the Trader Portal…"
                      }
                      className="min-h-[84px]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                          <Send className="mr-1 h-3.5 w-3.5" />
                          {isInternalNote ? "Save Internal Note" : "Send Reply"}
                        </Button>
                        {!isInternalNote ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!replyDraft.trim()}
                            onClick={() => handleSendReply(true)}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Send &amp; Resolve
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Live Trader Context Sidebar */}
                <div className="space-y-4 bg-muted/20 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wide text-muted-foreground">
                      Live Trader Context
                    </span>
                    {activeTraderContext?.trader ? (
                      <Badge
                        variant={
                          activeTraderContext.trader.status === "active"
                            ? "secondary"
                            : "destructive"
                        }
                        className="gap-1 text-[10px] capitalize"
                      >
                        <ShieldCheck className="h-3 w-3" /> Status: {activeTraderContext.trader.status}
                      </Badge>
                    ) : null}
                  </div>

                  {activeTraderContext ? (
                    <>
                      <div className="rounded-lg border bg-card p-3 space-y-1">
                        <p className="text-sm font-semibold">{activeTraderContext.trader.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {activeTraderContext.trader.email}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {activeTraderContext.trader.country} · Total PnL{" "}
                          <span className="font-semibold text-foreground">
                            {formatCurrency(activeTraderContext.trader.totalPnl, currency)}
                          </span>
                        </p>
                      </div>

                      {/* Accounts & Drawdown */}
                      <div className="space-y-1.5">
                        <p className="font-semibold text-muted-foreground">
                          Accounts ({activeTraderContext.accounts.length})
                        </p>
                        <div className="space-y-1.5">
                          {activeTraderContext.accounts.slice(0, 3).map((acc) => (
                            <div key={acc.id} className="rounded-md border bg-card p-2">
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-semibold">{acc.login}</span>
                                <Badge variant="outline" className="text-[10px] capitalize">
                                  {acc.status}
                                </Badge>
                              </div>
                              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                                <span>{formatCurrency(acc.balance, currency)}</span>
                                <span>
                                  DD:{" "}
                                  {(
                                    Math.max(0, (acc.balance - acc.equity) / Math.max(1, acc.balance)) * 100
                                  ).toFixed(1)}
                                  %
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Recent Payouts & Appeals */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-md border bg-card p-2">
                          <p className="text-[10px] text-muted-foreground">Payouts</p>
                          <p className="text-sm font-semibold">
                            {activeTraderContext.payouts.length}
                          </p>
                        </div>
                        <div className="rounded-md border bg-card p-2">
                          <p className="text-[10px] text-muted-foreground">Appeals</p>
                          <p className="text-sm font-semibold">
                            {activeTraderContext.appeals.length}
                          </p>
                        </div>
                      </div>

                      {/* 1-Click Contextual Operator Actions */}
                      <div className="space-y-1.5 pt-1">
                        <p className="font-semibold text-muted-foreground">1-Click Desk Actions</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 w-full justify-start text-xs"
                          onClick={() => {
                            const accId = activeTraderContext.accounts[0]?.id;
                            setActiveTicketId(null);
                            navigate("account-configuration", accId ? { id: accId } : {});
                          }}
                        >
                          <Sliders className="mr-1.5 h-3.5 w-3.5" /> Open Account Intervention Drawer
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 w-full justify-start text-xs"
                          onClick={() => {
                            const code = `CARE15-${activeTicket.id.replace(/\W/g, "").slice(-3)}`;
                            upsertSharedPromoCoupon({
                              code,
                              discountPct: 15,
                              source: "recovery",
                              description: `Support care coupon issued for ${activeTicket.traderName} (${activeTicket.id})`,
                              active: true,
                              maxRedemptions: 1,
                            });
                            setReplyDraft(
                              (prev) =>
                                `${prev ? `${prev}\n\n` : ""}As a courtesy, we have activated promo code ${code} (15% off) on your account — ready to apply at checkout.`,
                            );
                            toast({
                              title: `Recovery Coupon ${code} Issued`,
                              description: "Synced live to Trader Checkout & inserted into reply draft.",
                            });
                          }}
                        >
                          <Gift className="mr-1.5 h-3.5 w-3.5" /> Issue Recovery Coupon (15%)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 w-full justify-start text-xs"
                          onClick={() => {
                            startImpersonation(activeTraderContext.trader.name, agentName, {
                              traderId: activeTraderContext.trader.id,
                              traderEmail: activeTraderContext.trader.email,
                              reason: `Support ticket ${activeTicket.id}: ${activeTicket.subject}`,
                              durationMinutes: 15,
                            });
                            const url = buildCrossAppHandoffUrl(getTraderPortalBaseUrl(), {
                              source: "prop-admin",
                              tenantId: tenant.id,
                              tenantName: tenant.name,
                              traderId: activeTraderContext.trader.id,
                              traderName: activeTraderContext.trader.name,
                              traderEmail: activeTraderContext.trader.email,
                              actorName: agentName,
                              actorRole: user?.roles?.[0] ?? "support",
                              reason: `Support ticket ${activeTicket.id}`,
                              readOnly: true,
                              returnUrl: typeof window !== "undefined" ? window.location.href : undefined,
                            });
                            if (typeof window !== "undefined") {
                              window.open(url, "_blank", "noopener,noreferrer");
                            }
                            toast({
                              title: "View-As Trader Portal Opened",
                              description: `Inspecting ${activeTraderContext.trader.name} in read-only support mode.`,
                            });
                          }}
                        >
                          <UserCheck className="mr-1.5 h-3.5 w-3.5" /> View-As Trader Portal
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 w-full justify-start text-xs"
                          onClick={() => {
                            setActiveTicketId(null);
                            navigate("trader-detail", { id: activeTraderContext.trader.id });
                          }}
                        >
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open Full Trader Profile
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p className="text-muted-foreground">No linked trader profile found.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}