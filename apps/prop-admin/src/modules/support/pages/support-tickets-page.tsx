"use client";

/**
 * Support Tickets — Institutional Helpdesk Workspace.
 *
 * Features:
 *   - Deep-link auto-focus via `router.params.focus` (matches ticket ID, source ID, trader ID, or trader name)
 *   - Live SLA countdown badges (synced with saved SLA policies) + SLA Breached filter
 *   - Team Macros CRUD with `{{traderName}}`, `{{accountId}}`, `{{ticketId}}` interpolation (appends without overwriting draft)
 *   - Assignee & Queue Escalation (Tier-1 → Risk / Payouts / Compliance) + Escalate to Breach Appeal (`escalateTicketToAppeal`)
 *   - File attachment upload in reply composer
 *   - Resolution Reason & CSAT capture on ticket close
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  createSharedSupportTicket,
  DEFAULT_SUPPORT_MACROS,
  getSharedSupportTicketsVersion,
  interpolateSupportMacro,
  listSharedSupportTickets,
  replySharedSupportTicket,
  subscribeSharedSupportTickets,
  updateSharedSupportTicketStatus,
  upsertSharedPromoCoupon,
  type SupportMacroTemplate,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantTickets,
  getTenantTraders,
  getTraderAccounts,
  getTraderPayouts,
} from "@/lib/platform/mock-data";
import { escalateTicketToAppeal, useAppeals } from "@/lib/appeals-store";
import { useRiskAlerts } from "@/lib/risk-rules-store";
import { escalateTicket, resolveTicket } from "@/modules/support/support-store";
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
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Gift,
  Headphones,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Sliders,
  Star,
  StickyNote,
  Trash2,
  UserCheck,
} from "lucide-react";

type SupportQueue = "tier-1" | "risk" | "payouts" | "compliance";

interface TicketMessage {
  id: string;
  author: string;
  role: "trader" | "agent" | "system" | "internal";
  body: string;
  attachments?: string[];
  createdAt: string;
}

interface SupportTicketItem {
  id: string;
  sourceId?: string;
  subject: string;
  category: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignee?: string;
  queue?: SupportQueue;
  traderId?: string;
  traderName: string;
  createdAt: string;
  updatedAt: string;
  sharedFromTrader?: boolean;
  resolutionReason?: string;
  csatScore?: number;
  messages: TicketMessage[];
}

const CATEGORIES = [
  "Payouts & Billing",
  "Evaluation Rules",
  "Account Access",
  "KYC & Compliance",
  "Trading Platform",
] as const;

const ASSIGNEES = [
  "Unassigned",
  "Sarah Chen",
  "Marcus Webb",
  "Priya Nair",
  "Daniel Cooper",
  "Support Desk",
] as const;

const QUEUES: Array<{ id: SupportQueue; label: string }> = [
  { id: "tier-1", label: "Tier-1 Support" },
  { id: "risk", label: "Risk Desk" },
  { id: "payouts", label: "Payouts Ops" },
  { id: "compliance", label: "Compliance" },
];

const RESOLUTION_REASONS = [
  "Issue Resolved",
  "Payout Verified / Released",
  "Account Restored / Reset",
  "Evaluation Rules Explained",
  "Escalated to Risk / Compliance",
  "Duplicate / Withdrawn",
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

const DEFAULT_SLA_HOURS: Record<SupportTicketPriority, number> = {
  urgent: 4,
  high: 8,
  medium: 24,
  low: 48,
};

function readSlaTargets(): Record<SupportTicketPriority, number> {
  if (typeof window === "undefined") return DEFAULT_SLA_HOURS;
  try {
    const raw = window.localStorage.getItem("pfaas:demo:support-sla");
    if (raw) {
      const parsed = JSON.parse(raw) as Array<{
        priority?: string;
        resolutionHours?: number;
        active?: boolean;
      }>;
      if (Array.isArray(parsed)) {
        const next = { ...DEFAULT_SLA_HOURS };
        for (const p of parsed) {
          if (
            p.priority &&
            p.priority in next &&
            typeof p.resolutionHours === "number" &&
            p.resolutionHours > 0
          ) {
            next[p.priority as SupportTicketPriority] = p.resolutionHours;
          }
        }
        return next;
      }
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SLA_HOURS;
}

function computeSlaState(
  ticket: SupportTicketItem,
  nowMs: number,
  targets: Record<SupportTicketPriority, number>,
): { breached: boolean; label: string; tone: "danger" | "warning" | "success" | "muted" } {
  if (ticket.status === "closed") {
    return { breached: false, label: "Resolved", tone: "muted" };
  }
  const slaHours = targets[ticket.priority] ?? 24;
  const createdMs = new Date(ticket.createdAt).getTime();
  const deadlineMs = createdMs + slaHours * 3_600_000;
  const diffMs = deadlineMs - nowMs;
  if (diffMs <= 0) {
    const overMs = Math.abs(diffMs);
    const hrs = Math.floor(overMs / 3_600_000);
    const mins = Math.floor((overMs % 3_600_000) / 60_000);
    return {
      breached: true,
      label: hrs > 0 ? `${hrs}h ${mins}m overdue` : `${Math.max(1, mins)}m overdue`,
      tone: "danger",
    };
  }
  const hrs = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  const pctLeft = diffMs / (slaHours * 3_600_000);
  return {
    breached: false,
    label: hrs > 0 ? `${hrs}h ${mins}m left` : `${Math.max(1, mins)}m left`,
    tone: pctLeft <= 0.25 ? "warning" : "success",
  };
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
  if (v === "pending" || v === "in-progress" || v === "waiting") return "pending";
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
        sourceId: t.id,
        subject: t.subject,
        category: CATEGORIES[idx % CATEGORIES.length],
        status,
        priority,
        assignee: t.assignee ?? ASSIGNEES[(idx % (ASSIGNEES.length - 1)) + 1],
        queue: "tier-1",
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
                  author: t.assignee ?? "Support Desk",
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
  const sixHoursAgo = new Date(Date.now() - 6 * 3_600_000).toISOString();
  return [
    {
      id: "TK-101",
      subject: "Login failed after 2FA device switch",
      category: "Account Access",
      status: "open",
      priority: "high",
      assignee: "Sarah Chen",
      queue: "tier-1",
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
      assignee: "Marcus Webb",
      queue: "payouts",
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
      assignee: "Priya Nair",
      queue: "compliance",
      traderName: "Aria Chen",
      createdAt: sixHoursAgo,
      updatedAt: sixHoursAgo,
      messages: [
        {
          id: "seed-3",
          author: "Aria Chen",
          role: "trader",
          body: "My funded account was flagged while traveling; please review my session.",
          createdAt: sixHoursAgo,
        },
      ],
    },
  ];
}

function loadTickets(tid: string): SupportTicketItem[] {
  if (typeof window !== "undefined") {
    try {
      const saved =
        window.localStorage.getItem(`pfaas:demo:support-tickets:${tid}`) ??
        window.localStorage.getItem(`pfaas:prop-admin:support-tickets:v1:${tid}`);
      if (saved) {
        const parsed = JSON.parse(saved) as SupportTicketItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      /* fallback to seed */
    }
  }
  return buildSeedTickets(tid);
}

function loadCustomMacros(tid: string): SupportMacroTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw =
      window.localStorage.getItem(`pfaas:demo:support-macros:${tid}`) ??
      window.localStorage.getItem("pfaas:prop-admin:support-macros:v1");
    if (raw) {
      const parsed = JSON.parse(raw) as SupportMacroTemplate[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function SupportTicketsPage() {
  const { runtime, user, navigate, router } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const agentName = user?.name ?? "Support Operator";
  const currency = runtime.tenant?.currency ?? "USD";
  const canManageTickets = hasPermission(user, [
    "support.configure",
    "support.write",
    "support.reply",
  ]);
  const canInterveneAccount = hasPermission(user, ["account.write", "risk.configure"]);
  const canIssueCoupon = hasPermission(user, [
    "support.configure",
    "support.write",
    "marketing.write",
  ]);
  const canViewAppeals = hasPermission(user, ["breach.read", "risk.read", "risk.configure"]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const appeals = useAppeals();
  const openBreaches = useRiskAlerts().filter(
    (a) => a.severity === "hard-breach" && a.status === "open",
  );

  const [localTickets, setLocalTickets] = useState<SupportTicketItem[]>(() => loadTickets(tid));
  const sharedVersion = useSyncExternalStore(
    subscribeSharedSupportTickets,
    getSharedSupportTicketsVersion,
    () => 0,
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "mine" | SupportTicketStatus | "urgent-high" | "sla-breached"
  >("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | SupportTicketPriority>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const slaTargets = useMemo(() => readSlaTargets(), []);

  // Live 60s clock for SLA countdown badges
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Ticket Detail & Reply Split Sheet
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);

  // File attachments for reply composer
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);

  // Team Macros CRUD state
  const [macrosOpen, setMacrosOpen] = useState(false);
  const [customMacros, setCustomMacros] = useState<SupportMacroTemplate[]>(() =>
    loadCustomMacros(tid),
  );
  const [editingMacroId, setEditingMacroId] = useState<string | null>(null);
  const [macroTitle, setMacroTitle] = useState("");
  const [macroCategory, setMacroCategory] = useState<SupportMacroTemplate["category"]>("account");
  const [macroBody, setMacroBody] = useState("");

  // Escalate to Breach Appeal modal
  const [appealDialogTicket, setAppealDialogTicket] = useState<SupportTicketItem | null>(null);
  const [appealBreachId, setAppealBreachId] = useState("");

  // CSAT / Resolution Reason modal on Close
  const [closeDialog, setCloseDialog] = useState<{
    ticket: SupportTicketItem;
    withReply?: boolean;
  } | null>(null);
  const [resolutionReason, setResolutionReason] = useState<string>(RESOLUTION_REASONS[0]);
  const [csatScore, setCsatScore] = useState<number>(5);

  // New Ticket modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTraderId, setNewTraderId] = useState<string>("");
  const [newCategory, setNewCategory] = useState<string>(CATEGORIES[0]);
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>("medium");
  const [newSubject, setNewSubject] = useState("");
  const [newMessage, setNewMessage] = useState("");

  // Reload tickets & macros when switching tenants
  useEffect(() => {
    setLocalTickets(loadTickets(tid));
    setCustomMacros(loadCustomMacros(tid));
    setActiveTicketId(null);
  }, [tid]);

  const persistTickets = (updater: (prev: SupportTicketItem[]) => SupportTicketItem[]) => {
    setLocalTickets((prev) => {
      const next = updater(prev);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(`pfaas:demo:support-tickets:${tid}`, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  const persistCustomMacros = (next: SupportMacroTemplate[]) => {
    setCustomMacros(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pfaas:demo:support-macros:${tid}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const allMacros = useMemo(
    () => [...DEFAULT_SUPPORT_MACROS, ...customMacros],
    [customMacros],
  );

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
        sourceId: existing?.sourceId,
        subject: st.subject,
        category: st.category,
        status: st.status,
        priority: mappedPriority,
        assignee: existing?.assignee ?? "Support Desk",
        queue: existing?.queue ?? "tier-1",
        traderId: st.traderId,
        traderName: st.traderName,
        createdAt: st.createdAt,
        updatedAt: st.updatedAt,
        sharedFromTrader: true,
        resolutionReason: existing?.resolutionReason,
        csatScore: existing?.csatScore,
        messages: [...st.messages, ...internalNotes].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        ),
      });
    }
    return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [localTickets, sharedVersion]);

  // Deep-link auto-open via router.params.focus (matches ticket id, sourceId, traderId, or traderName)
  const focusParam = router.params?.focus;
  const lastAppliedFocusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!focusParam || focusParam === lastAppliedFocusRef.current) return;
    const needle = focusParam.toLowerCase();
    const matched = tickets.find(
      (t) =>
        t.id.toLowerCase() === needle ||
        t.sourceId?.toLowerCase() === needle ||
        t.traderId?.toLowerCase() === needle ||
        t.traderName.toLowerCase() === needle,
    );
    if (matched) {
      lastAppliedFocusRef.current = focusParam;
      setActiveTicketId(matched.id);
    }
  }, [focusParam, tickets]);

  const stats = useMemo(() => computeSupportTicketStats(tickets), [tickets]);
  const slaBreachedCount = useMemo(
    () => tickets.filter((t) => computeSlaState(t, nowMs, slaTargets).breached).length,
    [tickets, nowMs, slaTargets],
  );
  const myAssignedCount = useMemo(
    () =>
      tickets.filter(
        (t) =>
          t.status !== "closed" &&
          (t.assignee ?? "").toLowerCase() === agentName.toLowerCase(),
      ).length,
    [tickets, agentName],
  );

  const escalatedIds = useMemo(
    () =>
      new Set(
        appeals
          .filter((a) => a.id.startsWith("escal-"))
          .map((a) => a.id.slice("escal-".length)),
      ),
    [appeals],
  );

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter === "mine") {
        if (
          t.status === "closed" ||
          (t.assignee ?? "").toLowerCase() !== agentName.toLowerCase()
        ) {
          return false;
        }
      } else if (statusFilter === "urgent-high") {
        if (t.status === "closed" || (t.priority !== "urgent" && t.priority !== "high")) {
          return false;
        }
      } else if (statusFilter === "sla-breached") {
        if (!computeSlaState(t, nowMs, slaTargets).breached) return false;
      } else if (statusFilter !== "all" && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }
      return true;
    });
  }, [tickets, statusFilter, priorityFilter, nowMs, slaTargets, agentName]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === activeTicketId) ?? null,
    [tickets, activeTicketId],
  );

  const activeTraderContext = useMemo(() => {
    if (!activeTicket) return null;
    const trader =
      traders.find((t) => t.id === activeTicket.traderId) ??
      traders.find((t) => t.name.toLowerCase() === activeTicket.traderName.toLowerCase()) ??
      traders[0];
    if (!trader) return null;
    const accounts = getTraderAccounts(trader.id);
    const payouts = getTraderPayouts(trader.id);
    const traderAppeals = appeals.filter(
      (a) =>
        a.traderId.toLowerCase() === trader.id.toLowerCase() ||
        a.traderId.toLowerCase() === trader.name.toLowerCase(),
    );
    return { trader, accounts, payouts, appeals: traderAppeals };
  }, [activeTicket, traders, appeals]);

  const updateTicketField = (
    ticketId: string,
    patch: Partial<
      Pick<
        SupportTicketItem,
        "status" | "priority" | "assignee" | "queue" | "resolutionReason" | "csatScore"
      >
    >,
    auditSummary: string,
  ) => {
    const nowIso = new Date().toISOString();
    const target = tickets.find((t) => t.id === ticketId);
    if (patch.status && target?.sharedFromTrader) {
      updateSharedSupportTicketStatus(ticketId, patch.status);
    } else if (patch.status && target?.sourceId) {
      if (patch.status === "closed") {
        resolveTicket(target.sourceId);
      } else if (patch.status === "pending") {
        escalateTicket(target.sourceId);
      }
    }
    persistTickets((prev) => {
      const exists = prev.some((t) => t.id === ticketId);
      const sysMsg: TicketMessage = {
        id: `sys-${Date.now()}`,
        author: agentName,
        role: "system",
        body: auditSummary,
        createdAt: nowIso,
      };
      if (!exists && target) {
        return [
          { ...target, ...patch, updatedAt: nowIso, messages: [...target.messages, sysMsg] },
          ...prev,
        ];
      }
      return prev.map((t) =>
        t.id === ticketId
          ? { ...t, ...patch, updatedAt: nowIso, messages: [...t.messages, sysMsg] }
          : t,
      );
    });
    if (patch.status === "closed") {
      emitLifecycle({
        entity: { kind: "support", id: ticketId },
        name: "support.resolved",
        actor: "prop-admin",
        key: `support-resolved:${ticketId}:${nowIso}`,
        payload: {
          ticketId,
          traderName: target?.traderName ?? "",
          agent: agentName,
          resolutionReason: patch.resolutionReason,
          csatScore: patch.csatScore,
        },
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

  const handleSendReply = (
    andClose = false,
    closeMeta?: { resolutionReason: string; csatScore: number },
  ) => {
    if (!activeTicket) return;
    const text = replyDraft.trim();
    if (!text && attachedFiles.length === 0) return;
    const nowIso = new Date().toISOString();
    const nextStatus: SupportTicketStatus = isInternalNote
      ? activeTicket.status
      : andClose
        ? "closed"
        : "pending";
    const attachmentList = attachedFiles.length > 0 ? [...attachedFiles] : undefined;
    const bodyForShared =
      attachmentList && attachmentList.length > 0
        ? `${text}\n[Attachments: ${attachmentList.join(", ")}]`
        : text;

    if (!isInternalNote && activeTicket.sharedFromTrader) {
      replySharedSupportTicket(
        activeTicket.id,
        { author: agentName, role: "agent", body: bodyForShared },
        nextStatus,
      );
    }

    persistTickets((prev) => {
      const exists = prev.some((t) => t.id === activeTicket.id);
      const msg: TicketMessage = {
        id: `msg-${Date.now()}`,
        author: agentName,
        role: isInternalNote ? "internal" : "agent",
        body: text || `Attached ${attachmentList?.length ?? 0} file(s).`,
        attachments: attachmentList,
        createdAt: nowIso,
      };
      const closePatch =
        andClose && closeMeta
          ? { resolutionReason: closeMeta.resolutionReason, csatScore: closeMeta.csatScore }
          : {};
      if (!exists) {
        return [
          {
            ...activeTicket,
            ...closePatch,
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
              ...closePatch,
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
          resolutionReason: closeMeta?.resolutionReason,
          csatScore: closeMeta?.csatScore,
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
      summary: `${activeTicket.id} (${activeTicket.traderName}) ${
        isInternalNote
          ? "internal note added"
          : andClose && closeMeta
            ? `closed (${closeMeta.resolutionReason} · CSAT ${closeMeta.csatScore}/5)`
            : `marked ${nextStatus}`
      }${attachmentList ? ` with ${attachmentList.length} attachment(s)` : ""}.`,
      severity: "info",
      module: "support",
    });

    setReplyDraft("");
    setAttachedFiles([]);
    setIsInternalNote(false);
    toast({
      title: isInternalNote
        ? "Internal note saved"
        : andClose
          ? "Reply sent & ticket resolved"
          : "Reply sent to trader",
      description: `${activeTicket.id} ${
        isInternalNote
          ? "(agent-only)"
          : `updated to ${nextStatus} & synced to Trader Portal`
      }.`,
    });
    if (andClose && !isInternalNote) {
      setActiveTicketId(null);
    }
  };

  const handleConfirmCloseTicket = () => {
    if (!closeDialog) return;
    const { ticket, withReply } = closeDialog;
    if (withReply) {
      handleSendReply(true, { resolutionReason, csatScore });
    } else {
      updateTicketField(
        ticket.id,
        { status: "closed", resolutionReason, csatScore },
        `Closed ticket — Reason: ${resolutionReason} · CSAT ${csatScore}/5.`,
      );
      toast({
        title: `${ticket.id} resolved`,
        description: `${resolutionReason} (CSAT ${csatScore}/5 recorded).`,
      });
    }
    setCloseDialog(null);
  };

  // Team Macro insert — APPENDS without overwriting existing draft!
  const handleInsertMacro = (macro: SupportMacroTemplate) => {
    if (!activeTicket) return;
    const accountRef =
      activeTraderContext?.accounts[0]?.login ??
      activeTraderContext?.accounts[0]?.id ??
      "ACC-PRIMARY";
    const interpolated = interpolateSupportMacro(macro.body, {
      traderName: activeTicket.traderName,
      accountId: accountRef,
      ticketId: activeTicket.id,
    });
    setReplyDraft((prev) => (prev.trim() ? `${prev}\n\n${interpolated}` : interpolated));
    toast({
      title: `Inserted "${macro.title}"`,
      description: "Appended to reply draft with trader & ticket tokens resolved.",
    });
  };

  const handleSaveCustomMacro = () => {
    if (macroTitle.trim().length < 2 || macroBody.trim().length < 5) {
      toast({
        title: "Macro title and body required",
        description: "Provide a title (2+ chars) and response template (5+ chars).",
        variant: "destructive",
      });
      return;
    }
    if (editingMacroId) {
      const updated = customMacros.map((m) =>
        m.id === editingMacroId
          ? { ...m, title: macroTitle.trim(), category: macroCategory, body: macroBody.trim() }
          : m,
      );
      persistCustomMacros(updated);
      toast({ title: "Team macro updated", description: `"${macroTitle.trim()}" saved.` });
    } else {
      const created: SupportMacroTemplate = {
        id: `macro-${Date.now().toString(36)}`,
        title: macroTitle.trim(),
        category: macroCategory,
        body: macroBody.trim(),
      };
      persistCustomMacros([created, ...customMacros]);
      toast({ title: "Team macro created", description: `"${created.title}" added to library.` });
    }
    setEditingMacroId(null);
    setMacroTitle("");
    setMacroBody("");
  };

  const handleDeleteCustomMacro = (id: string) => {
    const target = customMacros.find((m) => m.id === id);
    persistCustomMacros(customMacros.filter((m) => m.id !== id));
    if (editingMacroId === id) {
      setEditingMacroId(null);
      setMacroTitle("");
      setMacroBody("");
    }
    toast({ title: "Team macro deleted", description: target ? `"${target.title}" removed.` : "Removed." });
  };

  const handleConfirmEscalateToAppeal = () => {
    if (!appealDialogTicket) return;
    const appeal = escalateTicketToAppeal({
      ticketId: appealDialogTicket.id,
      subject: appealDialogTicket.subject,
      body: `Escalated by ${agentName} from support queue (${appealDialogTicket.queue ?? "tier-1"}, priority ${appealDialogTicket.priority}).`,
      traderId: appealDialogTicket.traderId ?? appealDialogTicket.traderName,
      breachAlertId: appealBreachId || undefined,
    });
    if (appealDialogTicket.sourceId) {
      escalateTicket(appealDialogTicket.sourceId);
    }
    updateTicketField(
      appealDialogTicket.id,
      { queue: "risk", status: "pending" },
      `Escalated to Breach Appeal ${appeal.id} & routed to Risk Desk.`,
    );
    toast({
      title: `Escalated to Breach Appeal (${appeal.id})`,
      description: `${appealDialogTicket.id} routed to Appeals Queue & Risk Desk.`,
    });
    setAppealDialogTicket(null);
    setAppealBreachId("");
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
      assignee: agentName,
      queue: "tier-1",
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
      payload: {
        ticketId: createdId,
        traderName,
        subject: created.subject,
        category: created.category,
      },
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
        { key: "assignee", header: "Assignee", value: (t) => t.assignee ?? "Unassigned" },
        { key: "queue", header: "Queue", value: (t) => t.queue ?? "tier-1" },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "priority", header: "Priority", value: (t) => t.priority },
        {
          key: "sla",
          header: "SLA Status",
          value: (t) => computeSlaState(t, nowMs, slaTargets).label,
        },
        { key: "resolutionReason", header: "Resolution Reason", value: (t) => t.resolutionReason ?? "" },
        { key: "csatScore", header: "CSAT", value: (t) => t.csatScore ?? "" },
        { key: "updatedAt", header: "Updated", value: (t) => t.updatedAt },
      ],
      `support-tickets-${Date.now()}.csv`,
    );
  };

  const columns: Column<SupportTicketItem>[] = [
    {
      key: "id",
      header: "Ticket",
      cell: (row) => (
        <div className="flex flex-col">
          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
            {row.id}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {QUEUES.find((q) => q.id === (row.queue ?? "tier-1"))?.label ?? "Tier-1 Support"}
          </span>
        </div>
      ),
      sortValue: (row) => row.id,
    },
    {
      key: "subject",
      header: "Subject",
      cell: (row) => (
        <div className="min-w-0 max-w-[300px]">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-medium text-foreground">{row.subject}</p>
            {escalatedIds.has(row.id) && (
              <span className="shrink-0 text-[11px] font-medium text-primary">
                · Appeal
              </span>
            )}
          </div>
          <p className="truncate text-xs tabular-nums text-muted-foreground">
            {row.category} · {row.messages.length} msg{row.messages.length === 1 ? "" : "s"}
            {row.resolutionReason ? ` · ${row.resolutionReason}` : ""}
          </p>
        </div>
      ),
      sortValue: (row) => row.subject,
    },
    {
      key: "trader",
      header: "Trader / Assignee",
      cell: (row) => (
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">{row.traderName}</span>
          <span className="text-[11px] text-muted-foreground">
            {row.assignee ?? "Unassigned"}
          </span>
        </div>
      ),
      sortValue: (row) => row.traderName,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          <StatusBadge tone={STATUS_TONE[row.status]} className="w-fit capitalize">
            {row.status}
          </StatusBadge>
          {row.csatScore ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600">
              <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" /> {row.csatScore}/5
            </span>
          ) : null}
        </div>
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
      key: "sla",
      header: "Live SLA",
      cell: (row) => {
        const sla = computeSlaState(row, nowMs, slaTargets);
        return (
          <StatusBadge tone={sla.tone} className="whitespace-nowrap font-mono text-[11px]">
            {sla.label}
          </StatusBadge>
        );
      },
      sortValue: (row) => (computeSlaState(row, nowMs, slaTargets).breached ? 0 : 1),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 whitespace-nowrap px-2 text-xs"
            onClick={() => setActiveTicketId(row.id)}
          >
            <MessageSquare className="me-1 h-3 w-3" /> Open
          </Button>
          {canManageTickets ? (
            row.status !== "closed" ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 whitespace-nowrap px-2 text-xs text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
                onClick={() => {
                  setResolutionReason(RESOLUTION_REASONS[0]);
                  setCsatScore(5);
                  setCloseDialog({ ticket: row, withReply: false });
                }}
              >
                Resolve
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 whitespace-nowrap px-2 text-xs"
                onClick={() => {
                  updateTicketField(row.id, { status: "open" }, "Reopened ticket from queue.");
                  toast({ title: `${row.id} reopened`, description: "Ticket moved back to Open queue." });
                }}
              >
                Reopen
              </Button>
            )
          ) : null}
        </div>
      ),
    },
  ];

  const toggleKpiFilter = (
    target: "open" | "urgent-high" | "sla-breached" | "pending" | "closed",
  ) => setStatusFilter((cur) => (cur === target ? "all" : target));

  const activeSla = activeTicket ? computeSlaState(activeTicket, nowMs, slaTargets) : null;

  return (
    <Page>
      <PageHeader
        title="Support Tickets"
        description="Triage trader requests with live SLA countdowns, response templates, and Risk or Payouts handoffs."
        icon={Headphones}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={handleExport}>
              <Download className="me-1 h-3.5 w-3.5" /> Export
            </Button>
            {canManageTickets ? (
              <Button
                size="sm"
                className="whitespace-nowrap"
                onClick={() => {
                  if (!newTraderId && traders[0]) setNewTraderId(traders[0].id);
                  setCreateOpen(true);
                }}
              >
                <Plus className="me-1 h-3.5 w-3.5" /> New Ticket
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent className="space-y-4">
        {/* Clickable KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => toggleKpiFilter("open")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
            onClick={() => toggleKpiFilter("sla-breached")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "sla-breached" && "ring-2 ring-rose-500/40",
            )}
          >
            <MetricCard
              label="SLA Breached"
              value={slaBreachedCount}
              deltaLabel="click to filter overdue"
              icon={AlertCircle}
              tone={slaBreachedCount > 0 ? "negative" : "positive"}
            />
          </button>
          <button
            type="button"
            onClick={() => toggleKpiFilter("pending")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              statusFilter === "pending" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard
              label="Pending Reply"
              value={stats.pending}
              deltaLabel="awaiting follow-up"
              icon={Clock}
              tone="warning"
            />
          </button>
          <button
            type="button"
            onClick={() => toggleKpiFilter("closed")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
            searchableText={(row) =>
              `${row.id} ${row.sourceId ?? ""} ${row.subject} ${row.traderName} ${row.assignee ?? ""} ${row.category} ${row.status} ${row.priority} ${row.queue ?? ""}`
            }
            searchPlaceholder="Search tickets by ID, subject, trader, assignee, or queue…"
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="flex flex-wrap items-center gap-1"
                  role="group"
                  aria-label="Filter tickets by status"
                >
                  {([
                    { id: "all", label: `All (${stats.total})` },
                    { id: "mine", label: `My Assigned (${myAssignedCount})` },
                    { id: "open", label: `Open (${stats.open})` },
                    { id: "pending", label: `Pending (${stats.pending})` },
                    { id: "sla-breached", label: `SLA Breached (${slaBreachedCount})` },
                    { id: "closed", label: `Closed (${stats.closed})` },
                  ] as const).map((tab) => (
                    <Button
                      key={tab.id}
                      size="sm"
                      variant={statusFilter === tab.id ? "default" : "outline"}
                      className="h-7 whitespace-nowrap px-2.5 text-xs tabular-nums"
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
            emptyDescription="Adjust the status, SLA, or priority filters, or create a new ticket for a trader."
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

      {/* Escalate to Breach Appeal Dialog */}
      <Dialog
        open={!!appealDialogTicket}
        onOpenChange={(o) => !o && setAppealDialogTicket(null)}
      >
        <DialogContent className="sm:max-w-md">
          {appealDialogTicket && (
            <>
              <DialogHeader>
                <DialogTitle>Escalate {appealDialogTicket.id} to Breach Appeal</DialogTitle>
                <DialogDescription>
                  Creates an audited breach-dispute appeal in the Risk Appeals Queue, routes this ticket to the Risk Desk, and notifies the trader.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2 text-xs">
                <div className="rounded-md bg-muted/40 p-3">
                  <div className="font-semibold text-foreground">{appealDialogTicket.subject}</div>
                  <div className="mt-0.5 text-muted-foreground">
                    Trader: {appealDialogTicket.traderName} · Priority: {appealDialogTicket.priority}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="appeal-breach-select" className="text-xs">
                    Linked Hard-Breach Alert (Optional)
                  </Label>
                  <select
                    id="appeal-breach-select"
                    value={appealBreachId}
                    onChange={(e) => setAppealBreachId(e.target.value)}
                    className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  >
                    <option value="">No linked alert — dispute from ticket context</option>
                    {openBreaches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.ruleName} — {b.accountLogin ?? b.accountId} (limit {b.threshold} / obs {b.value})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAppealDialogTicket(null)}>
                  Cancel
                </Button>
                <Button onClick={handleConfirmEscalateToAppeal}>
                  <ArrowUpRight className="me-1 h-3.5 w-3.5" /> Escalate to Appeal
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* CSAT / Resolution Reason Close Dialog */}
      <Dialog open={!!closeDialog} onOpenChange={(o) => !o && setCloseDialog(null)}>
        <DialogContent className="sm:max-w-md">
          {closeDialog && (
            <>
              <DialogHeader>
                <DialogTitle>Resolve &amp; Close {closeDialog.ticket.id}</DialogTitle>
                <DialogDescription>
                  Record a resolution reason and optional CSAT score before closing this ticket.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="resolution-reason" className="text-xs">Resolution Reason</Label>
                  <select
                    id="resolution-reason"
                    value={resolutionReason}
                    onChange={(e) => setResolutionReason(e.target.value)}
                    className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  >
                    {RESOLUTION_REASONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">CSAT Rating (1–5)</Label>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setCsatScore(star)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                          csatScore === star
                            ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-background text-muted-foreground hover:bg-muted",
                        )}
                      >
                        <Star
                          className={cn(
                            "h-3.5 w-3.5",
                            star <= csatScore && "fill-amber-500 text-amber-500",
                          )}
                        />
                        {star}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setCloseDialog(null)}>
                  Cancel
                </Button>
                <Button onClick={handleConfirmCloseTicket}>
                  <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                  {closeDialog.withReply ? "Send Reply & Close" : "Confirm Resolution"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Ticket Detail & Live Trader Context — 2-Column Split Sheet */}
      <Sheet
        open={!!activeTicket}
        onOpenChange={(open) => {
          if (!open) {
            setActiveTicketId(null);
            setReplyDraft("");
            setAttachedFiles([]);
            setIsInternalNote(false);
            setMacrosOpen(false);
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
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {activeTicket.id}
                  </span>
                  <StatusBadge tone={STATUS_TONE[activeTicket.status]} className="capitalize">
                    {activeTicket.status}
                  </StatusBadge>
                  <StatusBadge tone={PRIORITY_TONE[activeTicket.priority]} className="capitalize">
                    {activeTicket.priority}
                  </StatusBadge>
                  {activeSla && (
                    <StatusBadge tone={activeSla.tone} className="font-mono text-[11px] tabular-nums">
                      <Clock className="me-1 h-3 w-3" /> {activeSla.label}
                    </StatusBadge>
                  )}
                  {escalatedIds.has(activeTicket.id) &&
                    (canViewAppeals ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTicketId(null);
                          navigate("appeals-queue");
                        }}
                        className="inline-flex items-center text-xs font-medium text-primary hover:underline"
                      >
                        In Appeals Queue →
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-primary">
                        Escalated to Risk Appeals
                      </span>
                    ))}
                  {activeTicket.sharedFromTrader ? (
                    <span className="text-xs text-muted-foreground">
                      · Synced with Trader Portal
                    </span>
                  ) : null}
                  <span className="text-xs text-muted-foreground">· {activeTicket.category}</span>
                </div>
                <SheetTitle className="pt-1 text-base">{activeTicket.subject}</SheetTitle>
                <SheetDescription className="text-xs">
                  Trader: {activeTicket.traderName} · Opened{" "}
                  {new Date(activeTicket.createdAt).toLocaleString()}
                  {activeTicket.resolutionReason
                    ? ` · Closed: ${activeTicket.resolutionReason}${activeTicket.csatScore ? ` (CSAT ${activeTicket.csatScore}/5)` : ""}`
                    : ""}
                </SheetDescription>
              </SheetHeader>

              <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[1fr_300px]">
                {/* LEFT COLUMN: Controls + Thread + Team Macros CRUD + Attachments */}
                <div className="flex flex-col gap-3 border-b p-5 lg:border-b-0 lg:border-e">
                  {/* Inline Status, Priority, Assignee, Queue Escalation */}
                  <div className="grid gap-2.5 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Status</Label>
                      <Select
                        value={activeTicket.status}
                        onValueChange={(v) => {
                          const next = v as SupportTicketStatus;
                          if (next === "closed") {
                            setResolutionReason(RESOLUTION_REASONS[0]);
                            setCsatScore(5);
                            setCloseDialog({ ticket: activeTicket, withReply: false });
                            return;
                          }
                          updateTicketField(
                            activeTicket.id,
                            { status: next },
                            `Changed status from ${activeTicket.status} to ${next}.`,
                          );
                          toast({
                            title: `${activeTicket.id} status updated`,
                            description: `Now ${next}.`,
                          });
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
                          toast({
                            title: `${activeTicket.id} priority updated`,
                            description: `Now ${next}.`,
                          });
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

                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Assignee</Label>
                      <Select
                        value={activeTicket.assignee ?? "Unassigned"}
                        onValueChange={(v) => {
                          updateTicketField(
                            activeTicket.id,
                            { assignee: v },
                            `Reassigned ticket to ${v}.`,
                          );
                          toast({ title: "Ticket reassigned", description: `Owner: ${v}.` });
                        }}
                      >
                        <SelectTrigger className="h-8 bg-background text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ASSIGNEES.map((a) => (
                            <SelectItem key={a} value={a}>{a}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Escalate Queue</Label>
                      <Select
                        value={activeTicket.queue ?? "tier-1"}
                        onValueChange={(v) => {
                          const nextQ = v as SupportQueue;
                          const label = QUEUES.find((q) => q.id === nextQ)?.label ?? nextQ;
                          updateTicketField(
                            activeTicket.id,
                            { queue: nextQ },
                            `Routed ticket to ${label} queue.`,
                          );
                          toast({ title: "Queue escalated", description: `Moved to ${label}.` });
                        }}
                      >
                        <SelectTrigger className="h-8 bg-background text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {QUEUES.map((q) => (
                            <SelectItem key={q.id} value={q.id}>{q.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Message thread */}
                  <div className="max-h-64 flex-1 space-y-2.5 overflow-y-auto rounded-lg border bg-background p-3">
                    {activeTicket.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={cn(
                          "rounded-md border p-2.5 text-xs",
                          msg.role === "internal"
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100"
                            : msg.role === "agent"
                              ? "ms-6 border-primary/20 bg-primary/5"
                              : msg.role === "system"
                                ? "border-dashed bg-muted/40 text-muted-foreground"
                                : "me-6 bg-card",
                        )}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold text-foreground">
                            {msg.author}
                            {msg.role === "internal" ? (
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                · Internal note
                              </span>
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
                        <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                          {msg.body}
                        </p>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {msg.attachments.map((file, idx) => (
                              <span
                                key={`${file}-${idx}`}
                                className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground"
                              >
                                <Paperclip className="h-2.5 w-2.5" /> {file}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Reply composer + Team Macros CRUD + File Attachments */}
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const names = Array.from(e.target.files ?? []).map((f) => f.name);
                        if (names.length > 0) {
                          setAttachedFiles((prev) => [...prev, ...names]);
                        }
                        e.target.value = "";
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={macrosOpen ? "secondary" : "outline"}
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setMacrosOpen((v) => !v)}
                        >
                          <FileText className="me-1 h-3 w-3" /> Team Macros ({allMacros.length})
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Paperclip className="me-1 h-3 w-3" /> Attach File
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={isInternalNote ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setIsInternalNote((v) => !v)}
                      >
                        <StickyNote className="me-1 h-3 w-3" />
                        {isInternalNote ? "Internal Note (Private)" : "Public Reply"}
                      </Button>
                    </div>

                    {/* Team Macros CRUD Drawer */}
                    {macrosOpen && (
                      <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">
                            Team Macros — click to append with token interpolation
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {"{{traderName}} · {{accountId}} · {{ticketId}}"}
                          </span>
                        </div>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto">
                          {allMacros.map((macro) => {
                            const isCustom = customMacros.some((c) => c.id === macro.id);
                            return (
                              <div
                                key={macro.id}
                                className="flex items-start justify-between gap-2 rounded border bg-background p-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleInsertMacro(macro)}
                                  className="min-w-0 flex-1 text-start hover:opacity-80"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-foreground">{macro.title}</span>
                                    <span className="text-[11px] capitalize text-muted-foreground">
                                      · {macro.category}
                                    </span>
                                    {isCustom && (
                                      <span className="text-[11px] font-medium text-primary">
                                        · Team
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                                    {macro.body}
                                  </p>
                                </button>
                                {isCustom && (
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0"
                                      aria-label={`Edit ${macro.title}`}
                                      onClick={() => {
                                        setEditingMacroId(macro.id);
                                        setMacroTitle(macro.title);
                                        setMacroCategory(macro.category);
                                        setMacroBody(macro.body);
                                      }}
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0 text-destructive"
                                      aria-label={`Delete ${macro.title}`}
                                      onClick={() => handleDeleteCustomMacro(macro.id)}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {/* Create / Edit Macro Form */}
                        <div className="space-y-1.5 border-t pt-2">
                          <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                            <span>{editingMacroId ? "Edit Team Macro" : "Create New Team Macro"}</span>
                            {editingMacroId && (
                              <button
                                type="button"
                                className="text-primary hover:underline"
                                onClick={() => {
                                  setEditingMacroId(null);
                                  setMacroTitle("");
                                  setMacroBody("");
                                }}
                              >
                                Cancel edit
                              </button>
                            )}
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-[1fr_120px]">
                            <Input
                              placeholder="Macro title (e.g. Payout Rail Verification)"
                              value={macroTitle}
                              onChange={(e) => setMacroTitle(e.target.value)}
                              className="h-7 bg-background text-xs"
                            />
                            <select
                              value={macroCategory}
                              onChange={(e) =>
                                setMacroCategory(e.target.value as SupportMacroTemplate["category"])
                              }
                              aria-label="Macro category"
                              className="h-7 rounded-md border bg-background px-2 text-xs"
                            >
                              <option value="account">Account</option>
                              <option value="payout">Payout</option>
                              <option value="breach">Breach</option>
                              <option value="kyc">KYC</option>
                            </select>
                          </div>
                          <Textarea
                            placeholder="Hi {{traderName}}, regarding account {{accountId}} (ticket {{ticketId}})..."
                            value={macroBody}
                            onChange={(e) => setMacroBody(e.target.value)}
                            className="min-h-[56px] bg-background text-xs"
                          />
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={handleSaveCustomMacro}
                            >
                              {editingMacroId ? "Update Macro" : "Save Team Macro"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Attached file chips */}
                    {attachedFiles.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {attachedFiles.map((file, idx) => (
                          <span
                            key={`${file}-${idx}`}
                            className="inline-flex items-center gap-1 rounded border bg-muted/60 px-2 py-0.5 text-[11px] text-foreground"
                          >
                            <Paperclip className="h-3 w-3 text-muted-foreground" />
                            <span>{file}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${file}`}
                              onClick={() =>
                                setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="ms-0.5 text-muted-foreground hover:text-foreground"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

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
                          disabled={!replyDraft.trim() && attachedFiles.length === 0}
                          onClick={() => handleSendReply(false)}
                        >
                          <Send className="me-1 h-3.5 w-3.5" />
                          {isInternalNote ? "Save Internal Note" : "Send Reply"}
                        </Button>
                        {!isInternalNote ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!replyDraft.trim() && attachedFiles.length === 0}
                            onClick={() => {
                              setResolutionReason(RESOLUTION_REASONS[0]);
                              setCsatScore(5);
                              setCloseDialog({ ticket: activeTicket, withReply: true });
                            }}
                          >
                            <CheckCircle2 className="me-1 h-3.5 w-3.5" /> Send &amp; Resolve
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Live Trader Context Sidebar */}
                <div className="space-y-4 bg-muted/20 p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      Live Trader Context
                    </span>
                    {activeTraderContext?.trader ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-[11px] font-medium capitalize",
                          activeTraderContext.trader.status === "active"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400",
                        )}
                      >
                        <ShieldCheck className="h-3 w-3" /> {activeTraderContext.trader.status}
                      </span>
                    ) : null}
                  </div>

                  {activeTraderContext ? (
                    <>
                      <div className="space-y-1 rounded-lg border bg-card p-3">
                        <p className="text-sm font-semibold">{activeTraderContext.trader.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {activeTraderContext.trader.email}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {activeTraderContext.trader.country} · Total PnL{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {formatCurrency(activeTraderContext.trader.totalPnl, currency)}
                          </span>
                        </p>
                      </div>

                      {/* Accounts & Drawdown */}
                      <div className="space-y-1.5">
                        <p className="font-semibold text-muted-foreground tabular-nums">
                          Accounts ({activeTraderContext.accounts.length})
                        </p>
                        <div className="space-y-1.5">
                          {activeTraderContext.accounts.slice(0, 3).map((acc) => (
                            <div key={acc.id} className="rounded-md border bg-card p-2">
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-semibold tabular-nums">
                                  {acc.login}
                                </span>
                                <span className="text-[11px] font-medium capitalize text-muted-foreground">
                                  {acc.status}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
                                <span>{formatCurrency(acc.balance, currency)}</span>
                                <span>
                                  DD:{" "}
                                  {(
                                    Math.max(
                                      0,
                                      (acc.balance - acc.equity) / Math.max(1, acc.balance),
                                    ) * 100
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
                          <p className="text-sm font-semibold tabular-nums">
                            {activeTraderContext.payouts.length}
                          </p>
                        </div>
                        <div className="rounded-md border bg-card p-2">
                          <p className="text-[10px] text-muted-foreground">Appeals</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {activeTraderContext.appeals.length}
                          </p>
                        </div>
                      </div>

                      {/* 1-Click Contextual Operator Actions */}
                      <div className="space-y-1.5 pt-1">
                        <p className="font-semibold text-muted-foreground">Desk Actions</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 w-full justify-start text-xs text-amber-700 dark:text-amber-400"
                          onClick={() => {
                            setAppealBreachId("");
                            setAppealDialogTicket(activeTicket);
                          }}
                        >
                          <AlertCircle className="me-1.5 h-3.5 w-3.5" /> Escalate to Risk Desk (Appeal)
                        </Button>
                        {canInterveneAccount ? (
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
                            <Sliders className="me-1.5 h-3.5 w-3.5" /> Open Account Intervention Drawer
                          </Button>
                        ) : null}
                        {canIssueCoupon ? (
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
                                description:
                                  "Synced live to Trader Checkout & appended to reply draft.",
                              });
                            }}
                          >
                            <Gift className="me-1.5 h-3.5 w-3.5" /> Issue Recovery Coupon (15%)
                          </Button>
                        ) : null}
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
                            setActiveTicketId(null);
                            navigate("trader-shadow-view", { id: activeTraderContext.trader.id });
                            toast({
                              title: "Read-only Trader View opened",
                              description: `Inspecting ${activeTraderContext.trader.name} in audited support mode.`,
                            });
                          }}
                        >
                          <UserCheck className="me-1.5 h-3.5 w-3.5" /> View-As Trader Portal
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
                          <ExternalLink className="me-1.5 h-3.5 w-3.5" /> Open Full Trader Profile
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
