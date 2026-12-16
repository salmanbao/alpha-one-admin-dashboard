"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  HelpCircle,
  LifeBuoy,
  Link2,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  getSharedSupportTicketsVersion,
  subscribeSharedSupportTickets,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  bookRiskConsultation,
  cancelRiskConsultation,
  createSupportTicket,
  replyToSupportTicket,
  rescheduleRiskConsultation,
  simulateSupportSpecialistReply,
  syncIncomingCrossAppVerdicts,
  updateSupportTicketStatus,
  useTraderStore,
  type SupportTicketItem,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

export function SupportPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<SupportTicketItem["category"]>("Payouts");
  const [priority, setPriority] = useState<SupportTicketItem["priority"]>("normal");
  const [linkedRef, setLinkedRef] = useState(`account:${store.activeAccountId}`);
  const [attachmentName, setAttachmentName] = useState("");
  const [body, setBody] = useState("");

  const sharedVer = useSyncExternalStore(
    subscribeSharedSupportTickets,
    getSharedSupportTicketsVersion,
    () => 0,
  );
  useEffect(() => {
    if (sharedVer >= 0) syncIncomingCrossAppVerdicts();
  }, [sharedVer]);

  const filtered = store.tickets.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (query.trim() && !`${t.id} ${t.subject} ${t.category} ${t.linkedEntityId ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) {
      toast({ title: "Enter a subject and description", variant: "destructive" });
      return;
    }
    const [rawType, rawId] = linkedRef.split(":");
    const linkedEntityType =
      rawType === "account" || rawType === "payout" || rawType === "trade"
        ? rawType
        : undefined;
    const linkedEntityId = rawId && rawId !== "none" ? rawId : undefined;

    const created = createSupportTicket({
      subject,
      category,
      priority,
      accountId: linkedEntityType === "account" ? linkedEntityId : store.activeAccountId,
      linkedEntityType,
      linkedEntityId,
      attachmentName: attachmentName || undefined,
      body,
    });
    setSubject("");
    setBody("");
    setAttachmentName("");
    toast({
      title: `Ticket ${created.id} submitted`,
      description: "Synced live to Prop Admin Support Desk.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Support Desk"
        description="Direct specialist queue for payout verifications, bridge credentials, and rule clarifications."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/help-center">Help Center</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Open Queue"
          value={String(store.tickets.filter((t) => t.status === "open").length)}
          hint="Active specialist review"
          icon={<LifeBuoy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Awaiting Your Reply"
          value={String(store.tickets.filter((t) => t.status === "awaiting_trader").length)}
          hint="Specialist responded"
          tone="warning"
        />
        <KpiMetricCard
          label="Resolved Cases"
          value={String(store.tickets.filter((t) => t.status === "resolved").length)}
          hint="Closed with audit trail"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter tickets..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="awaiting_trader">Awaiting Reply</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  No support tickets match your current search or status filter.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("ALL");
                  }}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reset Filters
                </Button>
              </CardContent>
            </Card>
          ) : (
            filtered.map((t) => (
              <Card key={t.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div>
                    <CardTitle className="text-base">{t.subject}</CardTitle>
                    <CardDescription className="flex flex-wrap items-center gap-1.5">
                      <span>{t.id} · {t.category} · Updated {t.updatedAt}</span>
                      {t.linkedEntityId ? (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          <Link2 className="mr-1 h-2.5 w-2.5" />
                          {(t.linkedEntityType ?? "account").toUpperCase()}: {t.linkedEntityId}
                        </Badge>
                      ) : null}
                      {t.attachmentName ? (
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          <Paperclip className="mr-1 h-2.5 w-2.5" />
                          {t.attachmentName}
                        </Badge>
                      ) : null}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{t.priority}</Badge>
                    <Badge variant={t.status === "resolved" ? "secondary" : "default"}>
                      {t.status.replace("_", " ")}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>{t.messages[t.messages.length - 1]?.body.slice(0, 120)}...</span>
                  <Button variant="outline" size="sm" asChild className="shrink-0">
                    <Link href={`/ticket-detail?id=${t.id}`}>Open Thread</Link>
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LifeBuoy className="h-4 w-4 text-primary" />
              New Support Ticket
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="tkt-subj">Subject</Label>
                <Input
                  id="tkt-subj"
                  placeholder="Summary of issue"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Category</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as SupportTicketItem["category"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Payouts">Payouts</SelectItem>
                      <SelectItem value="Trading Rules">Trading Rules</SelectItem>
                      <SelectItem value="Platform / Bridge">Platform / Bridge</SelectItem>
                      <SelectItem value="KYC & Billing">KYC & Billing</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Priority</Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as SupportTicketItem["priority"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Related Account / Payout / Trade</Label>
                <Select value={linkedRef} onValueChange={setLinkedRef}>
                  <SelectTrigger className="w-full truncate">
                    <SelectValue placeholder="Link an entity..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none:none">General Inquiry (No linked record)</SelectItem>
                    {store.accounts.map((a) => (
                      <SelectItem key={`acc-${a.id}`} value={`account:${a.id}`}>
                        Account · {a.id} ({a.label})
                      </SelectItem>
                    ))}
                    {store.payouts.slice(0, 4).map((p) => (
                      <SelectItem key={`pay-${p.id}`} value={`payout:${p.id}`}>
                        Payout · {p.id} (${p.netPayoutUsd.toLocaleString()})
                      </SelectItem>
                    ))}
                    {store.closedTrades.slice(0, 5).map((tr) => (
                      <SelectItem key={`trd-${tr.id}`} value={`trade:${tr.id}`}>
                        Trade · {tr.id} ({tr.symbol} {tr.side})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="tkt-attach">Screenshot / Log Attachment (Optional)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="tkt-attach"
                    type="file"
                    accept="image/*,.pdf,.csv,.txt"
                    className="text-xs"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setAttachmentName(f ? f.name : "");
                    }}
                  />
                  {!attachmentName ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 text-xs"
                      onClick={() => setAttachmentName("mt5-execution-screenshot.png")}
                    >
                      <Paperclip className="mr-1 h-3 w-3" />
                      Sample
                    </Button>
                  ) : null}
                </div>
                {attachmentName ? (
                  <div className="flex items-center justify-between rounded bg-muted/40 px-2 py-1 text-[11px]">
                    <span className="truncate font-mono">{attachmentName}</span>
                    <button
                      type="button"
                      onClick={() => setAttachmentName("")}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="tkt-body">Details</Label>
                <Textarea
                  id="tkt-body"
                  rows={4}
                  placeholder="Include ticket/trade IDs if applicable..."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="mr-1.5 h-4 w-4" />
                Submit Ticket
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TicketDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const sharedVer = useSyncExternalStore(
    subscribeSharedSupportTickets,
    getSharedSupportTicketsVersion,
    () => 0,
  );
  useEffect(() => {
    if (sharedVer >= 0) syncIncomingCrossAppVerdicts();
  }, [sharedVer]);

  const ticket =
    store.tickets.find((t) => t.id === params.get("id")) ?? store.tickets[0];
  const [reply, setReply] = useState("");

  if (!ticket) {
    return <PageHeader title="Ticket Detail" description="Ticket not found." />;
  }

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    replyToSupportTicket(ticket.id, reply);
    setReply("");
    toast({ title: "Reply added to ticket thread" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${ticket.id} · ${ticket.subject}`}
        description={`${ticket.category} · Priority: ${ticket.priority}`}
        badge={<Badge>{ticket.status.replace("_", " ")}</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/support">
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                Back to Tickets
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                simulateSupportSpecialistReply(ticket.id);
                toast({
                  title: "Specialist reply received",
                  description: "Synced live from Prop Support Desk.",
                });
              }}
            >
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              Simulate Specialist Reply
            </Button>
            <Button
              variant={ticket.status === "resolved" ? "outline" : "default"}
              size="sm"
              onClick={() => {
                const nextStatus = ticket.status === "resolved" ? "open" : "resolved";
                updateSupportTicketStatus(ticket.id, nextStatus);
                toast({
                  title: nextStatus === "resolved" ? "Ticket marked resolved" : "Ticket reopened",
                });
              }}
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {ticket.status === "resolved" ? "Reopen Ticket" : "Mark Resolved"}
            </Button>
          </div>
        }
      />

      {ticket.linkedEntityId || ticket.attachmentName ? (
        <div className="flex flex-wrap items-center gap-2">
          {ticket.linkedEntityId ? (
            <Badge variant="outline" className="font-mono text-xs">
              <Link2 className="mr-1 h-3 w-3 text-primary" />
              Linked {(ticket.linkedEntityType ?? "account").toUpperCase()}: {ticket.linkedEntityId}
            </Badge>
          ) : null}
          {ticket.attachmentName ? (
            <Badge variant="secondary" className="font-mono text-xs">
              <Paperclip className="mr-1 h-3 w-3" />
              {ticket.attachmentName}
            </Badge>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-3 max-w-3xl">
        {ticket.messages.map((m) => (
          <Card key={m.id} className={m.sender === "agent" ? "border-primary/30 bg-primary/5" : ""}>
            <CardHeader className="pb-1">
              <div className="flex justify-between text-xs">
                <strong>{m.senderName}</strong>
                <span className="text-muted-foreground">{m.at}</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>{m.body}</p>
              {m.attachmentName ? (
                <Badge variant="outline" className="font-mono text-[10px]">
                  <Paperclip className="mr-1 h-2.5 w-2.5" />
                  {m.attachmentName}
                </Badge>
              ) : null}
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardContent className="pt-4">
            <form onSubmit={handleReply} className="space-y-3">
              <Textarea
                rows={3}
                placeholder="Write a reply to the specialist..."
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <Button type="submit">
                <Send className="mr-1.5 h-4 w-4" />
                Send Reply
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function HelpCenterPage() {
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<
    "ALL" | "Rules & Drawdown" | "Payouts & Scaling" | "Platform & Verification"
  >("ALL");

  const faqs = [
    {
      category: "Rules & Drawdown" as const,
      q: "How is daily drawdown calculated?",
      a: "5% (or 4% on Express) of the higher of daily opening balance or equity at 22:00 UTC rollover.",
      href: "/risk-dashboard",
      linkLabel: "Open Risk Monitor",
    },
    {
      category: "Rules & Drawdown" as const,
      q: "What is the 45% consistency guideline?",
      a: "No single trading day should represent more than 45% of your cumulative realized cycle profit when requesting a funded split.",
      href: "/objectives",
      linkLabel: "Check Consistency Score",
    },
    {
      category: "Payouts & Scaling" as const,
      q: "When can I request my first funded payout?",
      a: "After completing your minimum trading days and accumulating at least $100 net profit in your funded cycle with all positions flat.",
      href: "/payout-eligibility",
      linkLabel: "Check Payout Eligibility",
    },
    {
      category: "Payouts & Scaling" as const,
      q: "How does Capital Scaling work?",
      a: "Every +10% cumulative return and 2 completed payouts upgrades your allocation +25% and increases your split toward 90/10.",
      href: "/scaling-plan",
      linkLabel: "Inspect Scaling Roadmap",
    },
    {
      category: "Payouts & Scaling" as const,
      q: "Which payout methods settle fastest?",
      a: "USDC (TRC-20) settles within 1–3 hours; Wise settles same business day; Bank Wire/ACH settles in 1–2 business days.",
      href: "/withdrawal-methods",
      linkLabel: "Manage Payout Rails",
    },
    {
      category: "Platform & Verification" as const,
      q: "Where do I find my MT5 / cTrader / TradeLocker bridge credentials?",
      a: "Your server endpoint, login ID, and read-only investor password are stored under Platform Login Credentials.",
      href: "/trading-credentials",
      linkLabel: "View Credentials",
    },
  ];

  const visibleFaqs = faqs.filter((f) => {
    if (catFilter !== "ALL" && f.category !== catFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${f.q} ${f.a} ${f.category}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help Center & Knowledge Base"
        description="Answers covering evaluations, drawdown calculations, payouts, and bridge platforms."
        actions={
          <Button asChild>
            <Link href="/support">Open Ticket</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {(
              ["ALL", "Rules & Drawdown", "Payouts & Scaling", "Platform & Verification"] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  catFilter === cat
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat === "ALL" ? "All Topics" : cat}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search knowledge base..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {visibleFaqs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No help articles matched &ldquo;{query}&rdquo;.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setCatFilter("ALL");
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset Search
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleFaqs.map((f) => (
            <Card key={f.q} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="text-[11px] font-medium text-muted-foreground">{f.category}</div>
                <CardTitle className="flex items-start gap-2 text-base">
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{f.q}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>{f.a}</p>
                <Link
                  href={f.href}
                  className="inline-flex text-xs font-medium text-primary hover:underline"
                >
                  {f.linkLabel} →
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function RiskConsultationPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [slot, setSlot] = useState("Tomorrow · 14:00 UTC");
  const [topic, setTopic] = useState("Drawdown Recovery & Lot Sizing Audit");
  const [editingId, setEditingId] = useState<string | null>(null);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slot.trim() || !topic.trim()) {
      toast({ title: "Enter a preferred slot and focus area", variant: "destructive" });
      return;
    }
    if (editingId) {
      rescheduleRiskConsultation(editingId, slot, topic);
      toast({
        title: `Consultation ${editingId} rescheduled`,
        description: `Updated slot: ${slot.trim()}.`,
      });
      setEditingId(null);
      return;
    }
    const booked = bookRiskConsultation({
      accountId: store.activeAccountId,
      slot,
      topic,
    });
    toast({
      title: `Risk consultation ${booked.id} booked`,
      description: `Calendar invite persisted for ${booked.slot}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="1-on-1 Risk Desk Consultation"
        description="Schedule, reschedule, or manage sessions with institutional risk analysts to audit expectancy and drawdown control."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/risk-dashboard">Return to Risk Monitor</Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheck className="h-4 w-4 text-primary" />
              {editingId ? `Reschedule Session ${editingId}` : "Book Analyst Review"}
            </CardTitle>
            <CardDescription>
              Sessions persist across reloads and attach live telemetry from {store.activeAccountId}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="risk-slot">Preferred Time Slot</Label>
                <Input id="risk-slot" value={slot} onChange={(e) => setSlot(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="risk-topic">Focus Area</Label>
                <Input id="risk-topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit">
                  {editingId ? "Save Rescheduled Slot" : "Confirm Session"}
                </Button>
                {editingId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel Edit
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Scheduled &amp; Past Consultations ({store.consultations.length})
            </CardTitle>
            <CardDescription>
              Manage upcoming analyst calls or cancel unused slots.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {store.consultations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                No risk consultations booked yet.
              </p>
            ) : (
              store.consultations.map((c) => (
                <div
                  key={c.id}
                  className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-foreground">
                      {c.id} · {c.accountId}
                    </span>
                    <Badge variant={c.status === "scheduled" ? "default" : "secondary"}>
                      {c.status === "scheduled" ? "Scheduled" : "Cancelled"}
                    </Badge>
                  </div>
                  <div className="font-medium text-foreground">{c.topic}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{c.slot}</div>
                  {c.status === "scheduled" ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setEditingId(c.id);
                          setSlot(c.slot);
                          setTopic(c.topic);
                        }}
                      >
                        Reschedule
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-destructive hover:text-destructive"
                        onClick={() => {
                          cancelRiskConsultation(c.id);
                          toast({ title: `Cancelled consultation ${c.id}` });
                        }}
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Terms of Service & Risk Disclosures"
        description="Evaluations and funded accounts operate on simulated institutional liquidity environments with profit-split payouts governed by your signed Trader Agreement."
      />
      <Card>
        <CardContent className="space-y-3 pt-6 text-sm text-muted-foreground">
          <p>
            1. All evaluation phases utilize simulated capital accounts mirroring live interbank pricing. No customer deposits are accepted for brokerage margin trading.
          </p>
          <p>
            2. Funded trader payouts reflect performance fees settled strictly after passing automated compliance, KYC/AML, and copy-trade integrity checks.
          </p>
          <p>
            3. Breach of daily drawdown or maximum drawdown permanently closes the challenged or funded account without recourse, though discounted resets remain available.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
