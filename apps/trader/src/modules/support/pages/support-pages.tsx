"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarCheck, HelpCircle, LifeBuoy, Plus, Search, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  createSupportTicket,
  replyToSupportTicket,
  useTraderStore,
  type SupportTicketItem,
} from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

export function SupportPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<SupportTicketItem["category"]>("Payouts");
  const [priority, setPriority] = useState<SupportTicketItem["priority"]>("normal");
  const [body, setBody] = useState("");

  const filtered = store.tickets.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (query.trim() && !`${t.id} ${t.subject} ${t.category}`.toLowerCase().includes(query.trim().toLowerCase())) {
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
    const created = createSupportTicket({
      subject,
      category,
      priority,
      accountId: store.activeAccountId,
      body,
    });
    setSubject("");
    setBody("");
    toast({ title: `Ticket ${created.id} submitted` });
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

          {filtered.map((t) => (
            <Card key={t.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="text-base">{t.subject}</CardTitle>
                  <CardDescription>
                    {t.id} · {t.category} · Updated {t.updatedAt}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{t.priority}</Badge>
                  <Badge variant={t.status === "resolved" ? "secondary" : "default"}>
                    {t.status.replace("_", " ")}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t.messages[t.messages.length - 1]?.body.slice(0, 120)}...</span>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/ticket-detail?id=${t.id}`}>Open Thread</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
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
      />

      <div className="space-y-3 max-w-3xl">
        {ticket.messages.map((m) => (
          <Card key={m.id} className={m.sender === "agent" ? "border-primary/30 bg-primary/5" : ""}>
            <CardHeader className="pb-1">
              <div className="flex justify-between text-xs">
                <strong>{m.senderName}</strong>
                <span className="text-muted-foreground">{m.at}</span>
              </div>
            </CardHeader>
            <CardContent className="text-sm">{m.body}</CardContent>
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
  const faqs = [
    { q: "How is daily drawdown calculated?", a: "5% (or 4% on Express) of the higher of daily opening balance or equity at 22:00 UTC rollover." },
    { q: "When can I request my first funded payout?", a: "After completing your minimum trading days and accumulating at least $100 net profit in your funded cycle." },
    { q: "How does Capital Scaling work?", a: "Every +10% cumulative return and 2 completed payouts upgrades your allocation +25% and increases your split toward 90/10." },
    { q: "Which payout methods settle fastest?", a: "USDC (TRC-20) settles within 1–3 hours; Wise settles same business day." },
  ];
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
      <div className="grid gap-4 md:grid-cols-2">
        {faqs.map((f) => (
          <Card key={f.q}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <HelpCircle className="h-4 w-4 text-primary" />
                {f.q}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{f.a}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function RiskConsultationPage() {
  const { toast } = useToast();
  const [slot, setSlot] = useState("Tomorrow · 14:00 UTC");
  const [topic, setTopic] = useState("Drawdown Recovery & Lot Sizing Audit");
  return (
    <div className="space-y-6">
      <PageHeader
        title="1-on-1 Risk Desk Consultation"
        description="Schedule a session with our institutional risk analysts to audit expectancy and drawdown control."
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4 text-primary" />
            Book Analyst Review
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Preferred Time Slot</Label>
            <Input value={slot} onChange={(e) => setSlot(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Focus Area</Label>
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} />
          </div>
          <Button
            onClick={() =>
              toast({
                title: "Risk consultation booked",
                description: `Calendar invite sent for ${slot}.`,
              })
            }
          >
            Confirm Session
          </Button>
        </CardContent>
      </Card>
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
